import assert from 'node:assert/strict';
import {campusZone,suggestion} from '../app/v3/campus.ts';
const zone=(meters,accuracy=15)=>campusZone({latitude:35.6131+meters/111195,longitude:139.549,accuracy});
assert.equal(zone(0),'near');
assert.equal(zone(400),'near');
assert.equal(zone(445),'uncertain');
assert.equal(zone(455),'uncertain');
assert.equal(zone(510),'away');
assert.equal(zone(0,300),'uncertain');
assert.equal(zone(NaN),'uncertain');
assert.match(suggestion('near',false),/入室/);
assert.match(suggestion('away',true),/退室/);
assert.equal(suggestion('near',true),'');
assert.equal(suggestion('away',false),'');
for(const state of ['off','denied','unavailable','uncertain','checking','unsupported']){
  for(const inside of [true,false])assert.equal(suggestion(state,inside),'');
}
console.log('Campus boundary, accuracy and suggestions passed');
