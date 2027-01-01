import { useState } from 'react';
import { Pixel, characters } from './Pixel';
import styles from './Collection.module.css';

type Props = {
  results?: number[];
  owned: Record<number, number>;
  select?: (id:number|null)=>void;
  busy: boolean;
  avatar: number|null;
};
const ranks = ['N','R','SR','SSR','UR'];
const rates = [55,30,13,1.5,0.5];
const groups = ranks.map(rank => Object.keys(characters).map(Number).filter(id => characters[id].rank === rank));
const allCharacterIds = groups.flat();

function isAccepted(id: number) {
  return id === 22 || id === 23;
}

function SpecialReveal({ id }: { id: number }) {
  if (isAccepted(id)) {
    return <div className={styles.decision} role="status">
      <span>論文採択通知</span>
      <strong>ACCEPTED</strong>
    </div>;
  }
  if (id>=190 && id<=194) return <div className={styles.gold} role="status">{['♥　心、起動','✧　黄金の道標','◉　第三の眼','◆　魂の一打','🔥　不死鳥の軌跡'][id-190]}</div>;
  if (id === 177) return <div className={styles.gold} role="status">「見えた？」　◆　共同注意</div>;
  if (id === 178) return <div className={styles.gold} role="status">♫　ENCORE！　♫</div>;
  if (id === 179) return <div className={styles.gold} role="status">🏁　DRIFT　#07</div>;
  if (id === 54) return <div className={styles.guardian} role="status">
    <span aria-hidden="true" className={styles.sprout}/>研究の芽、発見！
  </div>;
  if (id === 53) return <div className={styles.emblem} role="status">SRL</div>;
  if (id === 9) return <div className={styles.boot} role="status">
    <span>再起動中…</span><strong>起動成功　◆　ZERO</strong>
  </div>;
  if (id === 32 || id === 33) return <div className={styles.gold} role="status">
    ✦　BLACK &amp; GOLD　✦
  </div>;
  return null;
}

export default function Collection({ results, owned, select, busy, avatar }: Props) {
  const drawing = !!results?.length;
  const firstOwned = allCharacterIds.find(key=>owned[key]);
  const [rank,setRank] = useState(characters[avatar ?? firstOwned ?? 26]?.rank ?? 'N');
  const ids = results ?? groups[ranks.indexOf(rank)].filter(key=>owned[key]);
  const best = drawing ? ids.find(isAccepted) ?? ids.reduce((a,b)=>ranks.indexOf(characters[b].rank)>ranks.indexOf(characters[a].rank)?b:a) : avatar ?? ids[0];
  const [index,setIndex] = useState(Math.max(0,ids.indexOf(best)));
  const id = ids[index] ?? ids[0];
  const c = characters[id];
  return <div className="space-y-3">
    <p className="text-xs font-bold">{drawing ? '獲得した仲間' :
      `図鑑　${allCharacterIds.filter(key=>owned[key]).length} / ${allCharacterIds.length}`}{ids.length>1 && '　タップで詳細'}</p>
    {!results && <div className="grid grid-cols-5 gap-1" role="group" aria-label="ランクごとの収集数">
      {ranks.map(r=>{
        const group = groups[ranks.indexOf(r)];
        return <button key={r} type="button" className={styles.tile} data-rank={r}
          aria-pressed={rank===r} onClick={()=>{
            if (rank===r) return;
            setRank(r);
            setIndex(Math.max(0,group.filter(k=>owned[k]).indexOf(avatar ?? -1)));
          }}>
          <span className={styles.badge}>{r}</span>
          <span className="text-xs tabular-nums">{group.filter(k=>owned[k]).length}/{group.length}</span>
        </button>;
      })}
    </div>}
    {!results && <h3 className={styles.heading} data-rank={rank}>
      <span>{rank}　{'★'.repeat(ranks.indexOf(rank)+1)}</span>
      <span>排出率 {rates[ranks.indexOf(rank)]}%</span>
    </h3>}
    {!results && !ids.length && <p className="py-4 text-center text-sm">{rank}の仲間はまだいません</p>}
    {(results ? ids.length>1 : ids.length>0) && <div key={rank} className={results ? 'grid grid-cols-5 gap-1' : 'grid gap-2 max-h-80 overflow-auto p-1 '+(rank==='SSR'||rank==='UR'?'grid-cols-2':'grid-cols-3')}>
      {ids.map((key,i)=>{
        const item = characters[key];
        return <button key={i} type="button" aria-pressed={index===i} aria-label={item.name+' '+item.rank}
          className={styles.tile} data-rank={item.rank} data-draw={drawing}
          style={{animationDelay:i*75+'ms'}} onClick={()=>setIndex(i)}>
          <Pixel id={key} copies={owned[key]} size={results ? 40 : rank==='UR' ? 90 : rank==='SSR' ? 74 : rank==='SR' ? 64 : rank==='R' ? 58 : 54}/>
          <span className={styles.badge}>{item.rank}</span>
          {!results && <span className="text-[11px] leading-tight">{item.name}<br/>× {owned[key]}</span>}
        </button>;
      })}
    </div>}
    {results && <DropRates/>}
    {c && <div key={index} data-rank={c.rank} className={styles.detail} data-draw={drawing}>
      {drawing && c.rank === 'SSR' && <div className={styles.rare}>✦　SSR 獲得　✦</div>}
      {drawing && c.rank === 'UR' && <SpecialReveal id={id}/> }
      <div className="flex items-center gap-3">
        <div className="shrink-0"><Pixel id={id} copies={owned[id]} size={76}/></div>
        <div>
          <span className={styles.badge}>{c.rank}</span>
          <span className="ml-2 text-xs">No.{String(id).padStart(3,'0')}</span>
          <h3 className="font-bold mt-1">{c.name}</h3>
        </div>
      </div>
      <p className="text-sm leading-relaxed mt-2">{c.description}</p>
      {select&&<p className="my-2 text-xs">共通強化　{Math.min(5,owned[id]-1)}凸 / 5凸　・　星のきらめき、3凸で流星、4凸で金の光、5凸で完凸バッジ</p>}
      {select && <button type="button" className="mt-2 w-full rounded-lg bg-emerald-800 text-white py-2 disabled:opacity-50"
        disabled={busy || !owned[id]} onClick={()=>select(avatar===id ? null : id)}>
        {!owned[id] ? '未入手' : avatar===id ? '相棒を外す' : '相棒に選ぶ'}
      </button>}
    </div>}
  </div>;
}

export function DropRates() {
  return <div className="grid grid-cols-5 text-center text-xs">
      {ranks.map((rank,i)=><span key={rank}><b>{rank}</b><br/>{rates[i]}%</span>)}
    </div>;
}
