import type { ScheduleItem } from '@/data/ferrariSchedules';
import { canonicalJson } from './retryableJsonMutation';

export interface DraftBody {
  driverId:string;
  drivingDate:string;
  bookingId?:string;
  status:'draft';
  replaceStops:boolean;
  [key:string]:unknown;
}
export type ScheduleBody = Omit<ScheduleItem,'id'> & {id?:string;driver_id:string};
type Work = {kind:'schedule';body:ScheduleBody} | {kind:'draft';body:DraftBody};
export type PendingWrite = Work & {
  key:string; revision:string; driver:string; created:number;
  attempts:number; next:number; blocked?:string;
};
export type Outcome = {state:'saved';schedule?:ScheduleItem;logId?:string}
  | {state:'waiting'|'blocked'|'replaced';message?:string};
export const QUEUE_CHANGED='cockpit:pending-writes';
const prefix=(driver:string)=>'cockpit:write:v1:'+encodeURIComponent(driver)+':';
export const draftKey=(driver:string,date:string,booking?:string)=>prefix(driver)+'draft:'+date+':'+(booking||'daily');
const running=new Map<string,Promise<Outcome>>();
const changed=()=>{if(typeof window!=='undefined')queueMicrotask(()=>window.dispatchEvent(new Event(QUEUE_CHANGED)));};

function read(key:string):PendingWrite|undefined {
  const raw=localStorage.getItem(key);
  if(!raw)return;
  const item=JSON.parse(raw) as PendingWrite;
  if(item.key!==key || !item.driver || !key.startsWith(prefix(item.driver)) || !item.revision)return;
  if(item.kind==='schedule' && item.body.driver_id===item.driver)return item;
  if(item.kind==='draft' && item.body.driverId===item.driver && item.body.status==='draft' &&
    key===draftKey(item.driver,item.body.drivingDate,item.body.bookingId))return item;
}
export function pendingWrites(driver:string) {
  const items:PendingWrite[]=[];
  if(!driver)return items;
  for(let i=0;i<localStorage.length;i++){
    const key=localStorage.key(i);
    if(key?.startsWith(prefix(driver))){
      try{const item=read(key);if(item)items.push(item);}catch{/* Leave malformed records untouched. */}
    }
  }
  return items.sort((a,b)=>a.created-b.created);
}
function store(item:PendingWrite){
  localStorage.setItem(item.key,JSON.stringify(item));
  changed();
  return item;
}
export function stage(work:Work):PendingWrite {
  const driver=work.kind==='schedule'?work.body.driver_id:work.body.driverId;
  if(!driver || driver==='unlinked')throw Error('기사 계정을 확인해 주세요.');
  const revision=crypto.randomUUID();
  let key=prefix(driver)+'schedule:'+revision;
  if(work.kind==='schedule'){
    const same=pendingWrites(driver).find(i=>i.kind==='schedule' && canonicalJson(i.body)===canonicalJson(work.body));
    if(same)return same;
  }else{
    key=draftKey(driver,work.body.drivingDate,work.body.bookingId);
    const previous=read(key);
    // Once a stop has been removed, later edits must retain replacement semantics.
    if(previous?.kind==='draft' && previous.body.replaceStops)work={...work,body:{...work.body,replaceStops:true}};
  }
  return store({...work,key,driver,revision,created:Date.now(),attempts:0,next:0});
}
export function forget(item:PendingWrite) {
  if(read(item.key)?.revision===item.revision){localStorage.removeItem(item.key);changed();}
}
export function hasPendingDraft(driver:string,date:string,booking?:string){
  try{return !!read(draftKey(driver,date,booking));}catch{return false;}
}
async function deliver(item:PendingWrite,manual:boolean):Promise<Outcome>{
  const current=read(item.key);
  if(current?.revision!==item.revision)return {state:'replaced'};
  if(!manual && current.blocked)return {state:'blocked',message:current.blocked};
  if(navigator.onLine===false || (!manual && current.next>Date.now()))return {state:'waiting'};
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),15000);
  let blocked='';
  try{
    const response=await fetch(item.kind==='schedule'?'/api/driver/schedules':'/api/driving-logs',{
      method:'POST',credentials:'include',signal:controller.signal,
      headers:{'Content-Type':'application/json','Idempotency-Key':item.revision,'X-Driver-Queue':'1'},
      body:JSON.stringify(item.kind==='draft'?{...item.body,queuedAt:item.created}:item.body),
    });
    const data=await response.json().catch(()=>null);
    if(read(item.key)?.revision!==item.revision)return {state:'replaced'};
    if(response.ok && data?.ok && (item.kind==='schedule'?data.schedule?.id:data.log?.id)){
      forget(item);
      if(item.kind==='schedule')window.dispatchEvent(new Event('vip_hq_schedules_updated'));
      return {state:'saved',schedule:data.schedule,logId:data.log?.id};
    }
    if(response.status>=400 && response.status<500 && ![401,408,429].includes(response.status)){
      blocked=typeof data?.error==='string'?data.error.slice(0,180):'입력 내용을 확인해 주세요.';
    }
  }catch{/* A lost response is ambiguous. Retry the same revision. */}
  finally{clearTimeout(timer);}
  if(read(item.key)?.revision!==item.revision)return {state:'replaced'};
  const attempts=current.attempts+1;
  store({...current,attempts,next:Date.now()+Math.min(300000,3000*2**Math.min(attempts-1,7)),blocked});
  return blocked?{state:'blocked',message:blocked}:{state:'waiting'};
}
export function sendWrite(item:PendingWrite,manual=false):Promise<Outcome>{
  const previous=running.get(item.key);
  const run=async():Promise<Outcome>=>navigator.locks
    ? await navigator.locks.request(item.key,()=>deliver(item,manual))
    : deliver(item,manual);
  const task=(previous?previous.catch(()=>undefined).then(run):run()).finally(()=>{
    if(running.get(item.key)===task)running.delete(item.key);
  });
  running.set(item.key,task);
  return task;
}
export async function flushWrites(driver:string,immediate=false){
  for(const item of pendingWrites(driver)){
    if(navigator.onLine===false)break;
    if(!item.blocked && !running.has(item.key) && (immediate || item.next<=Date.now()))await sendWrite(item,immediate);
  }
}
export async function settleDraft(driver:string,date:string,booking?:string){
  const key=draftKey(driver,date,booking);
  await running.get(key);
  return read(key);
}
