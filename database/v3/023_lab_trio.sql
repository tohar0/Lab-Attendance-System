-- After 022. Update collection rules and draw pools together.
begin;
create or replace function las.member_awards(uid uuid, pulls int[], days int, earned int, clues text[])
returns jsonb language plpgsql stable set search_path='' set timezone='Asia/Tokyo' as $$
declare
  awards jsonb;
  new_year_visit boolean;
  species int := (select count(distinct x) from unnest(pulls) x where x between 1 and 179 and x<>6);
  normal_pool constant int[] := array[1,2,3,26,27,28,29,30,31,46,47,48,49,50,51,55,56,57,58,59,
    60,61,62,63,64,65,66,67,68,69,85,86,87,88,89,90,91,92,93,94,110,111,112,113,114];
begin
  -- Include the active visit for the two New Year titles, using the JST entry date.
  select coalesce(clues,'{}') || coalesce(array_agg(to_char(t.stamped at time zone 'Asia/Tokyo','MM-DD')),'{}')
    into clues from (select stamped,entered from las.punches where user_id=uid and stamped<=now()
      order by stamped desc,entered desc,id desc limit 1) t where t.entered
      and to_char(t.stamped at time zone 'Asia/Tokyo','MM-DD') in ('12-31','01-01');
  select exists(
    select 1 from las.punches where user_id=uid and entered and stamped<=now()
      and extract(doy from stamped at time zone 'Asia/Tokyo')<=3
  ) into new_year_visit;
  with rules(label,hint,ok,hidden,category,goal) as (values
    ('はじめの一歩','初めて退室する',days>=1,false,'来室',1),
    ('三度目の入室','3日来室する',days>=3,false,'来室',3),
    ('いつもの席','5日来室する',days>=5,false,'来室',5),
    ('顔なじみ','10日来室する',days>=10,false,'来室',10),
    ('ラボの常連','20日来室する',days>=20,false,'来室',20),
    ('白衣が似合う頃','30日来室する',days>=30,false,'来室',30),
    ('研究室の道しるべ','50日来室する',days>=50,false,'来室',50),
    ('ラボの古参','75日来室する',days>=75,false,'来室',75),
    ('百日研究員','100日来室する',days>=100,false,'来室',100),
    ('頼れる先輩','150日来室する',days>=150,false,'来室',150),
    ('研究室の生き字引','200日来室する',days>=200,false,'来室',200),
    ('観察開始','累計1時間在室する',earned>=2,false,'在室',1),
    ('実験準備完了','累計5時間在室する',earned>=10,false,'在室',5),
    ('仮説を立てる人','累計10時間在室する',earned>=20,false,'在室',10),
    ('試作一号機','累計25時間在室する',earned>=50,false,'在室',25),
    ('データの番人','累計50時間在室する',earned>=100,false,'在室',50),
    ('研究室の住人','累計100時間在室する',earned>=200,false,'在室',100),
    ('検証の達人','累計200時間在室する',earned>=400,false,'在室',200),
    ('考察の深掘り職人','累計300時間在室する',earned>=600,false,'在室',300),
    ('再現性の番人','累計400時間在室する',earned>=800,false,'在室',400),
    ('論文執筆中','累計500時間在室する',earned>=1000,false,'在室',500),
    ('査読への挑戦者','累計600時間在室する',earned>=1200,false,'在室',600),
    ('改稿の達人','累計700時間在室する',earned>=1400,false,'在室',700),
    ('採択の立役者','累計800時間在室する',earned>=1600,false,'在室',800),
    ('研究の伝道師','累計900時間在室する',earned>=1800,false,'在室',900),
    ('千時間の探究者','累計1000時間在室する',earned>=2000,false,'在室',1000),
    ('運試し','ガチャを引く',cardinality(pulls)>0,false,'ガチャ',1),
    ('抽選入門','ガチャを10回引く',cardinality(pulls)>=10,false,'ガチャ',10),
    ('確率の探究者','ガチャを25回引く',cardinality(pulls)>=25,false,'ガチャ',25),
    ('抽選の常連','ガチャを50回引く',cardinality(pulls)>=50,false,'ガチャ',50),
    ('標本数は百','ガチャを100回引く',cardinality(pulls)>=100,false,'ガチャ',100),
    ('統計屋さん','ガチャを200回引く',cardinality(pulls)>=200,false,'ガチャ',200),
    ('大数の法則','ガチャを300回引く',cardinality(pulls)>=300,false,'ガチャ',300),
    ('小さな研究班','仲間を5種集める',species>=5,false,'図鑑',5),
    ('観察日誌','仲間を15種集める',species>=15,false,'図鑑',15),
    ('相棒探検隊','仲間を20種集める',species>=20,false,'図鑑',20),
    ('図鑑編集部','仲間を30種集める',species>=30,false,'図鑑',30),
    ('ロボット調査員','仲間を40種集める',species>=40,false,'図鑑',40),
    ('ロボット学芸員','仲間を50種集める',species>=50,false,'図鑑',50),
    ('研究室の収集家','仲間を60種集める',species>=60,false,'図鑑',60),
    ('ロボット鑑定士','仲間を70種集める',species>=70,false,'図鑑',70),
    ('ラボの博物館長','仲間を75種集める',species>=75,false,'図鑑',75),
    ('図鑑の編纂者','仲間を80種集める',species>=80,false,'図鑑',80),
    ('ロボット大百科','仲間を90種集める',species>=90,false,'図鑑',90),
    ('百機図鑑','仲間を100種集める',species>=100,false,'図鑑',100),
    ('殿堂の案内人','仲間を110種集める',species>=110,false,'図鑑',110),
    ('収集の神','初期の118種をすべて集める',pulls @> array(select n from generate_series(1,119) as ids(n) where n <> 6),false,'図鑑',118),
    ('図鑑第二巻','仲間を120種集める',species>=120,false,'図鑑',120),
    ('研究室の顔なじみ','仲間を130種集める',species>=130,false,'図鑑',130),
    ('百四十の出会い','仲間を140種集める',species>=140,false,'図鑑',140),
    ('大所帯のまとめ役','仲間を150種集める',species>=150,false,'図鑑',150),
    ('名札の達人','仲間を160種集める',species>=160,false,'図鑑',160),
    ('大図鑑の監修者','仲間を170種集める',species>=170,false,'図鑑',170),
    ('研究室オールスター','全178種集める',species>=178,false,'図鑑',178),
    ('同じものを見ていた','ふたりの視線の先に赤い箱',pulls @> array[10,11],true,'隠し',1),
    ('対話の達人','ふたりの吹き出しを集めよう',pulls @> array[18,19],true,'隠し',2),
    ('共著者','ふたりに届いた採択通知',pulls @> array[22,23],true,'隠し',3),
    ('バグ取り名人','エラーを見つけたふたり',pulls @> array[24,25],true,'隠し',4),
    ('またお前か','同じ顔が何度も…',(select count(*)>=5 from unnest(pulls) x group by x order by count(*) desc limit 1),true,'隠し',5),
    ('主人公補正','最初の一手が伝説に',pulls[1] in (9,22,23,32,33,53,54,177,178,179),true,'隠し',6),
    ('豪運の持ち主','最高レアの仲間を探せ',pulls && array[9,22,23,32,33,53,54,177,178,179],true,'隠し',7),
    ('庶民の味方','いちばん身近な仲間たち',pulls @> normal_pool,true,'隠し',8),
    ('円周率','3.14159…',earned>=628,true,'隠し',9),
    ('Progress Not Found','進捗が見つかりません',earned>=808,true,'隠し',10),
    ('大当たり','スリーセブンの時間',earned>=1554,true,'隠し',11),
    ('三が日の研究者','年明けの3日間に研究室へ',new_year_visit,true,'隠し',34)
    ), calendar(label,hint,key,seq) as (values
    ('ラッキーセブン','朝の時計に二つの7','0707',12),
    ('末広がり','朝の時計に二つの8','0808',13),
    ('時計の広告','針がきれいに開く頃','1010',14),
    ('ゾロ目','時計に棒が4本','1111',15),
    ('順風満帆','1、2、3、4の順に','1234',16),
    ('おやつの時間','カステラと紅茶を','1500',17),
    ('定時退社','夕方6時の帰り道','out1800',18),
    ('研究初め','新年最初の一歩','01-01',19),
    ('ワンワンワン','年明けに犬が鳴く','01-11',20),
    ('チョコより研究','甘い贈り物の日','02-14',21),
    ('猫派','にゃんにゃんにゃん','02-22',22),
    ('うるうの旅人','たまにしかない日','02-29',23),
    ('白いお返し','チョコから1か月','03-14',24),
    ('進捗あります','今日だけは信じて','04-01',25),
    ('永遠のこども','鯉が空を泳ぐ','05-05',26),
    ('星に願いを','天の川を渡る日','07-07',27),
    ('無限大','横に倒せばふたつの∞','08-08',28),
    ('仮装研究員','お菓子をくれなきゃ','10-31',29),
    ('棒状菓子愛好家','暦に棒が4本','11-11',30),
    ('聖夜の研究者','サンタが来る前に','12-24',31),
    ('研究室が恋人','ツリーの下で','12-25',32),
    ('研究納め','除夜の鐘が鳴る前に','12-31',33)
    ), all_rules as (
      select * from rules union all select label,hint,key=any(clues),true,'隠し',seq from calendar
    )
  select jsonb_agg(jsonb_build_object('name',case when hidden and not coalesce(ok,false)
    then null else label end,'hint',hint,'unlocked',coalesce(ok,false),'hidden',hidden,'category',category,
    'hiddenNo',case when hidden then goal end)
    order by hidden,case category when '来室' then 1 when '在室' then 2
      when 'ガチャ' then 3 when '図鑑' then 4 else 5 end,goal,hint) filter(where not hidden or coalesce(ok,false)) into awards from all_rules;

  awards:=las.rank_awards(uid)||awards;
  return awards;
end $$;
revoke all on function las.member_awards(uuid,int[],int,int,text[]) from public,anon,authenticated;

create or replace function las.game_for(uid uuid, operation text default 'view',
  chosen int default null, badge text default null,
  expected int default null)
returns jsonb language plpgsql security definer set search_path = '' set timezone = 'Asia/Tokyo'
as $$
declare
  state las.players%rowtype;
  seconds_total numeric;
  days int;
  clues text[];
  earned int;
  bonus_total int;
  balance bigint;
  tickets_earned int;
  tickets_left int;
  rewards jsonb;
  amount int := case operation when 'ticket' then 1 when 'single' then 1 when 'ten' then 10 else 0 end;
  results int[] := '{}';
  normal_pool constant int[] := array[1,2,3,26,27,28,29,30,31,46,47,48,49,50,51,55,56,57,58,59,
    60,61,62,63,64,65,66,67,68,69,85,86,87,88,89,90,91,92,93,94,110,111,112,113,114,120,121,122,123,124,125,126,127,128,129,130,131,132,133,134,135,136,137,138,139,140,141,142,143];
  pool int[];
  roll int;
  item int;
  awards jsonb;
  before_count int;
begin
  if not exists(select from las.profiles where user_id=uid) then raise exception 'not_member'; end if;
  perform las.settle_rankings();
  if operation is null or operation not in ('view','single','ten','ticket','equip') then
    raise exception 'invalid_operation';
  end if;
  if operation <> 'view' then
    perform 1 from las.profiles where user_id=uid for update;
    insert into las.players(member_id) values(uid) on conflict do nothing;
    select * into state from las.players where member_id=uid for update;
  else
    select * into state from las.players where member_id=uid;
  end if;
  if state.title_until<=current_date then state.title:=null; end if;
  state.pulls := coalesce(state.pulls,'{}');
  state.tickets_used := coalesce(state.tickets_used,0);
  before_count := cardinality(state.pulls);
  -- Only consecutive completed pairs. Keep fractions across visits.
  with ordered as (
    select case when entered then 'ENTER' else 'EXIT' end as action_type, stamped as t,
      lead(case when entered then 'ENTER' else 'EXIT' end) over w as following,
      lead(stamped) over w as finish
    from las.punches where user_id=uid and stamped <= now()
    window w as (order by stamped,entered,id)
  ), visits as (
    select t, finish from ordered where action_type='ENTER' and following='EXIT' and finish>t
  ), entry_days as (
    select distinct t::date as d from ordered where action_type='ENTER'
  ), numbered as (
    select d, row_number() over(order by d)::int as n from entry_days
  ), runs as (
    -- Consecutive dates share a date-minus-index key.
    select d,n,row_number() over(partition by d-n order by d)::int as streak from numbered
  ), login_rewards as (
    select d,streak,
      case when n%50=0 then 0 when n%10=0 then 10 else 5 end as login,
      case when streak%20 in (2,3,4,5,10) then streak%20 else 0 end as extra,
      (n%50=0)::int + (streak%20=0)::int as tickets
    from runs
  ), daily as (
    -- Split completed sessions at midnight in the function's Asia/Tokyo timezone.
    select midnight::date as d,
      sum(extract(epoch from least(finish,midnight+interval '1 day')-greatest(t,midnight))) as seconds_in_day
    from visits cross join lateral generate_series(date_trunc('day',t),
      finish-interval '1 microsecond',interval '1 day') as cuts(midnight)
    group by midnight::date
  ), daily_rewards as (
    select d,seconds_in_day,
      case when seconds_in_day>=43200 then 30 when seconds_in_day>=28800 then 15
           when seconds_in_day>=14400 then 5 else 0 end as daily_bonus
    from daily
  ), summary as (
    select coalesce(sum(coalesce(login,0)+coalesce(extra,0)+coalesce(daily_bonus,0)),0) as bonus,
      coalesce(sum(tickets),0) as ticket_count,
      jsonb_build_object(
        'days',count(streak),'longest',coalesce(max(streak),0),
        'streak',coalesce((array_agg(streak order by d desc)
          filter(where streak is not null and d>=current_date-1))[1],0),
        'todayMinutes',coalesce(floor(max(seconds_in_day) filter(where d=current_date)/60),0),
        'login',coalesce(max(login) filter(where d=current_date),0),
        'extra',coalesce(max(extra) filter(where d=current_date),0),
        'daily',coalesce(max(daily_bonus) filter(where d=current_date),0),
        'todayTickets',coalesce(max(tickets) filter(where d=current_date),0)
      ) as details
    from login_rewards full join daily_rewards using(d)
  ), attendance as (
    select coalesce(sum(extract(epoch from finish-t)),0) as total,count(distinct t::date) as completed,
      coalesce(array_agg(distinct to_char(t,'HH24MI')),'{}') ||
      coalesce(array_agg(distinct to_char(t,'MM-DD')),'{}') ||
      coalesce(array_agg(distinct 'out'||to_char(finish,'HH24MI')),'{}') as marks
    from visits
  )
  select total,completed,marks,bonus,ticket_count,details
    into seconds_total,days,clues,bonus_total,tickets_earned,rewards
    from attendance cross join summary;
  earned := floor(seconds_total/1800);
  balance := (select coalesce(sum(quantity),0) from las.management_log
    where management_log.operation='grant' and targets @> array[uid]
      and (management_log.details->>'claim' is distinct from 'true'
        or exists(select from las.opened o where o.token=management_log.request_id and o.recipient=uid))) + (select coalesce(sum(stones),0) from las.rank_results where member=uid)
    + earned + bonus_total - (before_count-state.tickets_used)*10;
  tickets_left := tickets_earned-state.tickets_used;
  if amount>0 then
    if expected is distinct from before_count then raise exception 'stale_draw'; end if;
    if operation='ticket' then
      if tickets_left<1 then raise exception 'low_tickets'; end if;
      state.tickets_used := state.tickets_used+1;
      tickets_left := tickets_left-1;
    else
      if balance<amount*10 then raise exception 'low_balance'; end if;
      balance := balance-amount*10;
    end if;
    for i in 1..amount loop
      -- Guaranteed pulls use the top 150 slots (SR:SSR:UR = 130:15:5).
      roll := case when operation='ticket' then 850+floor(random()*150) else floor(random()*1000) end;
      -- IDs are permanent. N 55%, R 30%, SR 13%, SSR 1.5%, UR 0.5%.
      pool := case when roll<550 then normal_pool
                   when roll<850 then array[4,5,7,24,25,75,76,77,78,79,80,81,82,83,84,95,96,97,98,99,105,106,107,108,109,115,116,117,118,119,144,145,146,147,148,149,150,151,152,153,154,155,156,157,158]
                   when roll<980 then array[10,11,12,13,14,15,18,19,40,41,42,43,70,71,72,73,74,100,101,102,103,104,159,160,161,162,163,164,165,166,167,168,169,170]
                   when roll<995 then array[8,16,17,20,21,34,35,36,37,38,39,44,45,52,171,172,173,174,175,176]
                   else array[9,22,23,32,33,53,54,177,178,179] end;
      item := pool[1+floor(random()*cardinality(pool))::int];
      results := array_append(results,item);
    end loop;
    state.pulls := state.pulls || results;
    update las.players set pulls=state.pulls,tickets_used=state.tickets_used where member_id=uid;
  end if;

  awards:=las.member_awards(uid,state.pulls,days,earned,clues);
  if operation='equip' then
    if chosen is not null and not (chosen=any(state.pulls)) then raise exception 'locked'; end if;
    if badge is not null and not (awards @> jsonb_build_array(jsonb_build_object('name',badge,'unlocked',true)))
      then raise exception 'locked'; end if;
    state.avatar := chosen;
    state.title := badge;
    update las.players set avatar=chosen,title=badge,
      title_until=case when badge is not null and awards @> jsonb_build_array(jsonb_build_object('name',badge,'limited',true))
        then (date_trunc('month',current_date)+interval '1 month')::date end where member_id=uid;
  end if;
  return jsonb_build_object('avatar',state.avatar,'title',state.title,'awards',awards,
    'badges',(select coalesce(jsonb_agg(jsonb_build_object(
      'nickname',p.nickname,'avatar',g.avatar,'title',case when g.title_until is null or g.title_until>current_date then g.title end) order by p.nickname,p.user_id),'[]'::jsonb)
      from las.profiles p left join las.players g on g.member_id=p.user_id
      where not p.is_admin and (select entered from las.punches where user_id=p.user_id order by stamped desc,entered desc,id desc limit 1)),
    'milestones',jsonb_build_array(4,8,12),'rewards',rewards,'tickets',greatest(tickets_left,0),'balance',greatest(balance,0),'minutes',floor(mod(seconds_total,1800)/60),
    'count',cardinality(state.pulls),'results',results,'owned',
    (select coalesce(jsonb_object_agg(x,n),'{}') from
      (select x,count(*) n from unnest(state.pulls) x group by x) inventory));
end $$;

notify pgrst,'reload schema';
commit;
