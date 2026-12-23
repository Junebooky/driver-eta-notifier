import {useEffect,useState} from 'react';
import {MessageCircle} from 'lucide-react';
import {closed,relevant,type Post,type Place} from '@/utils/discussion';
export function TodayNotice({driver,places,open,notify}:{notify:(on:boolean)=>void;driver:string;places:Place[];open:(filter:string)=>void}){
  const [posts,setPosts]=useState<Post[]>([]);
  const itinerary=JSON.stringify(places);
  useEffect(()=>{
    let live=true;
    async function load(){
      if(document.hidden)return;
      try{
        const res=await fetch('/api/discussion',{method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({actor:driver,action:'today',filter:'home',places:JSON.parse(itinerary)})});
        const data=await res.json();
        if(!live)return;
        const rows:Post[]=res.ok&&data.actor===driver?data.data:[];
        setPosts(rows);
        let seen=0;
        try{seen=Number(localStorage.getItem('discussion-seen:'+driver));}catch{}
        notify(rows.some(p=>!p.mine && Date.parse(p.created_at)>seen));
      }catch{if(live)setPosts([]);}
    }
    void load();
    const timer=setInterval(load,60000);
    document.addEventListener('visibilitychange',load);
    return ()=>{live=false;clearInterval(timer);document.removeEventListener('visibilitychange',load);};
  },[driver,itinerary,notify]);
  const hit=posts.find(p=>relevant(p,places));
  const post=hit||posts.find(p=>p.pinned&&!closed(p));
  if(!post)return null;
  return <button className="flex w-full items-center gap-3 rounded-2xl bg-white p-4 text-left text-sm" onClick={()=>open(hit?'today':'notice')}>
    <MessageCircle size={18} className="shrink-0 text-[#1E60F3]"/>
    <span className="min-w-0"><strong className="block truncate">{hit?'오늘 일정 · '+post.place:'토론 공지'}</strong>
      <span className="mt-1 block truncate text-slate-500">{post.title||post.body}</span></span>
  </button>;
}
