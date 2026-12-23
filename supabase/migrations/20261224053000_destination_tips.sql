-- Apply the itinerary filter before pagination. Input is ephemeral, never stored.
create or replace function cockpit.discussion_today(p_org text,p_actor uuid,p_data jsonb)
returns jsonb language sql stable security invoker set search_path='' as $$
  with locations as (
    select lower(regexp_replace(name,'[[:space:]]','','g')) as name,lat,lng
    from jsonb_to_recordset(p_data->'places') as point(name text,lat numeric,lng numeric)
  ), matches as (
    select (p_data->>'filter'='destination' and d.category='실시간') as urgent,
      d.id,d.author_name,d.official,d.category,d.title,d.body,d.place,d.lat,d.lng,
      d.photo is not null as photo,d.pinned,d.created_at,d.updated_at,d.expires,d.author=p_actor as mine
    from cockpit.discussions d
    where d.org=p_org and (d.expires is null or d.expires>now())
      and (coalesce(p_data->>'category','')='' or d.category=p_data->>'category')
      and (coalesce(p_data->>'q','')='' or strpos(lower(d.place||' '||d.title||' '||d.body||' '||d.author_name),lower(p_data->>'q'))>0)
      and (p_data->>'filter' is distinct from 'destination' or d.category in ('실시간','장소 정보','주차 정보','공항 정보'))
      and ((d.pinned and p_data->>'filter'='home') or
        (d.place<>'' and exists(select 1 from locations l where
          case when p_data->>'filter'='destination' then
            l.name<>'' and lower(regexp_replace(d.place,'[[:space:]]','','g'))=l.name
            and (d.lat is null or l.lat is null or (d.lat-l.lat)^2+((d.lng-l.lng)*0.8)^2<0.000004)
          when d.lat is not null and l.lat is not null then
            (d.lat-l.lat)^2+((d.lng-l.lng)*0.8)^2<0.000004
          else lower(regexp_replace(d.place,'[[:space:]]','','g'))=l.name end)))
    order by urgent desc,d.pinned desc,d.created_at desc,d.id limit 31 offset coalesce((p_data->>'offset')::int,0)
  )
  select coalesce(jsonb_agg(to_jsonb(f)-'urgent' order by f.urgent desc,f.pinned desc,f.created_at desc,f.id),'[]') from (
    select d.*,(select count(*) from cockpit.discussion_comments c where c.org=p_org and c.post=d.id) replies,m.*
    from matches d cross join lateral (
      select count(*) filter(where kind='help') helpful,count(*) filter(where kind='valid') verified,
        count(*) filter(where kind='help' and actor=p_actor)>0 liked,
        count(*) filter(where kind='save' and actor=p_actor)>0 saved,
        count(*) filter(where kind='flag' and actor=p_actor)>0 flagged,
        count(*) filter(where kind='valid' and actor=p_actor)>0 confirmed
      from cockpit.discussion_marks where org=p_org and post=d.id
    ) m
  ) f
$$;
revoke all on function cockpit.discussion_today(text,uuid,jsonb) from public,anon,authenticated;
grant execute on function cockpit.discussion_today(text,uuid,jsonb) to service_role;
notify pgrst,'reload schema';
