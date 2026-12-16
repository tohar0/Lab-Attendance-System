begin;
create table las.reminders (
  endpoint text primary key check(length(endpoint) between 20 and 1800 and endpoint like 'https://%'),
  owner_id uuid not null references las.profiles(user_id) on delete cascade,
  last_sent date
);
alter table las.reminders enable row level security;
revoke all on las.reminders from public,anon,authenticated;

create function public.las_reminder(target text, enabled boolean default null)
returns boolean language plpgsql security definer set search_path='' as $$
declare
  uid uuid := las.verified_id();
begin
  if not exists(select from las.profiles where user_id=uid) then raise exception 'not_member'; end if;
  if enabled then
    perform 1 from las.profiles where user_id=uid for update;
    if (select count(*) from las.reminders where owner_id=uid)>=5
      and not exists(select from las.reminders where owner_id=uid and endpoint=target)
      then raise exception 'device_limit'; end if;
    insert into las.reminders(endpoint,owner_id) values(target,uid) on conflict do nothing;
  elsif enabled=false then
    delete from las.reminders where owner_id=uid and endpoint=target;
  end if;
  return exists(select from las.reminders where owner_id=uid and endpoint=target);
end $$;
revoke all on function public.las_reminder(text,boolean) from public,anon;
grant execute on function public.las_reminder(text,boolean) to authenticated;

-- Atomically claim today's deliveries even when the scheduler runs twice.
create function public.las_due_reminders()
returns table(target text) language sql security definer set search_path='' set timezone='Asia/Tokyo' as $$
  update las.reminders r set last_sent=current_date
  where last_sent is distinct from current_date and
    (select entered from las.punches where user_id=r.owner_id order by id desc limit 1)
  returning r.endpoint
$$;
create function public.las_expire_reminder(target text)
returns void language sql security definer set search_path='' as $$
  delete from las.reminders where endpoint=target
$$;
revoke all on function public.las_due_reminders(),public.las_expire_reminder(text) from public,anon,authenticated;
grant execute on function public.las_due_reminders(),public.las_expire_reminder(text) to service_role;
notify pgrst,'reload schema';
commit;
