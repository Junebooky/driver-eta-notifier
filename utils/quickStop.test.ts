import assert from 'node:assert/strict';
import { buildQuickStageStop } from './driverConvenience';
import { attachQuickPlace, placeFromLookup, unknownPlace } from './quickStop';

const now=new Date('2026-12-23T15:01:23Z');
const departure=buildQuickStageStop('departure',{now,currentLocationName:unknownPlace});
assert.equal(departure.time,'00:01');
assert.equal(departure.memo,'출발');
for(const stage of ['arrival','waiting','pickup','dropoff'] as const){
  const stop=buildQuickStageStop(stage,{now,currentLocationName:unknownPlace});
  assert.equal(stop.place,unknownPlace);
  assert.notEqual(stop.id,departure.id);
}
const arrival=buildQuickStageStop('arrival',{now,currentLocationName:unknownPlace});
assert.equal(arrival.memo,'도착');
assert.equal(placeFromLookup({address:'GPS 수신 (37.5, 127.1)'}),undefined);
assert.equal(placeFromLookup({address:'현재 위치 (GPS)'}),undefined);
assert.equal(placeFromLookup({address:' 서울 중구 ',buildingName:''})?.place,'서울 중구');
const location=placeFromLookup({address:'서울 중구',buildingName:'호텔'})!;
const stops=[departure,arrival];
const updated=attachQuickPlace(stops,arrival,location);
assert.equal(updated[1].place,'호텔');
assert.equal(updated[1].address,'서울 중구');
assert.equal(updated[1].time,'00:01');
assert.equal(updated[0],departure);
assert.equal(stops[1].place,unknownPlace);
for(const rows of [[departure],[{...arrival,time:'00:02'}],[{...arrival,place:'직접 입력'}],updated]){
  assert.equal(attachQuickPlace(rows,arrival,location),rows);
}
