import {useCallback,useEffect,useRef,useState} from 'react';
import {campusZone} from './campus';

const status={
  off:'', checking:'現在地を確認中…', near:'生田キャンパス付近です。',away:'生田キャンパスの範囲外です。',
  uncertain:'境界付近または測位精度が低いため、判定を保留しました。',
  denied:'位置情報が許可されていません。端末とブラウザの設定をご確認ください。',
  unavailable:'現在地を取得できませんでした。屋外などで再度お試しください。',
  unsupported:'この環境では位置情報を利用できません。HTTPSで開いてください。'
};

export default function useCampus(userId:string){
  const key='las:campus:'+userId;
  const [enabled,setEnabled]=useState(false);
  const [zone,setZone]=useState<keyof typeof status>('off');
  const generation=useRef(0);
  const invalidate=useCallback(()=>{generation.current++;},[]);
  const locate=useCallback(()=>{
    const request=++generation.current;
    if(document.hidden){setZone('off');return;}
    if(!window.isSecureContext||!navigator.geolocation){setZone('unsupported');return;}
    setZone('checking');
    try{
      navigator.geolocation.getCurrentPosition(
        ({coords})=>{if(request===generation.current)setZone(campusZone(coords));},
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
    // Clear old advice rather than tracking the user continuously.
    const expiry=setTimeout(()=>{generation.current++;setZone('off');},180000);
    return ()=>{clearTimeout(expiry);document.removeEventListener('visibilitychange',locate);};
  },[enabled,locate,zone]);
  function toggle(){
    try{if(enabled)localStorage.removeItem(key);else localStorage.setItem(key,'on');}catch{}
    setEnabled(!enabled);
    if(enabled){generation.current++;setZone('off');}else locate();
  }
  return {enabled,toggle,locate,zone,message:status[zone]};
}
