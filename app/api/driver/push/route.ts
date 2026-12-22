import { verifyServerAuth } from '@/lib/auth/serverAuth';
import { supabaseAdmin } from '@/lib/supabase/server';
import { boundedBody, privateJson, sameOrigin } from '@/lib/driverReports/http';
import { deliver, hash, parseSubscription, publicKey, table, validEndpoint } from '@/lib/driverPush/server';

async function handle(req:Request){
  const auth=await verifyServerAuth(req,'driver');
  const s=auth.session;
  if(!auth.ok || s?.role!=='driver' || !s.driverId || !s.sessionId || s.reportDevice)
    return privateJson({ok:false,error:'기사 개인 계정으로 로그인해 주세요.'},auth.ok?403:auth.statusCode);
  if(req.method==='GET')return privateJson({ok:true,key:publicKey(),driver:s.driverId});
  if(!req.headers.get('origin') || !sameOrigin(req))return privateJson({ok:false},403);
  let body;
  try{body=JSON.parse(new TextDecoder().decode(await boundedBody(req,4096)));}
  catch{return privateJson({ok:false},400);}
  const endpoint=body?.endpoint;
  if(!validEndpoint(endpoint))return privateJson({ok:false},400);
  const owner={user_id:s.userId,organization_id:s.org,driver_id:s.driverId,endpoint_hash:hash(endpoint)};
  const db=()=>supabaseAdmin.from(table);
  const failure=()=>privateJson({ok:false,error:'알림 설정을 확인하지 못했습니다.'},503);
  if(req.method==='DELETE'){
    const {error}=await db().delete().match(owner);
    return error?failure():privateJson({ok:true});
  }
  if(!publicKey())return failure();
  if(body.action==='check'){
    const {data,error}=await db().select('session_id').match(owner).maybeSingle();
    return error?failure():privateJson({ok:true,enabled:data?.session_id===s.sessionId});
  }
  if(body.action==='subscribe'){
    const subscription=parseSubscription(body);
    if(!subscription)return privateJson({ok:false},400);
    const {error}=await db().upsert({...owner,session_id:s.sessionId,subscription,updated_at:new Date().toISOString()},{onConflict:'endpoint_hash'});
    return error?failure():privateJson({ok:true});
  }
  if(body.action==='test'){
    const cutoff=new Date(Date.now()-30000).toISOString();
    const {data,error}=await db().update({last_test_at:new Date().toISOString()}).match({...owner,session_id:s.sessionId})
      .or('last_test_at.is.null,last_test_at.lt.'+cutoff).select('endpoint_hash,subscription,session_id,user_id').maybeSingle();
    if(error)return failure();
    if(!data)return privateJson({ok:false,error:'알림 설정을 확인하고 30초 후 다시 시도해 주세요.'},429);
    return await deliver(data,{kind:'test'})?privateJson({ok:true}):privateJson({ok:false,error:'테스트 전송 실패 · 알림을 다시 설정해 주세요.'},502);
  }
  return privateJson({ok:false},400);
}
export {handle as GET,handle as POST,handle as DELETE};
