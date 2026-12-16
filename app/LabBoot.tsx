import { useEffect, useRef, useState, type CSSProperties } from 'react';
import LabStandby from './LabStandby';
import { characters, Pixel } from './Pixel';
import styles from './LabBoot.module.css';

export const samples = { N:[26], R:[75], SR:[70], SSR:[34], UR:[54],
  '10連':[26,59,75,10,27,27,34,5,70,9] };

const ranks = ['N','R','SR','SSR','UR'];
const colors = ['#edffff','#41bbff','#d587ff','#ffda57','#83fff3'];

const revealAt = .75;

function playCue(audio: AudioContext, level: number, seconds: number) {
  const start = audio.currentTime;
  const gain = audio.createGain();
  gain.gain.value = 0.055;
  gain.connect(audio.destination);
  function note(hz:number, delay:number, length:number) {
    const osc = audio.createOscillator();
    const envelope = audio.createGain();
    const t = start + delay;
    osc.type = 'triangle';
    osc.frequency.value = hz;
    envelope.gain.setValueAtTime(0,t);
    envelope.gain.linearRampToValueAtTime(1,t+.008);
    envelope.gain.exponentialRampToValueAtTime(.001,t+length);
    osc.connect(envelope).connect(gain);
    osc.start(t);
    osc.stop(t+length);
  }
  note(330,0,.15);
  note(660,seconds*.22,.18);
  [523,659,784,988,1047,1319].slice(0,level+2).forEach((hz,i)=>note(hz,seconds*revealAt+i*.07,.32));
  return () => gain.disconnect();
}

type Props = {
  ids:number[];
  demo:boolean;
  owned:Record<number,number>;
  audio:AudioContext|null;
  finish:()=>void;
};

export default function LabBoot({ids,demo,owned,audio,finish}:Props) {
  const [index,setIndex] = useState(0);
  const [online,setOnline] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const id = ids[index];
  const {rank,name} = characters[id];
  const level = ranks.indexOf(rank);
  const concealed = demo && !owned[id];
  const reboot = id===9;
  const isNew = !demo && ids.indexOf(id)===index && owned[id]===ids.filter(k=>k===id).length;
  const duration = ids.length===1 ? [4500,4800,6600,7200,7900][level] : [1400,1500,3400,4100,4800][level];

  useEffect(()=>{
    stage.current?.scrollIntoView({block:'nearest'});
  },[]);

  useEffect(()=>{
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const skip = window.setTimeout(finish,0);
      return ()=>window.clearTimeout(skip);
    }
    const reveal = window.setTimeout(()=>setOnline(true),duration*revealAt);
    const advance = window.setTimeout(()=>{
      if (index===ids.length-1) finish();
      else { setOnline(false); setIndex(index+1); }
    },duration);
    return ()=>{ window.clearTimeout(reveal); window.clearTimeout(advance); };
  },[duration,index,ids.length,finish]);

  useEffect(()=>{
    if (audio?.state==='running') return playCue(audio,level,duration/1000);
  },[audio,level,duration,index]);

  return <div ref={stage}>
    <div key={index} className={styles.stage} data-rank={rank}
      style={{'--light':colors[level],'--time':duration+'ms'} as CSSProperties}>
      <LabStandby active/>
      <div className={styles.lighting}/>
      <div className={styles.sky}>
        {level===4 && <div className={styles.aurora}/>}
        {Array.from({length:[0,0,1,3,7][level]},(_,i)=>
          <i key={i} style={{left:(93-(i*13)%33)+'%',top:(9+(i*17)%28)+'%',
            animationDelay:duration*(.38+i*.028)+'ms'}}/>)}
      </div>
      {level>=3 && <div className={styles.upgrade}/>}
      <div className={styles.ring}/>
      <div className={styles.unit} aria-hidden="true">{concealed ? <svg viewBox="0 0 32 32" shapeRendering="crispEdges">
        <path fill="#101a37" stroke="var(--light)" d="M6 4H26V6H28V26H26V28H6V26H4V6H6Z"/>
        <path fill="var(--light)" d="M10 10H12V8H20V10H22V16H20V18H18V20H14V16H16V14H18V12H14V14H10ZM14 22H18V25H14Z"/>
      </svg> : <Pixel id={id} size={320}/>}</div>
      <div className={styles.scan}/>
      {reboot && <div className={styles.reboot}>99%　REBOOT...</div>}
      <div className={styles.status}>{online?'ONLINE': 'BOOT'}　{index+1}/{ids.length}</div>
      {demo && <div className={styles.demo}>DEMO</div>}
      <div className={styles.track}><div/></div>
      {online && <div className={styles.name} role="status">
        <b>{rank}</b> {concealed ? '？？？' : name} {isNew && <strong>NEW</strong>}
      </div>}
    </div>
    <button type="button" className="w-full mt-2 rounded-lg border py-2 font-bold" onClick={finish}>
      {demo?'デモを終了':'スキップして結果を見る'}
    </button>
  </div>;
}
