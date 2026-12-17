import type {ReportChatMessage,ReportExcelStatus} from '@/types/driverReportChat';

/**
 * HQ presents only two decision states without changing the durable
 * background queue's pending/review/error/applied statuses.
 */
export type ReportHqFilter='all'|'applied'|'review';
export function reportDisplayStatus(value:ReportExcelStatus):'반영 완료'|'확인 필요'|'이전 장부 보관'{
 return value==='applied'?'반영 완료':value==='archived'?'이전 장부 보관':'확인 필요';
}
export function reportSubmissionDisplayStatus(
 value:ReportExcelStatus,
 reviewStatus?:string
):'반영 완료'|'확인 필요'|'이전 장부 보관'|'기존 행 반영됨'|'중복 제외'{
 if(value==='archived'){
  if(reviewStatus==='superseded_applied')return '기존 행 반영됨';
  if(reviewStatus==='dismissed_duplicate')return '중복 제외';
  return '이전 장부 보관';
 }
 return reportDisplayStatus(value);
}
export function reportMatchesFilter(status:ReportExcelStatus,filter:ReportHqFilter):boolean{
 return filter==='all'||(filter==='applied'?['applied','archived'].includes(status):!['applied','archived'].includes(status));
}
/** Keep all original report content in storage, but exclude canned responses from HQ detail UI. */
export function visibleHqReportMessages(messages:ReportChatMessage[]):ReportChatMessage[]{
 return messages.filter(message=>message.sender_type!=='system');
}
