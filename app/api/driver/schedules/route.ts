import { sameOrigin } from '@/lib/driverReports/http';
import { NextRequest, NextResponse } from 'next/server';
import { verifyServerAuth } from '@/lib/auth/serverAuth';
import { dispatchRequestContext } from '@/lib/dispatch/requestContext';
import { upsertServerDispatchSchedule } from '@/lib/dispatch/scheduleServerStore';
import { readFleetRegistry } from '@/lib/fleet/registryStore';
import { mergeFleetRegistry } from '@/utils/fleetVehicleRegistry';
import { driverItinerary } from '@/utils/driverWaypoints';
import { driverView } from '@/utils/driverSchedule';

const fail = (error:string, status=400) => NextResponse.json({ok:false,error},{status});
async function vehicles() {
  return mergeFleetRegistry(await readFleetRegistry())
    .filter(v=>v.uuid && v.status !== '정비 중')
    .map(({uuid,plate,model})=>({uuid,plate,model}));
}
async function authenticate(req:NextRequest) {
  const auth=await verifyServerAuth(req,'driver');
  const s=auth.session;
  if (!auth.ok || s?.role!=='driver' || !s.driverId || !s.driverName || s.reportDevice)
    return fail('기사 개인 계정으로 로그인해 주세요.',auth.ok?403:auth.statusCode);
  return {...s,driverId:s.driverId,driverName:s.driverName};
}
export async function GET(req:NextRequest) {
  const identity=await authenticate(req);
  if (identity instanceof Response) return identity;
  try {
    return NextResponse.json({vehicles:await vehicles()},{headers:{'Cache-Control':'private, no-store'}});
  } catch { return fail('차량 목록을 불러오지 못했습니다.',503); }
}
export async function POST(req:NextRequest) {
  if(!req.headers.get('origin') || !sameOrigin(req)) return fail('요청 주소를 확인해 주세요.',403);
  const s=await authenticate(req);
  if(s instanceof Response) return s;
  const b=await req.json().catch(()=>null);
  if(!b || b.driver_id!==s.driverId) return fail('기사 계정이 변경되었습니다. 다시 열어 주세요.',403);
  const ctx=dispatchRequestContext(req,s,b);
  if(!ctx) return fail('저장 요청 번호가 필요합니다.');
  if(b.id!==undefined && (typeof b.id!=='string'|| !/^[a-f0-9-]{36}$/i.test(b.id) || !Number.isInteger(b.version) || b.version<1))
    return fail('수정할 일정과 버전을 확인해 주세요.');
  const valid=(value:unknown,max:number)=>typeof value==='string' && value.trim().length>0 && value.length<=max;
  if(!valid(b.date,10)||!valid(b.end_date,10)||!valid(b.pickup_time,8)||!valid(b.end_time,8)
    ||!valid(b.origin_name,200)||!valid(b.destination_name,200)||!valid(b.customer_name,160)
    ||['origin_address','destination_address','passenger','flight','notes'].some(k=>b[k]!=null && (typeof b[k]!=='string'||b[k].length>2000)))
    return fail('일정, 고객사와 경로를 확인해 주세요.');
  for(const p of ['origin','destination']){
    const lat=b[p+'_lat'],lng=b[p+'_lng'];
    if(!Number.isFinite(lat)||!Number.isFinite(lng)||Math.abs(lat)>90||Math.abs(lng)>180||(!lat&&!lng))
      return fail('출발지와 도착지를 검색해 선택해 주세요.');
  }
  let routeWaypoints;
  try {
    routeWaypoints=driverItinerary(b,b.waypoints);
  } catch {
    return fail('경유지 이름과 위치를 확인해 주세요.');
  }
  try {
    const vehicle=(await vehicles()).find(v=>v.uuid===b.vehicle_id);
    if(!vehicle) return fail('운행 가능한 등록 차량을 선택해 주세요.');
    const result=await upsertServerDispatchSchedule({
      scheduleId:b.id,expectedVersion:b.id?b.version:undefined, selfRegistration:true,
      driverId:s.driverId,driverName:s.driverName,vehicleId:vehicle.uuid,vehiclePlate:vehicle.plate,
      vehicleModel:vehicle.model,vehicleNo:vehicle.plate,serviceMode:'with_driver',
      dispatchStatus:'published',intakeSource:'manual',publishedBy:'기사 직접 등록',
      date:b.date,endDate:b.end_date,pickupTime:b.pickup_time,endTime:b.end_time,
      routeWaypoints,
      origin:b.origin_name,originAddress:b.origin_address,originLat:b.origin_lat,originLng:b.origin_lng,
      destination:b.destination_name,destinationAddress:b.destination_address,destinationLat:b.destination_lat,destinationLng:b.destination_lng,
      customerName:b.customer_name,passengerName:b.passenger,flightNumber:b.flight,notes:b.notes,
    },ctx.requestId,ctx.fingerprint);
    if(!result.schedule) return fail(result.error || '일정을 저장하지 못했습니다.',result.statusCode||503);
    return NextResponse.json({ok:true,schedule:driverView(result.schedule)});
  } catch { return fail('저장 결과를 확인할 수 없습니다. 다시 시도해 주세요.',503); }
}
