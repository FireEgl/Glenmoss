'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const v=require('../src/world');
const duties=require('../mcp/duties');
const monster=require('./monster');
const run=(w,n)=>{for(let i=0;i<n;i++)v.tick(w)};

function workshop(){
  const w=v.create(11);
  v.setTimeLock(w,true);
  w.forecast=w.nextAttack=1e5;
  w.actors=[];
  w.crops=[w.crops[0]];
  const a=v.joinVillage(w,'Nova');
  a.x=w.crops[0].x;delete a.travel;a.hunger=0;
  return {w,a};
}

test('a visiting worker walks in from a bank, finishes a cottage, and leaves the residents in place',()=>{
  const w=v.create(12),residents=w.actors.filter(p=>p.role);
  w.forecast=2000;v.setTimeLock(w,true);
  const a=v.joinVillage(w,'Aurora');
  assert.equal(Math.abs(a.x),v.entry);
  assert.equal(a.action,'Arriving from the west');
  assert.ok(v.selectDuty(w,a,'build'));
  assert.equal(a.task.id,w.houses[1].id);
  for(let i=0;i<1200&&!a.story.homes;i++)v.tick(w);
  assert.equal(a.story.homes,1);
  assert.equal(w.houses[1].build,10);
  assert.ok(w.mine.used>0);
  v.leaveVillage(w,a);
  assert.ok(!w.actors.includes(a));
  assert.ok(residents.every(p=>w.actors.includes(p)));
});

test('duty queries are read-only, competing workers recheck claims, and supplies require delivery',()=>{
  const {w,a}=workshop(),b=v.joinVillage(w,'Sky');
  const before=JSON.stringify(w);
  assert.ok(v.dutyTasks(w,a).harvest&&v.dutyTasks(w,b).harvest);
  assert.equal(JSON.stringify(w),before);
  assert.ok(v.selectDuty(w,a,'harvest'));
  assert.ok(v.selectDuty(w,b,'harvest'));
  assert.equal(b.duty,'harvest');
  assert.equal(b.task,null);
  assert.equal(duties(w,b,'harvest')[0].state,'waiting');
  assert.ok(!v.selectDuty(w,b,'constructor'));
  v.leaveVillage(w,b);
  const food=w.food;
  run(w,28);
  assert.equal(w.crops[0].growth,0);
  assert.equal(w.food,food);
  assert.ok(a.cargo);
  assert.ok(v.selectDuty(w,a,'guard'));
  assert.equal(a.task.job,'deliver');
  assert.equal(duties(w,a,'guard')[0].state,'waiting');
  assert.ok(v.selectDuty(w,a,'harvest'));
  run(w,60);
  assert.equal(a.delivered.food,1);
  assert.equal(a.delivered.grain,1);
  assert.equal(w.food,food+1);
  assert.equal(a.duty,'harvest');
  assert.equal(a.task.job,'watch');
  w.crops[0].growth=1;
  run(w,100);
  assert.equal(w.stats.harvests,2);
  w.food=32;
  w.crops[0].growth=1;
  assert.ok(v.dutyTasks(w,a).harvest);
});

test('assignments perform real planting, watering, weeding, picking and logging jobs',()=>{
  for(const duty of ['plant','water','weed','pick_apples','chop_wood']){
    const {w,a}=workshop(),c=w.crops[0];
    c.growth=duty==='plant'?0:.25;c.water=.15;
    assert.ok(v.selectDuty(w,a,duty),duty);
    const tree=w.trees.find(t=>t.id===a.task.id);
    a.x=a.task.x;
    run(w,41);
    if(duty==='plant')assert.ok(c.growth>0);
    if(duty==='weed')assert.ok(c.growth>.36);
    if(duty==='water')assert.ok(c.water>.9);
    if(duty==='pick_apples'){assert.equal(tree.fruit,0);assert.equal(a.load,'food')}
    if(duty==='chop_wood'){assert.equal(tree.size,0);assert.equal(a.load,'wood')}
    c.growth=1;
    assert.ok(!v.dutyTasks(w,a).weed&&!v.dutyTasks(w,a).water);
  }
});

test('shortages reflect paid sections and unavailable supplies block repair and rebuilding',()=>{
  const {w,a}=workshop(),[h,ruin]=w.houses;
  w.tick=60;w.food=3;w.wood=w.mine.ore=0;
  h.health=81;
  Object.assign(ruin,{burnedAt:1,build:3,health:33,repairTicks:3,ironPaid:true});
  const r=v.resources(w);
  assert.deepEqual(r.shortages,{food:6,timber:17,iron:2});
  assert.deepEqual(r.projects[1],{cottage:2,job:'rebuild',progress:33,timber:6,iron:0});
  assert.ok(v.selectDuty(w,a,'repair'));
  assert.equal(duties(w,a,'repair')[0].state,'waiting');
  assert.ok(v.selectDuty(w,a,'rebuild')); // paid through 40%
  a.x=ruin.x;run(w,67);
  assert.equal(ruin.health,40);
  assert.ok(!v.dutyTasks(w,a).rebuild);
  w.wood=w.mine.ore=1;
  assert.ok(v.selectDuty(w,a,'repair'));
  a.x=h.x;run(w,190);
  assert.equal(h.health,100);
  assert.equal(a.story.repairs,1);
  assert.equal(w.wood+w.mine.ore,0);
});

test('a visit can book the mine, safely return with iron and release it on departure',()=>{
  const {w,a}=workshop();
  w.mine.next=0;w.mine.seed=1;a.x=v.pitX;
  assert.ok(v.selectDuty(w,a,'mine'));
  const b=v.joinVillage(w,'Quill');
  assert.ok(v.selectDuty(w,b,'mine'));
  assert.equal(b.task,null);
  assert.equal(duties(w,b,'mine')[0].state,'waiting');
  run(w,12);
  assert.ok(a.depth>0);
  const queued=duties(w,a,'sleep')[0];
  assert.equal(queued.state,'waiting');
  assert.ok(queued.estimatedSeconds>duties(w,a,'mine')[0].estimatedSeconds);
  assert.ok(v.selectDuty(w,a,'auto'));
  assert.equal(a.task.job,'mine');
  for(let i=0;i<600&&!a.delivered.ore;i++)v.tick(w);
  assert.ok(a.delivered.ore>=2);
  assert.equal(a.depth,0);
  assert.equal(a.completedCycles.mine,1);
  assert.equal(a.duty,'auto');
  v.leaveVillage(w,b);
  v.leaveVillage(w,a);
  assert.equal(v.resources(w).mine.occupied,false);
});

test('visitors guard, take damage and need help like residents',()=>{
  const {w,a}=workshop(),m=monster(w);
  assert.ok(v.selectDuty(w,a,'guard'));
  m.x=a.x+80;w.actors.push(m);
  run(w,8);
  assert.ok(w.arrows.some(shot=>shot.owner===a.id)||m.life<8);
  w.arrows=[];m.x=a.x+3;m.cd=0;a.life=1;
  v.tick(w);
  assert.ok(a.down);
  assert.deepEqual(v.dutyTasks(w,a),{});
  w.actors=[a];
  run(w,v.woundTicks);
  assert.ok(a.dead);
  assert.ok(w.family.bodies[0].agent);
});

test('an agent on guard does not occupy the ranger vacancy or join the family tree',()=>{
  const w=v.create(3),[p,q,r]=w.actors;
  const recruit={...v.create(44).actors[0],id:w.next++,role:'Forester',kind:'Sky',style:2};
  const a=v.joinVillage(w,'Nova');
  w.actors=[p,q,r,recruit,a];
  w.tick=9;r.age=64;r.birthday=10-65*240;
  assert.ok(v.selectDuty(w,a,'guard'));
  v.tick(w);
  assert.equal(recruit.role,'Ranger');
  assert.equal(r.role,'Retired ranger');
  assert.equal(a.role,'AI villager');
  assert.equal(v.resources(w).residents,4);
  assert.equal(v.resources(w).visitors,1);
  assert.equal(a.spouse,undefined);
});

test('every duty is selectable even with no targets, a full pantry, storms and a locked night',()=>{
  const {w,a}=workshop();
  w.timeLock.seconds=0;w.weather='Storm';w.food=65;w.wood=20;w.mine.ore=35;
  w.mine.next=1e6;
  const before=JSON.stringify(w),catalog=duties(w,a);
  assert.equal(JSON.stringify(w),before);
  assert.equal(catalog.length,13);
  for(const job of catalog){
    assert.ok(v.selectDuty(w,a,job.id));
    assert.equal(a.duty,job.id);
    assert.ok(job.estimatedSeconds>0);
  }
  for(const id of ['harvest','chop_wood','mine']){
    assert.equal(catalog.find(j=>j.id===id).state,'ready');
    v.selectDuty(w,a,id);
    assert.equal(a.task.job,v.dutyJobs[id]);
  }
  v.selectDuty(w,a,'plant');
  run(w,15);
  assert.equal(a.task.job,'watch');
  w.crops[0].growth=0;
  run(w,40);
  assert.ok(w.crops[0].growth>0);
  assert.equal(a.completedCycles.plant,1);
});

test('estimates allow for travel, mine excavation, hungry patrols, work and hauling at different speeds',()=>{
  for(const id of Object.keys(v.dutyJobs)){
    const {w,a}=workshop();
    a.x=610;a.hunger=100;a.rest=0;
    w.wood=15;w.mine.seed=1;w.mine.blockage={index:4,y:41,cleared:0};
    if(id==='plant')w.crops[0].growth=0;
    if(id==='water'||id==='weed'){w.crops[0].growth=.1;w.crops[0].water=.2}
    if(id==='repair')w.houses[0].health=13;
    if(id==='rebuild')Object.assign(w.houses[1],{build:0,health:0,burnedAt:0});
    const job=duties(w,a,id)[0];
    assert.equal(job.state,'ready',id);
    w.speed=10;
    const fast=duties(w,a,id)[0];
    assert.ok(fast.estimatedSeconds<job.estimatedSeconds&&fast.estimatedSeconds*10>=job.estimatedSeconds,id);
    if(id==='auto')continue; // Continuous village routine has a review interval.
    assert.ok(v.selectDuty(w,a,id));
    for(let i=0;i<job.estimatedSeconds/v.step&&!a.completedCycles[id];i++)v.tick(w);
    assert.equal(a.completedCycles[id],1,id+' · '+a.action);
    if(['mine','harvest','pick_apples','chop_wood'].includes(id)){
      assert.ok(!a.cargo);
      assert.ok(Object.values(a.delivered).some(n=>n>0));
    }
  }
});

test('daytime sleep waits for shelter, moves out of a ruined home and can be cancelled',()=>{
  const {w,a}=workshop(),[home,other]=w.houses;
  home.build=0;a.x=home.x;a.rest=0;
  assert.ok(v.selectDuty(w,a,'sleep'));
  assert.equal(duties(w,a,'sleep')[0].state,'waiting');
  run(w,15);
  assert.ok(!a.inside);
  assert.equal(a.rest,0);
  home.build=10;
  run(w,25);
  assert.ok(a.inside&&a.rest>0);
  assert.match(a.action,/Sleeping/);
  const before=a.rest;
  home.build=0;other.build=10;
  run(w,10);
  assert.ok(!a.inside&&a.rest<before);
  assert.equal(a.task.x,other.x);
  v.selectDuty(w,a,'guard');
  assert.equal(a.resumeDuty,undefined);
  assert.equal(a.completedCycles.sleep,undefined);
});
