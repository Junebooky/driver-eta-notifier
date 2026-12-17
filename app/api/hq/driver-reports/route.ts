import {hasLegacyExcelAccess} from '@/lib/driverReports/legacyExcelPolicy';
import {NextRequest} from 'next/server';
import {requireHqAdmin} from '@/lib/auth/serverAuth';
import {supabaseAdmin as db} from '@/lib/supabase/server';
import {check,drainReports,findExistingAppliedForSubmission,processReport,nightEndHour} from '@/lib/driverReports/service';
import {parseDriverReport} from '@/utils/driverReportChat';
import {isReportServiceType} from '@/utils/reportServiceTypes';
import type {DriverReportSubmission} from '@/types/driverReportChat';
import {boundedBody,UUID,privateJson,failure,sameOrigin} from '@/lib/driverReports/http';
export const dynamic='force-dynamic';
export async function GET(req:NextRequest) {
 const auth=await requireHqAdmin(req);if(!auth.ok||!auth.session)return privateJson({ok:false,error:'HQ 권한이 필요합니다.'},auth.statusCode||403);
 if(!hasLegacyExcelAccess(auth.session.org))return privateJson({ok:false,error:'이 업체는 Excel 운행보고를 사용할 수 없습니다.'},403);
 const org=auth.session.org,driver=req.nextUrl.searchParams.get('driverId'),before=req.nextUrl.searchParams.get('before');
 if(before&&!/^\d{1,15}$/.test(before))return privateJson({ok:false,error:'목록 위치가 올바르지 않습니다.'},400);
 if(driver&&!UUID.test(driver))return privateJson({ok:false,error:'기사를 확인해 주세요.'},400);
 try{
  let q=db.from('report_submissions').select('*').eq('org_id',org).order('seq',{ascending:false}).limit(100);
  if(driver)q=q.eq('driver_id',driver);if(before)q=q.lt('seq',Number(before));
  const result=await q;check(result.error);
  const ids=req.nextUrl.searchParams.get('submissionId');
  if(ids&&!UUID.test(ids))throw new Error('보고 번호를 확인해 주세요.');
  let messages:unknown[]=[];let audit:unknown[]=[];let matchedExisting:DriverReportSubmission|null=null;
  if(ids){
   const m=await db.from('report_messages').select('*').eq('org_id',org).eq('linked_submission_id',ids).order('seq').limit(100);check(m.error);messages=m.data||[];
   const a=await db.from('report_audit').select('*').eq('org_id',org).eq('submission_id',ids).order('created_at',{ascending:false}).limit(50);check(a.error);audit=a.data||[];
   const inPage=(result.data as DriverReportSubmission[]|null)?.find(item=>item.id===ids);
   const selected=inPage||(await db.from('report_submissions').select('*').eq('org_id',org).eq('id',ids).maybeSingle()).data as DriverReportSubmission|null;
   if(selected&&!['applied','archived'].includes(selected.excel_status)){
    matchedExisting=await findExistingAppliedForSubmission(org,selected);
   }
  }
  return privateJson({ok:true,submissions:result.data,hasMore:result.data?.length===100,messages,audit,matchedExisting});
 }catch(error){return failure(error);}
}
export async function POST(req:NextRequest) {
 const auth=await requireHqAdmin(req);if(!auth.ok||!auth.session)return privateJson({ok:false,error:'HQ 권한이 필요합니다.'},auth.statusCode||403);
 if(!hasLegacyExcelAccess(auth.session.org))return privateJson({ok:false,error:'이 업체는 Excel 운행보고를 사용할 수 없습니다.'},403);
 if(!sameOrigin(req))return privateJson({ok:false,error:'허용되지 않은 요청입니다.'},403);
 try{
  const b=JSON.parse(new TextDecoder().decode(await boundedBody(req,90000))),s=auth.session;
  if(b.action==='drain')return privateJson({ok:true,processed:await drainReports(s)});
  if(!UUID.test(b.id||''))throw new Error('보고 번호를 확인해 주세요.');
  if(b.action==='review'){
   if(typeof b.correctedMessage!=='string'||!b.correctedMessage.trim()||b.correctedMessage.length>20000||!Number.isInteger(b.revision))throw new Error('확인할 내용을 입력해 주세요.');
   const explicit=b.correctedMessage.match(/(20\d{2})\s*년/);
   const previous=await db.from('report_submissions').select('parsed_date').eq('org_id',s.org).eq('id',b.id).single();check(previous.error);
   const requestedYear=explicit?Number(explicit[1]):Number(previous.data!.parsed_date.slice(0,4));
   const parsed=parseDriverReport(b.correctedMessage,undefined,new Date(),{workbookYear:requestedYear,nightEndHour:nightEndHour()});
   const stored=await db.from('report_submissions').select('parsed').eq('org_id',s.org).eq('id',b.id).single();check(stored.error);
   if(isReportServiceType(stored.data?.parsed?.draft?.serviceType))parsed.draft.serviceType=stored.data.parsed.draft.serviceType;
   if(parsed.reviewReasons.length)throw new Error(parsed.reviewReasons.join(' '));
   const r=await db.rpc('review_report',{p_org:s.org,p_actor:s.userId,p_id:b.id,p_revision:b.revision,p_parsed:parsed,p_note:String(b.note||'확인 후 재처리합니다.').slice(0,500)});check(r.error);
   if(!r.data)return privateJson({ok:false,error:'다른 담당자가 변경했습니다. 새로고침해 주세요.'},409);
  }else if(b.action==='dismiss_duplicate'){
   if(!Number.isInteger(b.revision))throw new Error('보고 버전을 확인해 주세요.');
   const noteText=String(b.note||'기존 기록 유지 및 중복 제외').slice(0,500);
   const updated=await db.from('report_submissions')
    .update({excel_status:'archived',review_status:'dismissed_duplicate',last_error:null,revision:b.revision+1})
    .eq('org_id',s.org).eq('id',b.id).eq('revision',b.revision).select('id').maybeSingle();
   check(updated.error);
   if(!updated.data)return privateJson({ok:false,error:'다른 담당자가 변경했습니다. 새로고침해 주세요.'},409);
   const cleanup=await db.from('report_jobs').delete().eq('org_id',s.org).eq('submission_id',b.id);check(cleanup.error);
   const logged=await db.from('report_audit').insert({org_id:s.org,actor_id:s.userId,submission_id:b.id,action:'duplicate_dismissed',detail:{note:noteText}});check(logged.error);
   return privateJson({ok:true});
  }else if(b.action==='overwrite_existing'){
   if(!Number.isInteger(b.revision)||!UUID.test(b.targetId||'')||!Number.isInteger(b.targetRevision)||
      typeof b.correctedMessage!=='string'||!b.correctedMessage.trim()||b.correctedMessage.length>20000){
    throw new Error('덮어쓸 기존 기록과 수정 내용을 확인해 주세요.');
   }
   const [sourceRes,targetRes]=await Promise.all([
    db.from('report_submissions').select('id,seq,revision,parsed').eq('org_id',s.org).eq('id',b.id).single(),
    db.from('report_submissions').select('id,seq,revision,parsed,parsed_date,excel_status,applied_version').eq('org_id',s.org).eq('id',b.targetId).single(),
   ]);
   check(sourceRes.error);check(targetRes.error);
   const sourceRow=sourceRes.data!,targetRow=targetRes.data!;
   if(sourceRow.revision!==b.revision)return privateJson({ok:false,error:'다른 담당자가 변경했습니다. 새로고침해 주세요.'},409);
   if(targetRow.excel_status!=='applied'||!targetRow.applied_version)throw new Error('기존 반영 기록을 찾을 수 없습니다.');
   const explicit=b.correctedMessage.match(/(20\d{2})\s*년/);
   const fallbackYear=Number(String(targetRow.parsed_date||sourceRow.parsed?.draft?.date||'').slice(0,4))||new Date().getFullYear();
   const requestedYear=explicit?Number(explicit[1]):fallbackYear;
   const parsed=parseDriverReport(b.correctedMessage,undefined,new Date(),{workbookYear:requestedYear,nightEndHour:nightEndHour()});
   const sourceType=sourceRow.parsed?.draft?.serviceType,targetType=targetRow.parsed?.draft?.serviceType;
   if(isReportServiceType(sourceType))parsed.draft.serviceType=sourceType;
   else if(isReportServiceType(targetType))parsed.draft.serviceType=targetType;
   if(parsed.reviewReasons.length)throw new Error(parsed.reviewReasons.join(' '));
   const noteText=String(b.note||`수정 재전송(#${sourceRow.seq}) 내용으로 기존 행 덮어쓰기`).slice(0,500);
   const r=await db.rpc('review_report',{p_org:s.org,p_actor:s.userId,p_id:targetRow.id,p_revision:b.targetRevision,p_parsed:parsed,p_note:noteText});
   check(r.error);
   if(!r.data)return privateJson({ok:false,error:'다른 담당자가 변경했습니다. 새로고침해 주세요.'},409);
   await processReport(s.org,targetRow.id,s.userId);
   const afterTarget=await db.from('report_submissions').select('excel_status,last_error').eq('org_id',s.org).eq('id',targetRow.id).single();check(afterTarget.error);
   if(afterTarget.data?.excel_status!=='applied'){
    throw new Error(afterTarget.data?.last_error||'기존 행 덮어쓰기에 실패했습니다.');
   }
   const archived=await db.from('report_submissions')
    .update({excel_status:'archived',review_status:'superseded_applied',last_error:null,revision:b.revision+1})
    .eq('org_id',s.org).eq('id',sourceRow.id).eq('revision',b.revision);
   check(archived.error);
   const cleanup=await db.from('report_jobs').delete().eq('org_id',s.org).eq('submission_id',sourceRow.id);check(cleanup.error);
   const logged=await db.from('report_audit').insert({
    org_id:s.org,actor_id:s.userId,submission_id:sourceRow.id,action:'resubmission_merged_into_existing',
    detail:{targetId:targetRow.id,targetSeq:targetRow.seq,note:noteText},
   });
   check(logged.error);
   return privateJson({ok:true});
  }else if(b.action==='retry'){const retry=await db.rpc('retry_report_job',{p_org:s.org,p_id:b.id});check(retry.error);}else throw new Error('지원하지 않는 요청입니다.');
  await processReport(s.org,b.id,s.userId);
  return privateJson({ok:true});
 }catch(error){return failure(error);}
}
