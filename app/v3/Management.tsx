import {jst} from './recordDays';
import {accessErrors} from './permissions';
import {useRef,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import css from './AdminMonth.module.css';

export type Member={id:string;self:boolean;suspended:boolean;nickname:string;code:string;is_admin:boolean;inside:boolean;seconds:number;days:number};
const questions={mail:'メールを送信しますか？',promote:'管理者権限を付与しますか？',demote:'管理者権限を解除しますか？',suspend:'利用を停止しますか？',restore:'利用を再開しますか？',grant:'この内容で配布しますか？'};
const actions={mail:'メール送信',promote:'管理者にする',demote:'管理者権限を解除',suspend:'利用を停止',restore:'利用を再開',grant:'研究石を配布'};
type Action=keyof typeof actions;
type Pending={due?:string;op:Action;people:Member[];body:string;key:string;amount:number|null;reason:string};
const errors:Record<string,string>={
  invalid_schedule:'現在より後の日時を指定してください。',
  reason_too_long:'配布理由は200文字以内で入力してください。',
  ...accessErrors,state_changed:'対象者の状態が変わりました。再度確認してください。',
  invalid_targets:'配布先が変更されました。再選択してください。',still_inside:'先に退室時刻を確認し、記録を修正してください。',
  demote_first:'先に管理者権限を解除してください。',self_change:'自分の権限は変更できません。',
  invalid_quantity:'正の整数を入力してください。',request_conflict:'操作が重複しています。一覧を更新してください。'
};

export default function Management({client,members,person,close,updated,openRecords}:{
  client:SupabaseClient;members:Member[];person?:Member;close:()=>void;updated:(message:string)=>void;openRecords:()=>void
}){
  const active=members.filter(m=>!m.suspended);
  const [ids,select]=useState<string[]>([]);
  const [scheduled,schedule]=useState(false);
  const [date,setDate]=useState('');
  const [amount,setAmount]=useState('');
  const [body,setBody]=useState('');
  const [reason,setReason]=useState('');
  const [pending,setPending]=useState<Pending>();
  const [busy,setBusy]=useState(false);
  const [error,say]=useState('');
  const lock=useRef(false);
  const people=person?[person]:active.filter(m=>ids.includes(m.id));
  const valid=people.length>0&&/^\d+$/.test(amount)&&Number(amount)>0&&Number(amount)<=2147483647;
  function prepare(op:Action){
    say('');
    const timed=scheduled&&(op==='grant'||op==='mail');
    if(timed&&(!Number.isFinite(jst(date))||jst(date)<=Date.now())){say(errors.invalid_schedule);return;}
    setPending({op,due:timed?date:undefined,people,body:body.trim(),reason:reason.trim(),key:crypto.randomUUID(),amount:op==='grant'?Number(amount):null});
  }
  async function submit(){
    if(!pending||lock.current)return;
    lock.current=true;setBusy(true);say('');
    try{
      const {op,key,people,amount}=pending;
      const args={targets:people.map(m=>m.id),request_id:key,quantity:amount};
      const {error}=(op==='grant'||op==='mail')
        ?await client.rpc(pending.due?'las_schedule':'las_send',{...args,
            ...(pending.due?{deliver_at:new Date(jst(pending.due)).toISOString()}:{}),reason:op==='grant'?pending.reason:null,body:pending.body})
        :await client.rpc('las_manage',{operation:op,...args});
      if(error){
        if(error.message==='invalid_message'){say('空白以外の本文を500文字以内で入力してください。');return;}
        if(error.code==='PGRST202'){say(pending.due?'予約には 022_scheduled_delivery.sql の適用が必要です。':'配布とメール送信には 016_community.sql の適用が必要です。');return;}
        say(errors[error.message]??'結果を確認できませんでした。このまま再試行すると同じ操作として処理されます。');
        return;
      }
      updated(pending.due?pending.due.replace('T',' ')+'（日本時間）に'+people.length+'人への'+(op==='mail'?'メール送信':'ギフト配布')+'を予約しました。':op==='mail'?people.length+'人に送信しました。':op==='grant'?people.length+'人に研究石を各'+amount+'個配布しました。':people[0].nickname+' の設定を更新しました。');
    }finally{lock.current=false;setBusy(false);}
  }
  return <section className={css.manage}>
    <div className={css.toolbar}>
      <strong>{person?person.nickname+' #'+person.code:'配布・メール'}</strong>
      <button type="button" disabled={busy} onClick={close}>閉じる</button>
    </div>
    {pending?<div role="group" aria-label="操作の確認">
      <h3>{pending.due?(pending.op==='mail'?'メール送信':'ギフト配布')+'を予約しますか？':questions[pending.op]}</h3>
      {pending.due&&<strong>{pending.due.replace('T',' ')}（日本時間）</strong>}
      <p>{pending.people.map(m=>m.nickname+' #'+m.code).join('、')}</p>
      {pending.amount!==null&&<p><b>{pending.people.length}人 × ◆{pending.amount}個</b>　合計 ◆{pending.amount*pending.people.length}個</p>}
      {pending.body&&<p className="whitespace-pre-wrap break-all">受取人に表示　{pending.body}</p>}
      {pending.op==='grant'&&<p className={css.reason}>配布理由　{pending.reason||'未記入'}</p>}
      {pending.op==='suspend'&&<p>打刻や閲覧を停止し、通知登録を解除します。記録・所持品は残ります。</p>}
      {pending.op==='promote'&&<p>全員の打刻修正・権限変更・研究石配布が可能になります。</p>}
      <div className={css.controls}>
        <button disabled={busy} onClick={()=>{setPending(undefined);say('');}}>戻る</button>
        <button className={css.commit} disabled={busy} onClick={submit}>{busy?'処理中…':pending.due?'予約を確定':actions[pending.op]}</button>
      </div>
    </div>:<>
      {person?<><div className={css.controls}>
        <button onClick={openRecords}>打刻履歴を確認・修正</button>
        {!person.self&&!person.suspended&&<button onClick={()=>prepare(person.is_admin?'demote':'promote')}>{person.is_admin?actions.demote:actions.promote}</button>}
        {!person.self&&!person.is_admin&&<button disabled={person.inside} onClick={()=>prepare(person.suspended?'restore':'suspend')}>{person.suspended?actions.restore:actions.suspend}</button>}
      </div>
      {person.inside&&!person.is_admin&&<small>利用停止には先に退室の記録が必要です。</small>}
      {person.is_admin&&!person.self&&<small>利用停止には先に管理者権限の解除が必要です。</small>}
      </>:<>
        <label className={css.selectAll}>
          <input type="checkbox" disabled={!active.length}
            ref={node=>{if(node)node.indeterminate=people.length>0&&people.length<active.length;}}
            checked={active.length>0&&people.length===active.length}
            onChange={e=>select(e.target.checked?active.map(m=>m.id):[])}/>
          <strong>全選択</strong>
          <span aria-live="polite">{people.length} / {active.length}人を選択中</span>
        </label>
        <small>利用中の全員が対象です。自分と管理者も含みます。</small>
        <div className={css.list}>{active.map(m=><label key={m.id}>
          <input type="checkbox" checked={ids.includes(m.id)} onChange={e=>select(e.target.checked?[...ids,m.id]:ids.filter(id=>id!==m.id))}/>
          {m.nickname} #{m.code}{m.self?'（自分）':''}
        </label>)}</div>
      </>}
      {!person?.suspended&&<div className={css.controls}>
        <fieldset className={css.timing}>
          <legend>送信タイミング</legend>
          <div>{[false,true].map(t=><button key={String(t)} type="button" aria-pressed={scheduled===t}
            onClick={()=>{schedule(t);say('');}}>{t?'日時を指定':'今すぐ'}</button>)}</div>
          {scheduled&&<label>配布日時（日本時間）
            <input type="datetime-local" required value={date} onChange={e=>setDate(e.target.value)}/>
          </label>}
        </fieldset>
        <label>1人あたりの研究石<input inputMode="numeric" placeholder="個数" value={amount} onChange={e=>setAmount(e.target.value)}/></label>
        <label className={css.reasonField}>管理用メモ（非公開）
          <textarea rows={2} maxLength={200} placeholder="例　オープンキャンパスの運営協力" value={reason} onChange={e=>setReason(e.target.value)}/>
          <small>管理者のみ閲覧できます　{reason.length}/200</small>
        </label>
        <label className={css.reasonField}>受取人へのメッセージ
          <textarea rows={3} maxLength={500} value={body} onChange={e=>setBody(e.target.value)} placeholder="ギフトに添える文、またはアプリ内メール本文"/>
        </label>
        <button disabled={!people.length||!body.trim()} onClick={()=>prepare('mail')}>{scheduled?'メールのみ予約（確認）':'メールのみ送信（確認）'}</button>
        <button className={css.commit} disabled={!valid} onClick={()=>prepare('grant')}>{scheduled?'ギフト予約を確認':'配布内容を確認'}</button>
      </div>}
    </>}
    {error&&<p role="alert">{error}</p>}
  </section>;
}
