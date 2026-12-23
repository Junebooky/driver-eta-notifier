import type { LocationPreset } from '@/types';
import type { ScheduleItem } from '@/data/ferrariSchedules';
import { driverStops, maxDriverStops, validDriverStop } from './driverWaypoints';

export type RoutePoint = Pick<LocationPreset,'name'|'address'|'lat'|'lng'>;
export type SavedRoute = {id:string;name:string;points:RoutePoint[]};

export function cleanPoints(input:unknown):RoutePoint[] | null {
  if(!Array.isArray(input) || input.length<2 || input.length>maxDriverStops+2 ||
    !input.every(validDriverStop))return null;
  return input.map(({name,address,lat,lng})=>({name:name.trim(),address:address?.trim() || '',lat,lng}));
}

export function schedulePoints(item:ScheduleItem){
  return cleanPoints([
    {name:item.origin_name,address:item.origin_address,lat:item.origin_lat,lng:item.origin_lng},
    ...driverStops(item),
    {name:item.destination_name,address:item.destination_address,lat:item.destination_lat,lng:item.destination_lng},
  ]);
}

export function presetPoints(preset:LocationPreset){
  const pack=preset.packageData ?? preset.package_data;
  if(!pack || !Array.isArray(pack.waypoints))return null;
  return cleanPoints([pack.origin,...pack.waypoints,pack.destination]);
}

export function routePackage(points:RoutePoint[],reverse=false):NonNullable<LocationPreset['packageData']>{
  const ordered=reverse?[...points].reverse():points;
  const locations=ordered.map((p,i):LocationPreset=>({
    ...p,id:'route-'+i+'-'+p.lat+'-'+p.lng,category:'CUSTOM',shortName:p.name,
  }));
  return {origin:locations[0],waypoints:locations.slice(1,-1),destination:locations[locations.length-1]};
}
