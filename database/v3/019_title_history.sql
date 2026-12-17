-- Apply after 018. Only unlocked titles may be equipped. Count each title once.
begin;
create or replace function las.rank_awards(person uuid)
returns jsonb language sql stable set search_path='' set timezone='Asia/Tokyo' as $$
  with months as (
    select since,place from las.rank_results where member=person and kind='month' and place<=5 and since<date_trunc('month',current_date)
  ), pairs as (
    select a.place as prev,b.place as curr from months a join months b on b.since=a.since+interval '1 month'
  ), rules(label,hint,ok,temporary,wins) as (
    select label,'前月の在室時間 '||n||'位',exists(select from months where place=n
      and since=date_trunc('month',current_date)-interval '1 month'),true,(select count(*) from months where place=n)
    from (values(1,'研究室の主'),(2,'研究の開拓者'),(3,'飽くなき探究者')) t(n,label)
    union all
    select label,'2か月連続 '||n||'位',exists(select from pairs where prev=n and curr=n),false,null::bigint
    from (values(1,'絶対王者'),(2,'孤高の挑戦者'),(3,'不動の実力者')) t(n,label)
    union all select '三強の一角','2か月連続 TOP 3',exists(select from pairs where prev<=3 and curr<=3),false,null::bigint
    union all select '常連研究員','2か月連続 TOP 5',exists(select from pairs),false,null::bigint
  )
  select jsonb_agg(jsonb_build_object('name',case when ok or wins>0 then label end,'hint',hint,
    'unlocked',ok,'hidden',false,'limited',temporary,'wins',wins,'ranking',true) order by temporary desc,hint)
  from rules
$$;

create or replace function public.las_directory()
returns jsonb language plpgsql security definer set search_path='' set timezone='Asia/Tokyo' as $$
declare
  uid uuid:=las.verified_id();
  monday timestamptz:=date_trunc('week',now());
  first_day timestamptz:=date_trunc('month',now());
begin
  if not exists(select from las.profiles where user_id=uid) then raise exception 'not_member'; end if;
  return (with history as (
    select user_id,entered,stamped as t,lead(stamped) over w as finish,lead(entered) over w as next_enter
    from las.punches where stamped<=now() window w as (partition by user_id order by stamped,entered,id)
  ), visits as (
    select *,coalesce(finish,now()) as stop_at, next_enter is false and finish>t as completed
    from history where entered
  ), totals as (
    select user_id,
      floor(sum(greatest(0,extract(epoch from stop_at-greatest(t,monday))))/60) as week_min,
      floor(sum(greatest(0,extract(epoch from least(stop_at,monday)-greatest(t,monday-interval '7 days'))))/60) as prev_min,
      floor(sum(greatest(0,extract(epoch from stop_at-greatest(t,first_day))))/60) as month_min,
      floor(sum(extract(epoch from stop_at-t))/60) as total_min,
      count(distinct t::date) filter(where t>=monday) as week_days,
      count(distinct t::date) filter(where completed)::int as days,
      floor(sum(extract(epoch from finish-t)) filter(where completed)/1800)::int as earned,
      array_agg(distinct to_char(t,'HH24MI')) filter(where completed) ||
      array_agg(distinct to_char(t,'MM-DD')) filter(where completed) ||
      array_agg(distinct 'out'||to_char(finish,'HH24MI')) filter(where completed) as clues
    from visits group by user_id
  )
  select coalesce(jsonb_agg(jsonb_build_object('nickname',p.nickname,'self',p.user_id=uid,
    'avatar',g.avatar,'copies',cardinality(array_positions(g.pulls,g.avatar)),
    'title',case when g.title_until is null or g.title_until>current_date then g.title end,
    'collection',(select count(distinct x) from unnest(g.pulls) x),
    'titles',(select count(*) from jsonb_array_elements(las.member_awards(p.user_id,coalesce(g.pulls,'{}'),
      coalesce(v.days,0),coalesce(v.earned,0),coalesce(v.clues,'{}'))) a where a->>'unlocked'='true' or (a->>'wins')::bigint>0),
    'week',coalesce(v.week_min,0),'previous',coalesce(v.prev_min,0),'month',coalesce(v.month_min,0),
    'total',coalesce(v.total_min,0),'weekDays',coalesce(v.week_days,0))
    order by p.nickname,p.user_id),'[]'::jsonb)
    from las.profiles p left join las.players g on g.member_id=p.user_id
    left join totals v on v.user_id=p.user_id where not p.suspended);
end $$;
notify pgrst,'reload schema';
commit;
