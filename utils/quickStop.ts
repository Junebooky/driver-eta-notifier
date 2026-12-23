import type { RouteStopItem } from './drivingLog';

export const unknownPlace = '장소 확인 필요';

export function placeFromLookup(data: {buildingName?:unknown; address?:unknown}) {
  const clean=(value:unknown)=>typeof value==='string' && !/^(GPS 수신|현재 위치|현위치)/.test(value.trim()) ? value.trim() : '';
  const address=clean(data.address);
  const place=clean(data.buildingName) || address;
  return place ? {place,address:address || undefined} : undefined;
}

// Only the point explicitly recorded by a tap, rounded to roughly 10 m.
export async function locateQuickStop(signal:AbortSignal) {
  if(!navigator.geolocation || !navigator.onLine)return;
  const {coords}=await new Promise<GeolocationPosition>((resolve,reject)=>{
    navigator.geolocation.getCurrentPosition(resolve,reject,{enableHighAccuracy:true,timeout:7000,maximumAge:0});
  });
  if(signal.aborted || coords.accuracy>100)return;
  const query=new URLSearchParams({lat:String(coords.latitude),lng:String(coords.longitude)});
  const res=await fetch('/api/reverse-geocode?'+query,{cache:'no-store',signal});
  if(!res.ok)return;
  const result=placeFromLookup(await res.json());
  return result && {...result,lat:+coords.latitude.toFixed(4),lng:+coords.longitude.toFixed(4)};
}

export function attachQuickPlace(stops:RouteStopItem[], original:RouteStopItem, location:{place:string;address?:string;lat?:number;lng?:number}) {
  const index=stops.findIndex(stop=>stop.id===original.id && stop.place===unknownPlace &&
    stop.time===original.time && stop.memo===original.memo && !stop.address);
  if(index<0)return stops;
  const updated=[...stops];
  updated[index]={...updated[index],...location};
  return updated;
}
