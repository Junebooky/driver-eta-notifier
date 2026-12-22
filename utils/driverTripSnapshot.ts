import type { ScheduleItem } from '@/data/ferrariSchedules';

// Keep passenger itineraries in the authenticated document only, never in the service worker.
type Snapshot={rows:ScheduleItem[];at:number;day?:string};
let snapshot:Snapshot|undefined;
let owner='';
let revision=0;
export function clearTrips(){
  owner='';
  snapshot=undefined;
  revision++;
}
export function currentTrips(driver:string,day?:string){
  if(!driver || owner!==driver || !snapshot || (day && snapshot.day && snapshot.day!==day))return;
  return {...snapshot,rows:day?snapshot.rows.filter(row=>row.date===day):snapshot.rows};
}
export function updateCachedTrip(driver:string,item:ScheduleItem){
  if(owner!==driver || item.driver_id!==driver || !snapshot)return;
  revision++;
  const rows=snapshot.rows.filter(t=>t.id!==item.id);
  if(!snapshot.day || snapshot.day===item.date)rows.push(item);
  snapshot={...snapshot,rows:rows.sort((a,b)=>a.date.localeCompare(b.date) || a.pickup_time.localeCompare(b.pickup_time))};
}
export async function loadDriverTrips(driver:string,day?:string){
  if(!driver)return;
  if(owner!==driver){clearTrips();owner=driver;}
  const start=++revision;
  const fallback=()=>{
    const cached=currentTrips(driver,day);
    return cached && {...cached,stale:true};
  };
  if(navigator.onLine===false)return fallback();
  const timer=new AbortController();
  const timeout=setTimeout(()=>timer.abort(),6500);
  try{
    const response=await fetch(day?'/api/schedules?date='+day:'/api/schedules?include_cancelled=1',
      {cache:'no-store',signal:timer.signal});
    if(owner!==driver)return;
    if(response.status===401 || response.status===403){clearTrips();return;}
    if(!response.ok)return fallback();
    const data=await response.json();
    if(owner!==driver)return;
    if(!Array.isArray(data.schedules))return fallback();
    if(start!==revision)return fallback();
    const rows:ScheduleItem[]=data.schedules.filter((t:ScheduleItem)=>t.driver_id===driver && (!day || t.date===day));
    const at=Date.now();
    // A home refresh must not discard other dates or renew their freshness timestamp.
    if(day && snapshot && !snapshot.day){
      const retained=snapshot.rows.filter(t=>t.date!==day && !rows.some(row=>row.id===t.id));
      snapshot={...snapshot,rows:[...retained,...rows]};
    }else snapshot={rows,at,day};
    return {rows,at,day,stale:false};
  }catch{return fallback();}
  finally{clearTimeout(timeout);}
}
export function asOf(at:number){
  return new Date(at).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
}
