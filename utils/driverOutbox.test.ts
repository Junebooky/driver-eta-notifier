import { loadDriverTrips,currentTrips,clearTrips } from './driverTripSnapshot';
import { cancelChain } from './driverOutbox';
import type { Phase } from './driverOperations';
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
  const day='2026-12-23';
  const trip={id:'t',driver_id:'A',version:1,date:day,pickup_time:'10:00',operation_status:'ready'};
  globalThis.fetch=async()=>Response.json({schedules:[trip,{...trip,id:'foreign',driver_id:'B'}]});
  assert.equal((await loadDriverTrips('A',day))?.rows.length,1);
  network.onLine=false;
  assert.equal((await loadDriverTrips('A'))?.stale,true);
  assert.equal(currentTrips('A',day)?.rows[0].id,'t');
  assert.equal(currentTrips('B'),undefined);
  assert.equal(currentTrips('A','2026-12-24'),undefined);
  const tap=(from:Phase,status:Phase,scheduleId='t')=>stage({kind:'operation',body:{
    driverId:'A',scheduleId,version:1,date:day,pickup:'10:00',from,status,
  }});
  const arrival=tap('ready','arrived_pickup');
  assert.equal(tap('ready','arrived_pickup').revision,arrival.revision);
  const boarded=tap('arrived_pickup','boarded');
  tap('boarded','in_transit');
  tap('in_transit','completed');
  assert.throws(()=>tap('completed','ready'));
  assert.equal((await sendWrite(arrival)).state,'waiting');
  const sent:string[]=[];
  globalThis.fetch=async(_,opts)=>{
    const body=JSON.parse(String(opts?.body));
    sent.push(body.status);
    if(sent.length===1)throw Error('lost');
    return Response.json({ok:true,scheduleId:body.scheduleId,operationStatus:body.status});
  };
  network.onLine=true;
  await flushWrites('A',true);
  assert.deepEqual(sent,['arrived_pickup']);
  assert.equal((await sendWrite(boarded,true)).state,'waiting');
  await flushWrites('A',true);
  assert.deepEqual(sent,['arrived_pickup','arrived_pickup','boarded','in_transit','completed']);
  assert.equal(currentTrips('A')?.rows[0].status,'completed');
  assert.equal(pendingWrites('A').length,0);
  assert.equal(pendingWrites('B').length,1);
  const conflict=tap('ready','arrived_pickup','changed');
  tap('arrived_pickup','boarded','changed');
  tap('ready','in_transit','independent');
  globalThis.fetch=async(_,opts)=>{
    const b=JSON.parse(String(opts?.body));
    if(b.scheduleId==='changed')return Response.json({error:'version'},{status:409});
    return Response.json({ok:true,scheduleId:b.scheduleId,operationStatus:b.status});
  };
  await flushWrites('A',true);
  assert.equal(pendingWrites('A').length,2);
  assert.equal(pendingWrites('A')[0].blocked,'version');
  assert.equal(pendingWrites('A')[1].attempts,0);
  cancelChain(conflict);
  assert.equal(pendingWrites('A').length,0);
  globalThis.fetch=async()=>Response.json({},{status:401});
  assert.equal(await loadDriverTrips('A'),undefined);
  assert.equal(currentTrips('A'),undefined);
  clearTrips();
}
test().catch(error=>{console.error(error);process.exitCode=1;});
