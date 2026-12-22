import assert from 'node:assert/strict';
import { flushWrites, forget, hasPendingDraft, pendingWrites, sendWrite, stage, type ScheduleBody } from './driverOutbox';

const storage=new Map<string,string>();
const network={onLine:false};
Object.defineProperties(globalThis,{
  window:{value:new EventTarget()},
  navigator:{value:network,configurable:true},
  localStorage:{value:{
    get length(){return storage.size;},
    key:(index:number)=>Array.from(storage.keys())[index],
    getItem:(key:string)=>storage.get(key)??null,
    setItem:(key:string,value:string)=>storage.set(key,value),
    removeItem:(key:string)=>storage.delete(key),
  },configurable:true},
});
const schedule=(driver_id:string,date:string)=>stage({kind:'schedule',body:{driver_id,date} as ScheduleBody});
const draft=(notes:string,replaceStops=false)=>stage({kind:'draft',body:{
  driverId:'A',drivingDate:'2026-12-22',bookingId:'trip',status:'draft',notes,replaceStops,
}});
async function test(){
  const first=schedule('A','2026-12-22');
  assert.equal(schedule('A','2026-12-22').revision,first.revision);
  schedule('B','2026-12-22');
  assert.equal((await sendWrite(first)).state,'waiting');
  const keys:string[]=[];
  network.onLine=true;
  globalThis.fetch=async(_,options)=>{
    keys.push(new Headers(options?.headers).get('idempotency-key')!);
    if(keys.length===1)throw Error('response lost');
    return Response.json({ok:true,schedule:{id:'saved'}});
  };
  await flushWrites('A');
  assert.equal(pendingWrites('A')[0].attempts,1);
  schedule('A','2026-12-23');
  await flushWrites('A',true);
  assert.deepEqual(keys.slice(0,2),[first.revision,first.revision]);
  assert.equal(keys.length,3);
  assert.equal(pendingWrites('A').length,0);
  assert.equal(pendingWrites('B').length,1);

  const old=draft('removed',true);
  globalThis.fetch=async()=>{
    draft('new');
    return Response.json({ok:true,log:{id:'log'}});
  };
  assert.equal((await sendWrite(old)).state,'replaced');
  forget(old);
  assert.ok(hasPendingDraft('A','2026-12-22','trip'));
  assert.ok(!hasPendingDraft('A','2026-12-22','other'));
  let calls=0;
  globalThis.fetch=async(_,options)=>{
    calls++;
    const data=JSON.parse(String(options?.body));
    assert.deepEqual([data.status,data.notes,data.replaceStops],['draft','new',true]);
    return Response.json({error:'conflict'},{status:409});
  };
  await flushWrites('A',true);
  await flushWrites('A',true);
  assert.equal(calls,1);
  assert.equal(pendingWrites('A')[0].blocked,'conflict');
  globalThis.fetch=async()=>Response.json({ok:true,log:{id:'log'}});
  await sendWrite(pendingWrites('A')[0],true);
  assert.equal(pendingWrites('A').length,0);
}
test().catch(error=>{console.error(error);process.exitCode=1;});
