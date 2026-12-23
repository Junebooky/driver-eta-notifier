import {useEffect,useRef,useState} from 'react';
import {Mic,Sparkles} from 'lucide-react';

type Dictation={
  lang:string; start:()=>void; abort:()=>void;
  onresult:(event:{results:ArrayLike<ArrayLike<{transcript:string}>>})=>void;
  onend:()=>void; onerror:()=>void;
};
type SpeechWindow=Window & {SpeechRecognition?:new()=>Dictation;webkitSpeechRecognition?:new()=>Dictation};

export function DraftTools({actor,text,change}:{actor:string;text:string;change:(value:string)=>void}){
  const speech=useRef<Dictation|null>(null);
  const [listening,setListening]=useState(false);
  const [pending,setPending]=useState(false);
  const [suggestion,setSuggestion]=useState<{original:string;result:string}>();
  const [error,setError]=useState('');
  const latest=useRef(text);
  useEffect(()=>{latest.current=text;},[text]);
  useEffect(()=>()=>{const active=speech.current;speech.current=null;active?.abort();},[]);
  function dictate(){
    if(speech.current){const rec=speech.current;speech.current=null;setListening(false);rec.abort();return;}
    setError('');
    const browser=window as SpeechWindow;
    const Speech=browser.SpeechRecognition||browser.webkitSpeechRecognition;
    if(!Speech){setError('이 브라우저에서는 키보드의 음성 입력을 이용해 주세요.');return;}
    if(!confirm('한국어로 말씀해 주세요. 음성은 브라우저의 음성 인식 서비스에서 처리될 수 있습니다. 시작할까요?'))return;
    const rec=new Speech();
    speech.current=rec;
    rec.lang='ko-KR';
    rec.onresult=e=>{
      if(rec!==speech.current)return;
      const value=(latest.current+' '+e.results[0][0].transcript).trim();
      if(value.length>1500)setError('1,500자를 넘어서 음성을 추가하지 못했습니다.');
      else change(value);
    };
    rec.onend=()=>{if(speech.current===rec){speech.current=null;setListening(false);}};
    rec.onerror=()=>{if(rec===speech.current)setError('음성 입력을 마치지 못했습니다. 마이크 권한을 확인해 주세요.');};
    try{rec.start();setListening(true);}catch{rec.onend();setError('마이크를 시작할 수 없습니다.');}
  }
  async function polish(){
    if(!confirm('현재 본문을 Google Gemini에 보내 문장을 다듬을까요? 고객 정보는 먼저 지워 주세요.'))return;
    setPending(true);setError('');
    try{
      const r=await fetch('/api/discussion',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({actor,action:'polish',body:text,consent:true})});
      const data=await r.json();
      if(!r.ok||!data.text){setError(data.error||'잠시 후 다시 시도해 주세요.');return;}
      setSuggestion({original:text,result:data.text});
    }catch{setError('AI에 연결하지 못했습니다. 원문은 유지됩니다.');}
    finally{setPending(false);}
  }
  return <>
    <div className="flex gap-4 text-xs font-semibold text-slate-600 [&>button]:flex [&>button]:items-center [&>button]:gap-1 [&>button]:py-2">
      <button type="button" onClick={dictate}><Mic size={16}/>{listening?'듣는 중 · 취소':'음성 입력'}</button>
      <button type="button" onClick={polish} disabled={pending||!text.trim()} className="disabled:opacity-50"><Sparkles size={16}/>{pending?'정리 중…':'AI 문장 정리'}</button>
    </div>
    {error&&<p role="status" className="text-xs text-slate-500">{error}</p>}
    {suggestion&&suggestion.original===text&&<div className="rounded-xl bg-blue-50 p-3 text-sm">
      <p className="whitespace-pre-wrap break-words">{suggestion.result}</p>
      <button type="button" className="mr-4 py-2 font-bold text-[#1E60F3]" onClick={()=>{change(suggestion.result);setSuggestion(undefined);}}>본문에 적용</button>
      <button type="button" onClick={()=>setSuggestion(undefined)}>원문 유지</button>
    </div>}
  </>;
}
