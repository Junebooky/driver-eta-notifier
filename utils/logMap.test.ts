import assert from 'node:assert/strict';
import {logMap,roadGeometry,validPath} from './logMap';

const a={lat:37.51,lng:126.92},b={lat:37.56,lng:127.04};
const feature={geometry:{type:'LineString',coordinates:[[a.lng,a.lat],[b.lng,b.lat]]}};
const path=roadGeometry([{geometry:{type:'Point'}},feature]);
assert.deepEqual(path,feature.geometry.coordinates);
assert.ok(validPath(path));
assert.ok(!validPath([[0,0],[126,37]]));
assert.equal(roadGeometry(Array(400).fill(feature))?.length,400);
const origin={...a,name:'호텔'};
const nav={id:'1',place:'공항',time:'',departureTime:'23:50',predictedEta:'00:25',...b,
  mapOrigin:origin,isDraftNavigation:true,mapPath:path};
const arrival={id:'2',place:'공항',time:'00:35',memo:'도착',...b};
const result=logMap([arrival,nav],'20:00');
assert.deepEqual(result.visits.map(v=>[v.name,v.time]),[['호텔','23:50'],['공항',''],['공항','00:35']]);
assert.equal(result.segments.length,1);
assert.deepEqual(result.segments[0].path,path);
assert.equal(logMap([{...nav,time:'23:50'}],'').visits[1].time,'');
assert.equal(logMap([{...nav,mapOrigin:undefined}],'').segments.length,0);
const start={id:'3',place:'호텔',time:'00:01',...a};
assert.equal(logMap([start,arrival],'').segments.length,1);
assert.equal(logMap([start,{id:'4',place:'미확인',time:'00:10'},arrival],'').segments.length,0);
assert.equal(logMap([start,start],'').segments.length,0);
assert.equal(logMap([{...nav,mapVia:[origin]}],'').visits[1].kind,'경유 지정');
