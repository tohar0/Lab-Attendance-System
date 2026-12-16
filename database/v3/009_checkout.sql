-- Apply after 008. Do not infer a departure from the length of a visit.
begin;
alter table las.punches add column confirmed_at timestamptz;
alter table las.reminders add column last_check timestamptz;

-- Most recent applicable checkpoint in Japan. Coincident checkpoints count once.
create function las.checkpoint(arrival timestamptz, moment timestamptz)
returns timestamptz language sql stable set search_path='' set timezone='Asia/Tokyo' as $$
  with times as (
    select (moment::date+time '08:00')::timestamptz as morning,
           (moment::date+time '21:00')::timestamptz as evening
  )
  select max(t) from times cross join lateral (values
    (arrival+interval '12 hours'),
    (case when arrival::date<moment::date then morning end),
    (evening),
    (case when arrival::date<moment::date then evening-interval '1 day' end)
  ) as points(t) where t>=arrival and t<=moment
$$;
revoke all on function las.checkpoint(timestamptz,timestamptz) from public,anon,authenticated;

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
      where (select entered from las.punches where user_id=p.user_id order by stamped desc,entered desc,id desc limit 1)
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

create function public.las_checkout_review(expected bigint, decision text, departure timestamptz default null)
returns jsonb language plpgsql security definer set search_path='' set timezone='Asia/Tokyo' as $$
declare
  uid uuid := las.verified_id();
  latest las.punches%rowtype;
begin
  perform 1 from las.profiles where user_id=uid for update;
  if not found then raise exception 'not_member'; end if;
  select * into latest from las.punches where user_id=uid order by stamped desc,entered desc,id desc limit 1;
  if not found or not latest.entered or latest.id is distinct from expected then raise exception 'stale_punch'; end if;
  if decision='stay' then
    update las.punches set confirmed_at=clock_timestamp() where id=latest.id and user_id=uid;
  elsif decision='correct' then
    if departure is null or departure<=latest.stamped or departure>clock_timestamp() then
      raise exception 'invalid_time';
    end if;
    insert into las.punches(user_id,entered,stamped) values(uid,false,departure);
  else raise exception 'invalid_action';
  end if;
  return public.las_home();
end $$;
revoke all on function public.las_checkout_review(bigint,text,timestamptz) from public,anon;
grant execute on function public.las_checkout_review(bigint,text,timestamptz) to authenticated;

create or replace function public.las_due_reminders()
returns table(target text) language sql security definer set search_path='' set timezone='Asia/Tokyo' as $$
  with due as (
    select p.user_id,p.confirmed_at,las.checkpoint(p.stamped,now()) as checkpoint
    from (select distinct on (user_id) user_id,entered,stamped,confirmed_at
          from las.punches order by user_id,stamped desc,entered desc,id desc) p
    where p.entered
  )
  update las.reminders r set last_check=d.checkpoint,last_sent=current_date
  from due d where r.owner_id=d.user_id and d.checkpoint>now()-interval '1 hour'
    and d.checkpoint>coalesce(d.confirmed_at,'-infinity'::timestamptz)
    and d.checkpoint>coalesce(r.last_check,'-infinity'::timestamptz)
  returning r.endpoint
$$;
notify pgrst,'reload schema';
commit;
