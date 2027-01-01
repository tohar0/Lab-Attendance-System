import {useEffect,useRef,useState} from 'react';
import css from './Home.module.css';

const steps=[
  ['入退室を記録する','研究室に着いたら「入室する」、帰るときは「退室する」を押します。記録が完了したら、相棒と一緒に時刻を確認できます。'],
  ['打刻を忘れたとき','在室中はホームから実際の退室時刻を入力できます。過去の記録は「記録」で日付を選んで修正できます。入室には位置情報の許可が必要です。400m以上離れると強制退室します。'],
  ['研究ミッションに挑戦する','個人の進捗は「ホーム」、共同研究の進捗は「メンバー」で確認できます。報酬はホームでまとめて受け取りましょう。'],
  ['相棒を見つける','その日の初回入室や在室時間に応じて研究石が貯まります。10個でガチャを1回。貯めたRPは「ラボ」の「交換所」で相棒と交換できます。図鑑で相棒を選び、実績で称号を設定できます。']
];
export default function Guide({userId,first}:{userId:string;first:boolean}){
  const dialog=useRef<HTMLDialogElement>(null);
  const [index,step]=useState(0);
  const key='las:guide:'+userId;
  useEffect(()=>{
    if(!first)return;
    try{if(!localStorage.getItem(key))dialog.current?.showModal();}catch{}
  },[first,key]);
  return <>
    <button className={css.help} aria-label="使い方を開く" onClick={()=>{step(0);dialog.current?.showModal();}}>?</button>
    <dialog ref={dialog} className={css.guide} aria-labelledby="guide-title" onClose={()=>{
      try{localStorage.setItem(key,'seen');}catch{}
    }}>
      <div className={css.guideArt}><span aria-hidden/></div>
      <div className={css.guideBody}>
        <b>LAS の使い方　{index+1} / {steps.length}</b>
        <div aria-live="polite"><h2 id="guide-title">{steps[index][0]}</h2><p>{steps[index][1]}</p></div>
        <div className={css.guideActions}>
          <button onClick={()=>index?step(index-1):dialog.current?.close()}>{index?'戻る':'スキップ'}</button>
          <button onClick={()=>index===steps.length-1?dialog.current?.close():step(index+1)}>{index===steps.length-1?'完了':'次へ →'}</button>
        </div>
      </div>
      <button className={css.dismiss} aria-label="使い方を閉じる" onClick={()=>dialog.current?.close()}>×</button>
    </dialog>
  </>;
}
