-- After 017. Share title eligibility between the game and member summaries.
begin;
create or replace function las.member_awards(uid uuid, pulls int[], days int, earned int, clues text[])
returns jsonb language plpgsql stable set search_path='' set timezone='Asia/Tokyo' as $$
declare
  awards jsonb;
  species int := (select count(distinct x) from unnest(pulls) x where x between 1 and 119 and x<>6);
  normal_pool constant int[] := array[1,2,3,26,27,28,29,30,31,46,47,48,49,50,51,55,56,57,58,59,
    60,61,62,63,64,65,66,67,68,69,85,86,87,88,89,90,91,92,93,94,110,111,112,113,114];
begin
  with rules(label,hint,ok,hidden,category,goal) as (values
    ('はじめの一歩','初めて退室する',days>=1,false,'来室',1),
    ('顔なじみ','10日来室する',days>=10,false,'来室',10),
    ('研究室の住人','累計100時間在室する',earned>=200,false,'在室',100),
    ('運試し','ガチャを引く',cardinality(pulls)>0,false,'ガチャ',1),
    ('収集の神','全118種集める',pulls @> array(select n from generate_series(1,119) as ids(n) where n <> 6),false,'図鑑',118),
    ('三度目の入室','3日来室する',days>=3,false,'来室',3),
    ('いつもの席','5日来室する',days>=5,false,'来室',5),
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
    ('検証の達人','累計200時間在室する',earned>=400,false,'在室',200),
    ('考察の深掘り職人','累計300時間在室する',earned>=600,false,'在室',300),
    ('論文執筆中','累計500時間在室する',earned>=1000,false,'在室',500),
    ('千時間の探究者','累計1000時間在室する',earned>=2000,false,'在室',1000),
    ('抽選入門','ガチャを10回引く',cardinality(pulls)>=10,false,'ガチャ',10),
    ('確率の探究者','ガチャを25回引く',cardinality(pulls)>=25,false,'ガチャ',25),
    ('抽選の常連','ガチャを50回引く',cardinality(pulls)>=50,false,'ガチャ',50),
    ('標本数は百','ガチャを100回引く',cardinality(pulls)>=100,false,'ガチャ',100),
    ('統計屋さん','ガチャを200回引く',cardinality(pulls)>=200,false,'ガチャ',200),
    ('大数の法則','ガチャを300回引く',cardinality(pulls)>=300,false,'ガチャ',300),
    ('小さな研究班','仲間を5種集める',species>=5,false,'図鑑',5),
    ('観察日誌','仲間を15種集める',species>=15,false,'図鑑',15),
    ('図鑑編集部','仲間を30種集める',species>=30,false,'図鑑',30),
    ('ロボット学芸員','仲間を50種集める',species>=50,false,'図鑑',50),
    ('ラボの博物館長','仲間を75種集める',species>=75,false,'図鑑',75),
    ('百機図鑑','仲間を100種集める',species>=100,false,'図鑑',100),
    ('同じものを見ていた','ふたりの視線の先に赤い箱',pulls @> array[10,11],true,'隠し',0),
    ('対話の達人','ふたりの吹き出しを集めよう',pulls @> array[18,19],true,'隠し',0),
    ('共著者','ふたりに届いた採択通知',pulls @> array[22,23],true,'隠し',0),
    ('バグ取り名人','エラーを見つけたふたり',pulls @> array[24,25],true,'隠し',0),
    ('またお前か','同じ顔が何度も…',(select count(*)>=5 from unnest(pulls) x group by x order by count(*) desc limit 1),true,'隠し',0),
    ('主人公補正','最初の一手が伝説に',pulls[1] in (9,22,23,32,33,53,54),true,'隠し',0),
    ('豪運の持ち主','最高レアの仲間を探せ',pulls && array[9,22,23,32,33,53,54],true,'隠し',0),
    ('庶民の味方','いちばん身近な仲間たち',pulls @> normal_pool,true,'隠し',0),
    ('円周率','3.14159…',earned>=628,true,'隠し',0),
    ('Progress Not Found','進捗が見つかりません',earned>=808,true,'隠し',0),
    ('大当たり','スリーセブンの時間',earned>=1554,true,'隠し',0)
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
      select * from rules union all select label,hint,key=any(clues),true,'隠し',0 from calendar
    )
  select jsonb_agg(jsonb_build_object('name',case when hidden and not coalesce(ok,false)
    then null else label end,'hint',hint,'unlocked',coalesce(ok,false),'hidden',hidden,'category',category)
    order by hidden,category,goal,hint) filter(where not hidden or coalesce(ok,false)) into awards from all_rules;

  awards:=las.rank_awards(uid)||awards;
  return awards;
end $$;
revoke all on function las.member_awards(uuid,int[],int,int,text[]) from public,anon,authenticated;

commit;
