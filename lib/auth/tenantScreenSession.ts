import {parseTenantSessionView,type TenantSessionState,type TenantSessionView} from './tenantSessionCache';
import type {CacheLease} from '../taas/tenantResponseCache';

export type TenantScreenPortal='driver'|'hq';
export type TenantScreenReady={kind:'ready';session:TenantSessionView;cache:CacheLease};
export type TenantScreenState=TenantScreenReady|{kind:'blocked'|'signed-out'|'unavailable'|'wrong-portal'};
type AuthAdapter={current:()=>TenantSessionState;invalidate:()=>void;reconcile:()=>Promise<TenantSessionState>;dispose:()=>void};
type Options={
 hostname:string;orgId:string;portal:TenantScreenPortal;now:()=>number;
 createAuth:(onInvalidate:()=>void)=>AuthAdapter|null;
 schedule:(delayMs:number,work:()=>void)=>()=>void;
 onState:(state:TenantScreenState)=>void;
};

/** Presentation lifecycle only, not an authorization boundary. Never mount a legacy
 * VIP data reader behind this gate: every business request still requires a
 * tenant-scoped server API. No credentials, storage or route activation here. */
export function createTenantScreenSession(o:Options){
 let state:TenantScreenState={kind:'blocked'},visible=false,disposed=false,generation=0;
 let cancelTimer:(()=>void)|null=null;
 let pending:{generation:number;promise:Promise<void>}|null=null;
 const clearTimer=()=>{cancelTimer?.();cancelTimer=null;};
 function publish(next:TenantScreenState){
  if(disposed)return;
  clearTimer();state=next;o.onState(next);
 }
 let auth:AuthAdapter|null=null;
 try{
  // Cross-tab messages invalidate the view; they cannot authenticate it.
  auth=o.createAuth(()=>publish({kind:'blocked'}));
 }catch{/* fail closed */}
 function block(){
  generation++;pending=null;
  try{auth?.invalidate();}finally{publish({kind:'blocked'});}
 }
 function reconcile():Promise<void>{
  if(disposed||!visible)return Promise.resolve();
  if(pending?.generation===generation)return pending.promise;
  const g=++generation;
  publish({kind:'blocked'});
  if(!auth){publish({kind:'unavailable'});return Promise.resolve();}
  const adapter=auth;
  const active=()=>!disposed&&visible&&g===generation;
  const promise=Promise.resolve().then(async()=>{
   if(!active())return;
   try{
    const result=await adapter.reconcile();
    if(!active())return;
    // A late result is not authority; the adapter must still own this exact lease.
    if(adapter.current()!==result||result.kind==='superseded'||result.kind==='blocked'){
     publish({kind:'blocked'});return;
    }
    if(result.kind!=='ready'){
     publish({kind:result.kind==='signed-out'?'signed-out':'unavailable'});return;
    }
    const session=parseTenantSessionView(result.session,o.hostname,o.orgId,o.now());
    if(!session){adapter.invalidate();publish({kind:'unavailable'});return;}
    const correctPortal=o.portal==='driver'?session.role==='driver':session.role==='company_admin'||session.role==='company_owner';
    if(!correctPortal){adapter.invalidate();publish({kind:'wrong-portal'});return;}
    publish({kind:'ready',session:Object.freeze(session),cache:result.cache});
    if(!active())return;
    const remaining=Math.max(0,(session.expiresAt-o.now())*1000);
    cancelTimer=o.schedule(Math.min(remaining,2_147_000_000),()=>{
     if(!active())return;
     block();void reconcile();
    });
   }catch{if(active()){adapter.invalidate();publish({kind:'unavailable'});}}
  }).finally(()=>{if(pending?.generation===g)pending=null;});
  pending={generation:g,promise};return promise;
 }
 return {
  current:()=>state,
  setVisible(next:boolean):Promise<void>{
   if(disposed)return Promise.resolve();
   visible=next;
   if(!next){block();return Promise.resolve();}
   return reconcile();
  },
  reconcile,
  dispose(){
   if(disposed)return;
   disposed=true;generation++;pending=null;clearTimer();
   state={kind:'blocked'};auth?.dispose();
  },
 };
}
