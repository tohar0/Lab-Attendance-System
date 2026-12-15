import { Fragment, useState } from 'react';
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
  const [rank,setRank] = useState(characters[avatar ?? 26]?.rank ?? 'N');
  const ids = results ? drawing ? results : [59,75,70,21,22] :
    groups[ranks.indexOf(rank)];
  const best = drawing ? ids.find(isAccepted) ?? ids.reduce((a,b)=>ranks.indexOf(characters[b].rank)>ranks.indexOf(characters[a].rank)?b:a) : avatar || 26;
  const [index,setIndex] = useState(Math.max(0,ids.indexOf(best)));
  const id = ids[index] ?? ids[0];
  const c = characters[id];
  return <div className="space-y-3">
    <p className="text-xs font-bold">{results ? drawing ? '獲得した仲間' : 'ラインナップの一例' :
      `図鑑　${allCharacterIds.filter(key=>owned[key]).length} / ${allCharacterIds.length}`}　タップで詳細</p>
    {!results && <div className="grid grid-cols-5 gap-1" role="group" aria-label="ランクごとの収集数">
      {ranks.map(r=>{
        const group = groups[ranks.indexOf(r)];
        return <button key={r} type="button" className={styles.tile} data-rank={r}
          aria-pressed={rank===r} onClick={()=>{
            if (rank===r) return;
            setRank(r);
            setIndex(Math.max(0,group.indexOf(avatar ?? -1)));
          }}>
          <span className={styles.badge}>{r}</span>
          <span className="text-xs tabular-nums">{group.filter(k=>owned[k]).length}/{group.length}</span>
        </button>;
      })}
    </div>}
    {ids.length>1 && <div key={rank} className={results ? 'grid grid-cols-5 gap-1' : 'grid gap-2 max-h-80 scroll-pt-10 overflow-auto p-1 '+(rank==='SSR'||rank==='UR'?'grid-cols-2':'grid-cols-3')}>
      {ids.map((key,i)=>{
        const item = characters[key];
        const level = ranks.indexOf(item.rank);
        const group = groups[level];
        return <Fragment key={i}>
          {!results && key === group[0] && <h3 className={styles.heading} data-rank={item.rank}>
            <span>{item.rank}　{'★'.repeat(level+1)}</span>
            <span>排出率 {rates[level]}%</span>
          </h3>}
          <button type="button" aria-pressed={index===i} aria-label={item.name+' '+item.rank}
          className={styles.tile} data-rank={item.rank} data-draw={drawing}
          style={{animationDelay:i*75+'ms'}} onClick={()=>setIndex(i)}>
          <Pixel id={key} size={results ? 40 : rank==='UR' ? 90 : rank==='SSR' ? 74 : rank==='SR' ? 64 : rank==='R' ? 58 : 54}/>
          <span className={styles.badge}>{item.rank}</span>
          {!results && <span className="text-[11px] leading-tight">{item.name}<br/>{owned[key] ? '× '+owned[key] : '未入手'}</span>}
        </button></Fragment>;
      })}
    </div>}
    {results && <div className="grid grid-cols-5 text-center text-xs">
      {ranks.map((rank,i)=><span key={rank}><b>{rank}</b><br/>{rates[i]}%</span>)}
    </div>}
    <div key={index} data-rank={c.rank} className={styles.detail} data-draw={drawing}>
      {drawing && c.rank === 'SSR' && <div className={styles.rare}>✦　SSR 獲得　✦</div>}
      {drawing && c.rank === 'UR' && <SpecialReveal id={id}/> }
      <div className="flex items-center gap-3">
        <div className="shrink-0"><Pixel id={id} size={76}/></div>
        <div>
          <span className={styles.badge}>{c.rank}</span>
          <span className="ml-2 text-xs">No.{String(id).padStart(3,'0')}</span>
          <h3 className="font-bold mt-1">{c.name}</h3>
        </div>
      </div>
      <p className="text-sm leading-relaxed mt-2">{c.description}</p>
      {select && <button type="button" className="mt-2 w-full rounded-lg bg-emerald-800 text-white py-2 disabled:opacity-50"
        disabled={busy || !owned[id]} onClick={()=>select(avatar===id ? null : id)}>
        {!owned[id] ? '未入手' : avatar===id ? '相棒を外す' : '相棒に選ぶ'}
      </button>}
    </div>
  </div>;
}
