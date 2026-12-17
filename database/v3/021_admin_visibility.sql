-- Apply after 020. Keep personal punches, admin reports and settled payouts intact.
begin;
create or replace function public.las_home(action text default 'view', expected bigint default null)
returns jsonb language plpgsql security definer set search_path='' set timezone='Asia/Tokyo' as $$
declare
  uid uuid := las.verified_id();
  chosen text;
  last_stamp las.punches%rowtype;
  moment timestamptz;
begin
  select theme into chosen from las.profiles where user_id=uid for update;
  if not found then raise exception 'not_member'; end if;
  select * into last_stamp from las.punches where user_id=uid order by stamped desc,entered desc,id desc limit 1;
  if action in ('enter','exit') then
    if expected is distinct from coalesce(last_stamp.id,0) or
       (action='enter')=coalesce(last_stamp.entered,false) then raise exception 'stale_punch'; end if;
    insert into las.punches(user_id,entered) values(uid,action='enter') returning * into last_stamp;
  elsif action in ('A','B','C') then
    update las.profiles set theme=action where user_id=uid returning theme into chosen;
  elsif action is distinct from 'view' then raise exception 'invalid_action';
  end if;
  moment := clock_timestamp();
  return (
    with history as (
      select entered,stamped,lead(stamped,1,moment) over(order by stamped,entered,id) as finish
      from las.punches where user_id=uid
    ), days as (
      select distinct stamped::date as d from history where entered
    ), runs as (
      select d,d-(row_number() over(order by d))::int as first_day from days
    ), present as (
      select p.nickname from las.profiles p
      where not p.is_admin and (select entered from las.punches where user_id=p.user_id order by stamped desc,entered desc,id desc limit 1)
    )
    select jsonb_build_object(
      'theme',chosen,'version',coalesce(last_stamp.id,0),'inside',coalesce(last_stamp.entered,false),
      'review',case when last_stamp.entered then
        las.checkpoint(last_stamp.stamped,moment)>coalesce(last_stamp.confirmed_at,'-infinity'::timestamptz)
        else false end,
      'last',last_stamp.stamped,'now',moment,
      'seconds',(select coalesce(sum(extract(epoch from finish-greatest(stamped,current_date::timestamptz))),0)
        from history where entered and finish>current_date::timestamptz),
      'streak',(select count(*) from runs where first_day=(select first_day from runs
        where d>=current_date-1 order by d desc limit 1)),
      'members',(select coalesce(jsonb_agg(nickname order by nickname),'[]'::jsonb) from present),
      'recent',(select coalesce(jsonb_agg(r order by r.stamped desc,r.entered desc,r.id desc),'[]'::jsonb) from
        (select id,entered,stamped from las.punches where user_id=uid order by stamped desc,entered desc,id desc limit 20) r)
    )
  );
end $$;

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
    where management_log.operation='grant' and targets @> array[uid]
      and (management_log.details->>'claim' is distinct from 'true'
        or exists(select from las.opened o where o.token=management_log.request_id and o.recipient=uid))) + (select coalesce(sum(stones),0) from las.rank_results where member=uid)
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
      where not p.is_admin and (select entered from las.punches where user_id=p.user_id order by stamped desc,entered desc,id desc limit 1)),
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
      coalesce(v.days,0),coalesce(v.earned,0),coalesce(v.clues,'{}'))) a where a->>'unlocked'='true' or (a->>'wins')::bigint>0),
    'week',coalesce(v.week_min,0),'previous',coalesce(v.prev_min,0),'month',coalesce(v.month_min,0),
    'total',coalesce(v.total_min,0),'weekDays',coalesce(v.week_days,0))
    order by p.nickname,p.user_id),'[]'::jsonb)
    from las.profiles p left join las.players g on g.member_id=p.user_id
    left join totals v on v.user_id=p.user_id where not p.suspended and not p.is_admin);
end $$;

create or replace function las.rank_scores(period text, lo date, hi date)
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
    where entered and not suspended and not is_admin and stamped<hi and coalesce(finish,now())>lo
    group by user_id
  ), board as (
    select *,rank() over(order by mins desc)::int as pos from totals where mins>0
  )
  select user_id,mins,pos,coalesce((case when period='week' then array[30,20,15,10,5]
    else array[100,70,50,30,10] end)[pos],0),waiting from board
$$;

create or replace function public.las_ranking(period text, periods_back int default 0)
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
    where not p.is_admin
  );
end $$;

notify pgrst,'reload schema';
commit;
