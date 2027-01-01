'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const v=require('../src/world');
const {mealStats}=require('../src/work');
const backup=require('../src/backup');
const monster=require('./monster');
const run=(w,n)=>{for(let i=0;i<n;i++)v.tick(w)};

function homestead(visitor=false){
  const w=v.create(12,{visitorsOnly:visitor}),person=w.actors.find(p=>p.role==='Farmer');
  v.setTimeLock(w,true);
  w.forecast=w.nextAttack=w.mine.next=1e6;
  w.actors=[];
  const a=visitor?v.joinVillage(w,'Cam'):person;
  w.actors=[a];
  Object.assign(a,{x:w.houses[0].x,hunger:0,inside:true,move:false,travel:undefined});
  return {w,a};
}
function setOff(w,a){
  if(a.agent)v.selectDuty(w,a,'harvest');
  else a.task={job:'reap',x:w.crops[0].x,id:w.crops[0].id,label:'Harvesting wheat'};
  v.tick(w);
}

for(const visitor of [false,true])test((visitor?'a visitor':'a resident')+' packs one portion and eats it exactly once when cut off from home',()=>{
  const {w,a}=homestead(visitor);
  setOff(w,a);
  assert.ok(a.ration);
  assert.equal(w.food,9);
  run(w,5);
  assert.equal(w.food,9);
  const foe=monster(w,'Hollow shade');
  a.x=450;foe.x=a.x-50;w.actors.push(foe);
  a.hunger=99.95;
  v.tick(w);
  assert.ok(a.fear&&!a.inside&&a.ration&&!a.down);
  assert.ok(a.hunger>99.95);
  v.tick(w);
  assert.equal(a.hunger,50);
  assert.equal(a.mealHungerAvg,visitor?60:undefined);
  assert.equal(w.food,9);
  assert.ok(a.fear&&!a.ration&&!a.down);
  assert.ok(w.events.some(e=>e.person&&e.msg.includes('ration')));
  if(visitor){
    assert.equal(a.order?.duty,'harvest');
    assert.deepEqual(a.completedCycles,{});
  }
  a.hunger=99.99;
  v.tick(w);
  assert.equal(a.hunger,100);
  assert.ok(!a.down);
  assert.equal(a.life,10);
  w.actors=[a];
  run(w,30);
  assert.equal(a.life,9.9);
});

test('only the patient eats a donated ration, and first aid alone does not count as a meal',()=>{
  for(const ration of [true,false])for(const cause of ['wounds','exhaustion']){
    const {w,a}=homestead(true),helper=v.joinVillage(w,'Pine');
    Object.assign(a,{x:0,down:v.woundTicks,life:2,hunger:90,inside:false,rest:0});
    if(cause==='exhaustion')a.downCause=cause;
    Object.assign(helper,{x:14,travel:undefined,ration});
    w.food=5;
    assert.ok(v.selectDuty(w,helper,'rescue'));
    run(w,v.aidTicks);
    assert.equal(a.down,0);
    assert.equal(a.life,4);
    assert.equal(a.hunger,ration?50:88);
    assert.equal(mealStats(a).mealHungerAvg,ration?58:50);
    assert.equal(helper.mealHungerAvg,50);
    assert.equal(helper.ration,false);
    assert.equal(w.food,5);
    assert.equal(w.events.some(e=>e.msg.includes('shared a ration')),ration);
  }
});

test('packing a ration leaves the last shared meal free even with a starving patient',()=>{
  for(const food of [1,2]){
    const {w,a}=homestead(true);
    const patient=v.joinVillage(w,'Briar');
    Object.assign(patient,{life:0,down:v.woundTicks,downCause:'hunger'});
    w.food=food;
    setOff(w,a);
    assert.equal(a.ration,food===2);
    assert.equal(w.food,1);
  }
});

test('a visit to the mill can supply a ration, passing by or staying indoors cannot',()=>{
  const {w,a}=homestead(true);
  run(w,20);
  assert.equal(w.food,10);
  assert.equal(a.ration,false);
  a.x=230;a.inside=false;
  setOff(w,a);
  run(w,12);
  assert.ok(a.x<216&&!a.ration);
  a.x=220;a.move=false;
  v.tick(w);
  assert.equal(w.food,9);
  assert.equal(a.ration,true);
  v.leaveVillage(w,a);
  v.leaveVillage(w,a);
  assert.equal(w.food,10);
});

test('a stored ration survives export, and older worlds start with empty pockets',()=>{
  const {w,a}=homestead();
  delete a.ration;
  const legacy=backup.read(backup.write(w,{}),v).world;
  assert.equal(legacy.actors[0].ration,false);
  assert.equal(legacy.food,10);
  setOff(w,a);
  const saved=backup.read(backup.write(w,{}),v).world;
  assert.equal(saved.actors[0].ration,true);
  assert.equal(saved.food,9);
  run(saved,3);
  assert.equal(saved.food,9);
});

test('supper averages hunger on the final bite, including early meals, and skips cancelled orders',()=>{
  const {w,a}=homestead(true);
  assert.equal(a.mealHungerAvg,50);
  assert.ok(v.selectDuty(w,a,'eat_supper'));
  run(w,5);
  assert.ok(v.selectDuty(w,a,'auto'));
  assert.equal(a.mealHungerAvg,50);
  let expected=50;
  for(const hunger of [10,25,60,80,50,65,70,49,52,100]){
    a.hunger=hunger-v.workTicks.eat/30;
    assert.ok(v.selectDuty(w,a,'eat_supper'));
    run(w,v.workTicks.eat-1);
    assert.ok(Math.abs(a.mealHungerAvg-expected)<1e-9);
    v.tick(w);
    expected=.8*expected+.2*hunger;
    assert.ok(Math.abs(a.mealHungerAvg-expected)<1e-9);
    assert.equal(a.hunger,0);
  }
  assert.equal(w.food,0);
  assert.equal(a.completedCycles.eat_supper,10);
  assert.equal(v.selectDuty(w,a,'eat_supper'),false);
  assert.ok(Math.abs(a.mealHungerAvg-expected)<1e-9);
});

test('ration-only visitors approach the underfed limit, then recover with balanced meals',()=>{
  const {w,a}=homestead(true);
  for(let i=0;i<9;i++){
    a.ration=true;a.hunger=99.99;
    v.tick(w);
  }
  const avg=100-50*.8**9;
  assert.ok(Math.abs(a.mealHungerAvg-avg)<1e-9);
  const copy=v.restore(structuredClone(w));
  const guest=copy.actors[0];
  assert.equal(guest.mealHungerAvg,a.mealHungerAvg);
  guest.hunger=50-v.workTicks.eat/30;
  assert.ok(v.selectDuty(copy,guest,'eat_supper'));
  run(copy,v.workTicks.eat);
  assert.ok(Math.abs(guest.mealHungerAvg-(avg*.8+10))<1e-9);
  delete a.mealHungerAvg;
  assert.equal(v.restore(w).actors[0].mealHungerAvg,50);
});

test('an emergency meal satisfies a pending supper order once without paying twice',()=>{
  const {w,a}=homestead(true);
  setOff(w,a);
  Object.assign(a,{x:500,hunger:99.99});
  v.selectDuty(w,a,'eat_supper');
  v.tick(w);
  assert.equal(a.completedCycles.eat_supper,1);
  assert.equal(a.hunger,50);
  assert.equal(a.order,undefined);
  assert.equal(a.mealHungerAvg,60);
  run(w,400);
  assert.equal(a.mealHungerAvg,60);
  assert.equal(a.ration,false);
  assert.equal(w.food,9);
  assert.equal(a.completedCycles.eat_supper,1);
});
