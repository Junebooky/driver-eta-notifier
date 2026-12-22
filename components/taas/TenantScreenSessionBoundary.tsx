'use client';
import {Fragment,useEffect,useRef,useState,type ReactNode} from 'react';
import {browserTenantAuth} from '@/lib/auth/tenantBrowserAuth';
import {createTenantScreenSession,type TenantScreenPortal,type TenantScreenReady,type TenantScreenState} from '@/lib/auth/tenantScreenSession';
import {tenantCacheScope} from '@/lib/taas/tenantResponseCache';

/** Candidate only. Host/org must come from verified server ingress, and renderScoped
 * must use only reviewed tenant-scoped APIs. Do not wrap legacy VIP screens.
 * This component is intentionally not mounted by SessionGate or any live route. */
export function TenantScreenSessionBoundary({hostname,orgId,portal,renderScoped}:{
 hostname:string;orgId:string;portal:TenantScreenPortal;renderScoped:(ready:TenantScreenReady)=>ReactNode;
}){
 const scope=JSON.stringify([hostname,orgId,portal]);
 const [snapshot,setSnapshot]=useState<{scope:string;state:TenantScreenState}|null>(null);
 const controller=useRef<{scope:string;value:ReturnType<typeof createTenantScreenSession>}|null>(null);
 const state:TenantScreenState=snapshot?.scope===scope?snapshot.state:{kind:'blocked'};
 useEffect(()=>{
  const value=createTenantScreenSession({
   hostname,orgId,portal,now:()=>Math.floor(Date.now()/1000),
   createAuth:onInvalidate=>browserTenantAuth(hostname,orgId,onInvalidate),
   schedule:(delay,work)=>{const id=window.setTimeout(work,delay);return ()=>window.clearTimeout(id);},
   onState:next=>setSnapshot({scope,state:next}),
  });
  controller.current={scope,value};
  const sync=()=>{void value.setVisible(document.visibilityState!=='hidden');};
  const hide=()=>{void value.setVisible(false);};
  sync();
  document.addEventListener('visibilitychange',sync);
  window.addEventListener('focus',sync);
  window.addEventListener('pageshow',sync);
  window.addEventListener('pagehide',hide);
  window.addEventListener('online',sync);
  return ()=>{
   document.removeEventListener('visibilitychange',sync);
   window.removeEventListener('focus',sync);
   window.removeEventListener('pageshow',sync);
   window.removeEventListener('pagehide',hide);
   window.removeEventListener('online',sync);
   value.dispose();
   if(controller.current?.value===value)controller.current=null;
  };
 },[hostname,orgId,portal,scope]);
 if(state.kind==='ready'){
  return <Fragment key={tenantCacheScope(state.session)}>{renderScoped(state)}</Fragment>;
 }
 const message=state.kind==='wrong-portal'?'이 계정은 해당 화면에 접근할 수 없습니다.':
  state.kind==='signed-out'?'업체 계정으로 로그인해 주세요.':
  state.kind==='unavailable'?'업체 세션을 확인할 수 없습니다.':'업체 세션을 확인해 주세요.';
 return <main className="m-auto w-full max-w-md p-8 text-center">
  <p role="status" className="mb-4 text-sm text-slate-600">{message}</p>
  <button type="button" className="rounded-xl bg-[#1E60F3] px-5 py-3 text-sm font-bold text-white"
   onClick={()=>{if(controller.current?.scope===scope)void controller.current.value.reconcile();}}>다시 확인</button>
 </main>;
}
