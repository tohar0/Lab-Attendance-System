import useOperationTitles,{usePressGesture} from './useOperationTitles';
import SecretTerminal from './SecretTerminal';
import {homePeriod} from './homePeriod';
import {Directory,Inbox} from './Community';
import {version} from './version';
import useHome,{type Theme} from './useHome';
import Guide from './Guide';
import Missions from './Missions';
import Ranking from './Ranking';
import {Personal,LoginBonus} from './Personal';
import YearReport from './YearReport';
import personal from './Personal.module.css';
import {local,todayMinutes} from './recordDays';
import AdminMonth from './AdminMonth';
import CheckoutReview from './CheckoutReview';
import Records from './Records';
import useCampus from './useCampus';
import {canEnter} from './campus';
import Reminder from './Reminder';
import {InstallGuide} from './Install';
import GamePanel from '../GamePanel';
import {useState,type ReactNode} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {Pixel} from '../Pixel';
import css from './Home.module.css';

const themes = {A:'Pixel Lab', B:'Daylight', C:'Evergreen'};
const clock=new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const date=new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',month:'numeric',day:'numeric',weekday:'short'});
const tabs=['ホーム','メンバー','記録','ラボ','設定'];
const paths=[
  'M3 11L12 3L21 11V21H15V14H9V21H3Z',
  'M2 21V18Q2 14 8 14T14 18V21M8 4a4 4 0 1 0 .01 0M16 5a3 3 0 0 1 0 6M17 14Q22 14 22 19V21',
  'M4 21V12H7V21ZM11 21V7H14V21ZM18 21V3H21V21Z',
  'M2 9L7 3H17L22 9L12 21ZM2 9H22M12 3L8 9L12 21L16 9Z',
  'M3 7H8M12 7H21M3 17H14M18 17H21M10 5a2 2 0 1 0 .01 0M16 15a2 2 0 1 0 .01 0'
];

export default function Home({rename,admin,userId,client,nickname,children}:{rename:(name:string)=>void;admin:boolean;userId:string;client:SupabaseClient;nickname:string;children:ReactNode}){
  const [activeTab,selectTab]=useState(0);
  const {connectionError,reaction,reactTo,snapshot,notice,setNotice,busy,now,game,bonus,closeBonus,updateGame,query}=useHome(client);
  const tab=activeTab===5&&!admin?4:activeTab;
  const secrets=useOperationTitles(client,game?.awards);
  const logoPress=usePressGesture(secrets.logoGesture);
  const robotPress=usePressGesture(secrets.robotGesture,true);
  const [preview,setPreview]=useState<Theme>('B');
  const [yearly,setYearly]=useState(false);
  function setTab(next:number){
    secrets.visit(tab,next);
    selectTab(next);
    setNotice('');
    reactTo(undefined);
    window.scrollTo(0,0);
  }
  const theme=snapshot?.theme??preview;
  const inside=snapshot?.inside;
  const campus=useCampus(inside?snapshot?.version:undefined,v=>{
    if(!busy&&inside&&snapshot?.version===v&&!connectionError)void query('exit',v,undefined,true);
  });
  const locating=!inside&&campus.zone==='checking';
  async function punch(){
    if(!snapshot||busy||connectionError)return;
    if(snapshot.inside)return query('exit',snapshot.version);
    setNotice('');
    if(await campus.locate())await query('enter',snapshot.version);
  }
  const minutes=snapshot&&now?todayMinutes(snapshot,now):0;
  const members=snapshot?.members??[];
  const badges=game?.badges;
  const matched=badges?.length===members.length&&badges.every((b,i)=>b.nickname===members[i]);
  const today=now?snapshot?.recent.filter(r=>local(Date.parse(r.stamped)).slice(0,10)===local(now).slice(0,10)).slice(0,4):[];
  return <main lang="ja" className={css.canvas} data-theme={theme} data-period={now===undefined?undefined:homePeriod(now)}>
    <section className={css.panel}>
      <header className={css.header}><button type="button" className={css.brand} {...logoPress}><b>LAS</b></button>
        {game&&tab!==3&&<button className={css.stones} onClick={()=>setTab(3)}>◆ 研究石 {game.balance}</button>}<button type="button" className={css.headerDate} onClick={()=>secrets.tap('date')}>{now?date.format(now):'—'}</button>
        <Guide userId={userId} first={!!snapshot&&!snapshot.recent.length&&tab===0}/>
      </header>
      <div className={css.content}>
      {inside&&campus.zone==='away'&&<p role="alert" className={css.advice} data-exit="true">400m以上離れています。30秒以上あけて再確認し、範囲外なら強制退室します。</p>}
      {inside&&campus.zone!=='away'&&!canEnter(campus.zone)&&campus.message&&<p role="alert" className={css.advice}>{campus.message} 退室は手動で記録できます。</p>}
      {connectionError&&<div className={css.error} role="alert">
        <span>{connectionError}{snapshot&&' 最終更新 '+clock.format(Date.parse(snapshot.now))}</span>
        <button onClick={()=>void query()}>再確認</button>
      </div>}
      {bonus&&<LoginBonus reward={bonus} close={closeBonus}/>}
      {tab===1&&<Ranking client={client}/>}
      {tab<2 && <div className={tab===0?css.dashboard:undefined}>
        {tab===0 && <div className={css.primary}>
          <div className={css.scene} onClick={event=>{if(event.target===event.currentTarget)secrets.tap('background');}}>
            <div className={css.identity}>
              {game?.title&&<small>{game.title}</small>}
              <h1>{nickname}</h1>
              <b>● {snapshot?inside?'在室中':'退室中':'確認中'}</b>
              <strong><button type="button" onClick={()=>secrets.tap('clock')}>{now?clock.format(now):'--:--'}</button></strong>
              <span>{snapshot?.last?(inside?'入室 ':'退室 ')+clock.format(Date.parse(snapshot.last)):'打刻なし'}</span>
            </div>
            <button type="button" className={css.robot} data-motion={reaction} data-secret-motion={reaction?undefined:secrets.motion} aria-label="ホームの相棒" {...robotPress}>{game?.avatar?<Pixel id={game.avatar} copies={game.owned[game.avatar]} size={128}/>:
              <svg viewBox="0 0 32 32" fill="#113949" shapeRendering="crispEdges">
                <path d="M14 2h4v4h-1v3h9v3h3v4h2v7h-3v3h-5v4h-6v-4h-2v4H9v-4H4v-3H1v-7h2v-4h3V9h9V6h-1z"/>
                <path fill="#effff8" d="M7 11h18v2h2v11H5V13h2z"/>
                <path d="M8 14h16v7H8z"/><path fill="#62ffcb" d="M11 16h2v3h-2zm8 0h2v3h-2zM15 3h2v2h-2z"/>
              </svg>}</button>
          </div>
          <div className={css.actions}>
            {notice&&<p className={css.notice} role="status">{notice}</p>}
            {!connectionError&&inside&&campus.zone!=='away'&&snapshot?.last&&now&&snapshot.review!==undefined&&
              <CheckoutReview key={snapshot.version} arrival={snapshot.last} now={now} busy={busy}
                away={campus.zone==='warning'} due={!!snapshot.review} submit={(choice,time)=>query(choice,snapshot.version,time)}/>}
            {!inside&&<p role="status" className={css.advice}>{campus.zone==='away'?'400m以上離れているため入室できません。範囲内で再度お試しください。':
              campus.message||'入室には位置情報が必要です。判定中心から400m以上で強制退室します。'}</p>}
            <button className={css.punch} disabled={busy||locating||!snapshot||!!connectionError} data-inside={!!inside}
              onClick={punch}>
              {connectionError?'接続を確認してください':!snapshot?'在室状況を確認中…':locating?'現在地を確認中…':busy?'記録中…':inside?'退室する ↗':'入室する →'}
            </button>
          </div>
          <div className={css.stats}>
            <div>今日の在室<strong>{snapshot?Math.floor(minutes/60)+'時間'+minutes%60+'分':'—'}</strong></div>
            <div>連続入室<strong>{snapshot?snapshot.streak+'日':'—'}</strong></div>
          </div>
        </div>}
        <div className={css.side}>
        {tab===0&&<Inbox client={client} refresh={()=>void query()}/>}
        {!admin&&game&&!!game.missions?.length&&<Missions game={game} team={tab===1} client={client} update={updateGame} switchPage={()=>setTab(tab===0?1:0)}/>}
        <section className={css.section}>
          <h2>在室メンバー <span className={css.count}>{snapshot?members.length+'人':'—'}</span></h2>
          {snapshot&&!members.length && <p>現在、在室中のメンバーはいません。</p>}
          <div className={css.people}>{members.slice(0,tab===0?6:undefined).map((name,i)=>{
            const profile=matched?badges[i]:undefined;
            return <span key={i}>{profile?.avatar&&<Pixel id={profile.avatar} size={36}/>}
              <span>{profile?.title&&<small>{profile.title}</small>}{name}</span></span>;
          })}</div>
          {tab===0&&members.length>6&&<button onClick={()=>setTab(1)}>全員を見る →</button>}
        </section>
        {tab===0&&<section className={css.section}>
          <div className={css.linkRow}><h2>今日の打刻</h2><button onClick={()=>{setYearly(false);setTab(2);}}>記録を見る →</button></div>
          {snapshot&&!today?.length&&<p>今日の打刻はまだありません。</p>}
          {today?.map(r=><div className={css.log} key={r.id} data-enter={r.entered}>
            <span>{r.entered?'入室':'退室'}</span><time dateTime={r.stamped}>{clock.format(Date.parse(r.stamped))}</time>
          </div>)}
        </section>}
        </div>
      </div>}
      {tab===1&&<Directory client={client}/> }
      {tab===2&&<div className={personal.tabs}>
        <button aria-pressed={!yearly} onClick={()=>setYearly(false)}>月間記録</button>
        <button aria-pressed={yearly} onClick={()=>setYearly(true)}>年間レポート</button>
      </div>}
      {tab===2&&now!==undefined&&yearly&&<YearReport client={client} now={now}/>}
      {tab===2&&now!==undefined&&!yearly&&<Records recent={snapshot?.recent??[]} client={client} now={now} refresh={()=>void query()}/>}
      {tab===3&&<div className="px-3 pb-4"><GamePanel client={client} onUpdate={updateGame} operationAwards={secrets.discovered}/></div>}
      {tab===4&&<section className={css.section}>
        {admin&&<button className={css.admin} onClick={()=>setTab(5)}>研究室の管理画面 <span>月間集計・CSV　→</span></button>}
        <Personal client={client} rename={name=>{rename(name);void query();}}/>
        <h2>ホームのテーマ</h2>
        <p className="mb-2 text-sm">日本時間に合わせて、窓の景色が朝焼け・昼・夕焼け・夜・深夜に変わります。</p>

        {(Object.keys(themes) as Theme[]).map(t=><button type="button" key={t} data-theme={t}
          className={css.option} aria-pressed={theme===t} disabled={busy}
          onClick={()=>{if(snapshot){secrets.theme(t);void query(t);}else setPreview(t);}}>
          <span className={css.thumb}/><b>{t}　{themes[t]}</b>{theme===t&&<span>✓</span>}
        </button>)}
        <section className="mt-5 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-950">
          <h3 className="font-bold">位置情報で入退室を確認</h3>
          <p className="mt-2">生田キャンパスの判定中心から400m未満で入室できます。200m以上で退室をお知らせし、400m以上を30秒以上あけて2回確認すると強制退室します。</p>
          <p className="mt-2">在室中はLASを表示している間のみ測位します。位置情報は端末内で判定し、送信・保存しません。精度が±100mを超える場合は判定を保留します。打刻の修正は「記録」から行えます。</p>
          <div className="mt-3 border-t border-emerald-900/10 pt-3">
            <button onClick={campus.notify} className="mb-2 underline">距離通知を許可・テスト</button>
            <p role="status">{campus.feedback}</p>
            <p role="status">{campus.message}</p>
            {campus.detail&&<p className="mt-1 text-xs">{campus.detail}</p>}
            <button className="mt-2 underline" disabled={campus.zone==='checking'} onClick={campus.locate}>現在地を再確認</button>
          </div>
        </section>
        <Reminder client={client}/>
        <InstallGuide/>
        <div className="mt-6 rounded-xl bg-white text-slate-800 p-4 space-y-3">{children}</div>
        <button type="button" className="mt-5 block w-full text-center font-mono text-xs tracking-wide opacity-80" onClick={()=>secrets.tap('version')}>LAS v{version}</button>
      </section>}
      {admin&&tab===5&&now!==undefined&&<AdminMonth refresh={()=>void query()} client={client} now={now} back={()=>setTab(4)}/>}
      {tab!==0&&<p role="status" className={css.notice}>{notice}</p>}
      </div>
      <nav aria-label="メインメニュー" className={css.nav}>{tabs.map((label,i)=><button key={label} aria-pressed={tab===i||(tab===5&&i===4)}
        onClick={()=>setTab(i)}><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden><path d={paths[i]}/></svg>{label}</button>)}</nav>
    </section>
    <SecretTerminal open={secrets.terminal} close={secrets.closeTerminal} claim={secrets.claim} notifications={secrets.notifications} failure={secrets.failure}/>
    {!secrets.terminal&&(secrets.notifications.length>0||secrets.failure)&&<aside className={css.discovery} role="status">
      <div>{secrets.notifications.length>0&&<><b>隠し称号獲得！</b><p>{secrets.notifications.join('・')}</p></>}{secrets.failure&&<p>{secrets.failure}</p>}</div>
      <button type="button" onClick={secrets.dismiss} aria-label="通知を閉じる">×</button>
    </aside>}
  </main>;
}
