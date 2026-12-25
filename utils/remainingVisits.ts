import type {DriverEventStop} from './driverEventFavorites';
import type {RouteStopItem} from './drivingLog';

const key=(s?:string)=>s?.replace(/\s/g,'').toLowerCase()||'';
// A recorded visit can satisfy only one occurrence of a repeated stop.
export function remainingVisits(stops:DriverEventStop[],records:RouteStopItem[]){
  const used=new Set<number>();
  return stops.map((stop,index)=>({stop,index})).filter(({stop})=>{
    if(!key(stop.name))return false;
    const i=records.findIndex((r,n)=>!used.has(n)&&key(r.place)===key(stop.name)&&
      (!key(r.address)||!key(stop.address)||key(r.address)===key(stop.address)));
    if(i<0)return true;
    used.add(i);
    return false;
  });
}
