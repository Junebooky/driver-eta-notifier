import {useState} from 'react';
import {project} from '@/utils/logMapCanvas';
import {located} from '@/utils/logMap';
import type {Post} from '@/utils/discussion';

export function PlaceMap({posts,choose,focus,nearby=false}:{posts:Pick<Post,'id'|'place'|'lat'|'lng'>[];nearby?:boolean;choose:(id:string)=>void;focus:string}){
  const [error,setError]=useState(false);
  const pins=posts.filter(p=>located(p)).map(p=>({...project(p as Required<Post>),post:p}));
  if(!pins.length)return null;
  const xs=pins.map(p=>p.x),ys=pins.map(p=>p.y);
  const l=Math.min(...xs),r=Math.max(...xs),t=Math.min(...ys),b=Math.max(...ys);
  const z=Math.min(15,Math.floor(Math.log2(Math.min(306/(r-l),182/(b-t))/256)));
  const size=256*2**z, x0=(l+r)/2*size-180,y0=(t+b)/2*size-114;
  const tiles=[];
  for(let i=Math.floor(x0/256);i*256<x0+360;i++)
    for(let j=Math.floor(y0/256);j*256<y0+240;j++)
      tiles.push(<img alt="" key={i+'-'+j} onError={()=>setError(true)}
        className="absolute max-w-none" src={'https://tile.openstreetmap.org/'+z+'/'+i+'/'+j+'.png'}
        style={{left:(i*256-x0)/3.6+'%',top:(j*256-y0)/2.4+'%',width:256/3.6+'%',height:256/2.4+'%'}}/>);
  return <div className="space-y-2">
    <div className="relative aspect-[3/2] overflow-hidden rounded-2xl bg-slate-100">
      {tiles}
      {pins.map(({x,y,post},i)=><button key={post.id} aria-label={post.place+(nearby?' 위치 보기':' 글 보기')}
        style={{left:(x*size-x0)/3.6+'%',top:(y*size-y0)/2.4+'%'}}
        className={'absolute size-8 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white text-xs font-bold text-white shadow '+(focus===post.id?'z-10 bg-[#1E60F3]':'bg-slate-700')}
        onClick={()=>choose(focus===post.id?'':post.id)}>{nearby&&i===0?'◎':nearby?i:i+1}</button>)}
      <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" className="absolute bottom-0 right-0 bg-white/95 px-1 text-[10px]">© OpenStreetMap contributors</a>
    </div>
    <p className="text-xs text-slate-500">{error?'배경 지도 연결 실패 · ':''}현재 목록의 대략적인 위치입니다.</p>
    <div className="flex gap-1 overflow-x-auto">{pins.map(({post:p},i)=><button key={p.id} onClick={()=>choose(focus===p.id?'':p.id)}
      className={'shrink-0 rounded-xl px-3 py-2 text-xs '+(focus===p.id?'bg-blue-100 text-blue-700':'bg-white')}>{nearby&&i===0?'◎':nearby?i:i+1} · {p.place}</button>)}</div>
  </div>;
}
