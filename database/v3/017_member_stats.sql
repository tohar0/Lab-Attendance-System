-- After 016. Share title eligibility between the game and member summaries.
begin;
create or replace function las.member_awards(uid uuid, pulls int[], days int, earned int, clues text[])
returns jsonb language plpgsql stable set search_path='' set timezone='Asia/Tokyo' as $$
declare
  awards jsonb;
  normal_pool constant int[] := array[1,2,3,26,27,28,29,30,31,46,47,48,49,50,51,55,56,57,58,59,
    60,61,62,63,64,65,66,67,68,69,85,86,87,88,89,90,91,92,93,94,110,111,112,113,114];
begin
  with rules(label,hint,ok,hidden) as (values
    ('はじめの一歩','初めて退室する',days>=1,false),
    ('顔なじみ','10日来室する',days>=10,false),
    ('研究室の住人','累計100時間在室する',earned>=200,false),
    ('運試し','ガチャを引く',cardinality(pulls)>0,false),
    ('収集の神','全118種集める',pulls @> array(select n from generate_series(1,119) as ids(n) where n <> 6),false),
    ('同じものを見ていた','ふたりの視線の先に赤い箱',pulls @> array[10,11],true),
    ('対話の達人','ふたりの吹き出しを集めよう',pulls @> array[18,19],true),
    ('共著者','ふたりに届いた採択通知',pulls @> array[22,23],true),
    ('バグ取り名人','エラーを見つけたふたり',pulls @> array[24,25],true),
    ('またお前か','同じ顔が何度も…',(select count(*)>=5 from unnest(pulls) x group by x order by count(*) desc limit 1),true),
    ('主人公補正','最初の一手が伝説に',pulls[1] in (9,22,23,32,33,53,54),true),
    ('豪運の持ち主','最高レアの仲間を探せ',pulls && array[9,22,23,32,33,53,54],true),
    ('庶民の味方','いちばん身近な仲間たち',pulls @> normal_pool,true),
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
    order by hidden,hint) filter(where not hidden or coalesce(ok,false)) into awards from all_rules;

  awards:=las.rank_awards(uid)||awards;
  return awards;
end $$;
revoke all on function las.member_awards(uuid,int[],int,int,text[]) from public,anon,authenticated;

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
      case when seconds_in_day>=43200 then 30 when seconds_in_day>=28800 then 15
           when seconds_in_day>=14400 then 5 else 0 end as daily_bonus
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

  awards:=las.member_awards(uid,state.pulls,days,earned,clues);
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
    'milestones',jsonb_build_array(4,8,12),'rewards',rewards,'tickets',greatest(tickets_left,0),'balance',greatest(balance,0),'minutes',floor(mod(seconds_total,1800)/60),
    'count',cardinality(state.pulls),'results',results,'owned',
    (select coalesce(jsonb_object_agg(x,n),'{}') from
      (select x,count(*) n from unnest(state.pulls) x group by x) inventory));
end $$;
create or replace function public.las_directory()
returns jsonb language plpgsql security definer set search_path='' set timezone='Asia/Tokyo' as $$
declare
  uid uuid:=las.verified_id();
  monday timestamptz:=date_trunc('week',now());
  first_day timestamptz:=date_trunc('month',now());
begin
  if not exists(select from las.profiles where user_id=uid) then raise exception 'not_member'; end if;
  return (with history as (
    select user_id,entered,stamped as t,lead(stamped) over w as finish,lead(entered) over w as next_enter
    from las.punches where stamped<=now() window w as (partition by user_id order by stamped,entered,id)
  ), visits as (
    select *,coalesce(finish,now()) as stop_at, next_enter is false and finish>t as completed
    from history where entered
  ), totals as (
    select user_id,
      floor(sum(greatest(0,extract(epoch from stop_at-greatest(t,monday))))/60) as week_min,
      floor(sum(greatest(0,extract(epoch from least(stop_at,monday)-greatest(t,monday-interval '7 days'))))/60) as prev_min,
      floor(sum(greatest(0,extract(epoch from stop_at-greatest(t,first_day))))/60) as month_min,
      floor(sum(extract(epoch from stop_at-t))/60) as total_min,
      count(distinct t::date) filter(where t>=monday) as week_days,
      count(distinct t::date) filter(where completed)::int as days,
      floor(sum(extract(epoch from finish-t)) filter(where completed)/1800)::int as earned,
      array_agg(distinct to_char(t,'HH24MI')) filter(where completed) ||
      array_agg(distinct to_char(t,'MM-DD')) filter(where completed) ||
      array_agg(distinct 'out'||to_char(finish,'HH24MI')) filter(where completed) as clues
    from visits group by user_id
  )
  select coalesce(jsonb_agg(jsonb_build_object('nickname',p.nickname,'self',p.user_id=uid,
    'avatar',g.avatar,'copies',cardinality(array_positions(g.pulls,g.avatar)),
    'title',case when g.title_until is null or g.title_until>current_date then g.title end,
    'collection',(select count(distinct x) from unnest(g.pulls) x),
    'titles',(select count(*) from jsonb_array_elements(las.member_awards(p.user_id,coalesce(g.pulls,'{}'),
      coalesce(v.days,0),coalesce(v.earned,0),coalesce(v.clues,'{}'))) a where a->>'unlocked'='true'),
    'week',coalesce(v.week_min,0),'previous',coalesce(v.prev_min,0),'month',coalesce(v.month_min,0),
    'total',coalesce(v.total_min,0),'weekDays',coalesce(v.week_days,0))
    order by p.nickname,p.user_id),'[]'::jsonb)
    from las.profiles p left join las.players g on g.member_id=p.user_id
    left join totals v on v.user_id=p.user_id where not p.suspended);
end $$;
notify pgrst,'reload schema';
commit;
