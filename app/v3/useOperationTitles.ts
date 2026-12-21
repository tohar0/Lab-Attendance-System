import {useCallback,useEffect,useRef,useState,type PointerEvent,type MouseEvent} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import type {Game} from '../GamePanel';
import {endsWith,gesture,operationIds,recent,type Direction,type Operation} from './operationRules';

export type Award=Game['awards'][number];
type Stamp<T>={value:T;time:number};
type Gesture=ReturnType<typeof gesture>;
type TapKey='logo'|'version'|'background'|'pet'|'clock'|'date';

// Pointer capture makes a drag on the relative robot area the same on touch and desktop.
// Keyboard activation also counts as a tap without intercepting any global keystrokes.
export function usePressGesture(onGesture:(value:Gesture)=>void,directions=false){
  const start=useRef<{id:number;x:number;y:number;time:number;distance:number}|null>(null);
  const keyStart=useRef<number|undefined>(undefined);
  return {
    onPointerDown:(event:PointerEvent<HTMLButtonElement>)=>{
      if(!event.isPrimary||event.button!==0)return;
      start.current={id:event.pointerId,x:event.clientX,y:event.clientY,time:performance.now(),distance:0};
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    onPointerMove:(event:PointerEvent<HTMLButtonElement>)=>{
      const s=start.current;
      if(s?.id===event.pointerId)s.distance=Math.max(s.distance,Math.hypot(event.clientX-s.x,event.clientY-s.y));
    },
    onPointerUp:(event:PointerEvent<HTMLButtonElement>)=>{
      const s=start.current;
      if(!s||s.id!==event.pointerId)return;
      start.current=null;
      const dx=event.clientX-s.x,dy=event.clientY-s.y;
      if(s.distance>12&&Math.hypot(dx,dy)<=12)return;
      onGesture(gesture(dx,dy,performance.now()-s.time));
    },
    onPointerCancel:()=>{start.current=null;},
    onLostPointerCapture:()=>{start.current=null;},
    onContextMenu:(event:MouseEvent<HTMLButtonElement>)=>event.preventDefault(),
    onClick:(event:MouseEvent<HTMLButtonElement>)=>{if(event.detail===0)onGesture('tap');},
    onKeyDown:(event:React.KeyboardEvent<HTMLButtonElement>)=>{
      if(event.key===' '||event.key==='Enter'){
        event.preventDefault();
        if(!event.repeat)keyStart.current=performance.now();
      }else if(directions&&['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(event.key)){
        event.preventDefault();
        if(!event.repeat)onGesture(event.key.slice(5,6) as Direction);
      }
    },
    onKeyUp:(event:React.KeyboardEvent<HTMLButtonElement>)=>{
      if(event.key!==' '&&event.key!=='Enter')return;
      event.preventDefault();
      if(keyStart.current!==undefined){
        onGesture(gesture(0,0,performance.now()-keyStart.current));
        keyStart.current=undefined;
      }
    },
    onBlur:()=>{keyStart.current=undefined;}
  };
}

export default function useOperationTitles(client:SupabaseClient,awards:Award[]|undefined){
  const completed=useRef(new Set<Operation>());
  const pending=useRef(new Set<Operation>());
  const supported=useRef(true);
  const [discovered,setDiscovered]=useState<Award[]>([]);
  const [notifications,setNotifications]=useState<string[]>([]);
  const [failure,setFailure]=useState('');
  const [terminal,setTerminal]=useState(false);
  const [motion,setMotion]=useState<string>();
  const taps=useRef<Partial<Record<TapKey,Stamp<TapKey>[]>>>({});
  const swipes=useRef<Stamp<Direction>[]>([]);
  const visited=useRef<Stamp<number>[]>([]);
  const themes=useRef(new Set<string>());
  const motionTimer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);

  useEffect(()=>()=>clearTimeout(motionTimer.current),[]);
  useEffect(()=>{
    if(!notifications.length&&!failure)return;
    const timer=setTimeout(()=>{setNotifications([]);setFailure('');},7000);
    return ()=>clearTimeout(timer);
  },[notifications,failure]);

  const claim=useCallback(async(action:Operation)=>{
    if(!supported.current||completed.current.has(action)||pending.current.has(action)||
      awards?.some(a=>a.hiddenNo===operationIds[action]&&a.unlocked))return;
    pending.current.add(action);
    try{
      const {data,error}=await client.rpc('las_discover',{action});
      if(error){
        // Deploying the client before SQL must never disrupt the ordinary app.
        if(error.code==='PGRST202'){supported.current=false;return;}
        setFailure('発見を保存できませんでした。同じ操作で再試行できます。');
        return;
      }
      completed.current.add(action);
      const gained=(data as Award[]|null)??[];
      if(gained.length){
        setDiscovered(prev=>[...prev,...gained.filter(a=>!prev.some(b=>b.hiddenNo===a.hiddenNo))]);
        setNotifications(prev=>[...prev,...gained.map(a=>a.name??'')]);
      }
    }catch{setFailure('発見を保存できませんでした。同じ操作で再試行できます。');}
    finally{pending.current.delete(action);}
  },[client,awards]);

  function play(value:string){
    setMotion(value);
    clearTimeout(motionTimer.current);
    motionTimer.current=setTimeout(()=>setMotion(undefined),1100);
  }
  function openTerminal(){
    setTerminal(true);
    void claim('terminal');
  }
  function tap(key:TapKey){
    const now=performance.now();
    const window=key==='logo'?8000:key==='background'?10000:key==='pet'?20000:5000;
    const events=recent(taps.current[key]??[],key,now,window);
    taps.current[key]=events;
    const count=events.length;
    if(key==='logo'&&count>=10){taps.current.logo=[];void claim('logo');openTerminal();}
    if(key==='version'&&count>=5){taps.current.version=[];void claim('version');}
    if(key==='background'&&count>=10){taps.current.background=[];void claim('background');}
    if(key==='clock'&&count>=7){taps.current.clock=[];void claim('clock');}
    if(key==='date'&&count>=5){taps.current.date=[];void claim('date');}
    if(key==='pet'){
      if(events.filter(e=>now-e.time<=5000).length>=5){void claim('pet');play('pet');}
      if(count>=30){taps.current.pet=[];void claim('rapid');play('rapid');}
    }
  }
  function logoGesture(value:Gesture){
    if(value==='hold'||value==='patience')openTerminal();
    else if(value==='tap')tap('logo');
  }
  function robotGesture(value:Gesture){
    if(!value)return;
    if(value==='tap'){tap('pet');swipes.current=[];return;}
    if(value==='hold'||value==='patience'){
      swipes.current=[];
      void claim('hold');
      if(value==='patience')void claim('patience');
      play('pet');return;
    }
    const now=performance.now();
    const sequence=recent(swipes.current,value,now,6000,4);
    swipes.current=sequence;
    const match=(pattern:Direction[])=>endsWith(sequence,pattern,now,6000);
    if(match(['U','U','U'])){void claim('jump');play('jump');swipes.current=[];}
    else if(match(['D','D','D'])){void claim('gravity');play('gravity');swipes.current=[];}
    else if(match(['L','R','L','R'])||match(['R','L','R','L'])){void claim('sway');play('sway');swipes.current=[];}
    else if(match(['U','R','D','L'])){void claim('circle');play('circle');swipes.current=[];}
  }
  function visit(current:number,next:number){
    if(current===next)return;
    const now=performance.now();
    const previous=visited.current;
    // Include the page from which the first transition was made.
    const events=recent(previous.at(-1)?.value===current?previous:[{value:current,time:now}],next,now,60000);
    visited.current=events;
    if([0,1,2,3,4].every(i=>events.some(e=>e.value===i)))void claim('navigation');
    const roundtrip=(a:number,b:number)=>Array.from({length:11},(_,i)=>i%2?b:a);
    if(endsWith(events,roundtrip(0,4),now,30000)||endsWith(events,roundtrip(4,0),now,30000))void claim('roundtrip');
  }
  function theme(value:string){
    themes.current.add(value);
    if(themes.current.size===3)void claim('theme');
  }

  return {claim,tap,logoGesture,robotGesture,visit,theme,terminal,closeTerminal:()=>setTerminal(false),
    motion,discovered,notifications,failure,dismiss:()=>{setNotifications([]);setFailure('');}};
}
