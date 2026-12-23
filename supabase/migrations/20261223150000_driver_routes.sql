create table cockpit.driver_routes (
  id uuid primary key default gen_random_uuid(),
  organization_id text not null,
  driver_id uuid not null references cockpit.drivers(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  points jsonb not null check (jsonb_typeof(points)='array' and jsonb_array_length(points) between 2 and 22),
  created_at timestamptz not null default now(),
  unique(organization_id,driver_id,name)
);
alter table cockpit.driver_routes enable row level security;
revoke all on cockpit.driver_routes from public,anon,authenticated;
grant select,insert,delete on cockpit.driver_routes to service_role;
notify pgrst, 'reload schema';
