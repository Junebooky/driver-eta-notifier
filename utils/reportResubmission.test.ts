import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  buildReportFingerprintPayload,
  buildRevisedResubmissionReason,
  canonicalReportKey,
  computeReportLineDiff,
  findMatchingAppliedSubmission,
  normalizeReportRawForFingerprint,
  summarizeDraftFieldChanges,
} from './reportResubmission';
import { reportDisplayStatus, reportSubmissionDisplayStatus } from './reportHqPresentation';
import { blankKakaoExcelDraft } from './kakaoExcelImport';
import type { DriverReportSubmission } from '@/types/driverReportChat';

const read = (file: string) => readFileSync(join(process.cwd(), file), 'utf8');

function mockSubmission(
  overrides: Partial<DriverReportSubmission> & { id: string }
): DriverReportSubmission {
  const draft = {
    ...blankKakaoExcelDraft(),
    date: '2026-11-24',
    plate: '703서 2658',
    model: '스프린터 519',
    customer: '발렌시아가',
    driver: '김승준',
    time: '09:20~22:05',
    route: '차고지 - 파르나스 호텔 - 차고지',
    serviceType: '의전',
  };
  return {
    seq: 30,
    driver_id: 'a18a0000-0000-4000-8000-000000000001',
    raw_message: '11월24일(화)\n수행담당 : 김승준\n차량번호 : 703서2658',
    parsed: {
      draft,
      vehicleUuid: 'veh-2658',
      totalWorkMinutes: 765,
      otMinutes: 160,
      nightMinutes: 5,
      warnings: [],
      reviewReasons: [],
    },
    excel_status: 'applied',
    review_status: 'not_required',
    excel_sheet_name: '11월',
    excel_row_number: 204,
    submitted_at: '2026-11-24T14:16:11Z',
    revision: 1,
    applied_version: 'ver-1',
    ledger_year: 2026,
    last_error: null,
    ...overrides,
  };
}

test('exact identical resends normalize whitespace and produce identical fingerprints', () => {
  const base = '11월24일(화) \r\n수행담당 : 이동호   \r\n차량번호 : 193호5336\r\n';
  const trailingTrimmed = '11월24일(화)\n수행담당 : 이동호\n차량번호 : 193호5336';
  assert.equal(normalizeReportRawForFingerprint(base), trailingTrimmed);
  assert.equal(
    buildReportFingerprintPayload('2026-11-24', '의전', base),
    buildReportFingerprintPayload('2026-11-24', '의전', trailingTrimmed)
  );
  assert.notEqual(
    buildReportFingerprintPayload('2026-11-24', '의전', trailingTrimmed),
    buildReportFingerprintPayload('2026-11-24', '의전', trailingTrimmed + '\n합 계 : 72,600원')
  );
});

test('findMatchingAppliedSubmission matches applied row across plate spacing while ignoring other statuses/times', () => {
  const appliedRow = mockSubmission({ id: 'applied-1', excel_status: 'applied', excel_sheet_name: '11월', excel_row_number: 204 });
  const archivedRow = mockSubmission({ id: 'archived-1', excel_status: 'archived' });
  const errorRow = mockSubmission({ id: 'error-1', excel_status: 'error', excel_sheet_name: null, excel_row_number: null });
  const differentTimeRow = mockSubmission({
    id: 'applied-other-time',
    parsed: {
      ...mockSubmission({ id: 'x' }).parsed,
      draft: { ...mockSubmission({ id: 'x' }).parsed.draft, time: '14:00~18:00' },
    },
  });

  const target = mockSubmission({
    id: 'incoming-31',
    excel_status: 'review',
    excel_sheet_name: null,
    excel_row_number: null,
    parsed: {
      ...mockSubmission({ id: 'y' }).parsed,
      draft: { ...mockSubmission({ id: 'y' }).parsed.draft, plate: '703서2658' },
    },
  });

  assert.equal(canonicalReportKey(target.parsed.draft), '2026-11-24|703서2658|발렌시아가|김승준|09:20~22:05');
  const matched = findMatchingAppliedSubmission(target, [archivedRow, errorRow, differentTimeRow, appliedRow]);
  assert.equal(matched?.id, 'applied-1');

  const noMatchDifferentTime = findMatchingAppliedSubmission(differentTimeRow, [appliedRow]);
  assert.equal(noMatchDifferentTime, null);
  assert.match(buildRevisedResubmissionReason('11월', 204), /11월 204행/);
});

test('computeReportLineDiff and summarizeDraftFieldChanges highlight exact modifications', () => {
  const before = '통행료 : 0원\n주차비 : 3,600원\n기 타 :';
  const after = '통행료 : 0원\n주차비 : 3,600원\n기 타 : 0원\n합 계 : 72,600원';
  const diff = computeReportLineDiff(before, after);
  assert.deepEqual(diff, [
    { type: 'same', text: '통행료 : 0원' },
    { type: 'same', text: '주차비 : 3,600원' },
    { type: 'removed', text: '기 타 :' },
    { type: 'added', text: '기 타 : 0원' },
    { type: 'added', text: '합 계 : 72,600원' },
  ]);
  assert.equal(
    computeReportLineDiff(before, before).every((line) => line.type === 'same'),
    true
  );

  const d1 = mockSubmission({ id: '1' }).parsed.draft;
  const d2 = { ...d1, route: '차고지 - 인천공항 T2 - 파르나스 호텔 - 차고지' };
  assert.deepEqual(summarizeDraftFieldChanges(d1, d1), []);
  assert.deepEqual(summarizeDraftFieldChanges(d1, d2), [
    { label: '경로', before: d1.route, after: d2.route },
  ]);
});

test('HQ display statuses distinguish merged and dismissed resubmissions while preserving reportDisplayStatus', () => {
  assert.equal(reportDisplayStatus('archived'), '이전 장부 보관');
  assert.equal(reportSubmissionDisplayStatus('archived', 'superseded_applied'), '기존 행 반영됨');
  assert.equal(reportSubmissionDisplayStatus('archived', 'dismissed_duplicate'), '중복 제외');
  assert.equal(reportSubmissionDisplayStatus('archived', 'not_required'), '이전 장부 보관');
  assert.equal(reportSubmissionDisplayStatus('applied'), '반영 완료');
  assert.equal(reportSubmissionDisplayStatus('review'), '확인 필요');
});

test('Method A backend and UI contracts stay wired cleanly', () => {
  const service = read('lib/driverReports/service.ts');
  const api = read('app/api/hq/driver-reports/route.ts');
  const ui = read('components/hq/HqDriverReportInbox.tsx');

  assert.match(service, /buildReportFingerprintPayload/);
  assert.doesNotMatch(service, /'shared\|'\s*\+\s*requestKey/);
  assert.match(service, /buildRevisedResubmissionReason/);

  assert.match(api, /matchedExisting/);
  assert.match(api, /action === 'dismiss_duplicate'|b\.action==='dismiss_duplicate'/);
  assert.match(api, /action === 'overwrite_existing'|b\.action==='overwrite_existing'/);
  assert.match(api, /superseded_applied/);
  assert.match(api, /dismissed_duplicate/);

  assert.match(ui, /computeReportLineDiff/);
  assert.match(ui, /summarizeDraftFieldChanges/);
  assert.match(ui, /action:'overwrite_existing'/);
  assert.match(ui, /action:'dismiss_duplicate'/);
  assert.match(ui, /기존 기록 유지 · 중복 닫기/);
});
