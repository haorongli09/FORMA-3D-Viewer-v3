import assert from 'node:assert/strict';
import {createFramePacer} from '../src/utils/framePacer.js';
for(const refresh of [30,60,120,144,240]){
  const p=createFramePacer(),frames=[];
  for(let i=0;i<refresh*10;i++){
    const time=i*1000/refresh+(i%2?.08:-.08);
    if(p.due(time))frames.push(time);
  }
  assert.ok(Math.abs(frames.length-Math.min(60,refresh)*10)<=1,`${refresh} Hz cadence: ${frames.length}`);
  assert.ok(frames.slice(1).every((t,i)=>t-frames[i]>=1000/refresh-.2));
  assert.ok(p.due(20000));
  assert.equal(p.due(20000.1),false,'no catch-up burst after a stall');
  p.reset();assert.ok(p.due(20000.2),'visible again renders immediately');
}
console.log('Stable 60 fps cadence at 30/60/120/144/240 Hz; stall and resume passed.');
