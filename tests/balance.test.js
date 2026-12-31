'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const v=require('../src/world');
const {yearTicks}=require('../src/work');
const {creature}=require('../src/core');
const duties=require('../mcp/duties');
const monster=require('./monster');
const run=(w,n)=>{for(let i=0;i<n;i++)v.tick(w)};
const reload=w=>v.restore(JSON.parse(JSON.stringify(w)));
function quiet(){
  const w=v.create(1);
  w.actors=w.actors.slice(0,3);
  w.forecast=w.nextAttack=w.family.nextCourt=w.mine.next=10000;
  return w;
}

test('ordinary days count both reserved tunnels and ore in transit, but still accept visitor orders',()=>{
  const w=quiet(),[carpenter,farmer]=w.actors;
  w.tick=150;w.mine.next=0;w.mine.ore=11;w.food=31;
  v.tick(w);
  assert.equal(carpenter.task.job,'mine');
  assert.notEqual(farmer.task.job,'mine');
  w.mine.ore=12;
  const visitor=v.joinVillage(w,'Blue');
  delete visitor.travel;visitor.x=v.pitX;
  assert.ok(v.selectDuty(w,visitor,'mine'));
  assert.equal(visitor.task.job,'mine');
  assert.notEqual(visitor.task.index,carpenter.task.index);
  w.actors=[carpenter,farmer];
  Object.assign(carpenter,{load:'ore',cargo:{amount:3},task:{job:'deliver',x:-143,label:'Hauling ore'}});
  for(const ore of [12,9,8]){
    w.mine.ore=ore;farmer.task=null;farmer.wait=0;
    v.tick(w);
    assert.equal(farmer.task.job==='mine',ore===8);
  }
});

test('with no shelter, timber comes before extra ore and a short patch beats a fresh rebuild',()=>{
  const w=quiet(),[builder,farmer]=w.actors,[ruin,frame,wall]=w.houses;
  w.tick=80;w.wood=0;w.mine.ore=10;w.mine.next=0;
  Object.assign(ruin,{burnedAt:0,build:0,health:0});
  Object.assign(frame,{build:8,ironPaid:true});
  w.actors=[farmer];
  v.tick(w);
  assert.equal(farmer.task.job,'fell');
  w.actors=[builder];builder.x=wall.x;w.wood=3;
  Object.assign(wall,{build:10,health:4});
  run(w,20);
  assert.equal(wall.health,6);
  assert.equal(wall.repairTicks,0);
  assert.equal(w.wood,2);
  assert.equal(ruin.health,0);
  assert.equal(frame.build,8);
});

test('an urgent trip to the mill for supper survives a row of unlit lanterns',()=>{
  const w=quiet(),p=w.actors[1];
  w.tick=865;v.setTimeLock(w,true);
  w.actors=[p];w.houses[0].build=0;w.food=30;
  for(const l of w.lighting.posts)l.lit=false;
  Object.assign(p,{hunger:85,x:-250,task:{job:'relight',id:'post1',x:-288,work:0}});
  for(let i=0;w.food===30&&i<360;i++){
    v.tick(w);
    assert.ok(!p.down);
    if(w.food===30)assert.equal(p.task.job,'eat');
  }
  assert.equal(w.food,29);
  assert.equal(p.hunger,0);
  assert.ok(w.lighting.posts.every(l=>!l.lit));
});

test('a couple can rest or eat before the wedding without losing their match',()=>{
  for(const need of [{rest:120},{hunger:90},{napping:true}]){
    const w=quiet(),[a,b]=w.actors;
    w.tick=409;w.family.nextCourt=0;
    const pair=[a.id,b.id];
    w.family.match={pair,since:5};
    Object.assign(b,need);
    v.tick(w);
    assert.ok(!w.court);
    assert.deepEqual(w.family.match.pair,pair);
    Object.assign(b,{rest:v.restMax,hunger:0,napping:false,task:null,wait:0});
    w.tick=419;
    v.tick(w);
    assert.deepEqual(w.court?.pair,pair);
  }
});

test('a winter pine is claimed, harvested once and credited only on delivery',()=>{
  const w=quiet(),[p,q]=w.actors;
  const date=new Date('2030-01-01T12:00:00Z');
  v.setClockMode(w,'local',date,'UTC');v.setTimeLock(w,true,date);v.setSeasonMode(w,'north',date);
  w.weather='Clear';w.food=3;w.actors=[p,q];
  const pine=w.trees.find(t=>t.type==='Pine'&&t.x===-377);
  w.trees=[pine];p.x=q.x=pine.x;
  v.tick(w);
  assert.equal(p.task.cones,true);
  assert.notEqual(q.task?.id,pine.id);
  assert.equal(v.workClaim(w,p).duty,'gather_pine_nuts');
  w.actors=[p];
  for(let i=0;i<40&&!p.load;i++)v.tick(w);
  assert.equal(p.load,'food');assert.equal(w.food,3);
  assert.equal(pine.nextCones-w.tick,24*v.hour/v.step);
  const copy=reload(w);
  for(const world of [w,copy]){
    run(world,200);
    assert.equal(world.food+Number(world.actors[0].ration),5);
    assert.ok(!world.actors[0].task?.cones);
    assert.equal(world.trees[0].size,1);
  }
  assert.deepEqual(copy,w);
});

test('the last portion waits for a starving patient, even when a hungry neighbor is already home',()=>{
  const w=quiet(),[patient,helper,neighbor]=w.actors;
  w.food=0;patient.hunger=100;patient.life=.1;patient.x=0;patient.wait=4;helper.x=14;
  neighbor.inside=true;neighbor.x=w.houses[0].x;neighbor.hunger=74;
  v.tick(w);run(w,30);
  assert.equal(patient.downCause,'hunger');
  assert.equal(w.stats.rescues,0);
  helper.x=14;w.food=1;
  assert.equal(v.reservedMeals(w),1);
  run(w,v.aidTicks-1);
  assert.equal(w.food,1);assert.ok(patient.down);
  v.tick(w);
  assert.equal(w.food,0);assert.equal(patient.down,0);
  assert.ok(patient.hunger<51&&neighbor.hunger>74);
  assert.equal(w.stats.rescues,1);
});

test('visitor duty contexts distinguish food in stores from portions available for supper',()=>{
  const w=quiet(),[patient]=w.actors;
  w.actors=[patient];patient.hunger=100;patient.life=.1;w.food=0;
  run(w,30);
  const helper=v.joinVillage(w,'Bea');
  delete helper.travel;helper.x=patient.x+8;helper.hunger=60;
  const context=id=>duties(w,helper,id)[0].context;
  const empty=context('rescue');
  assert.equal(empty.foodInStores,0);
  assert.equal(empty.patients[0].foodRequired,1);
  assert.equal(empty.patients[0].reachable,false);
  w.food=1;
  assert.equal(context('rescue').patients[0].reachable,true);
  assert.deepEqual(context('eat_supper'),{food:1,portionsPerMeal:1,reservedForAid:1});
  assert.ok(!v.dutyTasks(w,helper).eat_supper);
  w.food++;
  assert.equal(v.dutyTasks(w,helper).eat_supper.job,'eat');
});

test('a fleeing group fans out at either bank without teleporting or changing slots on reload',()=>{
  for(const sign of [1,-1]){
    const w=quiet(),people=w.actors.slice(0,2),foe=monster(w);
    w.houses[0].build=0;
    for(const p of people)p.x=sign*525;
    w.actors=[...people,foe];
    for(let i=0;i<26;i++){
      foe.x=sign*485;
      const before=people.map(p=>p.x);
      v.tick(w);
      people.forEach((p,j)=>assert.ok(Math.abs(p.x-before[j])<=4));
    }
    assert.ok(people.every(p=>p.action==='Cowering'));
    assert.ok(Math.abs(people[0].x-people[1].x)>=16);
    const copy=reload(w);run(w,4);run(copy,4);
    assert.deepEqual(copy,w);
  }
});

test('a retreating boar does not make the hunter stutter at the edge of range',()=>{
  const w=v.create(8),r=w.actors[2],prey=creature(w,'Boar',149);
  w.actors=[r,prey];r.x=0;r.hunger=0;w.food=12;
  let changes=0,last,fired=false,moved=false;
  for(let i=0;i<54;i++){
    prey.x=149+i*.9;prey.wait=10;
    v.tick(w);
    if(last!==undefined&&r.move!==last)changes++;
    moved||=r.move;last=r.move;
    if(r.shot){fired=true;break}
  }
  assert.ok(fired&&moved);
  assert.ok(changes<=3);
});

test('children keep following one moving parent instead of stopping for a lesson every other tick',()=>{
  const w=quiet(),[p,q,child]=w.actors;
  Object.assign(child,{age:15,birthday:-15*yearTicks,style:6,role:'Teen',x:-156,parents:[{id:p.id},{id:q.id}]});
  for(const [person,x] of [[p,-143],[q,-140]]){
    Object.assign(person,{x,hunger:0,task:{job:'stroll',x:40,label:'Walking'}});
  }
  for(let i=0;i<55;i++){
    v.tick(w);
    assert.equal(child.action,'Following Rowan');
  }
  assert.ok(child.x>-110);
});
