import assert from 'node:assert/strict';
import type { ScheduleItem } from '@/data/ferrariSchedules';
import { driverItinerary, driverStops, maxDriverStops } from './driverWaypoints';
import { canCopyTrip, copyTrip } from './scheduleRepeat';
import { getEventRouteLegs, scheduleToEventRoute } from './driverEventFavorites';
import { mapScheduleItemToHqBooking } from './dispatchConflictDetector';

const base = {
  id:'original', driver_id:'me', driver_registered:true, intake_source:'manual', dispatch_status:'published',
  status:'confirmed', date:'2026-12-31', pickup_time:'09:00:00', end_time:'18:00',
  origin_name:'호텔',origin_address:'서울 1',origin_lat:37,origin_lng:127,
  destination_name:'호텔',destination_address:'서울 1',destination_lat:37,destination_lng:127,
} as ScheduleItem;
const a={name:'행사장',address:'서울 2',lat:37.5,lng:127.2};
const b={name:'주차장',address:'서울 3',lat:37.6,lng:127.3};
const item={...base,routeWaypoints:driverItinerary(base,[a,b,a])};
assert.ok(canCopyTrip(item,'me'));
assert.ok(!canCopyTrip(item,'other'));
assert.deepEqual(mapScheduleItemToHqBooking(item,0).routeWaypoints,item.routeWaypoints);
const legs=getEventRouteLegs(scheduleToEventRoute(item));
assert.deepEqual(legs.map(l=>l.destination.name),['행사장','주차장','행사장','호텔']);
assert.ok(legs.every(l=>l.ready));
const copy=copyTrip(item,base.date);
assert.equal(copy.id,'');
assert.deepEqual(driverItinerary(copy,driverStops(copy)),item.routeWaypoints);
assert.deepEqual(driverStops({...base,adminWaypoints:copy.waypoints}),driverStops(item));
assert.deepEqual(driverItinerary(item,[]),[]);
assert.equal(driverItinerary(item,undefined),undefined);
for(const invalid of [null,{},[null],[{...b,name:' '}],[{...a,lng:181}],[{...a,lat:NaN}],Array(maxDriverStops+1).fill(a)]){
  assert.throws(()=>driverItinerary(base,invalid));
}
