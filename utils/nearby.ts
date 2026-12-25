import {located,type Point} from './logMap';

export const kinds={parking:'주차장',waiting:'대기 장소',toilet:'화장실',free:'무료 주차장'};
export type Kind=keyof typeof kinds;
export type Facility=Point & {name:string;address:string;source:'카카오'|'TMAP'|'기사 제보';note?:string;date?:string};
export type Result=Facility & {meters:number;id:string};
export function distance(a:Point,b:Point){
  const rad=Math.PI/180;
  const h=Math.sin((b.lat-a.lat)*rad/2)**2+Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*Math.sin((b.lng-a.lng)*rad/2)**2;
  return 12742000*Math.asin(Math.sqrt(h));
}
export function closest(center:Point,rows:Facility[],radius:number){
  const out:Result[]=[];
  for(const row of rows.filter(r=>located(r)&&r.name.trim()).map(r=>({...r,d:distance(center,r)})).filter(r=>r.d<=radius).sort((a,b)=>a.d-b.d)){
    const name=row.name.replace(/\s/g,'');
    if(out.some(v=>v.source===row.source&&v.name.replace(/\s/g,'')===name&&distance(v,row)<25))continue;
    const {d,...rest}=row;
    out.push({...rest,id:String(out.length+1),meters:Math.round(d)});
  }
  return out;
}
export function facility(raw:Record<string,any>,source:'카카오'|'TMAP',kind:Kind):Facility|undefined{
  const kakao=source==='카카오';
  const name=String(kakao?raw.place_name||'':raw.name||'').trim();
  const front={lat:Number(raw.frontLat),lng:Number(raw.frontLon)};
  const point=kakao?{lat:Number(raw.y),lng:Number(raw.x)}:located(front)?front:{lat:Number(raw.noorLat),lng:Number(raw.noorLon)};
  const info=name+' '+String(kakao?raw.category_name||'':raw.lowerBizName||'');
  if(!located(point)||!name)return;
  if(kind==='free'&&(!/무료\s*주차/.test(name)||/유료|조건부|무료.*종료/.test(name)))return;
  if(kind==='toilet'&&!/화장실/.test(info))return;
  if(!kakao&&kind!=='toilet'&&!/주차/.test(info))return;
  const address=kakao?raw.road_address_name||raw.address_name:raw.newAddressList?.newAddress?.[0]?.fullAddressRoad||
    [raw.upperAddrName,raw.middleAddrName,raw.lowerAddrName,raw.detailAddrName].filter(Boolean).join(' ');
  return {...point,source,name,address:String(address||'')};
}
