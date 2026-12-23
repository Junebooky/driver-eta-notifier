import { NextRequest, NextResponse } from 'next/server';
import { verifyServerAuth } from '@/lib/auth/serverAuth';
import { supabaseAdmin } from '@/lib/supabase/server';
import { driverMonthly, moveMonth } from '@/utils/driverMonthly';

function reply(data:object,status=200){
  return NextResponse.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
}

export async function GET(req:NextRequest){
  const auth=await verifyServerAuth(req,'driver');
  const session=auth.session;
  if(!auth.ok || session?.role!=='driver' || !session.driverId || session.reportDevice)
    return reply({ok:false},auth.ok?403:auth.statusCode);
  const params=req.nextUrl.searchParams;
  if(params.has('driverId') || params.has('driver_id'))return reply({ok:false},403);
  const month=params.get('month') || '';
  if(!/^20\d\d-(0[1-9]|1[0-2])$/.test(month))return reply({ok:false},400);
  const first=month+'-01',next=moveMonth(month,1)+'-01';
  try {
    const [logs,expenses]=await Promise.all([
      supabaseAdmin.from('driving_logs').select('driving_date,status,clock_in,clock_out,start_km,end_km',{count:'exact'})
        .eq('organization_id',session.org).eq('driver_id',session.driverId)
        .gte('driving_date',first).lt('driving_date',next),
      supabaseAdmin.from('expenses').select('expense_date,status,amount',{count:'exact'})
        .eq('organization_id',session.org).eq('driver_id',session.driverId)
        .gte('expense_date',first).lt('expense_date',next),
    ]);
    if([logs,expenses].some(r=>r.error || !r.data || (r.count!=null && r.count!==r.data.length)))
      return reply({ok:false},503);
    return reply({ok:true,stats:driverMonthly(month,logs.data!,expenses.data!)});
  }catch{
    return reply({ok:false},503);
  }
}
