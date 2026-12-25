alter table cockpit.vehicles add column height_spec jsonb;
with specs(model,mm,label,source) as (values
 ('현대 스타리아 리무진',2200,'라운지 리무진 · 일부 사양 2,355mm','https://www.hyundai.com/kr/ko/brand/brandstory/model/staria-history/2022-staria-lounge-limousine'),
 ('기아 카니발 하이리무진',2045,'가솔린 · 하이브리드 2,055mm','https://www.kia.com/kr/vehicles/carnival-hi-limousine/specification'),
 ('제네시스 G90',1490,'G90','https://www.genesis.com/kr/ko/models/g90'),
 ('제네시스 G90 LWB',1490,'G90 롱휠베이스','https://www.genesis.com/kr/ko/models/g90-long-wheel-base'),
 ('제네시스 GV80',1715,'GV80 일반형','https://ownersmanual.genesis.com/full_webhelp/JX/2025/ko_KR/idc9efbe01e13.html'),
 ('벤츠 S560',1495,'S 560 4MATIC Long 기준','https://luxmen.mk.co.kr/news/all/8211340'),
 ('벤츠 스프린터 투어러 (319 CDI)',2376,'319 CDI 기본 차체 · 특장 제외','https://www.etrucks.co.kr/m/bus/detail.php?idx=151'),
 ('벤츠 스프린터 519 CDI',2705,'519 CDI 기본 차체 · 특장 제외','https://www.etrucks.co.kr/kr/bus/detail.php?idx=152'),
 ('벤츠 스프린터 319 CDI',null,'차종 확인 필요 · DB 319 CDI 2,376mm / 차량 원장 519 CDI 2,705mm','https://www.etrucks.co.kr/kr/bus/detail.php?idx=152')
)
update cockpit.vehicles v set height_spec=jsonb_build_object('mm',s.mm,'label',s.label,'source',s.source,'model',s.model,'plate',v.plate)
from specs s where v.organization_id='vip_limousine_korea' and v.model=s.model and v.height_spec is null;

create table cockpit.trip_handover(
 org text not null, source uuid not null references cockpit.schedules(id) on delete cascade,
 target uuid not null references cockpit.schedules(id) on delete cascade,
 author uuid not null, note text not null check(length(note)<=1200), photo bytea check(octet_length(photo)<=280000),
 updated_at timestamptz not null default now(),
 primary key(org,source,target,author)
);
alter table cockpit.trip_handover enable row level security;
revoke all on cockpit.trip_handover from public,anon,authenticated;
grant select,insert,update,delete on cockpit.trip_handover to service_role;

create function cockpit.trip_exchange(p_org text,p_actor uuid,p_trip uuid,p_action text,p_data jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 s cockpit.schedules;
 dest uuid:=coalesce((p_data->>'target')::uuid,p_trip);
 today date:=(now() at time zone 'Asia/Seoul')::date;
 choices jsonb; entries jsonb;
begin
 select * into s from cockpit.schedules where id=p_trip and org_id=p_org and driver_id=p_actor
 and dispatch_status='published' and status<>'cancelled' and coalesce(end_date,date)>=today for share;
 if not found then raise insufficient_privilege; end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'day',date,'time',pickup_time) order by date,pickup_time),'[]')
 into choices from cockpit.schedules
 where org_id=p_org and event_id=s.event_id and nullif(btrim(s.event_id),'') is not null and vehicle_id=s.vehicle_id
 and date=coalesce(s.end_date,s.date)+1 and dispatch_status='published' and status<>'cancelled'
 and driver_id is not null and id<>s.id;
 if p_action='read' then
  select coalesce(jsonb_agg(jsonb_build_object('source',h.source,'target',h.target,'mine',h.author=p_actor,
   'note',h.note,'photo',encode(h.photo,'base64'),'at',h.updated_at) order by h.updated_at desc),'[]')
  into entries from cockpit.trip_handover h join cockpit.schedules orig on orig.id=h.source and orig.org_id=p_org
  where h.org=p_org and ((h.source=s.id and h.author=p_actor) or
   (h.target=s.id and (h.source=s.id or (orig.event_id=s.event_id and orig.vehicle_id=s.vehicle_id
     and coalesce(orig.end_date,orig.date)+1=s.date and orig.status<>'cancelled' and orig.dispatch_status='published'))));
  return jsonb_build_object('entries',entries,'choices',choices);
 elsif p_action='remove' then
  delete from cockpit.trip_handover where org=p_org and source=s.id and target=dest and author=p_actor;
 elsif p_action='save' then
  if dest<>s.id and not exists(select 1 from jsonb_array_elements(choices) c where (c->>'id')::uuid=dest)
   then raise insufficient_privilege; end if;
  insert into cockpit.trip_handover(org,source,target,author,note,photo) values(p_org,s.id,dest,p_actor,p_data->>'note',decode(p_data->>'photo','base64'))
   on conflict(org,source,target,author) do update set note=excluded.note,photo=excluded.photo,updated_at=now();
 else raise insufficient_privilege;end if;
 return '{"ok":true}';
end $$;
revoke all on function cockpit.trip_exchange(text,uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function cockpit.trip_exchange(text,uuid,uuid,text,jsonb) to service_role;
notify pgrst,'reload schema';
