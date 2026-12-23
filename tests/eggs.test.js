'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const v=require('../src/world');
const backup=require('../src/backup');

function yard(){
  const w=v.create(1);
  w.actors=w.actors.filter(p=>p.kind==='Hen');
  w.forecast=w.nextAttack=1e6;
  return w;
}
// Keep the same flock throughout the test, even after a long night.
function advance(w,ticks){
  const actors=new Set(w.actors);
  for(let i=0;i<ticks;i++){
    v.tick(w);
    w.actors=w.actors.filter(a=>actors.has(a));
  }
}
const eggs=w=>v.resources(w).eggsInNests;

test('two hens walk to nests and lay once each per day, including after saving mid-visit',()=>{
  const w=yard();
  const [west,east]=w.actors;
  advance(w,70);
  assert.equal(eggs(w),0);
  assert.equal(east.action,'Laying an egg');
  assert.equal(w.nests.find(n=>n.id===east.nesting.id).x,east.x);
  const copy=backup.read(backup.write(w,{}),v).world;
  advance(w,160);
  advance(copy,160);
  assert.deepEqual(copy.nests,w.nests);
  assert.deepEqual(w.nests.map(n=>n.eggs),[1,0,1]);
  assert.equal(west.laidDay,1);
  assert.equal(east.laidDay,1);
  assert.equal(w.food,10);
  advance(w,1400);
  assert.ok(v.dark(w)&&w.actors.every(a=>a.resting));
  assert.equal(eggs(w),2);
  advance(w,3000);
  assert.equal(v.day(w),3);
  assert.equal(eggs(w),6);
  assert.equal(west.laidDay,3);
  assert.equal(east.laidDay,3);
});

test('a locked morning, a shared nest and a reload cannot give one hen extra eggs',()=>{
  let w=yard();
  delete w.nests;
  w=v.restore(w);
  assert.equal(eggs(w),0);
  v.setTimeLock(w,true);
  w.actors.forEach(a=>a.home=a.x=w.nests[0].x);
  advance(w,1);
  assert.equal(w.actors.filter(a=>a.nesting).length,1);
  advance(w,150);
  assert.equal(w.nests[0].eggs,2);
  w=backup.read(backup.write(w,{}),v).world;
  w.speed=10;
  advance(w,2300);
  assert.equal(eggs(w),2);
  w.actors=[];
  advance(w,30);
  assert.equal(eggs(w),2);
});

test('local time allows a new egg on the next morning, including in rain',()=>{
  const w=yard(),date=s=>new Date('2026-02-'+s+'Z');
  v.setClockMode(w,'local',date('10T10:30:00'),'UTC');
  w.weather='Rain';
  advance(w,200);
  assert.equal(eggs(w),2);
  v.refreshClock(w,date('11T00:05:00'));
  advance(w,200);
  assert.equal(eggs(w),2);
  v.refreshClock(w,date('11T10:00:00'));
  advance(w,200);
  assert.equal(eggs(w),4);
});

test('a chick cannot lay and a startled hen has to return to finish laying',()=>{
  const w=yard(),[hen,chick]=w.actors;
  v.setTimeLock(w,true);
  hen.x=w.nests[0].x;
  chick.born=1;
  advance(w,20);
  assert.equal(hen.action,'Laying an egg');
  const fox=v.create(1).actors.find(a=>a.kind==='Fox');
  fox.x=hen.x-10;
  w.actors.push(fox);
  advance(w,1);
  assert.ok(!hen.nesting&&hen.flight);
  assert.equal(eggs(w),0);
  w.actors.pop();
  advance(w,200);
  assert.equal(eggs(w),1);
  assert.equal(chick.laidDay,undefined);
});

test('residents leave eggs in the nest above 30 food and add food only on delivery',()=>{
  const w=v.create(5),p=w.actors.find(a=>a.role==='Farmer'),nest=w.nests[0];
  w.actors=[p];w.food=31;nest.eggs=2;
  p.x=nest.x+9;
  advance(w,5);
  assert.notEqual(p.task?.job,'gather');
  assert.equal(nest.eggs,2);
  w.food=30;p.task=null;p.x=nest.x+9;
  advance(w,v.workTicks.gather);
  assert.equal(p.load,'eggs');
  assert.equal(nest.eggs,0);
  assert.equal(w.food,30);
  assert.equal(w.grain,0);
  for(let i=0;i<50&&p.cargo;i++)advance(w,1);
  assert.ok(!p.cargo);
  assert.equal(w.food,32);
  assert.equal(w.grain,0);
  assert.equal(w.daily.rows[p.id].food,2);
  assert.match(w.events[0].msg,/brought home 2 eggs/);
});
