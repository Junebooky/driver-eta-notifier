type Log = {
  driving_date:string; status:string; clock_in:string|null; clock_out:string|null;
  start_km:number|null; end_km:number|null;
};
type Expense = {expense_date:string; status:string; amount:number};
type Day = {
  date:string; logs:number; minutes:number; km:number; expenses:number; amount:number;
  missingTime:number; missingKm:number;
};

export function moveMonth(month:string, offset:number) {
  const date=new Date(month+'-01T00:00:00Z');
  date.setUTCMonth(date.getUTCMonth()+offset);
  return date.toISOString().slice(0,7);
}

function minute(time:string|null) {
  if(!time || !/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?$/.test(time))return null;
  return Number(time.slice(0,2))*60+Number(time.slice(3,5));
}

export function driverMonthly(month:string, logs:Log[], expenses:Expense[]) {
  const days=new Map<string,Day>();
  function day(date:string) {
    let row=days.get(date);
    if(!row){
      row={date,logs:0,minutes:0,km:0,expenses:0,amount:0,missingTime:0,missingKm:0};
      days.set(date,row);
    }
    return row;
  }
  const intervals:{start:number;end:number;row:Day}[]=[];
  for(const log of logs){
    if(!log.driving_date.startsWith(month+'-') || !['검토 대기','검토 중','승인 완료','보완 필요'].includes(log.status))continue;
    const row=day(log.driving_date);
    row.logs++;
    const start=minute(log.clock_in),end=minute(log.clock_out);
    if(start===null || end===null || start===end)row.missingTime++;
    else {
      const base=Number(row.date.slice(-2))*1440;
      intervals.push({start:base+start,end:base+end+(end<start?1440:0),row});
    }
    const from=Number(log.start_km),to=Number(log.end_km);
    if(Number.isFinite(to) && from>0 && to>=from)row.km+=to-from;
    else row.missingKm++;
  }
  // Attribute overnight duty to the log date. Count a shared minute only once.
  let until=0;
  for(const {start,end,row} of intervals.sort((a,b)=>a.start-b.start)){
    row.minutes+=Math.max(0,end-Math.max(start,until));
    until=Math.max(until,end);
  }
  for(const expense of expenses){
    if(!expense.expense_date.startsWith(month+'-') || !['검수 대기','금액 확인','승인 완료','보완 필요'].includes(expense.status))continue;
    const row=day(expense.expense_date);
    row.expenses++;
    row.amount+=Number(expense.amount);
  }
  const rows=[...days.values()].sort((a,b)=>b.date.localeCompare(a.date));
  const total=(key:Exclude<keyof Day,'date'>)=>rows.reduce((sum,row)=>sum+row[key],0);
  return {month,rows,days:rows.filter(row=>row.logs>0).length,logs:total('logs'),minutes:total('minutes'),
    km:total('km'),amount:total('amount'),expenses:total('expenses'),
    missingTime:total('missingTime'),missingKm:total('missingKm')};
}
export type MonthlyStats=ReturnType<typeof driverMonthly>;
