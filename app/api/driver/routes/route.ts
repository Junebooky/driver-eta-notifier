import { verifyServerAuth } from '@/lib/auth/serverAuth';
import { privateJson, sameOrigin, UUID, boundedBody } from '@/lib/driverReports/http';
import { supabaseAdmin } from '@/lib/supabase/server';
import { cleanPoints } from '@/utils/savedRoutes';

const fail=(error:string,status=400)=>privateJson({ok:false,error},status);

async function handle(req:Request){
  const auth=await verifyServerAuth(req,'driver');
  const session=auth.session;
  if(!auth.ok || session?.role!=='driver' || !session.driverId || session.reportDevice)
    return fail('기사 개인 계정으로 로그인해 주세요.',403);
  const owner={driver_id:session.driverId,organization_id:session.org};
  const routes=()=>supabaseAdmin.from('driver_routes');
  try {
    if(req.method==='GET'){
      const result=await routes().select('id,name,points',{count:'exact'}).match(owner).order('created_at',{ascending:false});
      if(result.error || !result.data || (result.count!=null && result.count!==result.data.length))
        return fail('저장한 경로를 불러오지 못했습니다.',503);
      return privateJson({ok:true,routes:result.data});
    }
    if(!req.headers.get('origin') || !sameOrigin(req))return fail('요청 주소를 확인해 주세요.',403);
    let body;
    try {body=JSON.parse(new TextDecoder().decode(await boundedBody(req,180000)));}
    catch{return fail('경로 내용을 확인해 주세요.');}
    if(body?.driverId!==session.driverId)return fail('기사 계정이 바뀌었습니다. 다시 로그인해 주세요.',403);
    if(req.method==='DELETE'){
      if(typeof body.id!=='string' || !UUID.test(body.id))return fail('삭제할 경로를 확인해 주세요.');
      const result=await routes().delete().match(owner).eq('id',body.id).select('id');
      if(result.error)return fail('경로를 삭제하지 못했습니다.',503);
      if(!result.data?.length)return fail('저장한 경로가 없습니다.',404);
      return privateJson({ok:true});
    }
    const name=typeof body.name==='string'?body.name.trim():'';
    const points=cleanPoints(body.points);
    if(!points || !name || name.length>40)return fail('경로 이름과 장소를 확인해 주세요.');
    const result=await routes().insert({...owner,name,points}).select('id,name,points').single();
    if(result.error?.code==='23505')return fail('같은 이름이 있습니다. 다른 이름으로 저장해 주세요.',409);
    if(result.error || !result.data)return fail('경로를 저장하지 못했습니다.',503);
    return privateJson({ok:true,route:result.data});
  }catch{return fail('연결을 확인한 뒤 다시 시도해 주세요.',503);}
}
export {handle as GET,handle as POST,handle as DELETE};
