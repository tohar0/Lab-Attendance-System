-- Run only on a local / staging copy with at least one member. All changes roll back.
begin;
set local timezone = 'Asia/Tokyo';
do $$
declare
  m public.members%rowtype;
  who text;
  pin_value text;
  g jsonb;
  first_id int;
begin
  select * into strict m from public.members limit 1;
  who := m.id::text;
  pin_value := coalesce(nullif(m.pin::text,''),'1234');
  delete from public.lab_players where member_id=m.id;
  delete from public.attendance_logs where member_id=m.id;
  insert into public.attendance_logs(member_id,action_type,"timestamp") values
    (m.id,'ENTER','2024-02-22 12:34:00+09'),(m.id,'EXIT','2024-02-22 12:49:00+09'),
    (m.id,'ENTER','2024-02-23 09:00:00+09'),(m.id,'EXIT','2024-02-23 13:45:00+09'),
    (m.id,'ENTER','2024-02-24 09:00:00+09');
  g := public.lab_game(who);
  assert g->>'balance'='30' and g->>'minutes'='0';
  assert g->'awards' @> '[{"name":"猫派","unlocked":true},{"name":"順風満帆","unlocked":true}]'::jsonb;
  begin
    perform public.lab_game(who,'single',null,null,null,0);
    raise exception 'PIN check failed';
  exception when raise_exception then
    if sqlerrm <> 'bad_pin' then raise; end if;
  end;
  g := public.lab_game(who,'single',pin_value,null,null,0);
  assert g->>'balance'='20' and g->>'count'='1';
  first_id := (g->'results'->>0)::int;
  assert first_id between 1 and 119 and first_id <> 6;
  g := public.lab_game(who,'equip',pin_value,first_id,'猫派');
  assert g->>'title'='猫派';
  begin
    perform public.lab_game(who,'ten',pin_value,null,null,1);
    raise exception 'overspend';
  exception when raise_exception then
    if sqlerrm <> 'low_balance' then raise; end if;
  end;
  insert into public.attendance_logs(member_id,action_type,"timestamp")
    values(m.id,'EXIT','2024-02-26 11:00:00+09');
  g := public.lab_game(who,'ten',pin_value,null,null,1);
  assert g->>'balance'='85' and jsonb_array_length(g->'results')=10;
  begin
    perform public.lab_game(who,'ten',pin_value,null,null,1);
    raise exception 'repeat draw';
  exception when raise_exception then
    if sqlerrm <> 'stale_draw' then raise; end if;
  end;

  delete from public.lab_players where member_id=m.id;
  delete from public.attendance_logs where member_id=m.id;
  g := public.lab_game(who);
  assert g->>'balance'='0' and g->>'tickets'='0';
  insert into public.attendance_logs(member_id,action_type,"timestamp") values
    (m.id,'ENTER','2024-02-01 07:00+09'),(m.id,'EXIT','2024-02-01 09:00+09'),
    (m.id,'ENTER','2024-02-01 10:00+09'),(m.id,'EXIT','2024-02-01 13:00+09');
  g := public.lab_game(who);
  assert g->>'balance'='20' and g#>>'{rewards,days}'='1';
  assert public.lab_game(who)->>'balance'='20';
  update public.attendance_logs set "timestamp"='2024-02-01 23:00+09'
    where member_id=m.id and "timestamp"='2024-02-01 13:00+09';
  assert public.lab_game(who)->>'balance'='65';

  delete from public.attendance_logs where member_id=m.id;
  insert into public.attendance_logs(member_id,action_type,"timestamp") values
    (m.id,'ENTER','2024-02-02 23:00+09'),(m.id,'EXIT','2024-02-03 05:00+09');
  g := public.lab_game(who);
  assert g->>'balance'='22' and g#>>'{rewards,days}'='1';
  insert into public.attendance_logs(member_id,action_type,"timestamp")
    values(m.id,'ENTER','2024-02-05 09:00+09');
  assert public.lab_game(who)#>>'{rewards,longest}'='1';

  -- Thirty isolated entries followed by twenty consecutive days ending today.
  delete from public.attendance_logs where member_id=m.id;
  insert into public.attendance_logs(member_id,action_type,"timestamp")
    select m.id,'ENTER',current_date-20-i*2 from generate_series(1,30) as series(i)
    union all select m.id,'ENTER',current_date-i from generate_series(0,19) as series(i);
  g := public.lab_game(who);
  assert g->'rewards' @> '{"days":50,"streak":20,"longest":20,"todayTickets":2,"login":0}'::jsonb;
  assert g->>'tickets'='2' and g->>'balance'='289';
  assert not (g->'awards' @> '[{"name":"研究室の住人","unlocked":true}]'::jsonb);
  g := public.lab_game(who,'ticket',pin_value,null,null,0);
  assert g->>'balance'='289' and g->>'tickets'='1';
  assert (g->'results'->>0)::int in (8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,
    32,33,34,35,36,37,38,39,40,41,42,43,44,45,52,53,54,70,71,72,73,74,100,101,102,103,104);
  begin
    perform public.lab_game(who,'ticket',pin_value,null,null,0);
    raise exception 'repeat ticket';
  exception when raise_exception then
    if sqlerrm <> 'stale_draw' then raise; end if;
  end;
  g := public.lab_game(who,'ticket',pin_value,null,null,1);
  assert g->>'tickets'='0' and g->>'count'='2';
  begin
    perform public.lab_game(who,'ticket',pin_value,null,null,2);
    raise exception 'ticket overspend';
  exception when raise_exception then
    if sqlerrm <> 'low_tickets' then raise; end if;
  end;
  insert into public.attendance_logs(member_id,action_type,"timestamp")
    values(m.id,'ENTER',current_date-20);
  g := public.lab_game(who);
  assert g->'rewards' @> '{"streak":21,"longest":21,"extra":0,"login":5}'::jsonb;
  delete from public.attendance_logs where member_id=m.id and "timestamp">=current_date-1;
  g := public.lab_game(who);
  assert g->'rewards' @> '{"days":49,"streak":0,"longest":19}'::jsonb;
  assert g->>'tickets'='-2' and g->>'count'='2';
end $$;
rollback;
