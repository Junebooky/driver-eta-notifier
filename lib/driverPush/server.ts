import { createHash } from 'node:crypto';
import webpush, { type PushSubscription } from 'web-push';
import { supabaseAdmin } from '@/lib/supabase/server';

export const table='driver_push_subscriptions';
export const hash=(value:string)=>createHash('sha256').update(value).digest('hex');
const hosts=new Set(['fcm.googleapis.com','web.push.apple.com','updates.push.services.mozilla.com','push.services.mozilla.com']);
export function validEndpoint(endpoint:unknown):endpoint is string {
  if(typeof endpoint!=='string' || endpoint.length>2048)return false;
  try{
    const url=new URL(endpoint);
    return url.protocol==='https:' && url.origin+url.pathname+url.search===endpoint &&
      !url.port && hosts.has(url.hostname) && url.pathname.length>1;
  }catch{return false;}
}
export function parseSubscription(input:unknown):PushSubscription|null{
  const sub=input as Partial<PushSubscription>|null;
  if(!validEndpoint(sub?.endpoint) || !sub?.keys)return null;
  const {auth,p256dh}=sub.keys;
  if(typeof auth!=='string' || typeof p256dh!=='string' || !/^[\w-]{22}$/.test(auth) ||
    !/^[\w-]{87}$/.test(p256dh) || Buffer.from(p256dh,'base64url')[0]!==4)return null;
  return {endpoint:sub.endpoint,keys:{auth,p256dh}};
}

export function publicKey(){
  return process.env.DRIVER_VAPID_PRIVATE_KEY && process.env.DRIVER_VAPID_PUBLIC_KEY || '';
}
type Event={ttl?:number;kind:'discussion'|'departure'|'remind'|'complete'|'review'|'test'; booking?:string; date?:string};
type Destination={endpoint_hash:string;subscription:PushSubscription;session_id:string;user_id:string};
export async function deliver(row:Destination,event:Event){
  const sub=parseSubscription(row.subscription);
  if(!sub || !publicKey())return false;
  try{
    const active=await supabaseAdmin.rpc('is_active_auth_session',{p_session_id:row.session_id,p_user_id:row.user_id});
    if(active.error || active.data!==true)return false;
    await webpush.sendNotification(sub,JSON.stringify(event),{
      vapidDetails:{subject:'https://driver-eta-notifier.vercel.app',publicKey:publicKey(),privateKey:process.env.DRIVER_VAPID_PRIVATE_KEY!},
      TTL:event.ttl ?? (event.kind==='test'?60:3600),timeout:4000,
      topic:hash(event.kind+':'+(event.booking || event.date || '')).slice(0,32),
    });
    return true;
  }catch(err){
    if([404,410].includes((err as {statusCode?:number}).statusCode || 0)){
      await supabaseAdmin.from(table).delete().eq('endpoint_hash',row.endpoint_hash).eq('session_id',row.session_id);
    }
    return false;
  }
}

// Notification failures must not cause a committed trip or review to be retried.
export async function notifyDriver(org:string,driver:string|undefined,event:Event){
  if(!driver || !publicKey())return 0;
  try{
    const {data,error}=await supabaseAdmin.from(table).select('endpoint_hash,subscription,session_id,user_id')
      .eq('organization_id',org).eq('driver_id',driver).order('updated_at',{ascending:false}).limit(10);
    if(error || !data?.length)return 0;
    if(event.kind==='complete'){
      const logs=await supabaseAdmin.from('driving_logs').select('status').eq('organization_id',org)
        .eq('driver_id',driver).eq('booking_id',event.booking).eq('driving_date',event.date).maybeSingle();
      if(logs.error || (logs.data && logs.data.status!=='draft'))return 0;
    }
    const results=await Promise.allSettled(data.map(row=>deliver(row,event)));
    return results.filter(r=>r.status==='fulfilled' && r.value).length;
  }catch{return 0;}
}
