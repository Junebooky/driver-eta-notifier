import test from 'node:test';
import assert from 'node:assert/strict';
import {destinationPlaces,isDestinationTip,type Post} from './discussion';

const airport={name:'인천국제공항 제1여객터미널',shortName:'인천공항 T1',lat:37.44954,lng:126.4512,category:'AIRPORT' as const,address:'private',driverId:'private'};
const targets=destinationPlaces(airport);
const tip={place:'인천공항 t1',category:'주차 정보'} as Post;
test('destination lookup sends only distinct place names and approximate coordinates',()=>{
  assert.deepEqual(targets,[{name:airport.name,lat:37.45,lng:126.451},{name:airport.shortName,lat:37.45,lng:126.451}]);
  assert.equal(destinationPlaces({...airport,shortName:airport.name}).length,1);
  assert.deepEqual(destinationPlaces({...airport,category:'HOME'}),[]);
  assert.deepEqual(destinationPlaces({...airport,shortName:'우리 집'}),[]);
});
test('destination tips require matching names, compatible coordinates and active field categories',()=>{
  assert.ok(isDestinationTip(tip,targets));
  assert.ok(isDestinationTip({...tip,place:airport.name,lat:37.45,lng:126.452},targets));
  assert.ok(!isDestinationTip({...tip,place:'인천공항 T2',lat:37.45,lng:126.451},targets));
  assert.ok(!isDestinationTip({...tip,lat:37.46,lng:126.451},targets));
  assert.ok(!isDestinationTip({...tip,expires:'2000-01-01'},targets));
  assert.ok(!isDestinationTip({...tip,category:'자유토론'},targets));
});
