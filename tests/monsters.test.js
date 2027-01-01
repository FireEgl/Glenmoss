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

test('every species approaches loose meat and takes one HP per pickup, even after a save',()=>{
  for(const kind of v.monsters){
    const w=valley(),m=makeMonster(w,kind);
    w.actors=[m];
    Object.assign(m,{x:0,life:6,cd:0});
    w.meat=[{id:w.next++,x:-48,t:0,amount:1},{id:w.next++,x:26,t:0,amount:4}];
    v.tick(w);
    assert.ok(m.x>0,kind);
    assert.equal(m.life,6);
    assert.equal(w.meat.length,2);
    const copy=reload(w);
    for(const world of [w,copy]){
      const [eater]=world.actors;
      for(let i=0;i<50&&world.meat.length===2;i++)v.tick(world);
      assert.ok(Math.abs(eater.x-26)<=6&&eater.alt<=12,kind);
      assert.equal(eater.life,7,kind);
      assert.equal(world.meat.length,1);
      assert.equal(world.meat[0].x,-48);
      assert.equal(world.food,0);
    }
    assert.deepEqual(w,copy);
  }
});

test('a pile is eaten one pickup at a time, even at full health, without a second claim',()=>{
  const w=valley(),a=makeMonster(w),b=makeMonster(w);
  w.actors=[a,b];
  for(const m of w.actors)Object.assign(m,{x:0,life:7,cd:0});
  w.meat=[{id:w.next++,x:0,t:0,amount:2}];
  v.tick(w);
  assert.equal(w.meat.length,0);
  assert.equal(a.life,8);
  assert.equal(b.life,7);
  w.actors=[a];
  w.meat.push({id:w.next++,x:1,t:1,amount:4});
  v.tick(w);
  assert.equal(w.meat.length,1);
  run(w,28);
  assert.equal(w.meat.length,0);
  assert.equal(a.life,8);
  assert.equal(w.food,0);
});

test('the actual shooter takes priority over nearer prey, even for a stray shot from a non-ranger',()=>{
  const w=valley(),m=makeMonster(w),[shooter,bystander]=w.actors.filter(a=>a.role);
  m.x=0;m.prey=555;m.lastHouse=w.houses[0].id;
  w.meat.push({id:w.next++,x:0,t:0,amount:1});
  shooter.x=80;bystander.x=-8;
  w.actors=[m,shooter,bystander];
  bolt(w,shooter,m,bystander);
  v.tick(w);
  assert.equal(m.attacker,shooter.id);
  assert.equal(w.meat.length,1);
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

test('all eight species retreat only within one bolt of death, run beyond both edges and escape without healing',()=>{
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
    run(w,50);
    const copy=reload(w);
    for(const world of [w,copy]){
      const [guard,fighter]=world.actors;
      const before=guard.x;
      let pastEdge=false;
      for(let i=0;i<320&&world.actors.includes(fighter);i++){
        const x=fighter.x;
        v.tick(world);
        assert.ok((fighter.x-x)*side>0,kind);
        if(Math.abs(fighter.x)>v.edge&&Math.abs(fighter.x)<v.valleyWidth/2){
          assert.ok(world.actors.includes(fighter));
          pastEdge=true;
        }
        assert.ok(Math.abs(guard.x)<=v.edge);
      }
      assert.ok(pastEdge);
      assert.ok((guard.x-before)*side>0);
      assert.equal(fighter.x,side*v.entry);
      assert.ok(fighter.escaped&&!fighter.dead);
      assert.equal(fighter.life,start-4);
      assert.equal(guard.story.kills,0);
      assert.equal(world.stats.losses,0);
      assert.ok(!world.actors.includes(fighter));
      assert.equal(world.events.filter(e=>e.id===m.id&&e.msg.includes('escaped')).length,1);
    }
    assert.deepEqual(w,copy);
  }
});

test('a ranger or patrolling visitor chases its wounded target beyond detection range until it escapes',()=>{
  for(const side of [-1,1])for(const visitor of [false,true]){
    const w=valley(),m=makeMonster(w,'Nightwing');
    const guard=visitor?v.joinVillage(w,'Sage'):w.actors.find(a=>a.role==='Ranger');
    w.actors=[m,guard];
    delete guard.travel;guard.x=-side*220;
    if(visitor)assert.ok(v.selectDuty(w,guard,'guard'));
    Object.assign(m,{x:side*30,life:1,attacker:guard.id,retreat:side});
    for(let i=0;i<200&&!m.escaped;i++){
      const x=guard.x;
      v.tick(w);
      if(!m.escaped){
        assert.ok((guard.x-x)*side>0);
        assert.equal(guard.closingOn,m.id);
        assert.equal(guard.activityCode,'defend');
      }
    }
    assert.ok(m.escaped&&!m.dead);
    assert.equal(guard.story.kills,0);
    assert.equal(m.x,side*v.entry);
    if(visitor)assert.equal(guard.order.duty,'guard');
    v.tick(w);
    assert.equal(guard.task.job,'patrol');
  }
});

test('a fleeing monster can be killed between the walking limit and the edge of the picture',()=>{
  for(const side of [-1,1]){
    const w=valley(),r=w.actors.find(a=>a.role==='Ranger'),m=makeMonster(w);
    w.actors=[m,r];r.x=side*550;r.cd=100;m.x=side*570;m.life=3;
    bolt(w,r,m);run(w,22);
    assert.ok(m.x*side>v.edge&&m.x*side<v.valleyWidth/2);
    assert.equal(m.retreat,side);
    bolt(w,r,m);v.tick(w);
    assert.ok(m.dead&&!m.escaped&&!w.actors.includes(m));
    assert.equal(r.story.kills,1);
    assert.ok(!w.events.some(e=>e.msg.includes('escaped')));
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

test('older saves resume the flight from a hiding place and clear invalid retreats',()=>{
  const w=valley(),strong=makeMonster(w),weak=makeMonster(w);
  w.actors=[strong,weak];
  Object.assign(strong,{x:599,life:7,retreat:1});
  Object.assign(weak,{x:-610,life:1,retreat:-1,refuge:-610,returnAt:w.tick+300,action:'Lying low'});
  const copy=reload(w);
  const [a,b]=copy.actors;
  assert.equal(b.action,'Retreating west');
  assert.ok(!('refuge' in b)&&!('returnAt' in b));
  run(copy,12);
  assert.ok(!a.retreat&&a.x<599);
  assert.equal(a.life,7);
  assert.ok(b.x<-610&&!b.escaped);
  assert.equal(b.life,1);
  run(copy,360);
  assert.ok(b.escaped&&!copy.actors.includes(b));
});
