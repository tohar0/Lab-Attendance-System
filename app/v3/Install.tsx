'use client';

import {createContext, useContext, useEffect, useState, type ReactNode} from 'react';

type InstallEvent = Event & {prompt:()=>Promise<unknown>};
const InstallContext = createContext<InstallEvent|null>(null);

export function InstallProvider({children}:{children:ReactNode}) {
  const [event,setEvent]=useState<InstallEvent|null>(null);
  useEffect(()=>{
    const capture=(e:Event)=>{
      e.preventDefault();
      setEvent(e as InstallEvent);
    };
    const clear=()=>setEvent(null);
    window.addEventListener('beforeinstallprompt',capture);
    window.addEventListener('appinstalled',clear);
    if ('serviceWorker' in navigator && process.env.NODE_ENV==='production') {
      navigator.serviceWorker.register('/las-sw.js',{scope:'/v3'}).catch(console.warn);
    }
    return ()=>{
      window.removeEventListener('beforeinstallprompt',capture);
      window.removeEventListener('appinstalled',clear);
    };
  },[]);
  return <InstallContext.Provider value={event}>{children}</InstallContext.Provider>;
}

export function InstallGuide(){
  const event=useContext(InstallContext);
  const [used,setUsed]=useState<InstallEvent|null>(null);
  return <details className="mt-5 rounded-xl p-4 bg-emerald-50 text-emerald-950 text-sm leading-6 [@media(display-mode:standalone)]:hidden">
    <summary className="font-bold cursor-pointer">LASをホーム画面に追加</summary>
    {event && event!==used && <button className="my-3 rounded-lg bg-emerald-800 text-white px-4 py-2"
      onClick={()=>{setUsed(event);void event.prompt().catch(console.warn);}}>インストール</button>}
    <p className="mt-2"><b>iPhone</b>　Safariの共有メニューで「ホーム画面に追加」を選びます。「Webアプリとして開く」があればオンにします。</p>
    <p className="mt-2"><b>Android</b>　Chromeの︙から「ホーム画面に追加」または「アプリをインストール」を選びます。</p>
  </details>;
}
