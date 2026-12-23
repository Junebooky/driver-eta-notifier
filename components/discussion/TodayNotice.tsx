import {useEffect,useState} from 'react';
import {MessageCircle} from 'lucide-react';
import {replyCount,closed,relevant,type Post,type Place} from '@/utils/discussion';
export function TodayNotice({driver,places,open,notify,previewId}:{previewId?:string;notify:(on:boolean)=>void;driver:string;places:Place[];open:(filter:string)=>void}){
  const [posts,setPosts]=useState<Post[]>([]);
  const [count,setCount]=useState(0);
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
        const total=res.ok&&data.actor===driver?replyCount(data.unread):0;
        setCount(total);
        notify(total>0||rows.some(p=>!p.mine && Date.parse(p.created_at)>seen));
      }catch{if(live)setPosts([]);}
    }
    void load();
    const timer=setInterval(load,60000);
    document.addEventListener('visibilitychange',load);
    return ()=>{live=false;clearInterval(timer);document.removeEventListener('visibilitychange',load);};
  },[driver,itinerary,notify]);
  const hit=posts.find(p=>p.id!==previewId&&relevant(p,places));
  const post=hit||posts.find(p=>p.id!==previewId&&p.pinned&&!closed(p));
  return <>
    {count>0&&<button onClick={()=>open('inbox')} className="flex w-full items-center gap-3 rounded-2xl bg-white p-4 text-sm font-semibold">
      <MessageCircle size={18} className="text-[#1E60F3]"/>내 글에 새 댓글 {count}개
      <span className="ml-auto text-xs text-slate-500">받은 댓글 보기</span>
    </button>}
    {post&&<button className="flex w-full items-center gap-3 rounded-2xl bg-white p-4 text-left text-sm" onClick={()=>open(hit?'today':'notice')}>
    <MessageCircle size={18} className="shrink-0 text-[#1E60F3]"/>
    <span className="min-w-0"><strong className="block truncate">{hit?'오늘 일정 · '+post.place:'토론 공지'}</strong>
      <span className="mt-1 block truncate text-slate-500">{post.title||post.body}</span></span>
  </button>}</>;
}
