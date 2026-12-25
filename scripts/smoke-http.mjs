import sharp from 'sharp';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { createHmac, createHash, randomUUID, randomBytes, timingSafeEqual } from 'node:crypto';
import assert from 'node:assert/strict';
const port=process.env.TEST_HTTP_PORT || '34063';
const providerPort=Number(process.env.TEST_AUTH_PORT || '43527');
const base=`http://127.0.0.1:${port}`;
const signingKey=randomBytes(32);
const driverId='a0000000-0000-4000-8000-000000000001';
const deviceSecret=randomBytes(32).toString('base64url'),deviceHash=createHash('sha256').update(deviceSecret).digest('hex');let deviceRevoked=false;
const revoked=new Set(),sessions=new Map(),refreshes=new Map(),attempts=new Map();
const vehicleId='a0000000-0000-4000-8000-000000000009';
let personalRoute;
let failExpenseQuery=false;
const portraitVersion=randomUUID();
let measured=null;
let boardPost,boardReplies=[];
const commentPhotos=new Map();
let storedReceipt,expenseRow,subscription,driverTrip, draftRow, draftWrites=0;
const fixtureDriver={id:driverId,driver_name:'격리 테스트 기사',vehicle_no:'테스트호차',car_number:'테스트번호',driver_meta:{status:'active'}};
function issue(role,oldSession,ttl=3600){
 const representative=role==='representative',hq=role==='hq_admin'||representative;
 const id=oldSession || randomUUID(),userId=hq?'b0000000-0000-4000-8000-000000000001':'c0000000-0000-4000-8000-000000000001';
 const user={id:userId,aud:'authenticated',role:'authenticated',email:representative?'representative@example.invalid':hq?'hq@example.invalid':'driver@example.invalid',app_metadata:{org:'vip_limousine_korea',cockpit_role:hq?'hq_admin':'driver',...(representative?{cockpit_position:'representative'}:{}),...(role==='driver'?{driver_id:driverId}:{})},user_metadata:{cockpit_role:'hq_admin',cockpit_position:'representative',isRepresentative:true,driver_name:'spoofed'},created_at:new Date().toISOString()};
 const claims={sub:userId,session_id:id,aud:'authenticated',iat:Math.floor(Date.now()/1000),exp:Math.floor(Date.now()/1000)+ttl,aal:'aal1',jti:randomUUID()};
 const data=Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url')+'.'+Buffer.from(JSON.stringify(claims)).toString('base64url');
 const access_token=data+'.'+createHmac('sha256',signingKey).update(data).digest('base64url');
 const refresh_token=randomUUID();sessions.set(id,{user,claims});refreshes.set(refresh_token,{id,role});
 return {access_token,refresh_token,token_type:'bearer',expires_in:ttl,expires_at:claims.exp,user};
}
function verify(token){try{
 const [h,p,s]=token.split('.');const expected=createHmac('sha256',signingKey).update(h+'.'+p).digest();const actual=Buffer.from(s,'base64url');
 if(expected.length!==actual.length || !timingSafeEqual(expected,actual))return null;
 const claims=JSON.parse(Buffer.from(p,'base64url'));const session=sessions.get(claims.session_id);
 return session && claims.exp>Date.now()/1000?{...session,claims}:null;
}catch{return null;}}
const provider=createServer(async(req,res)=>{
 const url=new URL(req.url,`http://127.0.0.1:${providerPort}`);let body={};
 if(url.pathname.startsWith('/storage/v1/object/cockpit-assets/vip_limousine_korea/expenses/receipts/'+driverId+'/')){
  if(req.method==='POST'){
   const chunks=[];
   for await(const chunk of req)chunks.push(chunk);
   const bytes=Buffer.concat(chunks);
   assert.ok(url.pathname.endsWith(createHash('sha256').update(bytes).digest('hex')+'.png'));
   storedReceipt={path:url.pathname,bytes};
   res.writeHead(200,{'content-type':'application/json'}).end(JSON.stringify({Key:url.pathname}));return;
  }
  if(req.method==='GET' && storedReceipt?.path===url.pathname){
   res.writeHead(200,{'content-type':'image/png'}).end(storedReceipt.bytes);return;
  }
  res.writeHead(404).end();return;
 }
 try{let raw='';for await(const chunk of req)raw+=chunk;if(raw)body=JSON.parse(raw);}catch{res.writeHead(400).end();return;}
 const json=(status,data)=>{res.writeHead(status,{'content-type':'application/json'});res.end(JSON.stringify(data));};
 if(url.pathname==='/auth/v1/token'){
  assert.equal(req.headers.apikey,'isolated-anon-key','sign-in must use a separate anon client');
  if(url.searchParams.get('grant_type')==='refresh_token'){
   const previous=refreshes.get(body.refresh_token);refreshes.delete(body.refresh_token);
   if(!previous || revoked.has(previous.id))return json(400,{error:'invalid_grant',msg:'revoked'});
   return json(200,issue(previous.role,previous.id));
  }
  if(!['hq@example.invalid','driver@example.invalid','representative@example.invalid'].includes(body.email)||body.password!=='isolated-password')return json(400,{error:'invalid_grant',msg:'Invalid login credentials'});
  return json(200,issue(body.email.startsWith('representative')?'representative':body.email.startsWith('hq')?'hq_admin':'driver'));
 }
 const token=req.headers.authorization?.replace(/^Bearer /,'') || '';
 const verified=verify(token);
 if(url.pathname==='/auth/v1/user')return verified?json(200,verified.user):json(401,{msg:'invalid token'});
 if(url.pathname==='/auth/v1/logout'){if(verified)for(const [key,value] of refreshes)if(value.id===verified.claims.session_id)refreshes.delete(key);res.writeHead(204).end();return;}
 if(url.pathname==='/rest/v1/rpc/verify_report_device')return json(200,!deviceRevoked&&body.p_hash===deviceHash?{userId:driverId,driverId,org:'vip_limousine_korea',role:'driver',driverName:'격리 테스트 기사',reportDevice:true,sessionId:'d0000000-0000-4000-8000-000000000001',issuedAt:Math.floor(Date.now()/1000),expiresAt:Math.floor(Date.now()/1000)+3600}:null);
 if(url.pathname==='/rest/v1/rpc/revoke_report_devices'){deviceRevoked=true;return json(200,null);}
 if(url.pathname==='/rest/v1/rpc/consume_auth_login_attempt'){
  const key=body.p_keys[0],count=(attempts.get(key)||0)+1;attempts.set(key,count);return json(200,count<=8);
 }
 if(url.pathname==='/rest/v1/rpc/is_active_auth_session'){
  const session=sessions.get(body.p_session_id);return json(200,Boolean(session&&session.user.id===body.p_user_id&&!revoked.has(body.p_session_id)));
 }
 if(url.pathname==='/rest/v1/revoked_auth_sessions'&&req.method==='POST'){revoked.add(body.session_id);return json(201,[]);}
 if(url.pathname==='/rest/v1/driver_push_subscriptions'){
  if(req.method==='POST'){subscription=body;return json(201,[]);}
  if(req.method==='DELETE' && url.searchParams.get('driver_id')==='eq.'+driverId &&
    url.searchParams.get('session_id')==='eq.'+subscription?.session_id)subscription=undefined;
  return json(200,subscription?[subscription]:[]);
 }
 if(url.searchParams.has('driving_date') && url.searchParams.get('driving_date')?.startsWith('gte.') ||
    url.searchParams.get('expense_date')?.startsWith('gte.')){
  assert.equal(url.searchParams.get('driver_id'),'eq.'+driverId);
  assert.equal(url.searchParams.get('organization_id'),'eq.vip_limousine_korea');
 }
 const matches=row=>row && [...url.searchParams].every(([key,value])=>
   value.startsWith('eq.') ? String(row[key])===value.slice(3) : value!=='is.null' || row[key]==null);
 if(url.pathname==='/rest/v1/discussions'){
   assert.equal(url.searchParams.get('org'),'eq.vip_limousine_korea');
   assert.ok(url.searchParams.get('or').includes('expires.gt.'));
   return json(200,[{place:'테스트 야외 주차장',lat:37.501,lng:127,title:'대기 장소',body:'정문 밖',updated_at:new Date().toISOString()}]);
 }
 if(url.pathname==='/rest/v1/discussion_comments'){
  assert.equal(url.searchParams.get('org'),'eq.vip_limousine_korea');
  const bytes=commentPhotos.get(url.searchParams.get('id').slice(3));
  return json(200,bytes?[{photo:'\\x'+bytes.toString('hex')}]:[]);
 }
 if(url.pathname==='/rest/v1/rpc/discussion_today'){
  assert.equal(body.p_actor,driverId);
  assert.equal(body.p_org,'vip_limousine_korea');
  assert.ok(body.p_data.places.every(p=>Object.keys(p).every(k=>['name','lat','lng'].includes(k))));
  return json(200,boardPost?[{...boardPost,mine:true}]:[]);
 }
 if(url.pathname.endsWith('/cockpit-assets/vip_limousine_korea/drivers/profiles/'+driverId+'/profile.png')){
  res.writeHead(200,{'Content-Type':'image/png'});
  return res.end(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64'));
 }
 if(url.pathname==='/rest/v1/rpc/discussion_replies'){
  const {p_org,p_actor,p_action,p_data:d}=body;
  assert.equal(p_org,'vip_limousine_korea');
  if(p_action==='freshness')return json(200,{});
  if(p_action==='avatar')return json(200,d.version===portraitVersion&&boardReplies.some(r=>r.id===d.id)?
    {driver:driverId,path:p_org+'/drivers/profiles/'+driverId+'/profile.png'}:null);
  if(p_action==='comments')return json(200,boardReplies.map(r=>({...r,portrait:r.id,version:portraitVersion})));
  if(p_action==='inbox')return json(200,boardPost?[{...boardPost,mine:true}]:[]);
  if(p_action==='seen'&&p_actor===driverId&&d.id===boardPost.id){
   for(const r of boardReplies)if(d.ids.includes(r.id))r.unread=false;
  }
  const count=boardReplies.filter(r=>r.unread).length;
  return json(200,count&&p_actor===driverId?{[boardPost.id]:count}:{});
 }
 if(url.pathname==='/rest/v1/rpc/discussion_board'||url.pathname==='/rest/v1/rpc/discussion_send'){
  if(body.p_action==='reply'&&body.p_data.photo)assert.equal(url.pathname,'/rest/v1/rpc/discussion_send');
  const {p_org,p_actor,p_name,p_action,p_data:d,p_hq}=body;
  assert.equal(p_org,'vip_limousine_korea');
  if(!p_hq)assert.equal(p_actor,driverId);
  if(p_action==='list')return json(200,boardPost?[{...boardPost,mine:p_actor===driverId}]:[]);
  if(p_action==='create'){
   assert.equal(d.passenger,undefined);assert.equal(d.author_name,undefined);
   boardPost={...d,id:randomUUID(),author_name:p_name,created_at:new Date().toISOString(),
     updated_at:new Date().toISOString(),helpful:0,replies:0,photo:!!d.photo};
  }
  if(p_action==='reply'){
   const id=randomUUID();
   if(d.photo)commentPhotos.set(id,Buffer.from(d.photo,'base64'));
   boardReplies.push({id,photo:!!d.photo,created_at:new Date().toISOString(),author_name:p_name,body:d.body,mine:true});
   boardPost.replies++;
  }
  if(p_action==='help'){boardPost.liked=d.enabled;boardPost.helpful=Number(d.enabled);}
  if(p_action==='save')boardPost.saved=d.enabled;
  if(p_action==='delete'){boardPost=undefined;boardReplies=[];}
  return json(200,{ok:true});
 }
 if(url.pathname==='/rest/v1/driver_routes'){
  if(req.method==='POST'){
   assert.equal(body.driver_id,driverId);
   assert.equal(body.organization_id,'vip_limousine_korea');
   if(personalRoute?.name===body.name)return json(409,{code:'23505'});
   personalRoute={id:randomUUID(),name:body.name,points:body.points};
   return json(201,personalRoute);
  }
  assert.equal(url.searchParams.get('driver_id'),'eq.'+driverId);
  assert.equal(url.searchParams.get('organization_id'),'eq.vip_limousine_korea');
  if(req.method==='DELETE'){
   if(!personalRoute || url.searchParams.get('id')!=='eq.'+personalRoute.id)return json(200,[]);
   const {id}=personalRoute;
   personalRoute=undefined;
   return json(200,[{id}]);
  }
  return json(200,personalRoute?[personalRoute]:[]);
 }
 if(url.pathname==='/rest/v1/driving_logs'){
  if(req.method==='GET')return json(200,matches(draftRow)?[draftRow]:[]);
  if(req.method==='PATCH'){
   if(!matches(draftRow))return json(406,{code:'PGRST116'});
   if(body.status==='draft')assert.equal(url.searchParams.get('updated_at'),'eq.'+draftRow.updated_at);
   Object.assign(draftRow,body);
  }else draftRow=body;
  draftWrites++;
  return json(201,draftRow);
 }
 if(url.pathname==='/rest/v1/expenses'){
  if(failExpenseQuery)return json(500,{message:'expense query unavailable'});
  if(req.method==='GET')return json(200,matches(expenseRow)?[expenseRow]:[]);
  if(req.method==='POST'){expenseRow=body[0];return json(201,[expenseRow]);}
  if(req.method==='PATCH' && matches(expenseRow)){
   Object.assign(expenseRow,body);
   return json(200,expenseRow);
  }
 }
 if(url.pathname==='/rest/v1/drivers')return json(200,url.searchParams.get('id')===`eq.${driverId}`?[fixtureDriver]:[]);
 if(url.pathname==='/rest/v1/vehicles'&&req.method==='PATCH'){
  assert.equal(url.searchParams.get('organization_id'),'eq.vip_limousine_korea');
  assert.equal(url.searchParams.get('id'),'eq.'+vehicleId);
  if(url.searchParams.get('measured_height_mm')!==(measured?'eq.'+measured:'is.null'))return json(200,[]);
  measured=body.measured_height_mm;
  return json(200,[{id:vehicleId,measured_height_mm:measured}]);
 }
 if(url.pathname==='/rest/v1/vehicles')return json(200,[{id:vehicleId,measured_height_mm:measured,plate:'123가 4567',organization_id:'vip_limousine_korea',model:'테스트 차량'}]);
 if(url.pathname==='/rest/v1/dispatch_requests')return json(200,[]);
 if(url.pathname==='/rest/v1/rpc/commit_dispatch_batch'){
  driverTrip=body.p_items[0].row;
  return json(200,[driverTrip]);
 }
 if(url.pathname==='/rest/v1/schedules' && req.method==='PATCH'){
  if(!driverTrip || url.searchParams.get('driver_id')!=='eq.'+driverId ||
    url.searchParams.get('org_id')!=='eq.vip_limousine_korea' ||
    url.searchParams.get('operation_status')!==(driverTrip.operation_status?'eq.'+driverTrip.operation_status:'is.null'))
      return json(200,[]);
  Object.assign(driverTrip,body);
  return json(200,[{id:driverTrip.id}]);
 }
 if(url.pathname==='/rest/v1/schedules')return json(200,driverTrip?[driverTrip]:[]);
 json(500,{message:'Unexpected fixture request: '+url.pathname});
});
await new Promise((resolve,reject)=>{provider.once('error',reject);provider.listen(providerPort,'127.0.0.1',resolve);});
const server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p',port],{
 stdio:['ignore','pipe','pipe'],env:{...process.env,KAKAO_REST_API_KEY:'',TMAP_API_KEY:'',DRIVER_VAPID_PUBLIC_KEY:'fixture-public',DRIVER_VAPID_PRIVATE_KEY:'fixture-private',NODE_ENV:'production',DEV_AUTH_ENABLED:'true',COCKPIT_AUTH_SECRET:randomBytes(32).toString('hex'),
 SUPABASE_URL:`http://127.0.0.1:${providerPort}`,SUPABASE_ANON_KEY:'isolated-anon-key',SUPABASE_SERVICE_ROLE_KEY:'isolated-service-key',GEMINI_API_KEY:''},
});
let logs='';server.stdout.on('data',x=>logs+=x);server.stderr.on('data',x=>logs+=x);
const post=(path,body,cookie,headers={})=>fetch(base+path,{method:'POST',headers:{'content-type':'application/json',...(cookie?{cookie}:{}),...headers},body:JSON.stringify(body)});
const cookies=response=>response.headers.getSetCookie().map(value=>value.split(';')[0]).join('; ');
async function assertPageRedirect(path,cookie,target){
 const response=await fetch(base+path,{headers:cookie?{cookie}:{},redirect:'manual'});
 const html=await response.text();
 const location=response.headers.get('location');
 assert.ok((response.status===307 && location && new URL(location,base).href===new URL(target,base).href) ||
   (response.status===200 && (html.includes(`url=${target}`) || html.includes(`NEXT_REDIRECT;replace;${target};307;`))),`expected ${path} to redirect to ${target}; received status=${response.status}, location=${location}`);
 return response;
}
const assertRepresentativeRedirect=(cookie,target='/hq/login')=>assertPageRedirect('/representative',cookie,target);

try{
 let ready=false;for(let i=0;i<100;i++){
  try{if((await fetch(base+'/login')).ok){ready=true;break;}}catch{}
  if(server.exitCode!==null)throw new Error(`Next server exited: ${logs}`);
  await new Promise(resolve=>setTimeout(resolve,100));
 }
 assert.ok(ready,`Next server did not start: ${logs}`);
 // Test rendered markup, not serialized React flight payloads or bundled scripts.
 const visibleMarkup=html=>html.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi,'');
 async function assertLoginPage(path,heading,button,forbidden){
  const response=await fetch(base+path,{redirect:'manual'});
  assert.equal(response.status,200,path+' should be a standalone login page');
  const html=visibleMarkup(await response.text());
  assert.ok(html.includes(heading),path+' heading');
  assert.ok(html.includes(button),path+' submit button');
  assert.ok(html.includes('계정 이메일')&&html.includes('비밀번호'),path+' personal credentials');
  assert.match(html,/type="email"/);assert.match(html,/type="password"/);
  assert.doesNotMatch(html,forbidden,path+' must not show another portal');
  assert.doesNotMatch(html,/one-time-code|인증 앱 번호|빠른 선택 로그인|바로 로그인/,path+' must not show initial MFA or development login');
 }
 await assertLoginPage('/login','Driver Cockpit','기사 로그인',/본사 관리자 로그인|관리자 로그인/);
 await assertLoginPage('/hq/login','본사 관리자 로그인','관리자 로그인',/Driver Cockpit|기사 로그인/);
 console.log('PASS isolated login pages: driver and HQ have separate entry points, personal credentials only, no initial MFA or development switch');
 assert.equal((await fetch(base+'/api/driver-reports')).status,401);assert.equal((await fetch(base+'/api/hq/report-workbook?download=1')).status,401);
 assert.equal((await fetch(base+'/api/driver')).status,401);assert.equal((await fetch(base+'/api/schedules')).status,401);
 assert.equal((await post('/api/auth/session',{action:'dev_switch',target:'admin'})).status,403);
 assert.equal((await post('/api/auth/session',{role:'driver',driverName:'누구나',vehicleNo:'8호차',pin:'shared'})).status,400);
 assert.equal((await post('/api/auth/session',{role:'hq',secret:'shared'})).status,400);
 assert.equal((await post('/api/auth/session',{email:'hq@example.invalid',password:'incorrect'})).status,401);
 assert.equal((await post('/api/auth/session',{email:'hq@example.invalid',password:'isolated-password'},null,{origin:'https://other.invalid'})).status,403);
 const login=await post('/api/auth/session',{email:'hq@example.invalid',password:'isolated-password'});assert.equal(login.status,200);
 assert.ok(login.headers.getSetCookie().every(c=>/HttpOnly/i.test(c)&&/Secure/i.test(c)));
 const cookie=cookies(login),data=await login.json();assert.equal(data.session.role,'hq_admin');assert.equal(data.access_token,undefined);
 assert.equal((await(await fetch(base+'/api/auth/session',{headers:{cookie}})).json()).authenticated,true);
 await assertRepresentativeRedirect();
 await assertPageRedirect('/representative/login',undefined,'/hq/login');
 await assertRepresentativeRedirect(cookie,'/hq?tab=dashboard');
 const forged=await post('/api/auth/session',{email:'hq@example.invalid',password:'isolated-password',portal:'driver'});assert.equal(forged.status,403);assert.ok(forged.headers.getSetCookie().length>0);assert.ok(forged.headers.getSetCookie().every(value=>value.includes('Max-Age=0')));
 const repLogin=await post('/api/auth/session',{email:'representative@example.invalid',password:'isolated-password',portal:'representative'});assert.equal(repLogin.status,200);
 const repCookie=cookies(repLogin),rep=await repLogin.json();assert.equal(rep.session.role,'hq_admin');assert.equal(rep.session.isRepresentative,true);
 await assertRepresentativeRedirect(repCookie,'/hq?tab=dashboard');
 assert.equal((await(await fetch(base+'/api/auth/session',{headers:{cookie:repCookie}})).json()).session.isRepresentative,true);

 const expiredRep=issue('representative',undefined,-1);
 const expiredRepCookie=`cockpit_session=${expiredRep.access_token}; cockpit_refresh=${expiredRep.refresh_token}`;
 await assertRepresentativeRedirect(expiredRepCookie,'/api/auth/representative-session');
 const renewedRep=await fetch(base+'/api/auth/representative-session',{redirect:'manual',headers:{cookie:`cockpit_session=${expiredRep.access_token}; cockpit_refresh=${expiredRep.refresh_token}`}});
 assert.equal(renewedRep.status,307);assert.equal(new URL(renewedRep.headers.get('location'),base).href,base+'/hq?tab=dashboard');assert.ok(renewedRep.headers.getSetCookie().some(value=>value.startsWith('cockpit_refresh=')&&!value.includes(expiredRep.refresh_token)));
 assert.equal((await fetch(base+'/hq?tab=dashboard',{redirect:'manual',headers:{cookie:cookies(renewedRep)}})).status,200);

 // Existing and newly installed PWA icons all launch the same root URL.
 const manifest=await(await fetch(base+'/manifest.json')).json();assert.equal(manifest.start_url,'/');
 await assertPageRedirect('/',undefined,'/login');
 await assertPageRedirect('/',cookie,'/hq?tab=dashboard');
 const representativeRoot=await assertPageRedirect('/',repCookie,'/hq?tab=dashboard');
 assert.match(representativeRoot.headers.get('cache-control') || '',/private|no-store/);
 assert.equal(new URL((await fetch(base+'/api/auth/launch?next=https://other.invalid',{headers:{cookie:repCookie},redirect:'manual'})).headers.get('location'),base).href,base+'/hq?tab=dashboard');
 for(const role of ['representative','hq_admin','driver']){
   const expired=issue(role,undefined,-1),expiredCookie=`cockpit_session=${expired.access_token}; cockpit_refresh=${expired.refresh_token}`;
   await assertPageRedirect('/',expiredCookie,'/api/auth/launch');
   const resumed=await fetch(base+'/api/auth/launch',{headers:{cookie:expiredCookie},redirect:'manual'});
   const home=role==='driver'?'/':'/hq?tab=dashboard';
   assert.equal(resumed.status,307);assert.equal(new URL(resumed.headers.get('location'),base).href,base+home);
   assert.ok(resumed.headers.getSetCookie().some(value=>value.startsWith('cockpit_refresh=')&&!value.includes(expired.refresh_token)));
   const resumedPage=await fetch(base+home,{headers:{cookie:cookies(resumed)},redirect:'manual'});assert.equal(resumedPage.status,200);
 }
 const revokedLaunch=issue('representative');revoked.add(verify(revokedLaunch.access_token).claims.session_id);
 const revokedCookie=`cockpit_session=${revokedLaunch.access_token}; cockpit_refresh=${revokedLaunch.refresh_token}`;
 await assertRepresentativeRedirect(revokedCookie,'/api/auth/representative-session');
 const deniedRepresentative=await fetch(base+'/api/auth/representative-session',{headers:{cookie:revokedCookie},redirect:'manual'});
 assert.equal(deniedRepresentative.status,307);assert.equal(new URL(deniedRepresentative.headers.get('location'),base).href,base+'/hq/login');
 assert.ok(deniedRepresentative.headers.getSetCookie().length>0);
 assert.ok(deniedRepresentative.headers.getSetCookie().every(value=>value.includes('Max-Age=0')));
 const deniedLaunch=await fetch(base+'/api/auth/launch',{headers:{cookie:`cockpit_session=${revokedLaunch.access_token}; cockpit_refresh=${revokedLaunch.refresh_token}`},redirect:'manual'});
 assert.equal(new URL(deniedLaunch.headers.get('location'),base).href,base+'/login');assert.ok(deniedLaunch.headers.getSetCookie().every(value=>value.includes('Max-Age=0')));
 console.log('PASS PWA HTTP: root → HQ/driver by trusted role, expired access → rotated cookies → correct home, revoked session → login, private responses and unchanged manifest start URL');
 console.log('PASS representative HTTP: unified HQ portal redirect, driver cross-portal access denied, valid sessions launch dashboard');

 assert.equal((await post('/api/receipt/scan',{image:'/../../.env'},cookie)).status,400);
 assert.equal((await post('/api/schedules/dispatch',{date:'2026-12-01',pickupTime:'19:00',origin:'A',destination:'B'},cookie)).status,400);
 const wrongDriverPortal=await post('/api/auth/session',{email:'driver@example.invalid',password:'isolated-password',portal:'hq'});
 assert.equal(wrongDriverPortal.status,403);assert.ok(wrongDriverPortal.headers.getSetCookie().length>0);assert.ok(wrongDriverPortal.headers.getSetCookie().every(value=>value.includes('Max-Age=0')));
 // The untrusted role field must not elevate a driver, even on the correct portal.
 const driverLogin=await post('/api/auth/session',{email:'driver@example.invalid',password:'isolated-password',portal:'driver',role:'hq'});assert.equal(driverLogin.status,200);
 const driverCookie=cookies(driverLogin);const driverSession=await driverLogin.json();assert.equal(driverSession.session.role,'driver');assert.equal(driverSession.session.driverId,driverId);
 assert.equal((await fetch(base+'/',{headers:{cookie:driverCookie},redirect:'manual'})).status,200,'driver launch remains the existing cockpit');
 assert.equal((await fetch(base+'/api/hq/report-workbook?download=1',{headers:{cookie:driverCookie}})).status,403);
 assert.equal((await fetch(base+'/api/driver-reports?driverId=b0000000-0000-4000-8000-000000000002',{headers:{cookie:driverCookie}})).status,403);
 assert.equal((await fetch(base+'/driver/reports',{headers:{cookie:driverCookie}})).status,200);
 const pushPath='/api/driver/push';
 assert.equal((await fetch(base+pushPath,{headers:{cookie}})).status,403);
 const pushInfo=await (await fetch(base+pushPath,{headers:{cookie:driverCookie}})).json();
 assert.equal(pushInfo.key,'fixture-public');
 assert.equal(JSON.stringify(pushInfo).includes('fixture-private'),false);
 const subscriptionBody={action:'subscribe',endpoint:'https://fcm.googleapis.com/fcm/send/fixture',
   driverId:randomUUID(),keys:{auth:randomBytes(16).toString('base64url'),p256dh:Buffer.concat([Buffer.from([4]),randomBytes(64)]).toString('base64url')}};
 assert.equal((await post(pushPath,subscriptionBody,driverCookie,{origin:'https://other.invalid'})).status,403);
 assert.equal((await post(pushPath,{...subscriptionBody,endpoint:'https://other.invalid/'},driverCookie,{origin:base})).status,400);
 assert.equal((await post(pushPath,subscriptionBody,driverCookie,{origin:base})).status,200);
 assert.equal(subscription.driver_id,driverId);
 assert.equal(subscription.subscription.driverId,undefined);
 console.log('PASS driver push ownership, public config, origin and endpoint policy');
 const nearby={lat:37.5,lng:127,kind:'waiting',radius:500};
 const searchNearby=(payload,session=driverCookie,origin=base)=>post('/api/driver/nearby',payload,session,{origin});
 assert.equal((await searchNearby(nearby,cookie)).status,403);
 assert.equal((await searchNearby(nearby,driverCookie,'https://other.invalid')).status,403);
 for(const field of [{kind:'__proto__'},{radius:100000},{lat:0},{lng:'127'}])
   assert.equal((await searchNearby({...nearby,...field})).status,400);
 const near=await searchNearby(nearby);
 assert.match(near.headers.get('cache-control'),/no-store/);
 const resultNearby=await near.json();
 assert.equal(resultNearby.providerError,true);
 assert.equal(resultNearby.rows[0].meters,111);
 assert.equal((await (await searchNearby({...nearby,kind:'toilet'})).json()).rows.length,0);
 console.log('PASS nearby driver, origin, coordinates, radius and offline provider fallback');
 const dimensions={id:vehicleId,plate:'123가 4567',height:2350,previous:null};
 const saveHeight=(session,payload)=>post('/api/fleet/heights',payload,session,{origin:base});
 assert.equal((await saveHeight(driverCookie,dimensions)).status,403);
 assert.equal((await saveHeight(cookie,{...dimensions,height:235})).status,400);
 assert.equal((await saveHeight(cookie,dimensions)).status,200);
 assert.equal((await saveHeight(cookie,dimensions)).status,409);
 const specs=await fetch(base+'/api/fleet/heights',{headers:{cookie:driverCookie}});
 assert.equal((await specs.json()).vehicles[0].measured_height_mm,2350);
 console.log('PASS measured height: HQ write, driver read, stale edit protection');
 const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(new Date());
 const waypoints=[{name:'호텔',address:'서울 중구 1',lat:37.5,lng:127.1},{name:'행사장',address:'서울 강남구 2',lat:37.6,lng:127.2}];
 const trip={waypoints,driver_id:driverId,vehicle_id:vehicleId,customer_name:'테스트',date:today,end_date:today,
  pickup_time:'09:00',end_time:'19:00',origin_name:'출발',origin_lat:37,origin_lng:127,destination_name:'도착',destination_lat:38,destination_lng:127};
 const headers={origin:base,'idempotency-key':'isolated-registration'};
 assert.equal((await post('/api/driver/schedules',trip,driverCookie,{...headers,origin:'https://other.invalid'})).status,403);
 const registered=await post('/api/driver/schedules',trip,driverCookie,headers);
 assert.equal(registered.status,200,await registered.clone().text());
 const saved=(await registered.json()).schedule;
 for(const session of [driverCookie,cookie]){
  const read=await fetch(base+'/api/schedules',{headers:{cookie:session}});
  const view=(await read.json()).schedules[0];
  assert.equal(view.id,saved.id);
  assert.equal(view.driver_id,driverId);
  assert.equal(view.driver_registered,true);
  assert.deepEqual(view.routeWaypoints.map(p=>p.location),['출발','호텔','행사장','도착']);
  assert.deepEqual(view.adminWaypoints.map(p=>p.address),waypoints.map(p=>p.address));
  assert.equal(view.isAcknowledged,true);
 }
 console.log('PASS driver-created trip visible to owner and HQ');
 const pathRoutes='/api/driver/routes';
 const saveRoute=(body,session=driverCookie)=>post(pathRoutes,body,session,{origin:base});
 const input={driverId,name:'행사 경로',points:waypoints.map(p=>({...p,notes:'private'}))};
 assert.equal((await saveRoute(input,cookie)).status,403);
 assert.equal((await saveRoute({...input,driverId:randomUUID()})).status,403);
 assert.equal((await saveRoute({...input,points:[null]})).status,400);
 const created=await saveRoute(input);
 assert.equal(created.status,200,await created.clone().text());
 assert.equal((await saveRoute(input)).status,409);
 const readRoutes=async()=> (await (await fetch(base+pathRoutes,{headers:{cookie:driverCookie}})).json()).routes;
 const [libraryItem]=await readRoutes();
 assert.deepEqual(libraryItem.points,waypoints);
 const removeRoute=id=>fetch(base+pathRoutes,{method:'DELETE',headers:{cookie:driverCookie,origin:base,'content-type':'application/json'},body:JSON.stringify({id,driverId})});
 assert.equal((await removeRoute(randomUUID())).status,404);
 assert.equal((await removeRoute(libraryItem.id)).status,200);
 assert.deepEqual(await readRoutes(),[]);
 console.log('PASS private driver routes: identity, location-only data, duplicate names and scoped deletion');
 const discussionPath='/api/discussion';
 const writeBoard=(fields,origin=base)=>post(discussionPath,{actor:driverId,...fields},driverCookie,{origin});
 const draftPost={action:'create',title:'주차',category:'주차 정보',hours:0,body:'지하 2층',place:'호텔',
  passenger:'not sent',author_name:'spoofed',p_org:'spoofed',lat:37.51321,lng:127.241231};
 assert.equal((await fetch(base+discussionPath)).status,403);
 assert.equal((await writeBoard(draftPost,'https://other.invalid')).status,403);
 assert.equal((await writeBoard({...draftPost,actor:randomUUID()})).status,403);
 assert.equal((await writeBoard({...draftPost,body:'  '})).status,400);
 assert.equal((await writeBoard({...draftPost,photo:'data:image/jpeg;base64,AAAA'})).status,400);
 assert.equal((await writeBoard({action:'polish',body:'테스트'})).status,400);
 assert.equal((await writeBoard({action:'polish',body:'테스트',consent:true})).status,503);
 assert.equal((await writeBoard(draftPost)).status,200);
 assert.equal(boardPost.author_name,fixtureDriver.driver_name);
 assert.equal(boardPost.lat,37.513);
 assert.equal((await writeBoard({action:'pin',id:boardPost.id})).status,403);
 const boardHq=await fetch(base+discussionPath,{headers:{cookie}});
 assert.equal((await boardHq.json()).data[0].body,'지하 2층');
 const tipPreview={action:'today',filter:'destination',preview:true,places:[{name:'호텔',lat:37.513,lng:127,passenger:'private'}]};
 assert.equal((await writeBoard({...tipPreview,places:[]})).status,400);
 assert.equal((await writeBoard({...tipPreview,places:Array(3).fill({name:'호텔'})})).status,400);
 const preview=await (await writeBoard(tipPreview)).json();
 assert.equal(preview.data[0].body,'지하 2층');
 assert.equal(preview.unread,undefined);
 const incoming={id:randomUUID(),body:'확인',unread:true};
 boardReplies.push(incoming);
 const boardGet=query=>fetch(base+discussionPath+'?'+query,{headers:{cookie:driverCookie}});
 assert.equal((await (await boardGet('filter=inbox')).json()).unread[boardPost.id],1);
 const [replyRow]=(await (await boardGet('id='+boardPost.id)).json()).data;
 assert.equal(replyRow.path,undefined);
 const thumb=await boardGet('id='+replyRow.portrait+'&avatar='+replyRow.version);
 assert.equal(thumb.status,200);
 assert.equal(thumb.headers.get('content-type'),'image/webp');
 assert.match(thumb.headers.get('cache-control'),/no-store/);
 assert.equal((await boardGet('id='+randomUUID()+'&avatar='+replyRow.version)).status,404);
 const read={action:'seen',id:boardPost.id,ids:[incoming.id]};
 assert.equal((await writeBoard({...read,ids:['invalid']})).status,400);
 assert.deepEqual((await (await writeBoard(read)).json()).unread,{});
 assert.equal((await writeBoard({action:'reply',id:boardPost.id,body:'test',parent:'bogus'})).status,400);
 assert.equal((await writeBoard({action:'reply',id:boardPost.id,body:'test',mention:'bogus'})).status,400);
 const photoReply={action:'reply',id:boardPost.id,body:''};
 assert.equal((await writeBoard(photoReply)).status,400);
 assert.equal((await writeBoard({...photoReply,photo:'data:image/jpeg;base64,AAAA'})).status,400);
 const jpeg=await sharp({create:{width:16,height:12,channels:3,background:'white'}}).withMetadata().jpeg().toBuffer();
 assert.equal((await writeBoard({...photoReply,photo:'data:image/jpeg;base64,'+jpeg.toString('base64')})).status,200);
 const attached=(await (await boardGet('id='+boardPost.id)).json()).data.at(-1);
 assert.equal(attached.photo,true);
 const link='replyPhoto=1&id='+attached.id;
 assert.equal((await fetch(base+discussionPath+'?'+link)).status,403);
 const imageReply=await boardGet(link);
 assert.equal(imageReply.headers.get('content-type'),'image/jpeg');
 assert.match(imageReply.headers.get('cache-control'),/no-store/);
 assert.equal((await sharp(Buffer.from(await imageReply.arrayBuffer())).metadata()).exif,undefined);
 assert.equal((await boardGet('replyPhoto=1&id='+randomUUID())).status,404);
 await writeBoard({action:'delete',id:boardPost.id});
 console.log('PASS discussion role, tenant, origin, author, privacy and HQ readback');
 const phase={driverId,scheduleId:saved.id,version:saved.version,status:'arrived_pickup',from:'ready',queuedAt:Date.now()-120000,superseded:true};
 const phaseId=randomUUID();
 const changePhase=(payload,session=driverCookie,key=phaseId)=>post('/api/schedules/operation-status',payload,session,
    {origin:base,'x-driver-queue':'1','idempotency-key':key});
 assert.equal((await changePhase(phase,cookie)).status,403);
 assert.equal((await changePhase({...phase,driverId:randomUUID()})).status,403);
 assert.equal((await changePhase({...phase,version:phase.version+1})).status,409);
 const arrived=await changePhase(phase);
 assert.equal(arrived.status,200,await arrived.clone().text());
 assert.equal(driverTrip.operation_history.at(-1).timestamp,new Date(phase.queuedAt).toISOString());
 assert.ok(!driverTrip.schedule_meta.pendingCustomerTrigger);
 assert.equal((await changePhase({...phase,status:'in_transit'},driverCookie,randomUUID())).status,409);
 assert.equal((await changePhase({...phase,from:'arrived_pickup',status:'boarded'},driverCookie,randomUUID())).status,200);
 assert.equal((await (await changePhase(phase)).json()).replayed,true);
 assert.equal(driverTrip.operation_status,'boarded');
 assert.equal(driverTrip.operation_history.length,2);
 console.log('PASS queued operations: identity, version, original event time, ordering and replay');
 for(const [from,status] of [['boarded','in_transit'],['in_transit','completed']]){
  const response=await changePhase({...phase,from,status,queuedAt:Date.now(),superseded:false},driverCookie,randomUUID());
  assert.equal(response.status,200,await response.clone().text());
  assert.equal(driverTrip.operation_status,status);
 }
 const draft={driverId,bookingId:saved.id,drivingDate:trip.date,notes:'메모',status:'draft',stops:[],queuedAt:Date.now()};
 const queuedHeaders={'x-driver-queue':'1','idempotency-key':randomUUID(),origin:base};
 const saveDraft=(body,session=driverCookie)=>post('/api/driving-logs',body,session,queuedHeaders);
 assert.equal((await saveDraft(draft,cookie)).status,403);
 assert.equal((await saveDraft({...draft,driverId:randomUUID()})).status,403);
 assert.equal((await saveDraft({...draft,status:'submitted'})).status,403);
 const createdDraft=await saveDraft(draft);
 assert.equal(createdDraft.status,200,await createdDraft.clone().text());
 assert.equal((await saveDraft(draft)).status,200);
 assert.equal(draftWrites,1);
 queuedHeaders['idempotency-key']=randomUUID();
 assert.equal((await saveDraft({...draft,queuedAt:Date.now()-60000})).status,409);
 assert.equal((await saveDraft({...draft,notes:'수정'})).status,200);
 assert.equal(draftRow.notes,'수정');
 const ok=async response=>{
  const data=await response.json();
  assert.equal(response.status,200,JSON.stringify(data));
  assert.equal(data.ok,true);
  return data;
 };
 const report={driverId,bookingId:saved.id,drivingDate:today,status:'검토 대기',
  clockIn:'08:00',clockOut:'19:00',startKm:'10000',endKm:'10100',stops:[{place:'도착',time:'19:00'}]};
 const {log}=await ok(await post('/api/driving-logs',report,driverCookie,{origin:base}));
 assert.equal(log.bookingId,saved.id);
 assert.equal(log.status,'검토 대기');
 const beforeReplay=draftWrites;
 assert.equal((await saveDraft(draft)).status,409);
 assert.equal(draftWrites,beforeReplay);
 const board=token=>fetch(base+'/api/hq/driver-today',{headers:{cookie:token}});
 assert.equal((await board(driverCookie)).status,403);
 const proof=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64');
 const form=new FormData();
 const expenseId=randomUUID();
 form.set('file',new Blob([proof],{type:'image/png'}),'test.png');
 form.set('expenseId',expenseId);
 const uploaded=await ok(await fetch(base+'/api/expenses/receipt',{method:'POST',body:form,headers:{cookie:driverCookie,origin:base}}));
 const expense={id:expenseId,driverId,bookingId:saved.id,date:today,time:'11:00',amount:5200,
  category:'parking',merchant:'테스트 주차장',paymentMethod:'company_card',status:'submitted',
  receiptStoragePath:uploaded.storagePath};
 await ok(await post('/api/expenses',expense,driverCookie,{origin:base}));
 const listExpenses=async session=>(await ok(await fetch(base+'/api/expenses?bookingId='+saved.id,{headers:{cookie:session}}))).expenses;
 const [submitted]=await listExpenses(cookie);
 assert.equal(submitted.bookingId,saved.id);
 assert.equal(submitted.amount,5200);
 const original=await fetch(base+'/api/expenses/receipt?expenseId='+expenseId,{headers:{cookie}});
 assert.equal(original.status,200);
 assert.deepEqual(Buffer.from(await original.arrayBuffer()),proof);
 assert.equal(submitted.status,'검수 대기');
 const snapshot=await board(cookie);
 assert.equal(snapshot.status,200);
 const {rows}=await snapshot.json();
 assert.equal(rows.length,1);
 assert.equal(rows[0].direct,true);
 assert.equal(rows[0].expenseStatus,'1건 · 검수 대기 1건');
 assert.ok(!JSON.stringify(rows).includes(uploaded.storagePath));
 assert.equal(rows[0].report,'제출 완료');
 assert.equal(rows[0].operation,'운행 완료');
 assert.equal('notes' in rows[0],false);
 failExpenseQuery=true;
 const partial=(await ok(await board(cookie))).rows[0];
 assert.equal(partial.expenseStatus,'조회 실패');
 assert.equal(partial.operation,'운행 완료');
 failExpenseQuery=false;
 const approve=(path,id,session,expectedUpdatedAt)=>fetch(base+'/api/'+path,{method:'PUT',
  headers:{'content-type':'application/json',cookie:session,origin:base},
  body:JSON.stringify({id,status:'승인 완료',expectedUpdatedAt})});
 assert.equal((await approve('expenses',submitted.id,cookie,'2020-01-01T00:00:00Z')).status,409);
 for(const [path,record] of [['expenses',submitted],['driving-logs',log]]){
  assert.equal((await approve(path,record.id,driverCookie,record.updatedAt)).status,403);
  await ok(await approve(path,record.id,cookie,record.updatedAt));
 }
 assert.equal((await listExpenses(driverCookie))[0].status,'승인 완료');
 assert.equal((await post('/api/driving-logs',report,driverCookie,{origin:base})).status,403);
 assert.equal((await post('/api/expenses',expense,driverCookie,{origin:base})).status,403);
 const month=today.slice(0,7);
 const monthly=(session,query='month='+month)=>fetch(base+'/api/driver/monthly?'+query,{headers:{cookie:session}});
 assert.equal((await monthly(cookie)).status,403);
 assert.equal((await monthly(driverCookie,'month=2026-13')).status,400);
 assert.equal((await monthly(driverCookie,'month='+month+'&driverId='+randomUUID())).status,403);
 const response=await monthly(driverCookie);
 assert.match(response.headers.get('cache-control'),/no-store/);
 const {stats}=await ok(response);
 assert.deepEqual([stats.days,stats.logs,stats.minutes,stats.km,stats.expenses,stats.amount],[1,1,660,100,1,5200]);
 assert.equal(JSON.stringify(stats).includes(driverId),false);
 failExpenseQuery=true;
 assert.equal((await monthly(driverCookie)).status,503);
 failExpenseQuery=false;
 const reviewed=(await ok(await board(cookie))).rows[0];
 assert.equal(reviewed.report,'승인 완료');
 assert.equal(reviewed.expenseStatus,'1건 승인 완료');
 assert.equal(reviewed.expensePending,false);
 const readback=await ok(await fetch(base+'/api/driving-logs?bookingId='+saved.id,{headers:{cookie:driverCookie}}));
 assert.equal(readback.logs[0].status,'승인 완료');
 console.log('PASS completed trip → linked log and receipt → HQ approval → driver readback');
 console.log('PASS HQ today: registered driver, linked submission and role boundary');
 console.log('PASS queued drafts: owner, replay, stale edit, conditional update and submission protection');
 await assertRepresentativeRedirect(driverCookie);
 await assertRepresentativeRedirect('cockpit_session=invalid-token');
 const own=await(await fetch(base+'/api/driver?vehicle_no=another-driver',{headers:{cookie:driverCookie}})).json();assert.equal(own.driver.id,driverId);
 assert.equal((await fetch(base+`/api/hq/drivers/${driverId}`,{headers:{cookie:driverCookie}})).status,403);
 assert.equal((await post('/api/auth/session',{action:'logout'},driverCookie)).status,200);
 assert.equal(subscription,undefined);
 assert.equal((await fetch(base+'/api/driver',{headers:{cookie:driverCookie}})).status,401);
 assert.equal((await fetch(base+'/api/auth/session',{headers:{cookie:driverCookie}})).status,401);
 const deviceCookie='cockpit_session=cockpit_d1.'+deviceSecret;
 assert.equal((await fetch(base+discussionPath,{headers:{cookie:deviceCookie}})).status,403);
 assert.equal((await monthly(deviceCookie)).status,403);
 await assertPageRedirect('/',deviceCookie,'/driver/reports');
 assert.equal((await fetch(base+'/driver/reports',{headers:{cookie:deviceCookie}})).status,200);
 assert.equal((await fetch(base+'/api/hq/report-workbook?download=1',{headers:{cookie:deviceCookie}})).status,403);
 assert.equal((await post('/api/auth/session',{action:'logout'},deviceCookie)).status,200);
 assert.equal((await fetch(base+'/api/driver-reports',{headers:{cookie:deviceCookie}})).status,401);
 console.log('PASS passwordless device production HTTP: verified driver UUID → PWA root auto-launch, HQ denial, logout revocation');
 // A short-lived access token is renewed using a rotated refresh token, without extending legacy tokens.
 const short=issue('hq_admin',undefined,60);
 const refresh=await fetch(base+'/api/auth/session',{headers:{cookie:`cockpit_session=${short.access_token}; cockpit_refresh=${short.refresh_token}`}});
 assert.equal(refresh.status,200);assert.ok(refresh.headers.getSetCookie().some(c=>c.startsWith('cockpit_refresh=')&&!c.includes(short.refresh_token)));
 for(let i=0;i<8;i++)assert.equal((await post('/api/auth/session',{email:'blocked@example.invalid',password:'incorrect'})).status,401);
 const blocked=await post('/api/auth/session',{email:'blocked@example.invalid',password:'incorrect'});assert.equal(blocked.status,429);assert.equal(blocked.headers.get('retry-after'),'900');
 console.log('PASS production HTTP: personal login, secure cookies, UUID isolation, HQ authorization, refresh rotation, copied-token logout revocation, rate limiting, OCR and dispatch validation (isolated provider fixture)');
}finally{
 server.kill('SIGTERM');provider.closeAllConnections();await new Promise(resolve=>provider.close(resolve));
}
