import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  formatDrivingLogForVipExcelReport,
  resolveVipReportServiceType,
} from './drivingLogToVipExcelReport';
import { validateReportInput } from './reportSubmissionValidation';
import { parseDriverReport } from './driverReportChat';
import { appendKakaoExcelReport, workbookFromFile } from './kakaoExcelWorkbook';
import { kakaoWorkbookFixture } from './kakaoExcelFixture';

test('formatDrivingLogForVipExcelReport produces valid VIP report text that appends cleanly to Excel', () => {
  const reportText = formatDrivingLogForVipExcelReport({
    drivingDate: '2026-04-17',
    driverName: '김승준',
    vehiclePlate: '116허 1336',
    customerName: '발렌시아가',
    passengerCount: 2,
    clockIn: '08:30',
    clockOut: '18:30',
    customerServiceStart: '09:00',
    customerServiceEnd: '17:30',
    startKm: 18520,
    endKm: 18710,
    stops: [
      { time: '09:00', place: '인천공항 T2' },
      { time: '11:00', place: '파르나스 호텔' },
      { time: '17:30', place: '김포공항' },
    ],
    notes: '정상 운행 완료',
  });

  const gate = validateReportInput(reportText);
  assert.equal(gate.accepted, true, `gate rejected: ${gate.missing.join(', ')}`);

  const parsed = parseDriverReport(reportText, '김승준', new Date('2026-04-17T10:00:00+09:00'), {
    workbookYear: 2026,
  });
  parsed.draft.serviceType = resolveVipReportServiceType('인천공항 샌딩');

  assert.deepEqual(parsed.reviewReasons, []);
  assert.equal(parsed.draft.date, '2026-04-17');
  assert.equal(parsed.draft.plate, '116허 1336');
  assert.equal(parsed.draft.customer, '발렌시아가');
  assert.equal(parsed.draft.driver, '김승준');
  assert.equal(parsed.draft.time, '09:00~17:30');
  assert.equal(parsed.draft.route, '인천공항 T2 - 파르나스 호텔 - 김포공항');

  const appended = appendKakaoExcelReport(kakaoWorkbookFixture(), parsed.draft);
  assert.equal(appended.sheetName, '4월');
  const sheet = workbookFromFile(appended.bytes).Sheets['4월'];
  assert.equal(sheet.cells[`B${appended.rowNumber}`]?.v, 1336);
  assert.equal(sheet.cells[`D${appended.rowNumber}`]?.v, '발렌시아가');
  assert.equal(sheet.cells[`E${appended.rowNumber}`]?.v, '김승준');
  assert.equal(sheet.cells[`F${appended.rowNumber}`]?.v, '09:00~17:30');
  assert.equal(sheet.cells[`H${appended.rowNumber}`]?.v, '인천공항 샌딩');
});

test('formatDrivingLogForVipExcelReport supports unregistered full plate, dual plates, and overnight shifts', () => {
  const unregisteredText = formatDrivingLogForVipExcelReport({
    drivingDate: '2026-12-18',
    driverName: '지용주',
    vehiclePlate: '703서2660',
    customerName: '르네상스 바이오',
    clockIn: '21:30',
    clockOut: '02:00',
    stops: [
      { time: '22:00', place: '인천공항 T1' },
      { time: '01:30', place: '신라호텔' },
    ],
  });

  assert.equal(validateReportInput(unregisteredText).accepted, true);
  const parsedUnregistered = parseDriverReport(
    unregisteredText,
    '지용주',
    new Date('2026-12-18T10:00:00+09:00'),
    { workbookYear: 2026 }
  );
  assert.deepEqual(parsedUnregistered.reviewReasons, []);
  assert.equal(parsedUnregistered.draft.plate, '703서2660');
  assert.equal(parsedUnregistered.draft.time, '22:00~25:30');
  assert.equal(parsedUnregistered.draft.route, '인천공항 T1 - 신라호텔');

  const dualPlateText = formatDrivingLogForVipExcelReport({
    drivingDate: '2026-12-18',
    driverName: '김승준',
    vehiclePlate: '116허1336 / 142호8407',
    customerName: '르네상스 바이오',
    stops: [
      { time: '09:00', place: '차고지' },
      { time: '14:00', place: '포시즌스 호텔' },
    ],
  });

  const parsedDual = parseDriverReport(
    dualPlateText,
    '김승준',
    new Date('2026-12-18T10:00:00+09:00'),
    { workbookYear: 2026 }
  );
  assert.deepEqual(parsedDual.reviewReasons, []);
  assert.equal(parsedDual.draft.plate, '116허 1336 / 142호 8407');
});

test('resolveVipReportServiceType falls back safely to 의전', () => {
  assert.equal(resolveVipReportServiceType('김포공항 샌딩'), '김포공항 샌딩');
  assert.equal(resolveVipReportServiceType('인천공항 샌딩'), '인천공항 샌딩');
  assert.equal(resolveVipReportServiceType('의전'), '의전');
  assert.equal(resolveVipReportServiceType('invalid'), '의전');
  assert.equal(resolveVipReportServiceType(undefined), '의전');
});

test('VIP driver launch readiness contracts: VIP-only Excel guard and clean driver UX', () => {
  const root = process.cwd();
  const routeSrc = fs.readFileSync(path.join(root, 'app/api/driving-logs/route.ts'), 'utf8');
  assert.match(routeSrc, /isSubmitting\s*&&\s*hasLegacyExcelAccess\(auth\.session\.org\)/);
  assert.match(routeSrc, /await submitReport\(/);

  const loginSrc = fs.readFileSync(path.join(root, 'components/LoginForm.tsx'), 'utf8');
  assert.doesNotMatch(loginSrc, /123456789/);
  assert.doesNotMatch(loginSrc, /admin\.qa@viplimousine\.kr/);
  assert.doesNotMatch(loginSrc, /driver\.qa@viplimousine\.kr/);

  const cockpitSrc = fs.readFileSync(path.join(root, 'components/DriverCockpit.tsx'), 'utf8');
  assert.doesNotMatch(cockpitSrc, /<AdminPinModal/);
  assert.doesNotMatch(cockpitSrc, /onOpenAdminModal=/);
  assert.doesNotMatch(cockpitSrc, /HQ 대시보드 ➔/);

  const sessionGateSrc = fs.readFileSync(path.join(root, 'components/SessionGate.tsx'), 'utf8');
  assert.doesNotMatch(sessionGateSrc, /로그아웃/);

  const profileModalSrc = fs.readFileSync(path.join(root, 'components/ProfileModal.tsx'), 'utf8');
  assert.match(profileModalSrc, /logoutClientSession/);

  const logModalSrc = fs.readFileSync(path.join(root, 'components/DrivingLogModal.tsx'), 'utf8');
  assert.doesNotMatch(logModalSrc, /\/hq\?tab=driving_logs/);
  assert.doesNotMatch(logModalSrc, /logData\.driverName \|\| '윤태준'/);
});
