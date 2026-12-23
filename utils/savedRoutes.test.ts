import assert from 'node:assert/strict';
import { cleanPoints, presetPoints, routePackage, schedulePoints } from './savedRoutes';
import type { ScheduleItem } from '@/data/ferrariSchedules';

const point={name:'호텔',address:'서울 1',lat:37,lng:127};
const via={...point,name:'공연장',address:'서울 2',lat:37.2};
const points=cleanPoints([{...point,passenger:'private',notes:'private'},via,point,{...point,name:'공항'}])!;
assert.deepEqual(points[0],point);
const pack=routePackage(points,true);
assert.deepEqual(pack.waypoints.map(p=>p.name),['호텔','공연장']);
assert.equal(pack.origin.name,'공항');
assert.equal(points[0].name,'호텔');
assert.deepEqual(presetPoints({...pack.origin,package_data:pack}),[...points].reverse());
const item={origin_name:'호텔',origin_lat:37,origin_lng:127,origin_address:'서울 1',
  destination_name:'공항',destination_lat:37,destination_lng:127,destination_address:'서울 1',
  passenger:'unrelated',waypoints:routePackage(points).waypoints} as ScheduleItem;
assert.deepEqual(schedulePoints(item),points);
for(const invalid of [[point],[null,point],[point,{...point,lat:91}],Array(23).fill(point)])assert.equal(cleanPoints(invalid),null);
