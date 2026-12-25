import type {FieldKnowledgeItem} from '@/types/fieldKnowledge';
import type {ScheduleItem} from '@/data/ferrariSchedules';
import {scheduleToEventRoute,type DriverEventStop} from './driverEventFavorites';
import {driverStops} from './driverWaypoints';

export type FleetHeight={id:string;plate:string;model:string;measured_height_mm:number|null;height_spec?:{model:string;plate:string;mm:number|null;label:string;source:string}};
const key=(s?:string)=>s?.toLowerCase().replace(/\s+/g,'')||'';
export function assigned(t:ScheduleItem,rows:FleetHeight[]){
  const plate=key(t.vehicle_plate);
  const matches=rows.filter(v=>t.vehicle_id?v.id===t.vehicle_id&&(!plate||plate===key(v.plate)):!!plate&&key(v.plate)===plate);
  return matches.length===1?matches[0]:undefined;
}
export function itinerary(t:ScheduleItem):DriverEventStop[]{
  const route=scheduleToEventRoute(t);
  if(route.fullItinerary)return route.stops;
  return [route.stops[0],...driverStops(t).map(p=>({...p,address:p.address||'',isPoiConfirmed:false})),route.stops[1]];
}
const venue=(s:string)=>key(s).replace(/인천국제공항/g,'인천공항').replace(/제?([12])터미널/g,'t$1');
export function guideFor(stop:DriverEventStop,items:FieldKnowledgeItem[]){
  const name=venue(stop.name);
  if(name.length<2)return;
  const matches=items.filter(i=>venue(i.title)===name&&(!stop.address||!i.address||key(stop.address)===key(i.address)));
  return matches.length===1?matches[0]:undefined;
}
export function reference(v?:FleetHeight){
  const spec=v?.height_spec;
  return spec&&v&&spec.plate===v.plate&&spec.model===v.model?spec:undefined;
}
export function clearance(vehicle:FleetHeight|undefined,guide?:FieldKnowledgeItem,model=''){
  const mm=vehicle?.measured_height_mm;
  const spec=reference(vehicle);
  const waiting=guide?.guide?.waiting;
  const cm=waiting?.heightLimitCm;
  const sprinter=/스프린터|sprinter/i.test(vehicle?.model||model);
  const blocked=sprinter&&waiting?.sprinter==='no';
  const dimensions=(mm?'실측 전고 '+mm+'mm':spec?.mm?'공개 전고 '+spec.mm+'mm · 실측 미확인':'전고 미확인')+' · 제한 '+(cm?cm*10+'mm':'미확인');
  const reason=blocked?'스프린터 대기 불가':mm&&cm&&mm>cm*10?'제한 높이 초과 · 진입 불가':
    mm&&cm&&mm===cm*10?'높이 여유 없음 · 진입 보류':
    !mm&&spec?.mm&&cm&&spec.mm>=cm*10?'공개 제원상 여유 없음 · 진입 보류':
    sprinter&&waiting?.sprinter==='confirm'?'스프린터 현장 확인 필요':'';
  return {dimensions,reason,detail:mm&&cm&&mm<cm*10&&!reason?'높이 차이 '+(cm*10-mm)+'mm · 현장 표지 확인':'진입 전 현장 확인'};
}
