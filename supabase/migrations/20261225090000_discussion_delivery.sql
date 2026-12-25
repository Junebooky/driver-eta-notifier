alter table cockpit.discussion_comments
 add column parent_id uuid,
 add column mention_name text,
 add column targets uuid[] not null default '{}',
 add column read_by uuid[] not null default '{}';
alter table cockpit.discussion_marks add column checked_at timestamptz;
alter table cockpit.discussion_marks alter column checked_at set default now();

create function cockpit.discussion_send(p_org text,p_actor uuid,p_name text,p_hq boolean,p_action text,p_data jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 t uuid:=(p_data->>'id')::uuid;
 parent uuid:=(p_data->>'parent')::uuid;
 mentioned uuid:=(p_data->>'mention')::uuid;
 owner_id uuid; recipient uuid; label text; extra uuid[]; destinations uuid[];
 image bytea:=decode(p_data->>'photo','base64');
 caption text:=nullif(btrim(p_data->>'body'),'');
begin
 if p_actor is null or p_org is null or p_hq is null or p_action is distinct from 'reply'
   or (caption is null and image is null) then raise insufficient_privilege; end if;
 select author into owner_id from cockpit.discussions where org=p_org and id=t for update;
 if not found then return '{"error":"게시글을 찾을 수 없습니다."}';end if;
 if parent is not null then
  select author into recipient from cockpit.discussion_comments where org=p_org and post=t and id=parent;
  if not found then return '{"error":"원 댓글이 삭제됐습니다. 답글 대상을 다시 선택해 주세요."}';end if;
 end if;
 if mentioned is not null then
  select driver_name into label from cockpit.drivers where p_org='vip_limousine_korea' and id=mentioned and id<>p_actor
   and coalesce(driver_meta->>'status','')<>'inactive' and nullif(btrim(driver_name),'') is not null;
  if not found then return '{"error":"멘션할 기사를 다시 선택해 주세요."}';end if;
 end if;
 if (select count(*) from cockpit.discussion_comments where org=p_org and post=t)>=300
 then return '{"error":"댓글은 글당 300개까지 등록할 수 있습니다."}';end if;
 select coalesce(array_agg(distinct x),'{}'),coalesce(array_agg(distinct x) filter(where x<>owner_id),'{}')
 into destinations,extra from unnest(array[owner_id,recipient,mentioned]) x where x<>p_actor;
 insert into cockpit.discussion_comments(org,post,author,author_name,official,body,photo,parent_id,mention_name,targets)
 values(p_org,t,p_actor,p_name,p_hq,coalesce(caption,'사진'),image,parent,label,extra);
 return jsonb_build_object('ok',true,'destinations',destinations);
end $$;
revoke all on function cockpit.discussion_send(text,uuid,text,boolean,text,jsonb) from public,anon,authenticated;
grant execute on function cockpit.discussion_send(text,uuid,text,boolean,text,jsonb) to service_role;

create or replace function cockpit.discussion_replies(p_org text,p_actor uuid,p_action text,p_data jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  target uuid := (p_data->>'id')::uuid;
  result jsonb;
begin
  if p_org is null or p_actor is null then raise insufficient_privilege; end if;
  if p_action='freshness' then
    select coalesce(jsonb_object_agg(post,latest),'{}') into result from (
      select post,max(checked_at) latest from cockpit.discussion_marks where org=p_org and kind='valid'
      and post in (select value::uuid from jsonb_array_elements_text(p_data->'ids')) group by post
    ) v;
    return result;
  elsif p_action='confirm' then
    perform 1 from cockpit.discussions where org=p_org and id=target and updated_at=(p_data->>'version')::timestamptz
     and (expires is null or expires>now()) for update;
    if not found then return '{"error":"정보가 변경되었거나 종료됐습니다. 새로고침해 주세요."}';end if;
    insert into cockpit.discussion_marks(org,post,actor,kind) values(p_org,target,p_actor,'valid')
     on conflict(org,post,actor,kind) do update set checked_at=now();
    return '{"ok":true}';
  end if;
  if p_action='people' then
    if p_org<>'vip_limousine_korea' then return '[]'; end if;
    select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',driver_name) order by driver_name,id),'[]') into result
      from cockpit.drivers where id<>p_actor and coalesce(driver_meta->>'status','')<>'inactive'
      and nullif(btrim(driver_name),'') is not null;
    return result;
  elsif p_action='avatar' then
    -- Only resolve the active portrait behind a real comment. Never accept a driver ID or file path.
    select jsonb_build_object('path',a.file_path,'driver',a.driver_id) into result
    from cockpit.discussion_comments c
    join cockpit.driver_profile_assets a on a.organization_id=c.org and a.driver_id=c.author and a.status='active'
    join cockpit.drivers v on v.id=a.driver_id
    where c.org=p_org and c.id=target and not c.official and coalesce(v.driver_meta->>'status','')<>'inactive'
      and a.id=(p_data->>'version')::uuid;
    return result;
  elsif p_action='comments' then
    select coalesce(jsonb_agg(to_jsonb(r) order by r.created_at,r.id),'[]') into result from (
      select c.id,c.body,c.photo is not null as photo,c.author_name,c.official,c.created_at,c.author=p_actor as mine,
        c.author<>p_actor and ((d.author=p_actor and c.owner_seen_at is null) or (p_actor=any(c.targets) and not p_actor=any(c.read_by))) as unread,
        c.parent_id,c.mention_name,
        case when a.id is not null then first_value(c.id) over(partition by a.id order by c.created_at,c.id) end as portrait,
        a.id as version
      from cockpit.discussion_comments c
      join cockpit.discussions d on d.org=c.org and d.id=c.post
      left join cockpit.drivers v on v.id=c.author and not c.official and coalesce(v.driver_meta->>'status','')<>'inactive'
      left join cockpit.driver_profile_assets a on a.organization_id=c.org and a.driver_id=v.id and a.status='active'
      where c.org=p_org and c.post=target
    ) r;
    return result;
  elsif p_action='seen' then
    update cockpit.discussion_comments c set owner_seen_at=case when d.author=p_actor then now() else c.owner_seen_at end,
      read_by=case when p_actor=any(c.targets) and not p_actor=any(c.read_by) then array_append(c.read_by,p_actor) else c.read_by end
      from cockpit.discussions d where d.org=p_org and d.id=target
      and c.org=d.org and c.post=d.id and c.author<>p_actor and (d.author=p_actor or p_actor=any(c.targets))
      and c.id in (select value::uuid from jsonb_array_elements_text(p_data->'ids'));
  elsif p_action='inbox' then
    -- Keep read threads accessible and stable while replying, including ended alerts.
    select coalesce(jsonb_agg(to_jsonb(f) order by f.latest desc,f.id),'[]') into result from (
      select d.id,d.author_name,d.official,d.title,d.body,d.place,d.lat,d.lng,d.category,
        d.created_at,d.updated_at,d.pinned,d.expires,d.photo is not null as photo,d.author=p_actor as mine,
        c.latest,c.replies,c.unread,m.helpful,m.liked,m.saved,m.confirmed,m.verified
      from cockpit.discussions d
      cross join lateral (
        select max(created_at) filter(where author<>p_actor and (d.author=p_actor or p_actor=any(targets))) latest,count(*) replies,
          count(*) filter(where author<>p_actor and ((d.author=p_actor and owner_seen_at is null) or (p_actor=any(targets) and not p_actor=any(read_by)))) unread
        from cockpit.discussion_comments where org=p_org and post=d.id
      ) c
      cross join lateral (
        select count(*) filter(where kind='help') helpful,count(*) filter(where kind='valid') verified,
          count(*) filter(where actor=p_actor and kind='help')>0 liked,
          count(*) filter(where actor=p_actor and kind='save')>0 saved,
          count(*) filter(where actor=p_actor and kind='valid')>0 confirmed
        from cockpit.discussion_marks where org=p_org and post=d.id
      ) m
      where d.org=p_org and c.latest is not null
        and (coalesce(p_data->>'category','')='' or d.category=p_data->>'category')
        and (coalesce(p_data->>'q','')='' or strpos(lower(d.place||' '||d.title||' '||d.body||' '||d.author_name),lower(p_data->>'q'))>0)
      order by c.latest desc,d.id limit 31 offset coalesce((p_data->>'offset')::int,0)
    ) f;
    return result;
  elsif p_action<>'counts' then raise insufficient_privilege;
  end if;
  select coalesce(jsonb_object_agg(post,n),'{}') into result from (
    select c.post,count(*) n from cockpit.discussion_comments c
    join cockpit.discussions d on d.org=c.org and d.id=c.post
    where d.org=p_org and c.author<>p_actor and ((d.author=p_actor and c.owner_seen_at is null) or (p_actor=any(c.targets) and not p_actor=any(c.read_by)))
    group by c.post
  ) counts;
  return result;
end $$;
revoke all on function cockpit.discussion_replies(text,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function cockpit.discussion_replies(text,uuid,text,jsonb) to service_role;

notify pgrst,'reload schema';
