import type {ScheduleItem} from '@/data/ferrariSchedules';
import {driverStops} from './driverWaypoints';
import {located} from './logMap';

export const categories=['실시간','장소 정보','주차 정보','차량 정보','공항 정보','기사 쉼터','자유토론'];
export type Place={name:string;lat?:number;lng?:number};
type Entry={id:string;author_name:string;official:boolean;mine:boolean;created_at:string;body:string};
export type Reply=Entry & {parent_id?:string;mention_name?:string;photo?:boolean;portrait?:string;version?:string;unread?:boolean};
export const replyCount=(counts:Record<string,number>|null)=>Object.values(counts||{}).reduce((n,v)=>n+v,0);
export type Post=Entry & {checked_at?:string;title:string;category:string;place:string;lat?:number;lng?:number;
  updated_at:string;photo:boolean;pinned:boolean;expires?:string;helpful:number;liked:boolean;
  replies:number;saved:boolean;flagged:boolean;flags:number;verified:number;confirmed:boolean};
export const closed=(p:Post)=>!!p.expires && Date.parse(p.expires)<=Date.now();
export function tripPlaces(trips:ScheduleItem[]){
  const options:Place[]=[];
  for(const t of trips){
    for(const p of [{name:t.origin_name,lat:t.origin_lat,lng:t.origin_lng},...driverStops(t),
      {name:t.destination_name,lat:t.destination_lat,lng:t.destination_lng}]){
      const name=p.name?.trim();
      if(!name || /자택|우리집|차고지|현재 위치|현위치/.test(name))continue;
      const point=located(p)?{name,lat:+p.lat.toFixed(3),lng:+p.lng.toFixed(3)}:{name};
      if(!options.some(v=>v.name===name && v.lat===point.lat && v.lng===point.lng))options.push(point);
    }
  }
  return options;
}
export function relevant(p:Post,places:Place[]){
  if(!p.place || closed(p))return false;
  return places.some(v=>located(v)&&located(p)?Math.hypot(v.lat-p.lat,(v.lng-p.lng)*.8)<.002:
    v.name.replace(/\s/g,'').toLowerCase()===p.place.replace(/\s/g,'').toLowerCase());
}

export const tipCategories=['실시간','장소 정보','주차 정보','공항 정보'];
type Destination=Pick<import('@/types').LocationPreset,'category'|'name'|'shortName'|'lat'|'lng'>;
const placeKey=(name:string)=>name.replace(/\s/g,'').toLowerCase();

export function destinationPlaces(d:Destination){
  const names=[d.name,d.shortName].map(n=>n?.trim()).filter(Boolean);
  if(d.category==='HOME'||d.category==='RETURN'||names.some(n=>/자택|우리집|차고지|현재위치|현위치|내위치/.test(placeKey(n))))return [];
  return names.filter((n,i)=>n.length<=200&&names.findIndex(v=>placeKey(v)===placeKey(n))===i)
    .map(name=>located(d)?{name,lat:+d.lat.toFixed(3),lng:+d.lng.toFixed(3)}:{name});
}

export function isDestinationTip(p:Post,targets:Place[]){
  return tipCategories.includes(p.category)&&targets.some(t=>placeKey(t.name)===placeKey(p.place)&&relevant(p,[t]));
}
