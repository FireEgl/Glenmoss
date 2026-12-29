'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const v=require('../src/world');
const makeMonster=require('./monster');
const {wildlife}=require('../src/wildlife');

function dusk(){
  const w=v.create(18);
  w.tick=953;w.forecast=3000;
  w.actors=w.actors.filter(a=>a.group==='animal');
  return w;
}
// Isolate animal routines from random raids and the ranger.
function quiet(w,n){
  for(let i=0;i<n;i++){
    v.tick(w);
    w.actors=w.actors.filter(a=>a.group==='animal');
  }
}
const locations=w=>w.actors.map(a=>[a.id,a.x,a.alt,a.action]);

test('wildlife avoids a resident or visitor while domestic animals stay calm',()=>{
  for(const visitor of [false,true])for(const kind of v.animals){
    const w=v.create(2),p=visitor?v.joinVillage(w,'Finch'):w.actors[0];
    const a=w.actors.find(a=>a.kind===kind);
    w.actors=[p,a];a.cd=10;
    const x=kind==='Trout'?12:kind==='Frog'?-39:100;
    a.x=a.goal=x;p.x=x-6;delete p.travel;
    if(kind==='Trout')a.alt=-18;
    wildlife(w,a);
    if(kind==='Sheep'||kind==='Hen'){
      assert.ok(!a.flight);
    }else{
      assert.equal(a.flight.kind,visitor?'visitor':'villager',kind);
      assert.ok(a.x>x&&a.flight.x>x,kind);
      if(kind==='Trout')assert.ok(a.flight.x<=41&&a.alt<-18);
      if(kind==='Frog')assert.ok(a.flight.x<=-16);
    }
  }
});

test('a deer ignores people indoors, down the mine or incapacitated and remembers a real escape',()=>{
  const w=v.create(33),deer=w.actors.find(a=>a.kind==='Deer'),p=w.actors[0];
  w.actors=[p,deer];deer.wait=3;w.tick=22;p.x=deer.x+20;
  for(const key of ['inside','depth','down','dead','hidden']){
    p[key]=true;wildlife(w,deer);assert.ok(!deer.flight);delete p[key];
  }
  wildlife(w,deer);
  assert.ok(deer.flight.x<deer.x-80);
  w.actors=[deer];
  const copy=v.restore(structuredClone(w));
  quiet(w,60);quiet(copy,60);
  assert.deepEqual(locations(w),locations(copy));
});

test('a bluebird can soar above the canopy and descends before reaching a crop',()=>{
  const w=v.create(3),bird=w.actors.find(a=>a.kind==='Bluebird');
  w.actors=[bird];bird.cd=100;w.forecast=5000;
  let low=Infinity,high=0;
  for(let i=0;i<260;i++){
    const height=bird.alt;
    quiet(w,1);
    assert.ok(Math.abs(bird.alt-height)<=2.5);
    low=Math.min(low,bird.alt);high=Math.max(high,bird.alt);
  }
  assert.ok(low<50&&high>100);
  const c=w.crops[0];
  w.crops=[c];c.growth=.5;bird.x=c.x;bird.alt=101;bird.cd=0;
  quiet(w,1);
  assert.ok(bird.cd<=0);
  assert.equal(c.growth,.5);
  quiet(w,42);
  assert.ok(bird.cd>0&&bird.alt<32);
});

test('eleven species rest through a quiet night while the frog keeps hopping and calling',()=>{
  const w=dusk();
  assert.ok(!v.dark(w));
  const before=locations(w);
  quiet(w,1);
  assert.ok(v.dark(w));
  for(const [i,p] of w.actors.entries()){
    assert.equal(!!p.bed,p.kind!=='Frog');
    assert.ok(Math.abs(p.x-before[i][1])<=2);
    assert.ok(Math.abs(p.alt-before[i][2])<=2);
  }
  quiet(w,134);
  assert.equal(w.actors.length,20);
  assert.equal(new Set(w.actors.map(a=>a.kind)).size,12);
  assert.equal(new Set(w.actors.map(a=>a.x+','+a.alt)).size,20);
  for(const a of w.actors){
    if(a.kind==='Frog'){assert.ok(!a.resting&&!a.bed);continue}
    assert.ok(a.resting&&!a.move&&!a.hidden,a.kind);
    assert.equal(a.x,a.bed.x);
    if(a.kind==='Bluebird'){
      const tree=w.trees.find(t=>t.id===a.bed.tree);
      assert.ok(v.soundTree(tree));
      assert.equal(Math.abs(tree.x-a.x),12);
      assert.equal(v.ground(a.x)-a.alt,v.ground(tree.x)-v.roostHeight(tree));
    }else if(['Bee','Butterfly'].includes(a.kind)){
      assert.ok(v.wildflowers.includes(a.x));
      assert.equal(a.alt,10);
    }else if(a.kind==='Trout'){
      assert.ok(a.x>0&&a.x<40&&a.alt===-32);
    }else{
      assert.equal(a.alt,0);
    }
  }
  const frog=w.actors.find(a=>a.kind==='Frog');
  const sleepers=()=>locations(w).filter(([id])=>id!==frog.id);
  const beds=sleepers(),copy=v.restore(JSON.parse(JSON.stringify(w)));
  let calls=0,hops=0;
  for(let i=0;i<855;i++){
    quiet(w,1);
    assert.ok(!frog.bed&&!frog.resting&&frog.x>=-44&&frog.x<=-16);
    if(frog.croak===w.tick)calls++;
    if(frog.move)hops++;
  }
  assert.ok(hops>300&&calls>5);
  quiet(copy,855);
  assert.ok(v.dark(w));
  assert.deepEqual(sleepers(),beds);
  assert.deepEqual(locations(copy),locations(w));
  quiet(w,1);
  assert.ok(!v.dark(w));
  assert.ok(w.actors.every(a=>!a.bed&&!a.resting&&!beds.some(b=>b[3]===a.action)));
});

test('an old sleeping frog wakes on load and catches insects after dark',()=>{
  const w=dusk(),frog=w.actors.find(a=>a.kind==='Frog'),bee=w.actors.find(a=>a.kind==='Bee');
  w.tick=1000;
  Object.assign(frog,{resting:true,bed:{x:frog.x,alt:0},action:'Sleeping in the reeds',cd:0});
  w.actors=[frog,bee];bee.x=frog.x+3;bee.alt=10;
  v.restore(w);
  assert.ok(!frog.resting&&!frog.bed);
  v.tick(w);
  assert.equal(frog.action,'Catching insects');
  assert.ok(!w.actors.includes(bee));
});

test('a bird relocates after fire or logging, even when saved mid-flight',()=>{
  for(const cause of ['fire','axe']){
    const w=dusk();
    quiet(w,120);
    const bird=w.actors.find(a=>a.kind==='Bluebird'),tree=w.trees.find(t=>t.id===bird.bed.tree);
    if(cause==='fire')tree.fire=1;
    else tree.size=.2;
    quiet(w,1);
    assert.ok(!bird.resting&&bird.move);
    assert.notEqual(bird.bed.tree,tree.id);
    delete tree.fire;
    const copy=v.restore(JSON.parse(JSON.stringify(w)));
    quiet(w,150);quiet(copy,150);
    assert.ok(bird.resting);
    assert.deepEqual(locations(w),locations(copy));
  }
});

test('nearby monsters wake a sleeper, which finds cover again after danger passes',()=>{
  const w=dusk();
  quiet(w,120);
  const deer=w.actors.find(a=>a.kind==='Deer'),monster=makeMonster(w);
  assert.ok(deer.resting);
  monster.x=deer.x+24;
  w.actors.push(monster);
  v.tick(w);
  assert.ok(!deer.resting&&!deer.bed);
  assert.match(deer.action,/Fleeing|Startled/);
  quiet(w,200);
  assert.ok(deer.resting);
});

test('migrants pause overnight, then resume their journey at dawn',()=>{
  const w=dusk(),bird=w.actors.find(a=>a.kind==='Bluebird');
  bird.x=-v.entry;bird.travel=bird.home;
  quiet(w,150);
  assert.ok(bird.resting&&bird.x<-500);
  assert.equal(bird.travel,bird.home);
  w.tick=1943;
  quiet(w,1);
  assert.ok(bird.move&&!bird.resting);
  assert.equal(bird.action,'Flying into the valley');
  quiet(w,200);
  assert.equal(bird.travel,undefined);
});

function encounter(kind,animal,from=0,distance=30){
  const w=v.create(18),monster=makeMonster(w),prey=w.actors.find(a=>a.kind===animal);
  w.tick=1050;w.nextAttack=w.forecast=3000;
  Object.assign(monster,{kind,x:from-distance,alt:v.species[kind][2],cd:0});
  prey.x=prey.home=prey.goal=from;
  w.actors=[monster,prey];
  return {w,monster,prey};
}

test('a fox keeps sprinting after the monster abandons its chase, even across a save',()=>{
  const {w,monster,prey}=encounter('Stone brute','Fox');
  v.tick(w);
  assert.equal(monster.prey,prey.id);
  assert.ok(prey.flight);
  const destination=prey.flight.x;
  assert.ok(destination>=200);
  while(w.tick<monster.chase+1)v.tick(w);
  assert.ok(!monster.prey);
  assert.ok(prey.x-monster.x>54);
  assert.ok(prey.x<destination);
  const copy=v.restore(JSON.parse(JSON.stringify(w)));
  for(const valley of [w,copy]){
    const fox=valley.actors.find(a=>a.kind==='Fox');
    let previous=fox.x;
    for(let i=0;i<50&&fox.flight;i++){
      v.tick(valley);
      assert.ok(fox.x>=previous&&fox.x-previous<4);
      previous=fox.x;
    }
    assert.equal(fox.x,destination);
    assert.ok(!fox.flight);
  }
  assert.deepEqual(locations(w),locations(copy));
});

test('animals break away from the valley edge and flee even after the danger vanishes',()=>{
  const {w,prey}=encounter('Stone brute','Rabbit',600);
  v.tick(w);
  assert.ok(prey.x<600);
  quiet(w,70);
  assert.ok(prey.x<480&&!prey.flight);
});

test('all eight monster species can kill wildlife and pause between hunts',()=>{
  for(const kind of v.monsters){
    const {w,monster,prey}=encounter(kind,'Sheep',0,6);
    monster.alt=3;
    v.tick(w);
    assert.equal(w.stats.losses,1,kind);
    assert.ok(!w.actors.includes(prey));
    assert.ok(monster.sated>w.tick);
    assert.ok(w.events[0].msg.includes('killed a sheep'));
    const other=v.create(26).actors.find(a=>a.kind==='Fox');
    other.x=0;
    w.actors.push(other);
    v.tick(w);
    assert.ok(!monster.prey);
  }
});

test('flying predators pursue birds while ground monsters cannot strike them in midair',()=>{
  const {w,monster,prey}=encounter('Nightwing','Bluebird',0,5);
  v.tick(w);
  assert.equal(prey.dead,true);
  const ground=encounter('Stone brute','Bluebird',0,5);
  v.tick(ground.w);
  assert.ok(!ground.monster.prey&&!ground.prey.dead);
  const water=encounter('Nightwing','Trout',0,5);
  v.tick(water.w);
  assert.ok(!water.monster.prey&&!water.prey.dead);
});
