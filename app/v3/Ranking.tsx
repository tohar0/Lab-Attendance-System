import {useEffect,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {Pixel} from '../Pixel';
import css from './Ranking.module.css';

type Row={name:string;avatar:number|null;title:string|null;place:number;minutes:number;self:boolean;stones:number};
type Board={prizes?:number[];start:string;end:string;status:'live'|'settled'|'pending'|'archive';rows:Row[]};
const labels={live:'集計中',settled:'確定・配布済み',pending:'在室確認待ち',archive:'導入前・報酬なし'};
const time=(minutes:number)=>Math.floor(minutes/60)+'時間'+String(minutes%60).padStart(2,'0')+'分';
const prices={week:[30,20,15,10,5],month:[100,70,50,30,10]};
const badge=['','🥇','🥈','🥉'];
function Person({row:r,featured=false}:{row:Row;featured?:boolean}){
  const size=featured?52:36;
  return <div className={featured?css.winner:css.person} data-self={r.self} data-place={r.place}>
    <b>{badge[r.place]} {r.place}位</b>
    <div className={css.avatar}>{r.avatar?<Pixel id={r.avatar} size={size}/>:<span aria-hidden>🤖</span>}</div>
    <div className={css.name}>
      {r.title&&<small>{r.title}</small>}
      <strong>{r.name}</strong>{r.self&&<em>自分</em>}
    </div>
    <div className={css.value}>{time(r.minutes)}{r.stones>0&&<small>◆ {r.stones}</small>}</div>
  </div>;
}
export default function Ranking({client}:{client:SupabaseClient}){
  const [period,choose]=useState<'week'|'month'>('week');
  const [back,offset]=useState(0);
  const [board,setBoard]=useState<Board>();
  const [error,say]=useState('');
  const [retry,reload]=useState(0);
  useEffect(()=>{
    let active=true;
    let seq=0;
    function load(){
      const request=++seq;
      void client.rpc('las_ranking',{period,periods_back:back}).then(({data,error})=>{
        if(!active||request!==seq)return;
        if(error){
          setBoard(undefined);
          say(error.code==='PGRST202'?'ランキングには 015_ranking.sql の適用が必要です。':'順位を取得できませんでした。');
        }else{setBoard(data);say('');}
      });
    }
    load();
    const sync=()=>{if(!document.hidden)load();};
    const timer=setInterval(sync,60000);
    document.addEventListener('visibilitychange',sync);
    return ()=>{active=false;clearInterval(timer);document.removeEventListener('visibilitychange',sync);};
  },[client,period,back,retry]);
  function move(next:number,unit=period){
    if(next===back&&unit===period)return;
    choose(unit);offset(next);setBoard(undefined);say('');
  }
  const week=period==='week';
  const mine=board?.rows.find(r=>r.self);
  const winners=board?.rows.filter(r=>r.place<=3)??[];
  const ordered=winners.length===3&&winners.every((r,i)=>r.place===i+1)?[winners[1],winners[0],winners[2]]:winners;
  const settled=board?.status==='settled';
  return <section className={css.board}>
    <h2>在室時間ランキング</h2>
    <div className={css.tabs}>
      <button aria-pressed={week} onClick={()=>move(0,'week')}>週間</button>
      <button aria-pressed={!week} onClick={()=>move(0,'month')}>月間</button>
    </div>
    <div className={css.period}>
      <button aria-label={week?'前週':'前月'} disabled={back>=5200} onClick={()=>move(back+1)}>‹</button>
      <button disabled={back===0} onClick={()=>move(0)}>
        {board?(week?board.start.replaceAll('-','/')+' 〜 '+board.end.slice(5).replace('-','/'):board.start.slice(0,4)+'年 '+Number(board.start.slice(5,7))+'月'):'…'}
        {back>0&&<small>{week?'今週':'今月'}に戻る</small>}
      </button>
      <button aria-label={week?'翌週':'翌月'} disabled={!back} onClick={()=>move(back-1)}>›</button>
    </div>
    {!board?<p role="status">{error||'集計中…'}{error&&<button onClick={()=>reload(n=>n+1)}>再取得</button>}</p>:<>
      <div className={css.mine}>
        <small>{labels[board.status]}</small>
        <strong>{mine?'あなたは '+mine.place+'位　'+time(mine.minutes):'まだ対象の在室記録がありません'}</strong>
        {!!mine?.stones&&<span>◆ {mine.stones}個 {settled?'獲得':'獲得予定'}</span>}
      </div>
      {board.status==='pending'&&<p>期間をまたいだ在室の確認後に順位と報酬が確定します。</p>}
      {ordered.length>0&&<div className={css.podium}>{ordered.map((r,i)=><Person key={i} row={r} featured/>)}</div>}
      {board.rows.filter(r=>r.place>3).map((r,i)=><Person key={i} row={r}/>)}
    </>}
    <details className={css.rules}>
      <summary>集計ルールと報酬</summary>
      <p>日本時間の{week?'月曜から日曜':'月初から月末'}まで。在室中の時間も含め、合計1分から参加できます。同じ分数は同順位で、次の順位は人数分繰り下がります。</p>
      <div className={css.prizes}>{(board?.status==="settled"?prices[period].map((n,i)=>board.rows.find(r=>r.place===i+1)?.stones??n):board?.prizes??prices[period]).map((n,i)=><div key={i}>{i+1}位<b>◆ {n}</b></div>)}</div>
      <p>期間終了後、順位が確定すると研究石を自動で受け取れます。確定後の打刻修正では順位・報酬は変わりません。</p>
      <p>月間上位3人には翌月限定の称号があります。2か月連続で同じ順位（1〜3位）、TOP3、TOP5を達成すると、条件ごとに永久称号を獲得できます。</p>
      <p>称号の変更は「ガチャ」の「実績」から行えます。</p>
    </details>
  </section>;
}
