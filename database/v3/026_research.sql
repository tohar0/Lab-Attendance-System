-- Run after 025. Existing pulls and balances are preserved.
begin;
alter table las.players
 add column if not exists rp int not null default 0 check(rp>=0),
 add column if not exists pity int not null default 0,
 add column if not exists ultra int not null default 0,
 add column if not exists swaps int not null default 0,
 add column if not exists vouchers int[] not null default '{0,0,0}';
create table if not exists las.mission_claims(
 recipient uuid references las.profiles(user_id) on delete cascade,
 season text, starts date, track text, step int, stones int not null,
 primary key(recipient,season,starts,track,step));
alter table las.mission_claims enable row level security;
revoke all on las.mission_claims from public,anon,authenticated;
create or replace function las.rank_scores(period text, lo date, hi date)
returns table(member uuid,minutes int,place int,stones int,pending boolean)
language sql stable set search_path='' set timezone='Asia/Tokyo' as $$
  with history as (
    select user_id,entered,stamped,confirmed_at,
      lead(stamped) over(partition by user_id order by stamped,entered,id) as finish
    from las.punches where stamped<=now()
  ), totals as (
    select user_id,
      floor(sum(extract(epoch from least(coalesce(finish,now()),hi::timestamptz)
        -greatest(stamped,lo::timestamptz)))/60)::int as mins,
      bool_or(finish is null and coalesce(confirmed_at,stamped)<hi::timestamptz) as waiting
    from history join las.profiles using(user_id)
    where entered and not suspended and not is_admin and stamped<hi and coalesce(finish,now())>lo
    group by user_id
  ), board as (
    select *,rank() over(order by mins desc)::int as pos from totals where mins>0
  )
  select user_id,mins,pos,coalesce((case when period='week' then array[50,35,25,15,10]
    else array[150,100,75,50,25] end)[pos],0),waiting from board
$$;

create or replace function las.missions(person uuid)
returns table(season text,starts date,track text,progress int,goals int[],prizes int[],claimed int[])
language sql stable set search_path='' set timezone='Asia/Tokyo' as $$
 with periods as (
 select kind,date_trunc(kind,now())::date as lo,current_date+1 as hi from las.rank_start
 ), stats as (
 select kind,lo,coalesce(max(minutes) filter(where member=person),0)/60 as hours,
   (select count(distinct stamped::date)::int from las.punches where user_id=person and entered and stamped>=lo and stamped<=now()) as days,
   coalesce(sum(minutes),0)::int/60 as total,count(member)::int as people
 from periods left join lateral las.rank_scores(kind,lo,hi) on true
 group by kind,lo
 )
 select kind,lo,label,val,case when kind='week' then weekly else monthly end,
   case when kind='month' and label in ('在室時間','入室日数') then array[5,10,15] else reward end,
   array(select step from las.mission_claims where recipient=person and season=kind and starts=lo and track=label)
 from stats cross join lateral (values
 ('入室日数',days,array[1,3,4],array[5,10,16],array[2,4,6]),
 ('在室時間',hours,array[10,20,30],array[40,80,120],array[2,4,6]),
 ('共同・在室時間',total,array[200,350,500,700],array[800,1500,2000,2500],array[2,4,6,9]),
 ('共同・参加人数',people,array[10,20,25,30],array[15,20,25,30],array[2,4,6,9])
 ) t(label,val,weekly,monthly,reward)
 where hours>=0 and exists(select from las.profiles where user_id=person and not is_admin and not suspended)
 order by lo desc,kind,label
$$;
revoke all on function las.missions(uuid) from public,anon,authenticated;
create or replace function las.member_awards(uid uuid, pulls int[], days int, earned int, clues text[])
returns jsonb language plpgsql stable set search_path='' set timezone='Asia/Tokyo' as $$
declare
  draws int := cardinality(pulls)-coalesce((select swaps from las.players where member_id=uid),0);
  awards jsonb;
  new_year_visit boolean;
  species int := (select count(distinct x) from unnest(pulls) x where x between 1 and 194 and x<>6);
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
    ('運試し','ガチャを引く',draws>0,false,'ガチャ',1),
    ('抽選入門','ガチャを10回引く',draws>=10,false,'ガチャ',10),
    ('確率の探究者','ガチャを25回引く',draws>=25,false,'ガチャ',25),
    ('抽選の常連','ガチャを50回引く',draws>=50,false,'ガチャ',50),
    ('標本数は百','ガチャを100回引く',draws>=100,false,'ガチャ',100),
    ('統計屋さん','ガチャを200回引く',draws>=200,false,'ガチャ',200),
    ('大数の法則','ガチャを300回引く',draws>=300,false,'ガチャ',300),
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
    ('研究室オールスター','初期の178種をすべて集める',pulls @> array(select n from generate_series(1,179) n where n<>6),false,'図鑑',178),
    ('新章の開拓者','仲間を180種集める',species>=180,false,'図鑑',180),
    ('百九十の絆','仲間を190種集める',species>=190,false,'図鑑',190),
    ('研究室の万博','仲間を193種集める',species>=193,false,'図鑑',193),
    ('同じものを見ていた','ふたりの視線の先に赤い箱',pulls @> array[10,11],true,'隠し',1),
    ('対話の達人','ふたりの吹き出しを集めよう',pulls @> array[18,19],true,'隠し',2),
    ('共著者','ふたりに届いた採択通知',pulls @> array[22,23],true,'隠し',3),
    ('バグ取り名人','エラーを見つけたふたり',pulls @> array[24,25],true,'隠し',4),
    ('またお前か','同じ顔が何度も…',(select count(*)>=5 from unnest(pulls) x group by x order by count(*) desc limit 1),true,'隠し',5),
    ('主人公補正','最初の一手が伝説に',pulls[1] in (9,22,23,32,33,53,54,177,178,179,190,191,192,193,194),true,'隠し',6),
    ('豪運の持ち主','最高レアの仲間を探せ',pulls && array[9,22,23,32,33,53,54,177,178,179,190,191,192,193,194],true,'隠し',7),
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
    ), collections(label,hint,required,category,seq) as (values
    ('Sotaの振付師','Sota全24種を集める',array[10,12,14,16,18,20,22,24,26,28,30,32,34,36,38,40,42,44,46,47,48,49,50,51],'ロボット別',1),
    ('CommUの話し相手','CommU全18種を集める',array[11,13,15,17,19,21,23,25,27,29,31,33,35,37,39,41,43,45],'ロボット別',2),
    ('ハクの素顔を知る者','ハク全13種を集める',array[55,60,65,70,75,80,85,90,95,100,105,110,115],'ロボット別',3),
    ('Pepperの案内役','Pepper全13種を集める',array[56,61,66,71,76,81,86,91,96,101,106,111,116],'ロボット別',4),
    ('キョロと目が合う人','キョロ全13種を集める',array[57,62,67,72,77,82,87,92,97,102,107,112,117],'ロボット別',5),
    ('DOBOTの右腕','DOBOT全13種を集める',array[58,63,68,73,78,83,88,93,98,103,108,113,118],'ロボット別',6),
    ('バックフリップの相棒','バックフリップ全13種を集める',array[59,64,69,74,79,84,89,94,99,104,109,114,119],'ロボット別',7),
    ('プロちゃんと同じ景色','プロちゃん全20種を集める',array[120,123,126,129,132,135,138,141,144,147,150,153,156,159,162,165,168,171,174,177],'ロボット別',8),
    ('スタックちゃんの心を読む者','スタックちゃん全20種を集める',array[121,124,127,130,133,136,139,142,145,148,151,154,157,160,163,166,169,172,175,178],'ロボット別',9),
    ('Whillの専属ドライバー','Whill全20種を集める',array[122,125,128,131,134,137,140,143,146,149,152,155,158,161,164,167,170,173,176,179],'ロボット別',10),
    ('日常のよろこび','Nの相棒全69種を集める',array[1,2,3,26,27,28,29,30,31,46,47,48,49,50,51,55,56,57,58,59,60,61,62,63,64,65,66,67,68,69,85,86,87,88,89,90,91,92,93,94,110,111,112,113,114,120,121,122,123,124,125,126,127,128,129,130,131,132,133,134,135,136,137,138,139,140,141,142,143],'レアリティ別',11),
    ('個性派ぞろい','Rの相棒全45種を集める',array[4,5,7,24,25,75,76,77,78,79,80,81,82,83,84,95,96,97,98,99,105,106,107,108,109,115,116,117,118,119,144,145,146,147,148,149,150,151,152,153,154,155,156,157,158],'レアリティ別',12),
    ('精鋭研究班','SRの相棒全34種を集める',array[10,11,12,13,14,15,18,19,40,41,42,43,70,71,72,73,74,100,101,102,103,104,159,160,161,162,163,164,165,166,167,168,169,170],'レアリティ別',13),
    ('星を束ねる者','SSRの相棒全20種を集める',array[8,16,17,20,21,34,35,36,37,38,39,44,45,52,171,172,173,174,175,176],'レアリティ別',14),
    ('伝説の立会人','URの相棒全10種を集める',array[9,22,23,32,33,53,54,177,178,179],'レアリティ別',15),
    ('Sotaのパレット','Sotaの色違い（基本色を除く）全8種を集める',array[28,30,46,47,48,49,50,51],'カラバリ',16),
    ('CommUのパレット','CommUの色違い（基本色を除く）全2種を集める',array[29,31],'カラバリ',17),
    ('プロちゃんのパレット','プロちゃんの色違い（基本色を除く）全7種を集める',array[123,126,129,132,135,138,141],'カラバリ',18),
    ('スタックちゃんのパレット','スタックちゃんの色違い（基本色を除く）全7種を集める',array[124,127,130,133,136,139,142],'カラバリ',19),
    ('Whillのパレット','Whillの色違い（基本色を除く）全7種を集める',array[125,128,131,134,137,140,143],'カラバリ',20),
    ('Sota・N制覇','SotaのN全9種を集める',array[26,28,30,46,47,48,49,50,51],'ロボット×レア',21),
    ('Sota・SR制覇','SotaのSR全6種を集める',array[10,12,14,18,40,42],'ロボット×レア',22),
    ('Sota・SSR制覇','SotaのSSR全6種を集める',array[16,20,34,36,38,44],'ロボット×レア',23),
    ('Sota・UR制覇','SotaのUR全2種を集める',array[22,32],'ロボット×レア',24),
    ('CommU・N制覇','CommUのN全3種を集める',array[27,29,31],'ロボット×レア',25),
    ('CommU・SR制覇','CommUのSR全6種を集める',array[11,13,15,19,41,43],'ロボット×レア',26),
    ('CommU・SSR制覇','CommUのSSR全6種を集める',array[17,21,35,37,39,45],'ロボット×レア',27),
    ('CommU・UR制覇','CommUのUR全2種を集める',array[23,33],'ロボット×レア',28),
    ('ハク・N制覇','ハクのN全6種を集める',array[55,60,65,85,90,110],'ロボット×レア',29),
    ('ハク・R制覇','ハクのR全5種を集める',array[75,80,95,105,115],'ロボット×レア',30),
    ('ハク・SR制覇','ハクのSR全2種を集める',array[70,100],'ロボット×レア',31),
    ('Pepper・N制覇','PepperのN全6種を集める',array[56,61,66,86,91,111],'ロボット×レア',32),
    ('Pepper・R制覇','PepperのR全5種を集める',array[76,81,96,106,116],'ロボット×レア',33),
    ('Pepper・SR制覇','PepperのSR全2種を集める',array[71,101],'ロボット×レア',34),
    ('キョロ・N制覇','キョロのN全6種を集める',array[57,62,67,87,92,112],'ロボット×レア',35),
    ('キョロ・R制覇','キョロのR全5種を集める',array[77,82,97,107,117],'ロボット×レア',36),
    ('キョロ・SR制覇','キョロのSR全2種を集める',array[72,102],'ロボット×レア',37),
    ('DOBOT・N制覇','DOBOTのN全6種を集める',array[58,63,68,88,93,113],'ロボット×レア',38),
    ('DOBOT・R制覇','DOBOTのR全5種を集める',array[78,83,98,108,118],'ロボット×レア',39),
    ('DOBOT・SR制覇','DOBOTのSR全2種を集める',array[73,103],'ロボット×レア',40),
    ('バックフリップ・N制覇','バックフリップのN全6種を集める',array[59,64,69,89,94,114],'ロボット×レア',41),
    ('バックフリップ・R制覇','バックフリップのR全5種を集める',array[79,84,99,109,119],'ロボット×レア',42),
    ('バックフリップ・SR制覇','バックフリップのSR全2種を集める',array[74,104],'ロボット×レア',43),
    ('プロちゃん・N制覇','プロちゃんのN全8種を集める',array[120,123,126,129,132,135,138,141],'ロボット×レア',44),
    ('プロちゃん・R制覇','プロちゃんのR全5種を集める',array[144,147,150,153,156],'ロボット×レア',45),
    ('プロちゃん・SR制覇','プロちゃんのSR全4種を集める',array[159,162,165,168],'ロボット×レア',46),
    ('プロちゃん・SSR制覇','プロちゃんのSSR全2種を集める',array[171,174],'ロボット×レア',47),
    ('スタックちゃん・N制覇','スタックちゃんのN全8種を集める',array[121,124,127,130,133,136,139,142],'ロボット×レア',48),
    ('スタックちゃん・R制覇','スタックちゃんのR全5種を集める',array[145,148,151,154,157],'ロボット×レア',49),
    ('スタックちゃん・SR制覇','スタックちゃんのSR全4種を集める',array[160,163,166,169],'ロボット×レア',50),
    ('スタックちゃん・SSR制覇','スタックちゃんのSSR全2種を集める',array[172,175],'ロボット×レア',51),
    ('Whill・N制覇','WhillのN全8種を集める',array[122,125,128,131,134,137,140,143],'ロボット×レア',52),
    ('Whill・R制覇','WhillのR全5種を集める',array[146,149,152,155,158],'ロボット×レア',53),
    ('Whill・SR制覇','WhillのSR全4種を集める',array[161,164,167,170],'ロボット×レア',54),
    ('Whill・SSR制覇','WhillのSSR全2種を集める',array[173,176],'ロボット×レア',55)
    ), owned as (
      select array_agg(distinct id) as ids from unnest(pulls) id
    ), all_rules as (
      select * from rules union all select label,hint,key=any(clues),true,'隠し',seq from calendar
      union all
      select label,hint || '（' || (select count(*) from unnest(required) x where x=any(owned.ids))
        || '/' || cardinality(required) || '）', owned.ids @> required,false,category,seq
      from collections cross join owned
    )
  select jsonb_agg(jsonb_build_object('name',case when hidden and not coalesce(ok,false)
    then null else label end,'hint',hint,'unlocked',coalesce(ok,false),'hidden',hidden,'category',category,
    'hiddenNo',case when hidden then goal end)
    order by hidden,case category when '来室' then 1 when '在室' then 2
      when 'ガチャ' then 3 when '図鑑' then 4 else 5 end,goal,hint) filter(where not hidden or coalesce(ok,false)) into awards from all_rules;

  awards:=las.rank_awards(uid)||awards;
  return awards||las.operation_awards(uid);
end $$;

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
  rare_pool constant int[] := array[4,5,7,24,25,75,76,77,78,79,80,81,82,83,84,95,96,97,98,99,105,106,107,108,109,115,116,117,118,119,144,145,146,147,148,149,150,151,152,153,154,155,156,157,158];
  sr_pool constant int[] := array[10,11,12,13,14,15,18,19,40,41,42,43,70,71,72,73,74,100,101,102,103,104,159,160,161,162,163,164,165,166,167,168,169,170];
  ssr_pool constant int[] := array[8,16,17,20,21,34,35,36,37,38,39,44,45,52,171,172,173,174,175,176,180,181,182,183,184,185,186,187,188,189];
  ur_pool constant int[] := array[9,22,23,32,33,53,54,177,178,179,190,191,192,193,194];
  price int;
  tier int;
  available int[];
  mission_list jsonb;
  claimed_now int:=0;
  paid boolean:=operation in ('single','ten');
  pool int[];
  roll int;
  item int;
  awards jsonb;
  before_count int;
begin
  if not exists(select from las.profiles where user_id=uid) then raise exception 'not_member'; end if;
  perform las.settle_rankings();
  if operation is null or operation not in ('view','single','ten','ticket','equip','exchange','voucher','claim') then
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
  state.rp:=coalesce(state.rp,0);
  state.pity:=coalesce(state.pity,0);
  state.ultra:=coalesce(state.ultra,0);
  state.swaps:=coalesce(state.swaps,0);
  state.vouchers:=coalesce(state.vouchers,array[0,0,0]);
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
  if operation='claim' then
    with added as (
      insert into las.mission_claims
      select uid,m.season,m.starts,m.track,k,m.prizes[k]
      from las.missions(uid) m cross join lateral generate_subscripts(m.goals,1) k
      where m.progress>=m.goals[k] and exists(select from las.punches where user_id=uid and entered and stamped>=m.starts and stamped<=now())
      on conflict do nothing returning stones
    ) select coalesce(sum(stones),0) into claimed_now from added;
  end if;
  select coalesce(jsonb_agg(to_jsonb(m)||jsonb_build_object('eligible',exists(select from las.punches where user_id=uid and entered and stamped>=m.starts and stamped<=now()))),'[]') into mission_list from las.missions(uid) m;
  available:=array[((rewards->>'days')::int+25)/50,(rewards->>'days')::int/50-(rewards->>'days')::int/100,(rewards->>'days')::int/100];
  for j in 1..3 loop available[j]:=greatest(0,available[j]-state.vouchers[j]); end loop;
  balance := (select coalesce(sum(stones),0) from las.mission_claims where recipient=uid)+ (select coalesce(sum(quantity),0) from las.management_log
    where management_log.operation='grant' and targets @> array[uid]
      and (management_log.details->>'claim' is distinct from 'true'
        or exists(select from las.opened o where o.token=management_log.request_id and o.recipient=uid))) + (select coalesce(sum(stones),0) from las.rank_results where member=uid)
    + earned + bonus_total - (before_count-state.tickets_used-state.swaps-state.vouchers[1]-state.vouchers[2]-state.vouchers[3])*10;
  tickets_left := tickets_earned-state.tickets_used;
  if operation in ('voucher','exchange') then
    if expected is distinct from before_count then raise exception 'stale_draw'; end if;
    if operation='exchange' then
      price:=case when chosen=any(normal_pool) then 5 when chosen=any(rare_pool) then 10
        when chosen=any(sr_pool) then 20 when chosen=any(ssr_pool) then 40 when chosen=any(ur_pool) then 75 end;
      if price is null or state.rp<price then raise exception 'invalid_exchange'; end if;
      state.rp:=state.rp-price;
      state.swaps:=state.swaps+1;
      results:=array[chosen];
    else
      if chosen is null or chosen not between 1 and 3 or available[chosen]<1 then raise exception 'low_tickets'; end if;
      for j in chosen..3 loop
        pool:=array(select x from unnest(case j when 1 then sr_pool when 2 then ssr_pool else ur_pool end) x where not(x=any(state.pulls)));
        exit when cardinality(pool)>0;
      end loop;
      if cardinality(pool)=0 then raise exception 'complete_pool'; end if;
      results:=array[pool[1+floor(random()*cardinality(pool))::int]];
      state.vouchers[chosen]:=state.vouchers[chosen]+1;
      available[chosen]:=available[chosen]-1;
    end if;
  elsif amount>0 then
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
      roll:=floor(random()*1000);
      if operation='ticket' then roll:=850+floor(random()*150);
      elsif i=10 then roll:=case when roll<960 then 850 when roll<990 then 980 else 995 end;
      end if;
      if paid then
        state.pity:=state.pity+1;
        state.ultra:=state.ultra+1;
        if state.pity>=50 then roll:=greatest(roll,980); end if;
        if state.ultra>=150 then roll:=995; end if;
        if roll>=980 then state.pity:=0; end if;
        if roll>=995 then state.ultra:=0; end if;
        state.rp:=state.rp+1;
      end if;
      pool:=case when roll<550 then normal_pool when roll<850 then rare_pool
        when roll<980 then sr_pool when roll<995 then ssr_pool else ur_pool end;
      item := pool[1+floor(random()*cardinality(pool))::int];
      results := array_append(results,item);
    end loop;
  end if;
  if cardinality(results)>0 then
    state.pulls := state.pulls || results;
    update las.players set rp=state.rp,pity=state.pity,ultra=state.ultra,swaps=state.swaps,vouchers=state.vouchers,pulls=state.pulls,tickets_used=state.tickets_used where member_id=uid;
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
    'rp',state.rp,'pity',state.pity,'ultra',state.ultra,'vouchers',available,
    'missions',mission_list,'received',claimed_now,'swaps',state.swaps,
    'count',cardinality(state.pulls),'results',results,'owned',
    (select coalesce(jsonb_object_agg(x,n),'{}') from
      (select x,count(*) n from unnest(state.pulls) x group by x) inventory));
end $$;

create or replace function public.las_ranking(period text, periods_back int default 0)
returns jsonb language plpgsql security definer set search_path='' set timezone='Asia/Tokyo' as $$
declare
  uid uuid:=las.verified_id();
  lo date;
  hi date;
  step interval;
  frozen boolean;
  eligible boolean;
begin
  if not exists(select from las.profiles where user_id=uid) then raise exception 'not_member'; end if;
  if period is null or period not in ('week','month') or periods_back is null or periods_back not between 0 and 5200
    then raise exception 'invalid_period'; end if;
  step:=case when period='week' then interval '7 days' else interval '1 month' end;
  lo:=(date_trunc(period,current_date)-step*periods_back)::date;
  hi:=(lo+step)::date;
  perform las.settle_rankings();
  select lo>=first_day into eligible from las.rank_start where kind=period;
  select exists(select from las.rank_periods where kind=period and since=lo) into frozen;
  return (
    with scores as (
      select member,minutes,place,stones from las.rank_results where frozen and kind=period and since=lo
      union all
      select member,minutes,place,stones from las.rank_scores(period,lo,hi) where not frozen
    )
    select jsonb_build_object('prizes',case when period='week' then array[50,35,25,15,10] else array[150,100,75,50,25] end,'start',lo,'end',hi-1,'status',
      case when frozen then 'settled' when not eligible then 'archive' when periods_back=0 then 'live' else 'pending' end,
      'rows',coalesce(jsonb_agg(jsonb_build_object('name',p.nickname,'self',s.member=uid,
        'minutes',s.minutes,'place',s.place,'stones',case when eligible then s.stones else 0 end,
        'avatar',g.avatar,'title',case when g.title_until is null or g.title_until>current_date then g.title end)
        order by s.place,p.nickname,s.member),'[]'::jsonb))
    from scores s join las.profiles p on p.user_id=s.member left join las.players g on g.member_id=s.member
    where not p.is_admin
  );
end $$;

notify pgrst,'reload schema';
commit;
