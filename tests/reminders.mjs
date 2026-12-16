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
