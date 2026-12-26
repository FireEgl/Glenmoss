'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {rates,pace}=require('../src/frames');
const sim=require('../src/world');
const backup=require('../src/backup');

test('frame limits follow browser refresh and keep fractional time across rounded timestamps',()=>{
  assert.ok(rates.includes(60));
  assert.equal(rates.at(-1),0);
  for(const hz of [30,60,75,90,120,144,165,240,360]){
    for(const cap of rates){
      const due=pace(cap);
      let frames=0;
      for(let i=0;i<hz*10;i++)if(due(Math.round(1000*i/hz)))frames++;
      const expected=Math.min(hz,cap||hz)*10;
      assert.ok(Math.abs(frames-expected)<=1,hz+' Hz at '+cap+' FPS drew '+frames+' frames');
    }
  }
});

test('a stall discards obsolete frames and a new limit takes effect immediately',()=>{
  const due=pace(15);
  assert.ok(due(100));
  assert.ok(!due(115));
  assert.ok(due(2090));
  assert.ok(!due(2095));
  assert.ok(due(2157));
  const unlimited=pace(0);
  assert.ok(unlimited(2157)&&unlimited(2158));
  assert.ok(pace(60)(2159));
});

test('valid frame limits travel in backups, including uncapped and old saves',()=>{
  const w=sim.create(72);
  for(const fpsLimit of [undefined,null,'60',-1,12,90.5,999,...rates]){
    const file=backup.write(w,{fpsLimit});
    const {world,settings}=backup.read(file,sim);
    assert.deepEqual(settings,rates.includes(fpsLimit)?{fpsLimit}:{});
    assert.equal(world.fpsLimit,undefined);
  }
});
