'use client';

import { useEffect, useState } from 'react';

async function settings(method:string,body?:unknown){
  const res=await fetch('/api/driver/push',{method,cache:'no-store',credentials:'same-origin',
    headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const json=await res.json();
  if(!res.ok || !json.ok)throw Error(json.error || '알림 설정을 확인하지 못했습니다.');
  return json;
}
export function DriverPushSettings({driver}:{driver:string}){
  const [key,setKey]=useState('');
  const [busy,setBusy]=useState(true);
  const [enabled,setEnabled]=useState(false);
  const [message,setMessage]=useState('');
  useEffect(()=>{
    let active=true;
    async function init(){
      if(!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window))
        throw Error('iPhone은 Safari에서 홈 화면에 추가한 뒤 앱을 열어 주세요. 다른 기기는 푸시 지원 브라우저를 사용해 주세요.');
      const info=await settings('GET');
      if(!info.key || info.driver!==driver)throw Error('알림 서비스를 사용할 수 없습니다.');
      const sub=await (await navigator.serviceWorker.getRegistration('/'))?.pushManager.getSubscription();
      const on=sub && (await settings('POST',{action:'check',endpoint:sub.endpoint})).enabled;
      if(active){setKey(info.key);setEnabled(Boolean(on));}
    }
    init().catch(e=>{if(active)setMessage(e.message);}).finally(()=>{if(active)setBusy(false);});
    return ()=>{active=false;};
  },[driver]);

  async function change(mode:'enable'|'disable'|'test'){
    setBusy(true);setMessage('');
    try{
      if(mode==='enable' && await Notification.requestPermission()!=='granted'){
        setMessage('알림이 허용되지 않았습니다. 기기의 알림 권한을 확인해 주세요.');return;
      }
      await navigator.serviceWorker.register('/driver-push.js',{scope:'/',updateViaCache:'none'});
      const manager=(await navigator.serviceWorker.ready).pushManager;
      let sub=await manager.getSubscription();
      if(mode==='enable'){
        if(sub)await sub.unsubscribe();
        const bytes=Uint8Array.from(atob(key.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
        sub=await manager.subscribe({userVisibleOnly:true,applicationServerKey:bytes});
        try{await settings('POST',{action:'subscribe',...sub.toJSON()});}
        catch(e){await sub.unsubscribe();throw e;}
        setEnabled(true);
      }else if(mode==='disable'){
        if(sub){
          await settings('DELETE',{endpoint:sub.endpoint});
          await sub.unsubscribe();
        }
        setEnabled(false);
      }else if(sub){
        await settings('POST',{action:'test',endpoint:sub.endpoint});
        setMessage('테스트 알림 전송을 요청했습니다. 기기에서 확인해 주세요.');
      }else{setEnabled(false);setMessage('알림을 다시 켜 주세요.');}
    }catch(e){
      setMessage(e instanceof Error && /[가-힣]/.test(e.message)?e.message:'처리하지 못했습니다. 연결과 알림 권한을 확인해 주세요.');
    }finally{setBusy(false);}
  }
  return <section className="space-y-2 rounded-2xl bg-slate-50 px-4 py-3 text-xs text-slate-500">
    <div className="flex items-center justify-between gap-2">
      <h3 className="text-sm font-semibold text-slate-800">이 기기 운행·토론 알림</h3>
      {key && <button type="button" role="switch" aria-checked={enabled} aria-label="이 기기 운행·토론 알림" disabled={busy}
        onClick={()=>void change(enabled?'disable':'enable')}
        className="rounded-xl bg-white px-4 py-2 text-[#1E60F3] disabled:opacity-50">{enabled?'알림 끄기':'알림 켜기'}</button>}
    </div>
    <p>스마트 출발, 일정 재확인, 운행 종료 후 일지 작성, 일지 보완 요청, 댓글·답글·멘션</p>
    {enabled && <button type="button" disabled={busy} onClick={()=>void change('test')} className="py-2 font-medium text-[#1E60F3]">테스트 알림 받기</button>}
    {message && <p role="status">{message}</p>}
  </section>;
}
