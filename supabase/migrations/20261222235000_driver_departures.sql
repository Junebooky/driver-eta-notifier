create table cockpit.driver_departures (
 schedule_id uuid primary key references cockpit.schedules(id) on delete cascade,
 driver_id uuid not null references cockpit.drivers(id) on delete cascade,
 organization_id text not null,
 revision uuid not null default gen_random_uuid(),
 schedule_version integer not null,
 pickup_at timestamptz not null,
 start_point jsonb,
 buffer_minutes integer not null check(buffer_minutes between 0 and 90),
 duration_minutes integer not null check(duration_minutes>0),
 leave_at timestamptz not null,
 due_at timestamptz,
 ticket uuid,
 lease_until timestamptz,
 attempts integer not null default 0,
 state text not null default 'armed' check(state in ('armed','sent','failed')),
 updated_at timestamptz not null default now()
);
alter table cockpit.driver_departures enable row level security;
revoke all on cockpit.driver_departures from public,anon,authenticated;
grant select,insert,update,delete on cockpit.driver_departures to service_role;
create index driver_departure_due on cockpit.driver_departures(due_at) where state='armed';
create index driver_departure_owner on cockpit.driver_departures(driver_id);
create index driver_departure_ticket on cockpit.driver_departures(ticket) where ticket is not null;
