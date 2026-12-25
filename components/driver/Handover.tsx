'use client';
import React,{useEffect,useState,useRef} from 'react';
import {preparePhoto} from '../discussion/ReplyPhoto';
import type {ScheduleItem} from '@/data/ferrariSchedules';
import {getKstTodayDateStr} from '@/utils/dispatchConflictDetector';

type Entry={source:string;target:string;note:string;photo?:string;mine:boolean;at:string};
type Choice={id:string;day:string;time:string};
export function Handover({trip}:{trip:ScheduleItem}){
  const [open,setOpen]=useState(false);
  if(!trip.driver_id||trip.dispatch_status!=='published'||(trip.end_date||trip.date)<getKstTodayDateStr())return null;
  return <>
    <button type="button" className="rounded-xl bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700" onClick={()=>setOpen(true)}>인수인계</button>
    {open&&<Panel key={trip.id+trip.driver_id} trip={trip} close={()=>setOpen(false)}/>}
  </>;
}
function Panel({trip,close}:{trip:ScheduleItem;close:()=>void}){
  const ref=useRef<HTMLDialogElement>(null);
  const [entries,list]=useState<Entry[]>([]);
  const [choices,options]=useState<Choice[]>([]);
  const [target,select]=useState(trip.id);
  const [note,write]=useState('');
  const [photo,image]=useState('');
  const [busy,lock]=useState(false);
  const [status,say]=useState('');
  const [ready,enable]=useState(false);
  function choose(id:string,rows=entries){
    const current=rows.find(e=>e.mine&&e.source===trip.id&&e.target===id);
    select(id);write(current?.note||'');image(current?.photo?'data:image/jpeg;base64,'+current.photo:'');
  }
  async function request(action:string){
    const res=await fetch('/api/driver/handover',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({trip:trip.id,actor:trip.driver_id,action,target,note,photo:action==='save'?photo:undefined})});
    if(!res.ok)throw Error(res.status===403?'배차가 변경되었거나 접근 기간이 끝났습니다.':'연결과 입력 내용을 확인해 주세요.');
    return res.json();
  }
  useEffect(()=>{
    const d=ref.current!;
    d.showModal();
    let active=true;
    async function refresh(){
      try{
        const r=await request('read');
        if(!active)return;
        list(r.entries);options(r.choices);
        if(!readyOnce){choose(trip.id,r.entries);readyOnce=true;}
        enable(true);
      }catch(e){if(active){list([]);enable(false);write('');image('');say((e as Error).message);}}
    }
    let readyOnce=false;
    void refresh();
    const timer=setInterval(refresh,30000);
    const visible=()=>{if(!document.hidden)void refresh();};
    document.addEventListener('visibilitychange',visible);
    return ()=>{active=false;clearInterval(timer);document.removeEventListener('visibilitychange',visible);d.close();};
  },[trip.id,trip.driver_id]);
  async function save(action:string){
    lock(true);
    try{
      await request(action);
      const r=await request('read');list(r.entries);choose(target,r.entries);
      say(action==='save'?'인수인계를 저장했습니다.':'삭제했습니다.');
    }catch(e){say((e as Error).message);}finally{lock(false);}
  }
  return <dialog ref={ref} onCancel={close} aria-label="비공개 인수인계" className="m-auto max-h-[85dvh] w-[92vw] max-w-md space-y-4 overflow-y-auto rounded-2xl bg-white p-5 text-sm text-slate-800 backdrop:bg-slate-900/30">
    <header className="flex justify-between"><strong>비공개 인수인계</strong><button onClick={close}>닫기</button></header>
    <p className="text-xs text-slate-500">{trip.date} · {trip.vehicle_plate} · {trip.destination_name}</p>
    {entries.filter(e=>!e.mine||e.source!==trip.id).map(e=><article key={e.at+e.source} className="rounded-xl bg-slate-50 p-3">
      <strong>받은 인수인계</strong><p className="whitespace-pre-wrap break-words">{e.note}</p>
      {e.photo&&<img alt="인수인계 사진" className="mt-2 w-full rounded-xl" src={'data:image/jpeg;base64,'+e.photo}/>}
    </article>)}
    {status&&<p role="status">{status}</p>}
    {ready&&<fieldset disabled={busy} className="space-y-3">
      <select className="w-full rounded-xl bg-slate-50 p-3" aria-label="인수 일정" value={target} onChange={e=>{choose(e.target.value);say('');}}>
        <option value={trip.id}>현재 일정 · 교체 기사에게 전달</option>
        {choices.map(c=><option key={c.id} value={c.id}>{c.day} {c.time} · 같은 행사 및 차량</option>)}
      </select>
      <p className="text-xs text-slate-500">해당 일정의 담당 기사만 받습니다. 종료일 이후에는 열 수 없습니다. 고객 이름·연락처·얼굴은 제외해 주세요.</p>
      <textarea aria-label="인수인계 메모" className="w-full rounded-xl bg-slate-50 p-3" rows={5} maxLength={1200} value={note} onChange={e=>write(e.target.value)} placeholder="승하차 위치, 대기 장소, 진입·복귀 경로, 변경 사항"/>
      {photo?<div><img src={photo} alt="첨부 사진" className="max-h-48"/><button onClick={()=>image('')}>사진 빼기</button></div>:
        <label className="block text-xs">현장 사진 첨부<input className="mt-2 block w-full" type="file" accept="image/jpeg,image/png,image/webp" onChange={async e=>{
          const f=e.target.files?.[0];if(!f)return;lock(true);
          try{image(await preparePhoto(f));}catch{say('12MB 이하 JPG, PNG, WebP를 선택해 주세요.');}finally{lock(false);}
        }}/></label>}
      <div className="flex gap-2">
        {entries.some(e=>e.mine&&e.source===trip.id&&e.target===target)&&<button onClick={()=>confirm('인수인계를 삭제할까요?')&&void save('remove')}>삭제</button>}
        <button className="flex-1 rounded-xl bg-[#1E60F3] p-3 text-white disabled:opacity-40" disabled={!note.trim()} onClick={()=>void save('save')}>인수인계 저장</button>
      </div>
    </fieldset>}
  </dialog>;
}
