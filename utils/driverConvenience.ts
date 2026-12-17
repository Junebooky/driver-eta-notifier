import type { FieldKnowledgeItem } from '@/types/fieldKnowledge';
import type { RouteStopItem } from '@/utils/drivingLog';
import { fieldKnowledgeGuideRows } from '@/utils/fieldKnowledgeGuideDisplay';

export type QuickDrivingStage = 'clock_in' | 'waiting' | 'pickup' | 'dropoff' | 'clock_out';

const PLACEHOLDER_PLATES = new Set(['', '차량미등록', '미등록', '미배정', '없음', '-']);

/**
 * Normalizes a license plate into a space-free uppercase key for vehicle-scoped matching.
 * Returns empty string for placeholders or non-plates so odometer lookup never matches garbage.
 */
export function normalizePlateKey(plate?: string | null): string {
  const cleaned = String(plate || '')
    .replace(/[\s\-·•]+/g, '')
    .trim()
    .toUpperCase();
  if (!cleaned || PLACEHOLDER_PLATES.has(cleaned)) return '';
  if (!/\d{4}/.test(cleaned)) return '';
  return cleaned;
}

/**
 * Formats the current wall-clock time in Asia/Seoul (KST) as HH:mm.
 */
export function formatCurrentKstHHmm(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Seoul',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);
  const hour = parts.find((p) => p.type === 'hour')?.value ?? '00';
  const minute = parts.find((p) => p.type === 'minute')?.value ?? '00';
  return `${hour === '24' ? '00' : hour}:${minute}`;
}

export function buildQuickStageStop(
  stage: 'waiting' | 'pickup' | 'dropoff',
  options: {
    now?: Date;
    currentLocationName?: string;
    currentDestinationName?: string;
  } = {}
): RouteStopItem {
  const time = formatCurrentKstHHmm(options.now);
  const cleanLoc = (options.currentLocationName || '').trim();
  const cleanDest = (options.currentDestinationName || '').trim();
  const isGenericGps = !cleanLoc || cleanLoc === '현위치' || cleanLoc === '현재 위치';

  let place = '';
  let memo = '';

  if (stage === 'waiting') {
    place = !isGenericGps ? cleanLoc : cleanDest || '대기 장소';
    memo = '대기 도착';
  } else if (stage === 'pickup') {
    place = !isGenericGps ? cleanLoc : cleanDest || '픽업 장소';
    memo = '고객 승차';
  } else {
    place = cleanDest || (!isGenericGps ? cleanLoc : '도착 장소');
    memo = '고객 하차';
  }

  return {
    id: `stage-${stage}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    time,
    place,
    memo,
  };
}

function normalizePlaceToken(value?: string | null): string {
  return String(value || '')
    .toLowerCase()
    .replace(/[\s\-_()[\]·.,/]+/g, '')
    .trim();
}

export interface MatchedFieldKnowledgeCard {
  item: FieldKnowledgeItem;
  summaryLine: string;
}

/**
 * Finds the best matching HQ Field Knowledge item for a driver's selected destination.
 * Matches normalized title/address substrings (minimum 2 chars to prevent spurious matches).
 */
export function matchFieldKnowledgeForPlace(
  items: FieldKnowledgeItem[],
  placeName?: string | null,
  placeAddress?: string | null
): MatchedFieldKnowledgeCard | null {
  if (!Array.isArray(items) || items.length === 0) return null;
  const targetName = normalizePlaceToken(placeName);
  if (targetName.length < 2) return null;
  const targetAddr = normalizePlaceToken(placeAddress);

  let best: { item: FieldKnowledgeItem; score: number } | null = null;

  for (const item of items) {
    const titleKey = normalizePlaceToken(item.title);
    if (titleKey.length < 2) continue;
    const addrKey = normalizePlaceToken(item.address);

    let score = 0;
    if (titleKey === targetName) {
      score = 100;
    } else if (targetName.includes(titleKey) || titleKey.includes(targetName)) {
      score = 80;
    } else if (targetAddr && addrKey && (targetAddr.includes(addrKey) || addrKey.includes(targetAddr))) {
      score = 60;
    } else {
      // Check meaningful 2+ char word overlap (e.g. "파르나스", "신라호텔", "인천공항")
      const words = String(item.title || '')
        .toLowerCase()
        .split(/[\s\-_()[\]·/]+/)
        .filter((w) => w.length >= 2 && !['서울', '호텔', '강남', '공항', '터미널'].includes(w));
      const hit = words.some((w) => targetName.includes(w));
      if (hit) score = 50;
    }

    if (score > 0 && (!best || score > best.score)) {
      best = { item, score };
    }
  }

  if (!best) return null;

  const rows = fieldKnowledgeGuideRows(best.item);
  const firstGuide = rows.find((r) => r.value.trim().length > 0);
  const summaryLine = firstGuide
    ? `${firstGuide.label}: ${firstGuide.value.split('\n')[0].trim()}`
    : best.item.description || best.item.address || '주차·출입·화장실 현장 안내 확인';

  return { item: best.item, summaryLine };
}

export function extractLatestReviewReason(params: {
  reviewNotes?: string | null;
  reviewHistory?: Array<{ message?: string; actionType?: string }>;
}): string {
  const direct = String(params.reviewNotes || '').trim();
  if (direct) return direct;
  const history = Array.isArray(params.reviewHistory) ? params.reviewHistory : [];
  const latest = history.find(
    (h) => h.actionType === 'revision_requested' || h.actionType === 'rejected'
  );
  return String(latest?.message || '').trim();
}
