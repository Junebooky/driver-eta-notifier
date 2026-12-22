import type { ScheduleItem } from '@/data/ferrariSchedules';

type Log = {
  driver_id:string; booking_id:string|null; driving_date:string; status:string; updated_at:string;
};
const states = {ready:'운행 준비',arrived_pickup:'픽업지 도착',boarded:'승객 탑승',in_transit:'운행 중',completed:'운행 완료'};
const submitted = new Set(['검토 대기','검토 중','승인 완료']);

const graceMs=15*60*1000;

function overdue(day:string,time:string|undefined,now:number){
  if(!time || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time.slice(0,5)))return false;
  return now>=Date.parse(day+'T'+time.slice(0,5)+':00+09:00')+graceMs;
}

// One actionable notice per schedule. A server status cannot prove a driver was late.
function notice(t:ScheduleItem,state:string,report:string,now:number){
  if(report==='반려' || report==='보완 필요')return '운행일지 '+report;
  if(state==='completed'){
    if(report==='미제출')return '운행 완료 · 일지 미제출';
    if(report==='초안')return '운행 완료 · 일지 초안';
    if(report==='연결 확인')return '운행 완료 · 일지 연결 확인';
    return '';
  }
  if(overdue(t.end_date || t.date,t.end_time,now))return '종료 예정 15분 경과 · 상태 확인';
  if(state==='ready' && overdue(t.date,t.pickup_time,now))return '픽업 예정 15분 경과 · 상태 확인';
  return '';
}

export function driverToday(trips:ScheduleItem[], logs:Log[], day:string, org:string, now=Date.now()){
  const unlinked=new Set(logs.filter(l=>l.driving_date===day && !l.booking_id && submitted.has(l.status)).map(l=>l.driver_id));
  const byBooking = new Map<string,Log>();
  for(const log of logs){
    if(log.driving_date!==day || !log.booking_id)continue;
    const key=log.driver_id+'/'+log.booking_id;
    const old=byBooking.get(key);
    if(!old || Date.parse(old.updated_at)<Date.parse(log.updated_at))byBooking.set(key,log);
  }
  return trips.flatMap(t=>{
    if(t.org_id!==org || !t.driver_id || t.dispatch_status!=='published' || t.service_mode==='vehicle_only' ||
      t.status==='cancelled' || t.date>day || (t.end_date || t.date)<day)return [];
    const log=byBooking.get(t.driver_id+'/'+t.id);
    const state=t.status==='completed'?'completed':t.operation_status || 'ready';
    const report=!log?(state==='completed' && unlinked.has(t.driver_id)?'연결 확인':'미제출')
      :log.status==='draft'?'초안':submitted.has(log.status)?'제출 완료':log.status;
    const latest=Math.max(...[t.updated_at,t.operation_updated_at,t.last_ack_at,log?.updated_at]
      .map(s=>Date.parse(s || '')).filter(Number.isFinite));
    return [{
      id:t.id,driver:t.driver_id,name:t.driver_name || '이름 미등록',plate:t.vehicle_plate || t.vehicle_no,
      customer:t.customer_name || '고객사 미등록',direct:!!t.driver_registered,
      start:t.date===day?t.pickup_time.slice(0,5):'전일 시작',end:t.end_time?.slice(0,5),
      nextDay:!!t.end_date && t.end_date>day,
      state,operation:states[state] || '확인 필요',
      report,notice:notice(t,state,report,now),
      updated:Number.isFinite(latest)?latest:null,
    }];
  }).sort((a,b)=>a.name.localeCompare(b.name,'ko') || a.driver.localeCompare(b.driver) || a.start.localeCompare(b.start));
}
export type DriverTodayRow = ReturnType<typeof driverToday>[number];
