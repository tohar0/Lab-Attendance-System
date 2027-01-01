'use client';
import { useCallback, useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { titleGroup, titleCondition } from './v3/titleDisplay';
import Collection, { DropRates } from './Collection';
import LabBoot, { samples } from './LabBoot';
import LabStandby from './LabStandby';
import { characters, Pixel } from './Pixel';

export type Game = {
  rp?:number; pity?:number; ultra?:number; swaps?:number; vouchers?:number[];
  missions?:{season:string;track:string;progress:number;goals:number[];prizes:number[];claimed:number[];eligible:boolean}[];
  badges?: {nickname:string;avatar:number|null;title:string|null}[];
  avatar: number | null; title: string | null; count: number; balance: number; minutes: number;
  tickets?: number; milestones?:number[];
  rewards?: {
    days: number; streak: number; longest: number; todayMinutes: number;
    login: number; extra: number; daily: number; todayTickets: number;
  };
  results: number[]; owned: Record<number,number>;
  awards: { name: string | null; unlocked: boolean; hidden: boolean; hiddenNo?:number|null; limited?:boolean; wins?:number|null; ranking?:boolean; category?:string; hint: string }[];
};
const tabs = ['ガチャ','交換所','図鑑','実績'] as const;
const button = 'rounded-xl min-h-11 px-3 py-2 bg-emerald-700 text-white font-bold disabled:opacity-40 cursor-pointer';

type Action='single'|'ten'|'ticket'|'equip'|'exchange'|'voucher';
const costs:Record<string,number>={N:5,R:10,SR:20,SSR:40,UR:75};
function Exchange({game:g,busy,submit}:{game:Game;busy:boolean;submit:(action:Action,id?:number)=>void}){
  const [rank,setRank]=useState('SR');
  const [choice,choose]=useState(0);
  const toggle=(active:boolean)=>'flex-1 rounded-lg px-1 min-h-11 text-xs font-bold '+(active?'bg-emerald-700 text-white':'bg-emerald-50 text-emerald-900');
  return <section className="rounded-xl bg-emerald-50/50 border border-emerald-100 p-3 space-y-3 text-sm">
      <div className="flex justify-between font-bold text-emerald-900"><h3>相棒交換所</h3><span>所持 {g.rp} RP</span></div>
      <p>研究石でガチャを1回引くと1 RP。所持済みの相棒も交換できます。</p>
      <div className="flex flex-wrap gap-1">{Object.keys(costs).map(r=><button key={r} aria-pressed={rank===r} className={toggle(rank===r)} onClick={()=>{setRank(r);choose(0)}}>{r}</button>)}</div>
      <select aria-label="交換する相棒" className="w-full min-h-11 p-2 rounded-lg border bg-white text-base" value={choice} onChange={e=>choose(Number(e.target.value))}>
        <option value={0}>相棒を選択</option>
        {Object.entries(characters).filter(([,c])=>c.rank===rank).map(([id,c])=><option key={id} value={id}>{c.name}（{g.owned[Number(id)]??0}体）</option>)}
      </select>
      {choice>0&&<div className="flex items-center gap-2"><Pixel id={choice} size={72}/>{characters[choice].description}</div>}
      <button className={button+' w-full'} disabled={!choice||busy||(g.rp??0)<costs[rank]} onClick={()=>{if(confirm(characters[choice].name+'を'+costs[rank]+' RPで交換しますか？'))submit('exchange',choice)}}>{costs[rank]} RPで交換</button>
  </section>;
}

function RewardSummary({ rewards: r, tickets = 0, milestones=[5,10,15] }: Pick<Game, 'rewards'|'tickets'|'milestones'>) {
  if (!r) return null;
  const next = milestones.find(hours => hours*60 > r.todayMinutes);
  const remaining = next ? next*60-r.todayMinutes : 0;
  return <div className="rounded-xl border border-emerald-100 bg-emerald-50 p-3 space-y-2 text-xs">
    <div className="flex flex-wrap justify-between gap-1 text-emerald-900">
      <b>連続 {r.streak}日</b><span>最長 {r.longest}日 ・ 累計 {r.days}日</span>
    </div>
    <p>今日の在室　{Math.floor(r.todayMinutes/60)}時間{r.todayMinutes%60}分（退室済み）</p>
    <div className="flex gap-1">
      {milestones.map((h,i)=><span key={h} className={'flex-1 text-center rounded py-1 '+(
        r.todayMinutes>=60*h?'bg-emerald-800 text-white':'bg-white text-slate-600'
      )}>{r.todayMinutes>=60*h?'✓ ':''}{h}h ◆{(i+1)*5}</span>)}
    </div>
    <p>{next ? '次のボーナスまであと'+Math.floor(remaining/60)+'時間'+remaining%60+'分' : '本日の在室ボーナスをすべて獲得しました'}</p>
    <details>
      <summary className="cursor-pointer font-bold">今日のボーナス ◆{r.login+r.extra+r.daily} ・ 確定券 {r.todayTickets}枚</summary>
      <div className="mt-2 leading-relaxed">
        <p>入室 ◆{r.login}　連続 ◆{r.extra}　在室 ◆{r.daily}</p>
        <p>毎日初回の入室で◆5。累計10日ごとに◆10、50日ごとは石の代わりにSR以上確定券1枚。</p>
        <p>連続2・3・4・5・10日目は日数分の石、20日目は確定券1枚。土日祝も含めて20日周期です。</p>
        <p>在室時間は日本時間の0時で区切り、退室後に合算します。</p>
      </div>
    </details>
    <p className="font-bold">所持中のSR以上確定券　{Math.max(0,tickets)}枚</p>
    {tickets<0 && <p>打刻修正による使用済みの確定券{Math.abs(tickets)}枚分は、次の獲得分から精算します。</p>}
  </div>;
}

function useBootAudio(onError:(message:string)=>void) {
  const [audio,setAudio] = useState<AudioContext|null>(null);
  useEffect(()=>()=>{ void audio?.close(); },[audio]);
  async function toggleAudio() {
    if (audio) { setAudio(null); return; }
    try {
      const context = new AudioContext();
      await context.resume();
      setAudio(context);
    } catch { onError('この端末では効果音を再生できません。'); }
  }
  return {audio,toggleAudio};
}

export function AdminGachaDemo(){
  const [ids,setIds]=useState<number[]>();
  const finish=useCallback(()=>setIds(undefined),[]);
  const [message,setMessage]=useState('');
  const {audio,toggleAudio}=useBootAudio(setMessage);
  const demoControls = (
        <div className="flex justify-between items-center text-xs">
          <details className="flex-1">
            <summary className="cursor-pointer py-2">演出を試す（石の消費なし）</summary>
            <div className="flex flex-wrap gap-1">
              {Object.entries(samples).map(([label,ids])=>
                <button type="button" key={label} className="rounded border px-2 py-2"
                  onClick={()=>setIds(ids)}>{label}</button>)}
            </div>
          </details>
          <button type="button" className="px-3 min-h-10 bg-slate-50 rounded-full" aria-pressed={!!audio} onClick={toggleAudio}>
            効果音 {audio?'ON':'OFF'}
          </button>
        </div>
  );
  return <section className="rounded-xl bg-white p-3 text-slate-700">
    {ids ? <LabBoot ids={ids} demo audio={audio} owned={{}} finish={finish}/> : demoControls}
    {message && <p role="status">{message}</p>}
  </section>;
}

export default function GamePanel({ player,client,onUpdate,operationAwards=[] }: {
  player?:string; client:SupabaseClient; onUpdate?:(game:Game)=>void; operationAwards?:Game['awards']
}) {
  const legacy = player !== undefined;
  const [show,setShow] = useState<number[]>();
  const finish = useCallback(()=>setShow(undefined),[]);
  const [loadError,setLoadError] = useState('');
  const [game, setGame] = useState<Game>();
  const [tab, setTab] = useState<typeof tabs[number]|undefined>(legacy?undefined:'ガチャ');
  const [category,filterTitles]=useState('すべて');
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const {audio,toggleAudio}=useBootAudio(setMessage);
  const [avatar,setAvatar] = useState<number|null>(null);
  const [title,setTitle] = useState<string|null>(null);

  useEffect(() => {
    let active = true;
    (legacy?client.rpc('lab_game',{ player }):client.rpc('las_game')).then(({ data, error }) => {
      if (!active) return;
      if (error || !data) {
        setLoadError(error?.code === 'PGRST202'
          ? !legacy ? '006_game.sql の適用後にガチャを開き直してください。' : 'ガチャ用の関数が見つかりません。Supabaseの設定を確認してください。'
          : 'コレクションを読み込めませんでした。再読み込みしてください。');
        return;
      }
      setGame(data);
      setAvatar(data.avatar);
      setTitle(data.title);
    });
    return () => { active = false; };
  },[player,client,legacy]);
  if (!game) {
    if (!loadError) return <p role="status" className="text-sm">コレクションを読み込み中…</p>;
    return <section className="rounded-2xl bg-white p-4 space-y-3 text-sm text-slate-700">
      <p role="alert">{loadError}</p>
    </section>;
  }
  const awards=[...game.awards,...operationAwards.filter(a=>!game.awards.some(b=>b.hidden&&b.hiddenNo===a.hiddenNo))];
  const unlocked = awards.filter(a=>a.unlocked);
  const changed = avatar !== game.avatar || title !== game.title;
  const earned = (a:Game['awards'][number])=>a.unlocked||(a.limited&&(a.wins??0)>0);
  const collected = awards.filter(earned);
  const normal = [...awards.filter(a=>!a.hidden&&!a.ranking&&!a.limited),
    ...awards.filter(a=>a.ranking&&!a.limited&&!a.hidden)];
  const limited = awards.filter(a=>a.limited);
  const hidden = unlocked.filter(a=>a.hidden).sort((a,b)=>(a.hiddenNo??0)-(b.hiddenNo??0));
  function numberLabel(a:Game['awards'][number]){
    if(a.hidden)return '隠し No.'+(a.hiddenNo??hidden.indexOf(a)+1);
    if(a.limited)return '期間限定 No.'+(limited.indexOf(a)+1);
    return 'No.'+(normal.indexOf(a)+1);
  }
  const group=(a:Game['awards'][number])=>a.hidden?'隠し':a.limited?'期間限定':a.ranking?'ランキング':titleGroup(a.category);
  const groups=['すべて',...new Set(normal.map(group)),'隠し',...(limited.length?['期間限定']:[])];
  const visible=(a:Game['awards'][number])=>category==='すべて'||group(a)===category;
  async function submit(operation:Action,id?:number) {
    if (!game || busy || show) return;
    setBusy(true);
    setMessage('');
    const args={operation,chosen:id??avatar,badge:title,expected:game.count};
    const { data,error } = legacy
      ? await client.rpc('lab_game',{...args,player,passcode:pin})
      : await client.rpc('las_game',args);
    setBusy(false);
    setPin('');
    if (error) {
      setMessage(error.message.includes('complete_pool')?'対象の相棒はすべて所持しています。券は残ります。':error.message.includes('bad_pin') ? '個人PINを確認してください。' :
        '更新できませんでした。再読み込みして残高と実績をご確認ください。');
      return;
    }
    if(operation==='exchange') setTab('ガチャ');
    setGame(data);
    onUpdate?.(data);
    setAvatar(data.avatar);
    setTitle(data.title);
    if (operation!=='equip' && data.results.length) setShow(data.results);
    const gained = (data as Game).awards.filter(a=>a.unlocked && !game.awards.some(b=>b.unlocked && b.name===a.name));
    setMessage(operation==='equip' ? 'プロフィールを更新しました。' :
      gained.length ? '称号獲得！ '+gained.map(a=>a.name).join('・') : '図鑑に追加しました。');
  }

  return <section className="rounded-2xl bg-white border border-emerald-100 overflow-hidden shadow-sm text-sm text-slate-700">
    <div className="flex gap-2 items-center p-3 sm:p-5 bg-linear-to-br from-emerald-950 via-emerald-900 to-teal-700 text-white">
      <div className="bg-emerald-100 rounded-xl">{avatar ? <Pixel id={avatar} copies={game.owned[avatar]} size={64}/> :
        <span className="grid size-16 place-items-center text-3xl text-emerald-400">?</span>}</div>
      <div className="flex-1">
        <p className="text-amber-300 text-xs font-bold">{unlocked.some(a=>a.name===title) && title || '称号未設定'}</p>
        <b>{avatar ? characters[avatar]?.name : '相棒を選ぼう'}</b>
        <p className="text-xs text-emerald-200">{changed ? '変更プレビュー' : 'ラボ'}</p>
      </div>
      <div className="text-right"><div className="text-xs text-emerald-200">◆ 研究石</div>
        <strong className="text-xl tabular-nums">{game.balance}</strong>
        {game.rp!==undefined&&<div className="text-xs font-bold text-amber-200">{game.rp} RP</div>}</div>
    </div>
    <div className="flex m-3 p-1 gap-1 bg-emerald-50 rounded-xl">{tabs.filter(t=>t!=='交換所'||game.rp!==undefined).map(t=><button key={t} disabled={busy||!!show}
      className={'flex-1 min-h-11 text-[13px] rounded-lg font-bold cursor-pointer '+(tab===t?'bg-emerald-700 text-white shadow-sm':'hover:bg-white')}
      aria-expanded={tab===t} onClick={()=>{setAvatar(game.avatar);setTitle(game.title);setTab(legacy&&t===tab?undefined:t);setMessage('');setPin('')}}>{t}</button>)}</div>
    {tab && <div className="px-4 pb-4 space-y-3">
      {show ? <LabBoot ids={show} demo={false} audio={audio} owned={game.owned} finish={finish}/> : tab==='ガチャ' ? <>
        <div className="flex justify-between items-center text-xs">
          <b className="text-emerald-900">{game.rp!==undefined?'10連でSR以上1体確定':'相棒ガチャ'}</b>
          <button type="button" className="px-3 min-h-10 bg-slate-50 rounded-full" aria-pressed={!!audio} disabled={busy} onClick={toggleAudio}>
            効果音 {audio?'ON':'OFF'}
          </button>
        </div>
        {!game.results.length && <LabStandby/>}
        {game.results.length>0 && <Collection key={game.count} results={game.results} owned={game.owned} busy={busy} avatar={avatar}/>}
        {game.rp!==undefined&&<div className="space-y-2 text-xs">
          <div className="grid grid-cols-2 gap-2">
            {([['SSR以上',game.pity??0,50],['UR',game.ultra??0,150]] as const).map(([name,n,max])=>
              <div key={name} className="rounded-xl p-3 bg-slate-50">
                <b className={max===50?'text-amber-800':'text-pink-800'}>{name}確定まで</b>
                <p className="my-1">最大 <strong className="text-lg tabular-nums">{max-n}</strong> 回</p>
                <div className="h-1.5 rounded-full bg-slate-200 overflow-hidden">
                  <div className={max===50?'h-full bg-amber-500':'h-full bg-pink-500'} style={{width:100*n/max+'%'}}/>
                </div>
              </div>)}
          </div>
    <details className="rounded-xl border border-emerald-100 p-3 space-y-3 text-xs">
      <summary className="font-bold cursor-pointer">未所持確定券　{game.vouchers?.reduce((a,b)=>a+b,0)}枚</summary>
      <p>累計入室25・75日でSR以上、50日でSSR以上、100日でUR。100日ごとに繰り返します。対象のうち低いレアリティから未所持の相棒を抽選します。</p>
      {game.vouchers?.map((n,i)=><button key={i} className={button+' w-full'} disabled={busy||!n} onClick={()=>submit('voucher',i+1)}>{['SR以上','SSR以上','UR'][i]} 未所持確定券を使う（{n}枚）</button>)}
    </details>
        </div>}
      </> : tab==='交換所' ? <Exchange game={game} busy={busy} submit={submit}/> : tab==='図鑑' ? <>
        <Collection owned={game.owned} busy={busy} avatar={avatar} select={setAvatar}/>
      </> : <>
        <p className="font-bold">獲得称号 {collected.length}種類</p>
        <p>通常称号 {normal.filter(a=>a.unlocked).length}/{normal.length}　隠し {hidden.length}種類{limited.length>0&&<>　期間限定 {limited.filter(earned).length}/{limited.length}</>}</p>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="称号の種類">
          {groups.map(c=><button key={c} aria-pressed={category===c} onClick={()=>filterTitles(c)}
            className="rounded-full bg-slate-100 px-3 py-2 text-xs font-bold aria-pressed:bg-emerald-800 aria-pressed:text-white">{c}</button>)}
        </div>
        <div key={category} className="max-h-72 overflow-auto space-y-1">
          {category==='隠し'&&!hidden.length&&<p className="rounded-lg bg-slate-50 p-4 text-center text-sm">隠し称号を獲得すると、ここに表示されます。</p>}
          {[...normal,...hidden,...limited].filter(visible).map(a=>earned(a)?<button key={a.name} disabled={busy||!a.unlocked}
            aria-pressed={!!a.name && title===a.name} onClick={()=>setTitle(a.name)}
            className="w-full rounded-lg text-left p-2 bg-slate-50 aria-pressed:bg-emerald-100 disabled:text-slate-400">
            <b>✓ {numberLabel(a)}　{a.name}</b>
            {a.limited&&<p className="text-xs font-bold">獲得 {a.wins??1}回 ・ {a.unlocked?'今月末まで装備可能':'期限切れ（装備不可）'}</p>}
            <p className="text-xs">{titleCondition(a.hint)}</p>
          </button>:<details key={numberLabel(a)} className="rounded-lg bg-slate-50 p-3">
            <summary className="cursor-pointer font-bold">{numberLabel(a)}　？</summary>
            <p className="mt-2">{titleCondition(a.hint)}</p>
          </details>)}
        </div>
        {title && <button disabled={busy} onClick={()=>setTitle(null)}>称号を外す</button>}
      </>}
      {!show && (tab==='ガチャ'||changed) && <>
        {legacy && <input className="w-full border rounded-lg p-2" type="password" inputMode="numeric" maxLength={4}
          aria-label="個人PIN" placeholder="個人PIN（4桁）" value={pin} disabled={busy} onChange={e=>setPin(e.target.value)}/>}
        {tab==='ガチャ' ? <>
          {(game.tickets??0)>0 && <button type="button" className={button+' w-full'} disabled={busy||(legacy&&pin.length!==4)}
            onClick={()=>submit('ticket')}>SR以上確定券で1回引く（石の消費なし）</button>}
          <div className="flex gap-2">
          <button className={button+' flex-1'} disabled={busy||(legacy&&pin.length!==4)||game.balance<10} onClick={()=>submit('single')}>1回 ◆10</button>
          <button className={button+' flex-1'} disabled={busy||(legacy&&pin.length!==4)||game.balance<100} onClick={()=>submit('ten')}>10連 ◆100</button>
        </div></> : <button className={button+' w-full'} disabled={busy||(legacy&&pin.length!==4)} onClick={()=>submit('equip')}>プロフィールに保存</button>}
      </>}
      <p hidden={!!show} role="status" className="text-emerald-800">{busy?'処理中…':message}</p>
      {!show&&tab==='ガチャ'&&<>
        <RewardSummary milestones={game.milestones} rewards={game.rewards} tickets={game.tickets}/>
        <p>在室30分で研究石1個。退室後に反映します。</p>
        <p className="text-xs">次の1個まであと{30-game.minutes}分 ・ 累計{game.count-(game.swaps??0)}回</p>
        {game.balance<0 && <p>打刻修正で使用済みの石が獲得数を超えています。次回獲得分から精算します。</p>}
        <details className="text-xs leading-relaxed">
          <summary className="cursor-pointer py-3 font-bold text-emerald-800">排出確率と確定ルール</summary>
          <DropRates/>
        <p className="text-xs">{game.rp!==undefined?'10連の最後はSR 96%・SSR 3%・UR 1%。研究石での抽選は50回以内にSSR以上、150回以内にURが確定。各対象を引くとカウントがリセットされます。券・交換は対象外。':'10連も同じ確率で抽選。'}重複は図鑑に加算されます。</p>
        </details>
      </>}
    </div>}
  </section>;
}
