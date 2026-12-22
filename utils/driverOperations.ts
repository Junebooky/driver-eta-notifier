import type { ScheduleItem } from '@/data/ferrariSchedules';

export type Phase=NonNullable<ScheduleItem['operation_status']>;
export const phases:Phase[]=['ready','arrived_pickup','boarded','in_transit','completed'];
export const labels:Record<Phase,string>={ready:'운행 준비',arrived_pickup:'픽업지 도착',boarded:'승객 탑승',in_transit:'이동 중',completed:'운행 종료'};
export const transitions:Record<Phase,Phase[]>={
  ready:['arrived_pickup','boarded','in_transit'],
  arrived_pickup:['boarded','in_transit'],
  boarded:['in_transit','completed'],
  in_transit:['completed'],
  completed:[],
};
export interface OperationBody{
  scheduleId:string;driverId:string;version:number;date:string;pickup:string;from:Phase;status:Phase;
}
export function applyPhase(row:ScheduleItem,body:OperationBody):ScheduleItem{
  if(row.id!==body.scheduleId || row.driver_id!==body.driverId || (row.version || 1)!==body.version ||
    row.status==='cancelled' || row.status==='completed' ||
    phases.indexOf(row.operation_status || 'ready')>=phases.indexOf(body.status))return row;
  return {...row,operation_status:body.status,status:body.status==='completed'?'completed':row.status};
}
