import { labTrio } from './LabTrio';
import {useId} from 'react';
import bond from './Bond.module.css';
import { RobotVariant, robotSeries } from './RobotSeries';
// Persistent IDs match lab_game. Replace a sprite with a local transparent PNG via image.
type Character = { variant?: { body:number; theme:number }; name: string; description: string; rank: string; color: string; pixels: string; image?: string; sprite?: { sheet: string; column: number; row: number } };
export const characters: Record<number, Character> = {
  54: { name: '双葉の守護者アール', description: '「ちょっと試してみようか」の一言で目を覚ます。まだ誰も気づいていない研究の芽を、金の眼鏡で見つけ出す。', rank: 'UR', image: '/lab/guardian.png', color: '', pixels: '' },
  52: { name: 'ふたばのアール', description: '研究室のロゴから抜け出したR。面白い研究の話が聞こえると、アンテナより先に双葉が揺れる。', rank: 'SSR', image: '/lab/srl-face.svg', color: '', pixels: '' },
  53: { name: 'SRLの紋章', description: 'SとLの間が、アールの指定席。三文字そろったところで、今日のゼミが始まる。', rank: 'UR', image: '/lab/srl.svg', color: '', pixels: '' },
  1: { name: 'ねじまる', description: '組み立てが終わると、机の上に一匹だけ残っている。', rank: 'N', color: '#94a3b8', pixels:
    '..######../.#wwwwww#./.#c#cc#c#./.###pp###./...#cc#.../..#wwwc#../...#cc#.../..#wwwc#../....##....' },
  2: { name: 'マグすけ', description: '実験が始まると満タン。終わる頃には、すっかりアイスコーヒー。', rank: 'N', color: '#f97366', pixels:
    '..p..p..../...p..p.../..p..p..../.#######../#wwwwwww##/#wc#cc#c#c#/#wccppcc#c#/#ccccccc##/.#######..' },
  3: { name: 'ケーブルン', description: 'ひと晩で仲間と絡まる。ほどくと、なぜか一本多い。', rank: 'N', color: '#22c5a3', pixels:
    '..#..#..../..#..#..../.######.../.#wccc#.../.##cc##..#/.#cppc#.#c#/..####..#c#/....#...#c#/....#ccc#../.....###...' },
  4: { name: 'ピコレンズ', description: '小さなまばたきも見逃さない。レンズのふたが開いていれば。', rank: 'R', color: '#38bdf8', pixels:
    '...###..../..#pwp#.../.#######../#wwccccc#./#c##pp##c#/#c#pwcc#c#/#c#pccc#c#/.#######../..##..##..' },
  5: { name: 'めもりん', description: '「最終版」と名のつくファイルを七つ大切に預かっている。', rank: 'R', color: '#a3e635', pixels:
    '..######../..#w##w#../..#wwww#../.########./.#wccccw#./.#c#cc#c#./.#ccppcc#./.########./..##..##..' },
  7: { name: 'バグイーター', description: '再現性のあるバグが好物。たまに出るやつは捕まえられない。', rank: 'R', color: '#c084fc', pixels:
    '.#......#./..#....#../..######../.#wccccw#./##c#cc#c##/#c######c#/.#w#ww#w#./..#cccc#../.##.##.##.' },
  8: { name: '博士ロボ', description: '「素朴な疑問ですが」と切り出すと、会場の背筋が伸びる。', rank: 'SSR', color: '#fb923c', pixels:
    '....pp..../..######../##########/p.######../p#wwwwww#./.#c#cc#c#./.#wwppww#./..#wwww#../.#wc##cw#./.###..###.' },
  9: { name: '金翼のゼロ', description: '誤差がゼロになった夜だけ現れる。まず計測器の電源を確かめよう。', rank: 'UR', color: '#facc15', pixels:
    '....ppp..../.#..pwp..#./.#c#####c#./p.#wwcww#.p/cc##pcp##cc/wc#c###c#cw/.cc#wpw#cc./..#ccpcc#../.#c#ccc#c#./.##.#.#.##./...pp.pp...' },
};

// Permanent ID, rarity, sheet, column, then Sota and CommU entries.
const themes = [
  [10, 'SR', 'hri', 0,
    ['あれ見てSota', '赤い箱を指して、きみの視線が追いつくまで待っている。'],
    ['見つけたCommU', '箱を見たあと、もう一度きみを見る。「これだよね？」の合図。'],
  ],
  [12, 'SR', 'hri', 1,
    ['遠隔パイロットSota', 'ジョイスティックを倒すと、隣の部屋で誰かが手を振る。'],
    ['中継係CommU', '画面越しの相棒と息ぴったり。たまに笑い声だけ遅れて届く。'],
  ],
  [14, 'SR', 'hri', 2,
    ['気持ちの色見本Sota', '声の調子を色で記録する。「うれし泣き」は何色だろう。'],
    ['表情読みのCommU', '笑顔の奥のため息に気づいて、相づちをひとつゆっくりにした。'],
  ],
  [16, 'SSR', 'hri', 3,
    ['ひらめきSota', '頭の中で言葉をつなぐ。「進捗」に続く一語をずっと考えている。'],
    ['文脈屋CommU', '「いつもの」で話が通じる。新しいチャットを開くまでは。'],
  ],
  [18, 'SR', 'research', 0,
    ['おしゃべりSota', '「結論から言うと」のあとに、研究背景が三分続く。'],
    ['合いの手CommU', '話し終わりの一拍を待って「それで？」。つい続きを話してしまう。'],
  ],
  [20, 'SSR', 'research', 1,
    ['ポスター番Sota', '遠くから目が合うと、すかさずグラフの前を空けてくれる。'],
    ['登壇中のCommU', '練習では時間ぴったり。本番では拍手の分だけ延長した。'],
  ],
  [22, 'UR', 'research', 2,
    ['採択の朝Sota', '通知を三度読み返した。四度目は研究室のみんなに読み上げた。'],
    ['吉報配達CommU', '共著者全員に知らせたい。封を開けた時点でもう顔に出ている。'],
  ],
  [24, 'R', 'research', 3,
    ['赤窓Sota', 'エラーを一つ閉じたら二つ増えた。今日は増殖の実験ということにした。'],
    ['虫めがねCommU', '一時間かけて全角スペースを発見。犯人は昨日の自分だった。'],
  ],
  [26, 'N', 'base', 0,
    ['はじめましてSota', 'ほっぺの横に手をそろえて待機中。挨拶を返してもらうのが好き。'],
    ['小首かしげのCommU', '初対面でも、ちょっと首を傾けるだけで話の続きを引き出す。'],
  ],
  [28, 'N', 'color', 0,
    ['桜色Sota', '新入生の名前を練習中。春だけは起動音も少し弾む。'],
    ['桃色CommU', '自己紹介で緊張している人を見つけると、先に手を振る。'],
  ],
  [30, 'N', 'color', 1,
    ['深海ミントSota', '考えごとが長引くと、目のリングが海のように静かに光る。'],
    ['薄荷のCommU', '会議が煮詰まる頃、絶妙な間で休憩を提案する。'],
  ],
  [32, 'UR', 'color', 2,
    ['黒金のSota', '金色の胸章を磨いて登場。最初の仕事はマイクテスト。'],
    ['黒曜のCommU', '照明を落とした実験室で、金の手首が相づちの軌跡を描く。'],
  ],
  [34, 'SSR', 'outfit', 0,
    ['白衣のSota', '仮説が浮かぶと胸ポケットへ。ペンを取るのは人に頼む。'],
    ['実験主任CommU', '手順書を指差し確認。眼鏡を掛けると声まで少し丁寧になる。'],
  ],
  [36, 'SSR', 'outfit', 1,
    ['宵祭りSota', '花火を指すタイミングを練習した。本番では音に驚いて出遅れた。'],
    ['花浴衣のCommU', '屋台のざわめきの中でも、きみの「もう一周」を聞き逃さない。'],
  ],
  [38, 'SSR', 'outfit', 2,
    ['聖夜のSota', 'プレゼントを渡す動きを何度も再生。受け取る役も募集中。'],
    ['サンタのCommU', '願い事を聞くのが上手。袋より先に会話ログがいっぱいになった。'],
  ],
  [40, 'SR', 'experiment', 0,
    ['仮想探検家Sota', 'ゴーグルの向こうで自分と対面。どちらが先に挨拶するか実験中。'],
    ['視線追跡CommU', '光る点をじっと見つめる。校正が終わると真っ先にきみを見る。'],
  ],
  [42, 'SR', 'experiment', 1,
    ['聞き上手Sota', '言葉が途切れても急かさない。次の一言が出るまでそっと待つ。'],
    ['余韻のCommU', '「うん」の長さを調整中。今日は少しだけ長く、やわらかく。'],
  ],
  [44, 'SSR', 'experiment', 2,
    ['光点ダンサーSota', '肩と腕にマーカーを付けてひと踊り。手を重ねると点が一つ消える。'],
    ['まねっこCommU', 'カメラで捉えた手の動きをお返し。右手か左手かで毎回迷う。'],
  ],
] as const;

for (const [first, rank, sheet, column, sota, commu] of themes) {
  [sota, commu].forEach(([name, description], row) => {
    characters[first+row] = { name, description, rank, color:'', pixels:'', sprite:{ sheet, column, row } };
  });
}

// ID 6 is retired. Keep the remaining IDs stable across catalogue updates.
const shells = [
  ['紅のSota', '発表練習の応援係。残り一分になると、両手を振って知らせてくれる。'],
  ['ひまわりSota', '話し声のする方へくるり。大勢で囲むと、どこを向くか少し迷う。'],
  ['若葉のSota', '研究室の入室マークとおそろいの緑。今日も入口で「おはよう」を待っている。'],
  ['空色Sota', '窓の外を見上げると、つられてみんなも見上げる。共同注意の小さな実験。'],
  ['すみれ色Sota', 'うなずきの深さを練習中。感心しすぎると、そのままお辞儀になる。'],
  ['銀のSota', '静止していると計測機器に間違われる。突然しゃべると、たいてい驚かれる。'],
] as const;

shells.forEach(([name, description], i) => {
  characters[46+i] = {
    name, description, rank:'N', color:'', pixels:'',
    sprite:{ sheet:'sota-shells', column:i%3, row:Math.floor(i/3) }
  };
});

const equipment = [
  ['白面のハク', '表情はいつも真顔。目が合ったかどうかは、実験後のアンケートで確かめる。'],
  ['首かしげPepper', '質問を聞くたびに首をかしげる。今日は「充電した？」で一番傾いた。'],
  ['青い瞳のキョロ', '棚の上で視線合わせの練習中。目をそらすタイミングまで研究している。'],
  ['几帳面なDOBOT', 'いつも同じ場所に手を伸ばす。実験台を動かした日は、ちょっとだけ空振りする。'],
  ['バックフリップ', 'お手を覚えたばかり。どの脚を上げるかは、毎回みんなで相談する。'],
] as const;

equipment.forEach(([name, description], i) => {
  characters[55+i] = { name, description, rank:'N', color:'', pixels:'',
    sprite:{sheet:'equipment', column:i%3, row:Math.floor(i/3)} };
});

for (const {id,name,description,color,body,theme,rank} of robotSeries) {
  characters[id] = { name, description, rank, color, pixels:'', variant:{body,theme} };
}

labTrio.forEach(([rank, ...entries], row) => {
  entries.forEach(([name, description], column) => {
    characters[120 + row * 3 + column] = {
      name, description, rank, color:'', pixels:'',
      sprite:{sheet:'trio'+Math.floor(row/5), row:row%5, column}
    };
  });
});

const legends = [
  ['仮面舞踏会のハク','仮面で顔を隠しても、首を傾げる角度ですぐにばれてしまう。'],
  ['執事のPepper','紅茶を運んで三往復。最後の一杯は徹夜の君へ。'],
  ['天体観測のキョロ','片目は望遠鏡に、もう片目は流れ星を待つ君に。'],
  ['寿司職人のDOBOT','シャリは一粒単位で調整。わさびの量だけは勘に頼る。'],
  ['救助隊のバックフリップ','瓦礫の向こうの小さな音を拾い、四本の脚で道を拓く。'],
  ['月光のハク','月が満ちるたびに、表情のレパートリーがひとつ増える。'],
  ['指揮者のPepper','タクトの一振りで、研究室中のモーターが和音を奏でる。'],
  ['名探偵のキョロ','プリン消失事件を解決した。決め手はスプーンに映った犯人の顔。'],
  ['書道家のDOBOT','何万回も練習した「心」。最後の一画だけは毎回違う。'],
  ['忍者のバックフリップ','足音を消して天井裏へ。起動音を切り忘れた。'],
  ['感情を宿したハク','初めて笑った夜、ログには一行だけ「また明日」と残っていた。'],
  ['黄金の案内人Pepper','灯りを掲げて導く先は、誰も踏み入れたことのない研究領域。'],
  ['千里眼のキョロ','第三の目が見通すのは、まだ言葉にならない問い。'],
  ['匠のDOBOT','一打ごとに火花が舞う。鍛え上げたのは次の自分の手。'],
  ['伝説のバックフリップ','宙返りの軌跡が炎の翼となり、夜空に不死鳥を描く。'],
];
legends.forEach(([name,description],index)=>{
  characters[180+index]={name,description,rank:index<10?'SSR':'UR',color:'',pixels:'',
    sprite:{sheet:'legends',row:Math.floor(index/5),column:index%5}};
});

// Keep highlights clear of the face and the upper-right level badge.
const glints=[[17,19,1],[85,73,.85],[25,84,.58],[90,39,.6],[10,54,.72],
  [54,89,.5],[39,10,.55],[73,55,.48],[36,68,.35],[68,84,.64]];

export function Pixel({id,size=40,copies=1}:{id:number;size?:number;copies?:number}){
  const key='avatar-'+useId().replace(/:/g,'');
  const c=characters[id];
  if(!c)return null;
  const level=Math.min(5,Math.max(0,copies-1));
  const rare=c.rank==='SSR'||c.rank==='UR';
  const ink=c.rank==='UR'?'url(#'+key+'rim)':rare?'#e89a14':c.rank==='SR'?'#9333ea':c.rank==='R'?'#0284c7':'#459364';
  return <svg className={bond.frame} role="img" aria-label={c.name+' '+c.rank+(level?' 強化'+level:'')}
    data-rank={c.rank} data-level={level} width={size} height={size} viewBox="0 0 100 100">
    {c.rank==='UR'&&<defs>
      <linearGradient id={key+'rim'} x2="1" y2="1">
        {['#fb4888','#ffb923','#34d399','#39c8ff','#8651f4','#ff54ad'].map((color,i)=>
          <stop key={color} offset={i/5} stopColor={color}/>)}
      </linearGradient>
    </defs>}
    <g aria-hidden="true" fill={ink}>
      {(c.rank==='SR'||rare)&&<g fill="none" stroke={ink} opacity={rare?1:.6}>
        <circle className={bond.orbit} cx="49" cy="51" r="40" strokeWidth={rare?3:2} strokeDasharray="15 4"/>
        <circle cx="49" cy="51" r="35"/>
        {rare&&<path d="M49 3 97 51 49 99 1 51Z" strokeWidth="1.5"/>}
        {c.rank==='UR'&&<path d="M15 17H83V85H15Z" strokeWidth="2"/>}
      </g>}
      {c.rank!=='N'&&<path d="M83 10L86 19L93 22L86 25L83 34L80 25L73 22L80 19Z M11 34L13 40L18 42L13 44L11 50L9 44L4 42L9 40Z"/>}
      {rare&&<path d="M15 4L18 13L25 16L18 19L15 28L12 19L5 16L12 13Z M88 66L90 73L96 75L90 77L88 84L86 77L80 75L86 73Z"/>}
    </g>
    {level>0&&<defs>
      <radialGradient id={key+'glow'}>
        <stop stopColor="#fff"/><stop offset=".17" stopColor="#fffbd4"/>
        <stop offset=".42" stopColor="#ffcf32" stopOpacity=".8"/>
        <stop offset="1" stopColor="#ff9200" stopOpacity="0"/>
      </radialGradient>
      <linearGradient id={key+'shine'}>
        <stop stopColor="#ffca46" stopOpacity="0"/>
        <stop offset=".36" stopColor="#fff6a6" stopOpacity=".45"/>
        <stop offset=".52" stopColor="white" stopOpacity=".95"/>
        <stop offset=".7" stopColor="#fff" stopOpacity=".12"/>
        <stop offset=".83" stopColor="#fffef0" stopOpacity=".55"/>
        <stop offset="1" stopColor="#ffce56" stopOpacity="0"/>
      </linearGradient>
      <mask id={key+'mask'} maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100" style={{maskType:'alpha'}}>
        <use href={'#'+key+'art'}/>
      </mask>
      <g id={key+'star'}>
        <circle r="16" fill={'url(#'+key+'glow)'}/>
        <path d="M0-14Q1-1 11 0Q1 1 0 14Q-1 1-11 0Q-1-1 0-14" fill="white" stroke="#ed9900" strokeWidth=".65"/>
        <path d="M-5-5L5 5M-5 5L5-5" stroke="#fffde0" strokeWidth="1"/>
      </g>
    </defs>}
    {level>=3&&<g aria-hidden="true" className={bond.comets}>
      {[0,180].map(angle=><g key={angle} transform={`rotate(${angle} 50 50)`}>
        <path d="M5 50Q6 22 35 10L31 15Q10 26 5 50" fill="#ffbc20"/>
        <path d="M7 42Q13 22 35 11" stroke="#fff9bd" strokeWidth="1.6" fill="none"/>
        <use href={'#'+key+'star'} transform="translate(35 11) scale(.76)"/>
      </g>)}
    </g>}
    <g aria-hidden="true" className={bond.art}><g id={key+'art'}><Art id={id} size={100}/></g></g>
    {level>0&&<g aria-hidden="true" pointerEvents="none">
      <g mask={'url(#'+key+'mask)'}>
        <g transform="skewX(-22)">
          <rect className={bond.sweep} y="0" width="40" height="100" fill={'url(#'+key+'shine)'}
            style={{animationDelay:-(id%13)*.27+'s'}}/>
        </g>
      </g>
      {glints.slice(0,level*2).map(([x,y,scale],i)=>
        <g key={i} transform={`translate(${x} ${y}) scale(${scale})`}>
          <use className={bond.spark} href={'#'+key+'star'} style={{animationDelay:-(i*.83+id*.31)%2.7+'s'}}/>
        </g>)}
      {Array.from({length:level*2},(_,i)=>
        <g key={i} transform={`translate(${i%2?95-i*2:5+i*2} ${35+(i*29+id)%60})`}>
          <g className={bond.dust} style={{animationDelay:-((i*.57+id*.13)%2.4)+'s'}}>
            <circle r="5" fill={'url(#'+key+'glow)'}/>
            <circle r="1.5" fill="#fff"/>
          </g>
        </g>)}
    </g>}
    {level>0&&<g transform={size<60?'translate(57 0) scale(1.2)':'translate(64 1)'}>
      <rect width="35" height="23" rx="9" fill={level===5?'#803607':'#103735'} stroke={level===5?'#ffe578':'#fff'} strokeWidth="1.5"/>
      <text x="17.5" y="17" textAnchor="middle" fill="#ffdf80" fontSize="16" fontWeight="bold">{level===5?'完凸':'✦'+level}</text>
    </g>}
  </svg>;
}

function Art({ id, size = 40 }: { id: number; size?: number }) {
  const c = characters[id];
  if (!c) return null;
  if (c.variant) return <RobotVariant {...c.variant} name={c.name} color={c.color} size={size}/>;
  if (c.sprite) {
    const { sheet, column, row } = c.sprite;
    if (sheet==='legends' || sheet.startsWith('trio')) return <svg role="img" aria-label={c.name} width={size} height={size}
      viewBox={`${column*256} ${row*256} 256 256`} overflow="hidden">
      <image href={`/lab/${sheet}.webp`} width={sheet==='legends'?1280:768} height={sheet==='legends'?768:1280}/>
    </svg>;
    const base = sheet === 'base';
    const wide = sheet === 'research' || sheet === 'hri';
    const edge = base ? 887 : wide ? 443.5 : 512;
    const offset = sheet === 'research' && row === 1 && column >= 2 ? 25 : 0;
    let x = base ? row * edge : column * edge - offset;
    // The generated sheets have unequal gutters between sprites.
    if (sheet === 'experiment') x = [0, 478, 988][column];
    if (sheet === 'color' || sheet === 'outfit') x = [70, 512, 948][column];
    const y = base ? 0 : row * edge - (sheet === 'outfit' ? 15 : 0);
    return <svg role="img" aria-label={c.name} width={size} height={size}
      viewBox={`${x} ${y} ${edge} ${edge}`} overflow="hidden">
      <image href={`/lab/${sheet}.png`} width={wide || base ? 1774 : 1536} height={wide || base ? 887 : 1024}/>
    </svg>;
  }
  if (c.image) {
    const zoom=id===52?1.25:id===54?1:1.1;
    const offset=(1-zoom)*size/2;
    return <svg width={size} height={size} overflow="hidden">
      <image href={c.image} x={offset} y={offset} width={size*zoom} height={size*zoom}/>
    </svg>;
  }
  const colors: Record<string,string> = { '#':'#172554', w:'#fff', p:'#fbbf24', c:c.color };
  return <svg width={size} height={size} viewBox="0 0 13 13" shapeRendering="crispEdges" role="img" aria-label={c.name}>
    {c.pixels.split('/').map((row,y) => [...row].map((cell,x) => colors[cell] &&
      <rect key={x} x={x+1} y={y+1} width="1" height="1" fill={colors[cell]}/>))}
  </svg>;
}
