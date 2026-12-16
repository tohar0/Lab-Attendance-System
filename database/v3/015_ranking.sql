-- Apply once after 014. Current week and month are the first eligible periods.
begin;
set local timezone='Asia/Tokyo';
create table las.rank_start (
  kind text primary key check(kind in ('week','month')),
  first_day date not null
);
insert into las.rank_start values ('week',date_trunc('week',now())::date),('month',date_trunc('month',now())::date);
create table las.rank_periods (
  kind text references las.rank_start(kind), since date, settled timestamptz default now(),
  primary key(kind,since)
);
create table las.rank_results (
  kind text, since date, member uuid references auth.users(id) on delete cascade,
  minutes int not null, place int not null, stones int not null,
  primary key(kind,since,member),
  foreign key(kind,since) references las.rank_periods(kind,since)
);
create index rank_person on las.rank_results(member,kind,since);
alter table las.rank_start enable row level security;
alter table las.rank_periods enable row level security;
alter table las.rank_results enable row level security;
revoke all on las.rank_start,las.rank_periods,las.rank_results from public,anon,authenticated;
alter table las.players add column title_until date;

-- Clip each visit before summing. Rank whole minutes, skip sub-minute totals.
create function las.rank_scores(period text, lo date, hi date)
returns table(member uuid,minutes int,place int,stones int,pending boolean)
language sql stable set search_path='' set timezone='Asia/Tokyo' as $$
  with history as (
    select user_id,entered,stamped,confirmed_at,
      lead(stamped) over(partition by user_id order by stamped,entered,id) as finish
    from las.punches where stamped<=now()
  ), totals as (
    select user_id,
      floor(sum(extract(epoch from least(coalesce(finish,now()),hi::timestamptz)
        -greatest(stamped,lo::timestamptz)))/60)::int as mins,
      bool_or(finish is null and coalesce(confirmed_at,stamped)<hi::timestamptz) as waiting
    from history join las.profiles using(user_id)
    where entered and not suspended and stamped<hi and coalesce(finish,now())>lo
    group by user_id
  ), board as (
    select *,rank() over(order by mins desc)::int as pos from totals where mins>0
  )
  select user_id,mins,pos,coalesce((case when period='week' then array[30,20,15,10,5]
    else array[100,70,50,30,10] end)[pos],0),waiting from board
$$;

-- Claim each closed period once. No cron or manual distribution needed.
create function las.settle_rankings() returns void language plpgsql
set search_path='' set timezone='Asia/Tokyo' as $$
declare
  season record;
  start_day date;
  end_day date;
  step interval;
begin
  -- The ledger references auth.users, avoiding locks on other callers’ locked profiles.
  perform pg_advisory_xact_lock(7393015);
  for season in select * from las.rank_start loop
    step:=case when season.kind='week' then interval '7 days' else interval '1 month' end;
    for start_day in
      select d::date from generate_series(season.first_day::timestamp,
        date_trunc(season.kind,current_date::timestamp)-step,step) d
      where not exists(select from las.rank_periods r where r.kind=season.kind and r.since=d::date)
    loop
      end_day:=(start_day+step)::date;
      -- Freeze the marker and all rows from the same snapshot, including empty periods.
      with scores as materialized (select * from las.rank_scores(season.kind,start_day,end_day)),
      claimed as (
        insert into las.rank_periods(kind,since)
        select season.kind,start_day where not exists(select from scores where pending)
        on conflict do nothing returning kind,since
      )
      insert into las.rank_results(kind,since,member,minutes,place,stones)
      select c.kind,c.since,s.member,s.minutes,s.place,s.stones from claimed c cross join scores s;
    end loop;
  end loop;
end $$;

create function las.rank_awards(person uuid)
returns jsonb language sql stable set search_path='' set timezone='Asia/Tokyo' as $$
  with months as (
    select since,place from las.rank_results where member=person and kind='month' and place<=5
  ), pairs as (
    select a.place as prev,b.place as curr from months a join months b on b.since=a.since+interval '1 month'
  ), rules(label,hint,ok,temporary) as (
    select label,'前月の在室時間 '||n||'位',exists(select from months where place=n
      and since=date_trunc('month',current_date)-interval '1 month'),true
    from (values(1,'研究室の主'),(2,'研究の開拓者'),(3,'飽くなき探究者')) t(n,label)
    union all
    select label,'2か月連続 '||n||'位',exists(select from pairs where prev=n and curr=n),false
    from (values(1,'絶対王者'),(2,'孤高の挑戦者'),(3,'不動の実力者')) t(n,label)
    union all select '三強の一角','2か月連続 TOP 3',exists(select from pairs where prev<=3 and curr<=3),false
    union all select '常連研究員','2か月連続 TOP 5',exists(select from pairs),false
  )
  select jsonb_agg(jsonb_build_object('name',case when ok then label end,'hint',hint,
    'unlocked',ok,'hidden',false,'limited',temporary,'ranking',true) order by temporary desc,hint)
  from rules
$$;

create function public.las_ranking(period text, periods_back int default 0)
returns jsonb language plpgsql security definer set search_path='' set timezone='Asia/Tokyo' as $$
declare
  uid uuid:=las.verified_id();
  lo date;
  hi date;
  step interval;
  frozen boolean;
  eligible boolean;
begin
  if not exists(select from las.profiles where user_id=uid) then raise exception 'not_member'; end if;
  if period is null or period not in ('week','month') or periods_back is null or periods_back not between 0 and 5200
    then raise exception 'invalid_period'; end if;
  step:=case when period='week' then interval '7 days' else interval '1 month' end;
  lo:=(date_trunc(period,current_date)-step*periods_back)::date;
  hi:=(lo+step)::date;
  perform las.settle_rankings();
  select lo>=first_day into eligible from las.rank_start where kind=period;
  select exists(select from las.rank_periods where kind=period and since=lo) into frozen;
  return (
    with scores as (
      select member,minutes,place,stones from las.rank_results where frozen and kind=period and since=lo
      union all
      select member,minutes,place,stones from las.rank_scores(period,lo,hi) where not frozen
    )
    select jsonb_build_object('start',lo,'end',hi-1,'status',
      case when frozen then 'settled' when not eligible then 'archive' when periods_back=0 then 'live' else 'pending' end,
      'rows',coalesce(jsonb_agg(jsonb_build_object('name',p.nickname,'self',s.member=uid,
        'minutes',s.minutes,'place',s.place,'stones',case when eligible then s.stones else 0 end,
        'avatar',g.avatar,'title',case when g.title_until is null or g.title_until>current_date then g.title end)
        order by s.place,p.nickname,s.member),'[]'::jsonb))
    from scores s join las.profiles p on p.user_id=s.member left join las.players g on g.member_id=s.member
  );
end $$;
revoke all on function las.rank_scores(text,date,date),las.settle_rankings(),las.rank_awards(uuid),public.las_ranking(text,int) from public,anon,authenticated;
grant execute on function public.las_ranking(text,int) to authenticated;

create or replace function las.game_for(uid uuid, operation text default 'view',
  chosen int default null, badge text default null,
  expected int default null)
returns jsonb language plpgsql security definer set search_path = '' set timezone = 'Asia/Tokyo'
as $$
declare
  state las.players%rowtype;
  seconds_total numeric;
  days int;
  clues text[];
  earned int;
  bonus_total int;
  balance bigint;
  tickets_earned int;
  tickets_left int;
  rewards jsonb;
  amount int := case operation when 'ticket' then 1 when 'single' then 1 when 'ten' then 10 else 0 end;
  results int[] := '{}';
  normal_pool constant int[] := array[1,2,3,26,27,28,29,30,31,46,47,48,49,50,51,55,56,57,58,59,
    60,61,62,63,64,65,66,67,68,69,85,86,87,88,89,90,91,92,93,94,110,111,112,113,114];
  pool int[];
  roll int;
  item int;
  awards jsonb;
  before_count int;
begin
  if not exists(select from las.profiles where user_id=uid) then raise exception 'not_member'; end if;
  perform las.settle_rankings();
  if operation is null or operation not in ('view','single','ten','ticket','equip') then
    raise exception 'invalid_operation';
  end if;
  if operation <> 'view' then
    perform 1 from las.profiles where user_id=uid for update;
    insert into las.players(member_id) values(uid) on conflict do nothing;
    select * into state from las.players where member_id=uid for update;
  else
    select * into state from las.players where member_id=uid;
  end if;
  if state.title_until<=current_date then state.title:=null; end if;
  state.pulls := coalesce(state.pulls,'{}');
  state.tickets_used := coalesce(state.tickets_used,0);
  before_count := cardinality(state.pulls);
  -- Only consecutive completed pairs. Keep fractions across visits.
  with ordered as (
    select case when entered then 'ENTER' else 'EXIT' end as action_type, stamped as t,
      lead(case when entered then 'ENTER' else 'EXIT' end) over w as following,
      lead(stamped) over w as finish
    from las.punches where user_id=uid and stamped <= now()
    window w as (order by stamped,entered,id)
  ), visits as (
    select t, finish from ordered where action_type='ENTER' and following='EXIT' and finish>t
  ), entry_days as (
    select distinct t::date as d from ordered where action_type='ENTER'
  ), numbered as (
    select d, row_number() over(order by d)::int as n from entry_days
  ), runs as (
    -- Consecutive dates share a date-minus-index key.
    select d,n,row_number() over(partition by d-n order by d)::int as streak from numbered
  ), login_rewards as (
    select d,streak,
      case when n%50=0 then 0 when n%10=0 then 10 else 5 end as login,
      case when streak%20 in (2,3,4,5,10) then streak%20 else 0 end as extra,
      (n%50=0)::int + (streak%20=0)::int as tickets
    from runs
  ), daily as (
    -- Split completed sessions at midnight in the function's Asia/Tokyo timezone.
    select midnight::date as d,
      sum(extract(epoch from least(finish,midnight+interval '1 day')-greatest(t,midnight))) as seconds_in_day
    from visits cross join lateral generate_series(date_trunc('day',t),
      finish-interval '1 microsecond',interval '1 day') as cuts(midnight)
    group by midnight::date
  ), daily_rewards as (
    select d,seconds_in_day,
      case when seconds_in_day>=54000 then 30 when seconds_in_day>=36000 then 15
           when seconds_in_day>=18000 then 5 else 0 end as daily_bonus
    from daily
  ), summary as (
    select coalesce(sum(coalesce(login,0)+coalesce(extra,0)+coalesce(daily_bonus,0)),0) as bonus,
      coalesce(sum(tickets),0) as ticket_count,
      jsonb_build_object(
        'days',count(streak),'longest',coalesce(max(streak),0),
        'streak',coalesce((array_agg(streak order by d desc)
          filter(where streak is not null and d>=current_date-1))[1],0),
        'todayMinutes',coalesce(floor(max(seconds_in_day) filter(where d=current_date)/60),0),
        'login',coalesce(max(login) filter(where d=current_date),0),
        'extra',coalesce(max(extra) filter(where d=current_date),0),
        'daily',coalesce(max(daily_bonus) filter(where d=current_date),0),
        'todayTickets',coalesce(max(tickets) filter(where d=current_date),0)
      ) as details
    from login_rewards full join daily_rewards using(d)
  ), attendance as (
    select coalesce(sum(extract(epoch from finish-t)),0) as total,count(distinct t::date) as completed,
      coalesce(array_agg(distinct to_char(t,'HH24MI')),'{}') ||
      coalesce(array_agg(distinct to_char(t,'MM-DD')),'{}') ||
      coalesce(array_agg(distinct 'out'||to_char(finish,'HH24MI')),'{}') as marks
    from visits
  )
  select total,completed,marks,bonus,ticket_count,details
    into seconds_total,days,clues,bonus_total,tickets_earned,rewards
    from attendance cross join summary;
  earned := floor(seconds_total/1800);
  balance := (select coalesce(sum(quantity),0) from las.management_log
    where management_log.operation='grant' and targets @> array[uid]) + (select coalesce(sum(stones),0) from las.rank_results where member=uid)
    + earned + bonus_total - (before_count-state.tickets_used)*10;
  tickets_left := tickets_earned-state.tickets_used;
  if amount>0 then
    if expected is distinct from before_count then raise exception 'stale_draw'; end if;
    if operation='ticket' then
      if tickets_left<1 then raise exception 'low_tickets'; end if;
      state.tickets_used := state.tickets_used+1;
      tickets_left := tickets_left-1;
    else
      if balance<amount*10 then raise exception 'low_balance'; end if;
      balance := balance-amount*10;
    end if;
    for i in 1..amount loop
      -- Guaranteed pulls use the top 150 slots (SR:SSR:UR = 130:15:5).
      roll := case when operation='ticket' then 850+floor(random()*150) else floor(random()*1000) end;
      -- IDs are permanent. N 55%, R 30%, SR 13%, SSR 1.5%, UR 0.5%.
      pool := case when roll<550 then normal_pool
                   when roll<850 then array[4,5,7,24,25,75,76,77,78,79,80,81,82,83,84,95,96,97,98,99,105,106,107,108,109,115,116,117,118,119]
                   when roll<980 then array[10,11,12,13,14,15,18,19,40,41,42,43,70,71,72,73,74,100,101,102,103,104]
                   when roll<995 then array[8,16,17,20,21,34,35,36,37,38,39,44,45,52]
                   else array[9,22,23,32,33,53,54] end;
      item := pool[1+floor(random()*cardinality(pool))::int];
      results := array_append(results,item);
    end loop;
    state.pulls := state.pulls || results;
    update las.players set pulls=state.pulls,tickets_used=state.tickets_used where member_id=uid;
  end if;

  with rules(label,hint,ok,hidden) as (values
    ('はじめの一歩','初めて退室する',days>=1,false),
    ('顔なじみ','10日来室する',days>=10,false),
    ('研究室の住人','累計100時間在室する',earned>=200,false),
    ('運試し','ガチャを引く',cardinality(state.pulls)>0,false),
    ('収集の神','全118種集める',state.pulls @> array(select n from generate_series(1,119) as ids(n) where n <> 6),false),
    ('同じものを見ていた','ふたりの視線の先に赤い箱',state.pulls @> array[10,11],true),
    ('対話の達人','ふたりの吹き出しを集めよう',state.pulls @> array[18,19],true),
    ('共著者','ふたりに届いた採択通知',state.pulls @> array[22,23],true),
    ('バグ取り名人','エラーを見つけたふたり',state.pulls @> array[24,25],true),
    ('またお前か','同じ顔が何度も…',(select count(*)>=5 from unnest(state.pulls) x group by x order by count(*) desc limit 1),true),
    ('主人公補正','最初の一手が伝説に',state.pulls[1] in (9,22,23,32,33,53,54),true),
    ('豪運の持ち主','最高レアの仲間を探せ',state.pulls && array[9,22,23,32,33,53,54],true),
    ('庶民の味方','いちばん身近な仲間たち',state.pulls @> normal_pool,true),
    ('円周率','3.14159…',earned>=628,true),
    ('Progress Not Found','進捗が見つかりません',earned>=808,true),
    ('大当たり','スリーセブンの時間',earned>=1554,true)
    ), calendar(label,hint,key) as (values
    ('ラッキーセブン','朝の時計に二つの7','0707'),
    ('末広がり','朝の時計に二つの8','0808'),
    ('時計の広告','針がきれいに開く頃','1010'),
    ('ゾロ目','時計に棒が4本','1111'),
    ('順風満帆','1、2、3、4の順に','1234'),
    ('おやつの時間','カステラと紅茶を','1500'),
    ('定時退社','夕方6時の帰り道','out1800'),
    ('ワンワンワン','年明けに犬が鳴く','01-11'),
    ('チョコより研究','甘い贈り物の日','02-14'),
    ('猫派','にゃんにゃんにゃん','02-22'),
    ('うるうの旅人','たまにしかない日','02-29'),
    ('白いお返し','チョコから1か月','03-14'),
    ('進捗あります','今日だけは信じて','04-01'),
    ('永遠のこども','鯉が空を泳ぐ','05-05'),
    ('星に願いを','天の川を渡る日','07-07'),
    ('無限大','横に倒せばふたつの∞','08-08'),
    ('仮装研究員','お菓子をくれなきゃ','10-31'),
    ('棒状菓子愛好家','暦に棒が4本','11-11'),
    ('聖夜の研究者','サンタが来る前に','12-24'),
    ('研究室が恋人','ツリーの下で','12-25')
    ), all_rules as (
      select * from rules union all select label,hint,key=any(clues),true from calendar
    )
  select jsonb_agg(jsonb_build_object('name',case when hidden and not coalesce(ok,false)
    then null else label end,'hint',hint,'unlocked',coalesce(ok,false),'hidden',hidden)
    order by hidden,hint) into awards from all_rules;

  awards:=las.rank_awards(uid)||awards;
  if operation='equip' then
    if chosen is not null and not (chosen=any(state.pulls)) then raise exception 'locked'; end if;
    if badge is not null and not (awards @> jsonb_build_array(jsonb_build_object('name',badge,'unlocked',true)))
      then raise exception 'locked'; end if;
    state.avatar := chosen;
    state.title := badge;
    update las.players set avatar=chosen,title=badge,
      title_until=case when badge is not null and awards @> jsonb_build_array(jsonb_build_object('name',badge,'limited',true))
        then (date_trunc('month',current_date)+interval '1 month')::date end where member_id=uid;
  end if;
  return jsonb_build_object('avatar',state.avatar,'title',state.title,'awards',awards,
    'badges',(select coalesce(jsonb_agg(jsonb_build_object(
      'nickname',p.nickname,'avatar',g.avatar,'title',case when g.title_until is null or g.title_until>current_date then g.title end) order by p.nickname,p.user_id),'[]'::jsonb)
      from las.profiles p left join las.players g on g.member_id=p.user_id
      where (select entered from las.punches where user_id=p.user_id order by stamped desc,entered desc,id desc limit 1)),
    'rewards',rewards,'tickets',greatest(tickets_left,0),'balance',greatest(balance,0),'minutes',floor(mod(seconds_total,1800)/60),
    'count',cardinality(state.pulls),'results',results,'owned',
    (select coalesce(jsonb_object_agg(x,n),'{}') from
      (select x,count(*) n from unnest(state.pulls) x group by x) inventory));
end $$;
notify pgrst,'reload schema';
commit;
