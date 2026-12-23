'use client';
import {useEffect,useRef,useState} from 'react';
import {DraftTools} from './DraftTools';
import {Camera, MapPin, X} from 'lucide-react';
import {categories,type Place,type Post} from '@/utils/discussion';
import {searchTmapPoisClient} from '@/lib/places/tmapSearchEngine';
import {compressImageFileToDataUrl} from '@/utils/driverConvenience';

const shortcuts=['진입 통제','차량 정체','주차 가능','주차 불가','픽업 위치'];
const input='w-full rounded-xl bg-slate-50 px-3 py-3 text-sm text-slate-800 outline-[#1E60F3]';
export function Composer({actor,post,target,places,close,save,busy,message}:{
  target?:Place;actor:string;post?:Post;places:Place[];close:()=>void;save:(data:Record<string,unknown>)=>void;busy:boolean;message:string
}){
  const ref=useRef<HTMLDialogElement>(null);
  const [body,setBody]=useState(post?.body||'');
  const [title,setTitle]=useState(post?.title||'');
  const [category,setCategory]=useState(post?.category||categories[0]);
  const [hours,setHours]=useState(post?-1:3);
  const [place,setPlace]=useState<Place>({name:post?.place||'',lat:post?.lat,lng:post?.lng});
  const [options,setOptions]=useState<(Place & {address?:string})[]>([]);
  const [photo,setPhoto]=useState<string|null>();
  const [processing,setProcessing]=useState(false);
  const [error,setError]=useState('');
  const preview=photo===undefined && post?.photo?'/api/discussion?photo=1&id='+post.id:photo;
  useEffect(()=>{
    const dialog=ref.current!;
    dialog.showModal();
    return ()=>dialog.close();
  },[]);
  useEffect(()=>{
    setOptions([]);
    if(place.lat||place.name.trim().length<2)return;
    let active=true;
    const timer=setTimeout(()=>void searchTmapPoisClient(place.name.trim()).then(rows=>{
      if(active)setOptions(rows.slice(0,4));
    }).catch(()=>{}),450);
    return ()=>{active=false;clearTimeout(timer);};
  },[place]);
  return <dialog ref={ref} onCancel={e=>{e.preventDefault();if(!busy)close();}} aria-label="토론 글쓰기"
    className="m-auto max-h-[92dvh] w-[94vw] max-w-md rounded-3xl bg-white text-slate-800 backdrop:bg-slate-900/40">
    <form className="space-y-3 p-5" onSubmit={e=>{
      e.preventDefault();
      if(!processing&&!busy)save({action:post?'edit':'create',id:post?.id,version:post?.updated_at,
        category,title,body,place:place.name,lat:place.lat,lng:place.lng,hours:hours<0?undefined:hours,photo});
    }}>
      <div className="flex items-center justify-between"><h2 className="text-lg font-bold">{post?'글 수정':'토론 글쓰기'}</h2>
        <button type="button" disabled={busy} aria-label="글쓰기 닫기" onClick={close} className="p-2"><X size={20}/></button></div>
      <p className="text-xs leading-5 text-slate-500">같은 회사 기사와 관리자가 실명으로 공유합니다. 고객명·얼굴·연락처·차량번호가 담긴 글이나 사진은 올리지 마세요.</p>
      <div className="flex gap-2">
        <select className={input} aria-label="글 분류" value={category} onChange={e=>{setCategory(e.target.value);setHours(e.target.value==='실시간'?3:0);}}>
          {categories.map(c=><option key={c}>{c}</option>)}
        </select>
        <select className={input} aria-label="정보 유효시간" value={hours} onChange={e=>setHours(+e.target.value)}>
          {post&&<option value="-1">기존 시간 유지</option>}
          <option value="0">상시</option>{[1,3,12,24].map(h=><option key={h} value={h}>{h}시간 후 종료</option>)}
        </select>
      </div>
      {category==='실시간' && <div className="flex flex-wrap gap-1">{shortcuts.map(tag=>
        <button type="button" key={tag} className="rounded-lg bg-slate-100 px-2 py-2 text-xs" onClick={()=>{
          setBody(b=>shortcuts.includes(b)||!b?tag:b+' '+tag);setHours(tag==='차량 정체'?1:3);
        }}>{tag}</button>)}</div>}
      <div className="relative">
        <input className={input} aria-label="장소" placeholder="장소 검색 또는 직접 입력 (선택)" maxLength={200} value={place.name} onChange={e=>setPlace({name:e.target.value})}/>
        {place.lat && <MapPin size={16} className="absolute right-3 top-3 text-[#1E60F3]"/>}
        {options.map((o,i)=><button type="button" key={i} className="block w-full border-b border-slate-100 p-2 text-left text-sm"
          onClick={()=>setPlace({name:o.name,lat:o.lat,lng:o.lng})}>{o.name}<small className="block text-slate-500">{o.address}</small></button>)}
      </div>
      {target&&!post&&target.name!==place.name&&<button type="button" onClick={()=>setPlace(target)} className="flex max-w-full items-center gap-1 rounded-xl bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-600">
        <MapPin size={14}/> <span className="truncate">현재 목적지 선택 · {target.name}</span>
      </button>}
      {places.length>0&&<div className="flex items-center gap-2 overflow-x-auto whitespace-nowrap text-xs text-slate-500">
        오늘 일정{places.map((p,i)=><button type="button" key={i} className="rounded-lg bg-blue-50 p-2 text-[#1E60F3]" onClick={()=>setPlace(p)}>{p.name}</button>)}
      </div>}
      <input className={input} placeholder="제목 (선택)" maxLength={80} value={title} onChange={e=>setTitle(e.target.value)}/>
      <textarea className={input} placeholder="동료에게 공유할 내용을 적어 주세요." required rows={4} maxLength={1500} value={body} onChange={e=>setBody(e.target.value)}/>
      <DraftTools actor={actor} text={body} change={setBody}/>
      {preview?<div className="relative"><img src={preview} className="max-h-48 w-full rounded-xl object-contain" alt="첨부 미리보기"/>
        <button type="button" aria-label="사진 삭제" className="absolute right-1 top-1 rounded-full bg-white p-2" onClick={()=>setPhoto(null)}><X size={16}/></button></div>:
        <label className="flex cursor-pointer items-center gap-2 py-2 text-sm"><Camera size={18}/>{processing?'사진 준비 중…':'사진 첨부 · 1장'}
          <input type="file" className="sr-only" accept="image/jpeg,image/png,image/webp" disabled={processing} onChange={async e=>{
            const file=e.target.files?.[0];if(!file)return;
            e.target.value='';setProcessing(true);setError('');
            try{
              if(file.size>12*1024*1024)throw Error();
              const image=await compressImageFileToDataUrl(file,1280,.8);
              if(!image.startsWith('data:image/jpeg;base64,')||image.length>2300000)throw Error();
              setPhoto(image);
            }catch{setError('12MB 이하 JPG, PNG, WebP 사진을 선택해 주세요.');}finally{setProcessing(false);}
          }}/>
        </label>}
      {place.lat&&<p className="text-xs text-slate-500">선택한 장소명과 대략적인 지도 위치가 공유됩니다.</p>}
      {(message||error)&&<p role="alert" className="text-sm text-rose-600">{error||message}</p>}
      <button disabled={busy||processing||!body.trim()} className="h-12 w-full rounded-xl bg-[#1E60F3] font-semibold text-white disabled:opacity-40">{busy?'저장 중…':post?'수정 완료':'등록하기'}</button>
    </form>
  </dialog>;
}
