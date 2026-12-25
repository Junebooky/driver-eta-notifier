import test from 'node:test';
import assert from 'node:assert/strict';
import {assigned,clearance,itinerary,guideFor} from './tripGuide';
import {emptyFieldKnowledgeGuide} from './fieldKnowledgeGuide';
import type {ScheduleItem} from '@/data/ferrariSchedules';
import type {FieldKnowledgeItem} from '@/types/fieldKnowledge';
const car={id:'v1',plate:'123가 4567',model:'스프린터',measured_height_mm:2350};
const t={id:'q',vehicle_id:'v1',vehicle_plate:'123가4567',origin_name:'출발',destination_name:'도착',waypoints:[{name:'호텔'}]} as ScheduleItem;
const guide=emptyFieldKnowledgeGuide();
const item={title:'인천공항 T2',guide} as FieldKnowledgeItem;
test('height follows exact assignment only, including conflicting ids',()=>{
 assert.equal(assigned(t,[car]),car);
 assert.equal(assigned({...t,vehicle_plate:'4567'},[car]),undefined);
 assert.equal(assigned({...t,vehicle_id:'v2'},[car]),undefined);
 assert.equal(assigned({...t,vehicle_id:undefined},[car,car]),undefined);
});
test('clearance never implies approval when equal, missing, or restricted',()=>{
 assert.match(clearance(undefined,item).dimensions,/미확인/);
 guide.waiting.heightLimitCm=210;
 assert.match(clearance(car,item).reason,/진입 불가/);
 guide.waiting.heightLimitCm=235;
 assert.match(clearance(car,item).reason,/진입 보류/);
 guide.waiting.heightLimitCm=250;
 assert.match(clearance(car,item).detail,/150mm/);
 guide.waiting.sprinter='no';
 assert.match(clearance(car,item).reason,/스프린터 대기 불가/);
});
test('stop order, terminal isolation and duplicate venues',()=>{
 assert.deepEqual(itinerary(t).map(x=>x.name),['출발','호텔','도착']);
 const stop={...itinerary(t)[0],name:'인천국제공항 제2터미널'};
 assert.equal(guideFor(stop,[item]),item);
 assert.equal(guideFor(stop,[item,item]),undefined);
 assert.equal(guideFor({...stop,name:'인천공항 T1'},[item]),undefined);
});
