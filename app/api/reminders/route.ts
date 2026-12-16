import {createECDH} from 'node:crypto';
import {getVapidHeaders} from 'web-push';
import {createClient} from '@supabase/supabase-js';

export const dynamic='force-dynamic';
export const maxDuration=60;

// Empty Web Push messages carry no attendance or account data. RFC 8292 VAPID.
const hosts=new Set(['fcm.googleapis.com','updates.push.services.mozilla.com','web.push.apple.com']);

export async function GET(request:Request){
  const secret=process.env.CRON_SECRET;
  if(!secret || request.headers.get('authorization')!=='Bearer '+secret)
    return new Response(null,{status:401});
  const url=process.env.NEXT_PUBLIC_V3_SUPABASE_URL;
  const key=process.env.V3_SUPABASE_SECRET_KEY;
  const pub=process.env.NEXT_PUBLIC_LAS_PUSH_KEY;
  const d=process.env.LAS_PUSH_PRIVATE_KEY;
  if(!url||!key||!pub||!d) return new Response('Missing push configuration',{status:503});
  try{
    const pair=createECDH('prime256v1');
    pair.setPrivateKey(Buffer.from(d,'base64url'));
    if(pair.getPublicKey().toString('base64url')!==pub)throw Error();
  }catch{return new Response('Invalid push configuration',{status:503});}
  const authorize=(origin:string)=>getVapidHeaders(origin,new URL(url).origin,pub,d,'aes128gcm').Authorization;
  authorize('https://fcm.googleapis.com'); // Validate configuration before claiming deliveries.
  const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data,error}=await db.rpc('las_due_reminders');
  if(error) return new Response('Reminder lookup failed',{status:502});
  let sent=0,expired=0,failed=0;
  await Promise.all(data.map(async({target}:{target:string})=>{
    try{
      const endpoint=new URL(target);
      if(endpoint.protocol!=='https:'||endpoint.port||endpoint.username||endpoint.password||
         !(hosts.has(endpoint.hostname)||endpoint.hostname.endsWith('.notify.windows.com')||
           endpoint.hostname.endsWith('.push.apple.com'))) throw Error();
      const result=await fetch(endpoint,{
        method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),
        headers:{TTL:'900',Authorization:authorize(endpoint.origin)}
      });
      if(result.ok) sent++;
      else if([404,410].includes(result.status)){
        const cleanup=await db.rpc('las_expire_reminder',{target});
        if(cleanup.error) failed++; else expired++;
      }else failed++;
    }catch{failed++;}
  }));
  return Response.json({sent,expired,failed},{status:failed?502:200});
}
