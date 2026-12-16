begin;
-- Keep existing values intact; new registrations only supply a display name.
alter table las.profiles
  alter column full_name drop not null,
  alter column kana drop not null,
  alter column grade drop not null,
  alter column icon drop not null;

drop function if exists public.las_join(text,text,text,text,text,text);
create or replace function public.las_join(code text, nickname text)
returns void language plpgsql security definer set search_path='' as $$
declare uid uuid := las.verified_id();
begin
  perform 1 from las.invite where digest=sha256(convert_to(upper(btrim(code)),'UTF8')) for share;
  if not found then raise exception 'invalid_invite'; end if;
  insert into las.profiles(user_id,nickname) values(uid,btrim(nickname));
end $$;
revoke all on function public.las_join(text,text) from public,anon;
grant execute on function public.las_join(text,text) to authenticated;

create or replace function public.las_me() returns jsonb
language plpgsql security definer set search_path='' as $$
declare uid uuid := las.verified_id();
begin
  return (select jsonb_build_object('nickname',p.nickname,'is_admin',p.is_admin,
    'accepting',case when p.is_admin then (select digest is not null from las.invite) end)
    from las.profiles p where user_id=uid);
end $$;
commit;
