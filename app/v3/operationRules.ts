// Only local gesture sequences are counted; no input history is sent to the server.
export const operationIds={
  logo:35,version:36,background:37,navigation:38,roundtrip:39,pet:40,rapid:41,
  hold:42,patience:43,jump:44,gravity:45,sway:46,circle:47,terminal:48,
  srl:49,debug:50,hello:51,socialrobotics:52,konami:53,status:54,theme:55,clock:56,date:57
} as const;
export type Operation=keyof typeof operationIds;
export type Direction='U'|'D'|'L'|'R';
type Stamp<T>={value:T;time:number};
export function recent<T>(events:Stamp<T>[],value:T,time:number,window:number,limit=30){
  return [...events.filter(e=>time-e.time<=window),{value,time}].slice(-limit);
}
export function endsWith<T>(events:Stamp<T>[],pattern:T[],now:number,within:number){
  const tail=events.slice(-pattern.length);
  return tail.length===pattern.length&&now-tail[0].time<=within&&tail.every((e,i)=>e.value===pattern[i]);
}
export function gesture(dx:number,dy:number,elapsed:number):'tap'|'hold'|'patience'|Direction|null{
  const distance=Math.hypot(dx,dy);
  if(distance>=40&&elapsed<=1000)return Math.abs(dx)>Math.abs(dy)?(dx>0?'R':'L'):(dy>0?'D':'U');
  if(distance>12)return null;
  return elapsed>=10000?'patience':elapsed>=3000?'hold':elapsed<=600?'tap':null;
}
const commands:Record<string,{key:Operation;message:string}>={
  SRL:{key:'srl',message:'SOCIAL ROBOTICS LAB'},
  DEBUG:{key:'debug',message:'DEBUG: 問題なし（隠し端末の演出です）'},
  HELLO:{key:'hello',message:'Hello, Researcher!'},
  SOCIALROBOTICS:{key:'socialrobotics',message:'人とロボットの未来へ。'},
  UUDDLRLRBA:{key:'konami',message:'SECRET COMMAND ACCEPTED'},
  STATUS:{key:'status',message:'LAS SECRET TERMINAL: ONLINE'}
};
export function parseCommand(input:string){
  const normalized=input.toUpperCase().replace(/\s/g,'').replaceAll('↑','U').replaceAll('↓','D').replaceAll('←','L').replaceAll('→','R');
  return Object.hasOwn(commands,normalized)?commands[normalized]:undefined;
}
