'use client';

import {version} from './version';
import {accessError} from './permissions';
import {useEffect, useState, type FormEvent} from 'react';
import {disableReminder} from './Reminder';
import {createAccountScope} from './account';
import Home from './Home';
import {createClient} from '@supabase/supabase-js';

const url=process.env.NEXT_PUBLIC_V3_SUPABASE_URL;
const key=process.env.NEXT_PUBLIC_V3_SUPABASE_PUBLISHABLE_KEY;
const db=url && key && url.replace(/\/$/,'')!==process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/,'')
  ? createClient(url,key,{auth:{storageKey:'las-v3',detectSessionInUrl:false}}) : null;
type Profile={nickname:string;is_admin:boolean;accepting:boolean|null};
type Screen='suspended'|'loading'|'email'|'otp'|'profile'|'home'|'error';
const otpLength = 8;
const field='mt-1 block w-full rounded-xl border border-emerald-900/20 bg-white p-3 text-base';
const primary='w-full rounded-xl bg-emerald-800 text-white font-bold p-3 disabled:opacity-50 cursor-pointer';
const titles={suspended:'利用停止中',loading:'確認中…',email:'メールでログイン',otp:'認証コードを入力',profile:'研究室に参加',home:'マイページ',error:'登録状況を確認できません'};

function joinError({code,message}:{code:string;message:string}){
  if(message.includes('invalid_invite'))return '招待コードが無効です。管理者に最新のコードをご確認ください。';
  const denied=accessError(message);
  if(denied)return denied;
  switch(code){
    case 'PGRST202':case 'PGRST203':return '登録機能の設定を確認してください。管理者向け情報：003_display_name.sql（'+code+'）';
    case '23502':return '登録に必要な項目がデータベースと一致しません。管理者にお知らせください（23502）。';
    case '23505':return '登録済みの可能性があります。ページを再読み込みしてください（23505）。';
    case '42501':return '登録権限の設定を管理者にご確認ください（42501）。';
    case 'PGRST301':case 'PGRST303':return 'ログインし直してから再度お試しください。';
    default:return code&&/^[A-Z0-9]{5,12}$/.test(code)?'登録できませんでした。管理者にエラー番号をお知らせください（'+code+'）。':'登録結果を確認できません。通信状況を確認し、ページを再読み込みしてください。';
  }
}

function inviteError({code,message}:{code:string;message:string}){
  const denied=accessError(message);
  if(denied)return denied;
  if(code==='PGRST301'||code==='PGRST303') return 'ログインし直してメール認証をご確認ください。';
  if(message==='invite_missing') return '招待コードの設定行がありません。';
  if(/requires a WHERE clause/i.test(message)) return '更新対象の指定が必要です。SQL Editor で 004_invite.sql を実行してください。';
  if(code==='PGRST202'||code==='42501') return '招待用関数または実行権限を確認してください（'+code+'）。';
  return code ? '招待コードの更新に失敗しました（'+code+'）。' : '通信に失敗しました。再読み込みして受付状態をご確認ください。';
}

export default function Registration(){
  const [account]=useState(createAccountScope);
  const [screen,go]=useState<Screen>(db?'loading':'email');
  const [email,setEmail]=useState('');
  const [userId,setUserId]=useState('');
  const [profile,setProfile]=useState<Profile|null>(null);
  const [invite,setInvite]=useState('');
  const [message,say]=useState('');
  const [busy,setBusy]=useState(false);

  useEffect(()=>{
    if(!db)return;
    const client=db;
    let revision=0;
    const {data}=client.auth.onAuthStateChange((event,session)=>{
      const next=session?.user.id;
      if(account.change(next)){
        setBusy(false);
        setProfile(null);setUserId('');setInvite('');setEmail('');say('');
        go(next?'loading':'email');
      }else if(event==='TOKEN_REFRESHED')return;
      const current=++revision;
      if(!session){
        setUserId('');
        setProfile(null);setInvite('');go('email');return;
      }
      // Run after the auth callback releases the session lock.
      setTimeout(async ()=>{
        if(current!==revision)return;
        const result=await client.rpc('las_me');
        if(current!==revision)return;
        if(result.error){go(result.error.message==='suspended'?'suspended':'error');return;}
        setUserId(session.user.id);
        setProfile(result.data);
        go(result.data?'home':'profile');
      },0);
    });
    return ()=>{revision++;data.subscription.unsubscribe();};
  },[account]);

  useEffect(()=>{
    if(!db||screen!=='home')return;
    const client=db;
    const current=account.capture();
    let active=true;
    async function sync(){
      if(document.hidden)return;
      const {data,error}=await client.rpc('las_me');
      if(!active||!current())return;
      if(error?.message==='suspended'){
        setProfile(null);setInvite('');go('suspended');
      }else if(!error&&data){
        if(!data.is_admin)setInvite('');
        setProfile(data);
      }
    }
    const timer=setInterval(sync,60000);
    document.addEventListener('visibilitychange',sync);
    return ()=>{active=false;clearInterval(timer);document.removeEventListener('visibilitychange',sync);};
  },[screen,userId,account]);

  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(!db||busy)return;
    const current=account.capture();
    const form=new FormData(event.currentTarget);
    const get=(key:string)=>String(form.get(key)??'').trim();
    setBusy(true);say('');
    try{
      if(screen==='email'){
        const address=get('email').toLowerCase();
        const {error}=await db.auth.signInWithOtp({email:address});
        if(!current())return;
        if(error)return say('送信できませんでした。メール設定を確認し、時間をおいてお試しください。');
        setEmail(address);go('otp');
      }else if(screen==='otp'){
        const {error}=await db.auth.verifyOtp({email,token:get('otp'),type:'email'});
        if(!current())return;
        if(error)return say('認証コードと有効期限をご確認ください。');
      }else if(screen==='profile'){
        const nickname=get('nickname');
        if(!nickname)return say('表示名を入力してください。');
        const {error}=await db.rpc('las_join',{code:get('code'),nickname});
        if(!current())return;
        if(error)return say(joinError(error));
        location.reload();
      }
    }catch{if(current())say('通信に失敗しました。再度お試しください。');}
    finally{if(current())setBusy(false);}
  }

  async function changeInvite(enable:boolean){
    if(!db||busy)return;
    const current=account.capture();
    if(!confirm(enable?'新しい共通コードを発行します。以前のコードは使えなくなります。':'新規参加を停止します。登録済みのメンバーは引き続き利用できます。'))return;
    setBusy(true);say('');setInvite('');
    try{
      const {data,error}=await db.rpc('las_invite',{enable});
      if(!current())return;
      if(error) return say(inviteError(error));
      setInvite(data??'');
      setProfile(p=>p && {...p,accepting:enable});
    }catch{
      if(current())say('通信に失敗しました。再読み込みして受付状態をご確認ください。');
    }finally{if(current())setBusy(false);}
  }

  const logout = (<button disabled={busy} className="underline" onClick={async()=>{
          const current=account.capture();
          say('');setBusy(true);
          try{
            if(db)await disableReminder(db).catch(()=>{if(current())say('通知解除に失敗しました。端末の通知設定をご確認ください。');});
            if(!current())return;
            const result=await db?.auth.signOut({scope:'local'});
            if(current()&&result?.error)say('ログアウトできませんでした。');
          }catch{if(current())say('ログアウトできませんでした。');}
          finally{if(current())setBusy(false);}
        }}>ログアウト</button>);
  if(screen==='home' && profile && db && userId) return <Home rename={nickname=>setProfile(p=>p?{...p,nickname}:p)} admin={profile.is_admin} key={userId} userId={userId} client={db} nickname={profile.nickname}>
          {profile.is_admin && <div className="space-y-3 rounded-xl bg-emerald-50 p-4">
            <h3 className="font-bold">共通招待コード ・ {profile.accepting?'受付中':'停止中'}</h3>
            {invite && <><p>この画面を離れると再表示できません。</p><code className="block select-all break-all bg-white p-2">{invite}</code></>}
            <button disabled={busy} className={primary} onClick={()=>changeInvite(true)}>{profile.accepting?'再発行':'発行する'}</button>
            {profile.accepting && <button disabled={busy} onClick={()=>changeInvite(false)}>コードを無効化</button>}
          </div>}
    {logout}
    <p role="status">{message}</p>
  </Home>;

  return <main lang="ja" className="min-h-screen bg-[#edf4ef] px-4 py-10 text-slate-800">
    <section className="mx-auto max-w-md overflow-hidden rounded-3xl border border-emerald-950/10 bg-white shadow-sm">
      <header className="bg-emerald-950 px-6 py-7 text-white">
        <div className="flex items-center justify-between font-mono text-sm tracking-widest text-emerald-200">
          <span>SRL　/　LAS {version}</span><span aria-hidden>◆ ◇ ◇</span>
        </div>
        <h1 className="mt-4 text-2xl font-bold">{titles[screen]}</h1>
      </header>
      <div className="space-y-5 p-6 text-sm leading-6">
        {screen==='loading' && <div role="status" className="flex items-center gap-3 text-emerald-900">
          <span aria-hidden className="size-12 rounded-xl bg-[url('/las/icon-192.png')] bg-cover motion-safe:animate-pulse"/>
          ログイン状態を確認しています…
        </div>}
        {!db && <p className="rounded-lg bg-amber-50 p-3 text-amber-900">プレビュー中です。新しい認証環境の設定後にメールを送信できます。</p>}
        <form key={screen} onSubmit={submit} className="space-y-4">
          {screen==='email' && <>
            <p>初めての方は、メール認証後に研究室の共通招待コードを入力してください。</p>
            <label className="block">メールアドレス<input className={field} type="email" name="email" placeholder="name@example.com" defaultValue={email} autoComplete="email" required/></label>
            <button className={primary} disabled={!db||busy}>認証コードを送信</button>
          </>}
          {screen==='otp' && <>
            <p className="break-all">{email} に届いた{otpLength}桁の数字を入力してください。</p>
            <input name="otp" aria-label="認証コード" className={field+' text-center tracking-[.5em]'} inputMode="numeric" autoComplete="one-time-code" pattern={`[0-9]{${otpLength}}`} maxLength={otpLength} required/>
            <button className={primary} disabled={busy}>認証する</button>
            <button type="button" disabled={busy} onClick={()=>{say('');go('email');}}>メールの変更・再送信へ</button>
          </>}
          {screen==='profile' && <>
            <label className="block">共通招待コード<input name="code" className={field} autoComplete="off" required/></label>
            <label className="block">表示名<input name="nickname" className={field} maxLength={24} autoComplete="nickname" required/></label>
            <button className={primary} disabled={busy}>登録して参加する</button>
          </>}
        </form>

        {screen==='suspended'&&<p>研究室の管理者にお問い合わせください。復帰後は通知を再設定してください。</p>}
        {['suspended','error'].includes(screen) && <button className={primary} onClick={()=>location.reload()}>再確認する</button>}
        {['profile','error','suspended'].includes(screen) && logout}
        <p role="status" className="text-amber-800">{busy?'処理中…':message}</p>
      </div>
    </section>
  </main>;
}
