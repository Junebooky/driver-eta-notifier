export type PicketMotion = 'auto' | 'scroll' | 'fixed';
export type PicketSpeed = 'slow' | 'normal' | 'fast';
export type PicketColor = 'amber' | 'white' | 'ice';

export const PICKET_COLORS: Record<PicketColor, string> = {
  amber: '#FFD35A', white: '#F7FAFF', ice: '#83D9FF',
};

/** Measured text width at 100px avoids character-count assumptions for Korean,
 * Latin names and mixed scripts. All lengths are CSS pixels. */
export function calculatePicketLayout(
  width: number, height: number, textWidthAt100: number,
  motion: PicketMotion, speed: PicketSpeed,
) {
  if (![width, height, textWidthAt100].every(v => Number.isFinite(v) && v > 0)) return null;
  const available = Math.max(1, width - Math.min(32, width * 0.08));
  const desired = Math.max(1, Math.min(height * 0.66, width * 0.20, 240));
  const fit = Math.min(desired, available * 100 / textWidthAt100);
  const scrolling = motion === 'scroll' || (motion === 'auto' && fit < desired * 0.76);
  const staticFontPx = Math.max(1, fit);
  const scrollFontPx = desired;
  const gapPx = Math.max(36, width * 0.32);
  // Identical repetitions; no gap outside the repeated group.
  const repeatPx = Math.ceil(Math.max(width, textWidthAt100 * scrollFontPx / 100 + gapPx));
  const factor = speed === 'slow' ? 0.20 : speed === 'fast' ? 0.48 : 0.32;
  const pxPerSec = Math.max(30, width * factor);
  return { scrolling, staticFontPx, scrollFontPx, repeatPx, durationSec: repeatPx / pxPerSec };
}

export type PicketWakeStatus = 'pending' | 'active' | 'unavailable' | 'inactive';
type WakeSentinel = { readonly released: boolean; release: () => Promise<void>; addEventListener?: (type: 'release', listener: () => void, options?: { once: boolean }) => void };
type Visibility = Pick<Document, 'visibilityState' | 'addEventListener' | 'removeEventListener'>;

/** Acquire only while the board is shown. Handle late promises and reacquire
 * after returning from the background; never keep a lock after disposal. */
export function holdPicketWakeLock(
  doc: Visibility, request: (() => Promise<WakeSentinel>) | null,
  onStatus: (status: PicketWakeStatus) => void,
) {
  let disposed = false, pending = false;
  let lock: WakeSentinel | null = null;
  const release = (value: WakeSentinel | null) => { if (value && !value.released) void value.release().catch(() => {}); };
  const report = (status: PicketWakeStatus) => { if (!disposed) onStatus(status); };
  async function sync() {
    if (disposed) return;
    if (doc.visibilityState !== 'visible') {
      release(lock); lock = null; report('inactive'); return;
    }
    if (!request) { report('unavailable'); return; }
    if (lock && !lock.released) { report('active'); return; }
    if (pending) return;
    pending = true; report('pending');
    try {
      const next = await request();
      if (disposed || doc.visibilityState !== 'visible') { release(next); return; }
      lock = next; report(next.released ? 'unavailable' : 'active');
      next.addEventListener?.('release', () => {
        if (lock !== next) return;
        lock = null;
        report(doc.visibilityState === 'visible' ? 'unavailable' : 'inactive');
      }, { once: true });
    } catch { report('unavailable'); }
    finally { pending = false; }
  }
  const onVisibility = () => { void sync(); };
  doc.addEventListener('visibilitychange', onVisibility);
  void sync();
  return () => {
    if (disposed) return;
    disposed = true; doc.removeEventListener('visibilitychange', onVisibility);
    release(lock); lock = null;
  };
}
