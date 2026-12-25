'use client';
import React,{useEffect,useRef,useState} from 'react';
import {CircleParking,MapPin,LocateFixed,Clock3,Accessibility,Navigation,X,Map as MapIcon} from 'lucide-react';
import type {LocationPreset,NaviProvider} from '@/types';
import type {ScheduleItem} from '@/data/ferrariSchedules';
import {located,type Point} from '@/utils/logMap';
import {kinds,type Kind,type Result} from '@/utils/nearby';
import {launchNavigationApp} from '@/utils/navigation';
import {itinerary} from '@/utils/tripGuide';
import {PlaceMap} from '../discussion/PlaceMap';

type Props={destination:LocationPreset;trips:ScheduleItem[];navi:NaviProvider};
type Center=Point & {name:string};
const pill='min-h-10 shrink-0 rounded-xl px-3 text-xs font-semibold ';
const active='bg-[#1E60F3] text-white';
const idle='bg-slate-50 text-slate-600';

export function Nearby(props:Props){
  const [kind,setKind]=useState<Kind>();
  return <section className="flex flex-wrap items-center gap-1 rounded-2xl bg-white px-3 py-2 shadow-[0_3px_16px_#0f172a08]">
    <h2 className="mr-auto flex items-center gap-1 text-sm font-bold"><MapPin size={16} className="text-[#1E60F3]"/>내 주변</h2>
    {(['parking','waiting','toilet'] as const).map((k,i)=>{
      const Icon=[CircleParking,Clock3,Accessibility][i];
      return <button key={k} className="flex min-h-11 items-center gap-1 rounded-xl px-1.5 text-xs font-medium text-slate-700" onClick={()=>setKind(k)}>
        <Icon size={15} className="text-slate-500"/>{kinds[k]}</button>;
    })}
    {kind&&<Panel {...props} initial={kind} close={()=>setKind(undefined)}/>}
  </section>;
}

function Panel({initial,destination,trips,navi,close}:Props&{initial:Kind;close:()=>void}){
  const dialog=useRef<HTMLDialogElement>(null);
  const serial=useRef(0);
  const [center,select]=useState<Center>();
  const [kind,change]=useState(initial);
  const [radius,range]=useState(1000);
  const [refresh,reload]=useState(0);
  const [loading,busy]=useState(false);
  const [message,notice]=useState('');
  const [rows,show]=useState<Result[]>([]);
  const [map,toggle]=useState(false);
  const [focus,choose]=useState('');
  const places:Center[]=[];
  const add=(p:Partial<Center>)=>{
    const name=p.name;
    if(name&&located(p)&&!places.some(v=>v.name===name&&v.lat===p.lat&&v.lng===p.lng))places.push({name,lat:p.lat,lng:p.lng});
  };
  add(destination);
  for(const trip of trips)for(const stop of itinerary(trip))if(stop.isPoiConfirmed)add(stop);
  function locate(){
    const id=++serial.current;
    select(undefined);show([]);choose('');busy(false);
    const fail=()=>{if(serial.current===id)notice('현재 위치를 확인할 수 없습니다. 위치 권한을 허용하거나 목적지를 선택해 주세요.');};
    if(!navigator.geolocation)return fail();
    notice('현재 위치 확인 중…');
    navigator.geolocation.getCurrentPosition(({coords})=>{
      if(serial.current!==id)return;
      const point={lat:coords.latitude,lng:coords.longitude};
      if(!located(point)){notice('국내 위치에서 검색할 수 있습니다. 목적지를 선택해 주세요.');return;}
      select({...point,name:'현재 위치'});
    },fail,{timeout:8500,maximumAge:30000,enableHighAccuracy:true});
  }
  useEffect(()=>{
    const el=dialog.current!;
    el.showModal();locate();
    return ()=>{serial.current++;el.close();};
  },[]);
  useEffect(()=>{
    if(!center)return;
    const ctrl=new AbortController();
    busy(true);notice('');show([]);choose('');
    const timer=setTimeout(async()=>{
      try{
        const r=await fetch('/api/driver/nearby',{method:'POST',headers:{'Content-Type':'application/json'},signal:ctrl.signal,
          body:JSON.stringify({lat:+center.lat.toFixed(4),lng:+center.lng.toFixed(4),kind,radius})});
        if(!r.ok)throw Error(r.status===429?'검색이 많습니다. 잠시 후 다시 시도해 주세요.':r.status===403?'기사 계정으로 다시 로그인해 주세요.':'주변 검색에 실패했습니다.');
        const data=await r.json();
        if(ctrl.signal.aborted)return;
        show(data.rows);
        notice([data.providerError?'시설 검색 연결 실패':'',data.teamError?'기사 제보 조회 실패':''].filter(Boolean).join(' · '));
      }catch(e){if(!ctrl.signal.aborted)notice((e as Error).message);}
      finally{if(!ctrl.signal.aborted)busy(false);}
    },180);
    return ()=>{clearTimeout(timer);ctrl.abort();};
  },[center,kind,radius,refresh]);
  const pins=center?[{id:'center',place:center.name,lat:center.lat,lng:center.lng},...rows.map(r=>({...r,place:r.name}))]:[];
  const waiting=kind==='waiting';
  const ordered=waiting?[...rows.filter(r=>r.source==='기사 제보'),...rows.filter(r=>r.source!=='기사 제보')]:rows;
  return <dialog ref={dialog} aria-label="내 주변" onCancel={close} className="m-auto max-h-[90dvh] w-[95vw] max-w-md overflow-y-auto overscroll-contain rounded-2xl bg-white p-0 text-slate-800 backdrop:bg-slate-900/30">
    <div className="sticky top-0 z-20 space-y-2 bg-white px-4 pb-2 pt-3">
      <header className="flex items-center justify-between"><h2 className="font-bold">내 주변</h2><button aria-label="내 주변 닫기" onClick={close} className="p-2"><X size={19}/></button></header>
      <div className="flex gap-2">
        <button onClick={locate} className={pill+'flex items-center gap-1 '+idle}><LocateFixed size={15}/>현재 위치</button>
        <select aria-label="목적지 주변 검색" className="min-w-0 flex-1 rounded-xl bg-slate-50 px-2 text-xs" disabled={!places.length}
          value={places.findIndex(p=>p.name===center?.name&&p.lat===center.lat&&p.lng===center.lng)} onChange={e=>{
            const p=places[Number(e.target.value)];if(p){serial.current++;select(p);}
          }}>
          <option value="-1" disabled>{places.length?'목적지·일정에서 선택':'선택 가능한 목적지 없음'}</option>
          {places.map((p,i)=><option key={i} value={i}>{p.name}</option>)}
        </select>
      </div>
      <div className="flex flex-wrap gap-1">{(Object.keys(kinds) as Kind[]).map(k=><button key={k} aria-pressed={kind===k} className={pill+'!px-2 '+(kind===k?active:idle)} onClick={()=>change(k)}>{kinds[k]}</button>)}</div>
    </div>
    <div className="space-y-3 px-4 pb-6">
      <div className="flex items-center gap-1 text-xs">
        <select aria-label="검색 반경" value={radius} onChange={e=>range(+e.target.value)} className="min-h-10 bg-white font-medium">
          {[500,1000,3000,5000].map(v=><option key={v} value={v}>반경 {v===500?'500m':v/1000+'km'}</option>)}
        </select>
        <span className="ml-auto min-w-0 truncate text-slate-500">{center?.name}</span>
        <button className={pill+'flex items-center gap-1 '+idle} aria-pressed={map} onClick={()=>{toggle(!map);choose('');}}><MapIcon size={14}/>{map?'목록':'지도'}</button>
      </div>
      <p className="text-xs leading-5 text-slate-500">{waiting?'기사 대기 제보 우선 · 주변 주차장은 대기 후보입니다. 정차 허용 여부를 확인하세요.':kind==='free'?'명칭에 무료 주차가 표시된 후보입니다. 이용 조건을 현장에서 확인하세요.':kind==='toilet'?'개방 시간과 외부인 이용 여부를 확인하세요.':'요금·만차 여부·높이 제한은 현장에서 확인하세요.'} 거리는 직선 기준입니다.</p>
      {message&&<div role="status" className="rounded-xl bg-slate-50 p-3 text-sm">{message}{center&&<button onClick={()=>reload(n=>n+1)} className="ml-2 text-[#1E60F3]">다시 검색</button>}</div>}
      {loading?<p className="py-5 text-center text-sm" role="status">주변 검색 중…</p>:center&&<>
        {!rows.length&&!message&&<div className="py-5 text-center text-sm">검색 결과가 없습니다.{radius<5000&&<button className="ml-2 text-[#1E60F3]" onClick={()=>range(radius<1000?1000:radius<3000?3000:5000)}>반경 넓히기</button>}</div>}
        {map&&!!rows.length&&<PlaceMap nearby posts={pins} focus={focus} choose={id=>choose(id==='center'?'':id)}/>}
        {focus&&<button className={pill+idle} onClick={()=>choose('')}>전체 {rows.length}곳 보기</button>}
        {ordered.filter(r=>!focus||focus===r.id).map(r=><article key={r.id} className="rounded-2xl bg-slate-50 p-3">
          <div className="flex items-center gap-2 text-xs text-slate-500"><span>{r.source}{r.date?' · '+r.date.slice(0,10):waiting?' · 주차장 후보':''}</span>
            <strong className="ml-auto text-slate-700">{r.meters<1000?r.meters+'m':(r.meters/1000).toFixed(1)+'km'}</strong></div>
          <h3 className="mt-1 break-words text-sm font-bold">{map?r.id+' · ':''}{r.name}</h3>
          <p className="mt-1 break-words text-xs leading-5">{r.address||r.note}</p>
          <div className="mt-2 flex justify-end gap-2">
            {r.address&&<button className={pill+'bg-white'} onClick={async()=>{try{await navigator.clipboard.writeText(r.address);notice('주소를 복사했습니다.');}catch{notice('주소를 길게 눌러 복사해 주세요.');}}}>주소 복사</button>}
            {r.source!=='기사 제보'?<button aria-label={r.name+' 길안내'} className={pill+'flex items-center gap-1 bg-white text-[#1E60F3]'} onClick={()=>void launchNavigationApp(navi,r)}><Navigation size={14}/>길안내</button>:
              <button className={pill+'bg-white'} onClick={()=>{toggle(true);choose(r.id);dialog.current?.scrollTo(0,0);}}>제보 위치 보기</button>}
          </div>
        </article>)}
      </>}
    </div>
  </dialog>;
}
