import assert from 'node:assert/strict';
import {minute,pickup,plan,estimate} from '../lib/departures/plan';
import {POST} from '../app/api/internal/departures/route';
const trip={date:'2026-12-23',pickup_time:'09:00:00',dispatch_status:'published',origin_lat:37,origin_lng:127};
const at=Date.parse('2026-12-23T09:00:00+09:00');
assert.equal(pickup(trip)?.at,at);
for(const patch of [{dispatch_status:'cancelled'},{operation_status:'boarded'},{status:'completed'},{origin_lat:null},{pickup_time:null},{schedule_meta:{serviceMode:'vehicle_only'}}]){
  assert.equal(pickup({...trip,...patch}),undefined);
}
const leave=at-85*minute;
const initial=plan(at,20,65,at-180*minute);
assert.equal(initial.leave_at,'2026-12-22T22:35:00.000Z');
assert.equal(Date.parse(initial.due_at),leave-45*minute);
assert.equal(Date.parse(plan(at,20,40,leave-45*minute,leave).due_at),leave-15*minute);
assert.equal(Date.parse(plan(at,20,40,leave-15*minute,leave).leave_at),leave);
assert.equal(Date.parse(plan(at,20,80,leave-45*minute,leave).leave_at),leave-15*minute);
assert.equal(Date.parse(plan(at,20,90,leave-15*minute,leave).due_at),leave-15*minute);
const midnight=pickup({...trip,pickup_time:'00:15:00'})!;
assert.equal(plan(midnight.at,20,65,0).leave_at,'2026-12-22T13:50:00.000Z');
async function check(){
  assert.equal((await POST(new Request('https://example.org',{method:'POST',body:'{}'}))).status,403);
  process.env.TMAP_API_KEY='test';
  const start={name:'출발',lat:37.55,lng:126.97};
  const end=pickup(trip)!.point;
  let request:any;
  globalThis.fetch=async(_,options)=>{
    request=JSON.parse(String(options?.body)).routesInfo;
    return Response.json({features:[{properties:{totalTime:3900}}]});
  };
  assert.equal(await estimate(start,end,at),65);
  assert.equal(request.departure.lat,'37.55');
  assert.equal(request.destination.lon,'127');
  globalThis.fetch=async()=>Response.json({},{status:500});
  assert.equal(await estimate(start,end,at),null);
}
check().catch(e=>{console.error(e);process.exitCode=1;});
