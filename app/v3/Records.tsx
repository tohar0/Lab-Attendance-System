import {accessErrors} from './permissions';
import {useEffect,useRef,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {duration,shiftMonth,local,recordDays,type Visit} from './recordDays';
import css from './Records.module.css';

type Report={version:string;now:string;visits:Visit[]};
type Draft={visit?:Visit;start:string;end:string;open:boolean;deleting?:boolean};
const input=(s:string)=>local(Date.parse(s));
const errors:Record<string,string>={
  suspended_open:'利用停止中の人には退室時刻を指定してください。',
  ...accessErrors,
  invalid_time:'未来の時刻や、入室以前の退室時刻は登録できません。',
  overlap:'ほかの在室記録と時間が重なっています。退室時刻も確認してください。',
  stale_records:'別の操作で記録が更新されました。再取得してから編集してください。',
  missing_visit:'対象の記録がありません。再取得してください。'
};

export default function Records({client,now,refresh,recent,target,initialDate}:{target?:string;initialDate?:string;client:SupabaseClient;now:number;refresh:()=>void;recent:{id:number;entered:boolean;stamped:string}[]}){
  const today=local(now).slice(0,10);
  const [date,select]=useState(initialDate??today);
  const month=date.slice(0,7);
  const [report,setReport]=useState<Report>();
  const [draft,edit]=useState<Draft>();
  const [saving,setSaving]=useState(false);
  const [message,say]=useState('');
  const [retry,reload]=useState(0);
  const [failed,setFailed]=useState(false);
  const form=useRef<HTMLFormElement>(null);
  const first=month+'-01';
  const editing=!!draft;
  useEffect(()=>{
    if(editing)return;
    let active=true;
    void client.rpc(target?'las_admin_records':'las_records',{month_start:first,...(target?{target}:{})}).then(({data,error})=>{
      if(!active)return;
      if(error){
        setReport(undefined);setFailed(true);
        say(errors[error.message]??(error.code==='PGRST202'?'月間記録には 008_records.sql の適用が必要です。':'記録を取得できませんでした。'));
      }else {setReport(data);setFailed(false);}
    });
    return ()=>{active=false;};
  },[client,first,retry,editing,target]);
  useEffect(()=>{
    if(editing||failed)return;
    const sync=()=>{if(!document.hidden)reload(n=>n+1);};
    const timer=setInterval(sync,60000);
    document.addEventListener('visibilitychange',sync);
    return ()=>{clearInterval(timer);document.removeEventListener('visibilitychange',sync);};
  },[editing,failed]);
  useEffect(()=>{if(editing)form.current?.scrollIntoView({block:'nearest'});},[editing]);
  function navigate(next:string){
    if(failed)reload(n=>n+1);
    edit(undefined);say('');setFailed(false);
    if(next.slice(0,7)!==month)setReport(undefined);
    select(next);
  }
  function shift(direction:number){
    navigate(shiftMonth(month,direction)+'-01');
  }
  async function save(){
    if(!draft||!report||saving||failed)return;
    const {visit,start,end,open,deleting}=draft;
    const time=(v:string,original?:string|null)=>original&&input(original)===v?original:v+':00+09:00';
    setSaving(true);say('');
    const {data,error}=await client.rpc(target?'las_admin_records':'las_records',{
      ...(target?{target}:{}),
      month_start:first,expected:report.version,visit_id:visit?.id??null,
      action:deleting?'delete':visit?'edit':'add',
      arrival:deleting?null:time(start,visit?.start),departure:deleting||open?null:time(end,visit?.end)
    });
    setSaving(false);
    if(error){
      say(errors[error.message]??'保存結果を確認できませんでした。再取得してください。');
      setFailed(!['invalid_time','overlap'].includes(error.message));
      return;
    }
    setReport(data);edit(undefined);setFailed(false);
    say(deleting?'記録を削除しました。':'記録を保存しました。');
    refresh();
  }
  const days=recordDays(month,report?.visits??[],Math.max(now,Date.parse(report?.now??'')||0));
  const total=days.reduce((n,d)=>n+d.duration,0);
  const active=days.filter(d=>d.rows.length).length;
  const selected=days.find(d=>d.date===date)!;
  const max=Math.max(3600000,...days.map(d=>d.duration));
  const label=(s:string)=>input(s).replace('T',' ').slice(input(s).startsWith(date)?11:0);
  return <section className={css.records}>
    <div className={css.heading}>
      <button aria-label="前月" disabled={saving||month==='2000-01'} onClick={()=>shift(-1)}>‹</button>
      <h2>{month.slice(0,4)}年 {Number(month.slice(5))}月</h2>
      <button aria-label="翌月" disabled={saving||month===today.slice(0,7)} onClick={()=>shift(1)}>›</button>
      <button disabled={saving} onClick={()=>navigate(today)}>今日</button>
    </div>
    {!report&&!failed&&<p>記録を読み込み中…</p>}
    {report&&<>
      <div className={css.totals}>
        <div>合計在室時間<strong>{duration(total)}</strong></div>
        <div>在室日数<strong>{active}日</strong></div>
        <div>在室日平均<strong>{active?duration(total/active):'—'}</strong></div>
      </div>
      <div className={css.chart}>
        <div>日別の在室時間 <small>最長 {duration(Math.max(...days.map(d=>d.duration)))}</small></div>
        <div className={css.bars} aria-hidden>{days.map(d=><span key={d.date} data-selected={date===d.date}
          style={{height:d.duration?Math.max(3,d.duration/max*100)+'%':'2px',opacity:d.duration?1:.16}}/>)}</div>
        <div><small>1日</small><small>15日</small><small>{days.length}日</small></div>
      </div>
      <div className={css.calendar}>
        {[...'日月火水木金土'].map(w=><small key={w}>{w}</small>)}
        {days.map((d,i)=><button key={d.date} aria-pressed={d.date===date} aria-current={d.date===today?'date':undefined}
          aria-label={d.date+' '+duration(d.duration)} disabled={saving||d.date>today}
          style={{gridColumnStart:i===0?new Date(first).getUTCDay()+1:undefined}}
          onClick={()=>navigate(d.date)}>{i+1}
          <small>{d.rows.length?Math.floor(d.duration/3600000)+':'+String(Math.floor(d.duration/60000)%60).padStart(2,'0'):''}</small>
        </button>)}
      </div>
      <div className={css.day}>
        <h3>{Number(date.slice(5,7))}月{Number(date.slice(8))}日　{duration(selected.duration)}</h3>
        <button disabled={!!draft} onClick={()=>edit({start:date+'T09:00',end:date+'T17:00',open:false})}>＋ 記録を追加</button>
      </div>
      {!selected.rows.length&&!draft&&<p>この日の記録はありません。</p>}
      {selected.rows.map(v=><button className={css.visit} key={v.id} disabled={!!draft}
        onClick={()=>edit({visit:v,start:input(v.start),end:v.end?input(v.end):local(now),open:!v.end})}>
        <span>{label(v.start)} → {v.end?label(v.end):'在室中'}</span><b>編集</b>
      </button>)}
      {draft&&<form ref={form} onSubmit={e=>{e.preventDefault();void save();}} className={css.editor}>
        <fieldset disabled={saving}>
          <legend>{draft.deleting?'この入退室記録を削除しますか？':draft.visit?'記録を編集':'記録を追加'}</legend>
          {draft.deleting?<p>{draft.start.replace('T',' ')} → {draft.open?'在室中':draft.end.replace('T',' ')}</p>:<>
            <label>入室<input type="datetime-local" required min="2000-01-01T00:00" max={local(now)} value={draft.start}
              onChange={e=>edit({...draft,start:e.target.value})}/></label>
            <label><input type="checkbox" checked={draft.open} onChange={e=>edit({...draft,open:e.target.checked})}/> まだ在室中</label>
            {!draft.open&&<label>退室<input type="datetime-local" required max={local(now)} value={draft.end}
              onChange={e=>edit({...draft,end:e.target.value})}/></label>}
          </>}
          <p>日本時間で、日付をまたぐ場合も1回の入退室全体に反映します。研究石・実績も再計算されます。</p>
          <div>
            {draft.visit&&!draft.deleting&&<button type="button" className={css.danger} onClick={()=>edit({...draft,deleting:true})}>削除</button>}
            <button type="button" onClick={()=>{edit(undefined);say('');}}>キャンセル</button>
            <button key="confirm" type="submit" disabled={failed} className={draft.deleting?css.danger:css.primary}>{saving?'処理中…':draft.deleting?'削除する':'保存'}</button>
          </div>
        </fieldset>
      </form>}
    </>}
    <p role="status">{message}</p>
    {failed&&!report&&recent.length>0&&<>
      <h3>直近の打刻</h3>
      {recent.map(r=><div className={css.visit} key={r.id}>
        <time dateTime={r.stamped}>{input(r.stamped).replace('T',' ')}</time>
        <b>{r.entered?'入室':'退室'}</b>
      </div>)}
    </>}
    {failed&&<button onClick={()=>{navigate(date);setReport(undefined);}}>再取得</button>}
  </section>;
}
