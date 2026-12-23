import { calculateDrivingDistance, isValidTimeHHMM, type DrivingLogData } from './drivingLog';
import type { ExpenseItem } from './expense';
import type { HqExpenseRecord } from '../types/expenseHq';

export function reviewTrip(log: Pick<DrivingLogData, 'clockIn'|'clockOut'|'startKm'|'endKm'>) {
  const distance = calculateDrivingDistance(log.startKm, log.endKm);
  const timeIssue: 'clockIn' | 'clockOut' | null = !isValidTimeHHMM(log.clockIn) ? 'clockIn'
    : !isValidTimeHHMM(log.clockOut) || log.clockIn === log.clockOut ? 'clockOut' : null;
  return {
    timeIssue,
    time: timeIssue ? (timeIssue === 'clockIn' ? '출근 시각 확인' : '퇴근 시각 확인')
      : log.clockIn + ' → ' + (log.clockOut < log.clockIn ? '다음 날 ' : '') + log.clockOut,
    mileageIssue: distance.distanceKm === null,
    mileage: distance.error || (distance.distanceKm === null ? '시작·종료 km 입력' : distance.formatted),
  };
}

type Remote = Pick<HqExpenseRecord, 'id'|'amount'|'status'|'receiptStoragePath'|'receiptUrl'|'hasReceiptImage'|'bookingId'|'rawDate'>;
type Local = Pick<ExpenseItem, 'id'|'amount'|'submittedToHqAt'|'receiptStoragePath'|'receiptUrl'|'bookingId'|'date'>;

export function reviewExpenses(date: string, bookingId: string | undefined, local: Local[], remote: Remote[]) {
  const rows = new Map<string, { amount: number; receipt: boolean; pending: boolean; review: boolean }>();
  for (const item of remote) {
    if (item.rawDate !== date || (bookingId && item.bookingId !== bookingId)) continue;
    rows.set(item.id, {
      amount: item.amount, receipt: !!(item.receiptStoragePath || item.receiptUrl || item.hasReceiptImage),
      pending: false, review: item.status === '반려' || item.status === '금액 확인',
    });
  }
  for (const item of local) {
    if (item.submittedToHqAt || item.date !== date || (bookingId && item.bookingId !== bookingId)) continue;
    if (remote.some(row => row.id === item.id && (row.status === '승인 완료' || row.status === '반려'))) continue;
    rows.set(item.id, {
      amount: item.amount, receipt: !!(item.receiptStoragePath || item.receiptUrl),
      pending: true, review: false,
    });
  }
  const items = [...rows.values()];
  return {
    count: items.length, total: items.reduce((sum, item) => sum + item.amount, 0),
    missing: items.filter(item => !item.receipt).length,
    pending: items.filter(item => item.pending).length,
    review: items.filter(item => item.review).length,
  };
}
