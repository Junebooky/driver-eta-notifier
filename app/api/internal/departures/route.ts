import {privateJson,UUID,boundedBody} from '@/lib/driverReports/http';
import {supabaseAdmin as db} from '@/lib/supabase/server';
import {estimate,minute,pickup,plan} from '@/lib/departures/plan';
import {notifyDriver} from '@/lib/driverPush/server';

export const maxDuration=45;
const alarms=()=>db.from('driver_departures');
async function processAlarm(row:any){
  const owner={id:row.schedule_id,driver_id:row.driver_id,org_id:row.organization_id,version:row.schedule_version};
  const trip=await db.from('schedules').select('*').match(owner).maybeSingle();
  if(trip.error)return;
  const target=pickup(trip.data);
  if(!target || target.at!==Date.parse(row.pickup_at) || target.at<=Date.now()){
    await alarms().delete().eq('revision',row.revision);
    return;
  }
  const leave=Date.parse(row.leave_at);
  if(leave>Date.now()){
    const duration=await estimate(row.start_point,target.point,leave);
    const next=plan(target.at,row.buffer_minutes,duration || row.duration_minutes,Date.now(),leave);
    if(Date.parse(next.leave_at)>Date.now()){
      await alarms().update({...next,lease_until:null}).eq('revision',row.revision);
      return;
    }
  }
  const lock=await alarms().select('revision').eq('revision',row.revision).maybeSingle();
  if(!lock.data || Date.now()>=target.at)return;
  const accepted=await notifyDriver(row.organization_id,row.driver_id,{kind:'departure',booking:row.schedule_id,
    date:trip.data.date,ttl:Math.min(300,Math.max(1,Math.floor((target.at-Date.now())/1000)))});
  const retry=!accepted && row.attempts<2;
  await alarms().update({state:accepted?'sent':retry?'armed':'failed',attempts:row.attempts+1,lease_until:null,
    due_at:retry?new Date(Date.now()+minute).toISOString():null,start_point:retry?row.start_point:null,
    leave_at:new Date(Math.min(leave,Date.now())).toISOString()}).eq('revision',row.revision);
}
export async function POST(req:Request){
  let ticket;
  try{ticket=JSON.parse(new TextDecoder().decode(await boundedBody(req,128))).ticket;}catch{}
  if(!UUID.test(ticket))return privateJson({ok:false},403);
  // The cron job mints a single-use ticket, not a reusable service credential.
  const {data,error}=await alarms().update({ticket:null}).eq('ticket',ticket)
    .gt('lease_until',new Date().toISOString()).eq('state','armed').select('*');
  if(error || !data?.length)return privateJson({ok:false},403);
  await Promise.allSettled(data.map(processAlarm));
  return privateJson({ok:true});
}
