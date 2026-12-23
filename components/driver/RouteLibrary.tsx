'use client';
import { useEffect, useRef, useState } from 'react';
import { Bookmark, Trash2, X } from 'lucide-react';
import type { LocationPreset } from '@/types';
import { presetPoints, routePackage, type RoutePoint, type SavedRoute } from '@/utils/savedRoutes';

type Props={
  driverId:string;
  current:RoutePoint[] | null;
  presets?:LocationPreset[];
  apply?:(pack:NonNullable<LocationPreset['packageData']>)=>void;
};
const describe=(points:RoutePoint[])=>points.map(p=>p.name).join(' → ');

export function RouteLibrary(props:Props){
  const [open,setOpen]=useState(false);
  return <>
    <button type="button" onClick={()=>setOpen(true)}
      className="inline-flex min-h-9 items-center gap-1 rounded-xl bg-slate-50 px-2.5 text-xs font-semibold text-slate-700">
      <Bookmark size={14}/>{props.apply?'내 경로':'경로 저장'}
    </button>
    {open && <LibraryDialog {...props} key={props.driverId} close={()=>setOpen(false)}/>}
  </>;
}

function LibraryDialog({driverId,current,apply,presets,close}:Props & {close:()=>void}){
  const dialog=useRef<HTMLDialogElement>(null);
  const [routes,setRoutes]=useState<SavedRoute[]>([]);
  const [loading,setLoading]=useState(!!apply);
  const [busy,setBusy]=useState(false);
  const [name,setName]=useState('');
  const [message,setMessage]=useState('');
  const [saved,setSaved]=useState(false);
  const [remove,setRemove]=useState('');
  useEffect(()=>{
    const node=dialog.current!;
    node.showModal();
    const abort=new AbortController();
    if(apply)void fetch('/api/driver/routes',{cache:'no-store',signal:abort.signal})
      .then(async res=>{
        const data=await res.json();
        if(!res.ok || !Array.isArray(data.routes))throw Error();
        if(!abort.signal.aborted)setRoutes(data.routes);
      }).catch(()=>{if(!abort.signal.aborted)setMessage('내 경로를 불러오지 못했습니다. 다시 열어 주세요.');})
      .finally(()=>{if(!abort.signal.aborted)setLoading(false);});
    return ()=>{abort.abort();node.close();};
  },[!!apply]);
  async function write(id?:string){
    if(busy || loading)return;
    setBusy(true);
    setMessage('');
    try {
      const res=await fetch('/api/driver/routes',{
        method:id?'DELETE':'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify(id?{driverId,id}:{driverId,name,points:current}),
        signal:AbortSignal.timeout(12000),
      });
      const data=await res.json();
      if(!res.ok || !data.ok){setMessage(data.error || '다시 시도해 주세요.');return;}
      if(id){
        setRoutes(list=>list.filter(row=>row.id!==id));
        setRemove('');
        setMessage('내 경로에서 삭제했습니다. 기존 일정은 유지됩니다.');
      }else{
        setRoutes(list=>[data.route,...list]);
        setSaved(true);
        setMessage('내 경로에 저장했습니다.');
      }
    }catch{setMessage('처리 결과를 확인하지 못했습니다. 내 경로를 다시 열어 확인해 주세요.');}
    finally{setBusy(false);}
  }
  const legacy=(presets || []).flatMap(p=>{
    const points=presetPoints(p);
    return points?[{name:p.shortName || p.name,id:p.id,points}]:[];
  });
  const renderRoute=(row:SavedRoute,personal:boolean)=>(
    <li key={(personal?'saved:':'preset:')+row.id} className="border-t border-slate-100 py-3">
      <div className="flex items-center justify-between gap-2">
        <strong className="break-all">{row.name}</strong>
        {personal?<button type="button" disabled={busy} aria-label={row.name+' 삭제'} className="p-2 text-slate-500"
          onClick={()=>setRemove(row.id)}><Trash2 size={16}/></button>:<span className="shrink-0 text-xs text-slate-500">기존 즐겨찾기</span>}
      </div>
      <p className="my-2 break-words text-xs leading-5 text-slate-600">{describe(row.points)}</p>
      <div className="flex gap-2">
        {personal && remove===row.id ? <>
          <button type="button" className="min-h-11 flex-1 rounded-xl bg-slate-50" onClick={()=>setRemove('')}>취소</button>
          <button type="button" disabled={busy} className="min-h-11 flex-1 rounded-xl bg-slate-50 text-rose-700"
            onClick={()=>void write(row.id)}>경로만 삭제</button>
        </> : ['불러오기','역방향 적용'].map((label,i)=>(
          <button type="button" key={label} disabled={busy} className="min-h-11 flex-1 rounded-xl bg-slate-50 text-xs font-semibold"
            onClick={()=>{apply?.(routePackage(row.points,i===1));close();}}>{label}</button>
        ))}
      </div>
    </li>
  );
  return <dialog ref={dialog} aria-label="내 경로" onCancel={close} onClick={e=>e.stopPropagation()}
    className="m-auto max-h-[84dvh] w-[calc(100%-2rem)] max-w-md overflow-y-auto overscroll-contain rounded-3xl bg-white px-5 pb-4 text-sm text-slate-800 shadow-xl backdrop:bg-slate-900/40">
    <div className="sticky top-0 flex items-center justify-between bg-white py-3">
      <h3 className="text-base font-bold">내 경로</h3>
      <button type="button" aria-label="내 경로 닫기" onClick={close} className="p-3"><X size={18}/></button>
    </div>
    {current && !saved && <div className="mb-3 rounded-2xl bg-slate-50 p-3">
      <p className="break-words text-xs leading-5">{describe(current)}</p>
      <input value={name} aria-label="경로 이름" placeholder="경로 이름" maxLength={40}
        className="my-2 min-h-11 w-full rounded-xl bg-white px-3"
        onChange={e=>setName(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')e.preventDefault();}}/>
      <button type="button" disabled={!name.trim() || busy || loading} onClick={()=>void write()}
        className="min-h-11 w-full rounded-xl bg-[#1E60F3] font-semibold text-white disabled:opacity-50">이 경로 저장</button>
    </div>}
    <p role="status" className="mb-2 text-sm font-medium">{message}</p>
    {apply && <>
      <p className="mb-2 text-xs leading-5 text-slate-500">불러오면 출발지·경유지·도착지만 바뀝니다. 날짜와 고객 정보는 유지됩니다.</p>
      {loading ? <p>불러오는 중…</p> : !routes.length && !legacy.length && !message &&
        <p className="py-4 text-center text-slate-500">저장된 경로가 없습니다.</p>}
      <ul>{routes.map(row=>renderRoute(row,true))}{legacy.map(row=>renderRoute(row,false))}</ul>
    </>}
    {saved && <button type="button" className="w-full rounded-xl bg-slate-50 p-3" onClick={close}>닫기</button>}
  </dialog>;
}
