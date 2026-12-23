create table cockpit.discussions (
  id uuid primary key default gen_random_uuid(),
  org text not null, author uuid not null, author_name text not null, official boolean not null,
  category text not null, title text not null check(length(title)<=80),
  body text not null check(length(body) between 1 and 1500),
  place text not null default '', lat numeric, lng numeric,
  photo bytea check(octet_length(photo)<=220000),
  pinned boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  expires timestamptz, unique(org,id)
);
create index discussion_feed on cockpit.discussions(org,pinned desc,created_at desc);
create table cockpit.discussion_comments (
  id uuid primary key default gen_random_uuid(), org text not null, post uuid not null,
  author uuid not null, author_name text not null, official boolean not null,
  body text not null check(length(body) between 1 and 500),
  created_at timestamptz not null default now(),
  foreign key(org,post) references cockpit.discussions(org,id) on delete cascade
);
create index discussion_thread on cockpit.discussion_comments(org,post,created_at);
create table cockpit.discussion_marks (
  org text not null, post uuid not null, actor uuid not null,
  kind text not null check(kind in ('help','save','flag','valid')),
  primary key(org,post,actor,kind),
  foreign key(org,post) references cockpit.discussions(org,id) on delete cascade
);
alter table cockpit.discussions enable row level security;
alter table cockpit.discussion_comments enable row level security;
alter table cockpit.discussion_marks enable row level security;
revoke all on cockpit.discussions,cockpit.discussion_comments,cockpit.discussion_marks from public,anon,authenticated;
grant select,insert,update,delete on cockpit.discussions,cockpit.discussion_comments,cockpit.discussion_marks to service_role;

-- Identity arguments are derived from the verified server session only.
create function cockpit.discussion_board(p_org text,p_actor uuid,p_name text,p_hq boolean,p_action text,p_data jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  row_post cockpit.discussions;
  target uuid := (p_data->>'id')::uuid;
  enabled boolean := coalesce((p_data->>'enabled')::boolean,false);
  ttl int := (p_data->>'hours')::int;
  until_at timestamptz := case when ttl>0 then now()+ttl*interval '1 hour' end;
  result jsonb;
begin
  if p_actor is null or p_org is null or p_hq is null then raise insufficient_privilege; end if;
  if p_action='list' then
    select coalesce(jsonb_agg(to_jsonb(f) order by f.pinned desc,f.created_at desc,f.id),'[]') into result from (
      select d.id,d.author_name,d.official,d.category,d.title,d.body,d.place,d.lat,d.lng,
        d.photo is not null as photo,d.pinned,d.created_at,d.updated_at,d.expires,d.author=p_actor as mine,
        (select count(*) from cockpit.discussion_comments c where c.org=p_org and c.post=d.id) as replies,
        m.helpful,m.liked,m.saved,m.flagged,m.verified,m.confirmed,case when p_hq then m.flags else 0 end as flags
      from cockpit.discussions d cross join lateral (
        select count(*) filter(where kind='help') helpful,count(*) filter(where kind='flag') flags,
          count(*) filter(where kind='valid') verified,
          count(*) filter(where kind='help' and actor=p_actor)>0 liked,
          count(*) filter(where kind='save' and actor=p_actor)>0 saved,
          count(*) filter(where kind='flag' and actor=p_actor)>0 flagged,
          count(*) filter(where kind='valid' and actor=p_actor)>0 confirmed
        from cockpit.discussion_marks where org=p_org and post=d.id
      ) m where d.org=p_org
        and (coalesce(p_data->>'category','')='' or d.category=p_data->>'category')
        and (coalesce(p_data->>'q','')='' or strpos(lower(d.place||' '||d.title||' '||d.body||' '||d.author_name),lower(p_data->>'q'))>0)
        and case p_data->>'filter'
          when 'saved' then m.saved when 'mine' then d.author=p_actor
          when 'flags' then p_hq and m.flags>0
          when 'notice' then d.pinned
          when 'map' then d.lat is not null and (d.expires is null or d.expires>now())
          when 'archive' then d.expires<=now()
          else d.expires is null or d.expires>now() end
      order by d.pinned desc,d.created_at desc,d.id limit 31 offset coalesce((p_data->>'offset')::int,0)
    ) f;
    return result;
  end if;
  if p_action='create' then
    perform pg_advisory_xact_lock(hashtext(p_org),hashtext(p_actor::text));
    if (select count(*) from cockpit.discussions where org=p_org and author=p_actor and created_at>now()-interval '1 minute')>=6
      then return '{"error":"잠시 후 다시 등록해 주세요."}'; end if;
    insert into cockpit.discussions(org,author,author_name,official,category,title,body,place,lat,lng,photo,expires)
    values(p_org,p_actor,p_name,p_hq,p_data->>'category',p_data->>'title',p_data->>'body',p_data->>'place',
      (p_data->>'lat')::numeric,(p_data->>'lng')::numeric,decode(p_data->>'photo','base64'),until_at)
    returning id into target;
    return jsonb_build_object('id',target);
  end if;
  select * into row_post from cockpit.discussions where org=p_org and id=target for update;
  if not found then return '{"error":"게시글을 찾을 수 없습니다."}'; end if;
  if p_action='comments' then
    select coalesce(jsonb_agg(to_jsonb(c) order by c.created_at),'[]') into result from (
      select id,body,author_name,official,created_at,author=p_actor as mine
      from cockpit.discussion_comments where org=p_org and post=target
    ) c;
    return result;
  elsif p_action='reply' then
    if (select count(*) from cockpit.discussion_comments where org=p_org and post=target)>=300
      then return '{"error":"댓글은 글당 300개까지 등록할 수 있습니다."}'; end if;
    insert into cockpit.discussion_comments(org,post,author,author_name,official,body)
      values(p_org,target,p_actor,p_name,p_hq,p_data->>'body');
  elsif p_action='removeReply' then
    delete from cockpit.discussion_comments where org=p_org and post=target and id=(p_data->>'reply')::uuid and (author=p_actor or p_hq);
    if not found then raise insufficient_privilege; end if;
  elsif p_action in ('help','save','flag','valid') then
    if enabled then
      insert into cockpit.discussion_marks values(p_org,target,p_actor,p_action) on conflict do nothing;
    else
      delete from cockpit.discussion_marks where org=p_org and post=target and actor=p_actor and kind=p_action;
    end if;
  elsif p_action='pin' and p_hq then
    update cockpit.discussions set pinned=enabled where org=p_org and id=target;
  elsif p_action='resolve' and p_hq then
    delete from cockpit.discussion_marks where org=p_org and post=target and kind='flag';
  elsif p_action='delete' and (p_hq or row_post.author=p_actor) then
    delete from cockpit.discussions where org=p_org and id=target;
  elsif p_action='end' and (p_hq or row_post.author=p_actor) then
    update cockpit.discussions set expires=now(),pinned=false where org=p_org and id=target;
  elsif p_action='edit' and row_post.author=p_actor then
    update cockpit.discussions set title=p_data->>'title',body=p_data->>'body',updated_at=now(),
      category=p_data->>'category',place=p_data->>'place',lat=(p_data->>'lat')::numeric,lng=(p_data->>'lng')::numeric,
      photo=case when p_data ? 'photo' then decode(p_data->>'photo','base64') else photo end,
      expires=case when ttl is null then expires else until_at end
      where org=p_org and id=target and updated_at=(p_data->>'version')::timestamptz;
    if not found then return '{"error":"다른 화면에서 수정했습니다. 새로고침해 주세요."}'; end if;
    delete from cockpit.discussion_marks where org=p_org and post=target and kind='valid';
  else raise insufficient_privilege;
  end if;
  return '{"ok":true}';
end $$;
revoke all on function cockpit.discussion_board(text,uuid,text,boolean,text,jsonb) from public,anon,authenticated;
grant execute on function cockpit.discussion_board(text,uuid,text,boolean,text,jsonb) to service_role;
notify pgrst,'reload schema';
