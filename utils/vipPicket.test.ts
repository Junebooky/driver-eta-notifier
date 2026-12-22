import assert from 'node:assert/strict';
import test from 'node:test';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {calculatePicketLayout,holdPicketWakeLock,PICKET_COLORS,type PicketWakeStatus} from './vipPicket';
import {VipNameboardModal} from '../components/VipNameboardModal';
import {VipPicketBoard} from '../components/VipPicketBoard';

test('automatic mode fits short names and scrolls long names using measured glyph widths',()=>{
 const short=calculatePicketLayout(390,600,500,'auto','normal')!;
 const long=calculatePicketLayout(390,600,1400,'auto','normal')!;
 assert.equal(short.scrolling,false);assert.equal(long.scrolling,true);
 assert.ok(short.staticFontPx*5<=390);
 assert.ok(long.staticFontPx*14<=390);
 assert.ok(long.repeatPx>=1400*long.scrollFontPx/100);
 const landscape=calculatePicketLayout(844,340,500,'auto','normal')!;
 assert.equal(landscape.scrolling,false);
 assert.ok(landscape.staticFontPx>short.staticFontPx);
 assert.equal(calculatePicketLayout(390,600,1400,'fixed','normal')?.scrolling,false);
 assert.equal(calculatePicketLayout(390,600,100,'scroll','normal')?.scrolling,true);
});
test('marquee repeats exactly one group distance; speed settings change duration, not geometry',()=>{
 const [slow,normal,fast]=(['slow','normal','fast'] as const).map(s=>calculatePicketLayout(844,300,1700,'scroll',s)!);
 assert.equal(slow.repeatPx,normal.repeatPx);assert.equal(normal.repeatPx,fast.repeatPx);
 assert.ok(slow.durationSec>normal.durationSec&&normal.durationSec>fast.durationSec);
 assert.ok(slow.repeatPx>=844);
 for(const width of [0,-1,Infinity,NaN])assert.equal(calculatePicketLayout(width,300,500,'auto','normal'),null);
 assert.equal(calculatePicketLayout(390,0,500,'auto','normal'),null);
 assert.equal(calculatePicketLayout(390,600,0,'auto','normal'),null);
 assert.deepEqual(Object.keys(PICKET_COLORS),['amber','white','ice']);
});
test('airport modal starts with LED, keeps classic, and removes phrase cards',()=>{
 const html=renderToStaticMarkup(createElement(VipNameboardModal,{isOpen:true,onClose:()=>{},defaultGuestName:'John Smith',brandTitle:'VIP LIMOUSINE KOREA'}));
 assert.match(html,/공항 픽업 피켓/);assert.match(html,/data-picket-board="led"/);
 assert.match(html,/클래식 피켓/);assert.match(html,/John Smith/);
 assert.match(html,/LED 전체화면 피켓 띄우기/);assert.match(html,/prefers-reduced-motion/);
 assert.doesNotMatch(html,/영문 안내 카드|외국인 승객 카드|May I assist you/);
 assert.equal(renderToStaticMarkup(createElement(VipNameboardModal,{isOpen:false,onClose:()=>{}})),'');
 const classic=renderToStaticMarkup(createElement(VipPicketBoard,{name:'홍길동',subtitle:'',mode:'classic',theme:'light',color:'amber',motion:'scroll',speed:'normal'}));
 assert.match(classic,/data-picket-board="classic"/);assert.match(classic,/data-picket-motion="fixed"/);
 assert.match(classic,/홍길동/);
});
class FakeDocument extends EventTarget {
 visibilityState: DocumentVisibilityState='visible';
 setVisible(v:DocumentVisibilityState){this.visibilityState=v;this.dispatchEvent(new Event('visibilitychange'));}
}
class FakeLock extends EventTarget {
 released=false;
 async release(){if(!this.released){this.released=true;this.dispatchEvent(new Event('release'));}}
}
const settle=async()=>{await Promise.resolve();await Promise.resolve();};
test('wake lock only survives while screen is visible and is released on close',async()=>{
 const doc=new FakeDocument(),locks:FakeLock[]=[],statuses:PicketWakeStatus[]=[];
 const dispose=holdPicketWakeLock(doc,async()=>{const l=new FakeLock();locks.push(l);return l;},s=>statuses.push(s));
 await settle();assert.equal(statuses.at(-1),'active');
 doc.setVisible('hidden');assert.equal(locks[0].released,true);assert.equal(statuses.at(-1),'inactive');
 doc.setVisible('visible');await settle();assert.equal(locks.length,2);assert.equal(statuses.at(-1),'active');
 await locks[1].release();assert.equal(statuses.at(-1),'unavailable');
 doc.setVisible('hidden');doc.setVisible('visible');await settle();assert.equal(locks.length,3);
 dispose();assert.equal(locks[2].released,true);doc.setVisible('visible');assert.equal(locks.length,3);
});
test('wake lock unsupported, denied or resolved after dismissal does not leave an active lock',async()=>{
 const doc=new FakeDocument(),statuses:PicketWakeStatus[]=[];
 const dispose=holdPicketWakeLock(doc,null,s=>statuses.push(s));assert.equal(statuses.at(-1),'unavailable');dispose();
 const deny=holdPicketWakeLock(doc,async()=>{throw Error('denied');},s=>statuses.push(s));await settle();assert.equal(statuses.at(-1),'unavailable');deny();
 let resolve!:(lock:FakeLock)=>void;
 const stop=holdPicketWakeLock(doc,()=>new Promise(r=>{resolve=r;}),s=>statuses.push(s));
 stop();const late=new FakeLock();resolve(late);await settle();assert.equal(late.released,true);
});
