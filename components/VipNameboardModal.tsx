'use client';

import React, { useEffect, useRef, useState } from 'react';
import { X, Maximize2, Sparkles, Moon, Sun } from 'lucide-react';
import { haptics } from '@/utils/haptics';
import { formatVipNameboardText } from '@/utils/driverConvenience';
import { holdPicketWakeLock, PICKET_COLORS, type PicketColor, type PicketMotion, type PicketSpeed, type PicketWakeStatus } from '@/utils/vipPicket';
import { VipPicketBoard } from '@/components/VipPicketBoard';

interface VipNameboardModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultGuestName?: string;
  brandTitle?: string;
}

const HONORIFICS = ['', 'Mr.', 'Ms.', 'Dr.', 'VIP'] as const;
const MOTIONS = [['auto','자동'],['scroll','흐르기'],['fixed','고정']] as const;
const SPEEDS = [['slow','느리게'],['normal','보통'],['fast','빠르게']] as const;
const COLORS = [['amber','앰버'],['white','화이트'],['ice','아이스 블루']] as const;
const controlClass = (selected: boolean) => `min-h-9 rounded-xl px-2 py-1.5 text-xs font-bold transition-colors cursor-pointer ${selected ? 'bg-[#EEF4FF] text-[#1E60F3] border border-blue-200' : 'bg-slate-50 text-slate-600 border border-transparent'}`;

export const VipNameboardModal: React.FC<VipNameboardModalProps> = ({
  isOpen, onClose, defaultGuestName = '', brandTitle = 'VIP LIMOUSINE KOREA',
}) => isOpen ? <OpenAirportPicket key={JSON.stringify([defaultGuestName,brandTitle])}
  onClose={onClose} defaultGuestName={defaultGuestName} brandTitle={brandTitle}/> : null;

// Remount when the modal closes or the assigned guest changes. Do not reuse
// the previous passenger's custom sign for the next pickup.
function OpenAirportPicket({onClose,defaultGuestName,brandTitle}: Required<Omit<VipNameboardModalProps,'isOpen'>>) {
  const [mode,setMode] = useState<'led'|'classic'>('led');
  const [honorific,setHonorific] = useState<(typeof HONORIFICS)[number]>('');
  const [guestName,setGuestName] = useState(defaultGuestName);
  const [subtitle,setSubtitle] = useState(brandTitle);
  const [theme,setTheme] = useState<'dark'|'light'>('dark');
  const [color,setColor] = useState<PicketColor>('amber');
  const [motion,setMotion] = useState<PicketMotion>('auto');
  const [speed,setSpeed] = useState<PicketSpeed>('normal');
  const [full,setFull] = useState(false);
  const [controls,setControls] = useState(true);
  const [wake,setWake] = useState<PicketWakeStatus>('inactive');
  const root = useRef<HTMLDivElement>(null);
  const fullRef = useRef(false);
  const wasNative = useRef(false);
  const mounted = useRef(true);
  const cta = useRef<HTMLButtonElement>(null);
  const closeFull = () => {
    fullRef.current = false;
    wasNative.current = false;
    setFull(false);
    if (document.fullscreenElement === root.current && root.current) void document.exitFullscreen?.().catch(() => {});
    window.requestAnimationFrame(() => cta.current?.focus());
  };
  const openFull = () => {
    haptics.mediumTap();
    fullRef.current = true;
    setControls(true);
    setFull(true);
    const el = root.current;
    // iOS / installed PWAs can still use the full viewport when native fullscreen is unsupported.
    if (el && !document.fullscreenElement && el.requestFullscreen) {
      try {
        void el.requestFullscreen().then(() => {
          if (!mounted.current || !fullRef.current) {
            if (document.fullscreenElement === el) void document.exitFullscreen?.().catch(() => {});
          } else if (document.fullscreenElement === el) wasNative.current = true;
        }).catch(() => {});
      } catch { /* viewport fallback */ }
    }
  };
  useEffect(() => {
    mounted.current = true;
    const el = root.current;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onFullscreen = () => {
      if (el && document.fullscreenElement === el) wasNative.current = true;
      else if (wasNative.current) {
        wasNative.current = false;
        fullRef.current = false;
        setFull(false);
      }
    };
    document.addEventListener('fullscreenchange',onFullscreen);
    return () => {
      mounted.current = false;
      fullRef.current = false;
      wasNative.current = false;
      document.body.style.overflow = previous;
      document.removeEventListener('fullscreenchange',onFullscreen);
      if (el && document.fullscreenElement === el) void document.exitFullscreen?.().catch(() => {});
    };
  }, []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (fullRef.current) closeFull();
      else onClose();
    };
    window.addEventListener('keydown',onKey);
    return () => window.removeEventListener('keydown',onKey);
  }, [onClose]);
  useEffect(() => {
    if (!full) { setWake('inactive'); return; }
    return holdPicketWakeLock(document, navigator.wakeLock?.request ? () => navigator.wakeLock.request('screen') : null, setWake);
  }, [full]);
  useEffect(() => {
    if (!full || !controls) return;
    const id = window.setTimeout(() => setControls(false), 4000);
    return () => window.clearTimeout(id);
  }, [full,controls]);

  const board = {name:formatVipNameboardText(guestName,honorific),subtitle,mode,theme,color,motion,speed};
  return <div ref={root}>
    {full ? (
      <div role="dialog" aria-modal="true" aria-label="공항 픽업 전체화면 피켓"
        className="fixed inset-0 z-[70] flex flex-col overflow-hidden select-none"
        style={{ backgroundColor: mode==='led' ? '#080B10' : theme==='dark' ? '#0B1220' : '#FFFFFF',
          padding:'max(8px, env(safe-area-inset-top)) max(0px, env(safe-area-inset-right)) max(8px, env(safe-area-inset-bottom)) max(0px, env(safe-area-inset-left))' }}>
        <div className="min-h-0 flex-1"><VipPicketBoard {...board}/></div>
        <button type="button" aria-label={controls?'피켓 설정 숨기기':'피켓 설정 표시'} aria-expanded={controls}
          onClick={()=>setControls(v=>!v)} className="absolute inset-0 z-10 cursor-pointer bg-transparent"/>
        <button type="button" aria-label="전체화면 피켓 닫기" onClick={closeFull}
          className="absolute right-3 z-20 flex size-10 items-center justify-center rounded-full bg-slate-700/70 text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
          style={{top:'max(12px, env(safe-area-inset-top))'}}><X className="size-5"/></button>
        <div className={`absolute inset-x-3 z-20 flex flex-wrap items-center justify-center gap-2 rounded-2xl bg-slate-900/90 px-3 py-2 text-white transition-opacity focus-within:opacity-100 focus-within:pointer-events-auto ${controls?'opacity-100':'opacity-0 pointer-events-none'}`}
          style={{bottom:'max(12px, env(safe-area-inset-bottom))'}}>
          {mode==='led' && <>
            <button type="button" aria-pressed={motion==='fixed'} onClick={()=>setMotion(v=>v==='fixed'?'scroll':'fixed')}
              className="min-h-9 rounded-xl bg-white/10 px-3 text-xs font-bold">{motion==='fixed'?'흐르기':'고정 보기'}</button>
            <button type="button" onClick={()=>setSpeed(v=>v==='slow'?'normal':v==='normal'?'fast':'slow')}
              className="min-h-9 rounded-xl bg-white/10 px-3 text-xs font-bold">속도 · {SPEEDS.find(([s])=>s===speed)?.[1]}</button>
          </>}
          <span role="status" className="text-[11px] text-slate-300">{wake==='active'?'화면 꺼짐 방지 중':wake==='pending'?'화면 유지 확인 중':'화면 자동 꺼짐은 기기 설정을 확인해 주세요'}</span>
        </div>
      </div>
    ) : (
      <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-sm p-0 sm:p-4 driver-modal-backdrop"
        onClick={e=>{if(e.target===e.currentTarget){haptics.lightTap();onClose();}}}>
        <div role="dialog" aria-modal="true" aria-label="공항 픽업 피켓"
          className="w-full max-w-md bg-[#F6F8FC] rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-100 overflow-hidden flex flex-col max-h-[90dvh] driver-modal-card">
          <header className="shrink-0 px-5 pt-5 pb-3.5 bg-white border-b border-slate-100 flex items-center justify-between">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="size-9 shrink-0 rounded-2xl bg-[#EEF4FF] text-[#1E60F3] flex items-center justify-center"><Sparkles className="size-4"/></div>
              <div><h2 className="text-base font-extrabold text-slate-900 tracking-tight">공항 픽업 피켓</h2>
                <p className="text-[11px] font-semibold text-slate-400">승객 이름을 멀리서도 알아보기 쉽게</p></div>
            </div>
            <button type="button" onClick={()=>{haptics.lightTap();onClose();}} aria-label="닫기"
              className="size-9 shrink-0 rounded-full bg-[#EDF1F7] text-slate-500 flex items-center justify-center"><X className="size-4"/></button>
          </header>
          <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-white border border-slate-100">
              {([['led','LED 피켓'],['classic','클래식 피켓']] as const).map(([value,label])=>
                <button key={value} type="button" aria-pressed={mode===value} onClick={()=>{haptics.selection();setMode(value);}}
                  className={`min-h-9 rounded-xl text-xs font-extrabold ${mode===value?'bg-[#1E60F3] text-white':'text-slate-600'}`}>{label}</button>)}
            </div>
            <div className="relative h-36 w-full overflow-hidden rounded-2xl border border-slate-200/50 shadow-sm">
              <VipPicketBoard {...board}/>
              <button type="button" onClick={openFull} aria-label="피켓 미리보기 전체화면으로 열기" className="absolute inset-0 w-full cursor-pointer">
                <span className="absolute bottom-2 right-2 rounded-md bg-slate-800/80 px-2 py-1 text-[10px] text-white">미리보기 <Maximize2 className="inline size-3"/></span>
              </button>
            </div>
            <div className="space-y-3 rounded-2xl border border-slate-100 bg-white p-4">
              <div><span className="block text-[11px] font-bold text-slate-500 mb-1.5">호칭 선택</span>
                <div className="grid grid-cols-5 gap-1.5">{HONORIFICS.map(h=><button key={h||'none'} type="button" aria-pressed={honorific===h}
                  className={controlClass(honorific===h)} onClick={()=>{haptics.selection();setHonorific(h);}}>{h||'없음'}</button>)}</div></div>
              <label className="block text-[11px] font-bold text-slate-500">승객명 / 단체명
                <input value={guestName} maxLength={120} onChange={e=>setGuestName(e.target.value)} placeholder="예: John Smith 또는 Balenciaga"
                  className="mt-1.5 w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-bold text-slate-900 focus:outline-none focus:border-[#1E60F3]"/>
              </label>
              <label className="block text-[11px] font-bold text-slate-500">상단 문구 (선택)
                <input value={subtitle} maxLength={60} onChange={e=>setSubtitle(e.target.value)} placeholder={brandTitle}
                  className="mt-1.5 w-full h-10 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-700 focus:outline-none focus:border-[#1E60F3]"/>
              </label>
              {mode==='led' ? <>
                <div><span className="block text-[11px] font-bold text-slate-500 mb-1.5">움직임</span>
                  <div className="grid grid-cols-3 gap-1.5">{MOTIONS.map(([v,l])=><button key={v} type="button" aria-pressed={motion===v} className={controlClass(motion===v)} onClick={()=>setMotion(v)}>{l}</button>)}</div>
                  <p className="mt-1.5 text-[10px] text-slate-500">자동: 짧은 이름은 고정, 긴 이름은 부드럽게 흐릅니다.</p></div>
                {motion!=='fixed' && <div><span className="block text-[11px] font-bold text-slate-500 mb-1.5">스크롤 속도</span>
                  <div className="grid grid-cols-3 gap-1.5">{SPEEDS.map(([v,l])=><button key={v} type="button" aria-pressed={speed===v} className={controlClass(speed===v)} onClick={()=>setSpeed(v)}>{l}</button>)}</div></div>}
                <div><span className="block text-[11px] font-bold text-slate-500 mb-1.5">LED 글자색</span>
                  <div className="grid grid-cols-3 gap-1.5">{COLORS.map(([v,l])=><button key={v} type="button" aria-pressed={color===v} className={controlClass(color===v)} onClick={()=>setColor(v)}>
                    <span className="mr-1 inline-block size-3 rounded-full border border-slate-300 align-middle" style={{backgroundColor:PICKET_COLORS[v]}}/>{l}</button>)}</div></div>
              </> : <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-slate-500">배경 테마</span>
                <div className="flex gap-1.5">{(['dark','light'] as const).map(v=><button key={v} type="button" aria-pressed={theme===v} className={controlClass(theme===v)} onClick={()=>setTheme(v)}>
                  {v==='dark'?<Moon className="inline size-3.5"/>:<Sun className="inline size-3.5"/>} {v==='dark'?'블랙':'화이트'}</button>)}</div>
              </div>}
            </div>
            <p className="px-1 text-[11px] text-slate-500">정차 중 사용하세요. 가로로 돌리면 더 넓게 표시됩니다.</p>
          </div>
          <footer className="shrink-0 border-t border-slate-100 bg-white px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))]">
            <button ref={cta} type="button" onClick={openFull} className="w-full h-12 rounded-2xl bg-[#1E60F3] text-white text-sm font-extrabold flex items-center justify-center gap-2 active:scale-98 transition-transform">
              <Maximize2 className="size-4"/>{mode==='led'?'LED 전체화면 피켓 띄우기':'전체화면 피켓 띄우기'}</button>
          </footer>
        </div>
      </div>
    )}
  </div>;
}
