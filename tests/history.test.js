'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const v=require('../src/world');
const {yearTicks}=require('../src/work');
const makeMonster=require('./monster');
const run=(w,n)=>{for(let i=0;i<n;i++)v.tick(w)};
const reload=w=>v.restore(JSON.parse(JSON.stringify(w)));
const people=w=>w.actors.filter(a=>a.role);
const messages=p=>p.story.entries.map(e=>e.msg).join(' ');

function quiet(){
  const w=v.create(4242);
  w.nextAttack=w.forecast=w.mine.next=10000;
  w.actors=people(w);w.food=0;
  w.family.nextCourt=10000;
  return w;
}

test('a renamed village retains its events, founding chapter and living and archived stories',()=>{
  const w=quiet();
  w.tick=140;
  w.events.unshift({t:42,msg:'Dawn broke over Glenmoss.',icon:'sky'});
  w.family.history.push({...w.events[0]});
  const story={entries:[{t:30,msg:'Came to Glenmoss as a farmer, aged 26.'}]};
  w.family.graves.push({id:1001,name:'Hazel',story});
  w.family.archive.push({id:1002,name:'Ivy',story});
  const expected=reload(w);
  const old=JSON.parse(JSON.stringify(w).replaceAll('Glenmoss','Mossvale'));
  const migrated=v.restore(old);
  assert.deepEqual(migrated,expected);
  assert.deepEqual(reload(migrated),expected);
  run(migrated,30);run(expected,30);
  assert.deepEqual(migrated,expected);
});

test('a procession reaches the grave, mourns for seven seconds, leaves flowers and resumes work',()=>{
  const w=quiet(),[p,q,r]=w.actors;
  w.tick=9;p.lifespan=p.age+1;p.birthday=10-p.lifespan*yearTicks;
  p.spouse=q.id;q.spouse=p.id;
  p.x=q.x=-380;r.x=-500;
  run(w,2);
  const g=w.family.graves[0];
  assert.equal(g.id,p.id);
  assert.match(messages(g),/Died of old age/);
  assert.match(messages(q),/Lost their spouse Rowan/);
  let walking=false;
  while(w.tick<98&&w.funeral?.quiet!==1){
    v.tick(w);
    if(q.action==='Going to Rowan’s funeral')walking=true;
  }
  assert.ok(walking);
  assert.equal(w.funeral.quiet,1);
  assert.equal(q.action,'Mourning Rowan');
  assert.ok(q.x<g.x&&r.x>g.x&&q.dir===1&&r.dir===-1);
  const copy=reload(w);
  for(const world of [w,copy]){
    run(world,68);
    assert.equal(world.funeral.id,g.id);
    v.tick(world);
    assert.ok(!world.funeral);
    assert.ok(world.family.graves[0].flowers);
    assert.equal(world.family.chronicle[0].name,'Farewell to Rowan');
    for(const p of people(world).filter(p=>[q.id,r.id].includes(p.id))){
      assert.match(messages(p),/Mourned Rowan/);
      assert.ok(!p.vigil);
      assert.notEqual(p.action,'Mourning Rowan');
    }
  }
  assert.deepEqual(w,copy);
});

test('a nearby monster delays a service, then two casualties receive separate funerals',()=>{
  const w=quiet(),[p,q,r]=w.actors;
  const brute=makeMonster(w);
  brute.x=-448;
  w.actors.push(brute);
  for(const a of [p,q]){a.down=1;a.life=0}
  p.x=q.x=r.x=-270;
  run(w,15);
  assert.ok(!w.funeral);
  assert.equal(w.family.graves.filter(g=>g.pending).length,2);
  w.actors=[r];
  run(w,270);
  assert.ok(!w.funeral);
  assert.equal(w.family.graves.filter(g=>g.flowers).length,2);
  assert.deepEqual(w.family.chronicle.map(e=>e.name),['Farewell to Pip','Farewell to Rowan','The founding of Glenmoss']);
  assert.match(messages(r),/Mourned Pip.*Mourned Rowan/);
});

test('biographies stay with the deceased after the three visible gravestones rotate',()=>{
  const w=quiet();
  for(let i=0;i<4;i++){
    const p={...v.create(i).actors.find(a=>a.role),id:w.next++,kind:'Resident '+i,down:1,life:0};
    p.x=w.actors[0].x;
    w.actors.push(p);
    run(w,2);
    for(let j=0;j<460&&w.family.graves[0].pending;j++)v.tick(w);
    assert.ok(!w.family.graves[0].pending);
  }
  const copy=reload(w);
  assert.equal(copy.family.graves.length,3);
  assert.equal(copy.family.archive.length,1);
  assert.equal(copy.family.archive[0].name,'Resident 0');
  assert.match(messages(copy.family.archive[0]),/Died of wounds/);
});

test('earlier saves start dated records without replaying old services or resetting progress',()=>{
  const w=quiet();
  w.tick=501;
  for(const a of w.actors)delete a.story;
  delete w.family.archive;delete w.family.chronicle;
  w.family.graves=[{id:300,name:'Finch',age:86,x:-433,t:334}];
  const restored=reload(w);
  assert.equal(restored.actors[0].story.entries[0].t,501);
  run(restored,25);
  assert.ok(!restored.funeral);
  assert.deepEqual(reload(restored),restored);
});

test('a teenager learning from a parent creates a shared memory just once',()=>{
  const w=quiet(),[p,q]=w.actors;
  q.age=13;q.role='Teen';q.birthday=-13*yearTicks;
  q.parents=[{name:p.kind,id:p.id}];p.x=-143;q.x=-156;p.wait=4;
  run(w,20);
  assert.equal(q.mentor,p.id);
  assert.match(messages(q),/learning from Rowan/);
  assert.equal(p.story.entries.filter(e=>e.msg.includes('teaching Pip')).length,1);
});

test('a fatal bolt counts as a victory in the ranger’s own history',()=>{
  const w=v.create(3),r=w.actors.find(a=>a.role==='Ranger'),m=makeMonster(w);
  w.actors=[r,m];r.x=0;m.x=45;m.life=1;
  run(w,6);
  assert.equal(r.story.kills,1);
  assert.match(messages(r),/Defeated a stone brute/);
  assert.equal(people(w)[0].story.kills,1);
  assert.ok(!m.retreat);
});

for(const job of ['build','rebuild','repair'])test(job+' requires both timber and iron and consumes iron once across interruptions',()=>{
  const w=quiet(),a=w.actors[0],h=w.houses[0];
  w.actors=[a];a.x=h.x;a.hunger=0;w.tick=60;w.wood=10;w.mine.ore=0;
  if(job==='build')h.build=2;
  if(job==='rebuild')Object.assign(h,{health:0,build:0,burnedAt:0});
  if(job==='repair')Object.assign(h,{health:80,armor:2});
  const {build,health}=h;
  const task=()=>({job:job==='repair'?'repair':'build',id:h.id,x:h.x,label:job});
  a.task=task();run(w,25);
  assert.equal(h.health,health);assert.equal(h.build,build);assert.equal(w.wood,10);
  w.mine.ore=1;w.wood=0;a.task=task();run(w,25);
  assert.equal(w.mine.ore,1);assert.equal(h.health,health);assert.equal(h.build,build);
  w.wood=10;a.task=task();run(w,32);
  assert.equal(w.mine.used,1);
  assert.equal(w.mine.ore,0);
  assert.ok(h.ironPaid);
  a.task=null;
  const copy=reload(w),site=copy.houses[0];
  copy.actors[0].task=task();
  for(let i=0;i<1100&&site.ironPaid;i++)v.tick(copy);
  assert.ok(!site.ironPaid);
  assert.equal(site.build,10);assert.equal(site.health,100);
  assert.equal(copy.mine.used,1);
  assert.equal(copy.wood,job==='build'?2:job==='repair'?9:0);
  assert.equal(site.armor,3);
  assert.equal(copy.actors[0].story[job==='repair'?'repairs':'homes'],1);
});

test('a village with no shelter or iron can mine, deliver to the mill and rebuild',()=>{
  const w=quiet(),a=w.actors[0],h=w.houses[0];
  w.houses[1].build=0; // Isolate reconstruction rather than finishing the starter frame.
  w.actors=[a];w.wood=10;w.mine.ore=0;w.mine.next=0;
  a.x=v.pitX;
  Object.assign(h,{build:0,health:0,burnedAt:0});
  run(w,1);assert.equal(a.task.job,'mine');
  for(let i=0;i<3000&&h.build<10;i++)v.tick(w);
  assert.ok(w.mine.delivered>=2);
  assert.equal(a.story.iron,w.mine.delivered);
  assert.equal(h.build,10);
  assert.equal(w.mine.ore+w.mine.used,w.mine.delivered);
  assert.ok(w.family.chronicle.some(e=>e.name==='Cottage 1 rises again'));
});

test('existing records recover dated weddings and births but never invent a kill or a rescue',()=>{
  const w=v.create(2);
  for(let i=0;i<6000&&!w.stats.births;i++)v.tick(w);
  const child=people(w).find(p=>p.role==='Baby'),parent=people(w).find(p=>p.id===child.parents[0].id);
  const wedding=parent.married,birth=child.birthday;
  assert.match(messages(parent),/Welcomed .*Married/);
  assert.match(messages(child),/Born to/);
  assert.ok(w.family.chronicle.some(e=>e.name==='The first wedding'));
  assert.ok(w.family.chronicle.some(e=>e.name==='The first valley birth'));
  for(const a of people(w))delete a.story;
  delete w.family.archive;delete w.family.chronicle;
  const old=reload(w),p=people(old).find(a=>a.id===parent.id);
  assert.ok(p.story.entries.some(e=>e.t===wedding&&e.msg.includes('married')));
  assert.ok(p.story.entries.some(e=>e.t===birth&&e.msg.includes('welcomed')));
  assert.equal(p.story.kills,0);
  assert.equal(p.story.rescues,0);
  assert.deepEqual(reload(old),old);
});

test('a fire is named in the chronicle and remembered by the affected family',()=>{
  const w=quiet(),[p,q]=w.actors,h=w.houses[0];
  p.home=h.id;p.x=240;q.x=80;
  Object.assign(h,{fire:60,health:1,ironPaid:true});
  w.tick=9;v.tick(w);
  assert.equal(w.family.chronicle[0].name,'The Orchard Lane fire');
  assert.match(messages(p),/Survived the Orchard Lane fire/);
  assert.doesNotMatch(messages(q),/Orchard Lane/);
  assert.ok(!h.ironPaid);
});

test('a nighttime death waits for daylight, and a service interrupted by dusk reconvenes at dawn',()=>{
  const w=quiet(),[p,q]=w.actors;
  w.actors=[p,q];p.x=q.x=-464;p.life=0;p.down=1;
  w.houses.forEach(h=>h.build=0);
  const at=(hour,minute=0)=>new Date(Date.UTC(2028,0,1,hour,minute));
  v.setClockMode(w,'local',at(3),'UTC');
  run(w,30);
  const grave=w.family.graves[0];
  assert.ok(grave.pending&&!w.funeral&&!q.vigil);
  v.refreshClock(w,at(5,36));
  q.x=-464;
  run(w,18);
  assert.equal(q.vigil,p.id);
  w.paused=true;
  v.refreshClock(w,at(18,36));
  assert.ok(v.dark(w)&&!w.funeral&&!q.vigil);
  assert.doesNotMatch(q.action,/Mourning/);
  assert.ok(grave.pending&&!grave.flowers);
  const copy=v.restore(JSON.parse(JSON.stringify(w)),at(19));
  copy.paused=false;run(copy,90);
  assert.ok(!copy.funeral&&copy.family.graves[0].pending);
  v.refreshClock(copy,new Date(Date.UTC(2028,0,2,6)));
  run(copy,300);
  assert.ok(copy.family.graves[0].flowers);
  const farewell=copy.family.chronicle.filter(e=>e.name==='Farewell to Rowan');
  assert.equal(farewell.length,1);
  assert.equal(farewell[0].hour,6);
});
