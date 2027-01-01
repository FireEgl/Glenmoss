'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const v=require('../src/world');
const {creature}=require('../src/core');
const makeMonster=require('./monster');
function scene(kind,x){
  const w=v.create(42);
  const guard=w.actors.find(a=>a.role==='Ranger');
  const target=v.monsters.includes(kind)?makeMonster(w,kind):creature(w,kind,x);
  w.actors=[guard,target];
  guard.x=0;
  target.x=target.home=target.goal=x;
  target.wait=20;
  return {w,guard,target};
}

test('the ranger varies pace, stops and doubles back while still visiting both woods',()=>{
  const w=v.create(34),guard=w.actors.find(a=>a.role==='Ranger');
  w.actors=[guard];
  // A quiet day without other jobs. Give the ranger an older save's watch order.
  w.forecast=w.nextHunt=w.nextFish=10000;
  w.food=0;
  v.setClockMode(w,'local',new Date('2026-03-01T12:00:00'));
  guard.x=20;
  guard.task={job:'watch',x:20,work:12,label:'Keeping watch'};
  const ends=[],paces=new Set(),pauses=new Set();
  let detours=0;
  for(let i=0;i<3400&&ends.length<3;i++){
    // Isolate the route from incoming foxes, meal and sleep breaks.
    w.actors=[guard];
    guard.rest=v.restMax;guard.hunger=0;
    const before=guard.x,side=guard.patrolSide;
    v.tick(w);
    assert.ok(Math.abs(guard.x-before)<=2.11);
    assert.ok(Math.abs(guard.x)<=610);
    if(guard.task){
      assert.equal(guard.task.job,'patrol');
      assert.ok(guard.move);
      paces.add(guard.route.pace);
      if(guard.dir!==guard.patrolSide){
        detours++;
        assert.equal(guard.action,'Checking the trail');
      }else assert.equal(guard.action,guard.x>before?'Patrolling east':'Patrolling west');
    }else if(guard.wait>0&&Math.abs(guard.x)<550){
      assert.ok(!guard.move&&guard.x===before);
      assert.match(guard.action,/Watching|Listening/);
      pauses.add(guard.x);
    }
    if(side&&side!==guard.patrolSide){
      assert.ok(Math.abs(guard.x)>560);
      ends.push(Math.sign(guard.x));
    }
  }
  assert.ok(paces.size>10&&pauses.size>=3&&detours>0);
  assert.deepEqual(ends,[-1,1,-1]);
});

test('old straight patrols acquire waypoints and a resting ranger responds immediately to danger',()=>{
  const {w,guard,target}=scene('Stone brute',-400);
  w.food=0;w.forecast=10000;
  target.raid=false;target.wait=1000;
  guard.patrolSide=1;
  guard.task={job:'patrol',x:588,label:'Patrolling east'};
  v.tick(w);
  assert.ok(guard.task.x>0&&guard.task.x<190);
  while(w.tick<500&&guard.wait<=0)v.tick(w);
  assert.ok(!guard.move&&guard.wait>0);
  const copy=v.restore(JSON.parse(JSON.stringify(w)));
  for(const world of [w,copy]){
    const [r,m]=world.actors;
    m.x=r.x-v.crossbowRange-15;m.warned=world.tick+80;
    v.tick(world);
    assert.equal(r.action,'Running into range');
    assert.equal(r.wait,0);
    assert.equal(r.dir,-1);
    world.actors=[r];
    for(let i=0;i<350;i++)v.tick(world);
  }
  assert.equal(JSON.stringify(w),JSON.stringify(copy));
});

test('an alarm behind the ranger interrupts patrol without losing the destination on reload',()=>{
  const {w,guard,target}=scene('Stone brute',-400);
  v.tick(w);
  const post=guard.task.x;
  assert.ok(post>0&&post<190&&guard.move);
  target.warned=w.tick+80;
  v.tick(w);
  assert.equal(guard.action,'Running into range');
  assert.equal(guard.dir,-1);
  const restored=v.restore(JSON.parse(JSON.stringify(w)));
  restored.actors=restored.actors.filter(a=>a.id!==target.id);
  const ranger=restored.actors[0];
  v.tick(restored);
  assert.equal(ranger.action,'Patrolling east');
  assert.equal(ranger.goal,post);
  assert.equal(ranger.dir,1);
});

test('the ranger fires in either direction at 120 pixels and reloads between shots',()=>{
  for(const side of [-1,1]){
    const {w,guard,target}=scene('Stone brute',120*side);
    v.tick(w);
    const [shot]=w.arrows;
    assert.equal(shot.id,target.id);
    assert.equal(guard.dir,side);
    assert.equal(guard.x,0);
    assert.equal(guard.shot,w.tick);
    assert.ok(shot.x*side>17);
    assert.equal(shot.hit-shot.born,5);
    const life=target.life;
    // A charging brute can meet the tip a tick before the original aim point.
    while(w.tick<shot.hit-2)v.tick(w);
    assert.equal(target.life,life);
    while(w.tick<shot.hit)v.tick(w);
    assert.equal(target.life,life-2);
    assert.ok(!target.retreat);
    assert.equal(target.attacker,guard.id);
    while(w.tick<shot.born+14)v.tick(w);
    assert.equal(w.arrows[0].born,shot.born+14);
  }
});

test('the ranger fires at 150 pixels and the bolt can catch a target beyond its original aim',()=>{
  assert.equal(v.crossbowRange,150);
  for(const side of [-1,1]){
    const {w,guard,target}=scene('Stone brute',150*side);
    target.raid=false;
    v.tick(w);
    const shot=w.arrows[0];
    assert.equal(guard.x,0);
    assert.equal(shot.endX,150*side);
    target.x=165*side;
    while(w.tick<shot.hit)v.tick(w);
    assert.equal(target.life,8);
    assert.ok(w.arrows.includes(shot));
    const copy=v.restore(JSON.parse(JSON.stringify(w)));
    v.tick(w);v.tick(copy);
    assert.equal(target.life,6);
    assert.equal(w.arrows.length,0);
    assert.deepEqual(copy,w);
  }
});

test('the ranger reloads and fires again at a retreating monster still in range',()=>{
  for(const side of [-1,1]){
    const {w,target}=scene('Stone brute',80*side);
    target.life=3;
    v.tick(w);
    const [shot]=w.arrows;
    while(w.tick<shot.born+13)v.tick(w);
    assert.equal(target.retreat,side);
    assert.equal(w.arrows.length,0);
    v.tick(w);
    assert.equal(w.arrows[0].born,shot.born+14);
  }
});

test('the ranger closes the distance before firing, including near the valley edge',()=>{
  for(const x of [0,500]){
    const {w,guard}=scene('Stone brute',x+v.crossbowRange+5);
    guard.x=x;
    v.tick(w);
    assert.equal(w.arrows.length,0);
    assert.ok(guard.move);
    for(let i=0;i<4;i++)v.tick(w);
    assert.equal(w.arrows.length,1);
  }
});

test('a reloading guard backs up at half sprint speed, then turns to run until safe',()=>{
  const {speed,step,paceFactor}=require('../src/motion');
  const {guardReload}=require('../src/combat');
  for(const side of [-1,1])for(const start of [34,43]){
    const {w,guard,target}=scene('Stone brute',100+side*start);
    guard.x=100;guard.age=25;guard.cd=guardReload; // Flat ground in both directions.
    const backstep=speed.run*.5*step*paceFactor(guard.id);
    target.attacker=guard.id;
    let backing=0,running=0;
    for(let i=0;i<60;i++){
      const gap=Math.abs(target.x-guard.x);
      v.tick(w);
      if(guard.shot===w.tick){
        assert.ok(gap>=36);
        assert.equal(guard.dir,side);
        assert.ok(!guard.move);
        break;
      }
      assert.ok(guard.vx*side<0);
      if(guard.sprinting){
        // The closer brute forces a turn before the reload finishes.
        if(!running){
          if(start===34)assert.ok(gap<=24&&guard.cd>0);
          else assert.ok(gap>24&&gap<36&&guard.cd<=0);
        }
        assert.equal(guard.dir,-side);
        running++;
      }else{
        assert.ok(!running&&guard.cd>0);
        assert.equal(guard.dir,side);
        backing=Math.max(backing,Math.abs(guard.vx));
      }
    }
    assert.ok(Math.abs(backing-backstep)<1e-8);
    assert.ok(running>1);
    assert.equal(guard.shot,w.tick);
  }
});

test('rangers and visitor guards turn to run from a close monster and face it again to fire',()=>{
  for(const type of ['ranger','patrol','targeted'])for(const side of [-1,1]){
    const {w,guard,target}=scene('Stone brute',side*6);
    const a=type==='ranger'?guard:v.joinVillage(w,'Ashen');
    delete a.travel;a.x=0;w.actors=[a,target];
    if(a.agent)assert.ok(v.selectDuty(w,a,'guard',undefined,type==='targeted'?{monsterId:target.id}:{}));
    v.tick(w);
    assert.ok(a.sprinting&&a.x*side<0&&a.dir===-side&&v.aiming(a));
    assert.equal(a.shot,undefined);
    assert.equal(target.life,8);
    const copy=v.restore(structuredClone(w));
    let shots=0;
    for(let i=0;i<100&&!target.dead;i++){
      v.tick(w);v.tick(copy);
      if(a.sprinting)assert.ok(a.vx*a.dir>0);
      if(a.shot!==w.tick)continue;
      const bolt=w.arrows.find(b=>b.owner===a.id&&b.born===w.tick);
      assert.equal(bolt.id,target.id);
      assert.equal(a.dir,Math.sign(bolt.endX-a.x));
      assert.ok(Math.abs(bolt.endX-a.x)>=36);
      shots++;
    }
    assert.equal(shots,4);
    assert.ok(target.dead);
    assert.deepEqual(copy,w);
  }
});

test('a pinned guard can fire at close range without running off the map or into a second monster',()=>{
  for(const side of [-1,1])for(const pinned of ['edge','surrounded']){
    const x=pinned==='edge'?-side*v.edge:0;
    const {w,guard,target}=scene('Stone brute',x+side*8);
    guard.x=x;
    if(pinned==='surrounded')bystander(w,'Moss blob',x-side*9);
    v.tick(w);
    assert.equal(guard.x,x);
    assert.equal(guard.shot,w.tick);
    assert.equal(target.life,6);
  }
});

test('a guard who cannot outrun a charging Nightwing fires instead of backing away forever',()=>{
  const {w,guard,target}=scene('Nightwing',22);
  Object.assign(target,{alt:8,attacker:guard.id,vx:-4.1});
  guard.vx=-4;
  v.tick(w);
  assert.equal(guard.shot,w.tick);
  assert.equal(guard.x,0);
});

test('seeking a clear shot cannot lead a guard into the monster',()=>{
  const {w,guard,target}=scene('Stone brute',37);
  const person=bystander(w,'Pip',15);
  v.tick(w);
  assert.equal(guard.action,'Seeking a clear shot');
  assert.equal(guard.shot,undefined);
  assert.ok(guard.x<=1);
  assert.equal(person.life,10);
  assert.equal(target.life,8);
});

test('a distant alarm makes the ranger sprint in either direction and stop at crossbow range',()=>{
  for(const side of [-1,1]){
    const {w,guard,target}=scene('Stone brute',side*(v.crossbowRange+103));
    // Keep the monster still so it cannot close the gap for the ranger.
    target.raid=false;target.warned=80;
    for(let i=1;i<=26;i++){
      v.tick(w);
      // A three-pixel push-off, then full four-pixel sprint steps.
      assert.equal(guard.x,side*(4*i-1));
      assert.equal(guard.action,'Running into range');
      assert.ok(guard.move&&!guard.fear);
      assert.equal(w.arrows.length,0);
    }
    v.tick(w);
    assert.equal(guard.x,side*103);
    assert.ok(Math.abs(guard.x-target.x)<=v.crossbowRange);
    assert.equal(guard.action,'Defending the village');
    assert.equal(guard.move,false);
    assert.equal(w.arrows[0].id,target.id);
  }
});

test('the ranger catches a roaming monster instead of matching its pace just outside range',()=>{
  const {w,guard,target}=scene('Moss blob',v.crossbowRange+5);
  target.wait=0;target.patrol=250;target.warned=80;
  w.crops=[];
  for(let i=0;i<3;i++)v.tick(w);
  assert.ok(target.x>v.crossbowRange+5);
  assert.equal(guard.move,false);
  assert.equal(w.arrows[0].id,target.id);
  assert.ok(w.arrows[0].endX-guard.x<=v.crossbowRange);
});

test('the ranger tracks game at walking speed and resumes walking after a threat disappears',()=>{
  const {w,guard}=scene('Deer',180);
  v.tick(w);
  const stride=2.3*.89; // Ash starts at age 41.
  assert.ok(guard.x>0&&guard.x<stride);
  const first=guard.x;
  v.tick(w);
  assert.ok(guard.x-first>first&&guard.x-first<stride);
  const foe=bystander(w,'Stone brute',-170);
  const before=guard.x;
  v.tick(w);
  assert.equal(guard.x,before-3);
  foe.dead=true;
  v.tick(w);
  assert.equal(guard.task.job,'hunt');
  // Turn back with a short planting step, then accelerate into the hunt.
  const turn=guard.x-(before-3);
  assert.ok(turn>0&&turn<first);
  v.tick(w);
  assert.ok(guard.vx>turn&&guard.vx<stride);
});

test('hunting uses the same extended range and preserves a bolt in flight through reload',()=>{
  const {w,guard,target}=scene('Deer',120);
  for(let i=0;i<14;i++)v.tick(w);
  assert.equal(guard.x,0);
  assert.equal(w.arrows[0].id,target.id);
  const copy=v.restore(JSON.parse(JSON.stringify(w)));
  for(let i=0;i<6;i++){v.tick(w);v.tick(copy)}
  assert.equal(w.stats.hunts,1);
  assert.equal(guard.task.job,'collect');
  assert.deepEqual(w.meat,[{id:target.id,x:target.x,amount:4,t:target.hurt}]);
  assert.deepEqual(copy,w);
});

test('bolts travel within one pixel of a direct shot, including uphill and at flying targets',()=>{
  for(const height of [0,45]){
    const {w,guard,target}=scene('Stone brute',-120);
    if(height){target.kind='Nightwing';target.alt=height;w.tick=1111}
    v.tick(w);
    const shot=w.arrows[0];
    assert.ok(guard.pitch<0);
    const end=v.boltPose(shot,target,shot.hit);
    assert.equal(end.x,-120);
    assert.equal(end.y,v.ground(-120)-height-v.monsterHeights[target.kind]/2);
    for(let i=0;i<=20;i++){
      const f=i/20;
      const p=v.boltPose(shot,target,shot.born+f*(shot.hit-shot.born));
      const direct=shot.y+(end.y-shot.y)*f;
      assert.ok(Math.abs(p.y-direct)<1);
      assert.ok(Math.cos(p.angle)<0);
    }
    // Previous versions stored no curvature in the shot.
    delete shot.rise;
    assert.ok(Number.isFinite(v.boltPose(shot,target,shot.born+1).y));
  }
});

function bystander(w,kind,x){
  if(v.animals.includes(kind))return Object.assign(creature(w,kind,x),{wait:30});
  const a=v.monsters.includes(kind)?makeMonster(w,kind):v.create(42).actors.find(p=>p.kind===kind);
  Object.assign(a,{x,home:x,goal:x,wait:30,id:w.next++});
  w.actors.push(a);
  return a;
}

test('a bolt stops at the first villager in either direction, regardless of list order',()=>{
  for(const side of [-1,1]){
    const {w,target,guard}=scene('Stone brute',side*120);
    v.tick(w);
    // Both villagers step into the next 20-pixel segment after release.
    const far=bystander(w,'Rowan',side*37),near=bystander(w,'Pip',side*27);
    const tip=v.boltFrame(w,w.arrows[0],w.tick+.99);
    assert.equal(Math.round(side*tip.x),22);
    const copy=v.restore(JSON.parse(JSON.stringify(w)));
    v.tick(w);v.tick(copy);
    assert.deepEqual(copy,w);
    assert.equal(w.arrows.length,0);
    assert.equal(near.hurt,w.tick);
    assert.ok(near.fear.friendly&&near.move);
    assert.equal(near.action,'Fleeing friendly fire');
    assert.ok(near.x*side<27,'clear the shooting lane without running into the monster');
    assert.ok(near.life>=8&&near.life<8.01);
    assert.equal(far.life,10);
    assert.equal(guard.life,10);
    assert.equal(target.life,8);
    assert.ok(w.events.some(e=>e.msg.includes('Friendly fire')&&e.id===near.id));
    assert.ok(w.fx.some(f=>f.type==='impact'&&Math.round(f.x*side)===22));
  }
});

test('friendly fire from a hunt sends even a healthy guard running, then releases them',()=>{
  const {w,guard}=scene('Deer',120);
  for(let i=0;i<14;i++)v.tick(w);
  const visitor=v.joinVillage(w,'Violet');
  visitor.x=30;delete visitor.travel;
  v.selectDuty(w,visitor,'guard');
  v.tick(w);
  assert.equal(visitor.action,'Fleeing friendly fire');
  assert.ok(visitor.fear.friendly&&visitor.x>30);
  w.actors=[visitor];w.arrows=[];
  for(let i=0;i<34;i++)v.tick(w);
  assert.ok(!visitor.fear&&visitor.x>100);
  assert.equal(visitor.order?.duty,'guard');
  assert.equal(v.dailySummary(w).villagers.find(p=>p.id===visitor.id).healthLost,2);
  assert.equal(guard.life,10);
});

test('a nearby villager blocks the rail until the ranger steps past them',()=>{
  const {w,guard,target}=scene('Stone brute',120);
  const behind=bystander(w,'Pip',-2),near=bystander(w,'Rowan',11);
  near.life=2;
  v.tick(w);
  assert.equal(guard.action,'Seeking a clear shot');
  assert.equal(guard.x,3);
  assert.equal(guard.shot,undefined);
  assert.ok(guard.cd<=0);
  assert.equal(w.arrows.length,0);
  for(let i=0;i<18&&target.life===8;i++)v.tick(w);
  assert.equal(target.life,6);
  assert.equal(near.hurt,undefined);
  assert.equal(w.stats.injuries,0);
  assert.equal(behind.life,10);
  assert.equal(guard.life,10);
});

test('guards and visitors check the whole path in either direction before firing',()=>{
  for(const visitor of [false,true,'targeted'])for(const side of [-1,1]){
    const {w,guard,target}=scene('Stone brute',side*120);
    const archer=visitor?v.joinVillage(w,'Vale'):guard;
    if(visitor){
      delete archer.travel;archer.x=0;
      w.actors=[archer,target];
      v.selectDuty(w,archer,'guard',undefined,visitor==='targeted'?{monsterId:target.id}:{});
    }
    const person=bystander(w,'Pip',side*48);
    v.tick(w);
    assert.equal(archer.action,'Seeking a clear shot');
    assert.equal(v.aiming(archer),true);
    if(visitor){
      const guardDuty=require('../mcp/duties')(w,archer,'guard')[0];
      assert.equal(guardDuty.state,'active');
      assert.equal(guardDuty.description,archer.action);
    }
    assert.equal(archer.x,side*3);
    assert.equal(archer.shot,undefined);
    assert.equal(w.arrows.length,0);
    person.inside=true;
    v.tick(w);
    assert.equal(archer.shot,w.tick);
    assert.equal(w.arrows[0].id,target.id);
  }
});

test('a full-sized deer at the rail makes a ranger reposition before firing',()=>{
  const {w,guard,target}=scene('Sporeling',120);
  const deer=bystander(w,'Deer',22);
  v.tick(w);
  assert.equal(guard.action,'Seeking a clear shot');
  assert.equal(w.arrows.length,0);
  assert.ok(deer.flight);
  assert.equal(target.life,8);
});

test('the ranger can aim higher over a deer farther downrange and still hit the monster',()=>{
  const {w,guard,target}=scene('Sporeling',120);
  const deer=bystander(w,'Deer',65);
  v.tick(w);
  assert.equal(guard.x,0);
  assert.ok(w.arrows[0].endY<v.ground(target.x)-v.monsterHeights.Sporeling/2);
  for(let i=0;i<8;i++)v.tick(w);
  assert.equal(target.life,6);
  assert.equal(deer.life,3);
  assert.equal(w.stats.losses,0);
});

test('rangers protect hens even with a full pantry without consuming a food hunt',()=>{
  const {w,guard,target}=scene('Fox',100);
  w.food=38;w.nextHunt=2000;w.nextAttack=w.forecast=3000;
  guard.wait=8;
  v.tick(w);
  assert.equal(w.arrows[0].id,target.id);
  assert.ok(v.aiming(guard));
  for(let i=0;i<9;i++)v.tick(w);
  assert.ok(target.dead);
  assert.equal(w.stats.hunts,0);
  assert.equal(w.stats.losses,0);
  assert.equal(w.nextHunt,2000);
  assert.ok(!guard.cargo&&guard.task?.job!=='collect');
  assert.ok(w.events.some(e=>e.msg.includes('shot a fox')));
});

test('three defensive kills leave three pickups even with a full pantry and no collection task',()=>{
  const {w,guard,target}=scene('Fox',100);
  w.food=38;w.forecast=w.nextAttack=1e6;
  const drops=[];
  for(const fox of [target,creature(w,'Fox',-85),creature(w,'Fox',75)])fox.wait=fox.cd=20;
  for(let i=0;i<60&&w.meat.length<3;i++){
    const alive=w.actors.filter(a=>a.kind==='Fox');
    v.tick(w);
    for(const fox of alive)if(fox.dead)drops.push({id:fox.id,x:fox.x,amount:1,t:w.tick});
    assert.notEqual(guard.task?.job,'collect');
  }
  assert.equal(drops.length,3);
  assert.deepEqual(w.meat,drops);
  assert.equal(w.stats.hunts,0);
  assert.deepEqual(v.restore(structuredClone(w)).meat,drops);
});

test('a visitor guarding against monsters leaves foxes alone',()=>{
  const {w,target}=scene('Fox',100);
  const visitor=v.joinVillage(w,'Alder');
  w.actors=[visitor,target];delete visitor.travel;visitor.x=0;
  assert.ok(v.selectDuty(w,visitor,'guard'));
  v.tick(w);
  assert.equal(visitor.task.job,'patrol');
  assert.equal(w.arrows.length,0);
});

test('a monster takes precedence over a fox and rangers keep checking for bystanders',()=>{
  const {w,guard}=scene('Fox',-90);
  const monster=bystander(w,'Stone brute',128);
  v.tick(w);
  assert.equal(w.arrows[0].id,monster.id);
  assert.equal(guard.action,'Defending the village');
  const blocked=scene('Fox',120);
  bystander(blocked.w,'Pip',55);
  v.tick(blocked.w);
  assert.equal(blocked.guard.action,'Seeking a clear shot');
  assert.equal(blocked.w.arrows.length,0);
});

test('in winter a ranger hunts game on the banks and brings it back to a cottage',()=>{
  for(const kind of ['Rabbit','Deer','Boar']){
    const {w,guard,target}=scene(kind,555);
    v.setSeasonMode(w,'north',new Date(2030,0,15));
    w.nextAttack=w.forecast=5000;
    guard.x=450;w.food=8;
    v.tick(w);
    assert.equal(guard.task.job,'hunt');
    assert.equal(guard.task.id,target.id);
    for(let i=0;i<650&&!w.events.some(e=>e.msg.includes('portions of meat'));i++)v.tick(w);
    assert.ok(target.dead);
    assert.ok(w.events.some(e=>e.msg.includes('portions of meat')));
  }
});

test('a hunter holds fire when a villager blocks the hunting shot',()=>{
  const {w,guard}=scene('Deer',120);
  for(let i=0;i<13;i++)v.tick(w);
  const person=bystander(w,'Pip',60);
  v.tick(w);
  assert.equal(guard.action,'Seeking a clear shot');
  assert.equal(guard.task.job,'hunt');
  assert.equal(w.arrows.length,0);
  person.x=-100;
  v.tick(w);
  assert.equal(guard.shot,w.tick);
  assert.equal(person.life,10);
});

test('a low flying bird can intercept a bolt without becoming a hunt',()=>{
  const {w,guard,target}=scene('Stone brute',120);
  v.tick(w);
  const bird=bystander(w,'Bluebird',29);
  // Center its five-pixel body on the flight path, accounting for wing bob.
  bird.alt=9;
  v.tick(w);
  assert.ok(bird.dead);
  assert.deepEqual(w.meat,[{id:bird.id,x:bird.x,amount:1,t:w.tick}]);
  assert.equal(w.stats.losses,1);
  assert.equal(w.stats.hunts,0);
  assert.notEqual(guard.task?.job,'collect');
  assert.equal(target.life,8);
  assert.equal(w.arrows.length,0);
});

test('a high bird, low rabbit and sheltered, underground or downed villagers are clear',()=>{
  const {w,target}=scene('Stone brute',120);
  v.tick(w);
  bystander(w,'Bluebird',29);
  bystander(w,'Rabbit',29);
  bystander(w,'Pip',29).inside=true;
  bystander(w,'Rowan',29).depth=40;
  bystander(w,'Pip',29).down=60;
  for(let i=0;i<5;i++)v.tick(w);
  assert.equal(target.life,6);
  assert.equal(w.stats.losses,0);
  assert.ok(!w.events.some(e=>e.msg.includes('Friendly fire')));
});

test('a monster crossing a hunting shot takes the damage even if the prey disappears',()=>{
  const {w,guard,target}=scene('Deer',120);
  for(let i=0;i<14;i++)v.tick(w);
  w.actors=[guard];
  const other=bystander(w,'Moss blob',32);
  v.tick(w);
  assert.equal(other.life,1);
  assert.equal(target.life,3);
  assert.equal(w.arrows.length,0);
  assert.equal(w.stats.hunts,0);
});

test('shots can miss and saves predating fixed trajectories can still resolve hits',()=>{
  const {w,target}=scene('Stone brute',120);
  v.tick(w);
  const old=v.restore(JSON.parse(JSON.stringify(w)));
  delete old.arrows[0].endX;delete old.arrows[0].endY;
  delete old.arrows[0].rise;
  target.x=210;
  for(let i=0;i<9;i++){v.tick(w);v.tick(old)}
  assert.equal(target.life,8);
  assert.equal(w.arrows.length,0);
  assert.equal(old.actors.find(a=>a.id===target.id).life,6);
});

test('a fleeing villager can enter the line of fire after release and block the shot',()=>{
  const {w,guard,target:brute}=scene('Stone brute',-174);
  const pip=bystander(w,'Pip',-143);
  w.actors=[pip,guard,brute];
  guard.x=-55;brute.cd=0;
  Object.assign(w.houses[0],{health:6,attackTicks:9});
  v.tick(w);
  assert.equal(w.arrows[0].id,brute.id);
  assert.ok(pip.inside);
  assert.equal(w.houses[0].health,5);
  const life=brute.life;
  v.tick(w);
  assert.ok(!pip.inside&&pip.move);
  assert.equal(pip.life,10);
  v.tick(w);v.tick(w);
  assert.equal(pip.hurt,w.tick);
  assert.equal(brute.life,life);
  assert.ok(w.events.some(e=>e.t===w.tick&&e.msg.includes('Friendly fire')&&e.id===pip.id));
});
