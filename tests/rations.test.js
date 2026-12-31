'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const v=require('../src/world');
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

test('the last shared meal and reserved aid cannot be taken as a ration',()=>{
  const {w,a}=homestead(true);
  const patient=v.joinVillage(w,'Briar');
  Object.assign(patient,{life:0,down:v.woundTicks,downCause:'hunger'});
  w.food=2;
  setOff(w,a);
  assert.equal(a.ration,false);
  assert.equal(w.food,2);
  assert.equal(v.reservedMeals(w),1);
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

test('an emergency meal satisfies a pending supper order once without paying twice',()=>{
  const {w,a}=homestead(true);
  setOff(w,a);
  Object.assign(a,{x:500,hunger:99.99});
  v.selectDuty(w,a,'eat_supper');
  v.tick(w);
  assert.equal(a.completedCycles.eat_supper,1);
  assert.equal(a.hunger,50);
  assert.equal(a.order,undefined);
  assert.equal(v.selectDuty(w,a,'eat_supper'),false);
  assert.match(a.failedDuty.reason,/not hungry enough/i);
  run(w,400);
  assert.equal(a.ration,false);
  assert.equal(w.food,9);
  assert.equal(a.completedCycles.eat_supper,1);
});
