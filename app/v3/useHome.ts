import {useCallback,useEffect,useRef,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import type {Game} from '../GamePanel';
import {firstEntryToday} from './recordDays';

export type Theme='A'|'B'|'C';
type Snapshot = {
  theme:Theme; review?:boolean|null; version:number; inside:boolean; last:string|null; now:string;
  seconds:number; streak:number; members:string[];
  recent:{id:number;entered:boolean;stamped:string}[];
};

export default function useHome(client:SupabaseClient){
  const [connectionError,fail]=useState('');
  const [reaction,reactTo]=useState<'enter'|'exit'>();
  const [snapshot,setSnapshot]=useState<Snapshot>();
  const [notice,setNotice]=useState('');
  const [busy,setBusy]=useState(false);
  const [now,setNow]=useState<number>();
  const [game,setGame]=useState<Game>();
  const [bonus,setBonus]=useState<Game['rewards']>();
  const closeBonus=useCallback(()=>setBonus(undefined),[]);
  const revision=useRef(0);
  const updateGame=(value:Game)=>{revision.current++;setGame(value);};
  const lock=useRef(false);
  const offset=useRef(0);
  useEffect(()=>{
    if(!reaction)return;
    const timer=setTimeout(()=>reactTo(undefined),1600);
    return ()=>clearTimeout(timer);
  },[reaction]);
  const query=useCallback(async(action='view',version?:number,departure?:string,automatic=false)=>{
    if(lock.current){if(action!=='view') setNotice('データを更新中です。もう一度押してください。');return;}
    lock.current=true;
    if(action!=='view')setBusy(true);
    try {
      const review=action==='stay'||action==='correct';
      const {data,error}=review
        ?await client.rpc('las_checkout_review',{expected:version,decision:action,departure:departure??null})
        :await client.rpc('las_home',{action,expected:version??null});
      if(error){
        if(!error.code||error.code==='PGRST202'&&!review){
          fail(error.code==='PGRST202'?'打刻用のデータベースが未設定です。':'通信が途切れました。打刻結果を確認してください。');
          return;
        }
        if(error.message==='stale_punch'){
          const latest=await client.rpc('las_home');
          if(latest.error){fail('最新の在室状況を取得できませんでした。');return;}
          setSnapshot(latest.data);
          offset.current=Date.parse(latest.data.now)-Date.now();
          setNow(Date.parse(latest.data.now));
          setNotice('別の打刻がありました。現在の状態を確認してください。');
        }else if(error.message==='invalid_time')setNotice('退室時刻は入室後から現在までの範囲で入力してください。');
        else if(review&&error.code==='PGRST202')setNotice('009_checkout.sql を適用してから再度お試しください。');
        else fail('最新の在室状況を取得できませんでした。');
        return;
      }
      fail('');
      if(action==='enter'||action==='exit')reactTo(action);
      const result:Snapshot=data;
      offset.current=Date.parse(result.now)-Date.now();
      setNow(Date.parse(result.now));
      setSnapshot(result);
      const request=++revision.current;
      void client.rpc('las_game').then(({data,error})=>{
        if(error||request!==revision.current)return;
        setGame(data);
        if(action==='enter'&&data.rewards&&firstEntryToday(result.recent,result.version))
          setBonus(data.rewards);
      });
      setNotice(automatic?'400m以上離れたため自動退室しました。時刻の修正は「記録」から行えます。':action==='view'?'':action==='stay'?'在室を継続しました。':action==='correct'?'指定した時刻で退室を記録しました。':action==='enter'?'入室を記録しました。':action==='exit'?'退室を記録しました。':'テーマを保存しました。');
    }catch{fail('通信が途切れました。打刻結果を確認してください。');}
    finally{lock.current=false;setBusy(false);}
  },[client]);
  useEffect(()=>{
    const refresh=()=>{if(!document.hidden)void query();};
    const start=setTimeout(refresh,0);
    const sync=setInterval(refresh,60000);
    const tick=setInterval(()=>setNow(Date.now()+offset.current),1000);
    document.addEventListener('visibilitychange',refresh);
    return ()=>{clearTimeout(start);clearInterval(sync);clearInterval(tick);document.removeEventListener('visibilitychange',refresh);};
  },[query]);

  return {connectionError,reaction,reactTo,snapshot,notice,setNotice,busy,now,game,bonus,closeBonus,updateGame,query};
}
