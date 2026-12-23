'use client';

import { useEffect, useRef, useState } from 'react';
import { ChevronRight, X } from 'lucide-react';
import { unknownPlace } from '@/utils/quickStop';
import { loadExpenses } from '@/utils/expense';
import { reviewTrip, reviewExpenses } from '@/utils/tripReview';
import type { DrivingLogData } from '@/utils/drivingLog';

export type ReviewAction = 'place'|'clockIn'|'clockOut'|'mileage'|'expenses'|'submit'|'close';

export function TripReview({ log, driverId, bookingId, onAction }: {
  log: DrivingLogData; driverId?: string; bookingId?: string; onAction: (action: ReviewAction) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [expenses, setExpenses] = useState<ReturnType<typeof reviewExpenses> | 'error' | null>(null);
  const date = log.rawDate;
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    async function check() {
      if (!driverId) throw new Error();
      const params = new URLSearchParams({ date, driverId });
      if (bookingId) params.set('bookingId', bookingId);
      const response = await fetch('/api/expenses?' + params, {
        cache: 'no-store', signal: AbortSignal.any([controller.signal, AbortSignal.timeout(6000)]),
      });
      const data = await response.json();
      if (!response.ok || !data.ok || !Array.isArray(data.expenses)) throw new Error();
      const local = loadExpenses(driverId);
      if (!controller.signal.aborted) setExpenses(reviewExpenses(date, bookingId, local.isDemo ? [] : local.items, data.expenses));
    }
    void check().catch(() => { if (!controller.signal.aborted) setExpenses('error'); });
    return () => controller.abort();
  }, [date, driverId, bookingId]);

  const trip = reviewTrip(log);
  const details = expenses && expenses !== 'error' ? expenses : null;
  const missing=log.stops.filter(stop=>stop.place===unknownPlace).length;
  const rows = [
    ...(missing ? [['운행 장소',missing+'건 확인 필요','place',true] as const] : []),
    ['근무 시간', trip.time, trip.timeIssue || 'clockOut', !!trip.timeIssue],
    ['주행거리', trip.mileage, 'mileage', trip.mileageIssue],
    ['경비', details ? (details.count ? details.count + '건 · ' + details.total.toLocaleString('ko-KR') + '원' : '등록 내역 없음')
      : expenses === 'error' ? '조회 실패 · 직접 확인' : '조회 중…', 'expenses', expenses === 'error'],
    ...(details?.count ? [
      ['영수증', details.missing ? '미첨부 ' + details.missing + '건' : '모두 첨부', 'expenses', !!details.missing] as const,
    ] : []),
  ] as const;
  const warnings = rows.some(row => row[3]) || details?.pending || details?.review;
  return (
    <dialog ref={dialog} onCancel={() => onAction('close')} aria-labelledby="trip-review-title"
      className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-3xl bg-white p-5 text-slate-800 shadow-xl backdrop:bg-slate-900/40">
      <div className="flex items-center justify-between">
        <h2 id="trip-review-title" className="font-bold text-lg">운행 종료 체크리스트</h2>
        <button type="button" aria-label="체크리스트 닫기" className="p-3" onClick={() => onAction('close')}><X size={18}/></button>
      </div>
      <p className="mb-3 text-xs text-slate-500">{date} · {bookingId ? '이 일정의 경비' : '당일 전체 경비'}</p>
      <div aria-live="polite" className="divide-y divide-slate-100">
        {rows.map(([title, value, target, issue]) => (
          <button key={title} type="button" onClick={() => onAction(target)}
            className="flex w-full min-h-12 items-center gap-2 py-2 text-sm">
            <span className="shrink-0 font-semibold">{title}</span>
            <span className={'ml-auto text-right ' + (issue ? 'text-amber-800' : 'text-slate-600')}>{value}</span>
            <ChevronRight className="shrink-0 text-slate-400" size={16}/>
          </button>
        ))}
        {details && (details.pending + details.review > 0) && (
          <p className="py-2 text-xs text-amber-800">경비 미제출 {details.pending}건 · 본사 확인 요청 {details.review}건</p>
        )}
      </div>
      <p className="my-3 rounded-xl bg-slate-50 p-3 text-xs leading-5 text-slate-600">항목을 누르면 수정할 수 있어요. 경비는 경비 화면에서 따로 제출해 주세요.</p>
      <button type="button" disabled={!expenses} onClick={() => onAction('submit')}
        className="min-h-12 w-full rounded-2xl bg-[#1E60F3] text-sm font-bold text-white disabled:opacity-50">
        {!expenses ? '경비 확인 중…' : warnings ? '이대로 일지 제출' : '일지 제출 확정'}
      </button>
    </dialog>
  );
}
