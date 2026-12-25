import {verifyServerAuth} from '@/lib/auth/serverAuth';
import {UUID,privateJson,boundedBody,sameOrigin} from '@/lib/driverReports/http';
import {supabaseAdmin} from '@/lib/supabase/server';
import sharp from 'sharp';

const fail=(status:number)=>privateJson({ok:false},status);
export async function POST(req:Request){
  const {ok,session:s}=await verifyServerAuth(req);
  if(!ok||!s?.driverId||s.role!=='driver'||s.reportDevice||!req.headers.has('origin')||!sameOrigin(req))return fail(403);
  try{
    const {action,trip,actor,target,note,photo}=JSON.parse(new TextDecoder().decode(await boundedBody(req,2400000)));
    if(actor!==s.driverId)return fail(403);
    if(!['read','save','remove'].includes(action)||typeof trip!=='string'||!UUID.test(trip)||
       (action!=='read'&&(typeof target!=='string'||!UUID.test(target))))return fail(400);
    const payload:Record<string,string>={};
    if(action!=='read')payload.target=target;
    if(action==='save'){
      if(typeof note!=='string'||!note.trim()||note.length>1200)return fail(400);
      payload.note=note.trim();
      if(photo){
        if(typeof photo!=='string'||!photo.startsWith('data:image/jpeg;base64,'))return fail(400);
        const bytes=await sharp(Buffer.from(photo.slice(23),'base64'),{limitInputPixels:4000000}).rotate()
          .resize(900,900,{fit:'inside',withoutEnlargement:true}).jpeg({quality:72}).toBuffer();
        if(bytes.length>280000)return fail(413);
        payload.photo=bytes.toString('base64');
      }
    }
    const r=await supabaseAdmin.rpc('trip_exchange',{p_org:s.org,p_actor:s.driverId,p_trip:trip,p_action:action,p_data:payload});
    if(r.error)return fail(r.error.code==='42501'?403:503);
    return privateJson({ok:true,...r.data});
  }catch{return fail(400);}
}
