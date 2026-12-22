import assert from 'node:assert/strict';
import type { ScheduleItem } from '@/data/ferrariSchedules';
import { driverToday } from './hqDriverToday';
const org='vip_limousine_korea', day='2026-12-22';
const trip={id:'a',driver_id:'D',driver_name:'기사',date:day,pickup_time:'09:00',dispatch_status:'published',
  org_id:org,driver_registered:true,operation_status:'in_transit',updated_at:'2026-12-22T01:00:00Z'} as ScheduleItem;
const log={driver_id:'D',booking_id:'a',driving_date:day,status:'검토 대기',updated_at:'2026-12-22T02:00:00Z'};
const rows=driverToday([trip,{...trip,id:'b',status:'completed'},{...trip,id:'c',date:'2026-12-21',end_date:day},
  {...trip,org_id:'other'},{...trip,dispatch_status:'draft'},{...trip,driver_id:undefined},
  {...trip,status:'cancelled'},{...trip,date:'2026-12-21'},{...trip,service_mode:'vehicle_only'}],
  [log,{...log,booking_id:'b',status:'draft'},{...log,booking_id:'c',driver_id:'other'},
    {...log,booking_id:null},{...log,booking_id:'c',driving_date:'2026-12-21'}],day,org);
assert.equal(rows.length,3);
assert.equal(rows[0].operation,'운행 중');
assert.equal(rows[0].report,'제출 완료');
assert.equal(rows[0].updated,Date.parse(log.updated_at));
assert.equal(rows[1].operation,'운행 완료');
assert.equal(rows[1].report,'초안');
assert.equal(rows[2].report,'미제출');
assert.equal(rows[2].start,'전일 시작');
