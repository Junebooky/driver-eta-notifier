'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { DriverProfile, LocationPreset } from '@/types';
import { NaviDrivingLogConfirmModal } from '@/components/NaviDrivingLogConfirmModal';
import { captureActionSnapshot, syncNavigationRouteToDrivingLog } from '@/utils/freshEtaActionPipeline';
import { launchNavigationApp } from '@/utils/navigation';
import { located, type Pin } from '@/utils/logMap';

// Single-destination shortcuts have no designated departure point.
// Use a one-time fix only when permission is already granted.
export function PointNavigation({destination,profile,bookingId,cancel,confirm}:{
  destination:Pin; profile:DriverProfile; bookingId?:string; cancel:()=>void; confirm:()=>void;
}){
  const [fix,setFix]=useState<GeolocationCoordinates>();
  useEffect(()=>{
    let active=true;
    void navigator.permissions?.query({name:'geolocation'}).then(status=>{
      if(active && status.state==='granted')navigator.geolocation?.getCurrentPosition(({coords})=>{
        if(active && coords.accuracy<=100)setFix(coords);
      },()=>{}, {maximumAge:15000,timeout:4000});
    }).catch(()=>{});
    return ()=>{active=false;};
  },[]);
  const point=fix && {lat:+fix.latitude.toFixed(4),lng:+fix.longitude.toFixed(4)};
  const known=located(point);
  const name=known?'현재 위치':'현재 위치 · 출발 좌표 미확인';
  function start(record:boolean){
    if(record){
      const origin:LocationPreset={id:'gps_current',name,shortName:name,category:'CUSTOM',
        lat:known?point.lat:NaN,lng:known?point.lng:NaN};
      const snapshot=captureActionSnapshot({origin,bookingId,driverProfile:profile,
        destination:{...destination,id:'shortcut',shortName:destination.name,category:'CUSTOM'}});
      void syncNavigationRouteToDrivingLog({snapshot,routeResult:{
        durationMinutes:0,distanceKm:0,etaFormatted:'--:--',source:'unverified',isFresh:false,
        departureTimeFormatted:snapshot.departureTimeFormatted,computedAt:snapshot.clickedAt.toISOString(),
        routeFingerprint:snapshot.idempotencyKey,
      }});
    }
    confirm();
    void launchNavigationApp(profile.defaultNavi,destination,undefined,[]);
  }
  return createPortal(<NaviDrivingLogConfirmModal isOpen onClose={cancel} onConfirm={start}
    originName={name} destinationName={destination.name} naviProvider={profile.defaultNavi}/>,document.body);
}
