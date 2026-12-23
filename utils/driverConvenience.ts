import type { FieldKnowledgeItem } from '@/types/fieldKnowledge';
import type { RouteStopItem } from '@/utils/drivingLog';
import { fieldKnowledgeGuideRows } from '@/utils/fieldKnowledgeGuideDisplay';

export type QuickDrivingStage = 'clock_in' | 'departure' | 'arrival' | 'waiting' | 'pickup' | 'dropoff' | 'clock_out';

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

export function isDrivingLogIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + 'T00:00:00.000Z');
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export interface PriorVehicleOdometer {
  vehiclePlate: string;
  endKm: number;
  drivingDate: string;
  shortDate: string;
}

/** Suggestions are advisory and must belong to the exact vehicle and an earlier day. */
export function isPriorVehicleOdometer(value: unknown, plate: string, beforeDate: string): value is PriorVehicleOdometer {
  if (!value || typeof value !== 'object' || !isDrivingLogIsoDate(beforeDate)) return false;
  const row = value as Partial<PriorVehicleOdometer>;
  const key = normalizePlateKey(plate);
  return !!key && typeof row.vehiclePlate === 'string' && normalizePlateKey(row.vehiclePlate) === key &&
    typeof row.endKm === 'number' && Number.isSafeInteger(row.endKm) && row.endKm > 0 &&
    isDrivingLogIsoDate(row.drivingDate) && row.drivingDate < beforeDate && typeof row.shortDate === 'string';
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
  stage: Exclude<QuickDrivingStage, 'clock_in' | 'clock_out'>,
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

  if (stage === 'departure' || stage === 'arrival') {
    place = !isGenericGps ? cleanLoc : '장소 확인 필요';
    memo = stage === 'departure' ? '출발' : '도착';
  } else if (stage === 'waiting') {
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

export interface VipGuestPhraseCard {
  id: string;
  koTitle: string;
  enText: string;
  koSub: string;
}

export const VIP_GUEST_PHRASE_CARDS: readonly VipGuestPhraseCard[] = [
  {
    id: 'welcome',
    koTitle: '환영 · 짐 도움',
    enText: 'Welcome to Korea.\nMay I assist you with your luggage?',
    koSub: '한국에 오신 것을 환영합니다. 짐을 도와드릴까요?',
  },
  {
    id: 'curb',
    koTitle: '차량 이동 안내',
    enText: 'Please wait a moment here.\nI will bring the vehicle right to the entrance.',
    koSub: '잠시 여기서 기다려 주세요. 차량을 바로 입구 앞으로 가져오겠습니다.',
  },
  {
    id: 'depart',
    koTitle: '출발 · 편의 안내',
    enText: 'We are ready to depart.\nPlease let me know if you need anything.',
    koSub: '출발 준비되었습니다. 필요하신 점이 있으면 편하게 말씀해 주세요.',
  },
  {
    id: 'temp',
    koTitle: '실내 온도 문의',
    enText: 'Is the cabin temperature comfortable for you?',
    koSub: '차량 실내 온도는 괜찮으신가요?',
  },
] as const;

/**
 * Formats a VIP nameboard display string from honorific and guest name.
 */
export function formatVipNameboardText(guestName: string, honorific?: string): string {
  const cleanName = guestName.trim();
  if (!cleanName) return 'VIP GUEST';
  const cleanHonorific = (honorific || '').trim();
  if (!cleanHonorific) return cleanName;
  if (cleanName.toLowerCase().startsWith(cleanHonorific.toLowerCase())) return cleanName;
  return `${cleanHonorific} ${cleanName}`;
}

/**
 * Compresses a browser File into a compact JPEG data URL (max 1200px) for fast dashboard OCR.
 */
export async function compressImageFileToDataUrl(file: File, maxDim = 1200, quality = 0.78): Promise<string> {
  const rawUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('이미지를 읽지 못했습니다.'));
    reader.readAsDataURL(file);
  });

  if (typeof window === 'undefined' || typeof Image === 'undefined') return rawUrl;

  return new Promise<string>((resolve) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(rawUrl);
        return;
      }
      ctx.drawImage(img, 0, 0, w, h);
      resolve(canvas.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => resolve(rawUrl);
    img.src = rawUrl;
  });
}
