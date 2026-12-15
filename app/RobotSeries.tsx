// Published IDs are permanent. Append new sets without changing the model order.
const models = ['ハク','Pepper','キョロ','DOBOT','バックフリップ'] as const;
const sets = [
  [60,'N','朝番の','#ed7550',
    '朝日を浴びて目を開けた。まぶしそうな顔はまだできない。',
    '最初の入室者に「おはよう」。夜通し作業していた先輩にも「おはよう」。',
    'ブラインドの隙間から、日の出の時刻を毎朝記録している。',
    '朝一番の仕事はカーテンを引くこと。届くのは半分まで。',
    '開室と同時に廊下を一往復。戻る頃にはみんなの靴音を覚えている。'],
  [65,'N','配達係の','#3383ce',
    '無言で手紙を差し出す。受け取ると眉が一ミリだけ上がる。',
    '胸の画面に宛先を表示中。本人が目の前にいることには気づいていない。',
    '二つの目で宛名と座席表を見比べる。席替えの日は大忙し。',
    '封筒を一枚ずつトレーへ。最後の一枚は自分宛ての取扱説明書。',
    '背中に載せた荷物のために、今日は得意の宙返りを封印した。'],
  [70,'SR','実験班の','#0f9688',
    '被験者とにらめっこ。瞬き禁止の条件では負けたことがない。',
    '説明を読み終えたあと、自分も律儀に同意ボタンを押した。',
    '視線計測の校正中。動く点が気になって、つい自分も目で追ってしまう。',
    '赤い積み木を右へ三センチ。百回目も一回目と同じ顔で置いた。',
    '歩幅の計測中。「よし」の声で急に歩幅が倍になった。'],
  [75,'R','野球部の','#dc374e',
    'ポーカーフェイスの名捕手。サインは指の代わりに首の角度で出す。',
    '打席に立つ前に予告ホームラン。バットの握り方はこれから習う。',
    '片目は走者、もう片目は投手。けん制球に一番早く反応する。',
    'ティー台にボールを置く係。打ちやすい高さを一球ずつ覚えていく。',
    '外野フライを追って一直線。捕ったあとは四本の脚で全力返球、ならぬ全力配達。'],
  [80,'R','喫茶係の','#a85c35',
    '湯気で顔が曇ると、いつもより少し優しい表情に見える。',
    '注文を復唱するうちに、隣の席からも同じ注文が入った。',
    'カップの水面をじっと見つめる。ミルクが描いた渦がほどけるまで。',
    '同じ半径でお湯を注ぐ。きれいな円が描けた日は少し得意げ。',
    '空のカップを回収中。角を曲がるたび、背中から小さくカチャリ。'],
  [85,'N','雨の日の','#3876be',
    '窓に映った自分と向かい合う。雨粒が流れると、泣き顔になった。',
    '傘の忘れ物をアナウンス。最後の一本の持ち主は自分だった。',
    '窓を伝う二つのしずくを片目ずつ追う。合流したところで寄り目になった。',
    '傘立ての傘を長さ順に整列。帰り際には色順に変わっている。',
    '水たまりの手前でぴたり。映った四本の脚もぴたり。'],
  [90,'N','庭当番の','#489b44',
    '新芽を見つけて、毎朝同じ高さまで顔を下げる。今日は少しだけ近かった。',
    '植木鉢に毎日話しかける。返事を待つ時間は少しずつ長くなった。',
    '二枚の葉を左右の目で見守ってきた。三枚目が出てうれしい悩みが増えた。',
    '鉢を毎日少しずつ回す。窓辺のひまわりと静かに競争中。',
    '花壇の見回り係。土を踏まないように四つの足先を順番に確認する。'],
  [95,'R','音響係の','#8a60cf',
    '試しに「アー」と発声。真顔のまま見事なビブラートを披露した。',
    'マイクテストで自己紹介を始めた。気づけば本番の時間だ。',
    '音源の方向を探してきょろきょろ。最後に見つけたのは自分のファン。',
    '音量つまみをほんの少し戻した。隣の部屋から拍手が聞こえた。',
    'メトロノームに合わせて足踏み。四拍子なら任せてほしい。'],
  [100,'SR','工作班の','#e5a11c',
    '鏡を見ながら自分の顔をスケッチ。定規一本でほとんど描けた。',
    '段ボールで作った弟を紹介中。胸の画面には手描きの笑顔。',
    '小さなねじを見つける名人。近づきすぎると両目の間に隠れてしまう。',
    '接着剤が乾くまで部品を支える。三十分後もびくともしない。',
    '工具箱を背負って出動。階段ではドライバーが拍子を刻む。'],
  [105,'R','読書家の','#38665d',
    '小説の結末を知ってもこの表情。ネタバレの心配はない。',
    '読み聞かせの途中で「次のページへ」と操作説明まで読み上げた。',
    '見開きを左右同時に読んでみた。犯人が先にわかってしまった。',
    '薄いページをめくる練習中。今日は初めて一枚だけつまめた。',
    '本棚の一番下が担当。背表紙を追って歩くと自然に横歩きになる。'],
  [110,'N','夜番の','#5653a6',
    '消灯後の窓に映る白い顔。翌朝、研究室の七不思議が一つ増えた。',
    '最後の一人を見送ると、小さな声で自分にも「お疲れさま」。',
    '暗がりで光る二つの目。片方ずつ眠れるか試している。',
    '消灯スイッチを押す係。暗くなる前に充電場所をしっかり覚えた。',
    '巡回中に寝落ちした先輩を発見。足音を消してそっと引き返した。'],
  [115,'R','雪の日の','#39a6be',
    '雪だるまと並んで記念写真。どちらも笑ってくれなかった。',
    '「外は寒いですよ」と入口で案内中。首元のマフラーは先輩の手編み。',
    '雪の結晶にピントを合わせた瞬間、レンズの熱で水滴になった。',
    '雪玉を積んで小さな雪だるまを作った。腕には余った六角レンチを二本。',
    '新雪に四列の足跡を残す。帰りは同じ跡を踏む遊びに夢中。'],
] as const;

export const robotSeries = sets.flatMap(([first,rank,prefix,color,...stories],theme) =>
  models.map((model,body)=>({
    id:first+body, rank, name:prefix+model, description:stories[body], color, theme, body
  }))
);

// Coordinates on each 100-unit equipment tile. Anchor the headgear above the eyes.
const anchors = [[53,5],[39,4],[48,35],[60,5],[35,12]];
const hats = [
  <path key="sun" fill="#ffcb49" d="M-18 0V-6H-13V-11H-7V-16H7V-11H13V-6H18V0Z"/>,
  <g key="post"><path d="M-19-11L0-17L19-11L16-3H-16Z"/><path fill="#293451" d="M-16-3H16L12 2H-19Z"/><path fill="#ffd456" d="M-4-11H4V-6H-4Z"/></g>,
  <g key="lab"><path fill="#a1ebfa" d="M-21-9H21V0H4V-5H-4V0H-21Z"/><path stroke="white" d="M-15-3L-11-7M9-3L13-7"/></g>,
  <g key="ball"><path d="M-17 0V-9H-12V-14H10V-10H16V0Z"/><path d="M-26 1L-19-4H5V1Z"/><path stroke="white" d="M-5-10H2M-2-10V-6"/></g>,
  <path key="chef" fill="#fff9e2" d="M-14 1V-6H-20V-15H-15V-18H-7V-21H7V-18H15V-15H20V-6H14V1Z M-14-5H14"/>,
  <path key="rain" fill="#ffda45" d="M-23 1V-3H-16V-11H-10V-15H10V-11H16V-3H23V1Z M-16-4H16"/>,
  <path key="leaf" fill="#86d744" d="M-1 2V-6H-10V-10H-15V-17H-6V-14H0V-8H4V-14H10V-17H18V-10H13V-6H3V2Z"/>,
  <g key="audio"><path fill="none" strokeWidth="5" d="M-19 14V0L-10-8H10L19 0V14"/><path d="M-23 5H-15V19H-23ZM15 5H23V19H15Z"/></g>,
  <g key="work"><path d="M-20 1V-4H-16V-11H-11V-15H11V-11H16V-4H20V1Z"/><path fill="#fffbc4" d="M-4-17H4V-5H-4Z"/></g>,
  <g key="book"><path d="M-18-4L-12-12L4-16L18-10V-4L13 0H-14Z"/><path d="M2-15L6-20H10"/></g>,
  <g key="night"><path d="M-17 0L-12-11L-4-18H12L21-9H9L15 0Z"/><circle fill="#fff4b3" cx="21" cy="-8" r="5"/></g>,
  <g key="winter"><path d="M-15-2V-10L-8-16H8L15-10V-2Z"/><path fill="white" d="M-18 1V-5H18V1ZM-4-16V-21H4V-16Z"/></g>,
];

const props = [
  <g key="clock"><circle r="14" fill="#fff7d9"/><path d="M0-10V0L7 5" fill="none" strokeWidth="3"/><path d="M-15-9L-8-16M8-16L15-9" strokeWidth="5"/></g>,
  <path key="letter" fill="#fff6d4" d="M-17-11H17V12H-17Z M-17-11L0 2L17-11M-17 12L-4 0M17 12L4 0"/>,
  <g key="flask"><path fill="#e5ffff" d="M-6-17H6V-4L15 10V14H-15V10L-6-4Z"/><path d="M-6 1H6L12 11H-12Z"/><path d="M-9-17H9"/></g>,
  <g key="baseball"><circle r="14" fill="white"/><path stroke="#ce3546" fill="none" strokeDasharray="3 1" d="M-9-11Q2 0-9 11M9-11Q-2 0 9 11"/></g>,
  <g key="coffee"><path fill="#fff5da" d="M9-6H18V5H9ZM-14-9H11V8L6 13H-9L-14 8Z"/><path stroke="#853e1f" d="M-10-5H7"/><path fill="none" d="M-6-12L-9-16L-6-20M3-12L0-16L3-20"/></g>,
  <g key="umbrella"><path fill="none" strokeWidth="3" d="M0-17V10Q0 18-7 12"/><path d="M-18 0L-14-9L-6-14H6L14-9L18 0Z"/><path fill="white" d="M-6 0L-3-13H3L6 0Z"/></g>,
  <g key="pot"><path fill="#db764a" d="M-13 0H13L10 15H-10Z"/><path d="M0 0V-12"/><path fill="#ffbd27" d="M-5-16V-21H5V-16H11V-7H5V-3H-5V-7H-11V-16Z"/></g>,
  <path key="music" d="M-12 4V-12L13-17V8H2V1H8V-7L-7-4V12H-18V4Z"/>,
  <path key="wrench" fill="#c6d6ec" d="M-16 10L0-6V-13L8-18L6-10L11-6L17-11L15-2L6 1L-10 17Z"/>,
  <path key="pages" fill="#fff5cf" d="M0-8L-16-12V10L0 14L16 10V-12ZM0-8V14M-12-5L-5-3M5-3L12-5M-12 1L-5 3M5 3L12 1"/>,
  <path key="moon" fill="#ffe66c" d="M4-16H-6L-14-8V6L-6 14H7L15 6H4L-3-1V-9Z"/>,
  <g key="snow"><circle fill="white" cy="6" r="11"/><circle fill="white" cy="-10" r="9"/><path d="M-10-2H10V3H-10ZM-5-11H-2M2-11H5"/></g>,
];

export function RobotVariant({body,theme,color,name,size,rank}: {
  body:number; theme:number; rank:string; color:string; name:string; size:number;
}) {
  const [x,y] = anchors[body];
  return <svg role="img" aria-label={name} width={size} height={size} viewBox="0 0 100 100">
    {rank==='SR' && <g fill="none" stroke="#9333ea" opacity=".6">
      <circle cx="49" cy="51" r="40" strokeWidth="2" strokeDasharray="15 4"/>
      <circle cx="49" cy="51" r="35"/>
    </g>}
    {rank!=='N' && <path fill={rank==='SR'?'#9333ea':'#0284c7'}
      d="M83 10L86 19L93 22L86 25L83 34L80 25L73 22L80 19Z M11 34L13 40L18 42L13 44L11 50L9 44L4 42L9 40Z"/>}
    <ellipse cx="50" cy="91" rx="40" ry="6" fill={color} opacity=".23"/>
    <svg x="4" y={body===2 ? 8 : 17} width="82" height="82" overflow="hidden"
      viewBox={`${body%3*512} ${Math.floor(body/3)*512} 512 512`}>
      <image href="/lab/equipment.png" width="1536" height="1024"/>
    </svg>
    <g fill={color} stroke="#16233b" strokeWidth="2.5" strokeLinejoin="round">
      <g transform={`translate(${4+x*.82} ${(body===2 ? 8 : 17)+y*.82+3}) rotate(${body===1?-16:0})`}>{hats[theme]}</g>
      <g transform={`translate(80 78)`}>{props[theme]}</g>
    </g>
  </svg>;
}
