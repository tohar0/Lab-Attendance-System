// Approximate Ikuta campus area, not a surveyed property boundary.
const ikuta = {lat:35.6131, lon:139.549, radius:450};
export function campusZone({latitude,longitude,accuracy}:Pick<GeolocationCoordinates,'latitude'|'longitude'|'accuracy'>){
  if(![latitude,longitude,accuracy].every(Number.isFinite)||accuracy<0||accuracy>150) return 'uncertain';
  const north=(latitude-ikuta.lat)*111195;
  const east=(longitude-ikuta.lon)*111195*Math.cos(ikuta.lat*Math.PI/180);
  const distance=Math.hypot(north,east);
  if(distance+accuracy<ikuta.radius)return 'near';
  if(distance-accuracy>ikuta.radius)return 'away';
  return 'uncertain';
}

export function suggestion(zone:string,inside?:boolean){
  if(zone==='near' && inside===false)return '生田キャンパス付近です。研究室に入室しますか？';
  if(zone==='away' && inside===true)return '生田キャンパスから離れています。退室の打刻を忘れていませんか？';
  return '';
}
