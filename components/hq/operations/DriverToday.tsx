'use client';

import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import type { DriverTodayRow } from '@/utils/hqDriverToday';

const clock=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',hourCycle:'h23',hour:'2-digit',minute:'2-digit',second:'2-digit'});
const filters=['전체','확인 필요','운행 중','운행 완료','완료 후 미제출','경비 미승인'] as const;
type Snapshot={day:string;checked:number;rows:DriverTodayRow[]};

export function useDriverToday(enabled:boolean){
  const [data,setData]=useState<Snapshot>();
  const [error,setError]=useState(false);
  const [refresh,setRefresh]=useState(0);
  useEffect(()=>{
    if(!enabled)return;
    let active=true;
    let request:AbortController|undefined;
    async function sync(){
      if(document.hidden || request)return;
      request=new AbortController();
      const timer=setTimeout(()=>request?.abort(),15000);
      try{
        const res=await fetch('/api/hq/driver-today',{cache:'no-store',signal:request.signal});
        if(!active)return;
        if(res.status===403 || res.status===401)setData(undefined);
        if(!res.ok)throw Error();
        const result=await res.json();
        if(!result.ok || !Array.isArray(result.rows))throw Error();
        if(active){setData(result);setError(false);}
      }catch{if(active)setError(true);}
      finally{clearTimeout(timer);request=undefined;}
    }
    void sync();
    const interval=setInterval(sync,30000);
    document.addEventListener('visibilitychange',sync);
    window.addEventListener('online',sync);
    return ()=>{
      active=false;request?.abort();clearInterval(interval);
      document.removeEventListener('visibilitychange',sync);
      window.removeEventListener('online',sync);
    };
  },[refresh,enabled]);
  return {
    enabled,data:enabled?data:undefined,error:enabled && error,
    notices:enabled?data?.rows.filter(row=>row.notice) || []:[],
    reload:()=>setRefresh(n=>n+1),
  };
}
export type TodayFeed=ReturnType<typeof useDriverToday>;

export function DriverToday({feed}:{feed:TodayFeed}){
  const {data,error,reload,notices}=feed;
  const [filter,setFilter]=useState<string>('전체');
  const [query,setQuery]=useState('');
  if(!feed.enabled)return null;
  const rows=data?.rows || [];
  const selected=rows.filter(row=>{
    if(filter==='확인 필요'){
      if(!row.notice)return false;
    }else if(filter==='경비 미승인'){
      if(!row.expensePending)return false;
    }else if(filter==='완료 후 미제출'){
      if(row.state!=='completed' || !['초안','미제출'].includes(row.report))return false;
    }else if(filter!=='전체' && row.operation!==filter)return false;
    return [row.name,row.plate,row.customer].join(' ').toLowerCase().replace(/\s/g,'').includes(query.toLowerCase().replace(/\s/g,''));
  });
  return <section className="rounded-2xl bg-white p-4 shadow-[0_4px_16px_rgba(35,49,78,0.055)] sm:p-5">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-base font-bold text-[#253653]">오늘 기사 현황
        {data && <span className="ml-2 text-xs font-medium text-slate-500">{new Set(rows.map(r=>r.driver)).size}명 · 일정 {rows.length}건</span>}
      </h2>
      <button type="button" aria-label="기사 현황 새로고침" className="flex items-center gap-2 py-1 text-xs text-slate-500" onClick={reload}>
        {data && data.day+' '+clock.format(data.checked)+' 조회'} <RefreshCw size={14}/>
      </button>
    </div>
    {error && <p role="alert" className="mt-2 text-xs text-rose-700">조회 실패 · {data?'마지막 조회 결과입니다. ':''}다시 시도해 주세요.</p>}
    {!data && !error && <p className="mt-3 text-sm text-slate-500">운행 정보를 불러오는 중입니다.</p>}
    {data && <>
      <div className="my-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1">{filters.map(label=><button key={label} type="button" aria-pressed={filter===label}
          onClick={()=>setFilter(label)} className={'rounded-xl px-2.5 py-2 text-xs font-medium '+(filter===label?'bg-[#EEF3FF] text-[#1E60F3]':'text-slate-500 hover:bg-slate-50')}>{label}{label==='확인 필요' && ' '+notices.length}</button>)}</div>
        <input aria-label="기사 현황 검색" placeholder="기사명, 차량번호, 고객사" value={query} onChange={e=>setQuery(e.target.value)}
          className="w-full rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-700 sm:w-56"/>
      </div>
      <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
        {selected.map(row=><div key={row.id} className="grid grid-cols-2 items-center gap-2 py-3 text-sm text-[#253653] md:grid-cols-[1fr_2fr_1fr_1fr_1fr]">
          <div className="min-w-0"><strong>{row.name}</strong><p className="text-xs text-slate-500">{row.plate}</p></div>
          <div className="min-w-0"><p className="break-words">{row.customer}</p><p className="text-xs text-slate-500">{row.start}{row.end && ' – '+(row.nextDay?'익일 ':'')+row.end}{row.direct && ' · 직접 등록'}</p></div>
          <span className={row.state==='in_transit'?'font-semibold text-[#1E60F3]':''}>{row.operation}</span>
          <div className="space-y-1 text-xs">
            <p>일지 · {row.report}</p>
            <p className="text-slate-500">경비 · {row.expenseStatus}</p>
          </div>
          <span className="col-span-2 text-xs text-slate-500 md:col-span-1">최근 변경 {row.updated?new Date(row.updated).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}):'기록 없음'}</span>
          {row.notice && <p className="col-span-full text-xs font-medium text-amber-800">{row.notice}</p>}
        </div>)}
        {!selected.length && <p className="py-4 text-center text-sm text-slate-500">{filter==='경비 미승인' && rows.some(row=>row.expenseStatus==='조회 실패')
          ? '경비 조회 실패 · 새로고침해 주세요.'
          : rows.length?'조건에 맞는 일정이 없습니다.':'오늘 기사에게 연결된 일정이 없습니다.'}</p>}
      </div>
      <p className="mt-2 text-xs text-slate-500">30초마다 조회 · 최근 변경은 서버에 반영된 일정·일지·연결 경비 기준입니다.</p>
    </>}
  </section>;
}
