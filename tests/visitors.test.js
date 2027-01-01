'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const v=require('../src/world');
const {yearTicks,workTicks}=require('../src/work');
const duties=require('../mcp/duties');
const watchDuty=require('../mcp/watch');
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

test('duty time includes the trip and final handoff but excludes idle rest and failed requests',()=>{
  const {w,a}=workshop();
  a.rest=v.restMax/3;
  run(w,50);
  assert.ok(a.inside);
  assert.equal(a.dutyTicks,0);
  const start=w.tick;
  v.selectDuty(w,a,'harvest');
  run(w,1);
  assert.ok(a.move);
  while(!a.completedCycles.harvest&&w.tick-start<200)v.tick(w);
  const elapsed=w.tick-start;
  assert.equal(a.completedCycles.harvest,1);
  assert.equal(a.dutyTicks,elapsed);
  run(w,100);
  assert.equal(v.selectDuty(w,a,'rescue'),false);
  run(w,100);
  assert.equal(a.order,undefined);
  assert.match(a.failedDuty.reason,/nobody.*rescu/i);
  assert.equal(a.dutyTicks,elapsed);
});

test('guard combat counts even without a patrol task, but arriving, fleeing and being down do not',()=>{
  const {w,a}=workshop();
  const guard=v.joinVillage(w,'Fenn');
  v.selectDuty(w,guard,'guard');
  run(w,5);
  assert.equal(guard.dutyTicks,0);
  delete guard.travel;guard.x=a.x;
  v.selectDuty(w,a,'harvest');
  w.actors.push({...monster(w),x:a.x+70});
  run(w,1);
  assert.ok(a.fear);
  assert.equal(a.dutyTicks,0);
  assert.equal(guard.activityCode,'defend');
  assert.equal(guard.dutyTicks,1);
  guard.down=100;
  run(w,3);
  assert.equal(guard.dutyTicks,1);
});

// The same race can occur when the first worker is already on site or
// when both visitors respond before the next dispatch.
const lastJob={
  repair:w=>Object.assign(w.houses[0],{health:98}),
  rebuild:w=>Object.assign(w.houses[1],{burnedAt:0,build:9,health:90}),
  build:w=>{w.houses.length=2;return Object.assign(w.houses[1],{build:9})},
  fight_fire:w=>Object.assign(w.houses[0],{fire:30,fireAge:0,spread:true}),
  light_lantern:w=>Object.assign(v.lanterns(w)[1],{lit:false}),
  harvest:w=>w.crops[0],
  water:w=>Object.assign(w.crops[0],{growth:.25,water:.15}),
  weed:w=>Object.assign(w.crops[0],{growth:.25}),
  plant:w=>Object.assign(w.crops[0],{growth:0}),
  collect_eggs:w=>Object.assign(w.nests[0],{eggs:2}),
  pick_apples:w=>{w.trees=w.trees.filter(t=>t.fruit).slice(0,1);return w.trees[0]},
  chop_wood:w=>{w.trees=w.trees.filter(t=>!t.protected).slice(0,1);return w.trees[0]}
};
for(const [duty,setup] of Object.entries(lastJob))test('the last '+duty+' claim immediately rejects competing work',()=>{
  const {w,a}=workshop(),site=setup(w),b=v.joinVillage(w,'Fern');
  a.x=b.x=site.x;delete b.travel;
  assert.ok(v.selectDuty(w,a,duty));
  if(duty==='fight_fire')v.tick(w); // Bucket carriers claim on dispatch.
  const before=w.tick;
  assert.equal(v.selectDuty(w,b,duty),false);
  assert.equal(w.tick,before);
  assert.equal(b.failedDuty.conflict.owner,a.kind);
  assert.match(b.failedDuty.reason,/Nova/);
  assert.equal(b.order,undefined);
  assert.equal(b.task,null);
  for(let i=0;i<300&&!a.cargo&&!a.completedCycles[duty];i++)v.tick(w);
  assert.ok(a.cargo||a.completedCycles[duty]);
  assert.equal(b.order,undefined);
  assert.equal(b.failedDuty.requestedDuty,duty);
  assert.ok(b.failedDuty.reason);
  assert.equal(b.conflict,undefined);
  assert.doesNotMatch(b.action,/Waiting|Watching|Checking the lanterns/);
  if(a.cargo)assert.equal(a.order?.duty,duty);
  run(w,300);
  assert.equal(a.completedCycles[duty],1);
  assert.equal(b.completedCycles[duty],undefined);
  assert.equal(b.order,undefined);
});

test('an ordinary resident putting out the last fire releases an MCP visitor',()=>{
  const w=v.create(11),resident=w.actors[0];
  v.setTimeLock(w,true);
  w.actors=[resident];
  const visitor=v.joinVillage(w,'Fern');
  resident.x=visitor.x=lastJob.fight_fire(w).x;delete visitor.travel;
  v.selectDuty(w,visitor,'fight_fire');
  run(w,125);
  assert.ok(w.events.some(e=>e.msg.includes(resident.kind+' put out the fire')));
  assert.equal(visitor.order,undefined);
  assert.equal(visitor.failedDuty.requestedDuty,'fight_fire');
  assert.equal(visitor.completedCycles.fight_fire,undefined);
});

test('a partial collection leaves a real job and simultaneous bucket carriers both get credit',()=>{
  for(const duty of ['collect_eggs','fight_fire']){
    const {w,a}=workshop(),b=v.joinVillage(w,'Fern');
    const site=lastJob[duty](w);
    if(duty==='collect_eggs')site.eggs=4;
    else site.fire=60;
    a.x=b.x=site.x;delete b.travel;
    assert.ok(v.selectDuty(w,a,duty));
    if(duty==='collect_eggs'){
      assert.equal(v.selectDuty(w,b,duty),false);
      run(w,v.workTicks.gather);
      assert.equal(site.eggs,1);
    }
    assert.ok(v.selectDuty(w,b,duty));
    run(w,300);
    for(const p of [a,b]){
      assert.equal(p.failedDuty,undefined);
      assert.equal(p.completedCycles[duty],1);
    }
    if(duty==='collect_eggs')assert.equal(b.delivered.food,1);
  }
});

test('a visitor can still take over a released repair or go to another damaged cottage',()=>{
  for(const release of [true,false]){
    const {w,a}=workshop(),b=v.joinVillage(w,'Fern');
    const first=lastJob.repair(w),other=w.houses[1];
    a.x=b.x=first.x;delete b.travel;
    v.selectDuty(w,a,'repair');
    assert.equal(v.selectDuty(w,b,'repair'),false);
    run(w,3);
    if(release)v.leaveVillage(w,a);
    else Object.assign(other,{build:10,health:97});
    assert.equal(b.order,undefined);
    assert.ok(v.selectDuty(w,b,'repair'));
    assert.equal(b.task.id,release?first.id:other.id);
    run(w,400);
    assert.equal(b.completedCycles.repair,1);
    assert.equal(b.failedDuty,undefined);
    assert.equal(first.health,100);
    if(!release)assert.equal(other.health,100);
  }
});

test('an empty repair order fails every time and never starts when damage appears later',()=>{
  const {w,a}=workshop();
  for(let i=0;i<2;i++){
    assert.equal(v.selectDuty(w,a,'repair'),false);
    assert.equal(a.order,undefined);
    assert.match(a.failedDuty.reason,/no cottages need repairs/i);
  }
  const h=lastJob.repair(w);
  run(w,100);
  assert.equal(h.health,98);
  assert.equal(a.completedCycles.repair,undefined);
  assert.ok(v.selectDuty(w,a,'repair'));
  run(w,100);
  assert.equal(h.health,100);
  assert.equal(a.completedCycles.repair,1);
});

test('a frost before the first tick is remembered through thaw but never carried into a retry',()=>{
  const {observeOrder}=require('../src/orders');
  const {w,a}=workshop(),plot=w.crops[0];
  plot.growth=1;
  assert.ok(v.selectDuty(w,a,'harvest'));
  const first=observeOrder(w,a);
  const background=observeOrder(w,a,true);
  v.setSeasonMode(w,'north',new Date('2030-01-10'));
  w.nextTornado=150; // Isolate the frost retry from a second interruption at thaw.
  v.setSeasonMode(w,'north',new Date('2030-05-10'));
  assert.equal(a.task,null);
  assert.equal(a.order,undefined);
  assert.deepEqual(first(),{outcome:'failed',reason:'Winter froze the fields.'});
  assert.deepEqual(background(),first());
  plot.growth=1;
  assert.ok(v.selectDuty(w,a,'harvest'));
  const retry=observeOrder(w,a);
  assert.equal(retry(),undefined);
  run(w,150);
  assert.deepEqual(retry(),{outcome:'completed'});
  assert.equal(a.completedCycles.harvest,1);
});

test('residents keep their repair priorities while visitors can request minor repairs',()=>{
  const {siteTasks}=require('../src/duties');
  const {w,a}=workshop(),home=w.houses[0];
  const resident={...a,agent:false,role:'Carpenter'};
  home.health=90;
  assert.equal(siteTasks(w,resident).jobs.repair,undefined);
  assert.equal(v.dutyTasks(w,a,true).repair.id,home.id);
  home.health=86;
  assert.equal(siteTasks(w,resident).jobs.repair,undefined);
  home.health=85.5;
  assert.equal(siteTasks(w,resident).jobs.repair.id,home.id);
  home.health=90;home.repairTicks=0;
  assert.equal(siteTasks(w,resident).jobs.repair.id,home.id);
});

test('a visiting worker walks in from a bank, finishes a cottage, and leaves the residents in place',()=>{
  const w=v.create(1),residents=w.actors.filter(p=>p.role);
  w.forecast=2000;v.setTimeLock(w,true);
  const a=v.joinVillage(w,'Aurora');
  assert.equal(Math.abs(a.x),v.entry);
  assert.equal(a.action,a.x<0?'Arriving from the west':'Arriving from the east');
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

test('a visitors-only valley stays empty between visits even after a death',()=>{
  const w=v.create(12,{visitorsOnly:true});
  v.setTimeLock(w,true);
  w.forecast=w.nextAttack=1e6;
  w.food=60;
  for(const h of w.houses)h.build=10;
  run(w,1200);
  assert.equal(w.tick,0);
  assert.equal(v.resources(w).residents,0);
  const a=v.joinVillage(w,'Sky');
  run(w,1200);
  assert.equal(w.tick,1200);
  assert.equal(v.resources(w).residents,0);
  a.age=a.lifespan-1;
  a.birthday=w.tick+10-a.lifespan*yearTicks;
  run(w,10);
  assert.ok(a.dead);
  assert.ok(w.paused&&w.autoPaused);
  const saved=v.restore(JSON.parse(JSON.stringify(w)));
  run(saved,1200);
  assert.equal(saved.tick,1210);
  assert.equal(v.resources(saved).residentCap,0);
  assert.ok(!saved.actors.some(p=>p.group==='person'));
  assert.equal(saved.family.nextAid,undefined);
  assert.ok(v.joinVillage(saved,'Nova').agent);
  run(saved,1200);
  assert.equal(saved.tick,2410);
  assert.equal(v.resources(saved).residents,0);
});

test('old visitors-only saves wait for a login and manual pauses survive a change of visitors',()=>{
  const w=v.create(12,{visitorsOnly:true});
  delete w.autoPaused;
  w.paused=false;
  v.restore(w);
  assert.ok(w.paused&&w.autoPaused);
  const first=v.joinVillage(w,'Briar');
  v.setPaused(w,true);
  v.leaveVillage(w,first);
  const second=v.joinVillage(w,'Cloud');
  assert.ok(w.paused&&!w.autoPaused);
  v.setPaused(w,false);
  second.down=100;
  run(w,10);
  assert.equal(w.tick,10);
  assert.equal(w.paused,false);
  v.leaveVillage(w,second);
  assert.ok(w.paused&&w.autoPaused);
});

test('each visitor holds one settler place without displacing anyone already in the valley',()=>{
  const w=v.create(12);
  v.setTimeLock(w,true);
  w.forecast=w.nextAttack=w.family.nextCourt=1e6;
  w.food=80;
  for(const h of w.houses)h.build=10;
  const visitors=['Nova','Sky'].map(name=>v.joinVillage(w,name));
  for(const cap of [4,5,6]){
    assert.equal(v.resources(w).residentCap,cap);
    run(w,1200);
    assert.equal(v.resources(w).residents,cap);
    if(visitors.length)v.leaveVillage(w,visitors.pop());
  }
  const residents=w.actors.filter(a=>a.group==='person');
  for(let i=0;i<6;i++)v.joinVillage(w,'Guest '+i);
  run(w,100);
  assert.equal(v.resources(w).residentCap,0);
  assert.equal(v.resources(w).residents,6);
  assert.ok(residents.every(p=>w.actors.includes(p)));
});

test('couples can have a baby with six visitors and no places for incoming settlers',()=>{
  const w=v.create(12),[a,b]=w.actors;
  a.spouse=b.id;b.spouse=a.id;
  a.nextBaby=b.nextBaby=100;
  w.food=30;
  for(let i=0;i<6;i++)v.joinVillage(w,'Guest '+i);
  run(w,100);
  assert.equal(v.resources(w).residentCap,0);
  assert.equal(v.resources(w).residents,4);
  assert.equal(w.stats.births,1);
  const child=w.actors.find(p=>p.role==='Baby');
  assert.ok(child.inside);
  assert.deepEqual(child.parents.map(p=>p.id).sort(),[a.id,b.id].sort());
});

test('duty queries are read-only, competing workers recheck claims, and supplies require delivery',()=>{
  const {w,a}=workshop(),b=v.joinVillage(w,'Sky');
  const before=JSON.stringify(w);
  assert.ok(v.dutyTasks(w,a).harvest&&v.dutyTasks(w,b).harvest);
  assert.equal(JSON.stringify(w),before);
  assert.ok(v.selectDuty(w,a,'harvest'));
  assert.equal(v.selectDuty(w,b,'harvest'),false);
  assert.equal(b.order,undefined);
  assert.equal(b.failedDuty.conflict.owner,a.kind);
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
  assert.equal(a.order,undefined);
  assert.equal(a.task,null);
  const drop=a.x;
  w.crops[0].growth=1;
  run(w,100);
  assert.equal(w.stats.harvests,1);
  assert.ok(a.resting&&!a.inside);
  assert.equal(a.x,drop);
  v.selectDuty(w,a,'harvest');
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
  assert.deepEqual(duties(w,a,'rebuild')[0].context.sites[0].nextStep,{timber:0,iron:0});
  assert.equal(v.selectDuty(w,a,'repair'),false);
  assert.match(a.failedDuty.reason,/timber.*iron/);
  assert.equal(duties(w,a,'repair')[0].state,'waiting');
  assert.ok(v.selectDuty(w,a,'rebuild')); // paid through 40%
  a.x=ruin.x;run(w,67);
  assert.equal(ruin.health,40);
  assert.equal(a.failedDuty.requestedDuty,'rebuild');
  assert.match(a.failedDuty.reason,/timber/);
  assert.doesNotMatch(a.failedDuty.reason,/iron/);
  assert.ok(!v.dutyTasks(w,a).rebuild);
  w.wood=w.mine.ore=1;
  assert.ok(v.selectDuty(w,a,'repair'));
  a.x=h.x;run(w,190);
  assert.equal(h.health,100);
  assert.equal(a.story.repairs,1);
  assert.equal(w.wood+w.mine.ore,0);
});

test('rebuild prefers a cottage the visitor can finish and respects its claim',()=>{
  const {w,a}=workshop(),[first,second]=w.houses;
  Object.assign(first,{burnedAt:0,build:0,health:0});
  Object.assign(second,{burnedAt:0,build:8,health:82,repairTicks:4,ironPaid:true});
  w.wood=1;w.mine.ore=1;
  const b=v.joinVillage(w,'Ashby');
  const plan=duties(w,a,'rebuild')[0];
  assert.deepEqual(plan.context.sites[1].remaining,{timber:1,iron:0});
  assert.equal(plan.x,second.x);
  v.selectDuty(w,a,'rebuild');
  assert.equal(a.task.id,second.id);
  assert.equal(duties(w,b,'rebuild')[0].x,first.x);
  run(w,220);
  assert.equal(a.completedCycles.rebuild,1);
  assert.equal(first.build,0);
  assert.equal(w.wood,0);
  assert.equal(w.mine.ore,1);
});

test('rebuild minimizes missing timber and breaks ties by travel and work time',()=>{
  const {w,a}=workshop(),[near,far]=w.houses;
  Object.assign(near,{burnedAt:0,build:6,health:60,ironPaid:true});
  Object.assign(far,{burnedAt:0,build:7,health:70,ironPaid:true});
  a.x=near.x;w.wood=1;
  assert.equal(duties(w,a,'rebuild')[0].x,far.x);
  w.wood=4;
  assert.equal(duties(w,a,'rebuild')[0].x,near.x);
  a.x=(near.x+far.x)/2;
  assert.equal(duties(w,a,'rebuild')[0].x,far.x);
});

test('a new rebuild can finish the only paid section after its worker leaves',()=>{
  const {w,a}=workshop(),[first,second]=w.houses;
  Object.assign(first,{burnedAt:0,build:2,health:20,ironPaid:true});
  Object.assign(second,{burnedAt:0,build:4,health:43,repairTicks:2,ironPaid:true});
  w.wood=w.mine.ore=0;
  a.x=second.x;
  const b=v.joinVillage(w,'Lark');
  v.selectDuty(w,b,'rebuild');
  assert.equal(b.task?.id,second.id);
  assert.equal(v.selectDuty(w,a,'rebuild'),false);
  assert.match(a.failedDuty.reason,/timber/);
  assert.equal(a.order,undefined);
  v.leaveVillage(w,b);
  assert.ok(v.selectDuty(w,a,'rebuild'));
  assert.equal(a.task.id,second.id);
  run(w,40);
  assert.equal(second.health,50);
  assert.equal(first.health,20);
  assert.equal(a.order,undefined);
  assert.match(a.failedDuty.reason,/timber/);
  assert.equal(a.completedCycles.rebuild,undefined);
  w.wood=5;
  run(w,20);
  assert.equal(second.health,50);
  assert.ok(v.selectDuty(w,a,'rebuild'));
  run(w,160);
  assert.equal(a.completedCycles.rebuild,1);
  assert.equal(w.wood,0);
  assert.equal(w.mine.ore,0);
});

test('a visit can book the mine, safely return with iron and release it on departure',()=>{
  const {w,a}=workshop();
  w.mine.next=0;a.x=v.pitX;
  assert.ok(v.selectDuty(w,a,'mine'));
  const b=v.joinVillage(w,'Quill');
  assert.ok(v.selectDuty(w,b,'mine'));
  assert.equal(b.task.index,1);
  assert.equal(duties(w,b,'mine')[0].state,'active');
  const c=v.joinVillage(w,'Pine');
  assert.equal(v.selectDuty(w,c,'mine'),false);
  assert.match(c.failedDuty.reason,/Nova.*Quill/);
  assert.equal(c.task,null);
  assert.equal(duties(w,c,'mine')[0].state,'waiting');
  run(w,12);
  assert.ok(a.depth>0);
  const listing=p=>duties(w,p).find(d=>d.id==='mine');
  assert.equal(listing(a).description,'Mine the east tunnel and deliver one load of iron');
  assert.equal(listing(b).description,'Mine the west tunnel and deliver one load of iron');
  assert.equal(listing(c).description,'Mine and deliver one load of iron');
  const queued=duties(w,a,'sleep')[0];
  assert.equal(queued.state,'waiting');
  const remaining=duties(w,a,'mine')[0].estimatedSeconds;
  assert.ok(queued.estimatedSeconds>remaining);
  assert.ok(v.selectDuty(w,a,'auto'));
  assert.equal(a.task.job,'mine');
  const deadline=w.tick+remaining/v.step;
  while(w.tick<deadline&&!a.cargo)v.tick(w);
  assert.equal(listing(a).description,'Deliver one load of iron from the east tunnel');
  while(w.tick<deadline&&!a.delivered.ore)v.tick(w);
  assert.equal(a.delivered.ore,3);
  assert.equal(c.order,undefined);
  assert.ok(v.selectDuty(w,c,'mine'));
  assert.equal(c.task.index,0);
  v.leaveVillage(w,c);
  assert.equal(a.depth,0);
  assert.equal(a.completedCycles.mine,1);
  assert.equal(a.order?.duty,'auto');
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

test('turning 65 on guard leaves the resident ranger vacancy open and keeps visitor orders working',()=>{
  const w=v.create(3),[p,q,r]=w.actors;
  const recruit={...v.create(44).actors[0],id:w.next++,role:'Forester',kind:'Sky',style:2};
  const a=v.joinVillage(w,'Nova');
  w.actors=[p,q,r,recruit,a];
  v.setTimeLock(w,true);
  w.tick=9;
  for(const guard of [a,r]){guard.age=64;guard.birthday=10-65*yearTicks}
  assert.ok(v.selectDuty(w,a,'guard'));
  v.tick(w);
  assert.equal(a.age,65);
  assert.equal(recruit.role,'Ranger');
  assert.equal(r.role,'Retired ranger');
  assert.equal(a.role,'AI villager');
  assert.equal(v.resources(w).residents,4);
  assert.equal(v.resources(w).visitors,1);
  assert.equal(a.spouse,undefined);
  for(let i=0;i<350&&!a.completedCycles.guard;i++)v.tick(w);
  assert.equal(a.completedCycles.guard,1);
  assert.equal(a.order,undefined);
  assert.equal(a.retiredAt,undefined);
  assert.ok(!w.events.some(e=>e.msg.includes('Nova retired')));
  assert.ok(v.selectDuty(w,a,'guard'));
  assert.equal(a.order?.duty,'guard');
});

test('assignment timers share the planned targets and delivery scope with the duty list',()=>{
  const {w,a}=workshop();
  const porch=w.houses[0].lantern;
  porch.lit=false;
  for(const tree of w.trees)tree.fruit=0;
  const apple=w.trees.find(t=>t.type==='Apple');
  apple.windfall={slot:0,tick:w.tick};
  const before=JSON.stringify(w),list=duties(w,a);
  for(const job of list){
    const [individual]=duties(w,a,job.id);
    assert.equal(job.estimatedSeconds,individual.estimatedSeconds,job.id);
    assert.equal(job.state,individual.state,job.id);
    if(job.id==='guard'||job.id==='sleep'){
      assert.ok(individual.description&&individual.estimateFor,job.id);
    }else{
      assert.ok(!('description' in individual),job.id);
      assert.equal(individual.estimateFor,job.description,job.id);
    }
  }
  const goal=id=>list.find(d=>d.id===id).description;
  assert.equal(goal('harvest'),'Harvest wheat and deliver one basket');
  assert.equal(goal('pick_apples'),'Gather a fallen apple and deliver one basket');
  assert.equal(list.find(d=>d.id==='pick_apples').x,v.appleX(apple,0));
  assert.match(goal('collect_eggs'),/3 eggs from one nest.*1 food each/);
  assert.equal(goal('build'),'Finish building cottage 2');
  assert.ok(goal('light_lantern').includes(porch.name.toLowerCase()));
  assert.equal(JSON.stringify(w),before);
});

test('all duties stay listed at night but only real work starts, even with a full pantry and storm',()=>{
  const {w,a}=workshop();
  w.timeLock.seconds=0;w.weather='Storm';w.food=65;w.wood=20;w.mine.ore=35;
  w.mine.next=1e6;
  const before=JSON.stringify(w),catalog=duties(w,a);
  assert.equal(JSON.stringify(w),before);
  assert.equal(catalog.length,19);
  assert.equal(catalog.find(job=>job.id==='eat_supper').state,'waiting');
  for(const job of catalog){
    const allowed=job.state==='ready'||job.id==='eat_supper';
    assert.equal(v.selectDuty(w,a,job.id),allowed,job.id);
    assert.equal(a.order?.duty,allowed?job.id:undefined);
    if(!allowed)assert.ok(a.failedDuty.reason,job.id);
    assert.ok(job.estimatedSeconds>0);
  }
  for(const id of ['harvest','chop_wood','mine']){
    assert.equal(catalog.find(j=>j.id===id).state,'ready');
    v.selectDuty(w,a,id);
    assert.equal(a.task.job,v.dutyJobs[id]);
  }
  assert.equal(v.selectDuty(w,a,'plant'),false);
  run(w,15);
  assert.ok(a.resting&&!a.task);
  w.crops[0].growth=0;
  assert.ok(v.selectDuty(w,a,'plant'));
  run(w,60);
  assert.ok(w.crops[0].growth>0);
  assert.equal(a.completedCycles.plant,1);
});

// Start at the far edge for both ages, including the longer west tunnel
// and a full rebuild. Test an actual cycle as well as the preview.
for(const age of [25,80])test('all duty estimates allow for travel and work at age '+age+' and different speeds',()=>{
  for(const id of Object.keys(v.dutyJobs)){
    const {w,a}=workshop();
    Object.assign(a,{age,birthday:-age*yearTicks,lifespan:88,x:610,hunger:id==='guard'?80:22});
    if(id==='eat_supper')a.hunger=60;
    if(id==='sleep')a.rest=v.restMax/2;
    if(id==='light_lantern')w.lighting.posts[0].lit=false;
    w.wood=15;w.mine.drives[0].loads=1;
    if(id==='plant')w.crops[0].growth=0;
    if(id==='collect_eggs')w.nests[0].eggs=2;
    if(id==='water'||id==='weed'){w.crops[0].growth=.1;w.crops[0].water=.2}
    if(id==='repair')w.houses[0].health=13;
    if(id==='rebuild')Object.assign(w.houses[1],{build:0,health:0,burnedAt:0});
    if(id==='fight_fire')w.houses[0].fire=30;
    if(id==='rescue')Object.assign(v.joinVillage(w,'Sol'),{x:-410,travel:undefined,down:v.woundTicks,life:0});
    if(id==='attend_funeral'){
      w.family.graves.push({id:999,x:-448,name:'Sol',pending:true,t:0});
      w.tick=12;w.funeral={id:999,x:-448,name:'Sol',spots:[],start:12,quiet:0};
    }
    const job=duties(w,a,id)[0];
    assert.equal(job.state,'ready',id);
    w.speed=10;
    const fast=duties(w,a,id)[0];
    assert.ok(fast.estimatedSeconds<job.estimatedSeconds&&fast.estimatedSeconds*10>=job.estimatedSeconds,id);
    assert.ok(v.selectDuty(w,a,id));
    let report;
    const watch=watchDuty(w,a,{},result=>{report=result});
    for(let i=0;i<job.estimatedSeconds/v.step&&!a.completedCycles[id];i++)v.tick(w);
    watch.check();
    watch.finish('cancelled');
    assert.equal(report.outcome,'completed',id+' · '+report.reason);
    assert.equal(a.completedCycles[id],1,id+' · '+a.action);
    assert.equal(a.order,undefined,id);
    if(id!=='sleep')assert.equal(a.lastCompletedDuty,id);
    if(['mine','harvest','pick_apples','collect_eggs','chop_wood'].includes(id)){
      assert.ok(!a.cargo);
      assert.ok(Object.values(a.delivered).some(n=>n>0));
    }
  }
});

test('a complete new house and a rebuild have the same work, breaks, materials and estimate',()=>{
  function cottage(duty){
    const {w,a}=workshop(),h=w.houses[1];
    w.wood=10;w.mine.ore=1;h.build=0;a.x=h.x;
    if(duty==='rebuild')Object.assign(h,{health:0,burnedAt:0});
    const estimate=duties(w,a,duty)[0].estimatedSeconds;
    v.selectDuty(w,a,duty);
    const sections=[],strikes=[];
    for(let tick=1;tick<=300&&!a.completedCycles[duty];tick++){
      v.tick(w);
      if(h.build>sections.length)sections.push(tick);
      if(a.swing===w.tick)strikes.push(tick);
    }
    assert.equal(a.completedCycles[duty],1);
    assert.equal(w.wood,0);
    assert.equal(w.mine.ore,0);
    assert.equal(h.health,100);
    assert.equal(h.build,10);
    assert.equal(w.tick,277);
    assert.ok(estimate>=w.tick*v.step);
    return {estimate,sections,strikes};
  }
  assert.deepEqual(cottage('build'),cottage('rebuild'));
});

test('visitors can light one lantern at midday, with no double booking or work on a burning porch',()=>{
  const {w,a}=workshop(),b=v.joinVillage(w,'Sky');
  const l=w.lighting.posts[2],h=w.houses[0];
  w.timeLock.seconds=12*3600;
  l.lit=h.lantern.lit=false;h.fire=30;
  a.x=l.x-10;a.inside=true;
  const w0=JSON.stringify(w),plan=duties(w,a,'light_lantern')[0];
  assert.equal(JSON.stringify(w),w0);
  assert.equal(plan.context.unlit.length,1);
  v.selectDuty(w,a,'light_lantern');
  const taken=duties(w,b,'light_lantern')[0];
  assert.equal(taken.state,'waiting');
  assert.equal(taken.context.unlit[0].worker,a.kind);
  run(w,17);assert.equal(l.lit,false);
  v.tick(w);
  assert.equal(l.litAt,w.timeLock.wick);
  assert.ok(l.lit&&l.burnAt>l.litAt);
  assert.equal(a.completedCycles.light_lantern,1);
  assert.equal(a.order,undefined);
  assert.equal(h.lantern.lit,false);
});

test('a guard order in shelter waits for recovery, then arms the visitor automatically',()=>{
  const {w,a}=workshop(),foe=monster(w);
  a.x=w.houses[0].x;a.life=4;
  foe.x=a.x+24;w.actors.push(foe);
  v.selectDuty(w,a,'harvest');
  v.tick(w);
  assert.ok(a.inside&&a.fear);
  assert.equal(duties(w,a,'guard')[0].state,'waiting');
  v.selectDuty(w,a,'guard');
  // Recovering from 4 to 6 HP in cover takes just over 14 seconds.
  run(w,139);
  assert.ok(a.inside&&a.fear&&Math.abs(a.life-5.96)<1e-9);
  assert.equal(a.order?.duty,'guard');
  for(let i=0;i<10&&a.inside;i++)v.tick(w);
  assert.ok(a.life>=6&&!a.inside&&!a.fear);
  assert.equal(a.action,'Defending the village');
});

test('a direct hit before the visitor reacts stops supper even when it knocks them down',()=>{
  const {w,a}=workshop(),foe=monster(w);
  a.life=2;a.hunger=60;
  foe.x=a.x-6;foe.cd=0;w.actors.unshift(foe);
  v.selectDuty(w,a,'eat_supper');
  v.tick(w);
  assert.ok(a.down);
  assert.match(a.failedDuty.reason,/attack.*Stone brute/);
  assert.equal(a.failedDuty.requestedDuty,'eat_supper');
  assert.equal(a.order,undefined);
  assert.equal(a.completedCycles.eat_supper,undefined);
});

test('a visitor under siege leaves the last ration for a patient and flees an unsafe dining room',()=>{
  const {w,a}=workshop(),foe=monster(w);
  const patient=v.joinVillage(w,'Skye');
  Object.assign(patient,{x:400,down:v.woundTicks,downCause:'hunger',life:0});
  a.x=w.houses[0].x;a.hunger=60;foe.x=a.x+24;
  w.actors.push(foe);w.food=1;
  v.selectDuty(w,a,'eat_supper');
  v.tick(w);
  assert.ok(a.inside&&a.fear);
  assert.equal(a.order,undefined);
  assert.match(a.failedDuty.reason,/No food/);
  assert.equal(w.food,1);
  assert.equal(duties(w,a,'eat_supper')[0].state,'waiting');
  w.food=2;
  run(w,20);
  assert.equal(w.food,2);
  assert.ok(a.inside&&!a.completedCycles.eat_supper);
  assert.ok(v.selectDuty(w,a,'eat_supper'));
  run(w,4);
  assert.ok(a.inside&&a.task?.job==='eat');
  w.houses[0].health=0;
  v.tick(w);
  assert.ok(!a.inside&&a.fear);
  assert.equal(a.failedDuty.requestedDuty,'eat_supper');
  assert.equal(a.order,undefined);
  assert.equal(w.food,2);
  assert.equal(a.completedCycles.eat_supper,undefined);
});

test('cowering ends a harvest without discarding its load or awarding a cycle later',()=>{
  const {w,a}=workshop();
  v.selectDuty(w,a,'harvest');
  for(let i=0;i<100&&!a.cargo;i++)v.tick(w);
  assert.equal(a.cargo.duty,'harvest');
  for(const offset of [-32,32]){
    const foe=monster(w);
    foe.x=a.x+offset;w.actors.push(foe);
  }
  v.tick(w);
  assert.equal(a.action,'Cowering');
  assert.equal(a.failedDuty.requestedDuty,'harvest');
  assert.equal(a.cargo.duty,undefined);
  w.actors=[a];run(w,200);
  assert.equal(a.delivered.food,1);
  assert.equal(a.completedCycles.harvest,undefined);
});

test('a supper order fails with an empty pantry and a fresh order can consume one portion',()=>{
  const {w,a}=workshop();
  a.x=w.houses[0].x;a.hunger=71;w.food=0;
  assert.equal(v.selectDuty(w,a,'eat_supper'),false);
  assert.match(a.failedDuty.reason,/food/i);
  assert.equal(a.order,undefined);
  const plan=duties(w,a,'eat_supper')[0];
  assert.equal(plan.state,'waiting');
  assert.equal(plan.context.food,0);
  run(w,14);
  assert.ok(a.hunger>71&&!a.completedCycles.eat_supper);
  w.food=2;
  run(w,20);
  assert.equal(w.food,2);
  assert.ok(v.selectDuty(w,a,'eat_supper'));
  for(let i=0;i<40&&!a.completedCycles.eat_supper;i++)v.tick(w);
  assert.equal(a.hunger,0);
  run(w,30);
  assert.equal(w.food,1);
  assert.equal(a.completedCycles.eat_supper,1);
  assert.ok(a.resting&&a.inside&&!a.order);
  assert.equal(a.action,'Reading a book');
});

test('idle readers stay put through half rest, then nap and read inside the same cottage',()=>{
  const {w,a}=workshop();
  const x=a.x=w.houses[0].x+40;
  run(w,60);
  assert.ok(a.resting&&!a.move&&!a.inside);
  assert.equal(a.action,'Reading a book');
  assert.equal(a.x,x);
  assert.equal(a.task,null);
  assert.equal(v.dutyTasks(w,a).sleep.job,'sleep');
  assert.equal(a.order,undefined);
  assert.equal(a.action,'Reading a book');
  a.rest=v.restMax/2;
  v.tick(w);
  assert.equal(a.x,x);
  assert.ok(a.resting&&a.rest<v.restMax/2);
  v.tick(w);
  assert.ok(a.move&&!a.resting&&!a.bed&&a.x<x);
  const walk=a.task;
  run(w,40);
  assert.ok(a.inside&&!a.order&&a.rest>v.restMax/2);
  assert.equal(a.task,walk);
  run(w,190);
  assert.ok(a.inside&&a.rest>v.restMax*.75);
  assert.equal(duties(w,a,'sleep')[0].state,'ready');
  assert.ok(a.inside&&a.task===walk);
  const door=a.x;
  run(w,200);
  assert.deepEqual(a.completedCycles,{sleep:1});
  assert.equal(a.x,door);
  assert.ok(a.resting&&a.inside&&!a.task);
  assert.equal(a.action,'Reading a book');
  const rest=a.rest;
  v.tick(w);
  assert.equal(a.rest,rest-v.restLoss);
  assert.equal(a.dutyTicks,0);
  a.rest=v.restMax/2-1;
  v.tick(w);
  assert.ok(a.inside&&!a.resting&&!a.move);
  assert.equal(a.task.job,'sleep');
  assert.equal(a.x,door);
});

test('visitors can order sleep while reading above half rest or partway through an idle nap',()=>{
  for(const start of [1,.75,.6,.45]){
    const {w,a}=workshop();
    a.x=w.houses[0].x+40;
    a.rest=v.restMax*start;
    run(w,30);
    if(start>.5)assert.ok(a.resting&&!a.inside);
    else assert.ok(a.inside&&!a.order);
    const nap=a.task;
    assert.equal(duties(w,a,'sleep')[0].state,'ready');
    assert.ok(v.selectDuty(w,a,'sleep'));
    assert.ok(!a.resting&&!a.bed);
    if(nap)assert.equal(a.task,nap);
    assert.equal(duties(w,a,'sleep')[0].state,'active');
    run(w,500);
    assert.equal(a.completedCycles.sleep,1);
    assert.ok(a.inside&&a.stayAsleep);
    assert.equal(duties(w,a,'sleep')[0].state,'ready');
  }
});

test('an idle reader takes shelter and resumes reading indoors after danger passes',()=>{
  const {w,a}=workshop(),foe=monster(w);
  a.x=w.houses[0].x+15;
  run(w,2);
  assert.ok(a.resting);
  foe.x=a.x+45;w.actors.push(foe);
  v.tick(w);
  assert.ok(!a.resting&&!a.bed&&a.fear&&a.move);
  run(w,10);
  for(let i=0;i<50;i++){
    v.tick(w);
    assert.ok(a.fear&&a.inside&&!a.resting&&!a.task);
  }
  w.actors=[a];run(w,45);
  assert.ok(!a.fear&&a.inside&&a.resting);
  assert.equal(a.action,'Reading a book');
  assert.equal(a.dutyTicks,0);
});

test('indoor readers lose shelter when their own cottage becomes unsafe',()=>{
  for(const damage of [{health:5},{build:0},{fire:30}]){
    const {w,a}=workshop(),[home,other]=w.houses;
    other.build=10;
    Object.assign(a,{x:home.x+3,inside:true});
    v.tick(w);
    assert.ok(a.inside&&a.resting);
    Object.assign(home,damage);
    v.tick(w);
    assert.ok(!a.inside);
    assert.ok(Math.abs(a.x-home.x)<6);
    if(home.fire)assert.ok(!a.resting&&a.move);
  }
});

test('a reading break uses the current cottage, then a stroll takes the visitor outside',()=>{
  const {w,a}=workshop();
  a.x=w.houses[0].x;a.inside=true;
  a.completedCycles.auto=a.id%2; // Next break is reading.
  const plan=duties(w,a,'auto')[0];
  assert.equal(plan.activity,'read');
  assert.equal(plan.x,a.x);
  assert.ok(v.selectDuty(w,a,'auto'));
  for(let i=0;i<workTicks.leisure;i++){
    v.tick(w);
    assert.ok(a.inside&&!a.move);
    if(a.order)assert.equal(a.action,'Reading a book');
  }
  assert.ok(!a.order);
  run(w,10);
  assert.ok(a.inside&&a.resting);
  assert.equal(a.dutyTicks,workTicks.leisure);
  assert.equal(duties(w,a,'auto')[0].activity,'stroll');
  assert.ok(v.selectDuty(w,a,'auto'));
  v.tick(w);
  assert.ok(!a.inside&&!a.resting&&a.move);
});

test('a tired idle visitor commits to a safe door even if another opens during the walk',()=>{
  const w=v.create(12);
  w.actors=[];w.forecast=w.nextAttack=1e5;
  v.setTimeLock(w,true);
  const a=v.joinVillage(w,'Nim'),[home,,nearer]=w.houses;
  a.rest=500;
  for(let i=0;i<1200&&!a.completedCycles.sleep;i++){
    const x=a.x;
    if(i===80)nearer.build=10;
    v.tick(w);
    assert.ok(Math.abs(a.x-x)<=2.201);
    assert.equal(a.order,undefined);
    if(a.travel!==undefined)continue;
    assert.equal(a.task.job,'sleep');
    assert.equal(a.task.x,home.x);
    assert.equal(a.action,a.inside?'Sleeping in cottage 1':'Heading to cottage 1 to sleep');
  }
  assert.ok(a.inside&&a.rest===v.restMax);
  assert.deepEqual(a.completedCycles,{sleep:1});
});

test('tired idle visitors read outside while no cottage is safe and return as soon as one opens',()=>{
  const {w,a}=workshop(),[home,other]=w.houses;
  home.build=0;a.x=home.x;a.rest=120;
  assert.ok(v.selectDuty(w,a,'guard'));
  assert.equal(v.selectDuty(w,a,'sleep'),false);
  assert.match(a.failedDuty.reason,/safe cottage/i);
  assert.equal(a.action,'Looking for a reading spot');
  assert.equal(duties(w,a,'sleep')[0].state,'waiting');
  run(w,60);
  assert.ok(!a.inside);
  assert.equal(a.task,null);
  assert.equal(a.action,'Reading under a tree');
  assert.ok(a.resting&&!a.move);
  assert.equal(a.x,a.bed.x);
  assert.equal(a.order,undefined);
  assert.deepEqual(a.completedCycles,{});
  assert.equal(a.rest,120-60*v.restLoss);
  home.build=10;
  v.tick(w);
  assert.ok(!a.resting&&!a.bed);
  assert.equal(a.task.job,'sleep');
  assert.equal(a.action,'Heading to cottage 1 to sleep');
  run(w,40);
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

test('a reader leaves a burning tree, avoids danger and puts the book away for a new order',()=>{
  const {w,a}=workshop();
  const home=w.houses[0];
  home.health=5;a.x=home.x;a.rest=500;
  run(w,60);
  assert.equal(a.action,'Reading under a tree');
  const tree=w.trees.find(t=>t.id===a.bed.tree);
  tree.fire=30;
  for(const t of w.trees)t.size=0;
  v.tick(w);
  assert.ok(!a.resting&&a.move);
  assert.ok(Math.abs(a.bed.x-tree.x)>=25);
  run(w,65);
  assert.equal(a.action,'Reading in the grass');
  const foe=monster(w);
  foe.x=a.x+50;w.actors.push(foe);
  v.tick(w);
  assert.ok(a.fear&&!a.resting&&!a.bed);
  assert.equal(a.order,undefined);
  w.actors=[a];
  run(w,130);
  assert.ok(a.resting);
  assert.ok(v.selectDuty(w,a,'guard'));
  assert.ok(!a.bed&&!a.resting);
  v.tick(w);
  assert.equal(a.task.job,'patrol');
});

test('a funeral ends on the same tick with absent, present or late visitors',()=>{
  function service(position,duty){
    const w=v.create(12),resident=w.actors[0];
    v.setTimeLock(w,true);
    w.tick=12;w.actors=[resident];resident.x=-464;
    const grave={id:999,name:'Sol',x:-448,t:0,pending:true};
    w.family.graves.push(grave);
    const a=v.joinVillage(w,'Nova');
    a.x=position;delete a.travel;
    if(duty==='sleep')a.rest=v.restMax/2;
    v.selectDuty(w,a,duty);
    v.tick(w);
    assert.equal(w.funeral.spots.includes(a.id),duty==='attend_funeral');
    assert.equal(v.resources(w).funeral.name,'Sol');
    assert.match(duties(w,a).find(d=>d.id==='attend_funeral').description,/Sol.*end/);
    if(duty==='attend_funeral')assert.equal(duties(w,a,duty)[0].state,'active');
    run(w,69);
    assert.equal(w.funeral.quiet,69);
    v.tick(w);
    assert.equal(w.funeral,undefined);
    assert.ok(grave.flowers);
    assert.ok(!a.vigil&&a.task?.job!=='funeral');
    return a;
  }
  assert.equal(service(-432,'auto').completedCycles.attend_funeral,undefined);
  assert.equal(service(-143,'sleep').inside,true);
  assert.equal(service(610,'attend_funeral').completedCycles.attend_funeral,undefined);
  const mourner=service(-432,'attend_funeral');
  assert.equal(mourner.completedCycles.attend_funeral,1);
  assert.equal(mourner.order,undefined);
  assert.ok(mourner.story.entries.some(e=>e.msg.includes('Mourned Sol')));
});

test('a visitor hauling goods misses this funeral even if another grave is pending',()=>{
  const {w,a}=workshop();
  w.crops[0].x=a.x=540;
  v.selectDuty(w,a,'harvest');
  run(w,28);
  assert.equal(a.cargo.duty,'harvest');
  const mourner=v.joinVillage(w,'Reed');
  mourner.x=-464;delete mourner.travel;
  const first={id:999,name:'Sol',x:-448,t:0,pending:true};
  const next={id:1000,name:'Elm',x:-420,t:8,pending:true};
  w.family.graves.push(next,first);
  for(const p of [mourner,a])v.selectDuty(w,p,'attend_funeral');
  run(w,v.funeralQuiet+1);
  assert.ok(first.flowers&&next.pending);
  assert.equal(mourner.completedCycles.attend_funeral,1);
  assert.equal(a.order,undefined);
  assert.match(a.failedDuty.reason,/funeral ended/i);
  assert.equal(a.cargo.duty,'harvest');
  run(w,420);
  assert.equal(a.completedCycles.harvest,1);
  assert.equal(a.completedCycles.attend_funeral,undefined);
});

test('the catalog still reports material costs and reservations after a failed order',()=>{
  const {w,a}=workshop();
  w.wood=w.mine.ore=0;
  assert.equal(v.selectDuty(w,a,'build'),false);
  const before=JSON.stringify(w),job=duties(w,a,'build')[0];
  assert.equal(JSON.stringify(w),before);
  assert.equal(job.state,'waiting');
  assert.deepEqual(job.context.stores,{timber:0,iron:0});
  assert.deepEqual(job.context.sites[0],{x:125,cottage:2,worker:undefined,
    nextStep:{timber:1,iron:1},remaining:{timber:5,iron:1}});
  assert.equal(job.waitingFor,undefined);
  w.wood=5;w.mine.ore=1;
  assert.ok(v.selectDuty(w,a,'build'));
  a.x=125;run(w,26);
  const b=v.joinVillage(w,'Petal');
  const occupied=duties(w,b,'build')[0];
  assert.equal(occupied.state,'waiting');
  assert.equal(v.selectDuty(w,b,'build'),false);
  assert.match(b.failedDuty.reason,/iron/);
  assert.equal(occupied.context.sites[0].worker,'Nova');
  assert.deepEqual(occupied.context.sites[0].remaining,{timber:4,iron:0});
  v.selectDuty(w,a,'mine');
  assert.deepEqual(duties(w,b,'mine')[0].context.tunnels,{east:'Nova',west:null});
  v.selectDuty(w,a,'harvest');
  assert.deepEqual(duties(w,b,'harvest')[0].context,{matchingSites:1,occupied:[{x:w.crops[0].x,worker:'Nova'}]});
});

test('auto alternates a single passive reading break and stroll with no chores or free meals',()=>{
  const {w,a}=workshop();
  a.x=w.houses[1].x;a.hunger=64;
  const start=v.resources(w),actions=new Set();
  for(let i=1;i<=2;i++){
    const before=JSON.stringify(w),job=duties(w,a,'auto')[0];
    assert.equal(JSON.stringify(w),before);
    assert.match(job.estimateFor,/passive.*read.*stroll/i);
    assert.ok(v.selectDuty(w,a,'auto'));
    const rest=a.rest,hunger=a.hunger;
    for(let j=0;j<job.estimatedSeconds/v.step&&a.order?.duty==='auto';j++){
      v.tick(w);
      actions.add(a.action);
      assert.ok(!a.task||a.task.job==='leisure');
      assert.ok(!v.workClaim(w,a)&&!a.cargo&&!a.inside);
    }
    assert.equal(a.order,undefined);
    assert.equal(a.lastCompletedDuty,'auto');
    assert.deepEqual(a.completedCycles,{auto:i});
    assert.ok(a.rest<rest&&a.hunger>hunger);
    assert.ok(!a.resting&&!a.bed);
  }
  assert.ok([...actions].some(s=>s.startsWith('Reading ')));
  assert.ok(actions.has('Taking a stroll'));
  assert.deepEqual(v.resources(w).stores,start.stores);
  assert.equal(w.houses[1].build,5);
  const x=a.x;
  run(w,240);
  assert.equal(a.task,null);
  assert.ok(!a.inside&&a.resting);
  assert.equal(a.x,x);
});

test('auto ignores fires, patients and unlit lanterns, but flees monsters and accepts explicit orders',()=>{
  const {w,a}=workshop();
  w.timeLock.seconds=18*3600;
  const lamp=w.lighting.posts[2],patient=v.joinVillage(w,'Sol');
  lamp.lit=false;
  Object.assign(patient,{x:a.x+12,travel:undefined,life:0,down:v.woundTicks});
  Object.assign(w.trees[0],{fire:30,fireAge:0,spread:true});
  v.selectDuty(w,a,'guard');
  v.selectDuty(w,a,'auto');
  run(w,40);
  assert.equal(a.task.job,'leisure');
  assert.ok(!lamp.lit&&!a.order?.fireTarget&&!patient.tendedAt);
  assert.equal(w.stats.rescues,0);
  const foe=monster(w);
  foe.x=a.x+65;w.actors.push(foe);
  v.tick(w);
  assert.ok(a.fear&&!a.bed&&!a.resting);
  assert.equal(w.arrows.length,0);
  w.actors=[a,patient];
  run(w,45);
  assert.equal(a.task.job,'leisure');
  assert.deepEqual(a.completedCycles,{});
  assert.ok(v.selectDuty(w,a,'rescue'));
  assert.ok(!a.resting&&!a.bed);
  v.tick(w);
  assert.equal(a.task.job,'rescue');
});

test('one visitor can fetch both buckets from the far bank for a damaged cottage',()=>{
  const w=v.create(88,{visitorsOnly:true}),a=v.joinVillage(w,'Solo');
  w.forecast=w.nextAttack=1e6;
  a.x=505;delete a.travel;
  for(const tree of w.trees)tree.soakedUntil=500;
  const h=Object.assign(w.houses[0],{health:76,fire:60,fireAge:0});
  const estimate=()=>duties(w,a,'fight_fire')[0].context.fires[0].estimatedSecondsUntilCollapse;
  assert.equal(estimate(),38);
  assert.ok(v.selectDuty(w,a,'fight_fire',1));
  run(w,190); // The old deadline passed while the first bucket was in transit.
  assert.equal(h.fire,60);
  assert.equal(estimate(),19);
  for(let i=0;i<190&&h.fire===60;i++)v.tick(w);
  assert.equal(h.fire,30);
  assert.ok(estimate()>38-w.tick*v.step);
  for(let i=0;i<380&&h.fire;i++)v.tick(w);
  assert.equal(a.completedCycles.fight_fire,1);
  assert.ok(h.health>0&&!h.fire&&h.build===10);
});

test('one fire order covers both buckets for a cottage and stops before a second fire',()=>{
  const {w,a}=workshop(),[h,other]=w.houses;
  a.x=25;
  Object.assign(h,{fire:60,fireAge:0,spread:true});
  v.selectDuty(w,a,'fight_fire');
  const eta=duties(w,a,'fight_fire')[0].estimatedSeconds;
  for(let i=0;i<100&&h.fire>30;i++)v.tick(w);
  assert.equal(h.fire,30);
  assert.equal(a.order?.duty,'fight_fire');
  assert.equal(a.completedCycles.fight_fire,undefined);
  Object.assign(other,{build:10,fire:30,fireAge:0,spread:true});
  for(let i=0;i<180&&h.fire;i++)v.tick(w);
  assert.ok(h.soakedUntil>w.tick);
  assert.ok(w.tick*v.step<=eta);
  assert.equal(a.completedCycles.fight_fire,1);
  run(w,30);
  assert.equal(a.order,undefined);
  assert.equal(other.fire,30);
});

test('a visitor shares resident birthdays on a locked day without joining the household or getting a trade',()=>{
  const w=v.create(11);
  v.setTimeLock(w,true);
  w.forecast=1e6;
  const p=w.actors.find(p=>p.role==='Farmer'),a=v.joinVillage(w,'Winter');
  assert.equal(a.age,25);
  assert.ok(a.lifespan>=72&&a.lifespan<=88);
  const age=p.age;
  run(w,yearTicks-1);
  assert.equal(a.age,25);
  run(w,1);
  assert.equal(a.age,26);
  run(w,yearTicks);
  assert.equal(a.age,27);
  assert.equal(p.age,age+2);
  assert.equal(v.time(w),8);
  assert.equal(a.spouse,undefined);
  assert.equal(a.order,undefined);
  assert.equal(a.role,'AI villager');
  assert.equal(w.family.match?.pair.includes(a.id)??false,false);
});

test('old age follows the normal discovery and burial rules and releases the mine without delivering ore',()=>{
  for(const place of ['surface','cottage','mine']){
    const {w,a}=workshop();
    const b=v.joinVillage(w,'Sky');
    a.age=a.lifespan-1;a.birthday=10-a.lifespan*yearTicks;
    w.tick=9;
    const ore=w.mine.ore;
    if(place==='cottage')a.inside=true;
    if(place==='mine'){
      v.selectDuty(w,a,'mine');
      a.depth=42;a.task.phase='up';a.load='ore';a.cargo={amount:2,grain:0};
      v.selectDuty(w,v.joinVillage(w,'Quill'),'mine');
      assert.equal(v.selectDuty(w,b,'mine'),false);
      assert.deepEqual(v.resources(w).mine.queue,[]);
    }
    v.tick(w);
    assert.ok(a.dead);
    assert.equal(a.age,a.lifespan);
    assert.equal(w.stats.deaths,1);
    assert.ok(!w.actors.includes(a));
    assert.equal(w.mine.ore,ore);
    if(place==='mine'){
      assert.equal(v.mineTunnels(w).east,null);
      assert.ok(v.selectDuty(w,b,'mine'));
      assert.equal(v.workClaim(w,b).site,'east tunnel');
    }
    if(place==='surface'){
      assert.equal(w.family.bodies[0].id,a.id);
      assert.equal(w.family.graves.length,0);
      b.x=a.x;delete b.travel;
      v.tick(w);
    }
    assert.equal(w.family.graves[0].cause,'old age');
    assert.equal(w.family.graves[0].age,a.lifespan);
    assert.equal(v.dailySummary(w).villagers.find(p=>p.id===a.id).outcome,'died');
  }
});

test('travel estimates follow aging across a duty while rescue sprints stay at full speed',()=>{
  const times=[];
  for(const age of [25,80]){
    const {w,a}=workshop();
    Object.assign(a,{age,birthday:-age*yearTicks,lifespan:88,x:610,hunger:60});
    assert.ok(v.selectDuty(w,a,'eat_supper'));
    const before=JSON.stringify(w);
    const estimate=duties(w,a,'eat_supper')[0].estimatedSeconds;
    assert.equal(JSON.stringify(w),before);
    for(let i=0;i<1000&&!a.completedCycles.eat_supper;i++)v.tick(w);
    assert.equal(a.completedCycles.eat_supper,1);
    assert.ok(w.tick*v.step<=estimate,age+' years, '+w.tick+' ticks, estimate '+estimate);
    const p=v.joinVillage(w,'Pine');
    Object.assign(p,{down:v.woundTicks,life:0,x:200,travel:undefined});
    times.push({estimate,actual:w.tick,rescue:duties(w,a,'rescue')[0].estimatedSeconds});
  }
  assert.ok(times[1].actual>times[0].actual*1.9);
  assert.ok(times[1].estimate>times[0].estimate*1.8);
  assert.equal(times[0].rescue,times[1].rescue);
});

test('a resident and an equally old visitor follow the same nest claim, pickup and delivery',()=>{
  function collect(visitor){
    const w=v.create(11),p=w.actors.find(p=>p.role==='Farmer');
    v.setTimeLock(w,true);
    w.actors=[];
    // Match identity as well as age to compare the same personal pace.
    if(!visitor)p.id=w.next++;
    const a=visitor?v.joinVillage(w,'Nova'):p;
    w.actors=[a];w.forecast=w.nextAttack=w.mine.next=1e6;
    Object.assign(a,{x:150,travel:undefined,hunger:0,age:60,birthday:-60*yearTicks});
    const nest=w.nests[0];
    nest.eggs=2;
    const food=w.food;
    if(visitor)v.selectDuty(w,a,'collect_eggs');
    v.tick(w);
    assert.equal(a.task.job,'gather');
    assert.equal(a.task.id,nest.id);
    const path=[];
    for(let i=0;i<800&&w.food===food;i++){
      path.push([a.x,a.action,nest.eggs,a.load]);
      if(a.load)assert.equal(v.dailySummary(w).villagers.find(row=>row.id===a.id).completedCycles,0);
      v.tick(w);
    }
    assert.equal(w.food,food+2);
    assert.equal(nest.eggs,0);
    const row=v.dailySummary(w).villagers.find(row=>row.id===a.id);
    assert.equal(row.completedCycles,1);
    assert.equal(row.delivered.food,2);
    if(visitor)assert.equal(a.order,undefined);
    return path;
  }
  assert.deepEqual(collect(true),collect(false));
});

test('previewing the next patrol is read-only and matches the leg taken after entry',()=>{
  const w=v.create(11);
  w.nextHunt=1e6;
  v.setTimeLock(w,true);
  const a=v.joinVillage(w,'Nova');
  for(let i=0;i<3;i++){
    const before=JSON.stringify(w);
    const guard=duties(w,a,'guard')[0];
    assert.equal(JSON.stringify(w),before);
    v.selectDuty(w,a,'guard');
    const start=w.tick;
    while(w.tick-start<1000&&(a.completedCycles.guard||0)===i)v.tick(w);
    assert.equal(a.completedCycles.guard,i+1);
    assert.ok(Math.abs(a.x-guard.x)<=1);
    assert.ok((w.tick-start)*v.step<=guard.estimatedSeconds);
  }
});

test('a numbered building site can finish ahead of the default foundation',()=>{
  const {w,a}=workshop(),[,near,chosen]=w.houses;
  w.wood=10;
  const plan=duties(w,a,'build')[0];
  assert.equal(plan.x,near.x);
  assert.deepEqual(plan.context.sites.map(s=>s.cottage),[2,3,4,5,6]);
  a.x=chosen.x;
  assert.ok(v.selectDuty(w,a,'build',3));
  run(w,28);
  assert.equal(chosen.build,1);
  assert.equal(near.build,5);
  assert.deepEqual(v.resources(w).projects.map(p=>p.cottage),[2,3]);
  const copy=v.restore(JSON.parse(JSON.stringify(w)));
  for(const world of [w,copy]){
    const worker=world.actors.find(p=>p.agent);
    const job=duties(world,worker,'build')[0];
    assert.equal(job.cottage,3);
    assert.equal(job.claim.site,'cottage 3');
    run(world,Math.ceil(job.estimatedSeconds/v.step));
    assert.equal(worker.completedCycles.build,1);
    assert.equal(worker.order,undefined);
    assert.equal(world.houses[2].build,10);
    assert.equal(world.houses[1].build,5);
    assert.equal(world.wood,0);
    assert.equal(duties(world,worker,'build')[0].context.sites[0].cottage,2);
  }
});

test('a specific repair waits for a delivery and keeps its destination',()=>{
  const {w,a}=workshop(),[first,second]=w.houses;
  first.health=3;
  Object.assign(second,{build:10,health:92});
  w.crops[0].growth=1;
  a.x=w.crops[0].x;
  v.selectDuty(w,a,'harvest');
  for(let i=0;i<60&&!a.cargo;i++)v.tick(w);
  assert.ok(a.cargo);
  v.selectDuty(w,a,'repair',2);
  const job=duties(w,a,'repair')[0];
  assert.equal(job.state,'waiting');
  assert.equal(job.cottage,2);
  assert.equal(job.x,second.x);
  run(w,Math.ceil(job.estimatedSeconds/v.step));
  assert.equal(a.completedCycles.harvest,1);
  assert.equal(a.completedCycles.repair,1);
  assert.equal(second.health,100);
  assert.equal(first.health,3);
});

test('a shortage during a walk names the actual project even if others also need supplies',()=>{
  const {w,a}=workshop(),[first,second]=w.houses;
  first.health=76;Object.assign(second,{build:10,health:68});
  a.x=second.x+100;
  assert.ok(v.selectDuty(w,a,'repair'));
  assert.equal(a.task.id,second.id);
  w.mine.ore=0;
  v.tick(w);
  assert.match(a.failedDuty.reason,/cottage 2.*iron/);
  assert.equal(a.order,undefined);
});

test('an order behind a delivery requires the right supplies and never discards the load',()=>{
  const {w,a}=workshop();
  w.food=0;w.mine.ore=0;a.hunger=60;
  assert.ok(v.selectDuty(w,a,'harvest'));
  run(w,v.workTicks.reap);
  assert.equal(a.cargo.duty,'harvest');
  assert.equal(v.selectDuty(w,a,'build'),false);
  assert.match(a.failedDuty.reason,/iron/);
  assert.equal(a.task.job,'deliver');
  assert.equal(a.cargo.duty,'harvest');
  assert.ok(v.selectDuty(w,a,'eat_supper'));
  assert.equal(w.food,0);
  // Check the pantry at supper, before the mill turns the wheat into flour.
  for(let i=0;i<150&&!a.completedCycles.eat_supper;i++)v.tick(w);
  assert.equal(a.completedCycles.harvest,1);
  assert.equal(a.completedCycles.eat_supper,1);
  assert.equal(a.delivered.food,1);
  assert.equal(w.grain,1);
  assert.equal(w.food,0);
});

test('a night clock change ends the funeral order even before the first gathering tick',()=>{
  const {w,a}=workshop();
  w.family.graves.push({id:999,x:-448,name:'Sol',pending:true,t:0});
  w.tick=12;
  assert.ok(v.selectDuty(w,a,'attend_funeral'));
  w.paused=true;
  v.setTimeLock(w,false);
  v.setClockMode(w,'local',new Date('2030-05-10T23:00:00Z'),'UTC');
  assert.equal(w.tick,12);
  assert.equal(a.order,undefined);
  assert.match(a.failedDuty.reason,/daylight/);
  assert.equal(w.family.graves[0].pending,true);
  assert.equal(a.completedCycles.attend_funeral,undefined);
});
