begin;
-- Match the existing member key type (UUID, numeric or text).
create table public.lab_players as
  select id as member_id from public.members with no data;
alter table public.lab_players
  add primary key (member_id),
  add foreign key (member_id) references public.members(id) on delete cascade,
  add column pulls int[] not null default '{}',
  add column avatar int,
  add column title text;
alter table public.lab_players enable row level security;
revoke all on public.lab_players from public, anon, authenticated;
grant select(member_id, avatar, title) on public.lab_players to anon, authenticated;
create policy lab_badges on public.lab_players for select using(true);

create function public.lab_game(player text, operation text default 'view',
  passcode text default null, chosen int default null, badge text default null,
  expected int default null)
returns jsonb language plpgsql security definer set search_path = '' set timezone = 'Asia/Tokyo'
as $$
declare
  person public.members%rowtype;
  state public.lab_players%rowtype;
  seconds_total numeric;
  days int;
  clues text[];
  earned int;
  amount int := case operation when 'single' then 1 when 'ten' then 10 else 0 end;
  results int[] := '{}';
  normal_pool constant int[] := array[1,2,3,26,27,28,29,30,31,46,47,48,49,50,51,55,56,57,58,59,
    60,61,62,63,64,65,66,67,68,69,85,86,87,88,89,90,91,92,93,94,110,111,112,113,114];
  pool int[];
  roll int;
  item int;
  awards jsonb;
  before_count int;
begin
  select * into strict person from public.members where id::text=player;
  if operation <> 'view' then
    if passcode is distinct from coalesce(nullif(person.pin::text,''),'1234') then
      raise exception 'bad_pin';
    end if;
    insert into public.lab_players(member_id) values(person.id) on conflict do nothing;
    select * into state from public.lab_players where member_id=person.id for update;
  else
    select * into state from public.lab_players where member_id=person.id;
  end if;
  state.pulls := coalesce(state.pulls,'{}');
  before_count := cardinality(state.pulls);
  -- Only consecutive completed pairs. Keep fractions across visits.
  with ordered as (
    select action_type, "timestamp" as t,
      lead(action_type) over w as following, lead("timestamp") over w as finish
    from public.attendance_logs where member_id=person.id and "timestamp" <= now()
    window w as (order by "timestamp",id)
  ), visits as (
    select t, finish from ordered where action_type='ENTER' and following='EXIT' and finish>t
  )
  select coalesce(sum(extract(epoch from finish-t)),0),count(distinct t::date),
    coalesce(array_agg(distinct to_char(t,'HH24MI')),'{}') ||
    coalesce(array_agg(distinct to_char(t,'MM-DD')),'{}') ||
    coalesce(array_agg(distinct 'out'||to_char(finish,'HH24MI')),'{}')
  into seconds_total,days,clues from visits;
  earned := floor(seconds_total/1800);
  if amount>0 then
    if expected is distinct from before_count then raise exception 'stale_draw'; end if;
    if earned < (before_count+amount)*10 then raise exception 'low_balance'; end if;
    for i in 1..amount loop
      roll := floor(random()*1000);
      -- IDs are permanent. N 55%, R 30%, SR 13%, SSR 1.5%, UR 0.5%.
      pool := case when roll<550 then normal_pool
                   when roll<850 then array[4,5,7,24,25,75,76,77,78,79,80,81,82,83,84,95,96,97,98,99,105,106,107,108,109,115,116,117,118,119]
                   when roll<980 then array[10,11,12,13,14,15,18,19,40,41,42,43,70,71,72,73,74,100,101,102,103,104]
                   when roll<995 then array[8,16,17,20,21,34,35,36,37,38,39,44,45,52]
                   else array[9,22,23,32,33,53,54] end;
      item := pool[1+floor(random()*cardinality(pool))::int];
      results := array_append(results,item);
    end loop;
    state.pulls := state.pulls || results;
    update public.lab_players set pulls=state.pulls where member_id=person.id;
  end if;

  with rules(label,hint,ok,hidden) as (values
    ('はじめの一歩','初めて退室する',days>=1,false),
    ('顔なじみ','10日来室する',days>=10,false),
    ('研究室の住人','累計100時間在室する',earned>=200,false),
    ('運試し','ガチャを引く',cardinality(state.pulls)>0,false),
    ('収集の神','全118種集める',state.pulls @> array(select n from generate_series(1,119) as ids(n) where n <> 6),false),
    ('同じものを見ていた','ふたりの視線の先に赤い箱',state.pulls @> array[10,11],true),
    ('対話の達人','ふたりの吹き出しを集めよう',state.pulls @> array[18,19],true),
    ('共著者','ふたりに届いた採択通知',state.pulls @> array[22,23],true),
    ('バグ取り名人','エラーを見つけたふたり',state.pulls @> array[24,25],true),
    ('またお前か','同じ顔が何度も…',(select count(*)>=5 from unnest(state.pulls) x group by x order by count(*) desc limit 1),true),
    ('主人公補正','最初の一手が伝説に',state.pulls[1] in (9,22,23,32,33,53,54),true),
    ('豪運の持ち主','最高レアの仲間を探せ',state.pulls && array[9,22,23,32,33,53,54],true),
    ('庶民の味方','いちばん身近な仲間たち',state.pulls @> normal_pool,true),
    ('円周率','3.14159…',earned>=628,true),
    ('Progress Not Found','進捗が見つかりません',earned>=808,true),
    ('大当たり','スリーセブンの時間',earned>=1554,true)
    ), calendar(label,hint,key) as (values
    ('ラッキーセブン','朝の時計に二つの7','0707'),
    ('末広がり','朝の時計に二つの8','0808'),
    ('時計の広告','針がきれいに開く頃','1010'),
    ('ゾロ目','時計に棒が4本','1111'),
    ('順風満帆','1、2、3、4の順に','1234'),
    ('おやつの時間','カステラと紅茶を','1500'),
    ('定時退社','夕方6時の帰り道','out1800'),
    ('ワンワンワン','年明けに犬が鳴く','01-11'),
    ('チョコより研究','甘い贈り物の日','02-14'),
    ('猫派','にゃんにゃんにゃん','02-22'),
    ('うるうの旅人','たまにしかない日','02-29'),
    ('白いお返し','チョコから1か月','03-14'),
    ('進捗あります','今日だけは信じて','04-01'),
    ('永遠のこども','鯉が空を泳ぐ','05-05'),
    ('星に願いを','天の川を渡る日','07-07'),
    ('無限大','横に倒せばふたつの∞','08-08'),
    ('仮装研究員','お菓子をくれなきゃ','10-31'),
    ('棒状菓子愛好家','暦に棒が4本','11-11'),
    ('聖夜の研究者','サンタが来る前に','12-24'),
    ('研究室が恋人','ツリーの下で','12-25')
    ), all_rules as (
      select * from rules union all select label,hint,key=any(clues),true from calendar
    )
  select jsonb_agg(jsonb_build_object('name',case when hidden and not coalesce(ok,false)
    then null else label end,'hint',hint,'unlocked',coalesce(ok,false),'hidden',hidden)
    order by hidden,hint) into awards from all_rules;

  if operation='equip' then
    if chosen is not null and not (chosen=any(state.pulls)) then raise exception 'locked'; end if;
    if badge is not null and not (awards @> jsonb_build_array(jsonb_build_object('name',badge,'unlocked',true)))
      then raise exception 'locked'; end if;
    state.avatar := chosen;
    state.title := badge;
    update public.lab_players set avatar=chosen,title=badge where member_id=person.id;
  end if;
  return jsonb_build_object('avatar',state.avatar,'title',state.title,'awards',awards,
    'balance',earned-cardinality(state.pulls)*10,'minutes',floor(mod(seconds_total,1800)/60),
    'count',cardinality(state.pulls),'results',results,'owned',
    (select coalesce(jsonb_object_agg(x,n),'{}') from
      (select x,count(*) n from unnest(state.pulls) x group by x) inventory));
end $$;
revoke all on function public.lab_game(text,text,text,int,text,int) from public;
grant execute on function public.lab_game(text,text,text,int,text,int) to anon,authenticated;
commit;
