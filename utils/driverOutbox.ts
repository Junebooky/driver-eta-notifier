import type { ScheduleItem } from '@/data/ferrariSchedules';
import { applyPhase, phases, transitions, type OperationBody } from './driverOperations';
import { currentTrips, updateCachedTrip } from './driverTripSnapshot';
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
type Work = {kind:'operation';body:OperationBody} | {kind:'schedule';body:ScheduleBody} | {kind:'draft';body:DraftBody};
export type PendingWrite = Work & {
  key:string; revision:string; driver:string; created:number;
  attempts:number; next:number; blocked?:string; offline?:boolean;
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
  if(item.kind==='operation' && item.body.driverId===item.driver && item.body.scheduleId &&
    transitions[item.body.from]?.includes(item.body.status))return item;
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
  // Keep each trip in stage order even when two taps have identical timestamps.
  const sorted=items.sort((a,b)=>a.created-b.created);
  const queues=new Map<string,OperationWrite[]>();
  for(const item of sorted){
    if(item.kind!=='operation')continue;
    const key=item.body.scheduleId;
    const list=queues.get(key) || [];
    list.push(item);
    list.sort((a,b)=>phases.indexOf(a.body.status)-phases.indexOf(b.body.status));
    queues.set(key,list);
  }
  return sorted.map(item=>item.kind==='operation'?queues.get(item.body.scheduleId)!.shift()!:item);
}
export type OperationWrite=Extract<PendingWrite,{kind:'operation'}>;
export function operations(driver:string,scheduleId:string){
  return pendingWrites(driver).filter((i):i is OperationWrite=>i.kind==='operation' && i.body.scheduleId===scheduleId);
}
export function cancelChain(item:PendingWrite){
  if(item.kind==='operation'){
    for(const op of operations(item.driver,item.body.scheduleId))forget(op);
    window.dispatchEvent(new Event('vip_hq_schedules_updated'));
  }else forget(item);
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
  }else if(work.kind==='operation'){
    const body=work.body;
    const chain=operations(driver,body.scheduleId);
    if(chain.some(i=>i.blocked || i.body.version!==body.version))throw Error('전송 대기 내역을 먼저 확인해 주세요.');
    const same=chain.find(i=>i.body.status===body.status);
    if(same)return same;
    if(!transitions[body.from]?.includes(body.status) || (chain.length && chain.at(-1)?.body.status!==body.from))
      throw Error('현재 운행 단계를 확인해 주세요.');
    key=prefix(driver)+'operation:'+body.scheduleId+':'+body.status;
  }else{
    key=draftKey(driver,work.body.drivingDate,work.body.bookingId);
    const previous=read(key);
    // Once a stop has been removed, later edits must retain replacement semantics.
    if(previous?.kind==='draft' && previous.body.replaceStops)work={...work,body:{...work.body,replaceStops:true}};
  }
  return store({...work,key,driver,revision,created:Date.now(),attempts:0,next:0,offline:navigator.onLine===false});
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
  // Even a manual retry must never bypass an earlier offline tap.
  if(item.kind==='operation' && operations(item.driver,item.body.scheduleId)[0]?.revision!==item.revision)
    return {state:'waiting'};
  if(!manual && current.blocked)return {state:'blocked',message:current.blocked};
  if(navigator.onLine===false || (!manual && current.next>Date.now()))return {state:'waiting'};
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),15000);
  let blocked='';
  try{
    const response=await fetch(item.kind==='operation'?'/api/schedules/operation-status':item.kind==='schedule'?'/api/driver/schedules':'/api/driving-logs',{
      method:'POST',credentials:'include',signal:controller.signal,
      headers:{'Content-Type':'application/json','Idempotency-Key':item.revision,'X-Driver-Queue':'1'},
      body:JSON.stringify(item.kind==='operation'
        ? {...item.body,queuedAt:item.created,superseded:operations(item.driver,item.body.scheduleId).length>1}
        : item.kind==='draft'?{...item.body,queuedAt:item.created}:item.body),
    });
    const data=await response.json().catch(()=>null);
    if(read(item.key)?.revision!==item.revision)return {state:'replaced'};
    if(response.ok && data?.ok && (item.kind==='operation'
      ? data.scheduleId===item.body.scheduleId && data.operationStatus===item.body.status
      : item.kind==='schedule'?data.schedule?.id:data.log?.id)){
      if(item.kind==='operation'){
        const body=item.body;
        const row=currentTrips(item.driver)?.rows.find(t=>t.id===body.scheduleId);
        if(row)updateCachedTrip(item.driver,applyPhase(row,body));
      }
      if(item.kind==='schedule')updateCachedTrip(item.driver,data.schedule);
      forget(item);
      if(item.kind!=='draft')window.dispatchEvent(new Event('vip_hq_schedules_updated'));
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
  const lock=item.kind==='operation'?prefix(item.driver)+'trip:'+item.body.scheduleId:item.key;
  const previous=running.get(lock);
  const run=async():Promise<Outcome>=>navigator.locks
    ? await navigator.locks.request(lock,()=>deliver(item,manual))
    : deliver(item,manual);
  const task=(previous?previous.catch(()=>undefined).then(run):run()).finally(()=>{
    if(running.get(lock)===task)running.delete(lock);
  });
  running.set(lock,task);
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
