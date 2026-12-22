import { fetchTmapPredictionSlot, type LocationPoint } from './tmap';

export const minute=60000;
export const validPoint=(p?:LocationPoint)=>!!p && Number.isFinite(p.lat) && Number.isFinite(p.lng)
  && p.lat>=33 && p.lat<=39 && p.lng>=124 && p.lng<=132;

export function pickup(row:any){
  if(!row || row.dispatch_status!=='published' || ['completed','cancelled','deleted'].includes(row.status)
    || (row.operation_status && row.operation_status!=='ready') || row.schedule_meta?.serviceMode==='vehicle_only')return;
  const first=row.schedule_meta?.routeWaypoints?.[0];
  const point={name:'픽업지',lat:first?.lat ?? row.origin_lat,lng:first?.lng ?? row.origin_lng};
  const at=Date.parse(row.date+'T'+row.pickup_time?.slice(0,5)+':00+09:00');
  if(validPoint(point) && Number.isFinite(at))return {point,at};
}

// Recheck 45 and 15 minutes before departure. Never push a previously advised time later.
export function plan(at:number,buffer:number,duration:number,now:number,previous?:number){
  const leave=Math.min(previous ?? Infinity,at-(duration+buffer)*minute);
  const due=[leave-45*minute,leave-15*minute,leave].find(t=>t>now) ?? now;
  return {leave_at:new Date(leave).toISOString(),due_at:new Date(due).toISOString(),duration_minutes:duration};
}
export async function estimate(start:LocationPoint,end:LocationPoint,time:number){
  const key=process.env.TMAP_API_KEY;
  if(!key || !validPoint(start) || !validPoint(end))return null;
  const slot=await fetchTmapPredictionSlot({...start,name:'출발지'},end,[],new Date(Math.max(Date.now()+minute,time)),key);
  return slot.ok && slot.durationMinutes ? slot.durationMinutes : null;
}
