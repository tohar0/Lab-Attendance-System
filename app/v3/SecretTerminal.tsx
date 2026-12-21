import {useEffect,useRef,useState} from 'react';
import {parseCommand,type Operation} from './operationRules';

export default function SecretTerminal({open,close,claim,notifications,failure}:{open:boolean;close:()=>void;claim:(action:Operation)=>void;notifications:string[];failure:string}){
  const dialog=useRef<HTMLDialogElement>(null);
  const [input,setInput]=useState('');
  const [message,setMessage]=useState('LAS SECRET TERMINAL / READY');
  useEffect(()=>{
    const element=dialog.current;
    if(open&&!element?.open)element?.showModal();
    else if(!open&&element?.open)element.close();
  },[open]);
  return <dialog ref={dialog} onClose={()=>{setInput('');setMessage('LAS SECRET TERMINAL / READY');close();}}
    aria-labelledby="secret-terminal-title" className="m-auto w-[min(92vw,420px)] rounded-xl border border-emerald-500 bg-[#071d19] p-5 text-emerald-200 shadow-xl backdrop:bg-black/65">
    <div className="flex items-center justify-between gap-2">
      <h2 id="secret-terminal-title" className="font-mono font-bold">LAS // SECRET TERMINAL</h2>
      <button type="button" aria-label="閉じる" className="rounded border border-emerald-500 px-3 py-2" onClick={()=>dialog.current?.close()}>×</button>
    </div>
    <p className="my-3 text-xs text-emerald-300">称号を発見するための隠し端末です。管理操作やデータの変更はできません。</p>
    <p role="status" className="min-h-12 break-words rounded bg-black/30 p-3 font-mono text-sm">{message}</p>
    {(notifications.length>0||failure)&&<p role="status" className="mt-2 text-sm text-amber-200">{notifications.length>0&&'隠し称号獲得！ '+notifications.join('・')}{failure&&' '+failure}</p>}
    <form className="mt-4 flex gap-2" onSubmit={event=>{
      event.preventDefault();
      const result=parseCommand(input);
      if(result){claim(result.key);setMessage(result.message);}
      else setMessage('UNKNOWN COMMAND');
      setInput('');
    }}>
      <input aria-label="コマンド" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={32}
        placeholder="> COMMAND" value={input} onChange={event=>setInput(event.target.value)}
        className="min-w-0 flex-1 rounded border border-emerald-700 bg-black/20 p-3 font-mono text-base"/>
      <button type="submit" disabled={!input.trim()} className="rounded bg-emerald-300 px-3 text-sm font-bold text-emerald-950 disabled:opacity-40">実行</button>
    </form>
  </dialog>;
}
