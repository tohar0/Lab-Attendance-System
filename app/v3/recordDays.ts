export type Visit={id:number;start:string;end:string|null};
export const dayMs=86400000;
export const local=(ms:number)=>new Date(ms+9*3600000).toISOString().slice(0,16);
export const jst=(value:string)=>Date.parse(value+'+09:00');
export function recordDays(month:string,visits:Visit[],now:number){
  const first=jst(month+'-01T00:00');
  const count=new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5)),0)).getUTCDate();
  return Array.from({length:count},(_,i)=>{
    const start=first+i*dayMs;
    const end=start+dayMs;
    let duration=0;
    const rows=visits.filter(v=>{
      const a=Date.parse(v.start),b=v.end?Date.parse(v.end):now;
      if(a>=end||b<=start&&a<start)return false;
      duration+=Math.max(0,Math.min(end,b)-Math.max(start,a));
      return true;
    });
    return {date:local(start).slice(0,10),duration,rows};
  });
}

// The most recent punch is always present in las_home's descending history.
export function firstEntryToday(recent:{id:number;entered:boolean;stamped:string}[],version:number){
  const latest=recent[0];
  if(!latest?.entered||latest.id!==version)return false;
  const day=local(Date.parse(latest.stamped)).slice(0,10);
  return !recent.some(r=>r.entered&&r.id!==version&&local(Date.parse(r.stamped)).startsWith(day));
}

export function shiftMonth(month:string,step:number){
  const date=new Date(month+'-01T00:00Z');
  date.setUTCMonth(date.getUTCMonth()+step);
  return date.toISOString().slice(0,7);
}

export function duration(ms:number){
  const minutes=Math.floor(ms/60000);
  return Math.floor(minutes/60)+'時間'+String(minutes%60).padStart(2,'0')+'分';
}

export function todayMinutes(snapshot:{now:string;inside:boolean;seconds:number},now:number){
  const updated=Date.parse(snapshot.now);
  const midnight=jst(local(now).slice(0,10)+'T00:00');
  const seconds=updated<midnight?0:snapshot.seconds;
  const elapsed=snapshot.inside?Math.max(0,now-Math.max(updated,midnight)):0;
  return Math.floor((seconds+elapsed/1000)/60);
}
