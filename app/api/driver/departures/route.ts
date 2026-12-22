import {verifyServerAuth} from '@/lib/auth/serverAuth';
import {privateJson,sameOrigin,UUID,boundedBody} from '@/lib/driverReports/http';
import {supabaseAdmin as db} from '@/lib/supabase/server';
import {estimate,minute,pickup,plan,validPoint} from '@/lib/departures/plan';
import {publicKey,table} from '@/lib/driverPush/server';

const fields='schedule_id,schedule_version,pickup_at,buffer_minutes,duration_minutes,leave_at,state,start_point';
const fail=(error:string,status=400)=>privateJson({ok:false,error},status);
async function handle(req:Request){
  const auth=await verifyServerAuth(req,'driver');
  const s=auth.session;
  if(!auth.ok || !s?.driverId || s.role!=='driver' || s.reportDevice)return fail('기사 개인 계정이 필요합니다.',403);
  const owner={driver_id:s.driverId,organization_id:s.org};
  const alarms=()=>db.from('driver_departures');
  if(req.method==='GET'){
    const {data,error}=await alarms().select(fields).match(owner).gt('pickup_at',new Date().toISOString());
    return error?fail('알림 조회 실패',503):privateJson({ok:true,rows:data});
  }
  if(!req.headers.get('origin') || !sameOrigin(req))return fail('요청 주소를 확인해 주세요.',403);
  let body;
  try{body=JSON.parse(new TextDecoder().decode(await boundedBody(req,2048)));}catch{return fail('입력 오류');}
  const id=body?.id;
  if(!UUID.test(id))return fail('일정 번호 오류');
  if(req.method==='DELETE'){
    const {error}=await alarms().delete().match(owner).eq('schedule_id',id);
    return error?fail('알림 해제 실패',503):privateJson({ok:true});
  }
  if(!validPoint(body.start) || !Number.isInteger(body.buffer) || body.buffer<0 || body.buffer>90)return fail('출발지와 여유시간을 확인해 주세요.');
  const [trip,sub,recent]=await Promise.all([
    db.from('schedules').select('*').match({id,driver_id:s.driverId,org_id:s.org}).maybeSingle(),
    db.from(table).select('endpoint_hash').match({...owner,session_id:s.sessionId}).limit(1),
    alarms().select('updated_at').match(owner).eq('schedule_id',id).maybeSingle(),
  ]);
  if(trip.error || sub.error || recent.error)return fail('연결을 확인해 주세요.',503);
  const target=pickup(trip.data);
  if(!target || target.at<=Date.now() || trip.data.version!==body.version)return fail('픽업 위치와 최신 일정 및 운행 단계를 확인해 주세요.',409);
  if(!publicKey() || !sub.data?.length)return fail('프로필 설정에서 이 기기 운행 알림을 먼저 켜 주세요.');
  if(recent.data && Date.now()-Date.parse(recent.data.updated_at)<10000)return fail('잠시 후 다시 설정해 주세요.',429);
  const start={name:String(body.start.name || '출발지').slice(0,50),lat:body.start.lat,lng:body.start.lng};
  const arrival=target.at-body.buffer*minute;
  const first=await estimate(start,target.point,arrival-45*minute);
  if(!first)return fail('티맵 예측을 가져오지 못했습니다. 출발지와 픽업지를 확인해 주세요.',503);
  const second=await estimate(start,target.point,arrival-first*minute);
  const times=plan(target.at,body.buffer,second ?? first,Date.now());
  if(Date.parse(times.leave_at)<=Date.now())return fail('권장 출발 시각이 지났습니다. 지금 픽업지로 출발해 주세요.');
  const {data,error}=await alarms().upsert({...owner,schedule_id:id,schedule_version:trip.data.version,
    revision:crypto.randomUUID(),pickup_at:new Date(target.at).toISOString(),start_point:start,
    buffer_minutes:body.buffer,...times,state:'armed',ticket:null,lease_until:null,attempts:0,updated_at:new Date().toISOString()
  },{onConflict:'schedule_id'}).select(fields).single();
  return error?fail('알림 저장 실패',503):privateJson({ok:true,row:data});
}
export {handle as GET,handle as POST,handle as DELETE};
