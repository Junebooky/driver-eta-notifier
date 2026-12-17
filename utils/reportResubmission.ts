import type { DriverReportSubmission } from '@/types/driverReportChat';
import { normalizedPlate, type KakaoExcelDraft } from '@/utils/kakaoExcelImport';

export type ReportDiffLine = { type: 'same' | 'removed' | 'added'; text: string };
export type ReportFieldChange = { label: string; before: string; after: string };

/**
 * Normalizes line endings and trailing whitespace so identical KakaoTalk
 * copies from mobile/desktop produce the same deduplication fingerprint.
 */
export function normalizeReportRawForFingerprint(raw: string): string {
  return raw
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+$/gm, '')
    .trim();
}

/**
 * Builds the canonical payload string hashed into `report_submissions.fingerprint`.
 * Used for both logged-in and shared-link intake so byte-identical resends collapse.
 */
export function buildReportFingerprintPayload(
  date: string,
  serviceType: string,
  raw: string
): string {
  return `${(date || '').trim()}|${(serviceType || '').trim()}|${normalizeReportRawForFingerprint(raw)}`;
}

function normalizeTimeRange(value: string): string {
  const match = value.trim().match(/^(\d{1,2}):(\d{2})\s*~\s*(\d{1,2}):(\d{2})$/);
  if (!match) return value.trim();
  return `${match[1].padStart(2, '0')}:${match[2]}~${match[3].padStart(2, '0')}:${match[4]}`;
}

function normalizeIdentityText(value: string): string {
  return value.replace(/\s+/g, '').toLowerCase();
}

/**
 * Canonical identity key matching the Excel duplicate-row rule in `kakaoExcelWorkbook.ts`.
 * Returns `null` when any required field is incomplete.
 */
export function canonicalReportKey(
  draft?: Partial<Pick<KakaoExcelDraft, 'date' | 'plate' | 'customer' | 'driver' | 'time'>> | null
): string | null {
  if (!draft) return null;
  const date = (draft.date || '').trim();
  const plate = normalizedPlate(draft.plate || '');
  const customer = normalizeIdentityText(draft.customer || '');
  const driver = normalizeIdentityText(draft.driver || '');
  const time = normalizeTimeRange(draft.time || '');
  if (!date || !plate || !customer || !driver || !time) return null;
  return `${date}|${plate}|${customer}|${driver}|${time}`;
}

/**
 * Finds an already-`applied` submission that maps to the exact same Excel row identity.
 */
export function findMatchingAppliedSubmission<
  T extends Pick<
    DriverReportSubmission,
    'id' | 'excel_status' | 'excel_sheet_name' | 'excel_row_number' | 'parsed'
  >
>(target: Pick<DriverReportSubmission, 'id' | 'parsed'>, candidates: T[]): T | null {
  const targetKey = canonicalReportKey(target.parsed?.draft);
  if (!targetKey) return null;
  for (const candidate of candidates) {
    if (candidate.id === target.id) continue;
    if (candidate.excel_status !== 'applied') continue;
    if (!candidate.excel_sheet_name || !candidate.excel_row_number) continue;
    if (canonicalReportKey(candidate.parsed?.draft) === targetKey) {
      return candidate;
    }
  }
  return null;
}

/**
 * Computes an ordered line-by-line diff between two raw KakaoTalk report texts.
 */
export function computeReportLineDiff(beforeRaw: string, afterRaw: string): ReportDiffLine[] {
  const a = beforeRaw.replace(/\r/g, '').split('\n');
  const b = afterRaw.replace(/\r/g, '').split('\n');
  const m = a.length;
  const n = b.length;

  if (m > 400 || n > 400) {
    const out: ReportDiffLine[] = [];
    const max = Math.max(m, n);
    for (let i = 0; i < max; i++) {
      if (i < m && i < n && a[i] === b[i]) {
        out.push({ type: 'same', text: a[i] });
      } else {
        if (i < m) out.push({ type: 'removed', text: a[i] });
        if (i < n) out.push({ type: 'added', text: b[i] });
      }
    }
    return out;
  }

  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      dp[i][j] =
        a[i] === b[j]
          ? 1 + dp[i + 1][j + 1]
          : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }

  const out: ReportDiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      out.push({ type: 'same', text: a[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      out.push({ type: 'removed', text: a[i] });
      i++;
    } else {
      out.push({ type: 'added', text: b[j] });
      j++;
    }
  }
  while (i < m) {
    out.push({ type: 'removed', text: a[i] });
    i++;
  }
  while (j < n) {
    out.push({ type: 'added', text: b[j] });
    j++;
  }
  return out;
}

const EXCEL_SUMMARY_FIELDS: Array<{ key: keyof KakaoExcelDraft; label: string }> = [
  { key: 'date', label: '날짜' },
  { key: 'plate', label: '차량번호' },
  { key: 'model', label: '차종' },
  { key: 'customer', label: '거래처' },
  { key: 'driver', label: '운전자' },
  { key: 'time', label: '타임' },
  { key: 'route', label: '경로' },
  { key: 'serviceType', label: '운행유형' },
  { key: 'overtime', label: 'OT/심야' },
];

/**
 * Returns only Excel A-L columns whose trimmed value changed between two submissions.
 */
export function summarizeDraftFieldChanges(
  beforeDraft: KakaoExcelDraft,
  afterDraft: KakaoExcelDraft
): ReportFieldChange[] {
  const changes: ReportFieldChange[] = [];
  for (const { key, label } of EXCEL_SUMMARY_FIELDS) {
    const before = (beforeDraft[key] || '').trim();
    const after = (afterDraft[key] || '').trim();
    if (before !== after) {
      changes.push({ label, before, after });
    }
  }
  return changes;
}

export function buildRevisedResubmissionReason(sheetName: string, rowNumber: number): string {
  return `기존 반영 기록(${sheetName} ${rowNumber}행)과 겹치는 수정 재전송입니다. 변경 내용을 비교해 기존 행 덮어쓰기 또는 중복 제외를 선택해 주세요.`;
}
