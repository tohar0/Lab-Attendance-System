import {useEffect,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {local} from './recordDays';
import css from './Personal.module.css';

type Month={month:string;seconds:number;days:number};
const duration=(seconds:number)=>Math.floor(seconds/3600)+'時間'+Math.floor(seconds%3600/60)+'分';
const label=(m:Month)=>Number(m.month.slice(5))+'月';

export default function YearReport({client,now}:{client:SupabaseClient;now:number}){
  const current=local(now).slice(0,7);
  const [year,change]=useState(Number(current.slice(0,4)));
  const [rows,setRows]=useState<Month[]>();
  const [index,select]=useState(Number(current.slice(5)));
  const [compare,setCompare]=useState<number>();
  const [error,say]=useState('');
  const [retry,setRetry]=useState(0);
  useEffect(()=>{
    let active=true;
    let seq=0;
    function load(){
      const req=++seq;
      void client.rpc('las_year',{report_year:year}).then(({data,error})=>{
        if(!active||req!==seq)return;
        if(error){setRows(undefined);say(error.code==='PGRST202'?'年間レポートには 014_personal.sql の適用が必要です。':'年間記録を取得できませんでした。');}
        else {setRows(data);say('');}
      });
    }
    load();
    const sync=()=>{if(!document.hidden)load();};
    const interval=setInterval(sync,60000);
    document.addEventListener('visibilitychange',sync);
    return ()=>{active=false;clearInterval(interval);document.removeEventListener('visibilitychange',sync);};
  },[client,year,retry]);
  function move(delta:number){
    const next=year+delta;
    change(next);setRows(undefined);say('');
    select(next===Number(current.slice(0,4))?Number(current.slice(5)):12);setCompare(undefined);
  }
  const months=rows?.slice(1)??[];
  const total=months.reduce((n,m)=>n+m.seconds,0);
  const days=months.reduce((n,m)=>n+m.days,0);
  const max=Math.max(1,...months.map(m=>m.seconds));
  const chosen=rows?.[index],other=rows?.[compare??index-1];
  const diff=chosen&&other?Math.floor(chosen.seconds/60)-Math.floor(other.seconds/60):0;
  return <section className={css.year}>
    <div className={css.row}>
      <button disabled={year<=2000} aria-label="前年" onClick={()=>move(-1)}>‹</button>
      <h2>{year}年の活動レポート</h2>
      <button disabled={year>=Number(current.slice(0,4))} aria-label="翌年" onClick={()=>move(1)}>›</button>
    </div>
    {rows&&chosen&&other?<><div className={css.summary}>
      <div>年間の在室時間<strong>{duration(total)}</strong></div><div>在室日数<strong>{days}日</strong></div>
    </div>
    <p>月ごとの在室時間</p>
    {months.map((m,i)=><button className={css.bar} key={m.month} disabled={m.month>current}
      aria-pressed={index===i+1} onClick={()=>{select(i+1);setCompare(undefined);}}>
      <b>{label(m)}</b><span><i style={{width:100*m.seconds/max+'%'}}/></span>
      <span>{m.month>current?'—':duration(m.seconds)}</span>
    </button>)}
    <div className={css.compare}>
      <label>{label(chosen)}と比較する月
        <select value={compare??index-1} onChange={e=>setCompare(Number(e.target.value))}>
          {rows.map((m,i)=>i!==index&&m.month<=current&&<option key={m.month} value={i}>{m.month.slice(0,4)}年{label(m)}</option>)}
        </select>
      </label>
      <div className={css.row}><span>{label(chosen)}　{chosen.days}日</span><b>{duration(chosen.seconds)}</b></div>
      <div className={css.row}><span>{other.month.slice(0,4)}年{label(other)}　{other.days}日</span><b>{duration(other.seconds)}</b></div>
      <strong>{diff===0?'在室時間は同じです':label(chosen)+'は'+duration(Math.abs(diff)*60)+(diff>0?'多い':'少ない')}</strong>
    </div>
    <small>日本時間で集計しています。今月は現在までの在室分を含みます。</small>
    </>:<p role="status">{error||'集計中…'}{error&&<button onClick={()=>setRetry(n=>n+1)}> 再取得</button>}</p>}
  </section>;
}
