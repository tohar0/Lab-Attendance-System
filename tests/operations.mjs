import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {operationIds,recent,endsWith,gesture,parseCommand} from '../app/v3/operationRules.ts';

const sql=await readFile(new URL('../database/v3/025_operation_titles.sql',import.meta.url),'utf8');
const keys=[...sql.matchAll(/\('([a-z_]+)','[^']+','[^']+','(?:base|robot|command)',(\d+)\)/g)];
assert.deepEqual(Object.entries(operationIds),keys.map(m=>[m[1],+m[2]]));
assert.equal(gesture(0,0,10),'tap');
assert.equal(gesture(3,3,3000),'hold');
assert.equal(gesture(0,0,10000),'patience');
assert.equal(gesture(0,0,1200),null);
assert.equal(gesture(0,-55,200),'U');
assert.equal(gesture(0,55,200),'D');
assert.equal(gesture(55,3,200),'R');
assert.equal(gesture(-55,3,200),'L');
assert.equal(gesture(0,55,1500),null);
assert.equal(gesture(13,0,100),null);
let sequence=[];
for(const [i,key] of ['U','R','D','L'].entries())sequence=recent(sequence,key,i*1000,6000,4);
assert(endsWith(sequence,['U','R','D','L'],3000,6000));
assert(!endsWith(sequence,['U','R','D','L'],9000,6000));
assert(!endsWith(sequence,['R','U','D','L'],3000,6000));
assert.equal(recent(sequence,'U',9001,6000).length,1);
for(const [input,key] of [['srl','srl'],['DEBUG','debug'],['hello','hello'],['SOCIAL ROBOTICS','socialrobotics'],['↑↑↓↓←→←→ba','konami'],['UUDDLRLRBA','konami'],['status','status']]){
  assert.equal(parseCommand(input)?.key,key);
}
for(const input of ['','__proto__','constructor','drop table las.players','unknown'])assert.equal(parseCommand(input),undefined);
console.log('Operation titles: gesture, command and SQL rule IDs passed');
