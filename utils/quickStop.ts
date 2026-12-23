import type { RouteStopItem } from './drivingLog';

export const unknownPlace = '장소 확인 필요';

export function placeFromLookup(data: {buildingName?:unknown; address?:unknown}) {
  const clean=(value:unknown)=>typeof value==='string' && !/^(GPS 수신|현재 위치|현위치)/.test(value.trim()) ? value.trim() : '';
  const address=clean(data.address);
  const place=clean(data.buildingName) || address;
  return place ? {place,address:address || undefined} : undefined;
}

// A single reading per tap. Never attach coordinates or the navigation destination to the log.
export async function locateQuickStop(signal:AbortSignal) {
  if(!navigator.geolocation || !navigator.onLine)return;
  const {coords}=await new Promise<GeolocationPosition>((resolve,reject)=>{
    navigator.geolocation.getCurrentPosition(resolve,reject,{enableHighAccuracy:true,timeout:7000,maximumAge:0});
  });
  if(signal.aborted || coords.accuracy>100)return;
  const query=new URLSearchParams({lat:String(coords.latitude),lng:String(coords.longitude)});
  const res=await fetch('/api/reverse-geocode?'+query,{cache:'no-store',signal});
  if(!res.ok)return;
  return placeFromLookup(await res.json());
}

export function attachQuickPlace(stops:RouteStopItem[], original:RouteStopItem, location:{place:string;address?:string}) {
  const index=stops.findIndex(stop=>stop.id===original.id && stop.place===unknownPlace &&
    stop.time===original.time && stop.memo===original.memo && !stop.address);
  if(index<0)return stops;
  const updated=[...stops];
  updated[index]={...updated[index],...location};
  return updated;
}
