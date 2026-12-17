import type { ReportServiceType } from '@/utils/reportServiceTypes';
import { isReportServiceType } from '@/utils/reportServiceTypes';

export interface VipExcelLogStop {
  time?: string;
  departureTime?: string;
  place?: string;
  memo?: string;
  note?: string;
}

export interface DrivingLogVipExcelInput {
  drivingDate: string;
  driverName: string;
  vehiclePlate: string;
  customerName: string;
  passengerCount?: number | null;
  clockIn?: string;
  clockOut?: string;
  customerServiceStart?: string;
  customerServiceEnd?: string;
  startKm?: number | string;
  endKm?: number | string;
  distanceKm?: number | string;
  stops?: VipExcelLogStop[];
  notes?: string;
  serviceType?: string;
}

function normalizeHHmm(raw?: string): string {
  if (!raw) return '';
  const match = raw.trim().match(/^(\d{1,2}):(\d{2})/);
  if (!match) return '';
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (!Number.isInteger(hour) || !Number.isInteger(minute) || hour > 47 || minute > 59) return '';
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

function formatKoreanDateHeader(isoDate: string): string {
  const m = isoDate.trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (!m) return isoDate.trim();
  return `${m[1]}년 ${Number(m[2])}월 ${Number(m[3])}일`;
}

function parseKm(raw?: number | string): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? Math.max(0, Math.round(raw)) : 0;
  if (!raw) return 0;
  const digits = String(raw).replace(/[^0-9]/g, '');
  return digits ? Number.parseInt(digits, 10) || 0 : 0;
}

export function resolveVipReportServiceType(value?: string): ReportServiceType {
  if (isReportServiceType(value)) return value;
  return '의전';
}

/**
 * Formats a driver-app driving log into the exact VIP KakaoTalk report structure
 * so VIP Limousine Korea logs flow cleanly through the existing Excel workbook queue.
 */
export function formatDrivingLogForVipExcelReport(input: DrivingLogVipExcelInput): string {
  const cleanStops = (Array.isArray(input.stops) ? input.stops : [])
    .map((s) => ({
      time: normalizeHHmm(s.time || s.departureTime || ''),
      place: String(s.place || '').trim(),
    }))
    .filter((s) => s.place.length > 0);

  const timedStops = cleanStops.filter((s) => s.time.length > 0);
  const clockIn = normalizeHHmm(input.clockIn);
  const clockOut = normalizeHHmm(input.clockOut);

  const startTime =
    normalizeHHmm(input.customerServiceStart) ||
    timedStops[0]?.time ||
    clockIn;
  let endTime =
    normalizeHHmm(input.customerServiceEnd) ||
    (timedStops.length >= 2 ? timedStops[timedStops.length - 1].time : '') ||
    clockOut;

  if (startTime && endTime && toMinutes(endTime) <= toMinutes(startTime)) {
    const [eh, em] = endTime.split(':').map(Number);
    if (eh < 24) {
      endTime = `${String(eh + 24).padStart(2, '0')}:${String(em).padStart(2, '0')}`;
    }
  }

  let durationLine = '';
  if (startTime && endTime && toMinutes(endTime) > toMinutes(startTime)) {
    const totalMin = toMinutes(endTime) - toMinutes(startTime);
    const hours = Math.floor(totalMin / 60);
    const minutes = totalMin % 60;
    durationLine = `${hours}시간 ${minutes}분`;
  }

  const originPlace = cleanStops[0]?.place || '';
  const destinationPlace = cleanStops.length > 0 ? cleanStops[cleanStops.length - 1].place : '';

  const startKm = parseKm(input.startKm);
  const endKm = parseKm(input.endKm);
  const distKm = parseKm(input.distanceKm) || (endKm > startKm ? endKm - startKm : 0);

  let prevStopMinutes: number | null = null;
  let crossedMidnight = false;
  const routeChain = cleanStops
    .map((s) => {
      if (!s.time) return s.place;
      const [h, m] = s.time.split(':').map(Number);
      let absMin = h * 60 + m;
      if (crossedMidnight && h < 24) {
        absMin += 24 * 60;
      } else if (prevStopMinutes !== null && absMin < prevStopMinutes && h < 24) {
        crossedMidnight = true;
        absMin += 24 * 60;
      }
      prevStopMinutes = absMin;
      const timeLabel = absMin >= 24 * 60 && h < 24 ? `익일 ${s.time}` : s.time;
      return `${timeLabel} ${s.place}`;
    })
    .join(' -> ');

  const lines: string[] = [
    formatKoreanDateHeader(input.drivingDate),
    `수행담당 : ${(input.driverName || '').trim()}`,
    `차량번호 : ${(input.vehiclePlate || '').trim()}`,
  ];

  if (clockIn) lines.push(`출      근 : ${clockIn}`);
  lines.push(`고객명 : ${(input.customerName || '').trim()}`);
  if (input.passengerCount && input.passengerCount > 0) {
    lines.push(`탑승인원 : ${input.passengerCount}명`);
  }
  if (originPlace) lines.push(`출발지 : ${originPlace}`);
  if (destinationPlace) lines.push(`최종도착지 : ${destinationPlace}`);
  lines.push(`시작   시간 : ${startTime}`);
  lines.push(`종료   시간 : ${endTime}`);
  if (durationLine) lines.push(`운행총시간 : ${durationLine}`);
  if (startKm > 0) lines.push(`시작km : ${startKm.toLocaleString()} km`);
  if (endKm > 0) lines.push(`종료km : ${endKm.toLocaleString()} km`);
  if (distKm > 0) lines.push(`일일운행합 : ${distKm.toLocaleString()} km`);

  lines.push('', '운행일지', routeChain);

  const notes = (input.notes || '').trim();
  if (notes) {
    lines.push('', '특이사항', notes);
  }
  if (clockOut) {
    lines.push('', `퇴근시간 : ${clockOut}`);
  }

  return lines.join('\n');
}
