'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const sim=require('../src/world');
const {sleepTask}=require('../src/survival');
const {observeOrder,carry}=require('../src/orders');
const {damage}=require('../src/combat');
const {creature,dayTicks}=require('../src/core');
const {yearTicks,streamX,douseX}=require('../src/work');
const duties=require('../mcp/duties');
const monster=require('./monster');
const {status,viewerActor}=require('../mcp/visitor');
const {visitorCaption}=require('../src/frames');

function village(){
  const w=sim.create(11,{visitorsOnly:true});
  sim.setTimeLock(w,true);
  w.actors=[];w.forecast=w.nextAttack=1e6;
  const a=sim.joinVillage(w,'Briar');
  delete a.travel;
  a.x=w.houses[0].x;
  return {w,a};
}

test('a resident and visitor reuse their water on a nearby roof first, then a tree, without overbooking',()=>{
  const {w,a}=village(),[first,next]=w.houses,tree=w.trees.find(b=>b.x===-56);
  const resident=sim.create(11).actors[0];
  resident.id=w.next++;w.actors.unshift(resident);
  resident.x=streamX(resident.style);a.x=streamX(a.style);
  Object.assign(first,{health:4,fire:60,fireAge:0,spread:true});
  assert.ok(sim.selectDuty(w,a,'fight_fire'));
  const watch=observeOrder(w,a);
  while(w.tick<19)sim.tick(w);
  for(const p of [resident,a])assert.ok(p.task.phase==='carry'&&p.task.id===first.id);
  Object.assign(next,{build:10,fire:30,fireAge:0,spread:true});
  Object.assign(tree,{fire:30,fireAge:0,spread:true});
  sim.tick(w);
  assert.equal(first.burnedAt,w.tick);
  assert.equal(resident.task.id,next.id);
  assert.equal(a.order.fireTarget,tree.id);
  assert.equal(watch(),undefined);
  const eta=duties(w,a,'fight_fire')[0].estimatedSeconds;
  const deadline=w.tick+eta/sim.step;
  while(w.tick<120&&(tree.fire||next.fire)){
    for(const p of [resident,a])if(p.task?.job==='douse')assert.equal(p.task.phase,'carry');
    sim.tick(w);
    if(w.tick>=deadline)assert.ok(tree.soakedUntil);
  }
  assert.ok(tree.soakedUntil&&next.soakedUntil);
  assert.deepEqual(watch(),{outcome:'completed'});
});

test('a tree that burns to a stump redirects water only until it actually leaves the bucket',()=>{
  for(const thrown of [false,true]){
    const {w,a}=village(),tree=w.trees.find(b=>b.x===-56),next=w.trees.find(b=>b.x===-202);
    a.x=streamX(a.style);
    Object.assign(tree,{fire:30,fireAge:0,spread:true});
    assert.ok(sim.selectDuty(w,a,'fight_fire'));
    const work=thrown?4:0;
    while(w.tick<80&&!(a.task?.phase==='carry'&&a.task.work===work))sim.tick(w);
    assert.equal(w.fx.some(f=>f.type==='bucket'),thrown);
    Object.assign(next,{fire:30,fireAge:0,spread:true});
    tree.fireAge=27;
    w.tick=Math.ceil((w.tick+1)/10)*10-1;
    sim.tick(w);
    assert.equal(tree.size,0);
    assert.equal(a.task.id,next.id);
    assert.equal(a.task.phase,thrown?'fill':'carry');
    assert.equal(a.task.work,0);
  }
});

function redirectedBucket(){
  const {w,a}=village(),[first,next]=w.houses;
  a.x=streamX(a.style);
  Object.assign(first,{health:4,fire:60,fireAge:0,spread:true});
  Object.assign(next,{build:10,fire:30,fireAge:0,spread:true});
  assert.ok(sim.selectDuty(w,a,'fight_fire',1));
  while(w.tick<20)sim.tick(w);
  assert.equal(a.failedDuty.cottage,1);
  assert.equal(a.task.phase,'carry');
  assert.equal(a.task.id,next.id);
  return {w,a,next,trip:a.task};
}

test('a new firefighting order for the same destination takes over a spare bucket',()=>{
  for(const cottage of [2,undefined]){
    const {w,a,next,trip}=redirectedBucket();
    assert.ok(sim.selectDuty(w,a,'fight_fire',cottage));
    assert.equal(a.order.fireTarget,next.id);
    assert.equal(a.task,trip);
    while(w.tick<100&&next.fire)sim.tick(w);
    assert.ok(next.soakedUntil);
    assert.equal(a.completedCycles.fight_fire,1);
  }
});

test('a queued rescue waits for the bucket even if it was already thrown',()=>{
  for(const thrown of [false,true]){
    const {w,a,next,trip}=redirectedBucket();
    if(thrown)while(w.tick<100&&!w.fx.some(f=>f.type==='bucket'))sim.tick(w);
    assert.equal(!!status(a,w).carrying,!thrown);
    const patient=sim.joinVillage(w,'Rue');
    delete patient.travel;
    Object.assign(patient,{x:60,down:sim.woundTicks,life:0});
    assert.ok(sim.selectDuty(w,a,'rescue'));
    while(next.fire&&w.tick<110){
      assert.equal(a.task,trip);
      assert.equal(a.order.duty,'rescue');
      sim.tick(w);
    }
    assert.ok(next.soakedUntil);
    sim.tick(w);
    assert.equal(a.task.job,'rescue');
    assert.equal(a.task.id,patient.id);
  }
});

test('a different fire target cannot claim or cancel a redirected bucket',()=>{
  for(const lost of [false,true]){
    const {w,a,next,trip}=redirectedBucket();
    const other=Object.assign(w.houses[2],{build:10,fire:30,fireAge:0,health:lost?4:100,spread:true});
    assert.ok(sim.selectDuty(w,a,'fight_fire',3));
    const queued=duties(w,a,'fight_fire')[0];
    assert.equal(queued.cottage,3);
    assert.equal(queued.state,'waiting');
    while(next.fire&&w.tick<100){
      assert.equal(a.task,trip);
      sim.tick(w);
    }
    assert.ok(next.soakedUntil);
    assert.equal(a.completedCycles.fight_fire,undefined);
    if(lost){
      assert.equal(a.failedDuty.cottage,3);
      assert.equal(a.order,undefined);
    }else{
      sim.tick(w);
      assert.equal(a.order.fireTarget,other.id);
      assert.equal(a.order.doused,undefined);
      assert.equal(a.task.phase,'fill');
      while(other.fire&&w.tick<350)sim.tick(w);
      assert.ok(other.soakedUntil);
      assert.equal(a.completedCycles.fight_fire,1);
    }
  }
});

test('a spare bucket after shared credit saves one trip but never starts a new order',()=>{
  const {w,a}=village(),[first,next]=w.houses;
  const helper=sim.create(11).actors[0];
  helper.id=w.next++;w.actors.push(helper);
  Object.assign(first,{fire:30,fireAge:0,spread:true});
  Object.assign(next,{fire:60,fireAge:0,spread:true,build:10});
  assert.ok(sim.selectDuty(w,a,'fight_fire',1));
  a.order.fireTarget=first.id;a.order.doused=true;
  a.x=0;helper.x=douseX(first,helper.style);
  a.task={job:'douse',id:first.id,x:douseX(first,a.style),phase:'carry',work:0};
  helper.task={job:'douse',id:first.id,x:helper.x,phase:'carry',work:sim.workTicks.douse-1};
  sim.tick(w);
  assert.ok(first.soakedUntil);
  assert.equal(a.completedCycles.fight_fire,1);
  assert.equal(a.order,undefined);
  assert.equal(a.task.id,next.id);
  assert.equal(a.task.phase,'carry');
  w.actors=[a];
  for(let i=0;i<100;i++)sim.tick(w);
  assert.equal(next.fire,30);
  assert.equal(a.completedCycles.fight_fire,1);
  assert.ok(!a.task);
});

test('an idle reader reports idle to MCP and preserves the legacy viewer snapshot',()=>{
  const {w,a}=village();
  sim.tick(w);
  const before=structuredClone(a);
  assert.equal(status(a,w).duty,'idle');
  assert.equal(status(a,w).sleeping,false);
  assert.equal(viewerActor(a).duty,'sleep');
  assert.equal(visitorCaption(a),undefined);
  assert.deepEqual(a,before);
  assert.equal(a.action,'Reading a book');
  assert.equal(a.task,null);
  assert.equal(a.order,undefined);
  assert.ok(!('duty' in a));
});

test('a nap can start before its order and continue after the order ends',()=>{
  const {w,a}=village();
  a.rest=600;
  sim.tick(w);
  const nap=a.task;
  assert.equal(nap.job,'sleep');
  assert.equal(a.order,undefined);
  assert.equal(status(a,w).duty,'idle');
  assert.equal(a.dutyTicks,0);
  assert.ok(sim.selectDuty(w,a,'sleep'));
  const order=a.order,watch=observeOrder(w,a);
  assert.equal(order.duty,'sleep');
  assert.equal(status(a,w).duty,'sleep');
  assert.equal(status(a,w).idle,false);
  assert.equal(a.task,nap);
  for(let i=0;i<500&&a.order;i++)sim.tick(w);
  assert.deepEqual(watch(),{outcome:'completed'});
  assert.equal(a.order,undefined);
  assert.equal(a.task,nap);
  assert.ok(a.inside&&a.stayAsleep);
  assert.equal(status(a,w).duty,'idle');
  assert.equal(status(a,w).idle,true);
  const worked=a.dutyTicks;
  assert.ok(worked>0);
  assert.ok(sim.selectDuty(w,a,'sleep'));
  assert.equal(a.order,undefined);
  assert.equal(a.task,nap);
  sim.tick(w);
  assert.equal(a.dutyTicks,worked);
  assert.deepEqual(a.completedCycles,{sleep:1});
  assert.ok(sim.selectDuty(w,a,'guard'));
  assert.equal(a.order.duty,'guard');
  assert.ok(!a.stayAsleep);
});

for(const duty of ['sleep','eat_supper']){
  test(duty+' falls back to automatic selection for an unavailable cottage',()=>{
    for(const patch of [{build:5},{build:0,health:0,burnedAt:1},{build:10,fire:60},{build:10,health:5}]){
      const {w,a}=village(),[home,other]=w.houses;
      Object.assign(other,patch);
      assert.ok(sim.selectDuty(w,a,duty,2));
      assert.equal(a.order.cottage,undefined);
      assert.equal(a.task.x,home.x);
      assert.equal(duties(w,a,duty)[0].x,home.x);
    }
  });

  test(duty+' switches homes without losing the order if the chosen cottage becomes unsafe mid-walk',()=>{
    const {w,a}=village(),[home,other]=w.houses;
    other.build=10;
    assert.ok(sim.selectDuty(w,a,duty,2));
    const order=a.order,watch=observeOrder(w,a);
    for(let i=0;i<20;i++)sim.tick(w);
    assert.equal(a.task.x,other.x);
    assert.ok(a.x>home.x+3);
    other.health=5;
    sim.tick(w);
    assert.equal(a.order,order);
    assert.match(watch().reason,/Cottage 2 is no longer safe/);
    assert.equal(a.order.cottage,undefined);
    assert.equal(a.task.x,home.x);
    assert.equal(duties(w,a,duty)[0].x,home.x);
    assert.equal(duties(w,a,duty)[0].cottage,1);
    other.health=100;
    for(let i=0;i<100&&a.order;i++)sim.tick(w);
    assert.deepEqual(watch(),{outcome:'completed'});
    assert.ok(a.inside&&Math.abs(a.x-home.x)<=3);
    assert.equal(order.cottage,1);
    assert.equal(status(a,w).cottage,1);
    a.inside=false;
    assert.equal(status(a,w).cottage,undefined);
  });

  test(duty+' keeps a visitor inside the current shelter when danger blocks a requested move',()=>{
    const {w,a}=village(),[home,other]=w.houses;
    other.build=10;
    a.inside=true;
    w.actors.push(Object.assign(monster(w),{x:a.x+45}));
    assert.ok(sim.selectDuty(w,a,duty,2));
    for(let i=0;i<40&&a.order;i++){
      sim.tick(w);
      assert.ok(a.inside&&a.x===home.x);
    }
    assert.equal(a.completedCycles[duty],1);
  });
}

test('choosing another bedroom moves both an automatic napper and a fully rested sleeper',()=>{
  const {w,a}=village(),[first,second]=w.houses;
  second.build=10;
  a.rest=sim.restMax/3;
  sim.tick(w);
  assert.ok(a.inside&&a.task.x===first.x&&!a.order);
  for(const cottage of [2,1]){
    const home=w.houses[cottage-1];
    assert.ok(sim.selectDuty(w,a,'sleep',cottage));
    assert.equal(a.task.x,home.x);
    assert.match(duties(w,a,'sleep')[0].description,new RegExp('Heading to cottage '+cottage));
    assert.ok(a.order);
    for(let i=0;i<800&&a.order;i++)sim.tick(w);
    assert.ok(a.stayAsleep&&a.inside&&Math.abs(a.x-home.x)<=3);
    assert.ok(sim.selectDuty(w,a,'sleep',cottage));
    assert.equal(a.order,undefined);
  }
  assert.equal(a.completedCycles.sleep,2);
});

test('a cottage preference still allows supper at the mill when there is no safe bed',()=>{
  const {w,a}=village();
  w.houses[0].build=0;
  assert.equal(sim.selectDuty(w,a,'sleep',1),false);
  assert.match(a.failedDuty.reason,/No safe cottage/);
  assert.ok(sim.selectDuty(w,a,'eat_supper',1));
  const order=a.order;
  assert.equal(a.task.x,220);
  assert.equal(duties(w,a,'eat_supper')[0].cottage,undefined);
  for(let i=0;i<300&&a.order;i++)sim.tick(w);
  assert.equal(a.completedCycles.eat_supper,1);
  assert.ok(!a.inside);
  assert.equal(status(a,w).cottage,undefined);
  assert.equal(order.cottage,undefined);
});

test('a sleep order follows a safe detour and stops when both routes are blocked',()=>{
  const {w,a}=village(),[near,far]=w.houses;
  far.build=10;
  a.x=near.x+45;
  assert.equal(a.rest,sim.restMax);
  assert.ok(sim.selectDuty(w,a,'sleep'));
  const watch=observeOrder(w,a);
  assert.equal(a.task.x,near.x);
  w.actors.push(Object.assign(monster(w),{x:near.x+13}));
  sim.tick(w);
  assert.equal(a.fear.mode,'shelter');
  assert.equal(a.task.x,far.x);
  assert.equal(duties(w,a,'sleep')[0].x,far.x);
  assert.equal(watch(),undefined);
  w.actors.push(Object.assign(monster(w),{x:a.x+38}));
  sim.tick(w);
  assert.equal(watch().outcome,'failed');
  assert.match(watch().reason,/Cowering/);
  assert.equal(a.order,undefined);
  assert.equal(a.completedCycles.sleep,undefined);
});

test('food in a delivery cannot stand in for a personal ration on a starvation rescue',()=>{
  const {w,a}=village(),patient=sim.joinVillage(w,'Rue');
  delete patient.travel;
  Object.assign(patient,{x:60,down:sim.woundTicks,life:0,downCause:'hunger',hunger:100});
  w.food=0;
  a.x=0;
  carry(w,a,'food',2,0,'harvest');
  const trip=a.task;
  assert.equal(sim.selectDuty(w,a,'rescue'),false);
  assert.match(a.failedDuty.reason,/Rue.*carried ration/);
  assert.equal(a.task,trip);
  assert.equal(a.cargo.amount,2);
  assert.ok(sim.selectDuty(w,a,'eat_supper'));
  assert.equal(a.task,trip);
  assert.equal(a.order.duty,'eat_supper');
});

test('a queued assignment survives the completion of a previous delivery',()=>{
  const {w,a}=village();
  a.x=w.crops[0].x;
  assert.ok(sim.selectDuty(w,a,'harvest'));
  const harvest=observeOrder(w,a,true);
  for(let i=0;i<100&&!a.cargo;i++)sim.tick(w);
  const trip=a.task;
  assert.equal(trip.job,'deliver');
  assert.ok(sim.selectDuty(w,a,'guard'));
  const guard=a.order,patrol=observeOrder(w,a);
  assert.equal(guard.duty,'guard');
  assert.equal(a.task,trip);
  assert.equal(a.cargo.duty,'harvest');
  assert.equal(harvest(),undefined);
  for(let i=0;i<200&&a.cargo;i++)sim.tick(w);
  assert.deepEqual(harvest(),{outcome:'completed'});
  assert.equal(patrol(),undefined);
  assert.equal(a.order,guard);
  assert.deepEqual(a.completedCycles,{harvest:1});
});

test('untargeted guards track winter game, collect it and finish only on delivery at either age',()=>{
  for(const age of [25,80])for(const kind of ['Rabbit','Deer','Boar']){
    const {w,a}=village();
    w.realSeason='Winter';w.timeLock.seconds=0;w.food=4;
    a.ration=true;a.age=age;a.birthday=-age*yearTicks;a.lifespan=95;
    const prey=creature(w,kind,a.x-250);
    const next=()=>duties(w,a,'guard')[0],preview=next();
    assert.equal(preview.estimateFor,'hunt and deliver meat');
    assert.equal(preview.x,prey.x);
    assert.ok(!a.task);
    assert.ok(sim.selectDuty(w,a,'guard'));
    const watch=observeOrder(w,a),estimates=[];
    for(const job of ['hunt','collect','deliver']){
      assert.equal(a.task.job,job);
      assert.equal(next().state,'active');
      assert.equal(w.food,4);
      assert.equal(watch(),undefined);
      estimates.push([w.tick,next().estimatedSeconds]);
      for(let i=0;i<800&&a.task?.job===job;i++)sim.tick(w);
    }
    assert.deepEqual(watch(),{outcome:'completed'});
    assert.equal(a.completedCycles.guard,1);
    assert.equal(w.food,4+(kind==='Rabbit'?2:4));
    assert.equal(a.delivered.food,w.food-4);
    assert.equal(next().estimateFor,'one patrol leg');
    assert.ok(w.tick*sim.step<=preview.estimatedSeconds);
    for(const [start,seconds] of estimates)assert.ok((w.tick-start)*sim.step<=seconds);
  }
});

test('guards claim loose meat once, keep it through expiry and credit only the delivery',()=>{
  const {w,a}=village(),peer=sim.joinVillage(w,'Pine');
  peer.x=a.x;delete peer.travel;
  a.ration=peer.ration=true;
  const prey=creature(w,'Hen',a.x+50),other=creature(w,'Squirrel',a.x+90);
  for(const b of [prey,other])damage(w,b,b.life,{group:'weather',kind:'Tornado'});
  w.actors=[a,peer];
  w.tick=dayTicks-1;w.nextHunt=w.tick+500;
  assert.equal(w.meat.length,2);
  const preview=duties(w,a,'guard')[0];
  assert.equal(preview.estimateFor,'deliver meat');
  assert.equal(preview.x,prey.x);
  assert.ok(sim.selectDuty(w,a,'guard'));
  assert.equal(a.task.id,prey.id);
  assert.equal(duties(w,peer,'guard')[0].x,other.x);
  const watch=observeOrder(w,a),start=w.tick;
  sim.tick(w);
  assert.deepEqual(w.meat.map(b=>b.id),[prey.id]);
  assert.equal(duties(w,peer,'guard')[0].estimateFor,'one patrol leg');
  for(let i=0;i<100&&!a.cargo;i++)sim.tick(w);
  assert.equal(a.load,'meat');
  assert.equal(w.meat.length,0);
  assert.equal(w.food,10);
  assert.equal(watch(),undefined);
  for(let i=0;i<100&&a.cargo;i++)sim.tick(w);
  assert.deepEqual(watch(),{outcome:'completed'});
  assert.ok((w.tick-start)*sim.step<=preview.estimatedSeconds);
  assert.equal(a.delivered.food,1);
  assert.equal(w.food,11);
  assert.ok(w.events.some(e=>e.msg.includes('delivered 1 portion of meat')));
});

test('a monster can beat a guard to meat without crediting a delivery or losing the order',()=>{
  const {w,a}=village(),prey=creature(w,'Deer',a.x+220);
  damage(w,prey,prey.life,{group:'weather',kind:'Tornado'});
  assert.ok(sim.selectDuty(w,a,'guard'));
  assert.equal(a.task.id,prey.id);
  const watch=observeOrder(w,a),order=a.order;
  const m=Object.assign(monster(w),{x:prey.x,cd:0,life:4});
  w.actors.push(m);
  sim.tick(w);
  assert.equal(m.life,5);
  assert.equal(w.meat.length,0);
  assert.equal(a.task,null);
  assert.equal(a.order,order);
  assert.match(watch().reason,/ate the meat/);
  assert.ok(!a.cargo&&!a.delivered.food);
  w.actors=[a];
  sim.tick(w);
  assert.equal(a.task.job,'patrol');
});

test('a guard can collect a dropped kill when the first hunter leaves mid-pickup',()=>{
  const {w,a}=village(),prey=creature(w,'Rabbit',a.x+65);
  prey.cd=prey.wait=60;
  assert.ok(sim.selectDuty(w,a,'guard'));
  for(let i=0;i<50&&!prey.dead;i++)sim.tick(w);
  assert.equal(a.task.job,'collect');
  const next=sim.joinVillage(w,'Fern');
  next.x=a.x;delete next.travel;
  assert.equal(duties(w,next,'guard')[0].estimateFor,'one patrol leg');
  sim.leaveVillage(w,a);
  assert.ok(sim.selectDuty(w,next,'guard'));
  assert.equal(next.task.id,prey.id);
  for(let i=0;i<200&&next.order;i++)sim.tick(w);
  assert.equal(next.delivered.food,2);
  assert.equal(w.meat.length,0);
  assert.equal(w.stats.hunts,1);
});

test('a winter guard returns to patrol if the hunted deer leaves, without earning meat or a kill',()=>{
  const {w,a}=village();
  a.x=355;w.realSeason='Winter';
  const deer=creature(w,'Deer',550);
  deer.travel=sim.entry;
  assert.ok(sim.selectDuty(w,a,'guard'));
  assert.equal(a.task.id,deer.id);
  const watch=observeOrder(w,a);
  for(let i=0;i<100&&!deer.escaped;i++)sim.tick(w);
  assert.ok(deer.escaped&&!w.actors.includes(deer));
  assert.equal(w.meat.length,0);
  assert.equal(a.task.job,'patrol');
  assert.equal(watch(),undefined);
  for(let i=0;i<250&&a.order;i++)sim.tick(w);
  assert.deepEqual(watch(),{outcome:'completed'});
  assert.equal(a.delivered.food,0);
  assert.equal(w.stats.hunts,0);
  assert.equal(w.stats.losses,0);
});

test('guards share prey, skip young and domestic animals and patrol when stores are full',()=>{
  const {w,a}=village(),peer=sim.joinVillage(w,'Pine');
  peer.x=a.x;delete peer.travel;
  creature(w,'Hen',a.x+40);
  creature(w,'Rabbit',a.x+50).born=1;
  const deer=creature(w,'Deer',a.x+90);
  w.food=31;
  assert.equal(duties(w,a,'guard')[0].estimateFor,'one patrol leg');
  w.food=30;
  assert.ok(sim.selectDuty(w,a,'guard'));
  assert.equal(a.task.id,deer.id);
  assert.ok(sim.selectDuty(w,peer,'guard'));
  sim.tick(w);
  assert.equal(peer.task.job,'patrol');
  const foe=Object.assign(monster(w),{x:a.x-95});
  w.actors.push(foe);sim.tick(w);
  assert.equal(a.activityCode,'defend');
  assert.ok(w.arrows.some(s=>s.owner===a.id&&s.id===foe.id));
});

test('retargeting during a hunt never lets a late kill or meat delivery end a monster pursuit',()=>{
  for(const phase of ['flight','collect','deliver']){
    const {w,a}=village();
    const prey=creature(w,'Rabbit',a.x-100);
    prey.wait=prey.cd=90;
    assert.ok(sim.selectDuty(w,a,'guard'));
    for(let i=0;i<200&&(phase==='flight'?!w.arrows.length:a.task?.job!==phase);i++)sim.tick(w);
    assert.ok(phase==='flight'?w.arrows.length:a.task.job===phase);
    const foe=Object.assign(monster(w),{x:520});
    w.actors.push(foe);
    assert.ok(sim.selectDuty(w,a,'guard',undefined,{monsterId:foe.id}));
    const order=a.order;
    if(phase==='flight'){
      for(let i=0;i<15&&!prey.dead;i++)sim.tick(w);
      assert.ok(prey.dead);
      assert.deepEqual(w.meat.map(b=>b.id),[prey.id]);
      assert.equal(w.stats.hunts,0);
      assert.ok(!a.task);
    }else assert.equal(duties(w,a,'guard')[0].monsterId,foe.id);
    assert.equal(a.order,order);
    assert.ok(!a.completedCycles.guard);
    damage(w,foe,foe.life,a);
    if(phase!=='flight'){
      for(let i=0;i<300&&!a.delivered.food;i++)sim.tick(w);
      assert.equal(a.delivered.food,2);
    }
    assert.equal(a.completedCycles.guard,1);
  }
});

test('targeted guard estimates include a prior delivery and survive a reload at either age',()=>{
  for(const age of [25,80])for(const hauling of [false,true]){
    const {w,a}=village();
    a.x=100;a.age=age;
    const foe=Object.assign(monster(w),{x:440,dir:-1});
    w.actors.push(foe);
    if(hauling)carry(w,a,'wood',1,0,'chop_wood');
    assert.ok(sim.selectDuty(w,a,'guard',undefined,{monsterId:foe.id}));
    const estimate=duties(w,a,'guard')[0];
    assert.equal(estimate.state,hauling?'waiting':'ready');
    assert.equal(estimate.monsterId,foe.id);
    const copy=sim.restore(structuredClone(w)),[guard]=copy.actors;
    const order=guard.order,watch=observeOrder(copy,guard);
    assert.equal(order.monsterId,foe.id);
    for(let i=0;i<650&&guard.order;i++)sim.tick(copy);
    assert.deepEqual(watch(),{outcome:'completed'});
    assert.equal(order.targetOutcome,'killed');
    assert.equal(guard.story.kills,1);
    assert.equal(guard.delivered.wood,hauling?1:0);
    assert.equal(guard.completedCycles.guard,1);
    assert.ok(copy.tick*sim.step<=estimate.estimatedSeconds);
    assert.deepEqual(guard.route,a.route);
  }
});

test('a guard estimate allows time to regain ground after a charging wolf blocks the route',()=>{
  for(const age of [25,80]){
    const {w,a}=village();
    a.x=0;a.age=age;
    const wolf=Object.assign(monster(w,'Dire wolf'),{x:0,life:7});
    const target=Object.assign(monster(w),{x:-152});
    w.actors.push(target,wolf);
    assert.ok(sim.selectDuty(w,a,'guard',undefined,{monsterId:target.id}));
    const estimate=duties(w,a,'guard')[0];
    for(let i=0;i<350&&a.order;i++)sim.tick(w);
    assert.ok(wolf.dead&&target.dead);
    assert.equal(a.completedCycles.guard,1);
    assert.ok(w.tick*sim.step<=estimate.estimatedSeconds);
  }
});

test('a pursuit plans for each monster on the path and takes the nearest first, even in the air',()=>{
  for(const side of [-1,1]){
    const {w,a}=village();
    a.x=0;
    const target=Object.assign(monster(w),{x:side*405});
    const middle=Object.assign(monster(w),{x:side*210});
    const front=Object.assign(monster(w,'Nightwing'),{x:side*100,life:5});
    w.actors.push(target);
    assert.ok(sim.selectDuty(w,a,'guard',undefined,{monsterId:target.id}));
    const order=a.order,estimate=()=>duties(w,a,'guard')[0].estimatedSeconds;
    const direct=estimate();
    const behind=Object.assign(monster(w),{x:-side*40});
    w.actors.push(behind);
    assert.equal(estimate(),direct);
    w.actors.pop();
    w.actors.push(middle);
    const one=estimate();
    w.actors.push(front);
    const two=estimate();
    assert.ok(direct<one&&one<two);
    sim.tick(w);
    assert.equal(w.arrows[0].id,front.id);
    assert.equal(a.x,0);
    const orderOfKills=[];
    for(let i=0;i<400&&a.order;i++){
      assert.equal(a.order,order);
      sim.tick(w);
      for(const b of [front,middle,target])if(b.dead&&b.hurt===w.tick)orderOfKills.push(b.id);
    }
    assert.deepEqual(orderOfKills,[front.id,middle.id,target.id]);
    assert.equal(order.targetOutcome,'killed');
    assert.equal(a.completedCycles.guard,1);
    assert.ok(w.tick*sim.step<=two);
  }
});

test('switching targets ignores hits on the old monster and shares only pursuit credit',()=>{
  const {w,a}=village(),peer=sim.joinVillage(w,'Pine');
  const first=monster(w),second=monster(w);
  w.actors.push(first,second);
  const select=(guard,foe)=>sim.selectDuty(w,guard,'guard',undefined,{monsterId:foe.id});
  assert.ok(select(a,first));
  const old=a.order;
  assert.ok(select(a,second));
  const order=a.order;
  assert.notEqual(old,order);
  assert.ok(select(a,second));
  assert.equal(a.order,order);
  assert.ok(select(peer,second));
  damage(w,first,first.life,a);
  assert.equal(a.order,order);
  assert.equal(a.completedCycles.guard,undefined);
  damage(w,second,second.life,peer);
  assert.equal(order.targetOutcome,'killed');
  assert.equal(a.story.kills,1);
  assert.equal(peer.story.kills,1);
  for(const p of [a,peer]){
    assert.equal(p.order,undefined);
    assert.equal(p.completedCycles.guard,1);
  }
  assert.ok(!select(a,second));
  assert.ok(sim.selectDuty(w,a,'guard'));
  sim.tick(w);
  assert.equal(a.task.job,'patrol');
});

test('older snapshots distinguish an automatic nap, an ordered nap and sleeping after completion',()=>{
  for(const state of ['automatic','ordered','finished']){
    const {w,a}=village();
    Object.assign(a,{duty:'sleep',inside:true,rest:sim.restMax-2,
      task:{...sleepTask(w.houses[0]),work:200}});
    if(state==='ordered')a.workSince=0;
    if(state==='finished'){a.rested=true;a.completedCycles.sleep=1}
    const copy=sim.restore(JSON.parse(JSON.stringify(w)));
    const [p]=copy.actors;
    assert.equal(p.order?.duty,state==='ordered'?'sleep':undefined);
    assert.ok(!('duty' in p)&&!('workSince' in p)&&!('rested' in p));
    sim.tick(copy);
    sim.tick(copy);
    assert.equal(p.order,undefined);
    assert.equal(p.completedCycles.sleep,1);
    assert.ok(p.inside);
    assert.equal(status(p,copy).sleeping,state!=='automatic');
    if(state==='automatic')assert.equal(p.action,'Reading a book');
    assert.equal(p.dutyTicks,state==='ordered'?1:0);
  }
});

test('a numbered repair keeps its target and client details across legacy and current restores',()=>{
  const {w,a}=village();
  const home=w.houses[0];
  home.health=92;
  Object.assign(a,{duty:'repair',dutyCottage:1,projectId:home.id,workSince:0,
    order:{estimate:12,elapsedMs:100,reason:'Protect the pantry'}});
  const restored=sim.restore(w);
  assert.deepEqual(a.order,{duty:'repair',cottage:1,projectId:home.id,since:0,
    estimate:12,elapsedMs:100,reason:'Protect the pantry'});
  const view=viewerActor(a);
  assert.equal(view.dutyCottage,1);
  assert.equal(view.order.reason,'Protect the pantry');
  const copy=sim.restore(JSON.parse(JSON.stringify(restored)));
  assert.deepEqual(copy.actors[0].order,a.order);
  for(let i=0;i<120&&copy.actors[0].order;i++)sim.tick(copy);
  assert.equal(copy.houses[0].health,100);
  assert.equal(copy.actors[0].order,undefined);
  assert.equal(copy.actors[0].completedCycles.repair,1);
});
