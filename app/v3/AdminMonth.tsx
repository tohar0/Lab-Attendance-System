import {AdminGachaDemo} from '../GamePanel';
import {accessError} from './permissions';
import {useEffect,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {duration,shiftMonth,local} from './recordDays';
import css from './AdminMonth.module.css';

import Management,{type Member} from './Management';
import Records from './Records';
type Slot={weekday:number;hour:number;people:number};
type Report={members:Member[];slots:Slot[];now:string};
const weekdays=[...'月火水木金土日'];
const hours=[0,3,6,9,12,15,18,21];

function exportMonth(month:string,members:Member[]){
  const rows=[['対象月','メンバー番号','表示名','権限','在室日数','累計在室時間（分）'],
    ...members.map(m=>[month,'#'+m.code,m.nickname,m.is_admin?'管理者':'一般',String(m.days),String(Math.floor(m.seconds/60))])];
  const quote=(v:string)=>'"'+(/^[\s]*[=+@\-＝＋＠－]/u.test(v)?"'":'')+v.replaceAll('"','""')+'"';
  const csv=rows.map(row=>row.map(quote).join(',')).join('\r\n');
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob(['\ufeff',csv],{type:'text/csv;charset=utf-8'}));
  link.download='LAS-'+month+'.csv';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),30000);
}

type Booking={id:string;due:string;body:string;amount:number|null;actor:string;targets:string[];reason:string|null};
function Scheduled({client,members}:{client:SupabaseClient;members:Member[]}){
  const [items,set]=useState<Booking[]>();
  const [error,say]=useState('');
  const [confirm,ask]=useState('');
  const [busy,wait]=useState(false);
  const [open,show]=useState(false);
  const [revision,refresh]=useState(0);
  const names=new Map(members.map(m=>[m.id,m.nickname+' #'+m.code]));
  useEffect(()=>{
    if(!open)return;
    let active=true;
    const load=()=>{void client.rpc('las_scheduled').then(({data,error})=>{
      if(!active)return;
      if(error)say(error.code==='PGRST202'?'022_scheduled_delivery.sql を適用してください。':'予約を取得できませんでした。');
      else set(data);
    });};
    load();
    const timer=setInterval(load,30000);
    return ()=>{active=false;clearInterval(timer);};
  },[client,open,revision]);
  async function cancel(id:string){
    wait(true);say('');
    try{
      const {error}=await client.rpc('las_cancel_schedule',{token_id:id});
      if(error)say(error.message==='schedule_closed'?'配布時刻を過ぎたか、取り消し済みです。':'取り消せませんでした。');
      else set(old=>old?.filter(item=>item.id!==id));
      ask('');refresh(n=>n+1);
    }finally{wait(false);}
  }
  return <details className={css.history} onToggle={e=>{show(e.currentTarget.open);ask('');say('');set(undefined);}}>
    <summary>配布・メールの予約一覧</summary>
    {error&&<p role="alert">{error}</p>}
    {!error&&!items&&<p>読み込み中…</p>}
    {items?.length===0&&<p>予約はありません。</p>}
    {items?.map(item=><article key={item.id}>
      <strong>{local(Date.parse(item.due)).replace('T',' ')}（日本時間）</strong>
      <b>{item.amount?'研究石 各'+item.amount+'個':'メール'} ・ {item.targets.length}人</b>
      <p>{item.targets.map(id=>names.get(id)??'登録解除済み').join('、')}</p>
      <p className="whitespace-pre-wrap">{item.body}</p>
      {item.reason&&<p>管理用メモ　{item.reason}</p>}
      <small>予約者　{names.get(item.actor)??'登録解除済み'}</small>
      <div className={css.controls}>{confirm===item.id?<>
        <button disabled={busy} onClick={()=>ask('')}>戻る</button>
        <button disabled={busy} className={css.commit} onClick={()=>cancel(item.id)}>全員分の予約を取り消す</button>
      </>:<button disabled={busy} onClick={()=>ask(item.id)}>予約の取り消し</button>}</div>
    </article>)}
  </details>;
}

type Grant={id:string;created:string;amount:number;reason:string|null;actor:string;targets:string[]};
function GrantHistory({client,members}:{client:SupabaseClient;members:Member[]}){
  const [history,setHistory]=useState<Grant[]>();
  const [error,setError]=useState('');
  const names=new Map(members.map(m=>[m.id,m.nickname+' #'+m.code]));
  return <details className={css.history} onToggle={e=>{
    if(!e.currentTarget.open)return;
    setError('');setHistory(undefined);
    void client.rpc('las_grant_history').then(({data,error})=>{
      if(error)setError(error.code==='PGRST202'?'013_grant_reason.sql を適用してください。':'配布履歴を取得できませんでした。');
      else setHistory(data);
    });
  }}>
    <summary>研究石の配布履歴（最新30件）</summary>
    {!history&&<p role="status">{error||'読み込み中…'}</p>}
    {history?.length===0&&<p>まだ配布履歴はありません。</p>}
    {history?.map(g=><article key={g.id}>
      <small>{local(Date.parse(g.created)).replace('T',' ')}　配布者 {names.get(g.actor)??'登録解除済み'}</small>
      <strong>{g.targets.length}人に各 ◆{g.amount}個</strong>
      <p className={css.reason}>{g.reason||'理由未記入'}</p>
      <small>配布先　{g.targets.map(id=>names.get(id)??'登録解除済み').join('、')}</small>
    </article>)}
  </details>;
}

export default function AdminMonth({client,now,back,refresh}:{refresh:()=>void;client:SupabaseClient;now:number;back:()=>void}){
  const current=local(now).slice(0,7);
  const [month,setMonth]=useState(current);
  const [report,setReport]=useState<Report>();
  const [error,setError]=useState('');
  const [filter,setFilter]=useState('');
  const [onlyInside,setOnlyInside]=useState(false);
  const [selected,pick]=useState<Slot>();
  const [mode,setMode]=useState<'bulk'|'member'|'records'>();
  const [personId,setPersonId]=useState('');
  const [notice,notify]=useState('');
  const [retry,setRetry]=useState(0);
  useEffect(()=>{
    let active=true;
    let sequence=0;
    function load(){
      const n=++sequence;
      void client.rpc('las_admin_month',{month_start:month+'-01'}).then(({data,error})=>{
        if(!active||n!==sequence)return;
        if(error){
          setReport(undefined);
          setError(error.code==='PGRST202'?'011_admin.sql を適用してください。':
            accessError(error.message)??'集計を取得できませんでした。');
        }else{setReport(data);setError('');}
      });
    }
    load();
    const sync=()=>{if(!document.hidden)load();};
    const timer=setInterval(sync,60000);
    document.addEventListener('visibilitychange',sync);
    return ()=>{active=false;clearInterval(timer);document.removeEventListener('visibilitychange',sync);};
  },[client,month,retry]);
  function shift(step:number){
    setMonth(shiftMonth(month,step));setReport(undefined);setError('');pick(undefined);
  }
  const members=report?.members??[];
  const person=members.find(m=>m.id===personId);
  const rows=members.filter(m=>(!onlyInside||m.inside)&&(m.nickname+' #'+m.code).toLowerCase().includes(filter.trim().toLowerCase()));
  const slots=report?.slots??[];
  const peak=slots.reduce<Slot|undefined>((best,s)=>s.people>(best?.people??0)?s:best,undefined);
  const focus=selected?slots.find(s=>s.weekday===selected.weekday&&s.hour===selected.hour):peak;
  const description=(s:Slot)=>weekdays[s.weekday-1]+'曜 '+s.hour+'〜'+(s.hour+3)+'時　平均 '+s.people.toFixed(1)+'人';
  function change(next?:'bulk'|'member'|'records',id=''){
    setMode(next);setPersonId(id);notify('');
    window.scrollTo(0,0);
  }
  if(report&&mode==='records'&&person)return <>
    <div className={css.wrap}>
      <button onClick={()=>change('member',person.id)}>← メンバー管理</button>
      <h2>{person.nickname} の打刻履歴</h2>
      <small>管理者として編集中　#{person.code}</small>
    </div>
    <Records key={person.id} client={client} now={now} target={person.id} recent={[]}
      initialDate={month===current?local(now).slice(0,10):month+'-01'} refresh={()=>{setRetry(n=>n+1);refresh();}}/>
  </>;
  if(report&&(mode==='bulk'||(mode==='member'&&person)))return <div className={css.wrap}>
    <Management client={client} members={members} person={mode==='member'?person:undefined}
      close={()=>change()} openRecords={()=>change('records',personId)}
      updated={msg=>{refresh();change();notify(msg);setReport(undefined);setRetry(n=>n+1);}}/>
  </div>;
  return <section className={css.wrap}>
    <button onClick={back}>← 設定へ</button>
    <h2>研究室の管理画面</h2>
    {notice&&<p role="status">{notice}</p>}
    {report&&(members[0]?.id?<button className={css.bulk} onClick={()=>change('bulk')}>◆ 研究石の配布・メール送信</button>:<p>メンバー管理には 012_management.sql の適用が必要です。</p>)}
    {report&&members[0]?.id&&<Scheduled client={client} members={members}/>}
    {report&&members[0]?.id&&<GrantHistory client={client} members={members}/>}
    {report&&<AdminGachaDemo/>}
    <div className={css.month}>
      <button aria-label="前月" disabled={month==='2000-01'} onClick={()=>shift(-1)}>‹</button>
      <strong>{month.slice(0,4)}年 {Number(month.slice(5))}月</strong>
      <button aria-label="翌月" disabled={month>=current} onClick={()=>shift(1)}>›</button>
      <button disabled={!report} onClick={()=>exportMonth(month,members)}>全員のCSV ↓</button>
    </div>
    {!report?<p role="status">{error||'集計中…'} {error&&<button onClick={()=>setRetry(n=>n+1)}>再取得</button>}</p>:<>
      <div className={css.totals}>
        <div>現在の在室<strong>{members.filter(m=>m.inside).length} / {members.filter(m=>!m.suspended).length}人</strong></div>
        <div>月間の延べ在室時間<strong>{duration(members.reduce((sum,m)=>sum+m.seconds,0)*1000)}</strong></div>
      </div>
      <h3>曜日・時間帯別の平均在室人数</h3>
      <div className={css.map}>
        <span/>{hours.map(h=><span key={h}>{h}時</span>)}
        {weekdays.map((day,i)=><div className={css.line} key={day}>
          <span>{day}</span>{hours.map(h=>{
            const s=slots.find(x=>x.weekday===i+1&&x.hour===h);
            if(!s)return <span key={h}>–</span>;
            const level=s.people/(peak?.people||1);
            return <button key={h} aria-label={description(s)} aria-pressed={focus===s}
              style={{background:'color-mix(in srgb,var(--accent) '+(5+level*88)+'%,var(--paper))',color:level>.55?'var(--paper)':'var(--ink)'}}
              onClick={()=>pick(s)}>{s.people===0?'0':s.people<.1?'<.1':s.people.toFixed(1)}</button>;
          })}
        </div>)}
      </div>
      <p aria-live="polite">{focus?(selected?'選択中　':'最多　')+description(focus):'この月の在室記録はありません。'}</p>
      <small>各枠は3時間。未経過の時間は集計に含みません。</small>
      <h3>メンバー別の月間記録</h3>
      <div className={css.filter}>
        <input type="search" aria-label="名前か番号で検索" placeholder="名前・番号で検索" value={filter} onChange={e=>setFilter(e.target.value)}/>
        <button aria-pressed={onlyInside} onClick={()=>setOnlyInside(!onlyInside)}>在室中のみ</button>
      </div>
      <small>在室状況は現在のものです。{local(Date.parse(report.now)).slice(11)} 更新</small>
      {rows.map(m=><button className={css.member} key={m.id??m.code} disabled={!m.id} onClick={()=>change('member',m.id)}>
        <span><b>{m.nickname}</b><small>#{m.code} {m.is_admin?'管理者':''}{m.self?'（自分）':''}</small></span>
        <span data-in={m.inside}>{m.suspended?'停止中':m.inside?'● 在室':'退室'}</span>
        <span>{duration(m.seconds*1000)}<small>{m.days}日　›</small></span>
      </button>)}
      {!rows.length&&<p>該当するメンバーはいません。</p>}
    </>}
  </section>;
}
