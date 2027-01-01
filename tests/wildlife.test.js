'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const v=require('../src/world');
const {creature}=require('../src/core');
const {immigrant}=require('../src/families');
const {addNightGame}=require('./scenarios');
const makeMonster=require('./monster');
const {wildlife}=require('../src/wildlife');

function dusk(){
  const w=v.create(18);
  w.tick=953;w.forecast=3000;
  // A full population, including animals that came the previous night.
  addNightGame(w);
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
    const a=creature(w,kind,0);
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
  const w=v.create(33),deer=creature(w,'Deer',-281),p=w.actors[0];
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

test('nine species rest through a quiet night while the frog keeps hopping and calling',()=>{
  const w=dusk();
  const sleepers=w.actors.filter(a=>!['Frog','Deer','Boar'].includes(a.kind));
  assert.equal(new Set(sleepers.map(a=>a.kind)).size,9);
  assert.ok(!v.dark(w));
  const before=locations(w);
  quiet(w,1);
  assert.ok(v.dark(w));
  for(const [i,p] of w.actors.entries()){
    assert.equal(!!p.bed,sleepers.includes(p));
    assert.ok(Math.abs(p.x-before[i][1])<=2);
    assert.ok(Math.abs(p.alt-before[i][2])<=2);
  }
  quiet(w,134);
  assert.equal(w.actors.length,20);
  assert.equal(new Set(w.actors.map(a=>a.kind)).size,12);
  assert.equal(new Set(w.actors.map(a=>a.x+','+a.alt)).size,20);
  for(const a of sleepers){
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
  const beds=locations({actors:sleepers}),copy=v.restore(JSON.parse(JSON.stringify(w)));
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
  assert.deepEqual(locations({actors:sleepers}),beds);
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
  const sheep=w.actors.find(a=>a.kind==='Sheep'),monster=makeMonster(w);
  assert.ok(sheep.resting);
  monster.x=sheep.x+24;
  w.actors.push(monster);
  v.tick(w);
  assert.ok(!sheep.resting&&!sheep.bed);
  assert.match(sheep.action,/Fleeing|Startled/);
  quiet(w,200);
  assert.ok(sheep.resting);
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

test('a frightened rabbit keeps running off either edge even after the danger vanishes',()=>{
  for(const side of [-1,1]){
    const {w,prey}=encounter('Stone brute','Rabbit',600*side,30*side);
    v.tick(w);
    assert.equal(prey.flight.x,v.entry*side);
    assert.ok(prey.x*side>600);
    quiet(w,8);
    assert.ok(w.actors.includes(prey)&&prey.x*side>v.edge);
    quiet(w,55);
    assert.ok(!w.actors.includes(prey)&&prey.escaped&&!prey.dead);
    assert.equal(prey.x,side*v.entry);
    assert.equal(w.stats.losses,0);
  }
});

test('wildlife can leave voluntarily, including after a save, while livestock and trout stay local',()=>{
  for(const kind of v.animals){
    const w=v.create(4);
    const a=creature(w,kind,kind==='Trout'?16:kind==='Frog'?-30:540);
    w.actors=[a];w.forecast=w.nextAttack=1e6;
    a.cd=100;a.wait=0;a.laidDay=v.day(w);
    w.seed=8; // The next wandering choice is a trip out of the valley.
    v.tick(w);
    if(['Hen','Sheep','Trout'].includes(kind)){
      assert.equal(a.travel,undefined,kind);
      continue;
    }
    const side=Math.sign(a.x);
    assert.equal(a.travel,side*v.entry,kind);
    while(Math.abs(a.x)<v.edge&&w.tick<600){
      const x=a.x;
      v.tick(w);
      w.actors=w.actors.filter(p=>p===a);
      assert.ok((a.x-x)*side>0&&Math.abs(a.x-x)<5,kind);
    }
    assert.ok(a.x*side>=v.edge&&!a.escaped);
    const copy=v.restore(structuredClone(w));
    for(const valley of [w,copy]){
      const traveler=valley.actors[0];
      // A newly arriving fox could otherwise chase the traveler back.
      for(let i=0;i<65&&valley.actors.length;i++){
        v.tick(valley);
        valley.actors=valley.actors.filter(p=>p===traveler);
      }
      assert.equal(traveler.x,side*v.entry);
      assert.ok(traveler.escaped&&!valley.actors.includes(traveler),kind);
      assert.equal(valley.stats.losses,0);
    }
  }
});

test('deer and boar first walk in after dark, forage on arrival and can stay past sunrise',()=>{
  const w=v.create(17);
  const game=()=>w.actors.filter(a=>a.kind==='Deer'||a.kind==='Boar');
  assert.equal(game().length,0);
  w.forecast=w.nextAttack=1e6;
  v.setTimeLock(w,true);
  for(let i=0;i<3000;i++){
    quiet(w,1);
    assert.equal(game().length,0);
  }
  w.timeLock.seconds=21*3600;
  const seen=new Set(),fed=new Set();
  for(let i=0;i<5000&&!(game().length===3&&game().every(a=>fed.has(a.id)));i++){
    quiet(w,1);
    for(const a of game()){
      if(!seen.has(a.id))assert.equal(Math.abs(a.x),v.entry);
      seen.add(a.id);
      if(a.feeding)fed.add(a.id);
      if(a.resting)assert.ok(fed.has(a.id)&&a.travel===undefined);
    }
  }
  const visitors=game();
  assert.deepEqual(visitors.map(a=>a.kind).sort(),['Boar','Deer','Deer']);
  assert.ok(visitors.every(a=>fed.has(a.id)&&Math.abs(a.x)<v.edge));
  w.timeLock.seconds=8*3600;
  quiet(w,1);
  assert.ok(visitors.every(a=>!a.resting&&a.travel===undefined&&game().includes(a)));
});

test('a deer or boar can nap after a meal and forage again on the same locked night',()=>{
  for(const kind of ['Deer','Boar'])for(const seed of [17,18]){
    const w=v.create(seed),boar=kind==='Boar',apple=w.trees.find(t=>t.x===-229);
    const a=creature(w,kind,boar?w.nests[1].x:apple.x);
    w.actors=[a];a.cd=a.wait=0;w.nests[1].eggs=2;
    w.forecast=w.nextAttack=1e6;
    v.setTimeLock(w,true);w.timeLock.seconds=21*3600;
    quiet(w,1);
    assert.equal(a.feeding.item,boar?'egg':'apple');
    assert.equal(boar?w.nests[1].eggs:apple.fruit,boar?1:3);
    quiet(w,35);
    assert.equal(!!a.resting,seed===17);
    const copy=v.restore(structuredClone(w));
    for(const valley of [w,copy]){
      const [grazer]=valley.actors;
      for(let i=0;i<400&&!grazer.feeding;i++)quiet(valley,1);
      assert.equal(grazer.feeding?.item,'apple');
      assert.ok(!grazer.resting&&v.dark(valley));
    }
    assert.deepEqual(copy.actors,w.actors);
  }
});

test('in winter deer and boar can browse at night or choose the usual route out',()=>{
  for(const kind of ['Deer','Boar']){
    const w=dusk(),a=creature(w,kind,470);
    w.actors=[a];a.wait=a.cd=0;
    v.setSeasonMode(w,'north',new Date('2030-01-10T12:00:00Z'));
    quiet(w,1);
    assert.equal(a.feeding?.item,'browse');
    assert.ok(v.dark(w));
    a.wait=0;a.cd=12;delete a.feeding;
    a.goal=a.x;w.seed=8;
    quiet(w,1);
    assert.equal(a.travel,v.entry);
    quiet(w,160);
    assert.ok(a.escaped&&!w.actors.includes(a));
    assert.equal(w.meat.length,0);
  }
});

test('switching to daylight turns back late arrivals still beyond the valley',()=>{
  for(const kind of ['Deer','Boar']){
    const w=dusk();w.tick=1200;w.nextAttack=1e6;
    const a=immigrant(w,kind,kind==='Deer'?-220:210);
    w.actors=[a];
    quiet(w,7);
    const x=Math.abs(a.x);
    assert.ok(x>v.valleyWidth/2&&x<v.entry);
    v.setClockMode(w,'local',new Date('2030-03-15T11:00:00Z'),'UTC');
    quiet(w,1);
    assert.ok(Math.abs(a.x)>x);
    quiet(w,12);
    assert.ok(a.escaped&&!w.actors.includes(a));
  }
});

test('an older save with a deer sleeping mid-arrival resumes the walk on its feet',()=>{
  const w=dusk();
  w.tick=1100;w.nextAttack=1e6;
  const a=immigrant(w,'Deer',-230);
  Object.assign(a,{x:-580,resting:true,bed:{x:-580,alt:0},move:false});
  w.actors=[a];
  const copy=v.restore(structuredClone(w));
  quiet(copy,1);
  const [deer]=copy.actors;
  assert.ok(deer.move&&!deer.resting&&!deer.bed&&deer.x>a.x);
  assert.equal(deer.travel,-230);
});

test('all eight monster species eat their kills once and pause between hunts',()=>{
  for(const kind of v.monsters){
    const {w,monster,prey}=encounter(kind,'Sheep',0,6);
    monster.alt=3;monster.life=5;
    v.tick(w);
    assert.equal(w.stats.losses,1,kind);
    assert.ok(!w.actors.includes(prey));
    assert.equal(w.meat.length,0,kind);
    assert.equal(monster.life,6,kind);
    assert.equal(monster.action,'Eating meat');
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
