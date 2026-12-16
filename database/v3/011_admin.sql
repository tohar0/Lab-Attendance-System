-- Apply after 009. The optional notification job in 010 is independent.
begin;
create or replace function public.las_admin_month(month_start date)
returns jsonb language plpgsql security definer set search_path='' set timezone='Asia/Tokyo' as $$
declare
  uid uuid := las.verified_id();
  moment timestamptz := now();
  lo timestamptz := month_start;
  hi timestamptz;
begin
  if not exists(select from las.profiles where user_id=uid and is_admin)
    then raise exception 'admin_only'; end if;
  if month_start is null or month_start<'2000-01-01' or month_start>current_date
    or extract(day from month_start)<>1 then raise exception 'invalid_month'; end if;
  hi:=least(moment,lo+interval '1 month');
  return (
    with history as (
      select user_id,entered,stamped,
        lead(stamped,1,moment) over(partition by user_id order by stamped,entered,id) as finish
      from las.punches where stamped<=moment
    ), visits as (
      select user_id,greatest(lo,stamped) as a,least(hi,finish) as b
      from history where entered and stamped<hi and finish>lo and finish>stamped
    ), daily as (
      select user_id,d,sum(extract(epoch from least(b,d+interval '1 day')-greatest(a,d))) as seconds
      from visits cross join lateral generate_series(date_trunc('day',a),b-interval '1 microsecond',interval '1 day') d
      group by user_id,d
    ), members as (
      select p.nickname,upper(left(md5(p.user_id::text),8)) as code,p.is_admin,coalesce(latest.entered,false) as inside,
        coalesce(stats.days,0) as days,coalesce(stats.seconds,0) as seconds
      from las.profiles p
      left join lateral (select entered from las.punches where user_id=p.user_id
        order by stamped desc,entered desc,id desc limit 1) latest on true
      left join (select user_id,count(*) as days,sum(seconds) as seconds from daily group by user_id) stats
        on stats.user_id=p.user_id
    ), slots as (
      select t,least(hi,t+interval '3 hours') as until_time
      from generate_series(lo,hi-interval '1 microsecond',interval '3 hours') t
    ), occupancy as (
      select t,until_time,coalesce(sum(extract(epoch from least(b,until_time)-greatest(a,t)))
        filter(where a is not null),0) as occupied
      from slots left join visits on a<until_time and b>t group by t,until_time
    ), averages as (
      select extract(isodow from t)::int as weekday,extract(hour from t)::int as hour,
        sum(occupied)/sum(extract(epoch from until_time-t)) as people
      from occupancy group by 1,2
    )
    select jsonb_build_object('now',moment,
      'members',(select jsonb_agg(m order by inside desc,nickname,code) from members m),
      'slots',(select coalesce(jsonb_agg(s order by weekday,hour),'[]'::jsonb) from averages s))
  );
end $$;
revoke all on function public.las_admin_month(date) from public,anon;
grant execute on function public.las_admin_month(date) to authenticated;
notify pgrst,'reload schema';
commit;
