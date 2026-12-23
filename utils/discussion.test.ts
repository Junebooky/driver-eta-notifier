import assert from 'node:assert/strict';
import {relevant,tripPlaces,type Post} from './discussion';
import type {ScheduleItem} from '@/data/ferrariSchedules';

const trip={origin_name:'콘래드',origin_lat:37.52457,origin_lng:126.92419,
  destination_name:'차고지',customer_name:'비공개',passenger:'승객',
  waypoints:[{name:'행사장',lat:37.5,lng:127,address:'비공개'}]} as ScheduleItem;
const points=tripPlaces([trip,trip]);
assert.deepEqual(points,[{name:'콘래드',lat:37.525,lng:126.924},{name:'행사장',lat:37.5,lng:127}]);
const post={place:'콘래드 서울',lat:37.525,lng:126.925} as Post;
assert.ok(relevant(post,points));
assert.ok(!relevant({...post,expires:'2001-01-01'},points));
assert.ok(!relevant({...post,place:'콘래드',lat:37.8},points));
assert.ok(relevant({place:'행 사 장'} as Post,points));
