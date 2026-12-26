import test from 'node:test';
import assert from 'node:assert/strict';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createTenantScreenSession,type TenantScreenPortal} from '../lib/auth/tenantScreenSession';
import type {TenantSessionState,TenantSessionView} from '../lib/auth/tenantSessionCache';
import {TenantScreenSessionBoundary} from '../components/taas/TenantScreenSessionBoundary';
const host='chauffeur.example.test',org='chauffeur_service';
const id=(n:number)=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const driver:TenantSessionView={hostname:host,orgId:org,userId:id(1),sessionId:id(2),role:'driver',driverId:id(3),expiresAt:200,home:'/'};
function fixture(portal:TenantScreenPortal='driver'){
 let now=100,calls=0,state:TenantSessionState={kind:'blocked'},reply:TenantSessionState;
 let notify=()=>{},timer:(()=>void)|null=null;
 let reader:()=>Promise<TenantSessionState>;
 const cache={get:<T>(_key:string):T|undefined=>undefined,set:()=>true,remove:()=>true};
 const ready=(session:TenantSessionView):TenantSessionState=>({kind:'ready',session,cache});
 reply=ready(driver);reader=async()=>reply;
 let disposed=false;
 const gate=createTenantScreenSession({hostname:host,orgId:org,portal,now:()=>now,
  createAuth:onInvalidate=>{notify=onInvalidate;return {
   current:()=>state,
   invalidate:()=>{state={kind:'blocked'};notify();},
   async reconcile(){calls++;state={kind:'blocked'};notify();state=await reader();return state;},
   dispose(){disposed=true;state={kind:'blocked'};},
  };},
  schedule:(delay,work)=>{assert.ok(delay>=0);timer=work;return ()=>{if(timer===work)timer=null;};},onState:()=>{},
 });
 return {gate,ready,calls:()=>calls,disposed:()=>disposed,reply:(r:TenantSessionState)=>{reply=r;},
  read:(fn:()=>Promise<TenantSessionState>)=>{reader=fn;},
  remote:()=>{state={kind:'blocked'};notify();},
  tick:(t:number)=>{now=t;const f=timer;timer=null;f?.();}};
}
test('visible screen waits for server session and duplicate focus events share a check',async()=>{
 const f=fixture();assert.equal(f.gate.current().kind,'blocked');
 const first=f.gate.setVisible(true),second=f.gate.setVisible(true);assert.equal(first,second);
 await first;assert.equal(f.calls(),1);assert.equal(f.gate.current().kind,'ready');
 f.remote();assert.equal(f.gate.current().kind,'blocked');
 await f.gate.reconcile();assert.equal(f.gate.current().kind,'ready');
 f.gate.dispose();assert.equal(f.disposed(),true);
});
test('hidden screen rejects a late result, then independently verifies on visibility',async()=>{
 const f=fixture();let resolve!:(s:TenantSessionState)=>void;
 f.read(()=>new Promise(r=>{resolve=r;}));const first=f.gate.setVisible(true);await Promise.resolve();
 await f.gate.setVisible(false);resolve(f.ready(driver));await first;
 assert.equal(f.gate.current().kind,'blocked');
 f.read(async()=>({kind:'signed-out'}));await f.gate.setVisible(true);
 assert.equal(f.gate.current().kind,'signed-out');f.gate.dispose();
});
test('role and host/org mismatch cannot open a screen',async()=>{
 const hq=fixture('hq');await hq.gate.setVisible(true);assert.equal(hq.gate.current().kind,'wrong-portal');
 hq.reply(hq.ready({...driver,role:'company_admin',driverId:null,home:'/hq?tab=dashboard'}));
 await hq.gate.reconcile();assert.equal(hq.gate.current().kind,'ready');
 hq.reply(hq.ready({...driver,orgId:'another_org'}));await hq.gate.reconcile();assert.equal(hq.gate.current().kind,'unavailable');
 hq.gate.dispose();
});
test('expiry blocks immediately and performs one new verification, no ready state after disposal',async()=>{
 const f=fixture();await f.gate.setVisible(true);assert.equal(f.gate.current().kind,'ready');
 f.reply({kind:'signed-out'});f.tick(200);assert.equal(f.gate.current().kind,'blocked');
 await f.gate.reconcile();assert.equal(f.gate.current().kind,'signed-out');assert.equal(f.calls(),2);
 f.gate.dispose();await f.gate.setVisible(true);assert.equal(f.gate.current().kind,'blocked');assert.equal(f.calls(),2);
});
test('missing browser auth and initial server rendering never render tenant records',async()=>{
 const gate=createTenantScreenSession({hostname:host,orgId:org,portal:'driver',now:()=>100,createAuth:()=>null,schedule:()=>()=>{},onState:()=>{}});
 await gate.setVisible(true);assert.equal(gate.current().kind,'unavailable');gate.dispose();
 const html=renderToStaticMarkup(createElement(TenantScreenSessionBoundary,{hostname:host,orgId:org,portal:'driver',renderScoped:()=>{assert.fail('must not render before authentication');}}));
 assert.match(html,/업체 세션을 확인해 주세요/);assert.doesNotMatch(html,/VIP LIMOUSINE KOREA/);
});
