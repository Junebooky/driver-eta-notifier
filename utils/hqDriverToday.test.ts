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

const at=(hhmm:string)=>Date.parse(day+'T'+hhmm+':00+09:00');
const ready={...trip,operation_status:'ready' as const,end_time:'11:00'};
const done={...trip,status:'completed' as const};
assert.equal(driverToday([ready],[],day,org,at('09:14'))[0].notice,'');
assert.match(driverToday([ready],[],day,org,at('09:15'))[0].notice,/픽업/);
assert.equal(driverToday([trip],[],day,org,at('09:15'))[0].notice,'');
assert.match(driverToday([ready],[],day,org,at('11:15'))[0].notice,/종료/);
assert.equal(driverToday([{...trip,end_date:'2026-12-23',end_time:'01:00'}],[],day,org,at('23:45'))[0].notice,'');
assert.match(driverToday([done],[],day,org)[0].notice,/미제출/);
assert.match(driverToday([done],[{...log,booking_id:null}],day,org)[0].notice,/연결 확인/);
assert.match(rows[1].notice,/초안/);
for(const status of ['반려','보완 필요']){
  assert.ok(driverToday([done],[{...log,status}],day,org)[0].notice.includes(status));
}
for(const status of ['검토 대기','검토 중','승인 완료']){
  assert.equal(driverToday([done],[{...log,status}],day,org)[0].notice,'');
}

const expense={...log,expense_date:day,status:'검수 대기'};
const [pending]=driverToday([done],[{...log,status:'검토 중'}],day,org,at('12:00'),[
  expense,{...expense,status:'승인 완료'},{...expense,booking_id:null},{...expense,driver_id:'other'},
  {...expense,expense_date:'2026-12-21'},{...expense,status:'draft'},{...expense,booking_id:'other'},
]);
assert.equal(pending.report,'검토 중');
assert.equal(pending.expenseStatus,'2건 · 검수 대기 1건');
assert.equal(pending.expensePending,true);
const [rejected]=driverToday([done],[log],day,org,at('12:00'),[{...expense,status:'반려'}]);
assert.equal(rejected.notice,'경비 확인 필요');
assert.equal(driverToday([done],[log],day,org,at('12:00'),null)[0].expenseStatus,'조회 실패');
