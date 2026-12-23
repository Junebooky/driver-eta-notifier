'use client';

import React, { useEffect, useRef, useState } from 'react';
import { X, Maximize2, Pause, Play, Sparkles, Moon, Sun } from 'lucide-react';
import { haptics } from '@/utils/haptics';
import { formatVipNameboardText } from '@/utils/driverConvenience';

const speeds = ['느리게','보통','빠르게'] as const;

function LedText({text,dark,speed,large,playing}:{
  text:string; dark:boolean; speed:number; large?:boolean; playing:boolean;
}){
  const track=useRef<HTMLDivElement>(null);
  const motion=useRef<Animation|null>(null);
  useEffect(()=>{
    const el=track.current;
    if(!el || !playing)return;
    const run=()=>{
      const distance=el.getBoundingClientRect().width/2;
      if(!distance)return;
      const pixelsPerSecond=parseFloat(getComputedStyle(el).fontSize)*1.05;
      const progress=Number(motion.current?.effect?.getComputedTiming().progress)||0;
      motion.current?.cancel();
      const duration=distance*1000/pixelsPerSecond;
      const anim=el.animate([{transform:'translate3d(0,0,0)'},{transform:'translate3d(-50%,0,0)'}],
        {duration,iterations:Infinity,easing:'linear'});
      anim.currentTime=progress*duration;
      anim.playbackRate=[0.65,1,1.55][speed];
      motion.current=anim;
    };
    const observer=new ResizeObserver(run);
    observer.observe(el);
    run();
    return ()=>{observer.disconnect();motion.current?.cancel();motion.current=null;};
  },[playing,speed,text]);
  const ink=dark?'#ffda64':'#164bbf';
  const style:React.CSSProperties={
    color:ink,
    backgroundImage:'radial-gradient(circle, '+ink+' 52%, '+(dark?'#80601b':'#7ba0ee')+' 62%)',
    backgroundSize:large?'clamp(3px,0.04em,8px) clamp(3px,0.04em,8px)':'2px 2px',
    WebkitBackgroundClip:'text',WebkitTextFillColor:'transparent',
    filter:dark?'drop-shadow(0 0 .04em #ffbd3855)':'none',
  };
  return <div role="img" aria-label={text} className="w-full overflow-hidden font-black leading-tight">
    {playing ? <div ref={track} aria-hidden="true" className="flex w-max whitespace-nowrap"
      style={{fontSize:large?'min(43dvh, 29vw)':'40px'}}>
      {[0,1].map(i=><span key={i} style={{...style,minWidth:large?'100vw':'0',paddingInline:'.32em'}}
        className="shrink-0 text-center">{text}</span>)}
    </div> : <div className="break-words px-4 text-center" style={{...style,fontSize:large?
      'min(24dvh, '+Math.min(22,150/Math.sqrt(text.length*4))+'vw)':'32px'}}>{text}</div>}
  </div>;
}

interface VipNameboardModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultGuestName?: string;
  brandTitle?: string;
}

const HONORIFICS = ['', 'Mr.', 'Ms.', 'Dr.', 'VIP'] as const;

export const VipNameboardModal: React.FC<VipNameboardModalProps> = ({
  isOpen,
  onClose,
  defaultGuestName = '',
  brandTitle = 'VIP LIMOUSINE KOREA',
}) => {
  const [speed,setSpeed]=useState(1);
  const [playing,setPlaying]=useState(true);
  const [honorific, setHonorific] = useState<(typeof HONORIFICS)[number]>('');
  const [guestName, setGuestName] = useState(defaultGuestName);
  const [subtitle, setSubtitle] = useState(brandTitle);
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [fullScreenMode,setFullScreenMode]=useState(false);
  const board=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if(isOpen)setPlaying(!window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  },[isOpen]);
  useEffect(()=>{
    if(!fullScreenMode || !isOpen)return;
    let active=true;
    let lock:WakeLockSentinel|undefined;
    const keepAwake=async()=>{
      if(!navigator.wakeLock || document.hidden || (lock && !lock.released))return;
      try{
        const next=await navigator.wakeLock.request('screen');
        if(active)lock=next;else await next.release();
      }catch{ /* unsupported or low power mode */ }
    };
    const escape=(e:KeyboardEvent)=>{if(e.key==='Escape')setFullScreenMode(false);};
    void keepAwake();
    window.addEventListener('keydown',escape);
    document.addEventListener('visibilitychange',keepAwake);
    return ()=>{
      active=false;
      void lock?.release().catch(()=>{});
      window.removeEventListener('keydown',escape);
      document.removeEventListener('visibilitychange',keepAwake);
    };
  },[fullScreenMode,isOpen]);

  useEffect(() => {
    if (!isOpen) {
      setFullScreenMode(false);
      return;
    }
    setGuestName((prev) => prev || defaultGuestName || '');
    const origOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = origOverflow;
    };
  }, [isOpen, defaultGuestName]);

  if (!isOpen) return null;

  const displayBoardName = formatVipNameboardText(guestName, honorific);

  const openBoard=()=>{
    haptics.mediumTap();
    setFullScreenMode(true);
    if(board.current?.requestFullscreen && !document.fullscreenElement)
      void board.current.requestFullscreen().catch(()=>{});
  };
  const toggle=<button type="button" onClick={()=>setPlaying(!playing)}
    aria-label={playing?'흐름 멈추기':'흐름 시작'} className="grid size-11 shrink-0 place-items-center rounded-full bg-slate-400/15">
    {playing?<Pause size={18}/>:<Play size={18}/>}
  </button>;
  return <div ref={board}>
    {fullScreenMode ? <div role="dialog" aria-modal="true" aria-label="공항 픽업 LED 피켓"
      className={'fixed inset-0 z-[120] flex flex-col overflow-hidden select-none '+(theme==='dark'?'bg-[#071120] text-white':'bg-white text-slate-800')}>
      <div className="flex items-center gap-2 px-4 pb-2" style={{paddingTop:'max(12px,env(safe-area-inset-top))'}}>
        <p className="min-w-0 flex-1 truncate pl-2 text-sm font-bold tracking-[0.16em] sm:text-lg">{subtitle.trim()}</p>
        {toggle}
        <button type="button" aria-label="피켓 닫기" className="grid size-11 place-items-center rounded-full bg-slate-400/15"
          onClick={()=>{
            if(document.fullscreenElement===board.current)void document.exitFullscreen().catch(()=>{});
            setFullScreenMode(false);
          }}><X size={21}/></button>
      </div>
      <div className="my-auto max-h-full overflow-y-auto pb-[5dvh]">
        <LedText large speed={speed} playing={playing} text={displayBoardName} dark={theme==='dark'}/>
      </div>
    </div> :
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-sm p-0 sm:p-4 driver-modal-backdrop select-none"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          haptics.lightTap();
          onClose();
        }
      }}
    >
      <div
        className="w-full max-w-md bg-[#F6F8FC] rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-100 overflow-hidden flex flex-col max-h-[88dvh] driver-modal-card"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 pt-5 pb-3.5 bg-white border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-[#EEF4FF] text-[#1E60F3] flex items-center justify-center">
              <Sparkles className="w-4.5 h-4.5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-slate-900 tracking-tight">공항 픽업 LED 피켓</h2>
              <p className="text-[11px] font-semibold text-slate-400">가로로 돌리면 이름이 더 크게 표시됩니다.</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              haptics.lightTap();
              onClose();
            }}
            className="w-8 h-8 rounded-full bg-[#EDF1F7] hover:bg-slate-200/80 text-slate-500 flex items-center justify-center cursor-pointer"
            aria-label="닫기"
          >
            <X className="w-4 h-4 stroke-[2.2]" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
          <button type="button" onClick={openBoard} aria-label="피켓 미리보기 확대"
            className={'w-full overflow-hidden rounded-2xl py-5 '+(theme==='dark'?'bg-[#071120] text-white':'bg-white text-slate-800')}>
            <p className="mb-3 truncate px-4 text-[11px] font-bold tracking-[0.16em]">{subtitle.trim()}</p>
            <LedText speed={speed} playing={playing} text={displayBoardName} dark={theme==='dark'}/>
          </button>
          <div className="flex items-center gap-2 text-slate-700">
            {toggle}
            <div className="grid flex-1 grid-cols-3 rounded-2xl bg-white p-1">
              {speeds.map((label,i)=><button type="button" key={label} aria-pressed={speed===i && playing}
                className={'h-10 rounded-xl text-xs font-bold '+(speed===i && playing?'bg-[#EEF4FF] text-[#1E60F3]':'text-slate-500')}
                onClick={()=>{setSpeed(i);setPlaying(true);}}>{label}</button>)}
            </div>
          </div>
              {/* Controls Card */}
              <div className="bg-white border border-slate-100/90 rounded-3xl p-4 shadow-[0_4px_16px_rgba(15,23,42,0.04)] space-y-3">
                <div>
                  <span className="block text-[11px] font-bold text-slate-500 mb-1.5">호칭 선택</span>
                  <div className="grid grid-cols-5 gap-1.5">
                    {HONORIFICS.map((h) => (
                      <button
                        key={h || 'none'}
                        type="button"
                        onClick={() => {
                          haptics.selection();
                          setHonorific(h);
                        }}
                        className={`h-9 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                          honorific === h
                            ? 'bg-[#EEF4FF] text-[#1E60F3] border border-blue-200'
                            : 'bg-slate-50 text-slate-600 border border-transparent hover:bg-slate-100'
                        }`}
                      >
                        {h || '없음'}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1.5">승객명 / 단체명</label>
                  <input
                    type="text"
                    value={guestName}
                    onChange={(e) => setGuestName(e.target.value)}
                    placeholder="예: John Smith 또는 Balenciaga"
                    className="w-full h-11 px-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 text-sm font-bold text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#1E60F3] focus:bg-white transition-all"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1.5">상단 문구 (선택)</label>
                  <input
                    type="text"
                    value={subtitle}
                    onChange={(e) => setSubtitle(e.target.value)}
                    placeholder="VIP LIMOUSINE KOREA"
                    className="w-full h-10 px-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 text-xs font-semibold text-slate-700 placeholder:text-slate-400 focus:outline-none focus:border-[#1E60F3] focus:bg-white transition-all"
                  />
                </div>

                <div className="flex items-center justify-between pt-1">
                  <span className="text-[11px] font-bold text-slate-500">배경 테마</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setTheme('dark')}
                      className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                        theme === 'dark' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      <Moon className="w-3.5 h-3.5" />
                      <span>블랙</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setTheme('light')}
                      className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                        theme === 'light'
                          ? 'bg-[#1E60F3] text-white'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      <Sun className="w-3.5 h-3.5" />
                      <span>화이트</span>
                    </button>
                  </div>
                </div>
              </div>

        </div>
        <div className="bg-white p-4" style={{paddingBottom:'max(16px,env(safe-area-inset-bottom))'}}>
          <button type="button" onClick={openBoard}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[#1E60F3] text-sm font-bold text-white">
            <Maximize2 size={17}/>전체화면 피켓 띄우기
          </button>
        </div>
      </div>
    </div>}
  </div>;
};
