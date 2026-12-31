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

function raid(kind){
  const w=v.create(1),nest=w.nests[0],a=w.actors.find(p=>p.kind===kind);
  w.actors=[a];w.forecast=w.nextAttack=1e6;
  v.setTimeLock(w,true);
  a.home=a.x=nest.x-25;a.wait=a.cd=0;
  nest.eggs=2;
  return {w,nest,a};
}

test('foxes, squirrels and boars walk to the nest and steal once per day, even across a save',()=>{
  for(const kind of ['Fox','Squirrel','Boar']){
    const {w,nest,a}=raid(kind);
    advance(w,1);
    assert.ok(a.move&&a.x<nest.x);
    assert.equal(eggs(w),2);
    for(let i=0;i<40&&nest.eggs===2;i++)advance(w,1);
    assert.equal(a.x,nest.x);
    assert.equal(eggs(w),1);
    assert.equal(w.food,10);
    assert.equal(w.events[0].msg,'A '+kind.toLowerCase()+' stole an egg.');
    assert.equal(w.events[0].x,nest.x);
    const copy=backup.read(backup.write(w,{}),v).world;
    advance(copy,2200);
    assert.equal(eggs(copy),1);
    v.setTimeLock(copy,false);
    v.setClockMode(copy,'local',new Date('2026-02-10T12:00:00Z'),'UTC');
    v.refreshClock(copy,new Date('2026-02-11T12:00:00Z'));
    const thief=copy.actors[0];
    thief.x=nest.x;thief.wait=thief.cd=0;
    advance(copy,1);
    assert.equal(eggs(copy),0);
  }
});

test('a fox spots a distant nest, stops to eat and still bolts from danger',()=>{
  const {w,nest,a}=raid('Fox');
  a.home=a.x=nest.x-90;
  advance(w,1);
  assert.equal(a.action,'Sneaking up to a nest');
  assert.equal(nest.eggs,2);
  for(let i=0;i<100&&!a.feeding;i++)advance(w,1);
  assert.equal(a.feeding.item,'egg');
  assert.equal(nest.eggs,1);
  advance(w,8);
  assert.equal(a.x,nest.x);
  const visitor=v.joinVillage(w,'Fern');
  visitor.x=a.x-10;delete visitor.travel;
  advance(w,1);
  assert.ok(a.flight);
  assert.equal(a.feeding,undefined);
});

test('squirrels seek apples before nearby crops and eat one per visit, including across a save',()=>{
  const {w,a,nest}=raid('Squirrel');
  nest.eggs=0;
  const tree=w.trees.find(t=>t.x===-229),crop=w.crops[0];
  for(const t of w.trees)if(t!==tree)t.fruit=0;
  a.home=a.x=crop.x;
  advance(w,1);
  assert.equal(a.action,'Seeking apples');
  assert.ok(a.x<crop.x);
  assert.equal(tree.fruit,4);
  for(let i=0;i<140&&!a.feeding;i++)advance(w,1);
  assert.equal(a.feeding.item,'apple');
  assert.equal(tree.fruit,3);
  assert.equal(crop.growth,1);
  const copy=backup.read(backup.write(w,{}),v).world;
  advance(copy,15);
  assert.equal(copy.actors[0].x,a.x);
  assert.deepEqual(copy.actors[0].feeding,a.feeding);
  advance(copy,20);
  assert.equal(copy.actors[0].feeding,undefined);
  assert.equal(copy.trees.find(t=>t.id===tree.id).fruit,3);
});

test('losing the final apple to a squirrel releases the picker without crediting food',()=>{
  const {w,a,nest}=raid('Squirrel'),p=v.joinVillage(w,'Finch');
  nest.eggs=0;
  const tree=w.trees.find(t=>t.x===-229);
  for(const t of w.trees)t.fruit=t===tree?1:0;
  a.home=a.x=tree.x;
  p.x=tree.x+90;p.ration=true;delete p.travel;
  assert.ok(v.selectDuty(w,p,'pick_apples'));
  advance(w,1);
  assert.equal(tree.fruit,0);
  assert.equal(p.order,undefined);
  assert.match(p.failedDuty.reason,/No apples/);
  assert.equal(w.food,10);
});

test('two hungry animals reaching the same last egg cause only one theft',()=>{
  const {w,nest,a}=raid('Squirrel');
  const boar=v.create(1).actors.find(p=>p.kind==='Boar');
  w.actors.push(boar);
  nest.eggs=1;
  a.x=boar.x=nest.x;boar.wait=boar.cd=0;
  advance(w,1);
  assert.equal(eggs(w),0);
  assert.equal(w.events.filter(e=>e.msg.includes('stole an egg')).length,1);
  assert.equal(boar.stoleEggDay,undefined);
});

test('a collector at the nest scares off a thief and delivers the egg only once',()=>{
  const {w,nest,a}=raid('Boar');
  nest.eggs=1;
  const p=v.joinVillage(w,'Finch');
  p.x=nest.x;p.ration=true;delete p.travel;
  v.selectDuty(w,p,'collect_eggs');
  advance(w,1);
  assert.ok(a.flight);
  advance(w,80);
  assert.equal(eggs(w),0);
  assert.equal(a.stoleEggDay,undefined);
  assert.equal(p.delivered.food,1);
  assert.equal(w.food,11);
});

test('losing the last egg releases the claim and a visitor can continue only at another full nest',()=>{
  for(const other of [0,1]){
    const {w,nest,a}=raid('Squirrel'),p=v.joinVillage(w,'Finch');
    nest.eggs=1;w.nests[2].eggs=other;
    p.x=nest.x+95;p.ration=true;delete p.travel;
    v.selectDuty(w,p,'collect_eggs');
    assert.equal(p.task.id,nest.id);
    advance(w,30);
    assert.equal(nest.eggs,0);
    assert.equal(p.delivered.food,0);
    assert.equal(w.food,10);
    if(other)assert.equal(p.task.id,w.nests[2].id);
    else{
      assert.ok(!p.order&&!p.task);
      assert.match(p.failedDuty.reason,/nests are empty/);
    }
  }
});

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
