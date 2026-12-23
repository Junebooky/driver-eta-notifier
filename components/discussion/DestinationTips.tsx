import {useEffect,useState} from 'react';
import {ChevronRight,MapPin} from 'lucide-react';
import {isDestinationTip,type Place,type Post} from '@/utils/discussion';

export function DestinationTips({driver,targets,open,onPreview}:{onPreview:(id:string)=>void;driver:string;targets:Place[];open:()=>void}){
  const [posts,setPosts]=useState<Post[]>([]);
  const itinerary=JSON.stringify(targets);
  useEffect(()=>{
    let current:AbortController|undefined;
    async function load(){
      if(document.hidden)return;
      current?.abort();
      const controller=current=new AbortController();
      try{
        const response=await fetch('/api/discussion',{method:'POST',signal:controller.signal,
          headers:{'Content-Type':'application/json'},
          body:JSON.stringify({actor:driver,action:'today',filter:'destination',places:JSON.parse(itinerary),preview:true})});
        const result=await response.json();
        if(!controller.signal.aborted)setPosts(response.ok&&result.actor===driver?result.data:[]);
      }catch{if(!controller.signal.aborted)setPosts([]);}
    }
    const delay=setTimeout(load,300);
    const timer=setInterval(load,60000);
    document.addEventListener('visibilitychange',load);
    return ()=>{current?.abort();clearTimeout(delay);clearInterval(timer);document.removeEventListener('visibilitychange',load);};
  },[driver,itinerary]);
  const post=posts.find(p=>isDestinationTip(p,targets));
  useEffect(()=>{
    onPreview(post?.id||'');
    return ()=>onPreview('');
  },[onPreview,post?.id]);
  useEffect(()=>{
    if(!post?.expires)return;
    const timer=setTimeout(()=>setPosts(rows=>rows.filter(p=>p.id!==post.id)),Math.max(0,Date.parse(post.expires)-Date.now()));
    return ()=>clearTimeout(timer);
  },[post]);
  if(!post)return null;
  return <button type="button" onClick={open} className="flex w-full items-center gap-3 rounded-2xl bg-white px-3.5 py-3 text-left shadow-[0_3px_14px_#0f172a0d]">
    <MapPin size={18} className="shrink-0 text-[#1E60F3]"/>
    <span className="min-w-0 flex-1">
      <span className="flex items-center gap-2 text-xs">
        <strong className="shrink-0 text-[#1E60F3]">목적지 팁</strong>
        <strong className="truncate text-slate-800">{targets[1]?.name||post.place}</strong>
        <span className="ml-auto shrink-0 text-slate-500">{post.category} · {new Date(post.created_at).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false})}</span>
      </span>
      <span className="mt-1 line-clamp-2 break-words text-sm text-slate-700">{post.title||post.body}</span>
    </span>
    <ChevronRight size={16} className="shrink-0 text-slate-400"/>
  </button>;
}
