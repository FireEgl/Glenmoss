'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const v=require('../src/world');
const {paceFactor}=require('../src/motion');
const {yearTicks}=require('../src/work');
const backup=require('../src/backup');
const makeMonster=require('./monster');
const run=(w,n)=>{for(let i=0;i<n;i++)v.tick(w)};
const reload=w=>backup.read(backup.write(w,{}),v).world;

test('a ranger retires on turning 65 and only a younger adult can take over',()=>{
  for(const age of [64,65]){
    const w=v.create(1),[p,q,ash]=w.actors;
    const helper={...v.create(2).actors[0],id:w.next++,kind:'Fern',role:'Forester',
      style:2,age,birthday:10-age*yearTicks};
    w.actors=[p,q,ash,helper];w.food=31;w.tick=8;
    ash.age=64;ash.birthday=10-65*yearTicks;
    v.tick(w);
    assert.equal(ash.task.job,'patrol');
    v.tick(w);
    assert.equal(ash.role,'Retired ranger');
    assert.equal(ash.retiredAt,10);
    assert.ok(!ash.route);
    assert.equal(ash.task.job,'stroll');
    assert.equal(helper.role,age===64?'Ranger':'Forester');
    assert.equal(w.actors.filter(a=>a.role==='Ranger').length,age===64?1:0);
    assert.match(ash.story.entries[0].msg,/Retired from ranger duty at age 65/);
    const copy=reload(w);
    run(copy,40);
    assert.equal(copy.actors.find(p=>p.id===ash.id).role,'Retired ranger');
    assert.equal(copy.family.history.filter(e=>e.msg.includes('retired')).length,1);
  }
});

test('an older ranger in a paused save retires once and seeks safety as a civilian',()=>{
  const w=v.create(1),ash=w.actors[2],m=makeMonster(w);
  w.actors=[ash,m];w.paused=true;m.x=ash.x+50;
  ash.age=67;ash.birthday=-67*yearTicks;ash.task={job:'hunt',id:m.id};
  const copy=reload(reload(w)),retiree=copy.actors[0];
  assert.equal(retiree.role,'Retired ranger');
  assert.equal(retiree.task,null);
  assert.equal(retiree.retiredAt,0);
  assert.equal(retiree.story.entries.filter(e=>e.msg.includes('Retired')).length,1);
  copy.paused=false;v.tick(copy);
  assert.ok(retiree.fear);
  assert.equal(copy.arrows.length,0);
});

test('villagers skip ripe crops, abandon unfinished care at ripeness and still harvest',()=>{
  for(const [water,job] of [[.1,'water'],[.7,'tend']]){
    const w=v.create(2),p=w.actors[1],[ripe,c]=w.crops;
    w.actors=[p];w.crops=[ripe,c];w.food=31;w.mine.next=10000;
    p.x=ripe.x;ripe.growth=1;c.growth=.939;
    ripe.water=c.water=water;
    v.tick(w);
    assert.equal(p.task.job,job);
    assert.equal(p.task.id,c.id);
    p.x=c.x;p.task.work=job==='water'?23:31;
    c.growth=.94;
    const loaded=reload(w);
    assert.equal(loaded.actors[0].task,null);
    v.tick(w);
    assert.equal(c.growth,.94);
    assert.equal(c.water,water);
    assert.doesNotMatch(p.action,/Weeding|Watering/);
    assert.ok(!['tend','water'].includes(p.task?.job));
    p.task=null;p.wait=0;w.food=30;
    run(w,28);
    assert.equal(w.stats.harvests,1);
    assert.equal(c.growth,0);
  }
});

test('pollination can end fieldwork later in the very same tick',()=>{
  const w=v.create(1),p=w.actors[1],bee=w.actors.find(a=>a.kind==='Bee'),c=w.crops[0];
  w.actors=[p,bee];w.crops=[c];w.food=31;w.mine.next=10000;
  c.growth=.91;c.water=.1;p.x=c.x-40;bee.x=c.x;bee.alt=10;bee.cd=bee.wait=0;
  v.tick(w);
  assert.equal(c.growth,1);
  assert.equal(p.task,null);
  assert.doesNotMatch(p.action,/Weeding|Watering/);
});

test('a villager can die on a cottage doorstep and be discovered much later by a passerby',()=>{
  const w=v.create(65),[p,q]=w.actors;
  w.actors=[p,q];w.forecast=w.mine.next=5000;
  p.x=w.houses[0].x+3;p.life=0;p.down=1;
  q.x=p.x+100;q.wait=120;
  const rabbit=v.create(4).actors.find(a=>a.kind==='Rabbit');
  rabbit.x=p.x;w.actors.push(rabbit);
  run(w,70);
  assert.equal(w.stats.deaths,1);
  assert.ok(!w.actors.includes(p));
  assert.equal(w.family.bodies.length,1);
  const body=w.family.bodies[0];
  assert.equal(body.t,1);
  assert.equal(body.x,p.x);
  assert.equal(body.name,p.kind);
  assert.equal(body.style,p.style);
  assert.equal(w.family.graves.length,0);
  assert.ok(!w.funeral);
  const copy=reload(w);
  assert.deepEqual(copy.family.bodies,w.family.bodies);
  for(const valley of [w,copy]){
    const walker=valley.actors.find(a=>a.id===q.id);
    walker.x=p.x+33;walker.wait=0;walker.task={job:'watch',x:p.x,label:'Keeping watch'};
    v.tick(valley);
    assert.equal(valley.family.bodies.length,1);
    run(valley,5);
    assert.equal(valley.family.bodies.length,0);
    const [g]=valley.family.graves;
    assert.equal(g.id,p.id);
    assert.equal(g.t,1);
    assert.ok(g.pending&&g.foundAt>70&&g.x!==p.x);
    assert.match(walker.story.entries[0].msg,/Found Rowan/);
    assert.equal(valley.family.history.filter(e=>e.msg==='Pip found Rowan’s body.').length,1);
    run(valley,15);
    assert.equal(valley.funeral.id,g.id);
  }
  assert.deepEqual(reload(w),reload(copy));
});

test('death indoors leaves no body outdoors and a sheltered villager cannot see a body through the wall',()=>{
  const w=v.create(7),[p,q,r]=w.actors;
  w.actors=[p,q,r];w.tick=1001;w.forecast=w.nextAttack=5000;
  for(const a of w.actors)a.x=w.houses[0].x;
  p.down=q.down=1;p.inside=r.inside=true;
  r.life=1;
  run(w,6);
  assert.equal(w.family.graves[0].id,p.id);
  assert.equal(w.family.bodies[0].id,q.id);
  assert.ok(r.inside&&!w.funeral);
  r.life=8;
  run(w,2);
  assert.ok(!r.inside&&!w.funeral);
  assert.equal(w.family.bodies.length,0);
  assert.equal(w.family.graves.length,2);
});

test('villagers walk at full pace through 30, then one percentage point slower per year to age 80',()=>{
  for(let age=18;age<=88;age++){
    const w=v.create(1),p=w.actors[0];
    p.age=age;p.x=80;w.actors=[p];
    p.task={job:'watch',x:130,label:'Keeping watch'};
    // Measure steady walking on level ground after the starting steps.
    run(w,4);
    const before=p.x;
    v.tick(w);
    const percent=age<=30?100:age>=80?50:130-age;
    const full=1.9*paceFactor(p.id);
    assert.ok(Math.abs(p.x-before-full*percent/100)<1e-9,'Age '+age);
  }
});

test('the food threshold applies to fields, fruit, fish and game, including uncompleted trips',()=>{
  for(const job of ['reap','pick','hunt','fish']){
    const w=v.create(5),ranger=['hunt','fish'].includes(job);
    const p=w.actors.find(a=>a.role===(ranger?'Ranger':'Farmer'));
    w.actors=[p,...w.actors.filter(a=>a.group==='animal')];
    if(job==='pick')w.crops=[];
    if(job==='fish')w.nextHunt=900;
    w.food=30;
    v.tick(w);
    assert.equal(p.task.job,job);
    w.food=31;
    v.tick(w);
    assert.ok(!['reap','pick','hunt','fish'].includes(p.task.job));
    if(ranger)assert.equal(p.task.job,'patrol');
    assert.equal(w.arrows.length,0);
    p.wait=0;p.task=null;w.food=30;
    v.tick(w);
    assert.equal(p.task.job,job);
  }
});

test('an existing load is still delivered when food rises above 30',()=>{
  const w=v.create(1),p=w.actors[1];
  w.actors=[p];w.food=31;p.x=w.houses[0].x;
  p.load='food';p.cargo={amount:2,grain:0};
  run(w,7);
  assert.equal(w.food,33);
  assert.ok(!p.cargo);
});

test('each monster gains one HP for a kill, with no extra healing on later ticks',()=>{
  for(const kind of v.monsters){
    const w=v.create(21),m=makeMonster(w,kind),prey=w.actors.find(a=>a.kind==='Rabbit');
    Object.assign(m,{x:prey.x,alt:0,life:5,cd:0});
    w.actors=[m,prey];w.crops=[];
    run(w,3);
    assert.ok(prey.dead,kind);
    assert.equal(m.life,6,kind);
    run(w,20);
    assert.equal(m.life,6);
  }
});

test('a real bite of a crop grants one HP up to eight, and old nine-HP raiders load at eight',()=>{
  for(const kind of ['Moss blob','Sporeling']){
    const w=v.create(1),m=makeMonster(w,kind),plant=w.crops[0];
    w.crops=[plant];w.actors=[m];
    Object.assign(m,{x:plant.x,cd:1,life:7});
    v.tick(w);assert.equal(m.life,7);
    m.cd=0;v.tick(w);
    assert.equal(m.life,8);assert.ok(plant.growth<.1);
    m.cd=0;plant.growth=1;v.tick(w);
    assert.equal(m.life,8);assert.ok(plant.growth<.1);
    assert.equal(w.fx.filter(f=>f.type==='heart').length,1);
  }
  const w=v.create(15),m=makeMonster(w);
  m.life=9;w.actors=[m];
  assert.equal(reload(w).actors[0].life,8);
});

test('only a fatal wound awards HP to the surviving attacker, even across reload',()=>{
  for(const rescue of [false,true]){
    const w=v.create(25),[p,q]=w.actors,m=makeMonster(w);
    Object.assign(m,{x:p.x,life:4,cd:0});
    w.actors=[m,p];p.life=1;
    v.tick(w);
    assert.ok(p.down);assert.equal(m.life,4);
    if(rescue){
      m.x=-590;q.x=p.x;w.actors.push(q);
    }else p.down=2;
    const copy=reload(w);
    run(copy,30);
    const killer=copy.actors.find(a=>a.id===m.id);
    assert.equal(killer.life,rescue?4:5);
    assert.equal(copy.stats.deaths,rescue?0:1);
    if(rescue){
      const patient=copy.actors.find(a=>a.id===p.id);
      assert.ok(!patient.down&&!patient.woundedBy);
    }
  }
});
