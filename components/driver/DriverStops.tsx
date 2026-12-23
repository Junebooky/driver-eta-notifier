import { ArrowDown, ArrowUp, Plus, X } from 'lucide-react';
import type { LocationPreset } from '@/types';
import { maxDriverStops, validDriverStop } from '@/utils/driverWaypoints';

export function DriverStops({stops, change, search}:{
  stops:LocationPreset[];
  change:(next:LocationPreset[])=>void;
  search:(index:number)=>void;
}){
  function move(index:number, by:number){
    const next=[...stops];
    next.splice(index+by,0,...next.splice(index,1));
    change(next);
  }
  return <>
    {stops.map((stop,i)=>(
      <div key={i} className="flex items-center rounded-2xl bg-slate-50 p-1.5 text-slate-600">
        <button type="button" className="min-w-0 flex-1 px-2 py-1 text-left" onClick={()=>search(i)}
          aria-label={`경유지 ${i+1} 변경 ${stop.name}`}>
          <span className="block text-xs font-medium">경유 {i+1}</span>
          <strong className="block break-words text-sm text-slate-800">{stop.name}</strong>
          <span className="block break-words text-xs">{validDriverStop(stop) ? stop.address : '위치를 다시 선택해 주세요'}</span>
        </button>
        <button type="button" aria-label={`경유지 ${i+1} 위로`} disabled={!i} onClick={()=>move(i,-1)}
          className="p-2.5 disabled:opacity-25"><ArrowUp size={16}/></button>
        <button type="button" aria-label={`경유지 ${i+1} 아래로`} disabled={i===stops.length-1} onClick={()=>move(i,1)}
          className="p-2.5 disabled:opacity-25"><ArrowDown size={16}/></button>
        <button type="button" aria-label={`경유지 ${i+1} 삭제`} onClick={()=>change(stops.filter((_,index)=>index!==i))}
          className="p-2.5"><X size={16}/></button>
      </div>
    ))}
    <button type="button" onClick={()=>search(stops.length)} disabled={stops.length>=maxDriverStops}
      className="flex min-h-11 w-full items-center justify-center gap-1 rounded-xl bg-slate-50 text-sm font-semibold text-slate-600">
      <Plus size={16}/>{stops.length>=maxDriverStops ? '경유지 최대 20곳' : '경유지 추가'}
    </button>
  </>;
}
