import assert from 'node:assert/strict';
import { reviewTrip, reviewExpenses } from './tripReview';

const trip = {clockIn:'22:30', clockOut:'01:05', startKm:'9,980', endKm:'10,010'};
assert.equal(reviewTrip(trip).time, '22:30 → 다음 날 01:05');
assert.equal(reviewTrip(trip).mileage, '30 km');
assert.equal(reviewTrip({...trip, clockOut:''}).timeIssue, 'clockOut');
assert.equal(reviewTrip({...trip, clockIn:'24:15'}).timeIssue, 'clockIn');
for (const endKm of ['', '9,970']) assert.ok(reviewTrip({...trip, endKm}).mileageIssue);

const date = '2026-12-23';
const saved = { id:'1', amount:2000, rawDate:date, bookingId:'a', status:'검수 대기' as const, hasReceiptImage:false };
const draft = { id:'1', amount:3000, date, bookingId:'a', receiptUrl:'data:image/jpeg;base64,test' };
assert.deepEqual(reviewExpenses(date, 'a', [draft, {...draft, id:'9', bookingId:'b'}], [
  saved, {...saved, id:'2', bookingId:'b'}, {...saved, id:'3', rawDate:'2026-12-22'},
  {...saved, id:'4', status:'금액 확인'}, {...saved, id:'5', receiptStoragePath:'proof'},
]), {count:3, total:7000, missing:1, pending:1, review:1});
assert.equal(reviewExpenses(date, 'a', [draft], [{...saved, status:'승인 완료'}]).pending, 0);
assert.equal(reviewExpenses(date, undefined, [], [saved, {...saved,id:'2',bookingId:'b'}]).count, 2);
assert.equal(reviewExpenses(date, 'a', [], []).missing, 0);
