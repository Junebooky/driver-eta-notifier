import { notifyDriver } from '@/lib/driverPush/server';
import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase/server';
import { encodeScheduleMeta, hydrateRawScheduleRow } from '@/lib/dispatch/scheduleServerStore';
import { verifyServerAuth, driverCanAccessSchedule } from '@/lib/auth/serverAuth';

import { transitions as VALID_NEXT_STATUSES, type Phase } from '@/utils/driverOperations';
import { sameOrigin, UUID } from '@/lib/driverReports/http';
export const dynamic = 'force-dynamic';
export type OperationStatus = Phase;

export async function POST(req: NextRequest) {
  try {
    const auth = await verifyServerAuth(req);
    if (!auth.ok || !auth.session) {
      return NextResponse.json({ ok: false, error: auth.error }, { status: auth.statusCode });
    }

    const body = await req.json();
    const { scheduleId, status, note } = body;
    const queued=req.headers.get('x-driver-queue')==='1';
    const requestId=req.headers.get('idempotency-key');
    if(queued){
      if(!req.headers.get('origin') || !sameOrigin(req) || auth.session.role!=='driver' || auth.session.reportDevice ||
        !auth.session.driverId || auth.session.driverId!==body.driverId)
        return NextResponse.json({ok:false,error:'본인 계정에서만 운행 단계를 전송할 수 있습니다.'},{status:403});
      if(!UUID.test(requestId || '') || !UUID.test(scheduleId) || !Number.isInteger(body.version) ||
        !Number.isSafeInteger(body.queuedAt) || body.queuedAt<=0 || body.queuedAt>Date.now()+300000)
        return NextResponse.json({ok:false,error:'운행 기록과 기기 시간을 확인해 주세요.'},{status:400});
    }

    if (!scheduleId || !status) {
      return NextResponse.json({ ok: false, error: 'scheduleId and status are required' }, { status: 400 });
    }

    const validStatuses: OperationStatus[] = ['ready', 'arrived_pickup', 'boarded', 'in_transit', 'completed'];
    if (!validStatuses.includes(status as OperationStatus)) {
      return NextResponse.json({ ok: false, error: `Invalid operation status: ${status}` }, { status: 400 });
    }

    // 1. Fetch current schedule to verify authorization and lifecycle state
    const { data: currentSchedule, error: fetchErr } = await supabaseAdmin
      .from('schedules')
      .select('*')
      .eq('id', scheduleId)
      .maybeSingle();

    if(fetchErr)return NextResponse.json({ok:false,error:'일정 조회에 실패했습니다.'},{status:503});
    if (!currentSchedule) {
      return NextResponse.json({ ok: false, error: '배차 일정을 찾을 수 없습니다.' }, { status: 404 });
    }

    const hydrated = hydrateRawScheduleRow(currentSchedule);
    if(queued && (hydrated.org_id!==auth.session.org || hydrated.driver_id!==auth.session.driverId ||
      hydrated.dispatch_status!=='published' || currentSchedule.status==='deleted' ||
      (hydrated.version || 1)!==body.version || (hydrated.last_ack_version || 0)<body.version))
      return NextResponse.json({ok:false,error:'일정이 변경되었거나 취소되었습니다. 최신 일정을 확인해 주세요.'},{status:409});

    // Protection 1: Block status changes on cancelled schedules
    if (currentSchedule.dispatch_status === 'cancelled' || currentSchedule.status === 'cancelled') {
      return NextResponse.json({ ok: false, error: '취소된 배차의 운행 상태는 변경할 수 없습니다.' }, { status: 400 });
    }

    // Protection 2: Server-verified Authorization (HQ Admin or assigned Driver ONLY)
    const isHqAdmin = auth.session.role === 'hq_admin';
    if (!isHqAdmin) {
      const allowed = driverCanAccessSchedule(auth.session, currentSchedule);
      if (!allowed) {
        return NextResponse.json(
          { ok: false, error: `본인에게 배정된 배차(${currentSchedule.driver_name})만 운행 상태를 변경할 수 있습니다.` },
          { status: 403 }
        );
      }

      // Protection 3: Validate sequential operation status transition for drivers
      const currentOpStatus = (currentSchedule.operation_status || 'ready') as OperationStatus;
      if(queued){
        const prior=hydrated.operation_history?.find((entry:{requestId?:string})=>entry.requestId===requestId);
        if(prior?.toStatus===status && prior.fromStatus===body.from)
          return NextResponse.json({ok:true,scheduleId,operationStatus:status,replayed:true});
        if(prior || currentOpStatus!==body.from || currentSchedule.status==='completed' || currentOpStatus===status)
          return NextResponse.json({ok:false,error:'서버의 운행 단계가 변경되었습니다. 최신 일정을 확인해 주세요.'},{status:409});
      }
      if (currentOpStatus === status) {
        // No-op or update note
      } else {
        const allowedNext = VALID_NEXT_STATUSES[currentOpStatus] || [];
        if (!allowedNext.includes(status as OperationStatus)) {
          return NextResponse.json(
            {
              ok: false,
              error: `유효하지 않은 운행 상태 전환입니다. (현재: ${currentOpStatus} → 요청: ${status}). 순차적으로 진행해주세요.`,
            },
            { status: 400 }
          );
        }
      }
    }

    const nowIso = new Date().toISOString();
    const existingHistory = Array.isArray(currentSchedule.operation_history)
      ? currentSchedule.operation_history
      : [];

    const verifiedActorName = isHqAdmin
      ? '본사 관리자'
      : auth.session.driverName || currentSchedule.driver_name || '담당 기사';

    const newHistoryEntry = {
      fromStatus: currentSchedule.operation_status || 'ready',
      toStatus: status,
      timestamp: queued ? new Date(body.queuedAt).toISOString() : nowIso,
      ...(queued ? {requestId,receivedAt:nowIso} : {}),
      changedBy: verifiedActorName,
      note: note || '',
    };

    const updatedHistory = [...existingHistory, newHistoryEntry];

    // Auto-prepare customer arrival message draft when transitioning to 'arrived_pickup' (never auto-sends)
    const shouldPrepareArrivalMsg = (!queued || (!body.superseded && Date.now()-body.queuedAt<300000)) &&
      status === 'arrived_pickup' && currentSchedule.operation_status !== 'arrived_pickup';

    const nextMeta = shouldPrepareArrivalMsg
      ? {
          ...hydrated._meta,
          pendingCustomerTrigger: 'arrived_pickup' as const,
          pendingCustomerTriggeredAt: nowIso,
        }
      : hydrated._meta;

    const updatePayload: Record<string, any> = {
      operation_status: status,
      operation_updated_at: nowIso,
      operation_history: updatedHistory,
      updated_at: nowIso,
    };

    if (shouldPrepareArrivalMsg) {
      updatePayload.schedule_meta = nextMeta;
      updatePayload.passenger_note = encodeScheduleMeta(nextMeta);
    }

    if (status === 'completed') {
      updatePayload.status = 'completed';
    }

    // 2. Update schedule in Supabase
    let write = supabaseAdmin.from('schedules').update(updatePayload).eq('id',scheduleId);
    if(queued){
      write=write.eq('driver_id',auth.session.driverId).eq('org_id',auth.session.org).eq('dispatch_status','published');
      write=currentSchedule.operation_status ? write.eq('operation_status',body.from) : write.is('operation_status',null);
    }
    if(currentSchedule.updated_at) write=write.eq('updated_at',currentSchedule.updated_at);
    const {data:updated,error:updateErr}=await write.select('id').maybeSingle();
    if(!updateErr && !updated) return NextResponse.json({ok:false,error:'일정이 변경되었습니다. 새로고침 후 다시 확인해 주세요.'},{status:409});

    if (updateErr) {
      console.error('[OperationStatus API] Update error:', updateErr);
      return NextResponse.json({ ok: false, error: updateErr.message }, { status: 500 });
    }

    if(status==='completed' && currentSchedule.operation_status!=='completed' &&
       currentSchedule.org_id===auth.session.org && currentSchedule.dispatch_status==='published'){
      await notifyDriver(auth.session.org,currentSchedule.driver_id,{kind:'complete',booking:scheduleId,date:currentSchedule.date});
    }
    return NextResponse.json({
      ok: true,
      scheduleId,
      operationStatus: status,
      updatedAt: nowIso,
      changedBy: verifiedActorName,
      preparedCustomerAlert: shouldPrepareArrivalMsg,
    });
  } catch (err: any) {
    console.error('[OperationStatus API] Error:', err);
    return NextResponse.json({ ok: false, error: err.message }, { status: 500 });
  }
}
