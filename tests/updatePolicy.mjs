import assert from 'node:assert/strict';
import {isNewer,isSnoozed,snoozeMs} from '../app/v3/updatePolicy.ts';

for (const candidate of ['3.2.1','3.2.0','3.1.99','2.99.99','3.3','3.3.0-beta','',null,42]) {
  assert.equal(isNewer(candidate,'3.2.1'),false);
}
for (const candidate of ['3.2.2','3.3.0','4.0.0']) {
  assert.equal(isNewer(candidate,'3.2.1'),true);
}
assert.equal(isNewer('3.2.10','3.2.9'),true);
const now=Date.parse('2026-12-22T03:00:00+09:00');
assert.equal(snoozeMs,86400000);
const saved=JSON.stringify({version:'3.2.2',until:now+snoozeMs});
assert.equal(isSnoozed('3.2.2',saved,now+snoozeMs-1),true);
assert.equal(isSnoozed('3.2.2',saved,now+snoozeMs),false);
assert.equal(isSnoozed('3.2.3',saved,now),false);
for(const bad of [null,'null','{','{}']) assert.equal(isSnoozed('3.2.2',bad,now),false);
console.log('Update version ordering and 24-hour snooze passed');
