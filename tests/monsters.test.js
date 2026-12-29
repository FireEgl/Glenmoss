'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const v=require('../src/world');
const makeMonster=require('./monster');
const run=(w,n)=>{for(let i=0;i<n;i++)v.tick(w)};
const reload=w=>v.restore(JSON.parse(JSON.stringify(w)));
function valley(){
  const w=v.create(42);
  w.nextAttack=w.forecast=w.mine.next=10000;
  w.food=0;
  return w;
}

// Simulate an incoming bolt on its last tick using normal projectile collision.
function bolt(w,source,target,aim=target){
  const x=target.x,y=v.actorY(target,w.tick*v.step)-9;
  w.arrows.push({owner:source.id,shooter:source.kind,id:aim.id,born:w.tick,hit:w.tick+1,
    x:x+Math.sign(source.x-x)*18,y,endX:x,endY:y,rise:0});
}

test('daylight storms cannot spawn monsters, dusk opens both routes and dawn keeps all survivors',()=>{
  const w=valley();
  assert.ok(w.actors.every(a=>a.group!=='monster'));
  w.actors=w.actors.filter(a=>a.group==='animal');w.weather='Storm';w.nextAttack=0;
  for(const h of w.houses)h.build=10;
  run(w,953);
  assert.ok(!v.dark(w));
  assert.ok(!w.actors.some(a=>a.group==='monster'));
  assert.equal(w.stats.visitors,0);
  w.weather='Clear';
  for(const h of w.houses)Object.assign(h,{build:10,fire:0,health:100});
  v.restore(w);for(const l of v.lanterns(w))l.lit=false;
  run(w,7);
  assert.ok(v.dark(w));
  assert.ok(w.actors.some(a=>a.raid&&Math.abs(a.x)===v.entry));
  run(w,983);
  const survivors=w.actors.filter(a=>a.group==='monster');
  assert.ok(survivors.some(a=>!a.raid));
  assert.ok(v.dark(w));
  w.weather='Clear';
  run(w,10);
  assert.ok(!v.dark(w));
  assert.deepEqual(w.actors.filter(a=>a.group==='monster'),survivors);
  w.actors=w.actors.filter(a=>a.group!=='monster');
  w.nextAttack=0;
  run(w,900);
  assert.ok(!w.actors.some(a=>a.group==='monster'));
});

test('each species leaves the edge and roams deep into the valley even through sunrise',()=>{
  for(const kind of v.monsters)for(const side of [-1,1]){
    const w=valley(),m=makeMonster(w,kind);
    w.tick=1935;w.actors=[m];w.crops.forEach(c=>c.growth=0);
    w.houses.forEach(h=>h.build=0);
    Object.assign(m,{x:side*v.entry,home:side*530,goal:side*525,raid:false});
    v.tick(w);
    assert.ok(Math.abs(m.goal-m.x)>440);
    const target=m.goal;
    let closest=Infinity;
    for(let i=0;i<1000;i++){
      // Isolate roaming from hunting.
      w.actors=w.actors.filter(a=>a.group==='monster');
      v.tick(w);
      assert.ok(w.actors.includes(m)&&!m.dead);
      closest=Math.min(closest,Math.abs(m.x));
    }
    assert.ok(closest<210,kind);
    assert.notEqual(m.goal,target);
  }
});

test('the actual shooter takes priority over nearer prey, even for a stray shot from a non-ranger',()=>{
  const w=valley(),m=makeMonster(w),[shooter,bystander]=w.actors.filter(a=>a.role);
  m.x=0;m.prey=555;m.lastHouse=w.houses[0].id;
  shooter.x=80;bystander.x=-8;
  w.actors=[m,shooter,bystander];
  bolt(w,shooter,m,bystander);
  v.tick(w);
  assert.equal(m.attacker,shooter.id);
  assert.ok(!m.retreat&&!m.prey&&!m.lastHouse);
  assert.ok(m.x>0);
  assert.match(m.action,/Fighting back against Rowan/);
  const copy=reload(w);
  for(const world of [w,copy]){
    const [monster,p,q]=world.actors;
    p.x=monster.x+9;monster.cd=0;
    v.tick(world);
    assert.ok(p.life<7);
    assert.equal(q.life,10);
    p.inside=true;
    v.tick(world);
    assert.equal(monster.attacker,undefined);
  }
  assert.deepEqual(w,copy);
});

test('retaliation tracks the attacker by identity even when it is an animal',()=>{
  const w=valley(),m=makeMonster(w),attacker=w.actors.find(a=>a.kind==='Sheep');
  w.actors=[m,attacker];
  m.x=24;m.cd=0;m.sated=500;attacker.x=33;
  bolt(w,attacker,m);
  v.tick(w);
  assert.equal(m.attacker,attacker.id);
  assert.ok(attacker.dead);
});

test('all eight species retreat only within one bolt of death, wait in view, then come back without healing',()=>{
  for(const kind of v.monsters)for(const side of [-1,1]){
    const w=valley(),r=w.actors.find(a=>a.role==='Ranger'),m=makeMonster(w,kind);
    w.actors=[r,m];w.crops.forEach(c=>c.growth=0);r.x=0;r.cd=1000;
    m.x=side*50;m.life=kind==='Stone brute'?6:5;
    const start=m.life;
    bolt(w,r,m);v.tick(w);
    assert.equal(m.life,start-2);
    assert.ok(!m.retreat&&m.attacker===r.id);
    assert.ok(Math.abs(m.x)<50);
    bolt(w,r,m);v.tick(w);
    assert.equal(m.life,start-4);
    assert.equal(m.retreat,side);
    assert.ok(!m.prey&&!m.lastHouse);
    for(let i=0;i<130&&m.returnAt===undefined;i++){
      const x=m.x;
      v.tick(w);
      assert.ok((m.x-x)*side>=0);
      assert.ok(w.actors.includes(m)&&Math.abs(m.x)<=610);
    }
    assert.equal(m.returnAt-w.tick,300);
    const spot=m.x;
    assert.ok(Math.abs(spot)>300);
    run(w,123);
    const copy=reload(w);
    for(const world of [w,copy]){
      const fighter=world.actors.find(a=>a.id===m.id);
      run(world,176);
      assert.equal(fighter.x,spot);
      assert.equal(fighter.life,start-4);
      assert.match(fighter.action,/Lying low/);
      v.tick(world);
      assert.ok(!fighter.retreat);
      assert.ok(Math.abs(fighter.x)<Math.abs(spot));
      assert.equal(fighter.life,start-4);
      assert.equal(fighter.attacker,r.id);
      assert.match(fighter.action,/Fighting back/);
      assert.equal(world.stats.visitors,0);
    }
    assert.deepEqual(w,copy);
  }
});

test('every cornered species turns to fight on both boundaries and can still be killed',()=>{
  for(const kind of v.monsters)for(const side of [-1,1]){
    const w=valley(),r=w.actors.find(a=>a.role==='Ranger'),m=makeMonster(w,kind);
    w.actors=[m,r];r.x=side*541;r.cd=100;m.x=side*570;m.life=3;
    bolt(w,r,m);v.tick(w);
    assert.equal(m.retreat,side);
    for(let i=0;i<45&&r.life===10;i++){
      v.tick(w);
      assert.ok(Math.abs(m.x)<=610);
    }
    assert.ok(!m.retreat&&!m.returnAt&&!m.refuge);
    assert.equal(m.attacker,r.id);
    assert.equal(m.dir,-side);
    assert.equal(m.life,1);
    assert.ok(r.life<10,kind);
    assert.match(m.action,/Fighting back/);
    assert.equal(w.events.filter(e=>e.msg.includes('cornered')).length,1);
    bolt(w,r,m);v.tick(w);
    assert.ok(m.dead&&!w.actors.includes(m));
    assert.equal(r.story.kills,1);
  }
});

test('a quiet edge is safe until the ranger closes in, even across a reload',()=>{
  for(const side of [-1,1]){
    const w=valley(),r=w.actors.find(a=>a.role==='Ranger'),m=makeMonster(w);
    w.actors=[m,r];r.x=side*400;r.cd=100;m.x=side*500;m.life=3;
    bolt(w,r,m);run(w,55);
    assert.equal(m.x,side*610);
    assert.ok(m.returnAt>w.tick&&!m.dead);
    const copy=reload(w),[fighter,guard]=copy.actors;
    guard.x=side*552;
    v.tick(copy);
    assert.ok(!fighter.retreat&&Math.abs(fighter.x)<610);
    assert.equal(fighter.life,1);
    assert.equal(fighter.attacker,guard.id);
  }
});

test('a retreating monster fights a villager blocking its escape in open country',()=>{
  const w=valley(),m=makeMonster(w);
  const [shooter,blocker]=w.actors.filter(a=>a.role);
  w.actors=[m,shooter,blocker];m.x=80;m.life=3;m.cd=0;
  shooter.x=10;blocker.x=90;
  bolt(w,shooter,m);v.tick(w);
  assert.ok(!m.retreat&&blocker.life<10);
  assert.equal(m.attacker,blocker.id);
});

test('a monster lying low in a safe spot remains vulnerable',()=>{
  for(const side of [-1,1]){
    const w=valley(),r=w.actors.find(a=>a.role==='Ranger'),m=makeMonster(w);
    w.actors=[m,r];r.x=side*200;r.cd=100;m.x=side*290;m.life=3;
    bolt(w,r,m);
    for(let i=0;i<135&&!m.returnAt;i++)v.tick(w);
    assert.ok(m.returnAt>w.tick);
    r.x=m.x-side*70;
    bolt(w,r,m);v.tick(w);
    assert.ok(m.dead&&!w.actors.includes(m));
    assert.equal(r.story.kills,1);
    run(w,330);
    assert.ok(!w.actors.some(a=>a.id===m.id));
  }
});

test('older retreats turn back inside the boundary and never restore health on reload',()=>{
  const w=valley(),strong=makeMonster(w),weak=makeMonster(w);
  w.actors=[strong,weak];
  Object.assign(strong,{x:599,life:7,retreat:1});
  Object.assign(weak,{x:-623,life:1,retreat:-1});
  const copy=reload(w);
  const [a,b]=copy.actors;
  run(copy,12);
  assert.ok(!a.retreat&&a.x<599);
  assert.equal(a.life,7);
  assert.equal(b.x,-610);
  assert.equal(b.life,1);
  assert.ok(b.returnAt>copy.tick);
});
