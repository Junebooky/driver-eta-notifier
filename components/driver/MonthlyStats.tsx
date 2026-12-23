'use client';

import { useEffect, useRef, useState } from 'react';
import { ChartNoAxesColumn, ChevronLeft, ChevronRight, RefreshCw, X } from 'lucide-react';
import { getKstTodayDateStr } from '@/utils/dispatchConflictDetector';
import { moveMonth, type MonthlyStats } from '@/utils/driverMonthly';

const number=(value:number)=>value.toLocaleString('ko-KR');
const duration=(minutes:number)=>Math.floor(minutes/60)+'시간 '+minutes%60+'분';

function Summary({stats:s}:{stats:MonthlyStats}){
  if(!s.rows.length)return <p className="py-12 text-center text-sm text-slate-500">이 달에 집계할 운행일지나 경비가 없습니다.</p>;
  const metrics=[
    ['운행일',s.days+'일', '일지 '+s.logs+'건'],
    ['근무시간',s.missingTime===s.logs?'—':duration(s.minutes),s.missingTime?'시간 확인 '+s.missingTime+'건':''],
    ['주행거리',s.missingKm===s.logs?'—':number(s.km)+' km',s.missingKm?'계기판 확인 '+s.missingKm+'건':''],
    ['기록한 경비',number(s.amount)+'원',s.expenses+'건'],
  ];
  return <>
    <dl className="grid grid-cols-2 gap-2">
      {metrics.map(([label,value,hint])=><div key={label} className="rounded-2xl bg-slate-50 p-3">
        <dt className="text-xs text-slate-500">{label}</dt>
        <dd className="mt-1 break-words text-base font-bold tabular-nums sm:text-lg">{value}</dd>
        {hint && <dd className="mt-1 text-xs text-slate-500">{hint}</dd>}
      </div>)}
    </dl>
    <h3 className="mt-5 text-sm font-semibold">날짜별 기록</h3>
    <ul className="divide-y divide-slate-100">
      {s.rows.map(row=><li key={row.date} className="py-3 text-sm">
        <div className="flex items-center justify-between gap-2">
          <strong>{Number(row.date.slice(-2))}일</strong>
          <span className="text-right tabular-nums">{[
            row.logs>row.missingTime && duration(row.minutes),
            row.logs>row.missingKm && number(row.km)+' km',
            !!row.expenses && number(row.amount)+'원',
          ].filter(Boolean).join(' · ')}</span>
        </div>
        <p className="mt-1 text-xs text-slate-500">{[
          !!row.logs && '일지 '+row.logs+'건',!!row.expenses && '경비 '+row.expenses+'건',
          !!row.missingTime && '시간 확인',!!row.missingKm && '계기판 확인',
        ].filter(Boolean).join(' · ')}</p>
      </li>)}
    </ul>
  </>;
}

function MonthBody({month}:{month:string}){
  const [stats,setStats]=useState<MonthlyStats>();
  const [error,setError]=useState('');
  const [retry,setRetry]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    async function load(){
      const response=await fetch('/api/driver/monthly?month='+month,{
        cache:'no-store',signal:AbortSignal.any([controller.signal,AbortSignal.timeout(12000)]),
      });
      if([401,403].includes(response.status)){
        if(!controller.signal.aborted)setError('기사 개인 계정으로 다시 로그인해 주세요.');
        return;
      }
      const data=await response.json();
      if(!response.ok || !data.ok || data.stats?.month!==month)throw Error();
      if(!controller.signal.aborted)setStats(data.stats);
    }
    void load().catch(()=>{if(!controller.signal.aborted)setError('통계를 불러오지 못했습니다. 연결을 확인해 주세요.');});
    return ()=>controller.abort();
  },[month,retry]);
  if(error)return <div role="alert" className="py-8 text-center text-sm">
    <p>{error}</p>
    <button type="button" className="mt-3 inline-flex items-center gap-2 rounded-xl bg-slate-50 px-4 py-3"
      onClick={()=>{setError('');setRetry(n=>n+1);}}><RefreshCw size={15}/>다시 시도</button>
  </div>;
  return stats?<Summary stats={stats}/>:<p role="status" className="py-10 text-center text-sm">통계를 불러오는 중입니다.</p>;
}

export function MonthlyStatsButton(){
  const dialog=useRef<HTMLDialogElement>(null);
  const [month,setMonth]=useState('');
  const today=getKstTodayDateStr().slice(0,7);
  return <>
    <button type="button" className="inline-flex min-h-10 shrink-0 items-center gap-1 rounded-xl bg-white px-2.5 text-xs font-semibold text-slate-700 shadow-sm"
      onClick={()=>{setMonth(today);dialog.current?.showModal();}}>
      <ChartNoAxesColumn size={16}/>월간 통계
    </button>
    <dialog ref={dialog} aria-label="월간 운행 통계" onClose={()=>setMonth('')}
      className="m-auto max-h-[86dvh] w-[calc(100%-2rem)] max-w-md overflow-y-auto overscroll-contain rounded-3xl bg-white px-4 pb-4 text-slate-800 shadow-xl backdrop:bg-slate-900/40">
      {month && <>
        <div className="sticky top-0 bg-white pb-3 pt-3">
          <div className="flex items-center justify-between">
            <h2 className="font-bold">월간 운행 통계</h2>
            <button type="button" aria-label="통계 닫기" className="p-3" onClick={()=>dialog.current?.close()}><X size={18}/></button>
          </div>
          <div className="flex items-center justify-between">
            <button type="button" aria-label="이전 달" className="p-3 disabled:opacity-30" disabled={month<='2000-01'} onClick={()=>setMonth(moveMonth(month,-1))}><ChevronLeft size={18}/></button>
            <strong>{month.slice(0,4)}년 {Number(month.slice(-2))}월</strong>
            <button type="button" aria-label="다음 달" className="p-3 disabled:opacity-30" disabled={month>=today} onClick={()=>setMonth(moveMonth(month,1))}><ChevronRight size={18}/></button>
          </div>
          {month!==today && <button type="button" className="mx-auto block px-4 py-2 text-xs font-semibold text-[#1E60F3]" onClick={()=>setMonth(today)}>이번 달로</button>}
        </div>
        <MonthBody key={month} month={month}/>
        <p className="mt-3 text-xs leading-5 text-slate-500">제출한 일지와 지출일 기준 경비만 포함합니다. 임시저장·반려 건은 제외합니다. 야간 근무는 일지 날짜에 합산하며, 월 안에서 겹친 시간은 한 번만 계산합니다. 시간·계기판 확인이 필요한 항목은 해당 합계에서 제외합니다.</p>
      </>}
    </dialog>
  </>;
}
