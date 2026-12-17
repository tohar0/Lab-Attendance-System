-- Apply after 020 (compatible with 021). No scheduler needed.
begin;
create table if not exists las.delivery_schedule (
  token uuid primary key references las.post(token),
  due timestamptz not null,
  cancelled_by uuid
);
alter table las.delivery_schedule enable row level security;
revoke all on las.delivery_schedule from public,anon,authenticated;
create index if not exists delivery_pending on las.delivery_schedule(due) where cancelled_by is null;

create or replace function public.las_schedule(targets uuid[],request_id uuid,quantity int,reason text,body text,deliver_at timestamptz)
returns int language plpgsql security definer set search_path='' as $$
declare
  actor_id uuid:=las.manager();
  existing las.delivery_schedule%rowtype;
  sent int;
begin
  select * into existing from las.delivery_schedule where token=request_id;
  if found then
    if existing.cancelled_by is not null or existing.due is distinct from deliver_at then raise exception 'request_conflict'; end if;
  elsif exists(select from las.management_log l where l.request_id=las_schedule.request_id) then
    raise exception 'request_conflict';
  elsif deliver_at is null or not isfinite(deliver_at) or deliver_at<=clock_timestamp() then
    raise exception 'invalid_schedule';
  end if;
  sent:=public.las_send(targets,request_id,quantity,reason,body);
  if existing.token is null then
    insert into las.delivery_schedule(token,due) values(request_id,deliver_at);
  end if;
  return sent;
end $$;

create or replace function public.las_scheduled()
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  perform las.manager();
  return (select coalesce(jsonb_agg(jsonb_build_object(
    'id',s.token,'due',s.due,'targets',l.targets,'amount',l.quantity,'body',p.body,
    'actor',l.actor,'reason',l.details->>'reason') order by s.due,s.token),'[]'::jsonb)
    from las.delivery_schedule s join las.post p using(token)
    join las.management_log l on l.request_id=s.token
    where s.cancelled_by is null and s.due>statement_timestamp());
end $$;

create or replace function public.las_cancel_schedule(token_id uuid)
returns void language plpgsql security definer set search_path='' as $$
declare actor_id uuid:=las.manager();
begin
  update las.delivery_schedule set cancelled_by=actor_id
    where token=token_id and cancelled_by is null and due>clock_timestamp();
  if not found then raise exception 'schedule_closed'; end if;
end $$;

revoke all on function public.las_schedule(uuid[],uuid,int,text,text,timestamptz),public.las_scheduled(),public.las_cancel_schedule(uuid) from public,anon;
grant execute on function public.las_schedule(uuid[],uuid,int,text,text,timestamptz),public.las_scheduled(),public.las_cancel_schedule(uuid) to authenticated;

-- A single visibility rule for both listing and claiming.
create or replace view las.delivered_posts as
select p.token,p.body,l.targets,l.quantity,l.actor,l.details,coalesce(s.due,l.created_at) as created_at
from las.post p join las.management_log l on l.request_id=p.token
left join las.delivery_schedule s on s.token=p.token
where s.cancelled_by is null and (s.due is null or s.due<=statement_timestamp());
revoke all on las.delivered_posts from public,anon,authenticated;

create or replace function public.las_inbox(mark uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=las.verified_id();
begin
  if not exists(select from las.profiles where user_id=uid) then raise exception 'not_member'; end if;
  if mark is not null then
    insert into las.opened select uid,p.token from las.delivered_posts p
      where p.token=mark and uid=any(p.targets) on conflict do nothing;
  end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id',p.token,'created',p.created_at,'body',p.body,
    'amount',p.quantity,'pending',coalesce(p.details->>'claim'='true',false) and o.token is null,
    'read',o.token is not null) order by p.created_at desc,p.token),'[]'::jsonb)
    from las.delivered_posts p left join las.opened o on o.token=p.token and o.recipient=uid
    where uid=any(p.targets));
end $$;

create or replace function public.las_grant_history()
returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=las.verified_id();
begin
  if not exists(select from las.profiles where user_id=uid and is_admin) then raise exception 'admin_only'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id',l.request_id,'created',l.sent,
    'amount',l.quantity,'reason',l.details->>'reason','actor',l.actor,'targets',l.targets)
    order by l.sent desc,l.request_id),'[]'::jsonb)
    from (select m.*,coalesce(s.due,m.created_at) as sent from las.management_log m
      left join las.delivery_schedule s on s.token=m.request_id
      where m.operation='grant' and s.cancelled_by is null and (s.due is null or s.due<=statement_timestamp())
      order by sent desc,m.request_id limit 30) l);
end $$;
notify pgrst,'reload schema';
commit;
