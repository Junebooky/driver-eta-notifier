'use client';
import { useEffect,useState } from 'react';
import { labels } from '@/utils/driverOperations';
import { flushWrites, cancelChain, pendingWrites, QUEUE_CHANGED, sendWrite, type PendingWrite } from '@/utils/driverOutbox';
import { ensureClientAuth } from '@/utils/cockpitClientAuth';

export function DriverSyncStatus({driver}:{driver:string}){
  const [items,setItems]=useState<PendingWrite[]>([]);
  const [offline,setOffline]=useState(false);
  const [error,setError]=useState('');
  const [expanded,setExpanded]=useState(false);
  useEffect(()=>{
    let active=true, busy=false;
    function refresh(){
      if(!active)return;
      setOffline(!navigator.onLine);
      try{setItems(pendingWrites(driver));setError('');}
      catch{setError('기기 저장 공간을 확인해 주세요.');}
    }
    async function sync(immediate=false){
      refresh();
      if(busy || !navigator.onLine || document.hidden)return;
      busy=true;
      try{
        if(!pendingWrites(driver).some(i=>!i.blocked && (immediate||i.next<=Date.now())))return;
        const session=await ensureClientAuth(undefined,undefined,{force:true});
        if(active && session.authenticated && session.driverId===driver && !session.reportDevice)
          await flushWrites(driver,immediate);
      }catch{if(active)setError('전송 대기 내역을 확인해 주세요.');}
      finally{busy=false;}
    }
    const resume=()=>void sync(true);
    const timer=setInterval(()=>void sync(),10000);
    window.addEventListener('online',resume);
    window.addEventListener('offline',refresh);
    window.addEventListener('storage',refresh);
    window.addEventListener(QUEUE_CHANGED,refresh);
    document.addEventListener('visibilitychange',resume);
    resume();
    return ()=>{
      active=false;clearInterval(timer);
      window.removeEventListener('online',resume);
      window.removeEventListener('offline',refresh);
      window.removeEventListener('storage',refresh);
      window.removeEventListener(QUEUE_CHANGED,refresh);
      document.removeEventListener('visibilitychange',resume);
    };
  },[driver]);
  if(!offline&&!items.some(item=>item.offline || item.blocked || item.attempts || Date.now()-item.created>1500)&&!error)return null;
  const blocked=items.filter(i=>i.blocked).length;
  return <section className="mx-3 mt-2 rounded-2xl bg-slate-50 px-4 py-3 text-sm text-slate-700">
    <button type="button" className="flex w-full justify-between gap-2 text-left" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>
      <span role="status">{error || [offline?'오프라인':'',items.length?'전송 대기 '+items.length+'건':'',blocked?'확인 필요 '+blocked+'건':''].filter(Boolean).join(' · ')}</span>
      <span className="shrink-0 text-[#1E60F3]">{expanded?'접기':'내역'}</span>
    </button>
    {expanded && <div className="mt-2 space-y-3">
      <p className="text-xs text-slate-500">일정, 운행 단계, 일지 초안은 연결되면 다시 전송합니다. 일지 최종 제출은 직접 진행해 주세요.</p>
      {items.map((item,index)=><div key={item.key} className="rounded-xl bg-white p-3">
        <p>{item.kind==='schedule'?`${item.body.date} ${item.body.pickup_time.slice(0,5)} · ${item.body.customer_name}`:item.kind==='operation'
          ? `${item.body.date} ${item.body.pickup} · ${labels[item.body.status]}`
          :`${item.body.drivingDate} · 운행일지 초안`}</p>
        {item.blocked && <p className="mt-1 text-xs text-rose-700">{item.blocked}</p>}
        <div className="mt-2 flex gap-4">
          <button type="button" disabled={offline || (item.kind==='operation' && items.slice(0,index).some(p=>p.kind==='operation' && p.body.scheduleId===item.body.scheduleId))} className="text-[#1E60F3] disabled:text-slate-400" onClick={()=>void sendWrite(item,true).catch(()=>setError('다시 전송하지 못했습니다.'))}>재시도</button>
          {item.blocked && <button type="button" onClick={()=>{if(confirm(item.kind==='operation'?'이 일정의 미전송 운행 단계를 모두 삭제할까요? 서버 기록은 유지됩니다.':'대기 목록에서 이 요청을 삭제할까요? 서버 기록은 유지됩니다.'))cancelChain(item);}}>대기 취소</button>}
        </div>
      </div>)}
    </div>}
  </section>;
}
