-- Browser subscriptions are delivery credentials. Only the application server may read them.
create table cockpit.driver_push_subscriptions (
  endpoint_hash text primary key check (length(endpoint_hash)=64),
  organization_id text not null,
  driver_id uuid not null references cockpit.drivers(id) on delete cascade,
  session_id uuid not null,
  subscription jsonb not null,
  last_test_at timestamptz,
  updated_at timestamptz not null default now()
);
create index driver_push_owner on cockpit.driver_push_subscriptions(organization_id,driver_id);
alter table cockpit.driver_push_subscriptions enable row level security;
revoke all on cockpit.driver_push_subscriptions from public,anon,authenticated;
grant select,insert,update,delete on cockpit.driver_push_subscriptions to service_role;
