'use client';

import { useState, useEffect } from 'react';
import { MapPinned, Download, ChevronDown } from 'lucide-react';
import type { RouteStopItem } from '@/utils/drivingLog';
import { logMap } from '@/utils/logMap';
import { drawLogMap } from '@/utils/logMapCanvas';

type Props={stops:RouteStopItem[]; date:string; clockIn:string; submitted?:boolean};

export function LogMap({stops,date,clockIn,submitted}:Props){
  const [expanded,setExpanded]=useState(!!submitted);
  const [retry,setRetry]=useState(0);
  const model=logMap(stops,clockIn);
  const missing=model.visits.filter(v=>!v.point).length;
  const available=missing<model.visits.length;
  const key=JSON.stringify([model,date,retry]);
  const [image,setImage]=useState<{key:string;url:string;full:boolean;estimated:number}>();
  const [failed,setFailed]=useState('');
  useEffect(()=>{
    if(!expanded || !available || key===image?.key)return;
    const controller=new AbortController();
    const timer=setTimeout(()=>{
      const [data,day]=JSON.parse(key);
      drawLogMap(data.visits,data.segments,day,controller.signal)
        .then(result=>{if(!controller.signal.aborted)setImage({...result,key});})
        .catch(()=>{if(!controller.signal.aborted)setFailed(key);});
    },250);
    return ()=>{clearTimeout(timer);controller.abort();};
  },[expanded,available,key,image?.key]);

  if(!stops.length)return null;
  const current=image?.key===key?image:null;
  return <section className="my-3 overflow-hidden rounded-2xl bg-[#F5F7FB] text-xs text-slate-600">
    <button type="button" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}
      className="flex min-h-12 w-full items-center gap-2 px-3 text-sm font-semibold text-slate-800">
      <MapPinned size={17}/>{expanded?'동선 지도 접기':'동선 지도 보기'}
      <ChevronDown size={16} className={'ml-auto '+(expanded?'rotate-180':'')}/>
    </button>
    {expanded && <div className="mx-auto max-w-lg px-2 pb-3">
      {!available ? <p className="px-2 leading-5">저장된 좌표가 없습니다. 장소 검색 결과를 선택하거나 현재 위치로 출발·도착을 기록해 주세요.</p>
      : current ? <>
        <img className="w-full rounded-xl" src={current.url} alt={date+' 운행 동선과 시간별 장소'}/>
        <div className="space-y-1 px-1 pt-2 leading-5">
          {missing>0 && <p>좌표 없는 기록 {missing}건은 시간표에만 표시했습니다.</p>}
          <p>같은 번호는 동일하거나 가까운 지점입니다. 시각이 없는 목적지·경유지는 방문 여부가 확인되지 않았습니다.</p>
          <div className="flex flex-wrap items-center justify-between gap-1">
            <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer" className="underline">© OpenStreetMap</a>
            <a href={current.url} download={'운행동선-'+date+'.png'}
              className="flex min-h-10 items-center gap-1 rounded-xl bg-white px-3 font-semibold text-[#1E60F3]">
              <Download size={15}/>PNG 저장</a>
          </div>
        </div>
      </> : <p className="px-2" role="status">{failed===key?'지도를 만들지 못했습니다.':'운행 지점과 경로를 정리하고 있습니다…'}</p>}
      {(failed===key || (current && (!current.full || current.estimated<model.segments.length))) &&
        <button type="button" className="min-h-10 px-2 font-semibold text-[#1E60F3]" onClick={()=>setRetry(r=>r+1)}>지도 다시 불러오기</button>}
    </div>}
  </section>;
}
