-- Optional on hosted Supabase. Store las_origin and las_cron_secret in Vault first.
begin;
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
do $$
begin
  if not exists(select from vault.decrypted_secrets where name='las_origin'
    and decrypted_secret ~ '^https://[a-zA-Z0-9.-]+$')
    or not exists(select from vault.decrypted_secrets where name='las_cron_secret' and length(decrypted_secret)>=16)
    then raise exception 'Set las_origin and las_cron_secret in Vault first'; end if;
end $$;
select cron.schedule('las-checkout','*/10 * * * *',$job$
  select net.http_get(
    url:=(select decrypted_secret from vault.decrypted_secrets where name='las_origin')||'/api/reminders',
    headers:=jsonb_build_object('Authorization','Bearer '||
      (select decrypted_secret from vault.decrypted_secrets where name='las_cron_secret')),
    timeout_milliseconds:=30000
  ) where exists(
    select 1 from las.reminders r cross join lateral (
      select entered,confirmed_at,las.checkpoint(stamped,now()) as due_at
      from las.punches where user_id=r.owner_id
      order by stamped desc,entered desc,id desc limit 1
    ) p where p.entered and p.due_at>now()-interval '1 hour'
      and p.due_at>coalesce(r.last_check,'-infinity'::timestamptz)
      and p.due_at>coalesce(p.confirmed_at,'-infinity'::timestamptz)
  );
$job$);
commit;
