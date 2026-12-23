import assert from 'node:assert/strict';
import { logMap } from './logMap';
import { unknownPlace } from './quickStop';

const stops=[
  {id:'2',time:'12:30',place:'행사장',lat:37.52,lng:127.01},
  {id:'1',time:'10:00',place:'호텔',lat:37.51,lng:127.02},
];
const result=logMap(stops,'09:00');
assert.deepEqual(result.visits.map(v=>v.name),['호텔','행사장']);
assert.equal(result.segments.length,1);
const old=logMap([...stops,{id:'stage-waiting-1',time:'11:00',place:unknownPlace}],'09:00');
assert.equal(old.visits[1].name,unknownPlace);
assert.equal(old.segments.length,0);
