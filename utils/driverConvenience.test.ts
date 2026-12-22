import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  buildQuickStageStop,
  extractLatestReviewReason,
  formatCurrentKstHHmm,
  formatVipNameboardText,
  matchFieldKnowledgeForPlace,
  normalizePlateKey,
  isDrivingLogIsoDate,
  isPriorVehicleOdometer,
  VIP_GUEST_PHRASE_CARDS,
} from './driverConvenience';
import type { FieldKnowledgeItem } from '@/types/fieldKnowledge';

test('normalizePlateKey normalizes real plates and rejects placeholders', () => {
  assert.equal(normalizePlateKey('116허 1336'), '116허1336');
  assert.equal(normalizePlateKey('116허1336'), '116허1336');
  assert.equal(normalizePlateKey('서울 12가-3456'), '서울12가3456');
  assert.equal(normalizePlateKey('차량 미등록'), '');
  assert.equal(normalizePlateKey('미배정'), '');
  assert.equal(normalizePlateKey(''), '');
  assert.equal(normalizePlateKey('G90'), '');
});

test('previous odometer suggestions require the same vehicle, strictly earlier valid date and integer mileage', () => {
  const row = { vehiclePlate: '116허 1336', endKm: 15048, drivingDate: '2026-12-16', shortDate: '12/16' };
  assert.equal(isPriorVehicleOdometer(row, '116허1336', '2026-12-17'), true);
  assert.equal(isPriorVehicleOdometer(row, '116허1337', '2026-12-17'), false);
  assert.equal(isPriorVehicleOdometer(row, '미배정', '2026-12-17'), false);
  assert.equal(isPriorVehicleOdometer(row, '116허1336', '2026-12-16'), false);
  assert.equal(isPriorVehicleOdometer(row, '116허1336', '2026-12-15'), false);
  assert.equal(isPriorVehicleOdometer({...row, drivingDate: '2026-02-30'}, '116허1336', '2026-12-17'), false);
  for (const endKm of [0, -1, Infinity, NaN, 15.5, '15048']) {
    assert.equal(isPriorVehicleOdometer({...row, endKm}, '116허1336', '2026-12-17'), false);
  }
  assert.equal(isDrivingLogIsoDate('2024-02-29'), true);
  assert.equal(isDrivingLogIsoDate('2026-02-29'), false);
  assert.equal(isDrivingLogIsoDate('2026-12-1'), false);
});

test('formatCurrentKstHHmm formats UTC date in Asia/Seoul timezone', () => {
  // 2026-12-17T00:15:00Z == 09:15 KST
  assert.equal(formatCurrentKstHHmm(new Date('2026-12-17T00:15:00Z')), '09:15');
  // 2026-12-17T15:05:00Z == 00:05 KST next day
  assert.equal(formatCurrentKstHHmm(new Date('2026-12-17T15:05:00Z')), '00:05');
});

test('buildQuickStageStop builds chronological stage stops with real place names', () => {
  const now = new Date('2026-12-17T01:30:00Z'); // 10:30 KST
  const waiting = buildQuickStageStop('waiting', {
    now,
    currentLocationName: '웨스틴 서울 파르나스',
    currentDestinationName: '인천공항 T2',
  });
  assert.equal(waiting.time, '10:30');
  assert.equal(waiting.place, '웨스틴 서울 파르나스');
  assert.equal(waiting.memo, '대기 도착');

  const dropoff = buildQuickStageStop('dropoff', {
    now,
    currentLocationName: '현위치',
    currentDestinationName: '인천공항 T2',
  });
  assert.equal(dropoff.place, '인천공항 T2');
  assert.equal(dropoff.memo, '고객 하차');
});

test('matchFieldKnowledgeForPlace matches destination cleanly and extracts concise guide line', () => {
  const items: FieldKnowledgeItem[] = [
    {
      id: 'fk-1',
      title: '웨스틴 서울 파르나스',
      category: '호텔',
      address: '서울 강남구 테헤란로 521',
      description: '파르나스 호텔 현장 안내',
      imageUrl: '',
      freeParkingNotice: '컨시어지에 행사명 말씀 후 지하 3층 발렛 대기',
      restroomLocation: 'LL층 로비 우측',
      photos: [],
      updatedAt: '2026-12-01',
    },
    {
      id: 'fk-2',
      title: '인천공항 제2여객터미널',
      category: '공항',
      address: '인천 중구 제2터미널대로 446',
      description: '인천공항 T2 안내',
      imageUrl: '',
      pickupLocationNotes: '3층 4번 게이트 앞 단기 정차',
      photos: [],
      updatedAt: '2026-12-01',
    },
  ];

  const match = matchFieldKnowledgeForPlace(items, '파르나스 호텔');
  assert.ok(match);
  assert.equal(match.item.id, 'fk-1');
  assert.match(match.summaryLine, /컨시어지/);

  const noMatch = matchFieldKnowledgeForPlace(items, '부산 해운대');
  assert.equal(noMatch, null);
});

test('extractLatestReviewReason prioritizes reviewNotes and falls back to revision history', () => {
  assert.equal(
    extractLatestReviewReason({ reviewNotes: '종료 km 확인 부탁드립니다.' }),
    '종료 km 확인 부탁드립니다.'
  );
  assert.equal(
    extractLatestReviewReason({
      reviewHistory: [
        { actionType: 'submission', message: '제출됨' },
        { actionType: 'revision_requested', message: '보완 요청: 경유지 시간 누락' },
      ],
    }),
    '보완 요청: 경유지 시간 누락'
  );
});

test('Vehicle-scoped odometer lookup and driver convenience UI contracts', () => {
  const root = process.cwd();

  const routeSrc = fs.readFileSync(path.join(root, 'app/api/driving-logs/route.ts'), 'utf8');
  assert.match(routeSrc, /lastOdometerForPlate/);
  assert.match(routeSrc, /priorQuery\.lt\('driving_date', excludeDate\)/);
  assert.match(routeSrc, /normalizePlateKey\(r\.vehicle_plate\)\s*!==\s*targetKey/);
  // Privacy guard: vehicle odometer lookup only selects plate, end_km, date — never customer/stops
  assert.match(routeSrc, /\.select\('vehicle_plate, end_km, driving_date, updated_at'\)/);

  const modalSrc = fs.readFileSync(path.join(root, 'components/DrivingLogModal.tsx'), 'utf8');
  assert.match(modalSrc, /lastVehicleOdometer && !logData\.startKm/);
  assert.match(modalSrc, /lastOdometerResult\?\.scope === odometerScope/);
  assert.match(modalSrc, /if \(abort\.signal\.aborted\) return/);
  assert.match(modalSrc, /if \(!lastVehicleOdometer \|\| logData\.startKm\) return/);
  assert.match(modalSrc, /원탭 단계 기록/);
  assert.match(modalSrc, /본사에서 운행일지 보완을 요청했습니다/);

  const cockpitSrc = fs.readFileSync(path.join(root, 'components/DriverCockpit.tsx'), 'utf8');
  assert.match(cockpitSrc, /matchedDestinationKnowledge/);
  assert.match(cockpitSrc, /initialPlaceName=\{fieldKnowledgeInitialPlace\}/);
  assert.match(cockpitSrc, /<VipNameboardModal/);

  assert.match(modalSrc, /\/api\/inspect-dashboard/);
  assert.match(modalSrc, /계기판 촬영/);
});

test('VIP Nameboard formatting and English phrase cards', () => {
  assert.equal(formatVipNameboardText('John Smith', 'Mr.'), 'Mr. John Smith');
  assert.equal(formatVipNameboardText('Mr. John Smith', 'Mr.'), 'Mr. John Smith');
  assert.equal(formatVipNameboardText('Balenciaga', ''), 'Balenciaga');
  assert.equal(formatVipNameboardText('   ', 'Mr.'), 'VIP GUEST');
  assert.ok(VIP_GUEST_PHRASE_CARDS.length >= 4);
  for (const card of VIP_GUEST_PHRASE_CARDS) {
    assert.ok(card.enText.trim().length > 10);
    assert.ok(card.koSub.trim().length > 5);
  }
});
