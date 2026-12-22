import type { ScheduleItem } from '@/data/ferrariSchedules';

export function canEditDriverSchedule(item: ScheduleItem, driverId?: string) {
  return !!driverId && item.driver_id === driverId && item.intake_source === 'manual'
    && item.driver_registered === true && item.dispatch_status === 'published'
    && item.status !== 'completed' && item.status !== 'cancelled'
    && (!item.operation_status || item.operation_status === 'ready');
}

export function driverView(item: ScheduleItem) {
  const result = { ...item };
  for (const key of ['billing_target','billing_target_name','applied_pricing_snapshot',
    'previous_driver_name','previous_driver_phone','customer_notifications','original_dispatch_baseline',
    'pending_customer_trigger','pending_customer_triggered_at','source_quote_no'] as const) delete result[key];
  return result;
}
