'use client';

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { calculatePicketLayout, PICKET_COLORS, type PicketColor, type PicketMotion, type PicketSpeed } from '@/utils/vipPicket';

export interface VipPicketBoardProps {
  name: string;
  subtitle: string;
  mode: 'led' | 'classic';
  theme: 'dark' | 'light';
  color: PicketColor;
  motion: PicketMotion;
  speed: PicketSpeed;
}

/** Same renderer for the preview and fullscreen. Measurements react to font
 * loading, orientation and actual container size, not just device width. */
export function VipPicketBoard({ name, subtitle, mode, theme, color, motion, speed }: VipPicketBoardProps) {
  const viewport = useRef<HTMLDivElement>(null);
  const probe = useRef<HTMLSpanElement>(null);
  const [metrics, setMetrics] = useState<{ width: number; height: number; textWidth: number; name: string } | null>(null);
  useEffect(() => {
    let active = true;
    const measure = () => {
      if (!active || !viewport.current || !probe.current) return;
      const { width, height } = viewport.current.getBoundingClientRect();
      const textWidth = probe.current.getBoundingClientRect().width;
      if (width <= 0 || height <= 0 || textWidth <= 0) return;
      setMetrics(prev => prev?.width === width && prev.height === height && prev.textWidth === textWidth && prev.name === name
        ? prev : { width, height, textWidth, name });
    };
    measure();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    if (viewport.current) observer?.observe(viewport.current);
    if (probe.current) observer?.observe(probe.current);
    window.addEventListener('resize', measure);
    void document.fonts?.ready.then(measure);
    return () => { active = false; observer?.disconnect(); window.removeEventListener('resize', measure); };
  }, [name]);

  const led = mode === 'led';
  const dark = led || theme === 'dark';
  const layout = metrics?.name === name ? calculatePicketLayout(metrics.width, metrics.height, metrics.textWidth, led ? motion : 'fixed', speed) : null;
  const scrolling = Boolean(led && layout?.scrolling);
  const ink = led ? PICKET_COLORS[color] : dark ? '#FFFFFF' : '#0F172A';
  const boardStyle = { '--picket-ink': ink, backgroundColor: led ? '#080B10' : dark ? '#0B1220' : '#FFFFFF', color: ink } as CSSProperties;
  const textClass = led ? 'vip-picket-led-ink' : '';
  return (
    <div data-picket-board={mode} data-picket-motion={scrolling ? 'scroll' : 'fixed'}
      className="relative flex h-full min-h-0 w-full flex-col items-center justify-center overflow-hidden py-2 text-center"
      style={boardStyle}>
      <style>{`
        @keyframes vip-picket-marquee { from { transform: translate3d(0,0,0); } to { transform: translate3d(-50%,0,0); } }
        .vip-picket-track { animation: vip-picket-marquee var(--picket-duration) linear infinite; will-change: transform; }
        .vip-picket-led-ink { color: var(--picket-ink); }
        @supports ((background-clip: text) or (-webkit-background-clip: text)) {
          .vip-picket-led-ink {
            background-image: radial-gradient(circle, var(--picket-ink) 58%, transparent 70%);
            background-size: max(2px, .071em) max(2px, .071em);
            background-clip: text; -webkit-background-clip: text;
            color: transparent; filter: drop-shadow(0 0 .025em var(--picket-ink));
          }
        }
        .vip-picket-static-fallback { display: none; }
        @media (prefers-reduced-motion: reduce) {
          .vip-picket-moving { display: none !important; }
          .vip-picket-static-fallback { display: flex; }
        }
      `}</style>
      {subtitle.trim() && <p className="relative z-10 max-w-full shrink-0 px-3 pt-2 text-center text-[clamp(9px,2.2vw,18px)] font-bold tracking-[0.18em] break-words"
        style={{ color: led ? ink : dark ? '#FCD34D' : '#1E60F3', opacity: led ? 0.82 : 1 }}>{subtitle.trim()}</p>}
      <div ref={viewport} className="relative flex min-h-0 flex-1 w-full items-center justify-center overflow-hidden">
        <span ref={probe} aria-hidden="true" className="pointer-events-none invisible absolute left-0 top-0 w-max whitespace-nowrap font-black leading-none"
          style={{ fontSize: 100, letterSpacing: 0 }}>{name}</span>
        <div className="sr-only" role="heading" aria-level={2}>{name}</div>
        <div aria-hidden="true" className={`absolute inset-0 items-center justify-center px-2 ${scrolling ? 'vip-picket-static-fallback' : 'flex'}`}>
          <span className={`max-w-full font-black leading-none ${layout ? 'whitespace-nowrap' : 'break-all'} ${textClass}`}
            style={{ fontSize: layout?.staticFontPx ?? 'clamp(12px, 6vw, 48px)', letterSpacing: 0 }}>{name}</span>
        </div>
        {scrolling && layout && <div aria-hidden="true" className="vip-picket-moving absolute inset-0 flex items-center overflow-hidden">
          <div key={`${name}:${layout.repeatPx}:${layout.durationSec}`}
            className="vip-picket-track flex w-max shrink-0 items-center"
            style={{ '--picket-duration': `${layout.durationSec}s` } as CSSProperties}>
            {[0, 1].map(index => <div key={index} className="flex shrink-0 items-center justify-center"
              style={{ width: layout.repeatPx }}>
              <span className={`whitespace-nowrap font-black leading-none ${textClass}`}
                style={{ fontSize: layout.scrollFontPx, letterSpacing: 0 }}>{name}</span>
            </div>)}
          </div>
        </div>}
      </div>
    </div>
  );
}
