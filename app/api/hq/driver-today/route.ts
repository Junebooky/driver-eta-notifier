import { NextRequest, NextResponse } from 'next/server';
import { requireHqAdmin } from '@/lib/auth/serverAuth';
import { supabaseAdmin } from '@/lib/supabase/server';
import { mapHydratedRowToScheduleItem } from '@/lib/dispatch/scheduleServerStore';
import { getKstTodayDateStr } from '@/utils/dispatchConflictDetector';
import { driverToday } from '@/utils/hqDriverToday';

export async function GET(req:NextRequest){
  const auth=await requireHqAdmin(req);
  if(!auth.ok || !auth.session)return NextResponse.json({ok:false},{status:auth.statusCode || 403});
  const day=getKstTodayDateStr();
  const org=auth.session.org;
  try{
    const [trips,logs,expenses]=await Promise.all([
      supabaseAdmin.from('schedules').select('*',{count:'exact'}).eq('org_id',org)
        .lte('date',day).or(`date.eq.${day},end_date.gte.${day}`),
      supabaseAdmin.from('driving_logs').select('driver_id,booking_id,driving_date,status,updated_at',{count:'exact'})
        .eq('organization_id',org).eq('driving_date',day),
      supabaseAdmin.from('expenses').select('driver_id,booking_id,expense_date,status,updated_at',{count:'exact'})
        .eq('organization_id',org).eq('expense_date',day).not('booking_id','is',null),
    ]);
    // Never label a missing page of reports as unsubmitted.
    if([trips,logs].some(r=>r.error || !r.data || (r.count!=null && r.data.length!==r.count)))throw Error();
    const linkedExpenses=expenses.error || !expenses.data ||
      (expenses.count!=null && expenses.data.length!==expenses.count) ? null : expenses.data;
    const rows=driverToday((trips.data || []).filter(t=>t.status!=='deleted').map(mapHydratedRowToScheduleItem),logs.data || [],day,org,Date.now(),linkedExpenses);
    return NextResponse.json({ok:true,day,rows,checked:Date.now()},{headers:{'Cache-Control':'private, no-store'}});
  }catch{
    return NextResponse.json({ok:false},{status:503});
  }
}
