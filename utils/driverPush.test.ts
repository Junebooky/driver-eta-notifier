import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { createECDH, randomBytes } from 'node:crypto';
import webpush from 'web-push';
import { parseSubscription, validEndpoint } from '../lib/driverPush/server';

const endpoint='https://web.push.apple.com/fixture';
const keys={auth:randomBytes(16).toString('base64url'),p256dh:createECDH('prime256v1').generateKeys().toString('base64url')};
const sub=parseSubscription({endpoint,keys});
assert.ok(sub);
assert.equal(parseSubscription({endpoint,keys:{...keys,auth:'bad'}}),null);
assert.ok(validEndpoint('https://fcm.googleapis.com/fcm/send/abc'));
for(const bad of ['http://web.push.apple.com/a','https://web.push.apple.com.other.invalid/a','https://web.push.apple.com:8000/a','https://user@web.push.apple.com/a']){
  assert.equal(validEndpoint(bad),false);
}
const request=webpush.generateRequestDetails(sub,'test',{vapidDetails:{...webpush.generateVAPIDKeys(),subject:'https://example.org'}});
assert.ok(request.body?.length);
assert.equal(request.endpoint,endpoint);

const listeners:Record<string,(event:any)=>void>={};
let notice:any, opened='';
const self={location:{origin:'https://example.org'},addEventListener:(type:string,cb:any)=>listeners[type]=cb,
  registration:{showNotification:(_:string,options:any)=>{notice=options;}},clients:{openWindow:(url:string)=>{opened=url;}}};
runInNewContext(readFileSync('public/driver-push.js','utf8'),{self,URL,URLSearchParams});
const booking='a0000000-0000-4000-8000-000000000001';
for(const kind of ['test','remind','complete','review','departure']){
  listeners.push({data:{json:()=>({kind,booking,date:'2026-12-22',customer:'private-customer',url:'https://other.invalid'})},waitUntil(){}});
  assert.ok(!JSON.stringify(notice).includes('private-customer'));
  listeners.notificationclick({notification:{data:notice.data,close(){}},waitUntil(){}});
  assert.equal(new URL(opened).origin,self.location.origin);
  if(kind==='review'||kind==='complete')assert.ok(opened.includes('#log?booking='+booking));
  if(kind==='departure')assert.equal(new URL(opened).hash,'#pickup?booking='+booking);
  if(kind==='remind')assert.ok(opened.endsWith('#schedule'));
}
