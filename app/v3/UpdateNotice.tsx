'use client';

import {useEffect,useState} from 'react';

export default function UpdateNotice({current}:{current:string}){
  const [latest,setLatest]=useState<{build:string;version:string}>();
  const [dismissed,dismiss]=useState('');
  useEffect(()=>{
    let request:AbortController|undefined;
    let checked=0;
    let active=true;
    async function check(){
      if(document.hidden||request||Date.now()-checked<15000)return;
      checked=Date.now();
      request=new AbortController();
      const timeout=setTimeout(()=>request?.abort(),10000);
      try{
        const response=await fetch('/api/version',{cache:'no-store',signal:request.signal});
        if(!response.ok)return;
        const data=await response.json();
        if(!active||typeof data?.build!=='string'||!data.build||typeof data.version!=='string')return;
        setLatest(data.build===current?undefined:data);
      }catch{
        // Offline and temporary network failures must not interrupt attendance.
      }finally{
        clearTimeout(timeout);
        request=undefined;
      }
    }
    void check();
    const timer=setInterval(check,5*60*1000);
    document.addEventListener('visibilitychange',check);
    window.addEventListener('online',check);
    window.addEventListener('pageshow',check);
    return ()=>{
      active=false;
      request?.abort();
      clearInterval(timer);
      document.removeEventListener('visibilitychange',check);
      window.removeEventListener('online',check);
      window.removeEventListener('pageshow',check);
    };
  },[current]);
  if(!latest||dismissed===latest.build)return null;
  return <aside aria-label="アプリの更新" className="fixed inset-x-3 top-[max(12px,env(safe-area-inset-top))] z-[100] mx-auto flex max-w-lg flex-wrap items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-950 p-4 text-sm text-white shadow-xl">
    <div role="status" className="min-w-44 flex-1">
      <strong>LAS v{latest.version} に更新できます</strong>
      <p className="mt-1 text-xs text-emerald-100">更新すると入力中の内容は消えます。</p>
    </div>
    <button type="button" onClick={()=>dismiss(latest.build)} className="py-3">あとで</button>
    <button type="button" onClick={()=>location.reload()} className="rounded-xl bg-emerald-200 px-4 py-3 font-bold text-emerald-950">更新する</button>
  </aside>;
}
