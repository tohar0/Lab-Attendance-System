import {useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import type {Game} from '../GamePanel';
import css from './Home.module.css';

type Props={game:Game;team:boolean;client:SupabaseClient;update:(game:Game)=>void;switchPage:()=>void};
type Mission=NonNullable<Game['missions']>[number];
const collective=(m:Mission)=>m.track.startsWith('共同・');
function pending(m:Mission){
  return m.goals.reduce((total,goal,i)=>total+
    (m.eligible&&m.progress>=goal&&!m.claimed.includes(i+1)?m.prizes[i]:0),0);
}

export default function Missions({game,team,client,update,switchPage}:Props){
  const [season,select]=useState('week');
  const [saving,setSaving]=useState(false);
  const [notice,setNotice]=useState('');
  const missions=game.missions??[];
  const shown=missions.filter(m=>collective(m)===team&&m.season===season);
  const total=missions.reduce((n,m)=>n+pending(m),0);
  const shared=missions.filter(collective).reduce((n,m)=>n+pending(m),0);
  async function claim(){
    if(saving||!total)return;
    setSaving(true);
    setNotice('');
    try{
      const {data,error}=await client.rpc('las_game',{operation:'claim'});
      if(error||!data)throw error;
      update(data);
      setNotice(data.received?'研究石を'+data.received+'個受け取りました。':'受け取れる報酬はありません。');
    }catch{setNotice('受取結果を確認できませんでした。再読み込みしてください。');}
    finally{setSaving(false);}
  }
  return <section className={css.section}>
    <h2>{team?'共同研究ミッション':'個人ミッション'}</h2>
    <div className={css.missionPeriods}>{['week','month'].map((period,i)=>
      <button key={period} aria-pressed={period===season} onClick={()=>select(period)}>
        {i?'月間':'週間'}{missions.some(m=>m.season===period&&collective(m)===team&&pending(m)>0)&&<small> 受取可</small>}
      </button>)}</div>
    {shown.map(m=>{
      const unit=m.track.endsWith('人数')?'人':m.track.endsWith('日数')?'日':'時間';
      return <div key={m.track} className={css.track}>
        <div className="flex justify-between"><b>{m.track.replace('共同・','')}</b><strong>{m.progress}{unit}</strong></div>
        <div className="flex gap-1 mt-2">{m.goals.map((goal,i)=>{
          const start=m.goals[i-1]??0;
          const received=m.claimed.includes(i+1);
          return <div className={css.stage} key={goal} data-state={received?'done':m.eligible&&m.progress>=goal?'ready':'pending'}>
            <div className={css.meter}><div style={{width:Math.max(0,Math.min(100,100*(m.progress-start)/(goal-start)))+'%'}}/></div>
            {goal}{unit}<br/><b>{received?'✓ 受取済':'◆ '+m.prizes[i]}</b>
          </div>;
        })}</div>
      </div>;
    })}
    <p className="text-xs opacity-75">{season==='week'?'毎週月曜':'毎月1日'}の午前0時に更新。{shown.some(m=>!m.eligible)?'受け取りには期間内の入室が必要です。':'更新前にホームで受け取ってください。'}</p>
    {!team&&<div className="mt-3">
      <button className={css.claim} disabled={!total||saving} onClick={claim}>
        {saving?'受取中…':total?'一括受取　◆ '+total:'未受取の報酬なし'}
      </button>
      <p className="mt-1 text-xs text-center">週間・月間合計　個人 ◆{total-shared} ／ 共同 ◆{shared}</p>
      <p role="status" className="text-center">{notice}</p>
    </div>}
    <button className={css.missionLink} onClick={switchPage} disabled={saving}><span>{team?'ホームで報酬を確認':'共同研究を見る'}</span><span>{shared>0?'共同 ◆ '+shared:''} →</span></button>
  </section>;
}
