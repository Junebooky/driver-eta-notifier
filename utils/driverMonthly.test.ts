import assert from 'node:assert/strict';
import { driverMonthly, moveMonth } from './driverMonthly';

const month='2028-02';
assert.equal(moveMonth(month,1),'2028-03');
assert.equal(moveMonth('2027-12',1),'2028-01');
assert.equal(moveMonth('2028-01',-1),'2027-12');
const log={driving_date:'2028-02-28',status:'검토 대기',clock_in:'22:30:00',clock_out:'01:00',start_km:10,end_km:50};
const expense={expense_date:'2028-02-03',status:'검수 대기',amount:3200};
const result=driverMonthly(month,[
  log,{...log,clock_in:'23:30',clock_out:'00:45',start_km:50,end_km:55},
  {...log,driving_date:'2028-02-29',clock_in:'00:30',clock_out:'02:00',start_km:55,end_km:80},
  {...log,clock_in:null,end_km:0},{...log,status:'draft'},{...log,status:'반려'},
  {...log,driving_date:'2028-03-01'},
],[expense,{...expense,status:'승인 완료'},{...expense,status:'반려'},{...expense,expense_date:'2028-01-31'}]);
assert.equal(result.days,2);
assert.equal(result.logs,4);
assert.equal(result.minutes,210);
assert.equal(result.km,70);
assert.equal(result.missingKm,1);
assert.equal(result.missingTime,1);
assert.equal(result.expenses,2);
assert.equal(result.amount,6400);
assert.equal(result.rows[0].minutes,60);
assert.equal(result.rows[2].logs,0);
assert.equal(driverMonthly(month,[],[]).rows.length,0);
assert.equal(driverMonthly(month,[{...log,clock_out:log.clock_in}],[]).missingTime,1);
