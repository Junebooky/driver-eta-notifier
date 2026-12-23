'use client';
import {useEffect,useRef,useState} from 'react';
import {Bell,ChevronDown} from 'lucide-react';
import type {LocationPreset,DriverProfile} from '@/types';
import type {ScheduleItem} from '@/data/ferrariSchedules';
import {DEFAULT_PRESET_LOCATIONS} from '@/utils/presets';
import {PointNavigation} from './PointNavigation';

type Alarm={schedule_id:string;schedule_version:number;buffer_minutes:number;duration_minutes:number;
  start_point?:{name:string};leave_at:string;state:'armed'|'sent'|'failed'};
const url='/api/driver/departures';
const clock=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
export function useDepartures(driver?:string){
  const [rows,setRows]=useState<Alarm[]>([]);
  const [error,setError]=useState(false);
  const seq=useRef(0);
  useEffect(()=>{
    setRows([]);
    if(!driver)return;
    async function refresh(){
      if(document.hidden)return;
      const id=++seq.current;
      try{
        const res=await fetch(url,{cache:'no-store'});
        const data=await res.json();
        if(!res.ok || !Array.isArray(data.rows))throw Error();
        if(id===seq.current){setRows(data.rows);setError(false);}
      }catch{if(id===seq.current)setError(true);}
    }
    void refresh();
    const timer=setInterval(refresh,60000);
    window.addEventListener('online',refresh);
    document.addEventListener('visibilitychange',refresh);
    return ()=>{seq.current++;clearInterval(timer);window.removeEventListener('online',refresh);document.removeEventListener('visibilitychange',refresh);};
  },[driver]);
  return {rows,error,update:(id:string,row?:Alarm)=>{
    seq.current++;
    setRows(prev=>[...prev.filter(r=>r.schedule_id!==id),...(row?[row]:[])]);
    setError(false);
  }};
}

export function DepartureAlert({item,presets,profile,feed}:{item:ScheduleItem;presets?:LocationPreset[];profile:DriverProfile;feed:ReturnType<typeof useDepartures>}){
  const [navigating,setNavigating]=useState(false);
  const [open,setOpen]=useState(false);
  const [source,setSource]=useState('');
  const [buffer,setBuffer]=useState(20);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const ref=useRef<HTMLDivElement>(null);
  const alarm=feed.rows.find(r=>r.schedule_id===item.id && r.schedule_version===item.version);
  const points=presets?.length?presets:DEFAULT_PRESET_LOCATIONS;
  useEffect(()=>{
    const reveal=()=>{
      if(location.hash!=='#pickup?booking='+item.id)return;
      history.replaceState(history.state,'',location.pathname+location.search);
      setOpen(true);
      requestAnimationFrame(()=>ref.current?.scrollIntoView({block:'center'}));
    };
    reveal();window.addEventListener('hashchange',reveal);
    return ()=>window.removeEventListener('hashchange',reveal);
  },[item.id]);
  async function change(remove=false){
    setBusy(true);setMessage('');
    try{
      let start;
      if(!remove){
        if(source==='gps'){
          const pos=await new Promise<GeolocationPosition>((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,reject,{timeout:8000}));
          start={name:'설정 당시 위치',lat:pos.coords.latitude,lng:pos.coords.longitude};
        }else{
          const p=points.find(p=>p.id===source);
          if(!p)throw Error('출발지를 선택해 주세요.');
          start={name:p.name,lat:p.lat,lng:p.lng};
        }
      }
      const res=await fetch(url,{method:remove?'DELETE':'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({id:item.id,version:item.version,buffer,start})});
      const data=await res.json();
      if(!res.ok || !data.ok)throw Error(data.error);
      feed.update(item.id,data.row);setOpen(false);setSource('');
    }catch(e){
      setMessage(e instanceof Error && /[가-힣]/.test(e.message)?e.message:'연결과 위치 권한을 확인해 주세요.');
    }finally{setBusy(false);}
  }
  return <div ref={ref} className="rounded-2xl bg-[#F7F9FC] px-3 text-xs text-slate-600">
    {navigating && <PointNavigation destination={{name:item.origin_name,lat:item.origin_lat,lng:item.origin_lng}}
      profile={profile} bookingId={item.id} cancel={()=>setNavigating(false)} confirm={()=>setNavigating(false)}/>}
    <button type="button" aria-expanded={open} onClick={()=>{setOpen(!open);setBuffer(alarm?.buffer_minutes??20);}}
      className="flex min-h-11 w-full items-center gap-2 text-left font-semibold text-slate-700">
      <Bell size={15}/>{alarm?alarm.state==='failed'?'출발 알림 전송 실패':alarm.state==='sent'?'출발 알림 전송 요청 완료':'권장 출발 '+clock.format(new Date(alarm.leave_at)):feed.error?'출발 알림 조회 실패':'스마트 출발 알림'}
      <ChevronDown className="ml-auto" size={15}/>
    </button>
    {open && <div className="space-y-3 pb-3">
      {alarm && <p>{alarm.start_point?.name} · 이동 {alarm.duration_minutes}분 · 도착 여유 {alarm.buffer_minutes}분</p>}
      <p>픽업지 · {item.origin_name}</p>
      {alarm && <button type="button" className="w-full rounded-xl bg-white py-3 font-semibold text-[#1E60F3]"
        onClick={()=>setNavigating(true)}>현재 위치에서 픽업지 길안내</button>}
      <div className="flex gap-2">
        <select aria-label="픽업지로 출발할 위치" className="min-w-0 flex-1 rounded-xl bg-white p-3" value={source} onChange={e=>setSource(e.target.value)}>
          <option value="">출발지 선택</option><option value="gps">현재 위치 한 번 사용</option>
          {points.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <select aria-label="도착 여유시간" className="rounded-xl bg-white p-3" value={buffer} onChange={e=>setBuffer(Number(e.target.value))}>
          {[0,5,10,15,20,30,45,60,90].map(b=><option key={b} value={b}>{b}분 여유</option>)}
        </select>
      </div>
      <p className="leading-5">출발 위치를 서버에 저장해 티맵으로 재계산합니다. 일정이 변경되면 다시 설정해 주세요.</p>
      {message && <p role="alert" className="text-rose-700">{message}</p>}
      <div className="flex gap-2">
        {alarm && <button disabled={busy} type="button" className="rounded-xl bg-white px-4" onClick={()=>change(true)}>해제</button>}
        <button disabled={busy || !source} type="button" className="flex-1 rounded-xl bg-[#1E60F3] py-3 font-semibold text-white disabled:opacity-50" onClick={()=>change()}>{busy?'처리 중…':alarm?'알림 다시 설정':'예측 후 알림 설정'}</button>
      </div>
    </div>}
  </div>;
}
