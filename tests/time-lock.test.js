'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const v=require('../src/world');
const backup=require('../src/backup');
const run=(w,n)=>{for(let i=0;i<n;i++)v.tick(w)};
const at=(h,m=0,s=0,d=1)=>new Date(Date.UTC(2030,2,d,h,m,s));
const reload=w=>backup.read(backup.write(w,{}),v).world;
function locked(hour){
  const w=v.create(1),now=at(hour);
  v.setClockMode(w,'local',now,'UTC');
  v.setTimeLock(w,true,now);
  return w;
}

test('locking valley time holds the day, sky, timestamps and wick fuel while work continues',()=>{
  const w=v.create(12);
  run(w,90);
  v.setTimeLock(w,true);
  w.speed=10;
  run(w,8000);
  assert.equal(v.day(w),1);
  assert.equal(v.time(w),9);
  assert.equal(v.season(w),'Spring');
  assert.ok(w.stats.harvests>0&&w.mine.delivered>0&&w.stats.built>0);
  assert.ok(w.events.some(e=>e.t>5000));
  assert.ok(w.events.filter(e=>e.t>90).every(e=>e.day===1&&e.hour===9));
  assert.ok(w.lighting.posts.every(l=>l.lit&&v.burnDuration(w,l)==='1h 00m'));
  const copy=reload(w);
  assert.deepEqual(copy.timeLock,w.timeLock);
  v.setTimeLock(copy,true);
  v.setTimeLock(copy,false);
  v.setTimeLock(copy,false);
  assert.equal(v.time(copy),9);
  assert.equal(copy.phaseStart,undefined);
  run(copy,90);
  assert.equal(v.time(copy),10);
  assert.equal(v.burnDuration(copy,copy.lighting.posts[0]),'2h 00m');
  assert.equal(copy.events.find(e=>e.t<=w.tick).hour,9);
});

test('locked local time survives reload, zone and sync changes and rejoins the wall clock once',()=>{
  const w=locked(23);
  w.paused=true;
  const later=at(10,13,37,4);
  assert.equal(v.refreshClock(w,later),false);
  const copy=reload(w);
  v.setClockMode(copy,'cycle',later);
  v.setTimeZone(copy,'Asia/Kathmandu',later);
  v.setClockMode(copy,'local',later);
  v.setTimeZone(copy,'Asia/Kolkata',later);
  assert.equal(v.time(copy),23);
  assert.equal(v.day(copy),1);
  assert.equal(copy.tick,0);
  v.setTimeLock(copy,false,later);
  assert.equal(Math.round(v.time(copy)*3600),15*3600+43*60+37);
  assert.equal(v.day(copy),1);
  assert.equal(copy.localClock.burnSeconds,0);
  assert.equal(copy.events.filter(e=>e.msg.includes('Dawn broke')).length,1);
  assert.equal(copy.paused,true);
  v.refreshClock(copy,at(20,0,0,4));
  assert.equal(v.day(copy),2);
  assert.equal(v.time(copy),1.5);
});

test('an upcoming midnight show waits for unlock and cannot loop while held at midnight',()=>{
  const w=v.create(1);
  w.tick=98*2160;
  v.setClockMode(w,'local',at(23,59,59),'UTC');
  assert.ok(w.festival);
  v.setTimeLock(w,true,at(23,59,59));
  v.setClockMode(w,'cycle');
  run(w,600);
  assert.ok(!w.festival);
  assert.equal(v.day(w),99);
  v.setTimeLock(w,false);
  v.tick(w);
  assert.equal(v.day(w),100);
  assert.equal(w.festival.t,w.tick);
  v.setTimeLock(w,true);
  run(w,500);
  assert.ok(!w.festival);
  assert.equal(w.events.filter(e=>e.icon==='fireworks').length,1);
});

test('a long locked night and a slow synced night both sustain work, families and danger',()=>{
  for(const hold of [true,false]){
    const w=locked(0);
    if(!hold)v.setTimeLock(w,false,at(0));
    let slept=false,worked=false;
    // Include the timber trip after the night shifts that restock the
    // pantry and take iron to the first cottage.
    const seconds=1000;
    for(let i=1;i<=seconds/v.step;i++){
      if(!hold&&i%10===0)v.refreshClock(w,new Date(+at(0)+i*100));
      v.tick(w);
      const farmer=w.actors.find(a=>a.role==='Farmer');
      if(i<900&&farmer?.inside)slept=true;
      if(i>990&&farmer?.task?.job==='reap')worked=true;
      assert.ok(!w.funeral);
    }
    assert.ok(slept&&worked);
    assert.ok(w.stats.harvests>0&&w.mine.delivered>0&&w.stats.built>0);
    assert.ok(w.stats.marriages>0&&w.stats.births>0);
    assert.ok(w.stats.visitors>0);
    assert.equal(Math.round(v.time(w)*3600),hold?0:seconds);
    if(!hold){
      v.refreshClock(w,at(10));
      assert.equal(w.phaseStart,w.tick);
      assert.equal(v.dark(w),false);
    }
  }
});

test('late daylight can sustain new families without night raids or unlimited iron',()=>{
  const w=locked(18);
  let ore=0;
  for(let i=0;i<12000;i++){
    v.tick(w);
    ore=Math.max(ore,w.mine.ore);
  }
  assert.ok(w.stats.marriages&&w.stats.births);
  assert.ok(w.mine.delivered>12&&ore<=14);
  assert.equal(w.stats.visitors,0);
  assert.equal(v.time(w),18);
});

test('dusk groups unheld daytime services identically with and without a reload',()=>{
  const w=locked(12);
  w.actors=w.actors.slice(0,1);
  for(let i=0;i<5;i++)w.actors.push({...v.create(i).actors[1],id:w.next++,kind:'Neighbor '+i,inside:true,down:1,life:0});
  run(w,10);
  assert.equal(w.family.graves.length,5);
  v.setTimeLock(w,false,at(20));
  assert.equal(w.family.graves.length,3);
  assert.equal(w.family.sharedLosses,2);
  v.setTimeLock(w,true,at(20));
  assert.deepEqual(reload(w).family,w.family);
});

test('many overnight losses get one daylight memorial with bounded headstones and history',()=>{
  const w=locked(1),watcher=w.actors[0];
  w.actors=[watcher];w.nextAttack=w.forecast=w.mine.next=w.family.nextCourt=10000;
  for(let i=0;i<40;i++)w.actors.push({...v.create(i).actors[1],id:w.next++,kind:'Resident '+i,inside:true,down:1,life:0});
  run(w,20);
  assert.ok(!w.funeral);
  assert.equal(w.family.graves.length,3);
  assert.equal(w.family.archive.length,32);
  const copy=reload(w);
  assert.equal(copy.family.sharedLosses,37);
  v.setTimeLock(copy,false,at(9));
  copy.actors[0].x=copy.family.graves.at(-1).x-16;
  run(copy,75);
  assert.ok(!copy.funeral);
  assert.ok(copy.family.graves.every(g=>g.flowers&&!g.pending));
  assert.equal(copy.family.sharedLosses,undefined);
  assert.equal(copy.family.chronicle[0].name,'Farewell to 40 villagers');
});

test('a long winter night allows a short hunt only when stores are low',()=>{
  for(const [food,range,job] of [[8,60,'hunt'],[9,60,'patrol'],[8,180,'patrol']]){
    const w=locked(0),guard=w.actors[2],rabbit=w.actors.find(a=>a.kind==='Rabbit');
    w.tick=1100;w.food=food;
    v.setSeasonMode(w,'north',new Date(Date.UTC(2030,0,15)));
    w.actors=[guard,rabbit];rabbit.x=guard.x+range;
    assert.equal(v.season(w),'Winter');
    v.tick(w);
    assert.equal(guard.task.job,job);
  }
});

test('a hungry winter patrol can finish a close hunt at the bank without chasing distant game',()=>{
  for(const [month,distance,job] of [[0,60,'hunt'],[0,160,'patrol'],[6,60,'patrol']]){
    const w=locked(0),guard=w.actors[2],rabbit=w.actors.find(a=>a.kind==='Rabbit');
    w.tick=1100;w.food=8;
    v.setSeasonMode(w,'north',new Date(Date.UTC(2030,month,15)));
    w.actors=[guard,rabbit];guard.x=600-distance;rabbit.x=600;
    run(w,2);
    assert.equal(guard.task.job,job);
  }
});

test('a lock near dawn keeps frogs active and an invalid lock cannot enter a backup',()=>{
  const w=v.create(7),now=at(5,35,59);
  v.setClockMode(w,'local',now,'UTC');
  v.setTimeLock(w,true,now);
  v.setClockMode(w,'cycle',now);
  const frog=w.actors.find(a=>a.kind==='Frog');
  w.actors=[frog];w.nextAttack=w.forecast=5000;
  const positions=new Set();
  for(let i=0;i<70;i++){v.tick(w);positions.add(frog.x)}
  assert.ok(positions.size>10);
  assert.ok(frog.nextCall>0);
  assert.equal(Math.round(v.time(w)*3600),20159);
  w.timeLock.wick=-1;
  assert.throws(()=>reload(w),/Invalid Glenmoss backup/);
});
