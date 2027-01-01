'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const v=require('../src/world');
const {addNightGame}=require('./scenarios');
const makeMonster=require('./monster');
const run=(w,n)=>{for(let i=0;i<n;i++)v.tick(w)};
const reload=w=>v.restore(JSON.parse(JSON.stringify(w)));

// Let a real melee strike knock Rowan down, then leave the valley quiet.
function casualty(){
  const w=v.create(42);
  const [patient,helper,ranger]=w.actors.filter(a=>a.role);
  const brute=makeMonster(w);
  w.forecast=w.nextAttack=w.mine.next=10000;
  w.food=0;
  for(const h of w.houses)h.build=0;
  patient.x=brute.x=0;patient.life=1;brute.cd=0;
  w.actors=[brute,patient];
  v.tick(w);
  assert.equal(patient.down,990);
  assert.equal(patient.life,0);
  assert.equal(w.stats.injuries,1);
  w.actors=[patient];
  return {w,patient,helper,ranger,brute};
}

test('a wounded villager cannot stand up unaided, even with food, and dies after 99 seconds',()=>{
  const {w,patient,helper}=casualty();
  w.food=30;
  run(w,989);
  // A spouse returning at the last moment is still too far away to help.
  patient.spouse=helper.id;helper.spouse=patient.id;
  helper.x=-400;
  w.actors.push(helper);
  assert.equal(patient.down,1);
  assert.equal(patient.x,0);
  assert.ok(!patient.move&&!patient.task);
  assert.equal(w.stats.deaths,0);
  const copy=reload(w);
  for(const world of [w,copy]){
    v.tick(world);
    assert.ok(!world.actors.some(a=>a.id===patient.id));
    assert.equal(world.stats.deaths,1);
    assert.equal(world.stats.rescues,0);
    assert.equal(world.family.graves.length,0);
    assert.equal(world.family.bodies[0].cause,'wounds');
    assert.equal(world.actors.find(a=>a.id===helper.id).widowed,patient.kind);
    assert.match(world.family.history[0].msg,/Rowan died of wounds/);
  }
  assert.deepEqual(w,copy);
});

test('only the nearest adult runs to the patient and completes 2.5 seconds of care after a reload',()=>{
  const {w,patient,helper,ranger}=casualty();
  helper.x=-174;ranger.x=260;
  w.actors.push(ranger,helper);
  // Stop within one pixel of the treatment spot, including braking.
  let travel=0;
  while(helper.x<-15&&travel<45){v.tick(w);travel++}
  assert.ok(travel>40&&helper.x>=-15&&helper.x<=-14);
  assert.equal(helper.task.job,'rescue');
  assert.equal(helper.task.id,patient.id);
  assert.equal(helper.task.work,0);
  assert.equal(patient.down,v.woundTicks-travel);
  assert.notEqual(ranger.task?.job,'rescue');
  run(w,10);
  assert.equal(helper.task.work,10);
  assert.equal(patient.down,v.woundTicks-travel-1);
  const copy=reload(w);
  for(const world of [w,copy]){
    run(world,14);
    assert.equal(world.actors[0].down,v.woundTicks-travel-1);
    v.tick(world);
    assert.equal(world.actors[0].down,0);
    assert.equal(world.actors[0].life,4);
    assert.equal(world.stats.rescues,1);
    assert.equal(world.actors[1].story.rescues,0);
    assert.equal(world.actors[2].story.rescues,1);
    assert.match(world.actors[2].story.entries[0].msg,/Saved Rowan/);
    assert.match(world.actors[0].story.entries[0].msg,/helped back up by Pip/);
    assert.equal(world.stats.deaths,0);
    assert.equal(world.events.filter(e=>e.msg==='Pip helped Rowan back up.').length,1);
  }
  assert.deepEqual(w,copy);
});

test('an interrupted rescue resumes the countdown and another adult can take over',()=>{
  const {w,patient,helper,ranger,brute}=casualty();
  helper.x=14;helper.ration=true;w.actors.push(helper);
  run(w,10);
  assert.equal(helper.task.work,10);
  brute.x=65;w.actors.push(brute);
  run(w,30);
  assert.ok(helper.fear);
  assert.ok(helper.ration);
  assert.ok(patient.down<v.woundTicks-20&&patient.down>0);
  assert.equal(w.stats.rescues,0);
  w.actors=[patient,ranger];ranger.x=-14;
  w.food=2;
  run(w,25);
  assert.equal(w.stats.rescues,1);
  assert.equal(patient.life,4);
  assert.equal(w.food,2);
});

test('a distant helper cannot revive someone remotely and old saves get one fresh deadline',()=>{
  const {w,patient,helper}=casualty();
  delete w.stats.rescues;
  patient.down=2;
  v.restore(w);
  assert.equal(patient.down,v.woundTicks);
  run(w,v.woundTicks-10);
  helper.x=250;w.actors.push(helper);
  const copy=reload(w);
  assert.equal(copy.actors[0].down,10);
  run(copy,10);
  assert.equal(copy.stats.deaths,1);
  assert.equal(copy.stats.rescues,0);
  assert.ok(!copy.actors.some(a=>a.task?.job==='rescue'));
});

test('only habitable cottages contribute, in proportion to their remaining integrity',()=>{
  const w=v.create(4);
  for(const l of v.lanterns(w))l.lit=false;
  assert.equal(v.monsterPressure(w),1/6);
  for(const h of w.houses)h.build=10;
  assert.equal(v.monsterPressure(w),1);
  const [burning,ruin,building,unsafe,damaged]=w.houses;
  burning.fire=30;ruin.health=0;building.build=9;unsafe.health=5;damaged.health=50;
  assert.equal(v.monsterPressure(w),.25);
});

test('raid opportunities scale from zero to the original odds and never retry a missed roll immediately',()=>{
  // Sample the same spread of random draws for each village size.
  for(let homes=0;homes<=6;homes++){
    let arrivals=0;
    for(let i=0;i<127;i++){
      const w=v.create(i);
      w.tick=1009;w.nextAttack=1010;w.forecast=10000;w.actors=[];w.food=0;
      w.houses.forEach((h,j)=>h.build=j<homes?10:0);
      v.restore(w);for(const l of v.lanterns(w))l.lit=false;
      w.seed=Math.floor((i+.5)*4294967296/127);
      v.tick(w);
      if(homes)assert.ok(w.nextAttack>=1135);
      const raid=w.actors.find(a=>a.raid);
      if(raid){arrivals++;assert.equal(Math.abs(raid.x),v.entry)}
    }
    assert.ok(Math.abs(arrivals-127*homes/6)<=1);
  }
});

test('roaming monsters use reduced odds and a smaller population limit until all six cottages are intact',()=>{
  for(let homes=0;homes<=6;homes++){
    let blobs=0,spores=0;
    for(let i=0;i<127;i++){
      const w=v.create(i);
      w.tick=1099;w.nextAttack=w.forecast=10000;w.food=0;
      addNightGame(w);
      w.actors=w.actors.filter(a=>a.group==='animal');
      w.houses.forEach((h,j)=>h.build=j<homes?10:0);
      v.restore(w);for(const l of v.lanterns(w))l.lit=false;
      w.seed=Math.floor((i+.5)*4294967296/127);
      v.tick(w);
      const arrivals=w.actors.filter(a=>a.group==='monster');
      assert.ok(arrivals.length<=Math.ceil(2*homes/6));
      for(const a of arrivals){
        assert.equal(Math.abs(a.x),v.entry);
        if(a.kind==='Moss blob')blobs++;
        if(a.kind==='Sporeling')spores++;
      }
    }
    // Blobs roll first. Sporelings can only arrive if there is still room.
    assert.ok(Math.abs(blobs-127*.25*homes/6)<=1);
    assert.equal(spores>0,homes>0);
  }
});

test('losing the last safe cottage stops both roaming monsters and raids without deleting existing threats',()=>{
  const w=v.create(3),brute=makeMonster(w);
  w.actors=[brute];w.food=0;
  w.houses[0].health=0;w.nextAttack=0;w.forecast=5000;
  run(w,1100);
  assert.ok(w.actors.includes(brute));
  assert.equal(w.actors.filter(a=>a.group==='monster').length,1);
  for(const h of w.houses){h.build=10;h.health=100}
  // Isolate cottage recovery from the starter lamps still burning at night.
  v.restore(w);
  for(const l of v.lanterns(w))l.lit=false;
  assert.equal(v.monsterPressure(w),1);
  run(w,10);
  assert.equal(w.actors.filter(a=>a.raid).length,2);
});
