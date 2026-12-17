import {useCallback,useEffect,useRef,useState} from 'react';
import {canEnter,measureCampus,outsideSince} from './campus';

const status={
  off:'',checking:'現在地を確認中…',near:'判定中心から200m以内です。',warning:'200m以上離れています。',away:'400m以上離れています。',
  uncertain:'測位精度が不足しています。窓際や屋外で再確認してください。',
  denied:'位置情報の許可を端末の設定で確認してください。',
  unavailable:'現在地を取得できませんでした。屋外などで再度お試しください。',
  unsupported:'この環境では位置情報を利用できません。'
};

type Reading={zone:keyof typeof status;detail:string;time:number};
function readPosition():Promise<Reading>{
  return new Promise(resolve=>{
    const fallback=(zone:Reading['zone'])=>resolve({zone,detail:'',time:0});
    if(!window.isSecureContext||!navigator.geolocation)return fallback('unsupported');
    const timer=setTimeout(()=>fallback('unavailable'),20000);
    try{
      navigator.geolocation.getCurrentPosition(({coords,timestamp})=>{
        clearTimeout(timer);
        if(!Number.isFinite(timestamp)||Math.abs(Date.now()-timestamp)>20000)return fallback('unavailable');
        const r=measureCampus(coords);
        resolve({zone:r.zone,time:timestamp,detail:r.distance===undefined?'':'中心から約'+r.distance+'m・精度 ±'+r.accuracy+'m'});
      },e=>{clearTimeout(timer);fallback(e.code===1?'denied':'unavailable');},
      {enableHighAccuracy:true,maximumAge:0,timeout:12000});
    }catch{clearTimeout(timer);fallback('unavailable');}
  });
}

export default function useCampus(visit:number|undefined,exit:(version:number)=>void){
  const [zone,setZone]=useState<Reading['zone']>('off');
  const [detail,setDetail]=useState('');
  const [feedback,report]=useState('');
  const callback=useRef(exit);
  const seq=useRef(0);
  const alerted=useRef<number|undefined>(undefined);
  const since=useRef<number|undefined>(undefined);
  useEffect(()=>{callback.current=exit;},[exit]);
  const locate=useCallback(async()=>{
    const n=++seq.current;
    if(document.hidden)return false;
    if(visit===undefined){setZone('checking');setDetail('');}
    const r=await readPosition();
    if(seq.current!==n||document.hidden)return false;
    setZone(r.zone);
    setDetail(r.detail);
    if(visit===undefined)return canEnter(r.zone);
    if((r.zone==='away'||r.zone==='warning')&&alerted.current!==visit){
      alerted.current=visit;
      if('Notification' in window&&Notification.permission==='granted'&&navigator.serviceWorker){
        void navigator.serviceWorker.getRegistration('/v3').then(worker=>worker?.showNotification('LAS ｜ 退室の確認',{
          body:'判定中心から200m以上離れました。400m以上で自動退室します。',tag:'las-distance',icon:'/las/icon-192.png'
        })).catch(()=>report('通知を表示できませんでした。'));
      }
    }
    const next=outsideSince(since.current,r.zone,r.time);
    since.current=next.since;
    if(next.confirmed)callback.current(visit);
    return false;
  },[visit]);
  useEffect(()=>{
    since.current=undefined;
    const resume=()=>{
      ++seq.current;
      since.current=undefined;
      setZone('off');setDetail('');
      if(visit!==undefined&&!document.hidden)void locate();
    };
    const start=setTimeout(resume,0);
    const timer=setInterval(()=>{if(visit!==undefined&&!document.hidden)void locate();},31000);
    document.addEventListener('visibilitychange',resume);
    return ()=>{seq.current+=1;clearTimeout(start);clearInterval(timer);document.removeEventListener('visibilitychange',resume);};
  },[visit,locate]);
  async function notify(){
    try{
      if(!('Notification' in window&&navigator.serviceWorker))throw Error();
      if(await Notification.requestPermission()!=='granted')throw Error();
      const reg=await navigator.serviceWorker.getRegistration('/v3');
      if(!reg)throw Error();
      await reg.showNotification('LAS ｜ 距離通知テスト',{body:'位置情報による退室確認の表示テストです。打刻は変わりません。',tag:'las-distance-test'});
      report('通知欄をご確認ください。');
    }catch{report('ホーム画面に追加したLASから開き、端末で通知を許可してください。');}
  }
  return {notify,feedback,locate,zone,detail,message:status[zone]};
}
