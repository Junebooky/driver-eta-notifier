-- Only wake the production worker when an opted-in trip is due.
do $setup$ begin
  if not exists(select from pg_extension where extname='pg_net') then
    create extension pg_net with schema extensions;
    revoke usage on schema net from public, anon, authenticated;
  end if;
end $setup$;
create or replace function cockpit.tick_driver_departures() returns void
language plpgsql security invoker set search_path='' as $$
declare token uuid:=gen_random_uuid();
begin
  delete from cockpit.driver_departures where pickup_at<=now();
  with due as (
    select schedule_id from cockpit.driver_departures
    where state='armed' and due_at<=now() and (lease_until is null or lease_until<now())
    order by due_at limit 25 for update skip locked
  )
  update cockpit.driver_departures d set ticket=token,lease_until=now()+interval '90 seconds'
    from due where d.schedule_id=due.schedule_id;
  if found then
    perform net.http_post(url:='https://driver-eta-notifier.vercel.app/api/internal/departures',
      body:=jsonb_build_object('ticket',token), timeout_milliseconds:=50000);
  end if;
end $$;
revoke all on function cockpit.tick_driver_departures() from public,anon,authenticated;
select cron.schedule('cockpit-driver-departures','* * * * *','select cockpit.tick_driver_departures()');
