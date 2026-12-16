import {useCallback,useEffect,useRef,useState} from 'react';
import {measureCampus} from './campus';

const status={
  off:'', checking:'現在地を確認中…', near:'生田キャンパス付近です。',away:'生田キャンパスの範囲外です。',
  uncertain:'境界付近または測位精度が低いため、判定を保留しました。',
  denied:'位置情報が許可されていません。端末とブラウザの設定をご確認ください。',
  unavailable:'現在地を取得できませんでした。屋外などで再度お試しください。',
  unsupported:'この環境では位置情報を利用できません。HTTPSで開いてください。'
};

export default function useCampus(userId:string){
  const key='las:campus:foreground:'+userId;
  const [enabled,setEnabled]=useState(false);
  const [zone,setZone]=useState<keyof typeof status>('off');
  const [detail,setDetail]=useState('');
  const generation=useRef(0);
  const invalidate=useCallback(()=>{generation.current++;},[]);
  const locate=useCallback(()=>{
    setDetail('');
    const request=++generation.current;
    if(document.hidden){setZone('off');return;}
    if(!window.isSecureContext||!navigator.geolocation){setZone('unsupported');return;}
    setZone('checking');
    try{
      navigator.geolocation.getCurrentPosition(
        ({coords})=>{
          if(request!==generation.current)return;
          const result=measureCampus(coords);
          setZone(result.zone);
          if(result.distance!==undefined)setDetail('判定中心から約'+result.distance+'m・測位精度 ±'+result.accuracy+'m');
        },
        error=>{if(request===generation.current)setZone(error.code===1?'denied':'unavailable');},
        {enableHighAccuracy:true,maximumAge:0,timeout:12000}
      );
    }catch{setZone('unavailable');}
  },[]);
  useEffect(()=>{
    const start=setTimeout(()=>{
      try{if(localStorage.getItem(key)==='on'){setEnabled(true);locate();}}catch{}
    },0);
    return ()=>{clearTimeout(start);invalidate();};
  },[key,locate,invalidate]);
  useEffect(()=>{
    if(!enabled)return;
    document.addEventListener('visibilitychange',locate);
    // Recheck while visible. Never track in the background.
    const refresh=()=>{if(!document.hidden)locate();};
    const timer=zone==='near'||zone==='away'||zone==='uncertain'?setTimeout(refresh,120000):undefined;
    const expiry=zone==='checking'?setTimeout(()=>{generation.current++;setZone('unavailable');setDetail('');},20000):undefined;
    return ()=>{clearTimeout(timer);clearTimeout(expiry);document.removeEventListener('visibilitychange',locate);};
  },[enabled,locate,zone]);
  function toggle(){
    try{if(enabled)localStorage.removeItem(key);else localStorage.setItem(key,'on');}catch{}
    setEnabled(!enabled);
    if(enabled){generation.current++;setZone('off');setDetail('');}else locate();
  }
  return {enabled,toggle,locate,zone,detail,message:status[zone]};
}
