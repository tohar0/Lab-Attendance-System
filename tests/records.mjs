import assert from 'node:assert/strict';
import {recordDays,jst,firstEntryToday} from '../app/v3/recordDays.ts';
const visits=[{start:'2024-02-29T23:20+09:00',end:'2024-03-01T01:00+09:00'},
  {start:'2024-03-01T15:00+09:00',end:null}];
const now=jst('2024-03-01T16:30');
const feb=recordDays('2024-02',visits,now),mar=recordDays('2024-03',visits,now);
assert.equal(feb.length,29);
assert.equal(feb[28].duration,40*60000);
assert.equal(mar[0].duration,150*60000);
assert.equal(mar[0].rows.length,2);
assert.equal(mar[1].rows.length,0);
assert.equal(recordDays('2025-02',[],now).length,28);
console.log('Month, leap day, ongoing and multiple visits passed');

const first={id:1,entered:true,stamped:'2026-12-15T14:20:00Z'};
const exit={id:2,entered:false,stamped:'2026-12-15T14:25:00Z'};
const again={id:3,entered:true,stamped:'2026-12-15T14:50:00Z'};
assert(firstEntryToday([first],1));
assert(!firstEntryToday([again,exit,first],3));
assert(firstEntryToday([{...again,stamped:'2026-12-15T15:00:00Z'},exit,first],3));
assert(!firstEntryToday([exit,first],2));
console.log('First entry, repeat entry and JST midnight passed');

import {shiftMonth,duration,todayMinutes} from '../app/v3/recordDays.ts';
assert.equal(shiftMonth('2026-12',1),'2027-01');
assert.equal(shiftMonth('2027-01',-1),'2026-12');
assert.equal(duration(90060000),'25時間01分');
const active={now:'2026-12-31T23:59:00+09:00',seconds:7200,inside:true};
assert.equal(todayMinutes(active,jst('2026-12-31T23:59')),120);
assert.equal(todayMinutes(active,jst('2027-01-01T00:00')),0);
assert.equal(todayMinutes(active,jst('2027-01-01T00:05')),5);
assert.equal(todayMinutes({...active,inside:false},jst('2027-01-01T00:05')),0);
console.log('Year boundaries and active visit clock passed');

import {homePeriod} from '../app/v3/homePeriod.ts';
for (const [hour,before,after] of [
  ['00','night','midnight'], ['05','midnight','dawn'], ['08','dawn','day'],
  ['16','day','sunset'], ['18','sunset','night']
]) {
  const boundary=Date.parse('2027-01-01T'+hour+':00:00+09:00');
  assert.equal(homePeriod(boundary-1),before);
  assert.equal(homePeriod(boundary),after);
}
console.log('Home background changes at all five JST boundaries passed');
