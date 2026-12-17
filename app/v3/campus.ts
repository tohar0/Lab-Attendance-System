// Approximate Ikuta campus centre. Coordinates never leave the device.
const ikuta={lat:35.6131,lon:139.549};
export function measureCampus({latitude,longitude,accuracy}:Pick<GeolocationCoordinates,'latitude'|'longitude'|'accuracy'>){
  if(![latitude,longitude,accuracy].every(Number.isFinite)||accuracy<=0||Math.abs(latitude)>90||Math.abs(longitude)>180)return {zone:'uncertain' as const};
  const north=(latitude-ikuta.lat)*111195;
  const east=(longitude-ikuta.lon)*111195*Math.cos(ikuta.lat*Math.PI/180);
  const distance=Math.hypot(north,east);
  const zone=accuracy>100?'uncertain':distance>=400-1e-7?'away':distance>=200-1e-7?'warning':'near';
  return {zone,distance:Math.round(distance),accuracy:Math.ceil(accuracy)} as const;
}
export function campusZone(coords:Parameters<typeof measureCampus>[0]){
  return measureCampus(coords).zone;
}
export function canEnter(zone:string){
  return zone==='near'||zone==='warning';
}
export function suggestion(zone:string,inside?:boolean){
  if(zone==='near'&&inside===false)return '生田キャンパス付近です。研究室に入室しますか？';
  if((zone==='warning'||zone==='away')&&inside===true)return '判定中心から200m以上離れました。退室の打刻を忘れていませんか？';
  return '';
}
export function outsideSince(previous:number|undefined,zone:string,time:number){
  if(zone!=='away')return {};
  if(previous===undefined||time<previous||time-previous>90000)return {since:time};
  return {since:previous,confirmed:time-previous>=30000};
}
