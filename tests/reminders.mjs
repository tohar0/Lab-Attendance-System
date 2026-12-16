import assert from 'node:assert/strict';
import {GET} from '../app/api/reminders/route.ts';

// Standalone process. Never claim a delivery or contact a push provider.
delete process.env.V3_SUPABASE_SECRET_KEY;
delete process.env.CRON_SECRET;
const status=async authorization=>(await GET(new Request('http://localhost/api/reminders',{
  headers:authorization?{authorization}:{}
}))).status;

assert.equal(await status('Bearer undefined'),401);
process.env.CRON_SECRET='test-only';
assert.equal(await status(),401);
assert.equal(await status('Bearer other'),401);
assert.equal(await status('Bearer test-only'),503);
console.log('Reminder authorization and missing configuration passed');

import {GET as readiness} from '../app/api/reminders/status/route.ts';
import {generateVAPIDKeys} from 'web-push';
import {readFileSync} from 'node:fs';
const schedules=JSON.parse(readFileSync(new URL('../vercel.json',import.meta.url),'utf8')).crons;
assert.deepEqual(schedules.map(c=>c.schedule),['0 12 * * *','0 23 * * *']);
assert.deepEqual(await readiness().json(),{ready:false});
const keys=generateVAPIDKeys();
Object.assign(process.env,{
  NEXT_PUBLIC_V3_SUPABASE_URL:'https://mock.invalid',
  V3_SUPABASE_SECRET_KEY:'mock',
  NEXT_PUBLIC_LAS_PUSH_KEY:keys.publicKey,
  LAS_PUSH_PRIVATE_KEY:keys.privateKey
});
assert.deepEqual(await readiness().json(),{ready:true});
process.env.LAS_PUSH_PRIVATE_KEY=generateVAPIDKeys().privateKey;
assert.deepEqual(await readiness().json(),{ready:false});
assert.equal(await status('Bearer test-only'),503);
process.env.LAS_PUSH_PRIVATE_KEY=keys.privateKey;
const calls=[];
const original=globalThis.fetch;
try{
  globalThis.fetch=async(url,opts)=>{
    const path=String(url);
    calls.push(path);
    if(path==='https://mock.invalid/rest/v1/rpc/las_due_reminders'){
      return Response.json([{target:'https://fcm.googleapis.com/test'},{target:'https://web.push.apple.com/test'}]);
    }
    if(path==='https://mock.invalid/rest/v1/rpc/las_expire_reminder')return new Response(null,{status:204});
    assert.match(opts.headers.Authorization,/^vapid t=/);
    assert.equal(opts.method,'POST');
    assert.equal(opts.body,undefined);
    if(path==='https://fcm.googleapis.com/test')return new Response(null,{status:201});
    if(path==='https://web.push.apple.com/test')return new Response(null,{status:410});
    throw Error('Unexpected destination');
  };
  const result=await GET(new Request('https://mock.invalid/api/reminders',{headers:{authorization:'Bearer test-only'}}));
  assert.deepEqual(await result.json(),{sent:1,expired:1,failed:0});
  assert.equal(calls.length,4);
}finally{globalThis.fetch=original;}
console.log('Schedules, VAPID pair, mocked push and expired device cleanup passed');
