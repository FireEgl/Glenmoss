'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const v=require('../src/world');
const run=(w,n)=>{for(let i=0;i<n;i++)v.tick(w)};

function quiet(){
  const w=v.create(7);
  w.actors=w.actors.filter(a=>a.role);
  w.forecast=w.nextAttack=w.mine.next=w.family.nextCourt=1e6;
  w.food=10;
  v.setTimeLock(w,true);
  return w;
}

test('residents eat and nap independently in locked daylight, including retirement and childhood',()=>{
  for(const age of [8,29,73]){
    const w=quiet(),a=w.actors[0];
    w.actors=[a];
    a.age=age;a.birthday=-age*240;a.lifespan=95;
    if(age===73)a.retiredAt=0;
    a.x=w.houses[0].x;a.hunger=80;a.rest=v.restMax;
    run(w,20);
    assert.equal(w.food,9);
    assert.ok(a.hunger<2&&!a.down);
    a.rest=100;
    // Children can be back outside playing by the time the adults finish
    // eating. Count the walk home separately from actual sleep.
    for(let i=0;i<30&&!(a.napping&&a.inside);i++)v.tick(w);
    assert.ok(a.inside&&a.napping);
    const onArrival=a.rest;
    run(w,10);
    assert.equal(a.rest,onArrival+20);
    run(w,680);
    assert.ok(!a.napping&&!a.down&&a.rest>1400);
  }
});

test('a tired resident at the mill can finish supper before taking an outdoor nap',()=>{
  const w=quiet(),p=w.actors[0];
  w.actors=[p];w.houses[0].build=0;
  p.x=218;p.rest=60;p.hunger=98;
  run(w,16);
  assert.equal(w.food,9);
  assert.ok(p.hunger<1&&!p.down&&p.camping);
  run(w,60);
  assert.ok(p.rest>150&&!p.down);
});

test('old residents receive a full rest bar once and a mid-nap reload preserves their energy',()=>{
  const w=quiet(),a=w.actors[0];
  delete a.rest;
  v.restore(w);
  assert.equal(a.rest,v.restMax);
  a.x=w.houses[0].x;a.rest=45;
  run(w,5);
  const copy=v.restore(JSON.parse(JSON.stringify(w)));
  assert.equal(copy.actors[0].rest,55);
  run(w,100);run(copy,100);
  assert.deepEqual(copy,w);
});

test('an older miner saves enough energy to come back from a deep drive',()=>{
  const w=quiet(),p=w.actors[0];
  w.actors=[p];w.mine.next=0;w.mine.ore=0;
  p.age=73;p.x=0;p.rest=660*v.restLoss;p.hunger=10;
  for(const d of w.mine.drives.slice(0,-1))d.loads=1;
  v.tick(w);
  assert.notEqual(p.task?.job,'mine');
  p.rest=v.restMax;p.task=null;p.wait=0;
  v.tick(w);
  assert.equal(p.task?.job,'mine');
  assert.equal(p.task.index,w.mine.drives.length-1);
});

for(const cause of ['hunger','exhaustion'])for(const agent of [false,true]){
  test((agent?'a visitor':'a resident')+' down from '+cause+' needs hands-on aid',()=>{
    const w=quiet(),[resident,helper]=w.actors;
    const p=agent?v.joinVillage(w,'Nim'):resident;
    w.actors=[p];p.x=50;delete p.travel;
    if(cause==='hunger'){w.food=0;p.hunger=99.99}
    else p.rest=v.restLoss;
    v.tick(w);
    assert.equal(p.downCause,cause);
    assert.equal(p.down,v.woundTicks);
    assert.ok(!p.move&&!p.inside&&!p.task);
    const x=p.x;
    w.food=5;
    run(w,80);
    assert.equal(p.x,x);
    assert.equal(p.down,v.woundTicks-80);
    helper.x=x+14;w.actors.push(helper);
    run(w,v.aidTicks-1);
    assert.ok(p.down);
    v.tick(w);
    assert.equal(p.down,0);
    assert.ok(!p.downCause&&p.life>0&&p.hunger<100&&p.rest>0);
    assert.equal(w.stats.rescues,1);
    assert.ok(helper.story.entries[0].msg.includes(cause));
  });
}

test('an idle visitor needs supper even indoors and cannot revive themselves by ordering it',()=>{
  const w=quiet();
  w.actors=[];
  const a=v.joinVillage(w,'Nim');
  delete a.travel;a.x=w.houses[0].x;a.hunger=99;
  run(w,5);
  assert.ok(a.inside&&a.hunger>99&&w.food===10);
  run(w,50);
  assert.equal(a.downCause,'hunger');
  assert.ok(!a.inside);
  v.selectDuty(w,a,'eat_supper');
  run(w,a.down);
  assert.ok(a.dead);
  assert.equal(w.family.bodies[0].cause,'hunger');
  assert.ok(w.family.history.some(e=>e.msg.includes('died of hunger')));
});

test('a rescuer descends the shaft, reaches a fallen miner and both return via the ladder',()=>{
  const w=quiet(),helper=w.actors[0];
  w.actors=[];
  const p=v.joinVillage(w,'Nim');
  delete p.travel;p.x=v.pitX;
  v.selectDuty(w,p,'mine');
  for(let i=0;i<200&&Math.abs(p.x-v.pitX)<30;i++)v.tick(w);
  assert.ok(p.depth>=42);
  p.rest=v.restLoss;
  v.tick(w);
  assert.equal(p.downCause,'exhaustion');
  v.selectDuty(w,p,'sleep');
  helper.x=v.pitX+30;w.actors.push(helper);
  let met=false;
  for(let i=0;i<220&&(p.depth||helper.depth);i++){
    const before=[p.depth,helper.depth||0];
    v.tick(w);
    for(const [j,a] of [p,helper].entries()){
      assert.ok(Math.abs((a.depth||0)-before[j])<=1.651);
      if(a.depth!==before[j]&&a.depth)assert.equal(a.x,v.pitX);
    }
    if(p.tendedAt){
      assert.equal(helper.depth,p.depth);
      assert.ok(Math.abs(helper.x-p.x)<=15);
      met=true;
    }
  }
  assert.ok(met&&!p.down&&!p.depth&&!helper.depth);
  assert.equal(w.stats.rescues,1);
});

test('everyone spends half a rest bar and gains 40 hunger in 120 seconds outdoors',()=>{
  const w=quiet(),resident=w.actors[0];
  const visitor=v.joinVillage(w,'Maple');
  v.selectDuty(w,visitor,'fight_fire');
  w.actors=[resident,visitor];
  for(const p of w.actors)Object.assign(p,{x:0,travel:undefined,hunger:0,wait:400});
  run(w,1200);
  for(const p of [resident,visitor]){
    assert.equal(p.rest,v.restMax/2);
    assert.equal(p.hunger,40);
    assert.ok(!p.inside&&!p.down);
  }
});

test('a full rest bar lasts exactly 240 seconds awake at normal speed',()=>{
  const w=quiet(),a=v.joinVillage(w,'Maple');
  w.actors=[a];
  delete a.travel;a.x=0;
  v.selectDuty(w,a,'fight_fire');
  run(w,2399);
  assert.ok(!a.down&&a.rest>0);
  v.tick(w);
  assert.equal(a.rest,0);
  assert.equal(a.hunger,80);
  assert.equal(a.downCause,'exhaustion');
});

test('a full meal lasts exactly 300 seconds outdoors or asleep in a cottage',()=>{
  for(const inside of [false,true]){
    const w=quiet(),a=v.joinVillage(w,'Maple');
    w.actors=[a];delete a.travel;a.x=w.houses[0].x;a.inside=inside;
    if(!inside)v.selectDuty(w,a,'fight_fire');
    run(w,1500);
    if(!inside)a.rest=v.restMax; // isolate hunger from the shorter exhaustion timer
    assert.equal(a.hunger,50);
    assert.equal(!!a.inside,inside);
    run(w,1499);
    assert.ok(!a.down&&a.hunger<100);
    v.tick(w);
    assert.equal(a.hunger,100);
    assert.equal(a.downCause,'hunger');
  }
});

test('sheltered residents still eat on their own, and an outdoor nap uses the same hunger rate',()=>{
  const w=quiet(),a=w.actors[0];
  w.actors=[a];w.timeLock.seconds=0;
  a.x=w.houses[0].x;a.hunger=55;a.rest=60;
  run(w,1);
  assert.ok(a.inside&&!a.down);
  assert.equal(w.food,9);
  assert.equal(a.hunger,0);
  run(w,30);
  assert.equal(a.hunger,1);
  w.houses[0].build=0;
  run(w,30);
  assert.ok(a.camping);
  assert.equal(a.hunger,2);
});

test('existing saves keep their rest percentage and a full refill still takes 72 seconds',()=>{
  const w=quiet(),p=w.actors[0];
  p.rest=720; // half the energy capacity in saves before the slower depletion rate
  const copy=v.restore(JSON.parse(JSON.stringify(w)));
  assert.equal(copy.actors[0].rest,v.restMax/2);
  const a=v.joinVillage(w,'Maple');
  w.actors=[a];delete a.travel;
  a.x=w.houses[0].x;a.rest=v.restLoss;
  run(w,719);
  assert.ok(a.inside&&a.rest<v.restMax&&!a.down);
  v.tick(w);
  assert.equal(a.rest,v.restMax);
  assert.equal(a.completedCycles.sleep,1);
  assert.ok(a.inside&&a.duty==='sleep');
});
