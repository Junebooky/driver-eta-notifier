import type { RouteStopItem } from './drivingLog';

export type Point = {lat:number; lng:number};
export type Pin = Point & {name:string};
export type Path = [number,number][]; // longitude, latitude
export type Visit = {name:string; time:string; kind:string; point?:Point};
export type Segment = {from:Point; to:Point; path?:Path; via?:Pin[]};

export function located(p?:Partial<Point> | null):p is Point {
  return !!p && typeof p.lat==='number' && typeof p.lng==='number' &&
    p.lat>=33 && p.lat<=39 && p.lng>=124 && p.lng<=132;
}

export function validPath(path:unknown):path is Path {
  return Array.isArray(path) && path.length>=2 && path.length<=400 &&
    path.every(p=>Array.isArray(p) && located({lng:p[0],lat:p[1]}));
}

// Bound each snapshot so multiple legs still fit in a mobile draft.
export function roadGeometry(features:unknown):Path|undefined {
  if(!Array.isArray(features))return;
  const line:Path=[];
  for(const f of features){
    if(f?.geometry?.type!=='LineString')continue;
    const coords=f.geometry.coordinates;
    if(!Array.isArray(coords))return;
    for(const p of coords){
      if(!Array.isArray(p) || !located({lng:p[0],lat:p[1]}))return;
      line.push([+p[0].toFixed(5),+p[1].toFixed(5)]);
    }
  }
  if(line.length<2)return;
  if(line.length<=400)return line;
  return Array.from({length:400},(_,i)=>line[Math.round(i*(line.length-1)/399)]);
}

export function logMap(stops:RouteStopItem[],clockIn:string){
  const minute=(s:string)=>/^([01]\d|2[0-3]):[0-5]\d$/.test(s)?Number(s.slice(0,2))*60+Number(s.slice(3)):NaN;
  const start=minute(clockIn);
  const order=(s:RouteStopItem)=>{
    const t=minute(s.departureTime||s.time);
    return !Number.isFinite(t)?2880:t<start && start-t>720?t+1440:t;
  };
  const visits:Visit[]=[], segments:Segment[]=[];
  let previous:Point|undefined;
  for(const s of [...stops].sort((a,b)=>order(a)-order(b))){
    const point=located(s)?{lat:s.lat,lng:s.lng}:undefined;
    const nav=!!s.isDraftNavigation;
    const via=Array.isArray(s.mapVia)?s.mapVia.filter(p=>located(p)&&typeof p.name==='string'):[];
    if(nav){
      // Never assume the last destination was the next leg's origin.
      previous=located(s.mapOrigin)?s.mapOrigin:undefined;
      visits.push({name:previous && typeof s.mapOrigin?.name==='string'?s.mapOrigin.name:'출발지 미기록',time:s.departureTime||'',kind:'출발',point:previous});
      for(const p of via)visits.push({name:p.name,time:'',kind:'경유 지정',point:p});
    }
    const time=nav && s.departureTime===s.time && !s.arrivalConfirmed?'':s.time;
    const label=s.memo||s.note||'';
    visits.push({name:String(s.place||'장소 미기록'),time:time||'',point,
      kind:nav?(time?'도착':'목적지'):['출발','도착','승차','하차','대기 도착'].includes(label)?label:'기록'});
    if(previous && point && (via.length || Math.hypot(previous.lat-point.lat,previous.lng-point.lng)>0.0005)){
      segments.push({from:previous,to:point,via,path:nav && validPath(s.mapPath)?s.mapPath:undefined});
    }
    previous=nav?undefined:point;
  }
  return {visits,segments};
}
