import test from 'node:test';
import assert from 'node:assert/strict';
import {closest,facility,type Facility} from './nearby';
const center={lat:37.5,lng:127};
const lot:Facility={...center,name:'주차장',address:'서울',source:'카카오'};
test('bounded and distance-sorted with duplicate pins collapsed but reports retained',()=>{
 const results=closest(center,[{...lot,lat:37.506,name:'먼 곳'},{...lot,lat:37.502,name:'가까운 곳'},lot,{...lot,name:'주 차장'},{...lot,source:'기사 제보'},{...lot,lng:NaN}],500);
 assert.deepEqual(results.map(p=>p.meters),[0,0,222]);
 assert.equal(results[1].source,'기사 제보');
});
test('missing coordinates cannot silently fall back to Seoul; recover valid TMAP point',()=>{
 assert.equal(facility({place_name:'주차장'},'카카오','parking'),undefined);
 assert.equal(facility({name:'주차장',frontLat:'0',frontLon:'0',noorLat:'37.5',noorLon:'127'},'TMAP','parking')?.lat,37.5);
});
test('public parking is not necessarily free; toilets are classified separately',()=>{
 const poi={x:127,y:37.5,place_name:'공영주차장'};
 assert.equal(facility(poi,'카카오','free'),undefined);
 assert.equal(facility(poi,'카카오','toilet'),undefined);
 assert.equal(facility({...poi,place_name:'무료주차장'},'카카오','free')?.name,'무료주차장');
 assert.equal(facility({...poi,place_name:'공중화장실'},'카카오','toilet')?.name,'공중화장실');
});
