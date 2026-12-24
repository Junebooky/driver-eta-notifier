import {useRef,useState} from 'react';
import {Camera,X,ZoomIn,ZoomOut} from 'lucide-react';
import {compressImageFileToDataUrl} from '@/utils/driverConvenience';

export async function preparePhoto(file:File){
  if(file.size>12*1024*1024||!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error();
  const image=await compressImageFileToDataUrl(file,1280,.8);
  if(!image.startsWith('data:image/jpeg;base64,')||image.length>2300000)throw Error();
  return image;
}

export function ReplyForm({busy,send}:{busy:boolean;send:(body:string,photo?:string)=>Promise<boolean>}){
  const [body,setBody]=useState('');
  const [photo,setPhoto]=useState<string>();
  const [processing,setProcessing]=useState(false);
  const [error,setError]=useState('');
  const file=useRef<HTMLInputElement>(null);
  const disabled=processing||busy;
  return <form className="space-y-2" onSubmit={async e=>{
    e.preventDefault();
    if(disabled||(!photo&&!body.trim()))return;
    if(await send(body.trim(),photo)){setBody('');setPhoto(undefined);setError('');}
  }}>
    {photo&&<div className="relative rounded-xl bg-slate-50 p-2">
      <img src={photo} alt="댓글 사진 미리보기" className="max-h-48 w-full rounded-lg object-contain"/>
      <button type="button" disabled={busy} onClick={()=>setPhoto(undefined)} aria-label="첨부 취소" className="absolute right-1 top-1 rounded-full bg-white p-2 shadow-sm"><X size={18}/></button>
      <p className="mt-2 text-xs text-slate-500">승객 얼굴이나 차량번호가 보이지 않는지 확인해 주세요.</p>
    </div>}
    {processing&&<p role="status" className="text-xs text-slate-500">사진 준비 중…</p>}
    {error&&<p role="alert" className="text-xs text-rose-600">{error}</p>}
    <div className="flex items-center gap-1">
      <input ref={file} type="file" hidden accept="image/jpeg,image/png,image/webp" onChange={async e=>{
        const selected=e.target.files?.[0];
        if(!selected)return;
        e.target.value='';
        setProcessing(true);setError('');
        try{setPhoto(await preparePhoto(selected));}
        catch{setError('12MB 이하 JPG, PNG, WebP 사진을 선택해 주세요.');}
        finally{setProcessing(false);}
      }}/>
      <button type="button" disabled={disabled} aria-label={photo?'댓글 사진 교체':'댓글 사진 첨부'} onClick={()=>file.current?.click()} className="grid size-11 shrink-0 place-items-center rounded-xl bg-slate-50 text-slate-600"><Camera size={20}/></button>
      <input value={body} disabled={busy} maxLength={500} onChange={e=>setBody(e.target.value)} placeholder={photo?'사진 설명 (선택)':'댓글 입력'} className="min-w-0 flex-1 rounded-xl bg-slate-50 px-3 py-3 text-sm"/>
      <button disabled={disabled||(!body.trim()&&!photo)} className="h-11 px-2 text-sm font-semibold text-[#1E60F3] disabled:text-slate-400">등록</button>
    </div>
  </form>;
}

export function ReplyPhoto({id}:{id:string}){
  const src='/api/discussion?replyPhoto=1&id='+id;
  const dialog=useRef<HTMLDialogElement>(null);
  const [zoom,setZoom]=useState(false);
  const [open,setOpen]=useState(false);
  const [attempt,retry]=useState(0);
  const [failed,setFailed]=useState(false);
  return <>
    {failed?<button type="button" className="py-2 text-sm text-slate-500" onClick={()=>{retry(n=>n+1);setFailed(false);}}>사진 다시 불러오기</button>:
      <button type="button" aria-label="댓글 사진 크게 보기" className="mt-2 block w-full" onClick={()=>{setOpen(true);dialog.current?.showModal();}}>
        <img alt="댓글 현장 사진" loading="lazy" src={src+'&v='+attempt} onError={()=>setFailed(true)} className="max-h-52 w-full rounded-xl object-contain"/>
      </button>}
    <dialog ref={dialog} aria-label="댓글 사진" className="m-auto max-h-[92dvh] w-[96vw] max-w-3xl rounded-2xl bg-white p-2 backdrop:bg-slate-900/70"
      onClose={()=>{setOpen(false);setZoom(false);}}>
      <div className="flex items-center justify-between px-1">
        <button type="button" className="flex h-11 items-center gap-2 px-2 text-sm" onClick={()=>setZoom(v=>!v)}>
          {zoom?<ZoomOut size={18}/>:<ZoomIn size={18}/>}{zoom?'화면에 맞추기':'확대'}
        </button>
        <button type="button" aria-label="사진 닫기" className="p-3" onClick={()=>dialog.current?.close()}><X size={20}/></button>
      </div>
      {open&&<div className="max-h-[78dvh] overflow-auto overscroll-contain">
        <img alt="댓글 사진 확대" src={src+'&v='+attempt} className={zoom?'w-[200%] max-w-none':'max-h-[78dvh] w-full object-contain'}/>
      </div>}
    </dialog>
  </>;
}
