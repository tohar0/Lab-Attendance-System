import {useEffect,useRef,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {Pixel,characters} from '../Pixel';
import css from './Community.module.css';
import {local} from './recordDays';

type Member={nickname:string;self:boolean;avatar:number|null;title:string|null;copies:number;collection:number;titles?:number;week:number;previous:number;month:number;total:number;weekDays:number};
type Letter={id:string;amount:number|null;created:string;body:string;read:boolean;pending?:boolean};
const duration=(n:number)=>Math.floor(n/60)+'時間'+String(n%60).padStart(2,'0')+'分';
const card='rounded-2xl border border-emerald-900/10 bg-white p-4 text-sm text-slate-800 shadow-sm';

export function Directory({client}:{client:SupabaseClient}){
  const [people,set]=useState<Member[]>();
  useEffect(()=>{
    let active=true;
    let seq=0;
    function load(){
      if(document.hidden)return;
      const n=++seq;
      void client.rpc('las_directory').then(({data,error})=>{
        if(active&&seq===n)set(old=>error?old??[]:data);
      });
    }
    load();
    const timer=setInterval(load,60000);
    document.addEventListener('visibilitychange',load);
    return ()=>{active=false;clearInterval(timer);document.removeEventListener('visibilitychange',load);};
  },[client]);
  return <section className={card+' mx-auto my-3 max-w-2xl'}>
    <h2 className="font-bold">研究室メンバー　{people?.length||''}</h2>
    {!people?.length&&<p>{people?'一覧を読み込めませんでした。':'読み込み中…'}</p>}
    {people?.map((m,i)=><details key={i} className="border-b border-slate-100 last:border-0">
      <summary className="flex cursor-pointer items-center gap-3 py-3">
        {m.avatar?<Pixel id={m.avatar} size={48} copies={m.copies}/>:<span className="grid size-12 place-items-center rounded-full bg-emerald-50">◇</span>}
        <span className="min-w-0 flex-1 break-all"><small className="block text-emerald-700">{m.title||'称号未設定'}</small><b>{m.nickname}</b>{m.self?'（自分）':''}
          {m.titles!=null&&<small className="block mt-1 text-slate-600">称号 {m.titles}個 ・ 今週 {duration(m.week)}</small>}</span>
        <span className="text-xs">{m.avatar?characters[m.avatar]?.name:'相棒未設定'}　⌄</span>
      </summary>
      <div className="mb-3 rounded-xl bg-emerald-50 p-4 text-center">
        {m.avatar&&<><div className="flex justify-center"><Pixel id={m.avatar} size={100} copies={m.copies}/></div>
          <strong>{characters[m.avatar]?.rank}　{characters[m.avatar]?.name}　{m.copies>1?Math.min(5,m.copies-1)+'凸':''}</strong>
          <p className="mb-2 text-xs">{characters[m.avatar]?.description}</p></>}
        <p>図鑑 {m.collection}種{m.titles!=null&&<>　獲得称号 {m.titles}個</>}</p>
        {m.titles!=null&&<>
          <dl className={css.metrics}>
            <div><dt>今週の在室</dt><dd>{duration(m.week)}</dd></div>
            <div><dt>先週の在室</dt><dd>{duration(m.previous)}</dd></div>
            <div><dt>今月の在室</dt><dd>{duration(m.month)}</dd></div>
            <div><dt>累計在室</dt><dd>{duration(m.total)}</dd></div>
          </dl>
          <small>今週の入室 {m.weekDays}日（月曜始まり）</small>
        </>}
      </div>
    </details>)}
  </section>;
}

export function Inbox({client,refresh}:{client:SupabaseClient;refresh:()=>void}){
  const [items,set]=useState<Letter[]>([]);
  const [gift,choose]=useState<boolean>();
  const [loaded,ready]=useState(false);
  const [error,fail]=useState(false);
  const dialog=useRef<HTMLDialogElement>(null);
  const saving=useRef(false);
  const [receipt,report]=useState('');
  const seq=useRef(0);
  const refreshRef=useRef(refresh);
  useEffect(()=>{refreshRef.current=refresh;},[refresh]);
  useEffect(()=>{
    let active=true;
    let previous='';
    async function poll(){
      if(document.hidden||saving.current)return;
      const n=++seq.current;
      const {data,error}=await client.rpc('las_inbox');
      if(!active||n!==seq.current)return;
      ready(true);
      fail(!!error);
      if(!error){
        set(data);
        const newest=data[0]?.id??'empty';
        if(previous&&previous!==newest)refreshRef.current();
        previous=newest;
      }
    }
    const timer=setInterval(poll,60000);
    const first=setTimeout(poll,0);
    document.addEventListener('visibilitychange',poll);
    return ()=>{active=false;clearTimeout(first);clearInterval(timer);document.removeEventListener('visibilitychange',poll);};
  },[client]);
  async function mark(letter:Letter){
    if(saving.current||letter.read)return;
    saving.current=true;
    ++seq.current;
    report(letter.pending?'受取中…':'更新中…');
    try{
      const {data,error}=await client.rpc('las_inbox',{mark:letter.id});
      if(error||!data?.some((row:Letter)=>row.id===letter.id&&row.read))throw new Error();
      set(data);
      report(letter.pending?'研究石 '+letter.amount+'個を獲得しました！':'既読にしました');
      if(letter.pending)refreshRef.current();
    }catch{report('更新できませんでした。もう一度押してください。');}
    finally{saving.current=false;}
  }
  const unread=items.filter(x=>!x.read);
  const gifts=unread.filter(x=>x.amount).length;
  const mails=unread.length-gifts;
  const selected=gift??(gifts>0||(!mails&&(!items.length||!!items[0].amount)));
  const rows=items.filter(x=>!!x.amount===selected);
  const icon=<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round">
    <rect x="2" y="4.5" width="20" height="15" rx="3"/><path d="m3 6 9 7 9-7"/></svg>;
  return <>
    <button className={css.launch} onClick={()=>{report('');choose(undefined);dialog.current?.showModal();}}>
      <span className={css.icon}>{icon}</span>
      <span><b>受信箱</b><small>{error?'取得できません':!loaded?'確認中…':unread.length?
        [gifts&&'ギフト '+gifts,mails&&'メール '+mails].filter(Boolean).join(' ・ '):'未読はありません'}</small></span>
      {unread.length>0&&<strong aria-label={'未読 '+unread.length+'件'}>{unread.length}</strong>}
      <span aria-hidden="true">›</span>
    </button>
    <dialog ref={dialog} aria-label="受信箱" className={css.box}>
      <header>{icon}<h2>受信箱</h2><button aria-label="閉じる" onClick={()=>dialog.current?.close()}>×</button></header>
      <div className={css.tabs}>{[true,false].map(g=><button key={String(g)} aria-pressed={selected===g} onClick={()=>{report('');choose(g);}}>
        {g?'ギフト':'メール'} <span>{g?gifts:mails}</span></button>)}</div>
      {receipt&&<p role="status" className="text-center font-bold">{receipt}</p>}
      <div className={css.list}>
        {error?<p role="alert">受信箱を確認できません。時間をおいて開き直してください。</p>:!loaded?<p>確認中…</p>:!rows.length&&
          <div className={css.empty}>{icon}<p>{selected?'ギフト':'メール'}はまだ届いていません</p></div>}
        {!error&&rows.map(x=><article key={x.id} data-read={x.read}>
          <small>{!x.read&&<b>{x.pending?'未受取':'未読'}</b>}管理者より <time dateTime={x.created}>{local(Date.parse(x.created)).replace('T',' ')}</time></small>
          {x.amount!=null&&<strong>◆ 研究石 +{x.amount} <small>{x.pending?'':x.read?'受取済み':'加算済み'}</small></strong>}
          {x.body&&<p>{x.body}</p>}
          {!x.read&&<button onClick={()=>{choose(selected);void mark(x);}}>{x.pending?'タップして受け取る':'既読にする'}</button>}
        </article>)}
      </div>
    </dialog>
  </>;
}

