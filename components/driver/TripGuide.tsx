'use client';
import {createContext,useContext,useEffect,useRef,useState,type ReactNode} from 'react';
import type {ScheduleItem} from '@/data/ferrariSchedules';
import type {FieldKnowledgeItem} from '@/types/fieldKnowledge';
import {reference,assigned,clearance,guideFor,itinerary,type FleetHeight} from '@/utils/tripGuide';
import {fieldKnowledgeGuideRows} from '@/utils/fieldKnowledgeGuideDisplay';
import {destinationPlaces,isDestinationTip,type Place,type Post} from '@/utils/discussion';
import {getEventRouteLegs,scheduleToEventRoute,type DriverEventLeg} from '@/utils/driverEventFavorites';
import {MapPin,X,ChevronRight} from 'lucide-react';

const api='/api/fleet/heights';
async function fleet():Promise<FleetHeight[]>{
  const res=await fetch(api,{cache:'no-store'});
  if(!res.ok)throw Error();
  return (await res.json()).vehicles;
}
function Spec({car}:{car?:FleetHeight}){
  const spec=reference(car);
  if(!spec)return null;
  return <p className="my-1 text-xs leading-5 text-slate-600">
    {spec.mm?'공개 제원 '+spec.mm.toLocaleString('ko-KR')+'mm · ':''}{spec.label}
    {spec.source.startsWith('https://')&&<a href={spec.source} target="_blank" rel="noreferrer" className="ml-2 underline">출처</a>}
    {!car?.measured_height_mm&&<span className="block">연식·특장에 따라 다릅니다. 진입 전 실제 높이를 확인하세요.</span>}
  </p>;
}
export function HeightEditor({id,plate}:{id:string;plate:string}){
  const [row,setRow]=useState<FleetHeight>();
  const [input,setInput]=useState('');
  const [status,setStatus]=useState('조회 중');
  const [busy,setBusy]=useState(false);
  useEffect(()=>{
    let live=true;
    fleet().then(rows=>{
      if(!live)return;
      const current=rows.find(v=>v.id===id&&v.plate.replace(/\s/g,'')===plate.replace(/\s/g,''));
      if(!current)throw Error();
      setRow(current);setInput(String(current.measured_height_mm??''));setStatus('');
    }).catch(()=>{if(live)setStatus('차량 제원 조회 실패');});
    return ()=>{live=false;};
  },[id,plate]);
  return <form className="mb-3 rounded-xl bg-slate-50 p-3 text-xs" onSubmit={async e=>{
    e.preventDefault();
    if(!row||busy)return;
    setBusy(true);
    try{
      const res=await fetch(api,{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({id,plate:row.plate,previous:row.measured_height_mm,height:input?Number(input):null})});
      if(!res.ok){setStatus(res.status===409?'차량 정보 변경됨 · 새로고침해 주세요.':'저장 실패');return;}
      setRow((await res.json()).vehicle);setStatus('저장 완료');
    }catch{setStatus('저장 실패');}finally{setBusy(false);}
  }}>
    <Spec car={row}/>
    <label className="flex flex-wrap items-center gap-2">실측 전고 (mm)
      <input type="number" min="1000" max="5000" step="1" disabled={!row||busy} placeholder="미확인" className="w-24 rounded-lg bg-white p-2" value={input}
        onChange={e=>{setInput(e.target.value);setStatus('');}}/>
      <button disabled={!row||busy||String(row.measured_height_mm??'')===input} className="rounded-lg bg-white p-2 font-semibold text-[#1E60F3] disabled:text-slate-400">전고 저장</button>
      <span role="status">{status}</span>
    </label>
    <p className="mt-1 text-slate-500">지붕 장착물 포함 · 빈칸으로 저장하면 미확인으로 변경됩니다.</p>
  </form>;
}

type GuideState={rows:FleetHeight[];items:FieldKnowledgeItem[];open:(trip:ScheduleItem,index:number)=>void};
const Context=createContext<GuideState|null>(null);
type Props={driver:string;items:FieldKnowledgeItem[];children:ReactNode;discuss:(targets:Place[])=>void;navigate:(trip:ScheduleItem,leg:DriverEventLeg)=>void};
export function TripGuides({driver,items,children,discuss,navigate}:Props){
  const [rows,setRows]=useState<FleetHeight[]>([]);
  const [selected,setSelected]=useState<{trip:ScheduleItem;index:number}>();
  useEffect(()=>{
    let n=0;
    function update(){
      const seq=++n;
      fleet().then(data=>{if(seq===n)setRows(data);}).catch(()=>{if(seq===n)setRows([]);});
    }
    if(!driver)return;
    update();
    window.addEventListener('focus',update);
    const timer=setInterval(()=>{if(!document.hidden)update();},60000);
    return ()=>{n++;clearInterval(timer);window.removeEventListener('focus',update);};
  },[driver]);
  return <Context.Provider value={{items,rows,open:(trip,index)=>setSelected({trip,index})}}>
    {children}
    {selected&&<GuidePanel key={selected.trip.id+':'+selected.index} {...selected} driver={driver}
      close={()=>setSelected(undefined)} discuss={discuss} navigate={navigate}/>}
  </Context.Provider>;
}

export function GuideLink({trip,index,children}:{trip:ScheduleItem;index:number;children:ReactNode}){
  const ctx=useContext(Context);
  if(!ctx||trip.status==='cancelled'||trip.dispatch_status==='cancelled')return children;
  return <button type="button" className="min-w-0 break-words text-left underline decoration-slate-300 underline-offset-4"
    onClick={()=>ctx.open(trip,index)}>{children}</button>;
}

export function Briefing({trips}:{trips:ScheduleItem[]}){
  const ctx=useContext(Context);
  if(!trips.length||!ctx)return null;
  return <section className="space-y-3 rounded-2xl bg-white p-4 shadow-[0_3px_16px_#0f172a08]">
    <h2 className="text-sm font-bold">오늘의 운행 브리핑</h2>
    {trips.map(trip=>{
      const car=assigned(trip,ctx.rows);
      const stops=itinerary(trip);
      return <div key={trip.id} className="space-y-2 text-sm">
        <p className="flex flex-wrap items-baseline gap-2"><strong>{trip.pickup_time||'시간 미정'}</strong>
          <span className="text-xs text-slate-500">{trip.vehicle_plate||car?.plate||'차량 미지정'} · {car?.model||trip.vehicle_model||'차종 미확인'}</span></p>
        {trip.flight&&<p className="text-xs text-slate-600">항공편 {trip.flight}</p>}
        {trip.notes&&<p className="whitespace-pre-wrap break-words text-xs text-slate-600">{trip.notes}</p>}
        <div className="rounded-xl bg-slate-50">
          {stops.map((stop,i)=>{
            const guide=guideFor(stop,ctx.items);
            const check=clearance(car,guide,trip.vehicle_model);
            const tip=guide&&fieldKnowledgeGuideRows(guide).find(r=>r.key==='restrictions'||r.key==='pickup');
            return <button key={i} onClick={()=>ctx.open(trip,i)} className="flex min-h-11 w-full items-center gap-2 px-3 py-2 text-left">
              <span className="shrink-0 text-xs text-slate-500">{!i?'출발':i===stops.length-1?'도착':'경유 '+i}</span>
              <span className="min-w-0 flex-1 break-words">{stop.time&&i>0?stop.time+' ':''}{stop.name||'장소 미지정'}
                {check.reason&&<strong className="block text-xs text-rose-700">{check.reason}</strong>}
                {(stop.notes||tip)&&<span className="block text-xs text-slate-600">{stop.notes||tip?.value}</span>}
              </span><ChevronRight size={15} className="shrink-0 text-slate-400"/>
            </button>;
          })}
        </div>
      </div>;
    })}
  </section>;
}

function GuidePanel({trip,index,driver,close,discuss,navigate}:Pick<Props,'driver'|'discuss'|'navigate'>&{trip:ScheduleItem;index:number;close:()=>void}){
  const ctx=useContext(Context)!;
  const dialog=useRef<HTMLDialogElement>(null);
  const [tips,setTips]=useState<Post[]>([]);
  const [failed,setFailed]=useState(false);
  const stop=itinerary(trip)[index];
  const car=assigned(trip,ctx.rows);
  const guide=guideFor(stop,ctx.items);
  const check=clearance(car,guide,trip.vehicle_model);
  const legs=getEventRouteLegs(scheduleToEventRoute(trip));
  const leg=legs[index>0?index-1:0];
  const targets=destinationPlaces({name:stop.name||'',shortName:stop.name||'',category:'CUSTOM',lat:stop.lat??NaN,lng:stop.lng??NaN});
  const places=JSON.stringify(targets);
  const photos=Array.from(new Set([guide?.imageUrl,...guide?.photos||[]].filter((x):x is string=>!!x)));
  useEffect(()=>{dialog.current?.showModal();},[]);
  useEffect(()=>{
    if(places==='[]'||!driver)return;
    const ctrl=new AbortController();
    fetch('/api/discussion',{method:'POST',headers:{'Content-Type':'application/json'},signal:ctrl.signal,
      body:JSON.stringify({action:'today',filter:'destination',places:JSON.parse(places),actor:driver,preview:true})})
      .then(r=>r.json()).then(r=>{
        if(!r.ok||r.actor!==driver)throw Error();
        setTips(r.data.filter((p:Post)=>isDestinationTip(p,JSON.parse(places))));
      }).catch(()=>{if(!ctrl.signal.aborted)setFailed(true);});
    return ()=>ctrl.abort();
  },[driver,places]);
  return <dialog ref={dialog} onCancel={close} className="m-auto max-h-[85dvh] w-[94vw] max-w-md overscroll-contain rounded-2xl bg-white p-0 text-slate-800 backdrop:bg-slate-900/30">
    <header className="sticky top-0 z-10 flex items-center gap-2 bg-white p-4">
      <MapPin size={18}/><h2 className="min-w-0 flex-1 break-words font-bold">{stop.name} 의전 가이드</h2>
      <button aria-label="가이드 닫기" className="p-2" onClick={close}><X size={18}/></button>
    </header>
    <div className="space-y-4 px-4 pb-5 text-sm">
      {stop.address&&<p className="text-xs text-slate-500">{stop.address}</p>}
      <section className="space-y-1 rounded-xl bg-slate-50 p-3">
        <strong>{car?.plate||trip.vehicle_plate||'차량 미지정'} · {car?.model||trip.vehicle_model||'차종 미확인'}</strong>
        <p>{check.dimensions}</p><Spec car={car}/>
        <p className={check.reason?'font-bold text-rose-700':'text-xs text-slate-600'}>{check.reason||check.detail}</p>
      </section>
      {stop.notes&&<p className="break-words">{stop.notes}</p>}
      {guide?<section className="space-y-3">
        <h3 className="font-bold">본사 안내 · {guide.title}</h3>
        <p className="text-xs text-slate-500">{guide.updatedAt.slice(0,10)} 수정</p>
        <p>{guide.description}</p>
        {fieldKnowledgeGuideRows(guide).map(r=><div key={r.key}><strong className="text-xs text-slate-500">{r.label}</strong><p className="whitespace-pre-wrap break-words">{r.value}</p></div>)}
        {photos.map(src=><img key={src} alt="본사 현장 사진" loading="lazy" className="w-full rounded-xl" src={src}/>)}
      </section>:<p className="text-xs text-slate-500">이 장소와 일치하는 본사 안내를 확인하지 못했습니다.</p>}
      {!!targets.length&&driver&&<section className="space-y-3">
        <h3 className="font-bold">기사 현장 정보</h3>
        {failed&&<p>현장 정보를 불러오지 못했습니다.</p>}
        {tips.map(p=><article key={p.id} className="space-y-1 rounded-xl bg-slate-50 p-3">
          <p className="text-xs text-slate-500">{p.author_name} · {p.updated_at.slice(0,10)} 작성·수정</p>
          <strong>{p.title}</strong><p className="whitespace-pre-wrap break-words">{p.body}</p>
          {p.photo&&<img alt="기사 현장 사진" className="w-full rounded-xl" src={'/api/discussion?photo=1&id='+p.id}/>}
        </article>)}
        <button className="min-h-11 w-full rounded-xl bg-slate-50 font-medium text-[#1E60F3]" onClick={()=>{close();discuss(targets);}}>장소 토론 · 사진 공유</button>
      </section>}
      {leg?.ready&&!leg.samePlace&&<button className="min-h-11 w-full rounded-xl bg-[#1E60F3] p-3 text-white" onClick={()=>{close();navigate(trip,leg);}}>{leg.origin.name} → {leg.destination.name} 길안내</button>}
    </div>
  </dialog>;
}
