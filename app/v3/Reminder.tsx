'use client';
import {useEffect,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';

const key=process.env.NEXT_PUBLIC_LAS_PUSH_KEY;
async function subscription(){
  const registration=await navigator.serviceWorker?.getRegistration('/v3');
  if(registration?.scope!==new URL('/v3',location.origin).href)return null;
  return registration.pushManager?.getSubscription();
}
export async function disableReminder(client:SupabaseClient){
  const sub=await subscription();
  if(!sub)return;
  const stopped=await sub.unsubscribe().catch(()=>false);
  const result=await client.rpc('las_reminder',{target:sub.endpoint,enabled:false});
  if(!stopped && result.error) throw Error();
}

export default function Reminder({client}:{client:SupabaseClient}){
  const [on,setOn]=useState(false);
  const [busy,setBusy]=useState(true);
  const [message,setMessage]=useState('');
  const [ready,setReady]=useState(false);
  const [supported,setSupported]=useState(false);
  useEffect(()=>{
    let active=true;
    async function check(){
      if(!('Notification' in window && 'PushManager' in window && 'serviceWorker' in navigator)){
        setMessage('iPhoneではホーム画面に追加し、LASのアイコンから開いてください。対応ブラウザが必要です。');
        return;
      }
      setSupported(true);
      const response=await fetch('/api/reminders/status',{cache:'no-store',signal:AbortSignal.timeout(8000)}).catch(()=>null);
      const config=response?.ok?await response.json():{ready:false};
      if(active)setReady(!!config.ready);
      const sub=await subscription();
      if(!sub)return;
      const result=await client.rpc('las_reminder',{target:sub.endpoint});
      if(result.error)throw Error();
      if(active)setOn(result.data);
    }
    check().catch(()=>setMessage('設定を確認できませんでした。')).finally(()=>{if(active)setBusy(false);});
    return ()=>{active=false;};
  },[client]);
  async function toggle(){
    setBusy(true);
    setMessage('');
    try{
      if(on){
        await disableReminder(client);
        setOn(false);
        return;
      }
      if(!key||!ready)return;
      if(await Notification.requestPermission()!=='granted'){
        setMessage('端末またはブラウザの設定で通知を許可してください。');
        return;
      }
      await navigator.serviceWorker.register('/las-sw.js',{scope:'/v3'});
      const worker=await navigator.serviceWorker.ready;
      const sub=await worker.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});
      const {data,error}=await client.rpc('las_reminder',{target:sub.endpoint,enabled:true});
      if(error||!data){
        if(!error)await sub.unsubscribe();
        setMessage(error?.message==='device_limit'?'登録できる端末は5台までです。':
          !error?'別の登録を解除しました。もう一度オンにしてください。':'登録できませんでした。通信と通知用SQLを確認してください。');
        return;
      }
      setOn(true);
    }catch{setMessage('変更できませんでした。通知の権限と通信を確認してください。');}
    finally{setBusy(false);}
  }
  async function test(){
    setBusy(true);
    try{
      if(await Notification.requestPermission()!=='granted'){
        setMessage('端末またはブラウザの設定で通知を許可してください。');
        return;
      }
      const worker=await navigator.serviceWorker.register('/las-sw.js',{scope:'/v3'});
      if(!worker.active)await navigator.serviceWorker.ready;
      await worker.showNotification('LAS ｜ 表示テスト',{
        body:'この端末での通知表示を確認しています。打刻は変更されません。',
        tag:'las-test',icon:'/las/icon-192.png'
      });
      setMessage('端末の通知欄をご確認ください。サーバー配信は別途確認が必要です。');
    }catch{setMessage('通知を表示できませんでした。端末の設定をご確認ください。');}
    finally{setBusy(false);}
  }
  return <section className="mt-5 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-950">
    <div className="flex items-center justify-between gap-2">
      <h3 className="font-bold">退室忘れ通知</h3>
      <button type="button" role="switch" aria-label="退室忘れ通知" aria-checked={on}
        disabled={busy||!supported||((!key||!ready)&&!on)} onClick={toggle}
        className="rounded-full px-4 py-2 font-bold bg-slate-200 aria-checked:bg-emerald-800 aria-checked:text-white">
        {busy?'…':on?'オン':'オフ'}
      </button>
    </div>
    <p className="mt-2">個人設定で選んだタイミングで、この端末に通知します。12時間後の通知には管理者の定期チェック設定が必要です。時間の通知だけで退室は記録されません。</p>
    {supported&&!busy&&(!ready||!key)&&<p className="mt-2 text-amber-800">サーバーの通知設定を確認できません。定期配信には管理者の設定が必要です。</p>}
    {supported&&<button type="button" className="mt-3 underline" disabled={busy} onClick={test}>この端末で通知をテスト</button>}
    <p role="status" className="mt-1 text-amber-800">{message}</p>
  </section>;
}
