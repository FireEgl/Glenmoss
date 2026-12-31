'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const v=require('../src/world');
const {addNightGame}=require('./scenarios');
const advance=(w,n)=>{for(let i=0;i<n;i++)v.tick(w)};
const reload=w=>v.restore(JSON.parse(JSON.stringify(w)));
const unlit=w=>v.lanterns(w).filter(l=>!l.lit).map(l=>l.id);

const ticksPerHour=v.hour/v.step;
test('each working lantern subtracts five percent of the cottage-based monster roll',()=>{
  const w=v.create(3);
  for(const h of w.houses)h.build=10;
  v.restore(w);
  const lamps=v.lanterns(w);
  assert.equal(lamps.length,14);
  for(let n=0;n<=lamps.length;n++){
    lamps.forEach((l,i)=>l.lit=i<n);
    assert.equal(v.lanternReduction(w),5*n);
    assert.ok(Math.abs(v.monsterPressure(w)-(1-n*.05))<1e-10);
  }
  w.houses[0].fire=30;
  assert.equal(v.lanternReduction(w),65);
  assert.ok(Math.abs(v.monsterPressure(w)-5/6*.35)<1e-10);
  assert.equal(v.resources(w).lanterns.monsterSpawnReductionPercent,65);
});

test('lit wicks cut both raid and roaming arrival rolls even with all six homes intact',()=>{
  for(const lit of [0,10]){
    let raiders=0,blobs=0;
    for(let i=0;i<127;i++){
      for(const raid of [false,true]){
        const w=v.create(i);
        addNightGame(w);
        for(const h of w.houses)h.build=10;
        v.restore(w);
        v.lanterns(w).forEach((l,j)=>{l.lit=j<lit;l.burnAt=1800});
        w.tick=raid?1009:1099;w.forecast=10000;w.nextAttack=raid?1010:10000;
        w.food=0;w.actors=w.actors.filter(a=>a.group==='animal');
        w.seed=Math.floor((i+.5)*4294967296/127);
        v.tick(w);
        if(raid)raiders+=Number(w.actors.some(a=>a.raid));
        else blobs+=Number(w.actors.some(a=>a.kind==='Moss blob'));
      }
    }
    const rate=1-lit*.05;
    assert.ok(Math.abs(raiders-127*rate)<=1);
    assert.ok(Math.abs(blobs-127*.25*rate)<=1);
  }
});

function checkWick(l,start){
  assert.ok(l.lit);
  assert.equal(l.litAt,start);
  assert.ok(Number.isInteger(l.burnAt));
  assert.ok(l.burnAt-start>=16*ticksPerHour&&l.burnAt-start<=20*ticksPerHour);
}

test('all path and porch lanterns expire on their own tick between 16 and 20 hours',()=>{
  const schedules=new Set();
  for(const seed of [1,2,3]){
    const w=v.create(seed);
    w.actors=[];w.food=0;w.nextAttack=w.forecast=10000;
    const lamps=v.lanterns(w);
    assert.equal(lamps.length,9);
    for(const l of lamps)checkWick(l,0);
    const due=lamps.map(l=>l.burnAt);
    assert.ok(new Set(due).size>1);
    schedules.add(due.join(','));
    advance(w,16*ticksPerHour-1);
    assert.deepEqual(unlit(w),[]);
    while(w.tick<20*ticksPerHour){
      v.tick(w);
      for(const [i,l] of lamps.entries()){
        assert.equal(l.lit,w.tick<due[i]);
        if(w.tick===due[i]){
          assert.ok(w.fx.some(f=>f.t===w.tick&&f.type==='smoke'&&f.x===l.x));
          assert.ok(w.events.some(e=>e.t===w.tick&&e.id===l.id&&e.msg.includes('went out after')));
        }
      }
    }
    assert.equal(unlit(w).length,lamps.length);
    assert.equal(w.events.filter(e=>e.icon==='lantern').length,lamps.length);
  }
  assert.equal(schedules.size,3);
});

test('a saved 8–10 hour wick gains its original lifetime once without refilling spent fuel',()=>{
  const w=v.create(4),[post,out]=w.lighting.posts;
  w.tick=500;
  Object.assign(post,{litAt:100.25,burnAt:820.25});
  Object.assign(out,{lit:false,litAt:-500,burnAt:250});
  const h=w.houses[0];
  h.health=5; // An unsafe porch still consumes its wick.
  Object.assign(h.lantern,{litAt:10,burnAt:910});
  const copy=reload(w);
  assert.equal(copy.lighting.posts[0].litAt,100.25);
  assert.equal(copy.lighting.posts[0].burnAt,1540.25);
  assert.equal(copy.houses[0].lantern.burnAt,1810);
  assert.deepEqual(copy.lighting.posts[1],out);
  assert.equal(copy.lighting.seed,w.lighting.seed);
  assert.deepEqual(reload(copy),copy);
});

test('a legacy save recovers recent ignitions, retires stale flames and preserves unlit wicks',()=>{
  const w=v.create(8);
  delete w.lighting;
  delete w.houses[0].lantern;
  v.restore(w);
  assert.equal(v.lanterns(w).length,9);
  // Earlier versions had global timers but no individual deadlines.
  w.tick=3100;
  Object.assign(w.lighting,{day:1,dawnTick:4104,burns:[3350,3850]});
  for(const l of v.lanterns(w)){delete l.litAt;delete l.burnAt}
  w.houses[0].lantern.outAt=9;
  Object.assign(w.lighting.posts[1],{lit:false,outDay:1});
  w.events.unshift(
    {t:3090,id:'post0',icon:'lantern',msg:'Pip relit path lantern 1.'},
    {t:2900,id:1,icon:'home',msg:'Rowan finished rebuilding cottage 1.'},
    {t:100,id:'post0',icon:'lantern',msg:'Pip relit path lantern 1.'});
  const copy=reload(w);
  assert.equal(copy.lighting.burns,undefined);
  assert.equal(copy.lighting.dawnTick,undefined);
  assert.equal(copy.houses[0].lantern.outAt,undefined);
  checkWick(copy.houses[0].lantern,2900);
  checkWick(copy.lighting.posts[0],3090);
  assert.ok(copy.lighting.posts.slice(1).every(l=>!l.lit));
  assert.deepEqual(reload(copy),copy);
});

function evening(){
  const w=v.create(12345);
  w.tick=863; // One tick before the last hour of daylight
  // Keep the other lamps fresh so only the chosen one needs attention.
  for(const l of v.lanterns(w)){l.litAt+=w.tick;l.burnAt+=w.tick}
  w.forecast=w.nextAttack=10000;
  w.actors=w.actors.filter(a=>a.role==='Farmer'||a.role==='Carpenter');
  return w;
}

test('only one worker claims a lantern, walks to it and finishes lighting it across a save',()=>{
  for(const porch of [true,false]){
    const w=evening(),l=porch?w.houses[0].lantern:w.lighting.posts[4];
    l.lit=false;
    for(const a of w.actors)a.x=l.x-35;
    advance(w,10);
    const tenders=w.actors.filter(a=>a.task?.job==='relight');
    assert.equal(tenders.length,1);
    const [p]=tenders;
    // Leave room for starting and braking. No work before reaching the wick.
    assert.ok(p.x>l.x-18&&p.x<l.x-10);
    assert.equal(p.task.work,0);
    for(let i=0;i<8&&p.x!==l.x-10;i++){
      advance(w,1);
      assert.equal(p.task.work,0);
    }
    assert.equal(p.x,l.x-10);
    advance(w,8);
    assert.equal(p.task.work,8);
    const copy=reload(w);
    for(const valley of [w,copy]){
      advance(valley,9);
      assert.deepEqual(unlit(valley),[l.id]);
      advance(valley,1);
      assert.deepEqual(unlit(valley),[]);
      assert.equal(valley.events.filter(e=>e.msg.includes(' relit ')).length,1);
      assert.ok(valley.fx.some(f=>f.type==='spark'&&f.x===l.x));
    }
  }
});

test('a lamp stays dark from dawn through the afternoon, even with a worker beside it',()=>{
  const w=evening(),p=w.actors[0],l=w.lighting.posts[4];
  w.actors=[p];w.tick=1943;
  w.mine.next=3100; // Keep the sole test worker available through dusk.
  l.lit=false;
  p.x=l.x-10;
  // A previous version could save a worker partway through a morning round.
  v.tick(w);
  assert.ok(!v.dark(w));
  assert.notEqual(p.task?.job,'relight');
  p.task={job:'relight',id:l.id,x:p.x,dir:1,work:17};
  const copy=reload(w);
  assert.equal(copy.actors[0].task,null);
  advance(copy,3023-copy.tick);
  assert.ok(!v.lampTime(copy));
  assert.ok(unlit(copy).includes(l.id));
  assert.ok(!copy.events.some(e=>e.msg.includes(' relit ')));
  const worker=copy.actors[0];
  copy.actors=[worker];
  Object.assign(worker,{rest:v.restMax,napping:false,x:l.x-10,depth:0,task:null,cargo:null,wait:0,fear:null,inside:false});
  v.tick(copy);
  assert.ok(v.lampTime(copy)&&!v.dark(copy));
  assert.equal(worker.task.job,'relight');
  advance(copy,17);
  assert.ok(!unlit(copy).includes(l.id));
});

test('a round in progress continues through nightfall and a saved game',()=>{
  const w=evening(),p=w.actors[0],l=w.houses[0].lantern;
  w.tick=945;w.actors=[p];p.x=l.x-10;l.lit=false;
  advance(w,8);
  assert.equal(p.task.work,8);
  v.tick(w);
  assert.ok(v.dark(w));
  assert.ok(w.events.some(e=>e.msg.includes('1 lantern out')));
  assert.equal(p.task.work,9);
  const copy=reload(w);
  for(const valley of [w,copy]){
    advance(valley,8);
    assert.ok(!valley.houses[0].lantern.lit);
    v.tick(valley);
    assert.ok(valley.houses[0].lantern.lit);
    advance(valley,10);
    assert.ok(valley.actors[0].inside);
  }
  assert.deepEqual(w,copy);
});

test('a passerby can start lighting a porch after dark while the sleeper stays inside',()=>{
  const w=evening(),[sleeper,walker]=w.actors,h=w.houses[0];
  w.tick=965;sleeper.x=h.x;sleeper.inside=true;
  walker.x=h.lantern.x+20;h.lantern.lit=false;
  for(let i=0;i<28&&!h.lantern.lit;i++){
    v.tick(w);
    assert.ok(sleeper.inside);
    assert.equal(sleeper.task,null);
    if(!h.lantern.lit)assert.equal(walker.task.id,h.lantern.id);
  }
  assert.equal(h.lantern.lit,true);
  assert.ok(w.events.some(e=>e.msg.startsWith(walker.kind+' relit ')));
});

test('workers can stop along their way home but stay indoors once sheltered',()=>{
  const w=evening(),p=w.actors[0],h=w.houses[0],l=w.lighting.posts[2];
  w.tick=965;w.actors=[p];p.x=-5;l.lit=false;
  const far=w.lighting.posts.at(-1);far.lit=false;
  v.tick(w);
  assert.equal(p.task.id,l.id);
  advance(w,88);
  assert.ok(l.lit&&p.inside&&!far.lit);
  h.lantern.lit=false;
  advance(w,25);
  assert.ok(p.inside&&!h.lantern.lit);
});

test('storm shelter and the return of daylight interrupt lamp rounds',()=>{
  for(const reason of ['storm','dawn']){
    const w=evening(),p=w.actors[0],l=w.lighting.posts[4];
    w.actors=[p];p.x=l.x-10;l.lit=false;
    advance(w,8);
    assert.equal(p.task.work,8);
    if(reason==='storm')w.weather='Storm';
    else w.tick=1943;
    advance(w,20);
    assert.notEqual(p.task?.job,'relight');
    assert.equal(l.lit,false);
  }
});

test('each relight starts a fresh timer, including across a midnight save and a speed change',()=>{
  const w=evening(),p=w.actors[0],l=w.lighting.posts[4];
  w.actors=[p];p.x=l.x-10;l.lit=false;
  advance(w,18);
  checkWick(l,w.tick);
  const due=l.burnAt,firstLifetime=due-l.litAt;
  w.actors=[];w.food=0;
  advance(w,1441-w.tick);
  const copy=reload(w);
  copy.speed=10;
  for(const valley of [w,copy]){
    const wick=valley.lighting.posts[4];
    advance(valley,due-valley.tick-1);
    assert.equal(wick.burnAt,due);
    assert.ok(wick.lit);
    v.tick(valley);
    assert.equal(wick.lit,false);
    assert.equal(valley.tick,due);
    assert.ok(!v.dark(valley));
  }
  assert.deepEqual(copy.lighting,w.lighting);
  // The wick lasted past dawn. Residents wait for the next evening round.
  advance(w,3023-w.tick);
  w.actors=[p];p.x=l.x-10;p.wait=0;p.hunger=0;
  advance(w,18);
  checkWick(l,w.tick);
  assert.notEqual(l.burnAt-l.litAt,firstLifetime);
  const second=l.burnAt;
  w.actors=[];
  advance(w,second-w.tick-1);
  assert.ok(!v.dark(w)&&l.lit);
  v.tick(w);
  assert.ok(!l.lit);
});

test('the clock keeps running at an unsafe porch until it burns out',()=>{
  const w=v.create(11),h=w.houses[0],l=h.lantern;
  w.actors=[];w.food=0;w.forecast=w.nextAttack=10000;
  h.health=5;
  advance(w,l.burnAt-1);
  assert.ok(l.lit);
  v.tick(w);
  assert.equal(l.lit,false);
  h.health=100;
  assert.ok(unlit(w).includes(l.id));
});
