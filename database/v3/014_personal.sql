-- Apply after 013. All personal operations use the verified account.
begin;
alter table las.profiles
  add column push_morning boolean not null default true,
  add column push_evening boolean not null default true,
  add column push_long boolean not null default true;

create function public.las_preferences(new_name text default null, morning boolean default null,
  evening boolean default null, long_visit boolean default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  uid uuid:=las.verified_id();
  cleaned text:=btrim(new_name,E' \t\r\n　');
  p las.profiles%rowtype;
begin
  select * into p from las.profiles where user_id=uid;
  if not found then raise exception 'not_member'; end if;
  if cleaned is not null and (length(cleaned) not between 1 and 24 or cleaned ~ '[[:cntrl:]]')
    then raise exception 'invalid_name'; end if;
  if num_nonnulls(new_name,morning,evening,long_visit)>0 then
    update las.profiles set nickname=coalesce(cleaned,nickname),
      push_morning=coalesce(morning,push_morning),push_evening=coalesce(evening,push_evening),
      push_long=coalesce(long_visit,push_long) where user_id=uid returning * into p;
  end if;
  return jsonb_build_object('nickname',p.nickname,'morning',p.push_morning,
    'evening',p.push_evening,'long_visit',p.push_long);
end $$;

-- Include the previous December for January comparisons. Days are counted in JST.
create function public.las_year(report_year int)
returns jsonb language plpgsql security definer set search_path='' set timezone='Asia/Tokyo' as $$
declare
  uid uuid:=las.verified_id();
  lo timestamptz;
  hi timestamptz;
begin
  if not exists(select from las.profiles where user_id=uid) then raise exception 'not_member'; end if;
  if report_year is null or report_year not between 2000 and extract(year from current_date)
    then raise exception 'invalid_year'; end if;
  lo:=make_date(report_year-1,12,1);
  hi:=least(make_date(report_year+1,1,1)::timestamptz,now());
  return (
    with history as (
      select entered,stamped,lead(stamped,1,now()) over(order by stamped,entered,id) as finish
      from las.punches where user_id=uid and stamped<hi
    ), visits as (
      select greatest(stamped,lo) as a,least(finish,hi) as b from history
      where entered and finish>lo and stamped<finish
    ), daily as (
      select d,sum(extract(epoch from least(b,d+interval '1 day')-greatest(a,d))) as seconds
      from visits cross join lateral generate_series(date_trunc('day',a),b-interval '1 microsecond',interval '1 day') d
      group by d
    ), months as (
      select m,count(d) as days,coalesce(sum(seconds),0) as seconds
      from generate_series(lo,lo+interval '12 months',interval '1 month') m
      left join daily on date_trunc('month',d)=m group by m
    )
    select jsonb_agg(jsonb_build_object('month',to_char(m,'YYYY-MM'),'days',days,'seconds',seconds) order by m)
    from months
  );
end $$;

-- Filter only delivery. Keep manual correction and in-app reminders available.
create or replace function public.las_due_reminders()
returns table(target text) language sql security definer set search_path='' set timezone='Asia/Tokyo' as $$
  with due as (
    select p.user_id,p.confirmed_at,events.checkpoint
    from (select distinct on (user_id) user_id,entered,stamped,confirmed_at
          from las.punches order by user_id,stamped desc,entered desc,id desc) p
    join las.profiles f on f.user_id=p.user_id
    cross join lateral (
      select max(t) as checkpoint from (values
        (case when f.push_long then p.stamped+interval '12 hours' end),
        (case when f.push_morning and p.stamped::date<current_date then (current_date+time '08:00')::timestamptz end),
        (case when f.push_evening then (current_date+time '21:00')::timestamptz end)
      ) as times(t) where t>=p.stamped and t<=now()
    ) events
    where p.entered and not f.suspended
  )
  update las.reminders r set last_check=d.checkpoint,last_sent=current_date
  from due d where r.owner_id=d.user_id and d.checkpoint>now()-interval '1 hour'
    and d.checkpoint>coalesce(d.confirmed_at,'-infinity'::timestamptz)
    and d.checkpoint>coalesce(r.last_check,'-infinity'::timestamptz)
  returning r.endpoint
$$;
revoke all on function public.las_preferences(text,boolean,boolean,boolean),public.las_year(int) from public,anon;
grant execute on function public.las_preferences(text,boolean,boolean,boolean),public.las_year(int) to authenticated;
notify pgrst,'reload schema';
commit;
