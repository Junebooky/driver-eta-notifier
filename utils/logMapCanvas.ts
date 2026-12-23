import { validPath, type Point, type Segment, type Visit } from './logMap';

async function resolvePaths(segments:Segment[],signal:AbortSignal){
  const pending=segments.filter(s=>!s.path && (s.via?.length||0)<=5).slice(0,24);
  async function worker(){
    while(pending.length && !signal.aborted){
      const s=pending.shift()!;
      try{
        const response=await fetch('/api/route',{method:'POST',signal,headers:{'Content-Type':'application/json'},
          body:JSON.stringify({purpose:'log-map',startLat:s.from.lat,startLng:s.from.lng,endLat:s.to.lat,endLng:s.to.lng,
            passList:s.via?.map(p=>p.lng+','+p.lat).join('_')})});
        if(!response.ok)continue;
        const data=await response.json();
        if(!signal.aborted && !data.isMock && !data.isFallback && validPath(data.mapPath))s.path=data.mapPath;
      }catch{/* A missing estimate is drawn as a dotted link. */}
    }
  }
  await Promise.all([worker(),worker(),worker()]);
}

function tile(z:number,x:number,y:number,signal:AbortSignal){
  return new Promise<HTMLImageElement|null>(resolve=>{
    const img=new Image();
    const done=(image:HTMLImageElement|null)=>{
      clearTimeout(timer);
      signal.removeEventListener('abort',cancel);
      img.onload=img.onerror=null;
      resolve(image);
    };
    const cancel=()=>done(null);
    const timer=setTimeout(cancel,6500);
    signal.addEventListener('abort',cancel,{once:true});
    img.crossOrigin='anonymous';
    img.onload=()=>done(img);
    img.onerror=cancel;
    img.src='https://tile.openstreetmap.org/'+z+'/'+x+'/'+y+'.png';
  });
}

const width=400,height=304;
export function project({lat,lng}:Point){
  return {x:(lng+180)/360,y:(1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)/2};
}

export async function drawLogMap(visits:Visit[],segments:Segment[],date:string,signal:AbortSignal){
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),8500);
  const cancel=()=>controller.abort();
  signal.addEventListener('abort',cancel,{once:true});
  try{await resolvePaths(segments,controller.signal);}
  finally{clearTimeout(timer);signal.removeEventListener('abort',cancel);}
  signal.throwIfAborted();
  const points=visits.flatMap(v=>v.point?[project(v.point)]:[]);
  for(const s of segments)for(const [lng,lat] of s.path||[])points.push(project({lat,lng}));
  const xs=points.map(p=>p.x),ys=points.map(p=>p.y);
  const left=Math.min(...xs),right=Math.max(...xs),top=Math.min(...ys),bottom=Math.max(...ys);
  const scale=Math.min((width-60)/(right-left),(height-72)/(bottom-top),256*2**16);
  const z=Math.round(Math.log2(scale/256));
  const size=scale/2**z;
  const x0=(left+right)/2*scale-width/2,y0=(top+bottom)/2*scale-height/2+8;
  const xy=(p:Point)=>{
    const {x,y}=project(p);
    return {x:x*scale-x0,y:y*scale-y0};
  };
  const sheet=document.createElement('canvas');
  const ratio=Math.min(3,Math.floor(15000/(440+visits.length*34))||1);
  sheet.width=width*ratio;
  sheet.height=(440+visits.length*34)*ratio;
  const ctx=sheet.getContext('2d')!;
  ctx.scale(ratio,ratio);
  ctx.fillStyle='#fff';ctx.fillRect(0,0,width,sheet.height);
  const navy='#172943',blue='#1E60F3',gray='#516580';
  function label(str:string,x:number,y:number,px:number,color=navy,align:CanvasTextAlign='left',limit=380){
    ctx.font='600 '+px+'px system-ui, sans-serif';ctx.fillStyle=color;ctx.textAlign=align;
    ctx.textBaseline='middle';
    if(ctx.measureText(str).width>limit){
      str=str.slice(0,100);
      while(str && ctx.measureText(str+'…').width>limit)str=str.slice(0,-1);
      str+='…';
    }
    ctx.fillText(str,x,y);
  }
  label('운행 동선',16,25,17);
  label(date,384,25,13,gray,'right');
  ctx.save();ctx.translate(0,50);
  ctx.beginPath();ctx.rect(0,0,width,height);ctx.clip();
  ctx.fillStyle='#edf2f8';ctx.fillRect(0,0,width,height);
  const tiles:Promise<boolean>[]=[];
  for(let x=Math.floor(x0/size);x*size<x0+width;x++){
    for(let y=Math.floor(y0/size);y*size<y0+height;y++){
      tiles.push(tile(z,x,y,signal).then(img=>{
        if(img){
          ctx.globalAlpha=.78;
          ctx.drawImage(img,Math.floor(x*size-x0),Math.floor(y*size-y0),Math.ceil(size)+1,Math.ceil(size)+1);
          ctx.globalAlpha=1;
        }
        return !!img;
      }));
    }
  }
  const full=(await Promise.all(tiles)).every(Boolean);
  signal.throwIfAborted();
  ctx.lineJoin='round';ctx.lineCap='round';
  for(const s of segments){
    const path=s.path?s.path.map(([lng,lat])=>({lat,lng})):[s.from,...(s.via||[]),s.to];
    ctx.beginPath();
    for(const p of path){const {x,y}=xy(p);ctx.lineTo(x,y);}
    ctx.setLineDash(s.path?[]:[3,6]);
    ctx.strokeStyle='white';ctx.lineWidth=6;ctx.stroke();
    ctx.strokeStyle=s.path?blue:gray;ctx.lineWidth=3;ctx.stroke();
  }
  ctx.setLineDash([]);
  const pins:{x:number;y:number}[]=[];
  const numbers=visits.map(v=>{
    if(!v.point)return '–';
    const {x,y}=xy(v.point);
    const match=pins.findIndex(p=>Math.hypot(p.x-x,p.y-y)<26);
    if(match!==-1)return String(match+1);
    pins.push({x,y});
    return String(pins.length);
  });
  function badge(x:number,y:number,n:string,r:number){
    ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fillStyle=n==='–'?gray:navy;
    ctx.fill();ctx.strokeStyle='#fff';ctx.lineWidth=2;ctx.stroke();
    label(n,x,y+0.5,12,'white','center',r*1.8);
  }
  pins.forEach((p,i)=>badge(p.x,p.y,String(i+1),13));
  // Keep short time labels next to their marker without hiding other stops.
  const tags:{x:number;y:number}[]=[];
  pins.forEach((p,i)=>{
    const times=visits.filter((v,j)=>numbers[j]===String(i+1)&&v.time).map(v=>v.time);
    if(!times.length)return;
    const tag=[{x:p.x+43,y:p.y},{x:p.x-43,y:p.y},{x:p.x,y:p.y+27},{x:p.x,y:p.y-27}]
      .find(t=>t.x>=26 && t.x<=width-26 && t.y>11 && t.y<height-29 &&
        !pins.some(q=>Math.abs(q.x-t.x)<40 && Math.abs(q.y-t.y)<25) &&
        !tags.some(q=>Math.abs(q.x-t.x)<54 && Math.abs(q.y-t.y)<23));
    if(!tag)return;
    tags.push(tag);
    ctx.fillStyle='#ffffffef';
    ctx.beginPath();ctx.roundRect(tag.x-25,tag.y-10,50,20,8);ctx.fill();
    label(times[0]+(times.length>1?'+':''),tag.x,tag.y,12,navy,'center',47);
  });
  ctx.fillStyle='#ffffffef';ctx.fillRect(100,height-18,300,18);
  label('© OpenStreetMap contributors · osm.org/copyright',395,height-9,10,navy,'right',292);
  ctx.restore();
  label('실선  TMAP 추천 경로     ·     점선  지점 연결',16,376,13);
  label((full?'':'배경 일부 누락 · ')+'실제 주행 궤적과 다를 수 있습니다.',16,397,12,gray);
  visits.forEach((v,i)=>{
    const y=430+34*i;
    ctx.fillStyle='#edf1f6';ctx.fillRect(16,y-17,368,1);
    badge(26,y,numbers[i],11);
    label(v.time||'--:--',48,y,14);
    label(v.name,102,y,14,navy,'left',207);
    label(v.kind,383,y,12,gray,'right');
  });
  return {url:sheet.toDataURL('image/png'),full,estimated:segments.filter(s=>s.path).length};
}
