import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {supabaseAdmin} from '../lib/supabase/server';
import {POST} from '../app/api/internal/departures/route';

const now=Date.parse('2026-12-23T07:35:00+09:00');
Date.now=()=>now;
const trip={id:randomUUID(),version:1,driver_id:randomUUID(),org_id:'vip_limousine_korea',date:'2026-12-23',pickup_time:'09:00:00',
  origin_lat:37.5,origin_lng:127,dispatch_status:'published'};
const ticket=randomUUID();
const alarm={revision:randomUUID(),schedule_id:trip.id,driver_id:trip.driver_id,organization_id:trip.org_id,
  schedule_version:1,pickup_at:'2026-12-23T09:00:00+09:00',leave_at:new Date(now).toISOString(),attempts:0,
  start_point:{lat:37.6,lng:126.9},buffer_minutes:20,duration_minutes:65};
let row:any;
let delivered=0;
process.env.DRIVER_VAPID_PRIVATE_KEY='fixture';
process.env.DRIVER_VAPID_PUBLIC_KEY='fixture';
// No external network. An empty subscription list simulates an unavailable device.
Object.assign(supabaseAdmin,{from(table:string){
  let patch:any,remove=false;
  const filter:Record<string,unknown>={};
  return {
    update(values:any){patch=values;return this;},
    delete(){remove=true;return this;},
    eq(k:string,v:unknown){filter[k]=v;return this;},
    gt(){return this;},match(values:any){Object.assign(filter,values);return this;},
    order(){return this;},
    limit(){delivered++;return {data:[]};},
    select(fields:string){
      if(!patch)return this;
      if(row && row.ticket===filter.ticket && fields==='*'){
        Object.assign(row,patch);
        return {data:[{...row}]};
      }
      return {data:[]};
    },
    maybeSingle(){
      if(table==='schedules')return {data:Object.entries(filter).every(([k,v])=>trip[k as keyof typeof trip]===v)?trip:null};
      return {data:row};
    },
    then(resolve:(v:unknown)=>void){
      if(row?.revision===filter.revision){
        if(remove)row=null;
        else Object.assign(row,patch);
      }
      resolve({});
    },
  };
}});
const run=()=>POST(new Request('https://example.org',{method:'POST',body:JSON.stringify({ticket})}));
async function test(){
  row={...alarm,ticket,schedule_version:2};
  await run();assert.equal(row,null);
  trip.dispatch_status='cancelled';
  row={...alarm,ticket};
  await run();assert.equal(row,null);
  assert.equal(delivered,0);
  trip.dispatch_status='published';
  row={...alarm,ticket};
  await run();assert.equal(row.attempts,1);
  assert.equal((await run()).status,403);
  assert.equal(delivered,1);
  row.ticket=ticket;await run();
  row.ticket=ticket;await run();
  assert.equal(delivered,3);
  assert.equal(row.state,'failed');
  assert.equal(row.start_point,null);
}
test().catch(error=>{console.error(error);process.exitCode=1;});
