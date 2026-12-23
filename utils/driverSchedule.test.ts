import test from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { GET,POST } from '@/app/api/driver/schedules/route';
import { signCockpitSession } from '@/lib/auth/serverAuth';
import { supabaseAdmin as db } from '@/lib/supabase/server';
import { VIP_REAL_VEHICLES } from './vehicleData';
import { canEditDriverSchedule,driverView } from './driverSchedule';

test('driver registrations use the authenticated driver, live vehicle and shared transaction',async()=>{
  const from=db.from,rpc=db.rpc;
  const v=VIP_REAL_VEHICLES[0];
  const id='a0000000-0000-4000-8000-000000000001';
  const identity={role:'driver' as const,userId:'personal',driverId:id,driverName:'테스트기사',org:'vip_limousine_korea' as const};
  const payload={driver_id:id,driverName:'untrusted',vehicle_id:v.uuid,vehicle_plate:'invalid',date:'2026-12-25',end_date:'2026-12-26',
    pickup_time:'23:00',end_time:'01:00',customer_name:'테스트',origin_name:'시작',destination_name:'종료',
    origin_lat:37,origin_lng:127,destination_lat:36,destination_lng:128};
  const request=(body:object,device=false)=>new NextRequest('http://localhost/api/driver/schedules',{
    method:'POST',headers:{origin:'http://localhost','idempotency-key':'registration123',
      authorization:'Bearer '+signCockpitSession({...identity,reportDevice:device})},body:JSON.stringify(body)});
  let row:Record<string,unknown>|null=null,calls=0;
  let replay:unknown=null;
  db.from=((table:string)=>{
    if(table==='vehicles')return {select:()=>({eq:async()=>({data:[{id:v.uuid,organization_id:identity.org,plate:v.plate,model:v.model,status:'available'}]})})};
    const q={select:()=>q,eq:()=>q,maybeSingle:async()=>({data:table==='dispatch_requests'?replay:row})};
    return q;
  }) as unknown as typeof from;
  db.rpc=(async(name:string,args:{p_items:{row:Record<string,unknown>}[];p_fingerprint:string})=>{
    assert.equal(name,'commit_dispatch_batch');calls++;row=args.p_items[0].row;
    replay={request_payload:args.p_fingerprint,result:[row]};
    return {data:[row]};
  }) as unknown as typeof rpc;
  try{
    assert.equal((await GET(new NextRequest('http://localhost/api/driver/schedules'))).status,401);
    assert.equal((await POST(request(payload,true))).status,403);
    assert.equal((await POST(request({...payload,driver_id:'other'}))).status,403);
    assert.equal((await POST(request({...payload,vehicle_id:'unknown'}))).status,400);
    assert.equal((await POST(request({...payload,end_date:payload.date}))).status,400);
    assert.equal((await POST(request({...payload,waypoints:[{name:'잘못된 좌표',lat:null,lng:127}]}))).status,400);
    const res=await POST(request(payload));const {schedule:s,error}=await res.json();
    assert.equal(res.status,200,error);
    assert.equal(s.driver_id,id);assert.equal(s.driver_name,identity.driverName);
    assert.equal(s.vehicle_plate,v.plate);assert.equal(s.isAcknowledged,true);
    assert.ok(canEditDriverSchedule(s,id));assert.equal(canEditDriverSchedule(s,'other'),false);
    assert.equal(driverView({...s,previous_driver_phone:'private'}).previous_driver_phone,undefined);
    assert.equal((await POST(request(payload))).status,200);
    assert.equal((await POST(request({...payload,notes:'different'}))).status,409);
    assert.equal(calls,1);
    replay=null;
    const edit={...payload,id:s.id,version:s.version,notes:'수정',waypoints:[{name:'경유',lat:37.5,lng:127,address:'테스트 주소'}]};
    assert.equal((await POST(request({...edit,version:10}))).status,409);
    const original=Object.assign({},row as Record<string,unknown>|null);
    for(const patch of [{driver_id:'other'},{operation_status:'boarded'},{schedule_meta:{}},{status:'completed'}]){
      row={...original,...patch};
      assert.equal((await POST(request(edit))).status,403);
    }
    row=original;
    const edited=await POST(request(edit));
    assert.equal(edited.status,200);
    const updated=(await edited.json()).schedule;
    assert.equal(updated.version,2);
    assert.equal(updated.routeWaypoints[1].address,'테스트 주소');
    replay=null;
    const cleared=await POST(request({...edit,version:2,waypoints:[]}));
    assert.equal(cleared.status,200);
    assert.deepEqual((await cleared.json()).schedule.routeWaypoints,[]);
    assert.equal(calls,3);
  }finally{db.from=from;db.rpc=rpc;}
});
