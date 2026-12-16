-- Fresh Supabase project only. Do not run the legacy migrations here.
begin;
create schema las;
revoke all on schema las from public, anon, authenticated;

create table las.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null check(length(full_name) between 1 and 50),
  kana text not null check(length(kana) between 1 and 80),
  grade text not null check(grade in ('B3','B4','M1','M2','D','教員','その他')),
  nickname text not null check(length(nickname) between 1 and 24),
  icon text not null check(icon in ('🌱','🤖','⚙️','☕')),
  is_admin boolean not null default false,
  joined_at timestamptz not null default now()
);
create table las.invite (
  singleton boolean primary key default true check(singleton),
  digest bytea,
  changed_at timestamptz not null default now()
);
insert into las.invite default values;
alter table las.profiles enable row level security;
alter table las.invite enable row level security;
revoke all on all tables in schema las from public, anon, authenticated;

create function public.las_before_signup(event jsonb) returns jsonb
language sql immutable set search_path='' as $$
  select case when lower(event #>> '{user,email}') ~ '^[^@[:space:]]+@meiji[.]ac[.]jp$'
    then '{}'::jsonb else '{"error":{"http_code":403,"message":"Meiji email required"}}'::jsonb end
$$;
revoke all on function public.las_before_signup(jsonb) from public, anon, authenticated;
grant execute on function public.las_before_signup(jsonb) to supabase_auth_admin;

create function las.verified_id() returns uuid
language plpgsql stable set search_path='' as $$
declare uid uuid;
begin
  select id into uid from auth.users where id=auth.uid() and email_confirmed_at is not null
    and lower(email) ~ '^[^@[:space:]]+@meiji[.]ac[.]jp$';
  if uid is null then raise exception 'unverified_email'; end if;
  return uid;
end $$;

create function public.las_me() returns jsonb
language plpgsql security definer set search_path='' as $$
declare uid uuid := las.verified_id();
begin
  return (select to_jsonb(p) || jsonb_build_object('accepting',
    case when p.is_admin then (select digest is not null from las.invite) end)
    from las.profiles p where user_id=uid);
end $$;

create function public.las_join(code text, full_name text, kana text, grade text, nickname text, icon text)
returns void language plpgsql security definer set search_path='' as $$
declare uid uuid := las.verified_id();
begin
  -- Hold a shared lock until registration commits so revocation cannot race this check.
  perform 1 from las.invite where digest=sha256(convert_to(upper(btrim(code)),'UTF8')) for share;
  if not found then raise exception 'invalid_invite'; end if;
  insert into las.profiles(user_id,full_name,kana,grade,nickname,icon)
    values(uid,btrim(full_name),btrim(kana),grade,btrim(nickname),icon);
end $$;

create function public.las_invite(enable boolean) returns text
language plpgsql security definer set search_path='' as $$
declare uid uuid := las.verified_id(); fresh text;
begin
  if not exists(select 1 from las.profiles where user_id=uid and is_admin)
    then raise exception 'admin_only'; end if;
  if enable then
    fresh := upper(substr(replace(gen_random_uuid()::text,'-',''),1,24));
  end if;
  update las.invite set digest=sha256(convert_to(fresh,'UTF8')),changed_at=now();
  return fresh;
end $$;

revoke all on function las.verified_id(), public.las_me(), public.las_join(text,text,text,text,text,text),
  public.las_invite(boolean) from public,anon,authenticated;
grant execute on function public.las_me(), public.las_join(text,text,text,text,text,text),
  public.las_invite(boolean) to authenticated;
commit;
