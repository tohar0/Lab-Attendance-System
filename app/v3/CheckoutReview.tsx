import {useState} from 'react';
import {local,jst} from './recordDays';
import css from './Home.module.css';

type Props={
  arrival:string;now:number;due:boolean;away:boolean;busy:boolean;
  submit:(choice:'stay'|'correct',departure?:string)=>void;
};
export default function CheckoutReview({arrival,now,due,away,busy,submit}:Props){
  const [editing,setEditing]=useState(false);
  const [value,setValue]=useState('');
  const [dismissed,setDismissed]=useState(false);
  const start=Date.parse(arrival);
  const invalid=value && (jst(value)<=start||jst(value)>now);
  if(!due&&(!away||dismissed)&&!editing)return <button className={css.fixLink} onClick={()=>setEditing(true)}>退室を忘れた方はこちら</button>;
  return <section className={css.review} aria-label="退室の確認">
    <h2 role="status">{editing?'実際に退室した時刻を入力':away?'200m以上離れました。もう退室しましたか？':'まだ研究室にいますか？'}</h2>
    <p>{local(start).replace('T',' ')} に入室 · {Math.floor((now-start)/3600000)}時間経過</p>
    {editing?<form data-checkout-edit onSubmit={e=>{
      e.preventDefault();
      if(value&&!invalid&&!busy)submit('correct',value+':00+09:00');
    }}>
      <label>退室日時（日本時間）
        <input type="datetime-local" required value={value} disabled={busy} min={local(start)} max={local(now)}
          onChange={e=>setValue(e.target.value)}/>
      </label>
      {invalid&&<p role="alert">入室後から現在までの日時を指定してください。</p>}
      <p>前日に帰った場合は日付もご確認ください。在室時間と報酬を再計算します。</p>
      <div>
        <button type="button" disabled={busy} onClick={()=>setEditing(false)}>戻る</button>
        <button type="submit" disabled={busy||!value||!!invalid}>この時刻で退室</button>
      </div>
    </form>:<>
      <p>すでに帰った場合は、実際に退室した時刻を記録できます。</p>
      <div>
        <button disabled={busy} onClick={()=>{if(due)submit('stay');else setDismissed(true);}}>まだ在室中</button>
        <button disabled={busy} onClick={()=>setEditing(true)}>退室時刻を修正</button>
      </div>
    </>}
  </section>;
}
