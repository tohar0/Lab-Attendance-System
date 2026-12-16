import {useEffect,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import type {Game} from '../GamePanel';
import css from './Personal.module.css';

type Choices={morning:boolean;evening:boolean;long_visit:boolean};
const labels={evening:'毎晩 21時台',morning:'日付をまたいだ翌朝 8時台',long_visit:'入室から12時間後'};

export function Personal({client,rename}:{client:SupabaseClient;rename:(name:string)=>void}){
  const [prefs,setPrefs]=useState<Choices&{nickname:string}>();
  const [name,setName]=useState('');
  const [busy,setBusy]=useState(false);
  const [message,say]=useState('');
  useEffect(()=>{
    let active=true;
    void client.rpc('las_preferences').then(({data,error})=>{
      if(!active)return;
      if(error)say(error.code==='PGRST202'?'個人設定には 014_personal.sql が必要です。':'個人設定を取得できませんでした。');
      else {setPrefs(data);setName(data.nickname);}
    });
    return ()=>{active=false;};
  },[client]);
  async function save(option?:keyof Choices){
    if(!prefs||busy)return;
    setBusy(true);
    const {data,error}=await client.rpc('las_preferences',option?{[option]:!prefs[option]}:{new_name:name.trim()});
    setBusy(false);
    if(error){say(error.message==='invalid_name'?'表示名は1〜24文字で入力してください。':'保存できませんでした。');return;}
    setPrefs(data);
    if(!option){setName(data.nickname);rename(data.nickname);}
    say(option?'通知のタイミングを保存しました。':'表示名を変更しました。');
  }
  return <section className={css.personal}>
    <h2>個人設定</h2>
    {prefs&&<>
      <form onSubmit={e=>{e.preventDefault();void save();}}>
        <label>表示名<input value={name} onChange={e=>setName(e.target.value)} maxLength={24} disabled={busy} required/></label>
        <button disabled={busy||!name.trim()||name.trim()===prefs.nickname}>保存</button>
      </form>
      <h3>退室忘れ通知のタイミング</h3>
      <small>全端末共通です。受け取りたい端末では「退室忘れ通知」もオンにしてください。</small>
      {(Object.keys(labels) as (keyof Choices)[]).map(k=><label key={k} className={css.check}>
        <input type="checkbox" checked={prefs[k]} disabled={busy} onChange={()=>save(k)}/>{labels[k]}
      </label>)}
    </>}
    <p role="status">{message}</p>
  </section>;
}

export function LoginBonus({reward,close}:{reward:NonNullable<Game['rewards']>;close:()=>void}){
  useEffect(()=>{
    const timer=setTimeout(close,6500);
    return ()=>clearTimeout(timer);
  },[close]);
  return <div className={css.bonus} role="status">
    <button onClick={close} aria-label="ボーナス表示を閉じる">×</button>
    <b>✦ ログインボーナス　累計{reward.days}日目</b>
    <div>{reward.login>0&&<strong>◆ +{reward.login}</strong>}
      {reward.extra>0&&<span>連続{reward.streak}日 ◆ +{reward.extra}</span>}
      {reward.todayTickets>0&&<strong>SR以上確定券 ×{reward.todayTickets}</strong>}
    </div>
  </div>;
}
