import assert from 'node:assert/strict';
import type { ScheduleItem } from '../data/ferrariSchedules';
import { copyTrip, canCopyTrip, repeatDates } from './scheduleRepeat';

const source = {id:'original',driver_id:'me',driver_registered:true,dispatch_status:'published',
  intake_source:'manual',status:'completed',date:'2026-12-31',end_date:'2027-01-01',
  pickup_time:'23:20',end_time:'01:05',version:8,operation_status:'completed',vehicle_id:'van'} as ScheduleItem;
assert.ok(canCopyTrip(source,'me'));
assert.ok(!canCopyTrip(source,'other'));
assert.ok(!canCopyTrip({...source,driver_registered:false},'me'));
assert.ok(!canCopyTrip({...source,status:'cancelled'},'me'));
const copy=copyTrip(source,'2027-02-01');
assert.equal(copy.date,'2027-02-02');
assert.equal(copy.end_date,'2027-02-03');
assert.equal(copy.id,'');
assert.equal(copy.version,undefined);
assert.equal(copy.operation_status,undefined);
assert.equal(copy.vehicle_id,'van');
assert.equal(source.id,'original');
assert.deepEqual(repeatDates('2028-02-28','2028-02-29',1,2)[1],{date:'2028-02-29',end_date:'2028-03-01'});
assert.equal(repeatDates(source.date,source.end_date!,7,3)[2].date,'2027-01-14');
assert.equal(repeatDates(source.date,'',0,3).length,1);
assert.throws(()=>repeatDates(source.date,'',7,15));
