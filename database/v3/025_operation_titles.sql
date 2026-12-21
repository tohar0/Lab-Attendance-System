-- After 024. Operation discoveries are cosmetic, permanent and account-scoped.
begin;
create table if not exists las.operation_discoveries (
  member_id uuid not null references las.profiles(user_id) on delete cascade,
  operation text not null,
  discovered_at timestamptz not null default now(),
  primary key(member_id,operation)
);
alter table las.operation_discoveries enable row level security;
revoke all on las.operation_discoveries from public,anon,authenticated;

create or replace function las.operation_title_rules()
returns table(operation text,label text,hint text,family text,seq int)
language sql immutable set search_path='' as $$
  values
    ('logo','隠されたスイッチ','LASロゴを8秒以内に10回押す','base',35),
    ('version','開発者の置き土産','設定のバージョン番号を5秒以内に5回押す','base',36),
    ('background','窓の向こう側','ホームの景色の空いている部分を10秒以内に10回押す','base',37),
    ('navigation','好奇心の塊','60秒以内に5つのメインメニューをすべて訪問する','base',38),
    ('roundtrip','優柔不断','ホームと設定を30秒以内に5往復（10回切り替え）する','base',39),
    ('pet','なでなで','ホームの相棒を5秒以内に5回押す','robot',40),
    ('rapid','反乱の始まり','ホームの相棒を20秒以内に30回押す','robot',41),
    ('hold','触れ合い研究','ホームの相棒を3秒以上長押しして離す','robot',42),
    ('patience','不動の観測者','ホームの相棒を10秒以上長押しして離す','robot',43),
    ('jump','宙返りの達人','ホームの相棒を6秒以内に上方向へ3回スワイプする','robot',44),
    ('gravity','重力異常','ホームの相棒を6秒以内に下方向へ3回スワイプする','robot',45),
    ('sway','首をかしげて','ホームの相棒を6秒以内に左右交互に4回スワイプする','robot',46),
    ('circle','回転観測','ホームの相棒を6秒以内に上・右・下・左の順にスワイプする','robot',47),
    ('terminal','システムの裏側','LASロゴを3秒長押しするか10回連打して隠し端末を開く','base',48),
    ('srl','研究室への愛','隠し端末でSRLと入力する','command',49),
    ('debug','開発者気取り','隠し端末でDEBUGと入力する','command',50),
    ('hello','Hello, World!','隠し端末でHELLOと入力する','command',51),
    ('socialrobotics','秘密の合言葉','隠し端末でSOCIALROBOTICSと入力する','command',52),
    ('konami','コマンド入力成功','隠し端末でUUDDLRLRBA（上上下下左右左右BA）と入力する','command',53),
    ('status','稼働確認','隠し端末でSTATUSと入力する','command',54),
    ('theme','着せ替え研究室','設定で3種類のホームテーマを選択する（同一セッション）','base',55),
    ('clock','時を刻む者','ホームの時刻を5秒以内に7回押す','base',56),
    ('date','暦の観測者','ヘッダーの日付を5秒以内に5回押す','base',57),
    ('robot_master','人機共生','相棒への8種類の隠し操作称号をすべて獲得する','master',58),
    ('command_master','隠しコマンドマスター','隠し端末の6種類のコマンド称号をすべて獲得する','master',59),
    ('operation_master','ここまで来るとは','今回追加の25種類の操作系隠し称号をすべて獲得する','master',60)
$$;
revoke all on function las.operation_title_rules() from public,anon,authenticated;

create or replace function las.operation_awards(uid uuid)
returns jsonb language sql stable set search_path='' as $$
  with rules as (select * from las.operation_title_rules()),
  found as (
    select r.* from rules r join las.operation_discoveries d
      on d.operation=r.operation and d.member_id=uid
    where r.family<>'master'
  ), completion as (
    select not exists(select 1 from rules r where r.family='robot'
      and not exists(select 1 from found f where f.operation=r.operation)) as robot,
      not exists(select 1 from rules r where r.family='command'
      and not exists(select 1 from found f where f.operation=r.operation)) as command,
      not exists(select 1 from rules r where r.family<>'master'
      and not exists(select 1 from found f where f.operation=r.operation)) as all_found
  ), unlocked as (
    select * from found union all
    select r.* from rules r cross join completion c
    where (r.operation='robot_master' and c.robot)
      or (r.operation='command_master' and c.command)
      or (r.operation='operation_master' and c.all_found)
  )
  select coalesce(jsonb_agg(jsonb_build_object('name',label,'hint',hint,
    'unlocked',true,'hidden',true,'category','隠し','hiddenNo',seq) order by seq),'[]'::jsonb)
  from unlocked
$$;
revoke all on function las.operation_awards(uuid) from public,anon,authenticated;

-- This accepts only an allowlisted cosmetic operation for the signed-in member.
-- The browser detects gestures; this is not an anti-cheat boundary.
create or replace function public.las_discover(action text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  uid uuid := las.verified_id();
  before_awards jsonb;
begin
  if not exists(select 1 from las.profiles where user_id=uid) then raise exception 'not_member'; end if;
  if not exists(select 1 from las.operation_title_rules() r where r.operation=action and r.family<>'master')
    then raise exception 'invalid_operation'; end if;
  -- verified_id locks this member's profile; concurrent claims for them serialize.
  before_awards:=las.operation_awards(uid);
  insert into las.operation_discoveries(member_id,operation) values(uid,action) on conflict do nothing;
  return (select coalesce(jsonb_agg(a order by (a->>'hiddenNo')::int),'[]'::jsonb)
    from jsonb_array_elements(las.operation_awards(uid)) a
    where not before_awards @> jsonb_build_array(a));
end $$;
revoke all on function public.las_discover(text) from public,anon,authenticated;
grant execute on function public.las_discover(text) to authenticated;

-- Keep the 024 rule definitions and ordering unchanged, appending operation awards.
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
revoke all on function las.member_awards(uuid,int[],int,int,text[]) from public,anon,authenticated;

notify pgrst,'reload schema';
commit;
