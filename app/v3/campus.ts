// Approximate Ikuta campus area, not a surveyed property boundary.
const ikuta = {lat:35.6131, lon:139.549, radius:450};
export function measureCampus({latitude,longitude,accuracy}:Pick<GeolocationCoordinates,'latitude'|'longitude'|'accuracy'>){
  if(![latitude,longitude,accuracy].every(Number.isFinite)||accuracy<0||Math.abs(latitude)>90||Math.abs(longitude)>180) return {zone:'uncertain' as const};
  const north=(latitude-ikuta.lat)*111195;
  const east=(longitude-ikuta.lon)*111195*Math.cos(ikuta.lat*Math.PI/180);
  const distance=Math.hypot(north,east);
  const zone=accuracy>150?'uncertain':distance+accuracy<ikuta.radius?'near':distance-accuracy>ikuta.radius?'away':'uncertain';
  return {zone,distance:Math.round(distance),accuracy:Math.ceil(accuracy)} as const;
}

export function campusZone(coords:Parameters<typeof measureCampus>[0]){
  return measureCampus(coords).zone;
}

export function suggestion(zone:string,inside?:boolean){
  if(zone==='near' && inside===false)return '生田キャンパス付近です。研究室に入室しますか？';
  if(zone==='away' && inside===true)return '生田キャンパスから離れています。退室の打刻を忘れていませんか？';
  return '';
}
