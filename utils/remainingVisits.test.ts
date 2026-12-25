import test from 'node:test';
import assert from 'node:assert/strict';
import {remainingVisits} from './remainingVisits';
import {clearance,reference} from './tripGuide';
import {emptyFieldKnowledgeGuide} from './fieldKnowledgeGuide';
import type {FieldKnowledgeItem} from '@/types/fieldKnowledge';
test('one actual stop never consumes two scheduled visits or a different address',()=>{
 const stop={name:'호텔',id:'a',address:'서울',isPoiConfirmed:false};
 const actual={id:'z',place:'호텔',time:'10:00',address:'서울'};
 const rows=remainingVisits([stop,{...stop,address:'부산'},stop],[actual]);
 assert.deepEqual(rows.map(v=>v.index),[1,2]);
 assert.equal(actual.time,'10:00');
});
test('specs never substitute for measured dimensions or follow a replaced vehicle',()=>{
 const ref={plate:'1',model:'A',label:'reference',mm:2200,source:''};
 const car={plate:'1',model:'A',measured_height_mm:null,height_spec:ref};
 const g=emptyFieldKnowledgeGuide();g.waiting.heightLimitCm=210;
 const item={guide:g} as FieldKnowledgeItem;
 const v={...car,id:'v'};
 assert.match(clearance(v,item).reason,/공개 제원/);
 assert.match(clearance(v,item).dimensions,/실측 미확인/);
 assert.equal(reference({...v,model:'B'}),undefined);
 assert.equal(clearance({...v,measured_height_mm:2000},item).reason,'');
});
