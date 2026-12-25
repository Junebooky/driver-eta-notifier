import {verifyServerAuth} from '@/lib/auth/serverAuth';
import {boundedBody,sameOrigin,privateJson} from '@/lib/driverReports/http';
import {supabaseAdmin} from '@/lib/supabase/server';
import {checkRateLimit} from '@/utils/receiptOcr';
import {located,type Point} from '@/utils/logMap';
import {closest,facility,kinds,type Kind,type Facility} from '@/utils/nearby';

async function search(p:Point,kind:Kind,radius:number,provider:'카카오'|'TMAP'){
  const keyword=kind==='toilet'?'화장실':kind==='free'?'무료주차장':'주차장';
  const kakao=provider==='카카오';
  const key=kakao?process.env.KAKAO_REST_API_KEY:process.env.TMAP_API_KEY;
  if(!key)throw Error();
  const category=keyword==='주차장';
  const url=new URL(kakao?'https://dapi.kakao.com/v2/local/search/'+(category?'category':'keyword')+'.json':'https://apis.openapi.sk.com/tmap/pois');
  url.search=new URLSearchParams(kakao?{x:String(p.lng),y:String(p.lat),radius:String(radius),sort:'distance',size:'15',
    ...(category?{category_group_code:'PK6'}:{query:keyword})}:
    {version:'1',searchKeyword:keyword,centerLat:String(p.lat),centerLon:String(p.lng),searchtypCd:'R',
      count:'50',page:'1',reqCoordType:'WGS84GEO',resCoordType:'WGS84GEO'}).toString();
  const res=await fetch(url,{headers:kakao?{Authorization:'KakaoAK '+key}:{appKey:key},cache:'no-store',signal:AbortSignal.timeout(4500)});
  if(res.status===204)return [];
  if(!res.ok)throw Error();
  const data=await res.json();
  const rows=kakao?data.documents:data.searchPoiInfo?.pois?.poi;
  if(!Array.isArray(rows))throw Error();
  const list:Facility[]=[];
  for(const raw of rows){
    const item=raw&&facility(raw,provider,kind);
    if(item)list.push(item);
  }
  return list;
}
async function providers(p:Point,kind:Kind,radius:number){
  let success=false;
  for(const provider of ['카카오','TMAP'] as const){
    try{
      const list=await search(p,kind,radius,provider);
      success=true;
      if(closest(p,list,radius).length)return list;
    }catch{/* Provider credentials and coordinates must stay out of logs. */}
  }
  if(!success)throw Error();
  return [];
}
async function reports(org:string,p:Point,kind:Kind,radius:number){
  if(kind==='free')return [];
  const dy=radius/109000,dx=radius/84000;
  const {data,error}=await supabaseAdmin.from('discussions').select('place,title,body,lat,lng,updated_at')
    .eq('org',org).in('category',['실시간','장소 정보','주차 정보','공항 정보'])
    .gte('lat',p.lat-dy).lte('lat',p.lat+dy).gte('lng',p.lng-dx).lte('lng',p.lng+dx)
    .or('expires.is.null,expires.gt.'+new Date().toISOString()).order('updated_at',{ascending:false}).limit(100);
  if(error)throw Error();
  const list:Facility[]=[];
  for(const r of data||[]){
    const note=[r.title,r.body].filter(Boolean).join(' · ');
    const pattern=kind==='waiting'?/대기|정차|회차/:kind==='toilet'?/화장실/:/주차/;
    if(r.place&&pattern.test(r.place+' '+note))list.push({lat:Number(r.lat),lng:Number(r.lng),source:'기사 제보',name:r.place,
      address:'',note,date:r.updated_at});
  }
  return list;
}
export async function POST(req:Request){
  const {ok,session:s}=await verifyServerAuth(req);
  const fail=(status:number)=>privateJson({ok:false},status);
  if(!ok||!s?.driverId||s.role!=='driver'||s.reportDevice||!s.org||!req.headers.has('origin')||!sameOrigin(req))return fail(403);
  let input;
  try{input=JSON.parse(new TextDecoder().decode(await boundedBody(req,512)));}catch{return fail(400);}
  if(typeof input?.kind!=='string'||!Object.hasOwn(kinds,input.kind)||![500,1000,3000,5000].includes(input.radius)||!located({lat:input.lat,lng:input.lng}))return fail(400);
  if(!checkRateLimit('nearby:'+s.driverId,30).allowed)return fail(429);
  const center={lat:+input.lat.toFixed(4),lng:+input.lng.toFixed(4)};
  const {radius,kind}=input;
  const [pois,team]=await Promise.allSettled([providers(center,kind,radius),reports(s.org,center,kind,radius)]);
  const rows=closest(center,[...(team.status==='fulfilled'?team.value:[]),...(pois.status==='fulfilled'?pois.value:[])],radius);
  return privateJson({ok:true,rows,providerError:pois.status==='rejected',teamError:team.status==='rejected'});
}
