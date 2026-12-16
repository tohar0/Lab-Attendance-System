-- Disable the previous Before User Created hook in Supabase before applying.
begin;
create or replace function las.verified_id() returns uuid
language plpgsql stable set search_path='' as $$
declare uid uuid;
begin
  select id into uid from auth.users where id=auth.uid() and email_confirmed_at is not null
    and nullif(btrim(email),'') is not null;
  if uid is null then raise exception 'unverified_email'; end if;
  return uid;
end $$;
revoke all on function las.verified_id() from public, anon, authenticated;
commit;
