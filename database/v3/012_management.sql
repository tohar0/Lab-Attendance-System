-- Apply once after 011. Optional 010 is unrelated.
begin;
alter table las.profiles add column suspended boolean not null default false,
  add constraint active_admin check(not (suspended and is_admin));
create table las.management_log (
  request_id uuid primary key default gen_random_uuid(),
  actor uuid not null, operation text not null,
  targets uuid[] not null, quantity int, details jsonb,
  created_at timestamptz not null default clock_timestamp()
);
alter table las.management_log enable row level security;
revoke all on las.management_log from public,anon,authenticated;
create index management_grants on las.management_log using gin(targets) where operation='grant';

-- All existing public app functions check the same authenticated identity.
create or replace function las.verified_id() returns uuid
language plpgsql set search_path='' as $$
declare uid uuid; blocked boolean;
begin
  select id into uid from auth.users where id=auth.uid() and email_confirmed_at is not null
    and nullif(btrim(email),'') is not null;
  if uid is null then raise exception 'unverified_email'; end if;
  select suspended into blocked from las.profiles where user_id=uid for update;
  if blocked then raise exception 'suspended'; end if;
  return uid;
end $$;

-- Serialize privileged writes before locking any profiles.
create function las.manager() returns uuid language plpgsql set search_path='' as $$
declare actor_id uuid;
begin
  perform pg_advisory_xact_lock(7393012);
  actor_id:=las.verified_id();
  if not exists(select from las.profiles where user_id=actor_id and is_admin)
    then raise exception 'admin_only'; end if;
  return actor_id;
end $$;
revoke all on function las.manager() from public,anon,authenticated;

create function public.las_manage(operation text, targets uuid[], request_id uuid, quantity int default null)
returns int language plpgsql security definer set search_path='' as $$
declare
  actor_id uuid:=las.manager();
  recipient uuid;
  ids uuid[];
  prior las.management_log%rowtype;
  member las.profiles%rowtype;
begin
  select array_agg(distinct t order by t) into ids from unnest(targets) t;
  if ids is null or array_position(ids,null) is not null or cardinality(ids)<>cardinality(targets)
    or request_id is null then raise exception 'invalid_targets'; end if;
  select * into prior from las.management_log l where l.request_id=las_manage.request_id;
  if found then
    if prior.actor=actor_id and prior.operation=operation and prior.targets=ids
      and prior.quantity is not distinct from quantity then return cardinality(ids); end if;
    raise exception 'request_conflict';
  end if;
  if operation='grant' then
    if quantity is null or quantity<=0 then raise exception 'invalid_quantity'; end if;
  elsif operation in ('promote','demote','suspend','restore') then
    if cardinality(ids)<>1 or quantity is not null then raise exception 'invalid_targets'; end if;
    if ids[1]=actor_id then raise exception 'self_change'; end if;
  else raise exception 'invalid_action'; end if;
  foreach recipient in array ids loop
    select * into member from las.profiles where user_id=recipient for update;
    if not found then raise exception 'invalid_targets'; end if;
    if member.suspended is distinct from (operation='restore') then raise exception 'state_changed'; end if;
    if operation='suspend' then
      if member.is_admin then raise exception 'demote_first'; end if;
      if (select entered from las.punches where user_id=recipient order by stamped desc,entered desc,id desc limit 1)
        then raise exception 'still_inside'; end if;
      delete from las.reminders where owner_id=recipient;
      update las.profiles set suspended=true where user_id=recipient;
    elsif operation='restore' then
      update las.profiles set suspended=false where user_id=recipient;
    elsif operation in ('promote','demote') then
      if member.is_admin=(operation='promote') then raise exception 'state_changed'; end if;
      update las.profiles set is_admin=(operation='promote') where user_id=recipient;
    end if;
  end loop;
  insert into las.management_log(request_id,actor,operation,targets,quantity)
    values(request_id,actor_id,operation,ids,quantity);
  return cardinality(ids);
end $$;
revoke all on function public.las_manage(text,uuid[],uuid,int) from public,anon;
grant execute on function public.las_manage(text,uuid[],uuid,int) to authenticated;

create function las.game_for(uid uuid, operation text default 'view',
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
    where management_log.operation='grant' and targets @> array[uid]) + earned + bonus_total - (before_count-state.tickets_used)*10;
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

  if operation='equip' then
    if chosen is not null and not (chosen=any(state.pulls)) then raise exception 'locked'; end if;
    if badge is not null and not (awards @> jsonb_build_array(jsonb_build_object('name',badge,'unlocked',true)))
      then raise exception 'locked'; end if;
    state.avatar := chosen;
    state.title := badge;
    update las.players set avatar=chosen,title=badge where member_id=uid;
  end if;
  return jsonb_build_object('avatar',state.avatar,'title',state.title,'awards',awards,
    'badges',(select coalesce(jsonb_agg(jsonb_build_object(
      'nickname',p.nickname,'avatar',g.avatar,'title',g.title) order by p.nickname,p.user_id),'[]'::jsonb)
      from las.profiles p left join las.players g on g.member_id=p.user_id
      where (select entered from las.punches where user_id=p.user_id order by stamped desc,entered desc,id desc limit 1)),
    'rewards',rewards,'tickets',greatest(tickets_left,0),'balance',greatest(balance,0),'minutes',floor(mod(seconds_total,1800)/60),
    'count',cardinality(state.pulls),'results',results,'owned',
    (select coalesce(jsonb_object_agg(x,n),'{}') from
      (select x,count(*) n from unnest(state.pulls) x group by x) inventory));
end $$;
revoke all on function las.game_for(uuid,text,int,text,int) from public,anon,authenticated;
create or replace function public.las_game(operation text default 'view',
  chosen int default null, badge text default null,
  expected int default null)
returns jsonb language plpgsql security definer set search_path = '' set timezone = 'Asia/Tokyo'
as $$
begin
  return las.game_for(las.verified_id(),operation,chosen,badge,expected);
end $$;

create function las.records_for(uid uuid, month_start date, action text default 'view',
  expected text default null, visit_id bigint default null,
  arrival timestamptz default null, departure timestamptz default null)
returns jsonb language plpgsql security definer set search_path='' set timezone='Asia/Tokyo' as $$
declare
  exit_id bigint;
  fingerprint text;
  moment timestamptz;
  inventory jsonb;
begin
  perform 1 from las.profiles where user_id=uid for update;
  if not found then raise exception 'not_member'; end if;
  if month_start is null or not isfinite(month_start) or extract(day from month_start)<>1
    then raise exception 'invalid_month'; end if;
  if action is null or action not in ('view','add','edit','delete') then raise exception 'invalid_action'; end if;
  if action<>'view' then
    select md5(coalesce(string_agg(id::text||':'||extract(epoch from stamped)::text,',' order by id),''))
      into fingerprint from las.punches where user_id=uid;
    if expected is distinct from fingerprint then raise exception 'stale_records'; end if;
    if action in ('edit','delete') then
      select following into exit_id from (
        select id,entered,lead(id) over(order by stamped,entered,id) as following
        from las.punches where user_id=uid
      ) v where id=visit_id and entered;
      if not found then raise exception 'missing_visit'; end if;
      delete from las.punches where user_id=uid and id in (visit_id,exit_id);
    end if;
    if action in ('add','edit') then
      if arrival is null or arrival<'2000-01-01'::timestamptz or not isfinite(arrival) or arrival>clock_timestamp() or
        departure>clock_timestamp() or departure<=arrival then raise exception 'invalid_time'; end if;
      if exists(
        select from (
          select stamped,entered,lead(stamped) over(order by stamped,entered,id) as finish
          from las.punches where user_id=uid
        ) v where entered and tstzrange(stamped,finish,'[)') && tstzrange(arrival,departure,'[)')
      ) then raise exception 'overlap'; end if;
      insert into las.punches(user_id,entered,stamped) values(uid,true,arrival);
      if departure is not null then
        insert into las.punches(user_id,entered,stamped) values(uid,false,departure);
      end if;
    end if;
    -- Own titles that lost their qualifying visit must no longer be displayed.
    if exists(select from las.players where member_id=uid and title is not null) then
      inventory:=las.game_for(uid);
      update las.players set title=null where member_id=uid and title is not null
        and not ((inventory->'awards') @> jsonb_build_array(jsonb_build_object('name',title,'unlocked',true)));
    end if;
  end if;
  moment:=clock_timestamp();
  return (
    with history as (
      select id,entered,stamped,lead(stamped) over(order by stamped,entered,id) as finish
      from las.punches where user_id=uid
    )
    select jsonb_build_object('now',moment,'version',
      (select md5(coalesce(string_agg(id::text||':'||extract(epoch from stamped)::text,',' order by id),'')) from history),
      'visits',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'start',stamped,'end',finish)
        order by stamped),'[]'::jsonb)
        from history where entered and stamped<month_start+interval '1 month'
          and coalesce(finish,moment)>=month_start))
  );
end $$;
revoke all on function las.records_for(uuid,date,text,text,bigint,timestamptz,timestamptz) from public,anon,authenticated;
create or replace function public.las_records(month_start date, action text default 'view',
  expected text default null, visit_id bigint default null,
  arrival timestamptz default null, departure timestamptz default null)
returns jsonb language plpgsql security definer set search_path='' set timezone='Asia/Tokyo' as $$
begin
  return las.records_for(las.verified_id(),month_start,action,expected,visit_id,arrival,departure);
end $$;

create or replace function public.las_admin_month(month_start date)
returns jsonb language plpgsql security definer set search_path='' set timezone='Asia/Tokyo' as $$
declare
  uid uuid := las.verified_id();
  moment timestamptz := now();
  lo timestamptz := month_start;
  hi timestamptz;
begin
  if not exists(select from las.profiles where user_id=uid and is_admin)
    then raise exception 'admin_only'; end if;
  if month_start is null or month_start<'2000-01-01' or month_start>current_date
    or extract(day from month_start)<>1 then raise exception 'invalid_month'; end if;
  hi:=least(moment,lo+interval '1 month');
  return (
    with history as (
      select user_id,entered,stamped,
        lead(stamped,1,moment) over(partition by user_id order by stamped,entered,id) as finish
      from las.punches where stamped<=moment
    ), visits as (
      select user_id,greatest(lo,stamped) as a,least(hi,finish) as b
      from history where entered and stamped<hi and finish>lo and finish>stamped
    ), daily as (
      select user_id,d,sum(extract(epoch from least(b,d+interval '1 day')-greatest(a,d))) as seconds
      from visits cross join lateral generate_series(date_trunc('day',a),b-interval '1 microsecond',interval '1 day') d
      group by user_id,d
    ), members as (
      select p.user_id as id,p.user_id=uid as self,p.suspended,p.nickname,upper(left(md5(p.user_id::text),8)) as code,p.is_admin,coalesce(latest.entered,false) as inside,
        coalesce(stats.days,0) as days,coalesce(stats.seconds,0) as seconds
      from las.profiles p
      left join lateral (select entered from las.punches where user_id=p.user_id
        order by stamped desc,entered desc,id desc limit 1) latest on true
      left join (select user_id,count(*) as days,sum(seconds) as seconds from daily group by user_id) stats
        on stats.user_id=p.user_id
    ), slots as (
      select t,least(hi,t+interval '3 hours') as until_time
      from generate_series(lo,hi-interval '1 microsecond',interval '3 hours') t
    ), occupancy as (
      select t,until_time,coalesce(sum(extract(epoch from least(b,until_time)-greatest(a,t)))
        filter(where a is not null),0) as occupied
      from slots left join visits on a<until_time and b>t group by t,until_time
    ), averages as (
      select extract(isodow from t)::int as weekday,extract(hour from t)::int as hour,
        sum(occupied)/sum(extract(epoch from until_time-t)) as people
      from occupancy group by 1,2
    )
    select jsonb_build_object('now',moment,
      'members',(select jsonb_agg(m order by inside desc,nickname,code) from members m),
      'slots',(select coalesce(jsonb_agg(s order by weekday,hour),'[]'::jsonb) from averages s))
  );
end $$;

create function public.las_admin_records(target uuid, month_start date, action text default 'view',
  expected text default null, visit_id bigint default null,
  arrival timestamptz default null, departure timestamptz default null)
returns jsonb language plpgsql security definer set search_path='' set timezone='Asia/Tokyo' as $$
declare
  actor_id uuid:=las.manager();
  blocked boolean;
  result jsonb;
  previous jsonb;
begin
  select suspended into blocked from las.profiles where user_id=target for update;
  if not found then raise exception 'invalid_targets'; end if;
  if blocked and action in ('edit','add') and departure is null then raise exception 'suspended_open'; end if;
  if action in ('edit','delete') then
    select jsonb_build_object('start',stamped,'end',finish) into previous from (
      select id,stamped,lead(stamped) over(order by stamped,entered,id) as finish
      from las.punches where user_id=target
    ) v where id=visit_id;
  end if;
  result:=las.records_for(target,month_start,action,expected,visit_id,arrival,departure);
  if action<>'view' then
    insert into las.management_log(actor,operation,targets,details)
      values(actor_id,'record_'||action,array[target],
        jsonb_build_object('before',previous,'arrival',arrival,'departure',departure));
  end if;
  return result;
end $$;
revoke all on function public.las_admin_records(uuid,date,text,text,bigint,timestamptz,timestamptz) from public,anon;
grant execute on function public.las_admin_records(uuid,date,text,text,bigint,timestamptz,timestamptz) to authenticated;
notify pgrst,'reload schema';
commit;
