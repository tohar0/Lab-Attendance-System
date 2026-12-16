begin;
alter table las.profiles add column theme text not null default 'B' check(theme in ('A','B','C'));
create table las.punches (
  id bigint generated always as identity primary key,
  user_id uuid not null references las.profiles(user_id) on delete cascade,
  entered boolean not null,
  stamped timestamptz not null default clock_timestamp()
);
create index punches_latest on las.punches(user_id,id desc);
alter table las.punches enable row level security;
revoke all on las.punches from public,anon,authenticated;

create function public.las_home(action text default 'view', expected bigint default null)
returns jsonb language plpgsql security definer set search_path='' set timezone='Asia/Tokyo' as $$
declare
  uid uuid := las.verified_id();
  chosen text;
  last_stamp las.punches%rowtype;
  moment timestamptz;
begin
  select theme into chosen from las.profiles where user_id=uid for update;
  if not found then raise exception 'not_member'; end if;
  select * into last_stamp from las.punches where user_id=uid order by id desc limit 1;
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
      select entered,stamped,lead(stamped,1,moment) over(order by id) as finish
      from las.punches where user_id=uid
    ), days as (
      select distinct stamped::date as d from history where entered
    ), runs as (
      select d,d-(row_number() over(order by d))::int as first_day from days
    ), present as (
      select p.nickname from las.profiles p
      where (select entered from las.punches where user_id=p.user_id order by id desc limit 1)
    )
    select jsonb_build_object(
      'theme',chosen,'version',coalesce(last_stamp.id,0),'inside',coalesce(last_stamp.entered,false),
      'last',last_stamp.stamped,'now',moment,
      'seconds',(select coalesce(sum(extract(epoch from finish-greatest(stamped,current_date::timestamptz))),0)
        from history where entered and finish>current_date::timestamptz),
      'streak',(select count(*) from runs where first_day=(select first_day from runs
        where d>=current_date-1 order by d desc limit 1)),
      'members',(select coalesce(jsonb_agg(nickname order by nickname),'[]'::jsonb) from present),
      'recent',(select coalesce(jsonb_agg(r order by r.id desc),'[]'::jsonb) from
        (select id,entered,stamped from las.punches where user_id=uid order by id desc limit 20) r)
    )
  );
end $$;
revoke all on function public.las_home(text,bigint) from public,anon;
grant execute on function public.las_home(text,bigint) to authenticated;
notify pgrst,'reload schema';
commit;
