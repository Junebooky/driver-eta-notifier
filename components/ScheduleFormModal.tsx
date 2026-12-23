'use client';

import { repeatDates, shiftDay } from '@/utils/scheduleRepeat';
import { driverStops, validDriverStop, maxDriverStops } from '@/utils/driverWaypoints';
import { RouteLibrary } from './driver/RouteLibrary';
import { cleanPoints, routePackage } from '@/utils/savedRoutes';
import { DriverStops } from './driver/DriverStops';
import React, { useState, useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { ScheduleItem } from '@/data/ferrariSchedules';
import { LocationPreset } from '@/types';
import { DEFAULT_PRESET_LOCATIONS } from '@/utils/presets';
import { LocationSearchModal, SelectedLocationData } from './LocationSearchModal';
import { DriverCalendarCard } from './common/DriverCalendarCard';
import { DriverTimePickerModal } from './common/DriverTimePickerModal';
import {
  X,
  Calendar,
  Clock,
  Check,
  Search,
} from 'lucide-react';
import { haptics } from '@/utils/haptics';

interface ScheduleFormModalProps {
  driverId?:string;
  isOpen: boolean;
  onClose: () => void;
  onSave: (newSchedule: ScheduleItem, repeats?: ScheduleItem[]) => void | Promise<void>;
  existing?: ScheduleItem | null;
  initialPlate?: string;
  initialDate?: string; // e.g., '2026-09-28', '20260928', '9.28'
  presets?: LocationPreset[];
  vehicleNo?: string;
  driverName?: string;
  passengerName?: string | null;
  homeLocation?: { name: string; address: string; lat: number; lng: number } | null;
}

interface SelectedLocation {
  name: string;
  address: string;
  lat: number;
  lng: number;
  presetId?: string;
}

// Helper: Normalize incoming date to ISO 'YYYY-MM-DD'
function normalizeToIsoDate(dateStr?: string): string {
  if (!dateStr) {
    const today = new Date();
    const y = today.getFullYear();
    const m = String(today.getMonth() + 1).padStart(2, '0');
    const d = String(today.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  // YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return dateStr;
  }
  // YYYYMMDD
  const digits = dateStr.replace(/\D/g, '');
  if (digits.length === 8) {
    return `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6, 8)}`;
  }
  const currentYear = new Date().getFullYear();
  if (digits.length === 4) {
    return `${currentYear}-${digits.slice(0, 2)}-${digits.slice(2, 4)}`;
  }
  const today = new Date();
  const y = today.getFullYear();
  const m = String(today.getMonth() + 1).padStart(2, '0');
  const d = String(today.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

// Helper: Format ISO 'YYYY-MM-DD' into Korean e.g. "2026년 11월 05일 (목)"
function formatKoreanDate(isoDate: string): string {
  if (!isoDate) return '';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const year = parseInt(parts[0], 10);
  const month = parseInt(parts[1], 10);
  const day = parseInt(parts[2], 10);
  const dateObj = new Date(year, month - 1, day);
  const days = ['일', '월', '화', '수', '목', '금', '토'];
  const dayOfWeek = days[dateObj.getDay()];
  return `${year}년 ${String(month).padStart(2, '0')}월 ${String(day).padStart(2, '0')}일 (${dayOfWeek})`;
}

// Helper: Generate date label for ScheduleItem e.g. "11월 5일 (목)"
function getIsoDateLabel(isoDate: string): string {
  if (!isoDate) return '';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const month = parseInt(parts[1], 10);
  const day = parseInt(parts[2], 10);
  const dateObj = new Date(parseInt(parts[0], 10), month - 1, day);
  const days = ['일', '월', '화', '수', '목', '금', '토'];
  const dayOfWeek = days[dateObj.getDay()];
  return `${month}월 ${day}일 (${dayOfWeek})`;
}

// Helper: Format HH:mm into Korean 12-hour format e.g. "오전 09:00", "오후 02:30"
function formatKoreanTime(timeStr: string): string {
  if (!timeStr) return '';
  const match = timeStr.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return timeStr;
  const h = parseInt(match[1], 10);
  const m = match[2];
  const period = h < 12 ? '오전' : '오후';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  const hStr = String(h12).padStart(2, '0');
  return `${period} ${hStr}:${m}`;
}

export const ScheduleFormModal: React.FC<ScheduleFormModalProps> = ({
  isOpen,
  onClose,
  onSave,
  driverId, initialDate, existing, initialPlate,
  presets,
  vehicleNo = '4호차',
  passengerName,
  homeLocation,
}) => {
  const formId = useId();
  const dateFieldRef = useRef<HTMLDivElement>(null);
  const [mounted, setMounted] = useState(false);
  const [step,setStep] = useState(0);
  const [count,setCount] = useState(2);
  const [isSaving, setIsSaving] = useState(false);
  const errorRef=useRef<HTMLParagraphElement>(null);
  const [saveError, setSaveError] = useState('');

  // Custom Calendar & Time Picker states
  const [isCalendarOpen, setIsCalendarOpen] = useState(false);
  const [isTimePickerOpen, setIsTimePickerOpen] = useState(false);

  // Active Presets: Sync from props or vehicle-isolated localStorage to ensure Personal MY presets are included
  const [activePresets, setActivePresets] = useState<LocationPreset[]>(() => {
    if (presets && presets.length > 0) return presets;
    if (typeof window !== 'undefined' && vehicleNo) {
      const cleanV = vehicleNo.match(/(\d+호차)/)?.[1] || vehicleNo || '4호차';
      try {
        const cached = localStorage.getItem(`cockpit_presets_${cleanV}`);
        if (cached) {
          const parsed = JSON.parse(cached);
          if (Array.isArray(parsed) && parsed.length > 0) return parsed;
        }
      } catch {
        // Fallback
      }
    }
    return DEFAULT_PRESET_LOCATIONS;
  });

  useEffect(() => {
    if (presets && presets.length > 0) {
      setActivePresets(presets);
    } else if (typeof window !== 'undefined' && vehicleNo) {
      const cleanV = vehicleNo.match(/(\d+호차)/)?.[1] || vehicleNo || '4호차';
      try {
        const cached = localStorage.getItem(`cockpit_presets_${cleanV}`);
        if (cached) {
          const parsed = JSON.parse(cached);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setActivePresets(parsed);
          }
        }
      } catch {
        // Fallback
      }
    }
  }, [presets, vehicleNo, isOpen]);

  // 1. Date Field (ISO: YYYY-MM-DD)
  const [pickupDate, setPickupDate] = useState(() => normalizeToIsoDate(initialDate));

  // 2. Location Fields
  const [origin, setOrigin] = useState<SelectedLocation | null>(null);
  const [destination, setDestination] = useState<SelectedLocation | null>(null);

  // Standalone Location Search Modal Target: 'origin' | 'destination' | null
  const [stops,setStops] = useState<LocationPreset[]>([]);
  const [searchModalTarget, setSearchModalTarget] = useState<'origin' | 'destination' | number | null>(null);

  // 3. Time & Details (Unified to '픽업')
  useEffect(()=>{if(saveError)errorRef.current?.scrollIntoView({block:'nearest'});},[saveError]);
  const [vehicles,setVehicles]=useState<{uuid:string;plate:string;model:string}[]>([]);
  const [vehicle,setVehicle]=useState('');
  const [customer,setCustomer]=useState('');
  const [endDate,setEndDate]=useState('');
  const [endTime,setEndTime]=useState('');
  const [pickupTime, setPickupTime] = useState('09:00');
  const [passenger, setPassenger] = useState('');
  const [flight, setFlight] = useState('');
  const [notes, setNotes] = useState('');

  // Validation error highlights
  const [formErrors, setFormErrors] = useState<{ [key: string]: boolean }>({});

  useEffect(() => {
    setMounted(true);
  }, []);

  // Body Scroll Lock
  useEffect(() => {
    if (!isOpen) return;
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = originalOverflow;
    };
  }, [isOpen]);

  // Close calendar when clicking outside dateFieldRef
  useEffect(() => {
    if (!isCalendarOpen) return;
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (dateFieldRef.current && !dateFieldRef.current.contains(e.target as Node)) {
        setIsCalendarOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
    };
  }, [isCalendarOpen]);

  // Reset or pre-fill on modal open
  useEffect(() => {
    if (isOpen) {
      const date=existing?.date || normalizeToIsoDate(initialDate);
      setStep(0);
      setCount(2);
      setPickupDate(date);
      setEndDate(existing?.end_date && existing.end_date!==date ? existing.end_date : '');
      setEndTime(existing?.end_time?.slice(0,5) || '');
      setCustomer(existing?.customer_name || '');
      setStops(driverStops(existing));
      setOrigin(existing?.origin_name ? {name:existing.origin_name,address:existing.origin_address,lat:existing.origin_lat,lng:existing.origin_lng}:null);
      setDestination(existing?.destination_name ? {name:existing.destination_name,address:existing.destination_address,lat:existing.destination_lat,lng:existing.destination_lng}:null);
      setPickupTime(existing?.pickup_time?.slice(0,5) || '09:00');
      setPassenger(existing?.passenger ?? passengerName ?? '');
      setFlight(existing?.flight || '');
      setNotes(existing?.notes || '');
      setVehicle('');
      setVehicles([]);
      const controller=new AbortController();
      const cacheKey='cockpit:fleet:'+driverId;
      fetch('/api/driver/schedules',{cache:'no-store',signal:controller.signal})
        .catch(()=>{
          if(!driverId || controller.signal.aborted)throw Error();
          return null;
        })
        .then(async response=>{
          if(response && !response.ok)throw Error();
          const list:typeof vehicles=response ? (await response.json()).vehicles : JSON.parse(localStorage.getItem(cacheKey)||'null');
          if(controller.signal.aborted)return;
          if(!Array.isArray(list))throw Error();
          if(response && driverId){
            try{localStorage.setItem(cacheKey,JSON.stringify(list.map(({uuid,plate,model})=>({uuid,plate,model}))));}
            catch{/* Online selection still works without a cache. */}
          }
          setVehicles(list);
          setVehicle(existing?.vehicle_id ? (list.some(v=>v.uuid===existing.vehicle_id) ? existing.vehicle_id : '') : list.find((v:{plate:string})=>
            v.plate.replace(/\s/g,'')===initialPlate?.replace(/\s/g,''))?.uuid || '');
          if(!list.length) setSaveError('등록 가능한 차량이 없습니다. 본사에 확인해 주세요.');
        }).catch(()=>{if(!controller.signal.aborted)setSaveError('차량 목록을 불러오지 못했습니다. 다시 열어 주세요.');});
      setSearchModalTarget(null);
      setIsCalendarOpen(false);
      setIsTimePickerOpen(false);
      setFormErrors({});
      setSaveError('');
      return ()=>controller.abort();
    }
  }, [isOpen, driverId, initialDate, existing, initialPlate, passengerName]);

  if (!isOpen || !mounted) return null;

  const points=cleanPoints([origin,...stops,destination]);
  const applyRoute=(pack:NonNullable<LocationPreset['packageData']>)=>{
    setOrigin({...pack.origin,address:pack.origin.address || '',presetId:pack.origin.id});
    setDestination({...pack.destination,address:pack.destination.address || '',presetId:pack.destination.id});
    setStops(pack.waypoints);
    setFormErrors(prev=>({...prev,origin:false,destination:false}));
    setSaveError('');
  };
  const dates = repeatDates(pickupDate, endDate, existing?.id ? 0 : step, count);
  // Form Submit Handler
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;

    const errors: { [key: string]: boolean } = {};
    if (!pickupDate) errors.date = true;
    if (!origin || !Number.isFinite(origin.lat) || !Number.isFinite(origin.lng)) errors.origin = true;
    if (!destination || !Number.isFinite(destination.lat) || !Number.isFinite(destination.lng)) errors.destination = true;

    if (Object.keys(errors).length > 0) {
      setSaveError('픽업 날짜와 출발지·도착지 위치를 확인해 주세요.');
      setFormErrors(errors);
      haptics.warningPulse();
      return;
    }

    if(stops.length>maxDriverStops || !stops.every(validDriverStop)){
      setSaveError('경유지 이름과 위치를 확인해 주세요.');return;
    }
    if(!vehicle || !customer.trim() || !endTime || (endDate || pickupDate)+endTime<=pickupDate+pickupTime){
      setSaveError('차량과 고객사를 입력하고 픽업 이후의 종료 일시를 선택해 주세요.');return;
    }

    // Flight Type detection
    const isAirportDest =
      destination!.name.includes('공항') ||
      destination!.address.includes('공항') ||
      destination!.name.toLowerCase().includes('airport');

    const isAirportOrigin =
      origin!.name.includes('공항') ||
      origin!.address.includes('공항') ||
      origin!.name.toLowerCase().includes('airport');

    let flightType: 'arrival' | 'departure' | 'none' = 'none';
    if (flight) {
      flightType = isAirportDest ? 'departure' : 'arrival';
    } else if (isAirportDest) {
      flightType = 'departure';
    } else if (isAirportOrigin) {
      flightType = 'arrival';
    }

    const resolvedTimeDisplay = `픽업 ${pickupTime}`;

    const newSchedule: ScheduleItem = {
      id: `manual_${Date.now()}`,
      waypoints:stops,
      vehicle_id:vehicle, customer_name:customer.trim(),end_date:endDate||pickupDate,end_time:endTime,
      date: pickupDate,
      dateLabel: getIsoDateLabel(pickupDate),
      pickup_time: `${pickupTime}:00`,
      dropoff_time: null,
      time_display: resolvedTimeDisplay,
      vehicle_no: vehicleNo,
      origin_name: origin!.name,
      origin_address: origin!.address,
      origin_preset_id: origin!.presetId || 'custom_origin',
      origin_lat: origin!.lat,
      origin_lng: origin!.lng,
      destination_name: destination!.name,
      destination_address: destination!.address,
      destination_preset_id: destination!.presetId || 'custom_destination',
      destination_lat: destination!.lat,
      destination_lng: destination!.lng,
      status: 'confirmed',
      passenger: passenger.trim() || 'VIP 승객',
      flight: flight.trim() || undefined,
      flightType: flightType !== 'none' ? flightType : undefined,
      notes: notes.trim() || undefined,
    };

    setIsSaving(true);
    setSaveError('');
    try {
      if (dates.some((d,i)=>i>0 && dates[i-1].end_date+endTime > d.date+pickupTime))
        throw Error('반복 일정끼리 시간이 겹칩니다. 종료일과 시각을 확인해 주세요.');
      await onSave(newSchedule, dates.slice(1).map(d=>({...newSchedule,...d,dateLabel:getIsoDateLabel(d.date)})));
      haptics.successPulse();
      onClose();
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : '저장에 실패했습니다.');
    } finally {
      setIsSaving(false);
    }
  };

  const passengerInputId = `${formId}-passenger`;
  const flightInputId = `${formId}-flight`;
  const notesInputId = `${formId}-notes`;

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm select-none overscroll-contain driver-modal-backdrop"
      style={{ overscrollBehavior: 'contain', touchAction: 'pan-y' }}
      onClick={() => {
        if (!isSaving) onClose();
      }}
    >
      {/* Modal Card */}
      <div
        className="w-full max-w-md bg-[#F6F8FC] rounded-3xl shadow-2xl border border-slate-100/90 overflow-hidden flex flex-col max-h-[92dvh] relative z-10 driver-modal-card"
        style={{ overscrollBehavior: 'contain', touchAction: 'pan-y' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-3 px-5 sm:px-6 pt-5 pb-2 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/images/icons/driver_ui/icon_calendar_add.png"
              alt="새 스케줄 등록 아이콘"
              aria-hidden="true"
              draggable={false}
              className="w-11 h-11 sm:w-12 sm:h-12 object-contain shrink-0 select-none pointer-events-none"
            />
            <div className="min-w-0">
              <h3 className="text-xl font-extrabold text-[#0F172A] tracking-tight leading-snug">
                {existing?.id?'내 일정 수정':'내 일정 등록'}
              </h3>
              <p className="text-xs sm:text-[13px] font-medium text-slate-400 mt-0.5 truncate">
                저장하면 본사에도 반영됩니다
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              if (isSaving) return;
              haptics.lightTap();
              onClose();
            }}
            className="w-9 h-9 rounded-full bg-[#EBEEF5] hover:bg-slate-200/80 text-slate-500 flex items-center justify-center cursor-pointer transition-colors shrink-0"
            aria-label="닫기"
          >
            <X className="w-4 h-4 stroke-[2.2]" />
          </button>
        </div>

        {/* Modal Scrollable Form Body */}
        <form
          inert={isSaving}
          onSubmit={handleSubmit}
          className="px-5 sm:px-6 pt-3 pb-5 space-y-4 overflow-y-auto max-h-[90dvh] flex-1 text-slate-800 overscroll-contain touch-pan-y"
          style={{ overscrollBehavior: 'contain', WebkitOverflowScrolling: 'touch' }}
        >
          {saveError && (
            <p ref={errorRef} role="alert" aria-live="polite" className="text-xs font-bold text-rose-600">
              {saveError}
            </p>
          )}

          {/* 1. 픽업 일자 (클릭 시 모달 높이 변화 없이 플로팅 달력 UI 표시) */}
          <div className="relative" ref={dateFieldRef}>
            <span className="block text-xs sm:text-[13px] font-extrabold text-[#0F172A] mb-1.5">
              픽업 일자
            </span>

            <button
              type="button"
              onClick={() => {
                haptics.lightTap();
                setIsCalendarOpen((prev) => !prev);
              }}
              className={`relative flex items-center justify-between w-full h-12 px-4 bg-white border rounded-2xl shadow-[0_3px_12px_rgba(15,23,42,0.04)] transition-all group cursor-pointer ${
                formErrors.date
                  ? 'border-rose-400 bg-rose-50/50 ring-2 ring-rose-200'
                  : isCalendarOpen
                    ? 'border-[#0055FF] ring-2 ring-[#0055FF]/10'
                    : 'border-slate-100/90 hover:border-blue-200'
              }`}
              aria-label="픽업 일자 선택"
              aria-expanded={isCalendarOpen}
            >
              <span className="text-sm sm:text-[15px] font-bold text-[#0F172A] tracking-tight tabular-nums">
                {formatKoreanDate(pickupDate) || '날짜 선택'}
              </span>
              <Calendar className="w-[18px] h-[18px] text-[#0055FF] shrink-0 stroke-[2]" />
            </button>

            {isCalendarOpen && (
              <div className="absolute left-0 top-full mt-2 z-50 driver-popover-in">
                <DriverCalendarCard
                  value={pickupDate}
                  onChange={(nextIso) => {
                    if (endDate) setEndDate(shiftDay(endDate, (Date.parse(nextIso)-Date.parse(pickupDate))/86400000));
                    setPickupDate(nextIso);
                    if (formErrors.date) {
                      setFormErrors((prev) => ({ ...prev, date: false }));
                    }
                  }}
                  onClose={() => setIsCalendarOpen(false)}
                />
              </div>
            )}
          </div>

          {/* 2. 픽업 경로 (출발지 → 도착지) */}
          <div>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-1">
              <span className="text-xs font-bold text-slate-800">운행 경로</span>
              <div className="flex items-center gap-2">
                {points && <button type="button" className="min-h-9 px-1 text-xs font-semibold text-slate-600"
                  onClick={()=>applyRoute(routePackage(points,true))}>경로 뒤집기</button>}
                {driverId && <RouteLibrary driverId={driverId} current={points} presets={activePresets} apply={applyRoute}/>}
              </div>
            </div>
            <div className="space-y-2.5">
              {/* Origin Card */}
              <div
                role="button"
                tabIndex={0}
                onClick={() => {
                  haptics.lightTap();
                  setSearchModalTarget('origin');
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    haptics.lightTap();
                    setSearchModalTarget('origin');
                  }
                }}
                className={`px-4 py-3.5 rounded-2xl bg-white border shadow-[0_3px_12px_rgba(15,23,42,0.04)] flex items-center justify-between gap-3 transition-all cursor-pointer ${
                  formErrors.origin
                    ? 'border-rose-400 bg-rose-50/40 ring-1 ring-rose-200'
                    : 'border-slate-100/90 hover:border-blue-200'
                }`}
                title="출발지 검색 및 선택"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <span className="px-2.5 py-1 rounded-lg bg-[#EBF2FF] text-[#0055FF] font-extrabold text-xs shrink-0 mt-0.5">
                    출발
                  </span>
                  <div className="min-w-0">
                    <span className="text-sm sm:text-[15px] font-extrabold text-[#0F172A] truncate block leading-snug">
                      {origin ? origin.name : '출발지를 선택해 주세요'}
                    </span>
                    {origin && (
                      <span className="text-xs text-slate-400 font-medium truncate block mt-0.5">
                        {origin.address}
                      </span>
                    )}
                  </div>
                </div>
                <Search className="w-[18px] h-[18px] text-[#0055FF] shrink-0 stroke-[2.2]" />
              </div>

              <DriverStops stops={stops} change={setStops} search={setSearchModalTarget} />

              {/* Destination Card */}
              <div
                role="button"
                tabIndex={0}
                onClick={() => {
                  haptics.lightTap();
                  setSearchModalTarget('destination');
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    haptics.lightTap();
                    setSearchModalTarget('destination');
                  }
                }}
                className={`px-4 py-3.5 rounded-2xl bg-white border shadow-[0_3px_12px_rgba(15,23,42,0.04)] flex items-center justify-between gap-3 transition-all cursor-pointer ${
                  formErrors.destination
                    ? 'border-rose-400 bg-rose-50/40 ring-1 ring-rose-200'
                    : 'border-slate-100/90 hover:border-blue-200'
                }`}
                title="도착지 검색 및 선택"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <span className="px-2.5 py-1 rounded-lg bg-[#0055FF] text-white font-extrabold text-xs shrink-0 mt-0.5">
                    도착
                  </span>
                  <div className="min-w-0">
                    <span className="text-sm sm:text-[15px] font-extrabold text-[#0F172A] truncate block leading-snug">
                      {destination ? destination.name : '도착지를 선택해 주세요'}
                    </span>
                    {destination && (
                      <span className="text-xs text-slate-400 font-medium truncate block mt-0.5">
                        {destination.address}
                      </span>
                    )}
                  </div>
                </div>
                <Search className="w-[18px] h-[18px] text-[#0055FF] shrink-0 stroke-[2.2]" />
              </div>
            </div>
          </div>

          {/* 3. 픽업 시간 (클릭 시 통합 피커 타임 모달 오픈) */}
          <div>
            <span className="block text-xs sm:text-[13px] font-extrabold text-[#0F172A] mb-1.5">
              픽업 시간
            </span>

            <button
              type="button"
              onClick={() => {
                haptics.lightTap();
                setIsTimePickerOpen(true);
              }}
              className="relative flex items-center justify-between w-full h-12 px-4 bg-white border border-slate-100/90 hover:border-blue-200 rounded-2xl shadow-[0_3px_12px_rgba(15,23,42,0.04)] transition-all group cursor-pointer"
              aria-label="픽업 시간 선택"
            >
              <span className="text-sm sm:text-[15px] font-bold text-[#0F172A] tracking-tight tabular-nums">
                {formatKoreanTime(pickupTime) || '시간 선택'}
              </span>
              <Clock className="w-[18px] h-[18px] text-slate-400 group-hover:text-[#0055FF] transition-colors shrink-0 stroke-[2]" />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3 text-sm font-medium text-slate-700">
            <label>종료일<input type="date" min={pickupDate} value={endDate||pickupDate} onChange={e=>setEndDate(e.target.value)} className="mt-2 block w-full min-w-0 rounded-xl bg-slate-50 p-3"/></label>
            <label>종료 시각<input type="time" required value={endTime} onChange={e=>setEndTime(e.target.value)} className="mt-2 block w-full min-w-0 rounded-xl bg-slate-50 p-3"/></label>
            <label className="col-span-2">운행 차량<select required value={vehicle} onChange={e=>setVehicle(e.target.value)} className="mt-2 block w-full rounded-xl bg-slate-50 p-3">
              <option value="">차량을 선택해 주세요</option>
              {vehicles.map(v=><option value={v.uuid} key={v.uuid}>{v.plate} · {v.model}</option>)}
            </select></label>
            <label className="col-span-2">고객사<input required maxLength={160} value={customer} onChange={e=>setCustomer(e.target.value)} placeholder="고객사 또는 개인 고객명" className="mt-2 block w-full rounded-xl bg-slate-50 p-3"/></label>
          </div>
          {/* 4. 승객명 & 항공편명 (선택) — 2-Column Side-by-Side */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor={passengerInputId}
                className="block text-xs sm:text-[13px] font-extrabold text-[#0F172A] mb-1.5"
              >
                승객명
              </label>
              <input
                id={passengerInputId}
                name="passenger_name"
                type="text"
                value={passenger}
                onChange={(e) => setPassenger(e.target.value)}
                placeholder="예: SOYFAN 외 2명"
                className="w-full h-12 px-4 rounded-2xl bg-white border border-slate-100/90 shadow-[0_3px_12px_rgba(15,23,42,0.04)] text-sm sm:text-[15px] font-bold text-[#0F172A] placeholder:font-medium placeholder:text-slate-400 outline-none focus:border-[#0055FF] focus:ring-2 focus:ring-[#0055FF]/10 transition-all"
              />
            </div>

            <div>
              <label
                htmlFor={flightInputId}
                className="block text-xs sm:text-[13px] font-extrabold text-[#0F172A] mb-1.5"
              >
                항공편명 (선택)
              </label>
              <input
                id={flightInputId}
                name="flight_number"
                type="text"
                value={flight}
                onChange={(e) => setFlight(e.target.value.toUpperCase())}
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                placeholder="예: SQ 612"
                className="w-full h-12 px-4 rounded-2xl bg-white border border-slate-100/90 shadow-[0_3px_12px_rgba(15,23,42,0.04)] text-sm sm:text-[15px] font-bold text-[#0F172A] placeholder:font-medium placeholder:text-slate-400 outline-none focus:border-[#0055FF] focus:ring-2 focus:ring-[#0055FF]/10 transition-all uppercase"
              />
            </div>
          </div>

          {/* 5. 의전 메모 / 특이사항 */}
          <div>
            <label
              htmlFor={notesInputId}
              className="block text-xs sm:text-[13px] font-extrabold text-[#0F172A] mb-1.5"
            >
              의전 메모 / 특이사항
            </label>
            <input
              id={notesInputId}
              name="protocol_notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="예: VIP 전담 의전 영접, 수하물 3개 등 특이사항 입력"
              className="w-full h-12 px-4 rounded-2xl bg-white border border-slate-100/90 shadow-[0_3px_12px_rgba(15,23,42,0.04)] text-sm sm:text-[15px] font-bold text-[#0F172A] placeholder:font-medium placeholder:text-slate-400 outline-none focus:border-[#0055FF] focus:ring-2 focus:ring-[#0055FF]/10 transition-all"
            />
          </div>

          {!existing?.id && <fieldset disabled={isSaving} className="rounded-2xl bg-slate-50 p-3 text-sm text-slate-700">
            <label className="flex items-center justify-between font-semibold">반복 등록
              <select className="rounded-xl bg-white px-3 py-2" value={step} onChange={e=>setStep(Number(e.target.value))}>
                <option value={0}>한 번만</option><option value={1}>매일</option><option value={7}>매주</option>
              </select>
            </label>
            {step > 0 && <>
              <label className="mt-2 flex items-center justify-between">첫날 포함
                <select className="rounded-xl bg-white px-3 py-2" value={count} onChange={e=>setCount(Number(e.target.value))}>
                  {Array.from({length:13},(_,i)=><option key={i} value={i+2}>{i+2}회</option>)}
                </select>
              </label>
              <p className="mt-3 text-xs leading-5">{dates.map(d=>getIsoDateLabel(d.date)).join(' · ')}</p>
              <p className="mt-2 text-xs leading-5 text-slate-500">날짜별로 따로 저장됩니다. 겹치는 일정은 전송 대기 목록에서 확인하세요.</p>
            </>}
          </fieldset>}

          {/* 6. Modal Actions Footer */}
          <div className="flex items-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => {
                if (isSaving) return;
                haptics.lightTap();
                onClose();
              }}
              className="flex-1 h-13 rounded-2xl bg-white border border-slate-100/90 shadow-[0_4px_14px_rgba(15,23,42,0.05)] text-slate-600 font-extrabold text-sm sm:text-[15px] hover:bg-slate-50 active:scale-[0.98] transition-all cursor-pointer"
            >
              취소
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="flex-[2] h-13 rounded-2xl bg-[#0055FF] hover:bg-[#0046D5] text-white font-extrabold text-sm sm:text-[15px] shadow-[0_6px_18px_rgba(0,85,255,0.28)] active:scale-[0.98] transition-all cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <Check className="w-4.5 h-4.5 stroke-[2.5]" />
              <span>{isSaving ? '저장 중…' : dates.length>1 ? dates.length+'건 저장' : '스케줄 저장'}</span>
            </button>
          </div>
        </form>
      </div>

      {/* Unified Driver Time Picker Modal (피커 타임 UI) */}
      <DriverTimePickerModal
        isOpen={isTimePickerOpen}
        title="픽업 시각 설정"
        value={pickupTime}
        onClose={() => setIsTimePickerOpen(false)}
        onConfirm={(nextTime) => setPickupTime(nextTime)}
      />

      {/* Standalone Location Search Modal (Child Layer: z-[110]) */}
      {searchModalTarget !== null && (
        <LocationSearchModal
          isOpen={true}
          onClose={() => setSearchModalTarget(null)}
          target={typeof searchModalTarget==='number' ? 'waypoint' : searchModalTarget}
          presets={activePresets}
          homeLocation={homeLocation}
          currentSelectedId={typeof searchModalTarget==='number' ? stops[searchModalTarget]?.id : searchModalTarget === 'origin' ? origin?.presetId : destination?.presetId}
          onSelectLocation={(loc: SelectedLocationData) => {
            if(loc.packageData || loc.isPackage){
              const pack=loc.packageData;
              const route=pack && Array.isArray(pack.waypoints) && cleanPoints([pack.origin,...pack.waypoints,pack.destination]);
              if(route)applyRoute(routePackage(route));
              else setSaveError('경로 정보가 불완전합니다. 내 경로에서 다시 선택해 주세요.');
            } else if (typeof searchModalTarget === 'number') {
              const next=[...stops];
              next[searchModalTarget]={
                id:loc.id || crypto.randomUUID(), name:loc.name || loc.shortName,
                shortName:loc.shortName || loc.name, address:loc.address || loc.name,
                lat:loc.lat, lng:loc.lng, category:'CUSTOM',
              };
              setStops(next);
            } else if (searchModalTarget === 'origin') {
              setOrigin({
                name: loc.shortName || loc.name,
                address: loc.address || loc.name,
                lat: loc.lat,
                lng: loc.lng,
                presetId: loc.id,
              });
              if (formErrors.origin) setFormErrors((prev) => ({ ...prev, origin: false }));
            } else if (searchModalTarget === 'destination') {
              setDestination({
                name: loc.shortName || loc.name,
                address: loc.address || loc.name,
                lat: loc.lat,
                lng: loc.lng,
                presetId: loc.id,
              });
              if (formErrors.destination) setFormErrors((prev) => ({ ...prev, destination: false }));
            }
            setSearchModalTarget(null);
          }}
        />
      )}
    </div>,
    document.body
  );
};
