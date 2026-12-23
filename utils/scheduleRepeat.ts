import type { ScheduleItem } from '@/data/ferrariSchedules';

export function shiftDay(date: string, days: number) {
  const value = new Date(date + 'T00:00:00Z');
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export function repeatDates(date: string, end: string, step: number, count: number) {
  if (![0, 1, 7].includes(step) || !Number.isInteger(count) || count < 1 || count > 14)
    throw Error('반복 횟수를 확인해 주세요.');
  return Array.from({length:step ? count : 1}, (_, i) => ({
    date: shiftDay(date, step*i), end_date: shiftDay(end || date, step*i),
  }));
}

export function canCopyTrip(item: ScheduleItem, driver?: string) {
  return !!driver && item.driver_id === driver && item.driver_registered === true &&
    item.intake_source === 'manual' && item.dispatch_status === 'published' &&
    item.status !== 'cancelled' && !item.waypoints?.length && !item.adminWaypoints?.length &&
    (item.routeWaypoints?.length ?? 0) <= 2;
}

// Only prefill fields supported by the driver form. Never copy lifecycle or booking identifiers.
export function copyTrip(item: ScheduleItem, today: string): ScheduleItem {
  const date = shiftDay(item.date < today ? today : item.date, 1);
  const offset = (Date.parse(date) - Date.parse(item.date)) / 86400000;
  return {
    id:'', date, dateLabel:date, end_date:shiftDay(item.end_date || item.date, offset),
    pickup_time:item.pickup_time, end_time:item.end_time, dropoff_time:null, time_display:item.time_display,
    vehicle_id:item.vehicle_id, customer_name:item.customer_name, passenger:item.passenger,
    flight:item.flight, notes:item.notes, status:'confirmed',
    origin_name:item.origin_name, origin_address:item.origin_address, origin_preset_id:item.origin_preset_id,
    origin_lat:item.origin_lat, origin_lng:item.origin_lng,
    destination_name:item.destination_name, destination_address:item.destination_address,
    destination_preset_id:item.destination_preset_id, destination_lat:item.destination_lat, destination_lng:item.destination_lng,
  };
}
