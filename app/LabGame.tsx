'use client';
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import Collection from './Collection';
import LabBoot, { samples } from './LabBoot';
import LabStandby from './LabStandby';
import { characters, Pixel } from './Pixel';

type Game = {
  avatar: number | null; title: string | null; count: number; balance: number; minutes: number;
  tickets?: number;
  rewards?: {
    days: number; streak: number; longest: number; todayMinutes: number;
    login: number; extra: number; daily: number; todayTickets: number;
  };
  results: number[]; owned: Record<number,number>;
  awards: { name: string | null; unlocked: boolean; hidden: boolean; hint: string }[];
};
const tabs = ['ガチャ','図鑑','実績'] as const;
const button = 'rounded-xl px-3 py-2 bg-emerald-700 text-white font-bold disabled:opacity-40 cursor-pointer';

function RewardSummary({ rewards: r, tickets = 0 }: Pick<Game, 'rewards'|'tickets'>) {
  if (!r) return null;
  const next = [5,10,15].find(hours => hours*60 > r.todayMinutes);
  const remaining = next ? next*60-r.todayMinutes : 0;
  return <div className="rounded-xl border border-emerald-100 bg-emerald-50 p-3 space-y-2 text-xs">
    <div className="flex flex-wrap justify-between gap-1 text-emerald-900">
      <b>連続 {r.streak}日</b><span>最長 {r.longest}日 ・ 累計 {r.days}日</span>
    </div>
    <p>今日の在室　{Math.floor(r.todayMinutes/60)}時間{r.todayMinutes%60}分（退室済み）</p>
    <div className="flex gap-1">
      {[5,10,15].map(h=><span key={h} className={'flex-1 text-center rounded py-1 '+(
        r.todayMinutes>=60*h?'bg-emerald-800 text-white':'bg-white text-slate-600'
      )}>{r.todayMinutes>=60*h?'✓ ':''}{h}h ◆{h}</span>)}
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

export default function LabGame({ player }: { player: string }) {
  const [show,setShow] = useState<{ ids:number[]; demo:boolean }>();
  const finish = useCallback(()=>setShow(undefined),[]);
  const [audio,setAudio] = useState<AudioContext|null>(null);
  useEffect(()=>()=>{ void audio?.close(); },[audio]);
  async function toggleAudio() {
    if (audio) { setAudio(null); return; }
    try {
      const context = new AudioContext();
      await context.resume();
      setAudio(context);
    } catch { setMessage('この端末では効果音を再生できません。'); }
  }
  const [game, setGame] = useState<Game>();
  const [tab, setTab] = useState<typeof tabs[number]>();
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [avatar,setAvatar] = useState<number|null>(null);
  const [title,setTitle] = useState<string|null>(null);

  useEffect(() => {
    let active = true;
    supabase.rpc('lab_game',{ player }).then(({ data, error }) => {
      if (!active) return;
      if (error || !data) {
        if (error?.code !== 'PGRST202') setMessage('コレクションを読み込めませんでした。');
        return;
      }
      setGame(data);
      setAvatar(data.avatar);
      setTitle(data.title);
    });
    return () => { active = false; };
  },[player]);
  if (!game) return message ? <p role="status">{message}</p> : null;
  const changed = avatar !== game.avatar || title !== game.title;
  const hidden = game.awards.filter(a=>a.hidden);
  async function submit(operation: 'single'|'ten'|'ticket'|'equip') {
    if (!game || busy || show) return;
    setBusy(true);
    setMessage('');
    const { data,error } = await supabase.rpc('lab_game',{
      player, operation, passcode:pin, chosen:avatar, badge:title, expected:game.count
    });
    setBusy(false);
    setPin('');
    if (error) {
      setMessage(error.message.includes('bad_pin') ? '個人PINを確認してください。' :
        '更新できませんでした。再読み込みして残高と実績をご確認ください。');
      return;
    }
    setGame(data);
    setAvatar(data.avatar);
    setTitle(data.title);
    if (operation!=='equip' && data.results.length) setShow({ids:data.results,demo:false});
    const gained = (data as Game).awards.filter(a=>a.unlocked && !game.awards.some(b=>b.unlocked && b.name===a.name));
    setMessage(operation==='equip' ? 'プロフィールを更新しました。' :
      gained.length ? '称号獲得！ '+gained.map(a=>a.name).join('・') : '図鑑に追加しました。');
  }

  return <section className="rounded-2xl bg-white border border-emerald-100 overflow-hidden shadow-sm text-sm text-slate-700">
    <div className="flex gap-3 items-center p-4 bg-emerald-950 text-white">
      <div className="bg-emerald-100 rounded-xl">{avatar ? <Pixel id={avatar} size={64}/> :
        <span className="grid size-16 place-items-center text-3xl text-emerald-400">?</span>}</div>
      <div className="flex-1">
        <p className="text-amber-300 text-xs font-bold">{title || '称号未設定'}</p>
        <b>{avatar ? characters[avatar]?.name : '相棒を選ぼう'}</b>
        <p className="text-xs text-emerald-200">{changed ? '変更プレビュー' : '研究室コレクション'}</p>
      </div>
      <div className="text-right"><div className="text-xs text-emerald-200">◆ 研究石</div>
        <strong className="text-2xl">{game.balance}</strong></div>
    </div>
    <div className="flex p-2 gap-1">{tabs.map(t=><button key={t} disabled={busy||!!show}
      className={'flex-1 py-2 rounded-lg font-bold cursor-pointer '+(tab===t?'bg-emerald-100 text-emerald-800':'hover:bg-slate-50')}
      aria-expanded={tab===t} onClick={()=>{setAvatar(game.avatar);setTitle(game.title);setTab(t===tab?undefined:t);setMessage('');setPin('')}}>{t}</button>)}</div>
    {tab && <div className="px-4 pb-4 space-y-3">
      {show ? <LabBoot {...show} audio={audio} owned={game.owned} finish={finish}/> : tab==='ガチャ' ? <>
        <div className="flex justify-between items-center text-xs">
          <details className="flex-1">
            <summary className="cursor-pointer py-2">演出を試す（石の消費なし）</summary>
            <div className="flex flex-wrap gap-1">
              {Object.entries(samples).map(([label,ids])=>
                <button type="button" key={label} className="rounded border px-2 py-2" disabled={busy}
                  onClick={()=>setShow({ids,demo:true})}>{label}</button>)}
            </div>
          </details>
          <button type="button" className="p-2" aria-pressed={!!audio} disabled={busy} onClick={toggleAudio}>
            効果音 {audio?'ON':'OFF'}
          </button>
        </div>
        {!game.results.length && <LabStandby/>}
        {game.results.length>0 && <Collection key={game.count} results={game.results} owned={game.owned} busy={busy} avatar={avatar}/>}
        <RewardSummary rewards={game.rewards} tickets={game.tickets}/>
        <p>在室30分で研究石1個。退室後に反映します。</p>
        <p className="text-xs">次の1個まであと{30-game.minutes}分 ・ 累計{game.count}回</p>
        {game.balance<0 && <p>打刻修正で使用済みの石が獲得数を超えています。次回獲得分から精算します。</p>}
        {!game.results.length && <Collection key={game.count} results={game.results} owned={game.owned} busy={busy} avatar={avatar}/>}
        <p className="text-xs">10連も同じ確率で抽選。重複は図鑑に加算されます。</p>
      </> : tab==='図鑑' ? <>
        <Collection owned={game.owned} busy={busy} avatar={avatar} select={setAvatar}/>
      </> : <>
        <p>解除 {game.awards.filter(a=>a.unlocked).length}/{game.awards.length}　隠し実績 {hidden.filter(a=>a.unlocked).length}/{hidden.length}</p>
        <div className="max-h-72 overflow-auto space-y-1">
          {game.awards.map(a=><button key={a.hint} disabled={!a.unlocked||busy}
            aria-pressed={!!a.name && title===a.name} onClick={()=>setTitle(a.name)}
            className="w-full rounded-lg text-left p-2 bg-slate-50 aria-pressed:bg-emerald-100 disabled:text-slate-400">
            <b>{a.unlocked?'✓ ':''}{a.name||'？？？'}</b>
            <p className="text-xs">{a.hidden?'秘密のヒント　':''}{a.hint}</p>
          </button>)}
        </div>
        <button disabled={busy} onClick={()=>setTitle(null)}>称号を外す</button>
      </>}
      {!show && (tab==='ガチャ'||changed) && <>
        <input className="w-full border rounded-lg p-2" type="password" inputMode="numeric" maxLength={4}
          aria-label="個人PIN" placeholder="個人PIN（4桁）" value={pin} disabled={busy} onChange={e=>setPin(e.target.value)}/>
        {tab==='ガチャ' ? <>
          {(game.tickets??0)>0 && <button type="button" className={button+' w-full'} disabled={busy||pin.length!==4}
            onClick={()=>submit('ticket')}>SR以上確定券で1回引く（石の消費なし）</button>}
          <div className="flex gap-2">
          <button className={button+' flex-1'} disabled={busy||pin.length!==4||game.balance<10} onClick={()=>submit('single')}>1回 ◆10</button>
          <button className={button+' flex-1'} disabled={busy||pin.length!==4||game.balance<100} onClick={()=>submit('ten')}>10連 ◆100</button>
        </div></> : <button className={button+' w-full'} disabled={busy||pin.length!==4} onClick={()=>submit('equip')}>プロフィールに保存</button>}
      </>}
      <p hidden={!!show} role="status" className="text-emerald-800">{busy?'処理中…':message}</p>
    </div>}
  </section>;
}
