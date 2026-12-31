'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const v=require('../src/world');
const makeMonster=require('./monster');
const {weatherSeeds}=require('./scenarios');

function siege(health=100,count=1){
  const w=v.create(42),house=w.houses[0],raider=makeMonster(w);
  w.actors=Array.from({length:count},(_,i)=>({...raider,id:w.next++,x:house.x+(i%2?31:-31),cd:0}));
  w.forecast=w.nextAttack=10000;
  house.health=health;
  return w;
}
// Keep arriving animals and additional raiders out of controlled attacks.
function advance(w,n){
  for(let i=0;i<n;i++){
    w.actors=w.actors.filter(a=>a.enteredAt===0||a.role);
    v.tick(w);
  }
}

test('one attacker or a crowd takes exactly 100 seconds to level a full cottage',()=>{
  for(const count of [1,3]){
    const w=siege(100,count),h=w.houses[0];
    const food=w.food;
    for(let i=1;i<=1000;i++){
      advance(w,1);
      assert.equal(h.health,100-Math.floor(i/10));
      assert.equal(h.build,i===1000?0:10);
      assert.equal(w.stats.breaches,i<950?0:1);
    }
    assert.equal(w.food,food-3);
    assert.equal(h.burnedAt,1000);
    assert.ok(h.collapsed);
    assert.equal(w.events.filter(e=>e.msg.includes('destroyed cottage 1')).length,1);
    advance(w,20);
    assert.equal(h.health,0);
    assert.equal(w.stats.breaches,1);
  }
});

test('old 5% cottages remain attackable and partial seconds survive a save and a pause in contact',()=>{
  const w=siege(5);
  advance(w,7);
  const copy=v.restore(JSON.parse(JSON.stringify(w)));
  for(const valley of [w,copy]){
    const h=valley.houses[0],raider=valley.actors.pop();
    advance(valley,20);
    assert.equal(h.health,5);
    valley.actors.push(raider);
    advance(valley,2);
    assert.equal(h.health,5);
    advance(valley,1);
    assert.equal(h.health,4);
    advance(valley,40);
    assert.equal(h.build,0);
    assert.equal(h.health,0);
    assert.equal(valley.stats.breaches,0);
  }
  assert.deepEqual(copy,w);
});

test('iron braces halve three monster strikes and a destroyed cottage needs a full rebuild',()=>{
  const w=siege(3,2),h=w.houses[0];
  Object.assign(h,{armor:3,tiles:true,repairTicks:8,scorch:true});
  for(const health of [2.5,2,1.5,.5,0]){
    advance(w,10);
    assert.equal(h.health,health);
    assert.equal(v.cottagePercent(h),Math.ceil(health));
  }
  assert.equal(h.build,0);
  assert.equal(h.lantern,undefined);
  assert.ok(!h.armor&&!h.tiles&&!h.scorch&&h.repairTicks===undefined);
  const builder=v.create(1).actors.find(p=>p.role==='Carpenter');
  builder.x=h.x;builder.hunger=0;builder.id=w.next++;builder.task={job:'build',id:h.id,x:h.x};
  w.actors=[builder];w.food=0;w.wood=10;
  w.tick+=45;
  advance(w,276);
  assert.equal(h.health,99);
  assert.equal(h.build,9);
  advance(w,1);
  assert.equal(h.health,100);
  assert.equal(h.build,10);
  assert.equal(w.wood,0);
  assert.equal(h.burnedAt,undefined);
  assert.equal(h.collapsed,undefined);
  assert.ok(h.lantern.lit);
  assert.equal(h.lantern.litAt,w.tick);
  const lifetime=(h.lantern.burnAt-w.tick)*v.step/v.hour;
  assert.ok(lifetime>=16&&lifetime<=20);
});

test('fractional cottage strength survives reporting, repair work and reload',()=>{
  const w=v.create(42),h=w.houses[0],a=w.actors[0];
  assert.equal(v.cottagePercent(w.houses[1]),50);
  h.health=99.5;
  assert.equal(v.cottagePercent(h),100);
  h.health=83.5;
  assert.equal(v.resources(w).projects.find(p=>p.cottage===1).progress,84);
  assert.equal(v.restore(structuredClone(w)).houses[0].health,83.5);
  w.actors=[a];
  Object.assign(a,{x:h.x,hunger:0,task:{job:'repair',id:h.id,x:h.x}});
  advance(w,1);
  assert.equal(a.action,'Repairing cottage 1 · 84%');
  assert.equal(h.health,83.5);
  advance(w,9);
  assert.equal(h.health,84.5);
  assert.equal(a.action,'Repairing cottage 1 · 85%');
});

test('a tornado and lightning can destroy an unsafe cottage without igniting it',()=>{
  for(const [cause,seed,ticks] of [['tornado',20,108],['lightning',28,60]]){
    const w=v.create(seed),h=w.houses[0];
    w.weather='Storm';w.nextAttack=10000;
    if(cause==='lightning')w.seed=weatherSeeds.roofStrike;
    if(cause==='tornado'){
      w.tornado={id:w.next++,start:0,dir:1,duration:216,peak:85};
      w.nextRoofStrike=1000;
    }
    w.actors=w.actors.filter(a=>a.role);
    w.actors.forEach((a,i)=>{a.x=-144+i;a.inside=true});
    h.health=5;w.wood=0;
    for(let i=0;i<ticks;i++)v.tick(w);
    assert.equal(h.health,0,cause);
    assert.equal(h.build,0);
    assert.ok(h.collapsed&&!h.fire);
  }
});
