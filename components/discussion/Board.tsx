'use client';

import {useEffect,useRef,useState} from 'react';
import {Bookmark,ChevronLeft,ChevronRight,MapPin,MessageCircle,MoreHorizontal,PenLine,RefreshCw,Search,ThumbsUp} from 'lucide-react';
import {tipCategories,isDestinationTip,replyCount,categories,closed,relevant,type Place,type Post,type Reply} from '@/utils/discussion';
import {ReplyForm,ReplyPhoto} from './ReplyPhoto';
import {Composer} from './Composer';
import {PlaceMap} from './PlaceMap';

const api='/api/discussion';
const stamp=(date:string)=>new Date(date).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false});
async function request(path:string,body?:object){
  const res=await fetch(api+path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'});
  const value=await res.json();
  if(!res.ok||!value.ok)throw Error(value.error||'연결을 확인해 주세요.');
  return value;
}
const problem=(e:unknown)=>e instanceof Error&&/[가-힣]/.test(e.message)?e.message:'연결을 확인한 뒤 다시 시도해 주세요.';
const chip='shrink-0 rounded-full px-3 py-2 text-[13px] font-semibold ';
const selected='bg-[#EDF3FF] text-[#1E60F3]';
const plain='bg-slate-50 text-slate-600';

function ReplyAvatar({r}:{r:Reply}){
  const [failed,setFailed]=useState(false);
  return <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-full bg-slate-200 text-sm font-semibold text-slate-600">
    {!failed&&r.portrait&&r.version?
      <img alt="" loading="lazy" className="size-full object-cover" src={api+'?id='+r.portrait+'&avatar='+r.version} onError={()=>setFailed(true)}/>:
      r.official?'본사':r.author_name.trim().slice(0,1)||'기사'}
  </span>;
}

export function Board({targets=[],places=[],driver,promote,initialFilter=''}:{
  targets?:Place[];places?:Place[];driver?:string;promote?:(p:Post)=>void;initialFilter?:string
}){
  const [rows,setRows]=useState<Post[]>([]);
  const [actor,setActor]=useState('');
  const [category,setCategory]=useState('');
  const [filter,setFilter]=useState(initialFilter);
  const [query,setQuery]=useState('');
  const [offset,setOffset]=useState(0);
  const [revision,setRevision]=useState(0);
  const [busy,setBusy]=useState(false);
  const [loaded,setLoaded]=useState(false);
  const [message,setMessage]=useState('');
  const [editor,setEditor]=useState<Post|null|undefined>();
  const [menu,setMenu]=useState('');
  const [thread,setThread]=useState('');
  const [parent,setParent]=useState('');
  const [mention,setMention]=useState('');
  const [people,setPeople]=useState<{id:string;name:string}[]>([]);
  const [picker,setPicker]=useState(false);
  function clearTargets(){setParent('');setMention('');setPicker(false);}
  function focusReply(){
    replyBox.current?.querySelector<HTMLInputElement>('input:not([type="file"])')?.focus({preventScroll:true});
    replyBox.current?.scrollIntoView({block:'center'});
  }
  const pendingJump=useRef('');
  const replyBox=useRef<HTMLDivElement>(null);
  const [replies,setReplies]=useState<Reply[]>([]);
  const [counts,setCounts]=useState<Record<string,number>>({});
  const sequence=useRef(0);
  const total=replyCount(counts);
  const [focus,setFocus]=useState('');
  const root=useRef<HTMLDivElement>(null);
  const lock=useRef(false);
  const hq=!!promote;
  const destination=filter==='destination';
  const itinerary=destination?JSON.stringify(targets):filter==='today'?JSON.stringify(places):'';
  const filters=[['','전체 글'],...(targets.length?[['destination','목적지 팁']]:[]),['inbox','받은 댓글'+(total?' '+total:'')],...(hq?[['flags','신고함']]:[['today','오늘 일정']]),['map','지도'],['notice','공지'],['saved','저장'],['mine','내 글'],['archive','종료']];
  const refresh=()=>setRevision(r=>r+1);
  useEffect(()=>{
    if(editor!==undefined)return;
    const poll=()=>{if(!document.hidden)refresh();};
    const timer=setInterval(poll,45000);
    document.addEventListener('visibilitychange',poll);
    return ()=>{clearInterval(timer);document.removeEventListener('visibilitychange',poll);};
  },[editor]);
  useEffect(()=>{
    let live=true;
    const timer=setTimeout(async()=>{
      try{
        const order=++sequence.current;
        const params=new URLSearchParams({filter,category,q:query.trim(),offset:String(offset)});
        const r=itinerary?await request('',{action:'today',filter,actor:driver,places:JSON.parse(itinerary),category,q:query.trim(),offset})
          :await request('?'+params);
        if(!live)return;
        if(r.hq!==hq||(!hq&&r.actor!==driver))throw Error('로그인 계정을 확인해 주세요.');
        if(r.unread&&order===sequence.current)setCounts(r.unread);
        setActor(r.actor);setRows(r.data);
        if(driver&&!filter&&!query&&!category&&!offset){
          try{localStorage.setItem('discussion-seen:'+driver,String(Date.now()));}catch{}
        }
      }catch(e){if(live){setRows([]);setActor('');setMessage(problem(e));}}
      finally{if(live)setLoaded(true);}
    },query?250:0);
    return ()=>{live=false;clearTimeout(timer);};
  },[revision,filter,category,query,offset,hq,driver,itinerary]);
  useEffect(()=>{
    if(!thread)return;
    let live=true;
    void request('?id='+thread).then(r=>{
      if(!live||r.actor!==actor)return;
      if(!r.data.length)pendingJump.current='';
      setReplies(r.data);
    })
      .catch(e=>{if(live)setMessage(problem(e));});
    return ()=>{live=false;};
  },[thread,revision,actor]);
  // Jump once on explicit open. Polls and read receipts must preserve scroll position.
  useEffect(()=>{
    if(!thread||pendingJump.current!==thread||!replies.length)return;
    pendingJump.current='';
    root.current?.querySelector<HTMLElement>('[data-unread]')?.scrollIntoView({block:'center'});
  },[thread,replies]);
  useEffect(()=>{
    if(!thread||!actor||editor!==undefined)return;
    let live=true;
    const visible=new Set<string>();
    let timer:number;
    const observer=new IntersectionObserver(entries=>{
      for(const e of entries){
        const id=(e.target as HTMLElement).dataset.unread!;
        if(e.isIntersecting&&e.intersectionRatio>=0.25)visible.add(id);
        else visible.delete(id);
      }
      clearTimeout(timer);
      timer=window.setTimeout(async()=>{
        if(!live||document.hidden||!visible.size)return;
        const ids=Array.from(visible).slice(0,300);
        visible.clear();
        const order=++sequence.current;
        try{
          const r=await request('',{action:'seen',actor,id:thread,ids});
          if(live&&r.actor===actor&&order===sequence.current)setCounts(r.unread);
        }catch(e){if(live)setMessage(problem(e));}
      },350);
    },{threshold:0.25});
    root.current?.querySelectorAll('[data-unread]').forEach(el=>observer.observe(el));
    return ()=>{live=false;observer.disconnect();clearTimeout(timer);};
  },[thread,actor,replies,editor]);
  function reset(page=0){
    clearTargets();pendingJump.current='';setMenu('');setThread('');setReplies([]);setFocus('');setOffset(page);
    setMessage('');
  }
  async function act(data:Record<string,unknown>,onSaved?:()=>void){
    if(lock.current||!actor)return;
    lock.current=true;setBusy(true);setMessage('');
    try{
      await request('',{...data,actor});
      setMenu('');
      if(data.action==='create'){
        setCategory('');setQuery('');setFilter('');reset();root.current?.scrollIntoView({block:'start'});
      }
      if(data.action==='delete'||data.action==='end')reset();
      if(data.action==='flag'&&data.enabled)setMessage('본사에 검토를 요청했습니다.');
      setEditor(undefined);refresh();onSaved?.();
    }catch(e){setMessage(problem(e));}
    finally{lock.current=false;setBusy(false);}
  }
  const byId=new Map(replies.map(r=>[r.id,r]));
  function quote(id:string){
    const r=byId.get(id);
    return r?r.author_name+' · '+(r.body||'사진'):'삭제된 댓글';
  }
  const firstUnread=replies.find(r=>r.unread)?.id;
  const page=rows.slice(0,30);
  const items=destination?page.filter(p=>isDestinationTip(p,targets)):filter==='today'?page.filter(p=>relevant(p,places)):page;
  return <div ref={root} className="mx-auto w-full max-w-2xl flex-1 scroll-mt-24 space-y-3 p-3.5 text-slate-800">
    <header className="flex items-center justify-between gap-2">
      <div><h1 className="text-xl font-bold tracking-tight">기사 토론</h1><p className="mt-1 text-xs text-slate-500">우리 회사 기사 · 관리자 전용</p></div>
      <button aria-label="토론 새로고침" className="ml-auto p-2 text-slate-500" onClick={()=>{setMessage('');refresh();}}><RefreshCw size={17}/></button>
      <button disabled={!actor} onClick={()=>{setMessage('');setEditor(null);}} className="flex items-center gap-1.5 rounded-xl bg-[#1E60F3] px-3.5 py-3 text-sm font-semibold text-white disabled:opacity-40"><PenLine size={16}/>글쓰기</button>
    </header>
    <label className="flex items-center gap-2 rounded-xl bg-white px-3 py-3 shadow-[0_2px_12px_#0f172a08]">
      <Search size={17} className="text-slate-400"/><input type="search" aria-label="토론 검색" placeholder="장소, 내용, 작성자 검색" maxLength={60} value={query} onChange={e=>{reset();setQuery(e.target.value);}} className="min-w-0 flex-1 text-sm outline-none"/>
    </label>
    <div className="flex gap-4 overflow-x-auto whitespace-nowrap">
      {filters.map(([id,label])=><button key={id} aria-pressed={filter===id} onClick={()=>{if(destination||id==='destination')setCategory('');reset();setFilter(id);}} className={'shrink-0 border-b-2 py-2 text-sm font-semibold '+(filter===id?'border-[#1E60F3] text-[#1E60F3]':'border-transparent text-slate-500')}>{label}</button>)}
    </div>
    <div className="flex gap-1.5 overflow-x-auto pb-1">{['',...(destination?tipCategories:categories)].map(c=><button key={c} aria-pressed={category===c} onClick={()=>{reset();setCategory(c);}} className={chip+(c===category?selected:'bg-white text-slate-500')}>{c||'전체'}</button>)}</div>
    {destination&&<p className="flex items-center gap-1 text-sm font-semibold text-slate-600"><MapPin size={15}/>{targets[0]?.name}</p>}
    {message&&editor===undefined&&<p role="status" className="sticky top-16 z-10 rounded-xl bg-slate-100 p-3 text-sm">{message}</p>}
    {filter==='map' && items.length>0 && <PlaceMap posts={items} choose={setFocus} focus={focus}/>}
    {!items.length&&!message&&<div className="rounded-2xl bg-white px-4 py-12 text-center text-sm text-slate-500">
      <MessageCircle size={28} className="mx-auto mb-3 text-slate-300"/>
      {!loaded?'글을 불러오는 중…':destination&&!category&&!query?'이 목적지에 공유된 팁이 아직 없습니다.':filter==='today'?'오늘 일정에 맞는 현장 정보가 아직 없습니다.':query||category||filter?'조건에 맞는 글이 없습니다.':'첫 글을 남겨 보세요. 주차 위치나 진입 방법도 좋아요.'}
    </div>}
    {items.filter(p=>!focus||!items.some(row=>row.id===focus)||p.id===focus).map(p=>{
      const send=(action:string,enabled=true)=>void act({action,id:p.id,enabled});
      const ended=closed(p);
      const last=p.checked_at||p.updated_at;
      const stale=Date.now()-Date.parse(last)>=30*86400000;
      return <article key={p.id} className="space-y-3 rounded-2xl bg-white p-4 shadow-[0_3px_18px_#0f172a08]">
        <div className="flex items-center gap-2 text-xs text-slate-500">
          <strong className="truncate text-sm text-slate-800">{p.author_name}{!p.official&&!p.author_name.endsWith('기사')&&' 기사'}</strong>
          {p.official&&<span className="text-[#1E60F3]">본사</span>}
          <span className="shrink-0">{stamp(p.created_at)}{p.updated_at!==p.created_at?' · 수정됨':''}</span>
          <button aria-label="게시글 메뉴" className="ml-auto p-1" onClick={()=>setMenu(menu===p.id?'':p.id)}><MoreHorizontal size={19}/></button>
        </div>
        {menu===p.id&&<div className="flex flex-wrap gap-2 rounded-xl bg-slate-50 p-2 text-xs font-semibold [&>button]:p-2">
          {p.mine&&<button onClick={()=>{setMessage('');setEditor(p);}}>수정</button>}
          {(p.mine||hq)&&<button className="text-rose-600" onClick={()=>confirm('댓글과 사진을 포함해 삭제할까요?')&&send('delete')}>삭제</button>}
          {(p.mine||hq)&&!ended&&<button onClick={()=>confirm('종료 목록으로 옮길까요?')&&send('end')}>상황 종료</button>}
          {!p.mine&&!hq&&<button onClick={()=>confirm(p.flagged?'신고를 취소할까요?':'본사에 이 글과 댓글의 검토를 요청할까요?')&&send('flag',!p.flagged)}>{p.flagged?'신고 취소':'신고'}</button>}
          {hq&&!ended&&<button onClick={()=>send('pin',!p.pinned)}>{p.pinned?'고정 해제':'공지 고정'}</button>}
          {hq&&p.flags>0&&<button onClick={()=>send('resolve')}>신고 처리 완료</button>}
          {promote&&<button onClick={()=>promote(p)}>현장 지식으로 검토</button>}
        </div>}
        <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500">
          {p.pinned&&<span className="font-bold text-[#1E60F3]">공지</span>}
          <button onClick={()=>{reset();setCategory(p.category);}} className="rounded-lg bg-slate-100 px-2 py-1">{p.category}</button>
          {p.flags>0&&<span className="text-rose-600">신고 {p.flags}</span>}
          {p.expires&&<span>{ended?'종료됨':stamp(p.expires)+'까지'}</span>}
          {p.place&&<button onClick={()=>{reset();setFilter('');setCategory('');setQuery(p.place.slice(0,60));}} className="flex max-w-full items-center gap-1 text-left"><MapPin size={13} className="shrink-0"/><span className="truncate">{p.place}</span></button>}
        </div>
        {p.title&&<h2 className="break-words font-bold">{p.title}</h2>}
        <p className="whitespace-pre-wrap break-words text-[15px] leading-6">{p.body}</p>
        {p.photo&&<img src={api+'?photo=1&id='+p.id+'&v='+encodeURIComponent(p.updated_at)} loading="lazy" alt="현장 사진" className="max-h-96 w-full rounded-xl object-contain"/>}
        {!ended&&(p.expires||tipCategories.includes(p.category))&&<div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
          <span>{p.checked_at?'현장 확인 ':'등록·수정 '}{stamp(last)}</span>
          {stale&&<strong className="text-amber-700">30일 경과 · 재확인 필요</strong>}
          <button className={chip+(p.confirmed?selected:plain)} disabled={busy}
            onClick={()=>p.confirmed&&!stale?send('valid',false):void act({action:'confirm',id:p.id,version:p.updated_at})}>
            {p.confirmed&&!stale?'확인 취소':stale?'현장 재확인':'아직 유효해요'} {p.verified}</button>
        </div>}
        <div className="flex items-center gap-4 border-t border-slate-100 pt-1 text-[13px] font-medium text-slate-500 [&>button]:flex [&>button]:min-h-10 [&>button]:items-center [&>button]:gap-1.5">
          <button aria-pressed={p.liked} className={p.liked?'text-[#1E60F3]':''} onClick={()=>send('help',!p.liked)}><ThumbsUp size={16}/>도움돼요 {p.helpful}</button>
          <button aria-expanded={thread===p.id} onClick={()=>{
            clearTargets();
            const next=thread===p.id?'':p.id;
            pendingJump.current=counts[p.id]?next:'';
            setReplies([]);
            setThread(next);
          }}><MessageCircle size={16}/>댓글 {p.replies}{!!counts[p.id]&&<span className="text-[#1E60F3]">새 댓글 {counts[p.id]}</span>}</button>
          <button className={'ml-auto '+(p.saved?'text-[#1E60F3]':'')} aria-pressed={p.saved} onClick={()=>send('save',!p.saved)}><Bookmark size={16} fill={p.saved?'currentColor':'none'}/>저장</button>
        </div>
        {thread===p.id&&<div className="space-y-3">
          {replies.map(r=><div data-unread={r.unread?r.id:undefined} className={'flex gap-2.5 rounded-xl p-3 '+(r.unread?'bg-[#F1F6FF]':'bg-slate-50')} key={r.id}>
            <ReplyAvatar key={r.version||'fallback'} r={r}/>
            <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500"><strong className="text-slate-700">{r.author_name} {r.official?'본사':r.author_name.endsWith('기사')?'':'기사'}</strong>{stamp(r.created_at)}{r.unread&&<span className="text-[#1E60F3]">새 댓글</span>}
              <button disabled={busy} className="py-2 font-semibold text-[#1E60F3]" onClick={()=>{setParent(r.id);focusReply();}}>답글</button>
              {(r.mine||hq)&&<button className="ml-auto" onClick={()=>confirm('댓글을 삭제할까요?')&&void act({action:'removeReply',id:p.id,reply:r.id})}>삭제</button>}</div>
            {r.parent_id&&<blockquote className="my-1 truncate border-l-2 border-slate-300 pl-2 text-xs text-slate-500">{quote(r.parent_id)}</blockquote>}
            {r.mention_name&&<strong className="text-sm text-[#1E60F3]">@{r.mention_name}</strong>}
            {r.body&&<p className="mt-1 whitespace-pre-wrap break-words text-sm">{r.body}</p>}
            {r.photo&&<ReplyPhoto id={r.id}/>}
            {r.id===firstUnread&&replies.length>=6&&<button type="button" className="mt-1 min-h-10 text-xs font-semibold text-[#1E60F3]"
              onClick={focusReply}>댓글 쓰기로 이동 ↓</button>}</div>
          </div>)}
          <div ref={replyBox} className="space-y-2">
            {parent&&<button className="flex w-full gap-2 rounded-xl bg-slate-50 p-3 text-xs" aria-label="답글 취소" onClick={()=>setParent('')}>
              <span className="flex-1 truncate text-left">{quote(parent)}에 답글</span>취소</button>}
            <div className="flex items-center gap-2 text-sm text-[#1E60F3]">
              <button className="min-h-10" disabled={busy} onClick={async()=>{
                if(picker){setPicker(false);setMention('');return;}
                try{
                  const r=await request('?people=1');
                  if(r.actor!==actor||!r.data.length)throw Error('멘션할 기사가 없습니다.');
                  setPeople(r.data);setPicker(true);
                }catch(e){setMessage(problem(e));}
              }}>{picker?'멘션 취소':'@ 기사 멘션'}</button>
              {picker&&<select aria-label="멘션할 기사" className="min-w-0 flex-1 rounded-xl bg-slate-50 p-3" value={mention} onChange={e=>setMention(e.target.value)}>
                <option value="">기사 선택</option>
                {people.map((person,i)=><option key={person.id} value={person.id}>{person.name}{people.filter(x=>x.name===person.name).length>1?' ('+(i+1)+')':''}</option>)}
              </select>}
            </div>
            <ReplyForm key={p.id} busy={busy} send={async(body,photo)=>{
            let saved=false;
            await act({action:'reply',id:p.id,body,photo,parent:parent||undefined,mention:mention||undefined},()=>{clearTargets();saved=true;});
            return saved;
          }}/></div>
        </div>}
      </article>;
    })}
    {(offset>0||rows.length>30)&&<div className="flex justify-between text-sm [&>button]:flex [&>button]:p-3 [&>button:disabled]:opacity-30">
      <button disabled={!offset} onClick={()=>{reset(offset-30);root.current?.scrollIntoView();}}><ChevronLeft size={18}/>이전</button>
      <button disabled={rows.length<=30} onClick={()=>{reset(offset+30);root.current?.scrollIntoView();}}>다음<ChevronRight size={18}/></button>
    </div>}
    {editor!==undefined&&<Composer prefill={destination} target={targets[0]} actor={actor} post={editor||undefined} places={places} close={()=>{setEditor(undefined);setMessage('');}} save={act} busy={busy} message={message}/>}
  </div>;
}
