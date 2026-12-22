'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const glide=require('../src/camera');
const backup=require('../src/backup');

test('roaming starts gently, keeps a screen-relative speed limit and settles without overshoot',()=>{
  for(const width of [240,548,900]){
    for(const fps of [30,60,120]){
      const dt=1/fps;
      let x=-350,velocity=0;
      const steps=[];
      for(let i=0;i<22*fps;i++){
        const next=glide(x,velocity,350,width,dt);
        assert.ok(next.x>=x&&next.x<=350);
        assert.ok(next.velocity<=width*.19+1e-8);
        steps.push(next.x-x);
        ({x,velocity}=next);
      }
      assert.ok(steps[0]<steps[fps-1]/10);
      assert.equal(x,350);
      assert.equal(velocity,0);
    }
  }
});

test('a new subject and a delayed frame ease the camera around without snapping or reversing immediately',()=>{
  let state={x:0,velocity:80};
  const first=glide(state.x,state.velocity,-200,548,.4);
  assert.ok(first.x>0&&first.x<6);
  assert.ok(first.velocity>0&&first.velocity<80);
  state=first;
  for(let i=0;i<600;i++)state=glide(state.x,state.velocity,-200,548,1/60);
  assert.deepEqual(state,{x:-200,velocity:0});
});

test('a saved camera continues moving at the same pace and rejects invalid velocity',()=>{
  const frame={x:12.5,pan:0,index:3,clock:12.1,target:155,velocity:75};
  assert.deepEqual(backup.camera(frame),frame);
  for(const velocity of [NaN,-Infinity,'5',20000]){
    assert.equal(backup.camera({...frame,velocity}).velocity,undefined);
  }
});
