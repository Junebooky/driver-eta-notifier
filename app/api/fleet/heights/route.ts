import {verifyServerAuth,requireHqAdmin} from '@/lib/auth/serverAuth';
import {supabaseAdmin} from '@/lib/supabase/server';
import {privateJson,sameOrigin,boundedBody,UUID} from '@/lib/driverReports/http';

const fields='id,plate,model,measured_height_mm,height_spec';
const fail=(status:number)=>privateJson({ok:false},status);
export async function GET(req:Request){
  const {ok,session}=await verifyServerAuth(req);
  if(!ok||!session?.org||session.reportDevice)return fail(403);
  const {data,error}=await supabaseAdmin.from('vehicles').select(fields).eq('organization_id',session.org);
  return error?fail(503):privateJson({ok:true,vehicles:data});
}
export async function POST(req:Request){
  const {ok,session}=await requireHqAdmin(req);
  if(!ok||!session||!req.headers.has('origin')||!sameOrigin(req))return fail(403);
  try{
    const {id,plate,height,previous}=JSON.parse(new TextDecoder().decode(await boundedBody(req,1024)));
    const valid=(mm:unknown)=>mm===null||(typeof mm==='number'&&Number.isInteger(mm)&&mm>=1000&&mm<=5000);
    if(typeof id!=='string'||!UUID.test(id)||typeof plate!=='string'||!valid(height)||!valid(previous))return fail(400);
    const query=supabaseAdmin.from('vehicles').update({measured_height_mm:height})
      .eq('organization_id',session.org).eq('id',id).eq('plate',plate);
    const {data,error}=await (previous===null?query.is('measured_height_mm',null):query.eq('measured_height_mm',previous))
      .select(fields).maybeSingle();
    return error?fail(503):data?privateJson({ok:true,vehicle:data}):fail(409);
  }catch{return fail(400);}
}
