begin;
create or replace function public.las_invite(enable boolean) returns text
language plpgsql security definer set search_path='' as $$
declare uid uuid := las.verified_id(); fresh text;
begin
  if not exists(select 1 from las.profiles where user_id=uid and is_admin)
    then raise exception 'admin_only'; end if;
  if enable then
    fresh := upper(substr(replace(gen_random_uuid()::text,'-',''),1,24));
  end if;
  update las.invite
    set digest=sha256(convert_to(fresh,'UTF8')), changed_at=now()
    where singleton=true;
  if not found then raise exception 'invite_missing'; end if;
  return fresh;
end $$;
revoke all on function public.las_invite(boolean) from public,anon;
grant execute on function public.las_invite(boolean) to authenticated;
notify pgrst, 'reload schema';
commit;
