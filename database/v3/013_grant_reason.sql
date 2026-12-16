-- Apply after 012. Keep the existing grants and balance calculation.
begin;
create or replace function public.las_grant_stones(targets uuid[], request_id uuid, quantity int, reason text)
returns int language plpgsql security definer set search_path='' as $$
declare
  actor_id uuid:=las.manager();
  note text:=nullif(btrim(reason,E' \t\r\n　'),'');
  previous las.management_log%rowtype;
  recipients int;
begin
  if length(note)>200 then raise exception 'reason_too_long'; end if;
  -- las.manager holds the same transaction lock as las_manage.
  select * into previous from las.management_log l where l.request_id=las_grant_stones.request_id;
  if found and (previous.details->>'reason') is distinct from note then
    raise exception 'request_conflict';
  end if;
  recipients:=public.las_manage('grant',targets,request_id,quantity);
  if previous.request_id is null and note is not null then
    update las.management_log l set details=jsonb_build_object('reason',note)
      where l.request_id=las_grant_stones.request_id and l.actor=actor_id;
  end if;
  return recipients;
end $$;

create or replace function public.las_grant_history()
returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=las.verified_id();
begin
  if not exists(select from las.profiles where user_id=uid and is_admin)
    then raise exception 'admin_only'; end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id',l.request_id,'created',l.created_at,'amount',l.quantity,
      'reason',l.details->>'reason','actor',l.actor,'targets',l.targets
    ) order by l.created_at desc,l.request_id),'[]'::jsonb)
    from (select * from las.management_log where operation='grant'
          order by created_at desc,request_id limit 30) l
  );
end $$;
revoke all on function public.las_grant_stones(uuid[],uuid,int,text),public.las_grant_history() from public,anon;
grant execute on function public.las_grant_stones(uuid[],uuid,int,text),public.las_grant_history() to authenticated;
notify pgrst,'reload schema';
commit;
