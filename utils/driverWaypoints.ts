import type { ScheduleItem } from '@/data/ferrariSchedules';
import type { LocationPreset } from '@/types';
import type { RouteWaypointItem } from '@/types/emailHq';

export const maxDriverStops = 20;

// The saved itinerary includes both endpoints. The driver editor manages only intermediate stops.
export function driverStops(item?: ScheduleItem | null): LocationPreset[] {
  if (item?.routeWaypoints && item.routeWaypoints.length > 2) {
    return [...item.routeWaypoints].sort((a,b)=>a.order-b.order).slice(1,-1).map(point=>({
      id:point.id, name:point.location, shortName:point.location,
      address:point.address || point.clientAddress || '', category:'CUSTOM',
      lat:point.isPoiConfirmed ? point.lat ?? NaN : NaN,
      lng:point.isPoiConfirmed ? point.lng ?? NaN : NaN,
    }));
  }
  return (item?.adminWaypoints?.length ? item.adminWaypoints : item?.waypoints || []).map(point=>({
    id:point.id, name:point.name, shortName:point.shortName || point.name,
    address:point.address || '', category:'CUSTOM', lat:point.lat, lng:point.lng,
  }));
}

export function validDriverStop(point:unknown):point is Pick<LocationPreset,'name'|'address'|'lat'|'lng'> {
  if(!point || typeof point!=='object')return false;
  const p=point as Partial<LocationPreset>;
  return typeof p.name==='string' && !!p.name.trim() && p.name.length<=200 &&
    (p.address===undefined || (typeof p.address==='string' && p.address.length<=2000)) &&
    typeof p.lat==='number' && Math.abs(p.lat)<=90 && typeof p.lng==='number' && Math.abs(p.lng)<=180 &&
    !(p.lat===0 && p.lng===0);
}

type Endpoints = Pick<ScheduleItem,'origin_name'|'origin_address'|'origin_lat'|'origin_lng'|
  'destination_name'|'destination_address'|'destination_lat'|'destination_lng'|'pickup_time'>;

export function driverItinerary(trip:Endpoints, stops:unknown):RouteWaypointItem[] | undefined {
  // Older queued edits omit the field. An explicit empty list removes existing stops.
  if(stops===undefined)return undefined;
  if(!Array.isArray(stops) || stops.length>maxDriverStops || !stops.every(validDriverStop))
    throw Error('경유지 이름과 위치를 확인해 주세요.');
  if(!stops.length)return [];
  const points=[
    {name:trip.origin_name,address:trip.origin_address,lat:trip.origin_lat,lng:trip.origin_lng},
    ...stops,
    {name:trip.destination_name,address:trip.destination_address,lat:trip.destination_lat,lng:trip.destination_lng},
  ];
  return points.map((p,index)=>({
    id:'driver-stop-'+(index+1),order:index+1,location:p.name.trim(),address:p.address?.trim() || '',
    lat:p.lat,lng:p.lng,isPoiConfirmed:true,
    ...(index===0 ? {time:trip.pickup_time.slice(0,5)} : {}),
  }));
}
