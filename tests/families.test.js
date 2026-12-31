'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const v=require('../src/world');
const {yearTicks}=require('../src/work');
const people=w=>w.actors.filter(a=>a.group==='person');
function advance(w,n){for(let i=0;i<n;i++)v.tick(w)}

test('a family grows through three generations, inherits trades and leaves memorials',()=>{
  // In this valley the first child survives the storm seasons and a
  // grandchild takes over the watch after the first child retires.
  const w=v.create(35),stages=new Set();
  let first;
  const grandchildren=[];
  for(let t=0;t<100*yearTicks;t+=10){
    advance(w,10);
    if(first?.dead&&first.age*yearTicks+first.birthday===w.tick){
      assert.ok([...w.family.bodies,...w.family.graves].some(g=>g.id===first.id));
    }
    const living=people(w),adults=living.filter(a=>a.age>=18);
    assert.ok(living.length<=6);
    const workers=adults.filter(p=>p.retiredAt===undefined);
    assert.equal(new Set(workers.map(p=>p.role)).size,workers.length);
    assert.ok(workers.every(p=>p.role!=='Ranger'||p.age<65));
    for(const p of living){
      if(p.spouse){
        const mate=living.find(a=>a.id===p.spouse);
        assert.equal(mate.spouse,p.id);
        assert.ok(p.age>=18&&mate.age>=18);
        const kin=new Set([p.id,...p.kin.flat()]);
        assert.ok([mate.id,...mate.kin.flat()].every(id=>!kin.has(id)));
      }
      if(p.birthday===w.tick){
        const h=w.houses.find(h=>h.id===p.nursery);
        assert.ok(p.inside&&h&&!h.fire&&h.build===10);
        assert.equal(p.x,h.x);
        assert.equal(p.parents.length,2);
        for(const parent of p.parents){
          assert.ok(adults.find(q=>q.id===parent.id).children.some(k=>k.id===p.id));
        }
        if(!first)first=p;
        if(p.parents.some(q=>q.id===first.id))grandchildren.push(p);
      }
      if(p===first)stages.add(p.age>=60?'Elder':p.age>=18?'Adult':p.role);
    }
    if(first?.dead&&w.family.graves.some(g=>g.id===first.id))break;
  }
  assert.deepEqual([...stages],['Baby','Child','Teen','Adult','Elder']);
  assert.ok(grandchildren.length>0);
  for(const child of grandchildren)assert.equal(child.generation,3);
  assert.equal(first.role,'Retired ranger');
  assert.equal(first.retiredAt,first.birthday+65*yearTicks);
  assert.ok(grandchildren.some(child=>child.role==='Ranger'));
  assert.ok(!people(w).includes(first));
  assert.ok(w.family.graves.some(g=>g.id===first.id&&g.age===first.age));
  assert.equal(first.age,first.lifespan);
  assert.equal(w.family.graves.length,3);
  assert.ok(w.stats.marriages>=2&&w.stats.births>=2&&w.stats.deaths>=3);
});

test('a saved newborn and their family age identically after reloading',()=>{
  const w=v.create(2);
  while(!w.stats.births&&w.tick<6000)v.tick(w);
  advance(w,30);
  assert.ok(people(w).some(p=>p.role==='Baby'));
  const restored=v.restore(JSON.parse(JSON.stringify(w)));
  advance(w,4500);advance(restored,4500);
  assert.ok(JSON.stringify(w)===JSON.stringify(restored));
});

test('loading an older world assigns ages only once and preserves the residents',()=>{
  const w=v.create(12);
  w.tick=50000;
  const ids=people(w).map(p=>p.id);
  delete w.family;
  for(const k of ['births','deaths','marriages'])delete w.stats[k];
  for(const p of people(w))for(const k of ['age','birthday','lifespan','joined','generation','kin','parents','children'])delete p[k];
  const restored=v.restore(w);
  advance(restored,240);
  assert.deepEqual(people(restored).map(p=>p.age),[29,26,41]);
  assert.deepEqual(people(restored).map(p=>p.id),ids);
  advance(restored,yearTicks-240);
  // A family can welcome a newborn during the longer first year.
  const founders=w=>people(w).filter(p=>ids.includes(p.id));
  const ages=founders(restored).map(p=>p.age);
  assert.deepEqual(ages,[30,27,42]);
  assert.deepEqual(founders(v.restore(restored)).map(p=>p.age),ages);
  assert.deepEqual(founders(restored).map(p=>p.id),ids);
  assert.equal(restored.stats.deaths,0);
});

test('a 24-second year save keeps ages, partial years and family deadlines across reloads',()=>{
  const w=v.create(12);
  w.tick=1200;
  w.forecast=w.nextAttack=w.family.nextCourt=1e6;
  delete w.family.yearTicks;
  const [parent,newlywed,ranger]=people(w),visitor=v.joinVillage(w,'Fern');
  ranger.age=64;
  for(const p of people(w))p.birthday=w.tick-p.age*240-120;
  parent.nextBaby=w.tick+4*240;
  newlywed.married=w.tick-90;
  newlywed.nextBaby=newlywed.married+300;
  ranger.mourning=w.tick+240;
  const before=people(w).map(p=>p.age);
  v.restore(w);
  assert.equal(w.family.yearTicks*v.step,216);
  assert.deepEqual(people(w).map(p=>p.age),before);
  assert.equal(parent.nextBaby,w.tick+4*yearTicks);
  assert.equal(newlywed.nextBaby,w.tick+210);
  assert.equal(ranger.mourning,w.tick+yearTicks);
  assert.deepEqual(v.restore(JSON.parse(JSON.stringify(w))),w);
  advance(w,yearTicks/2-1);
  assert.deepEqual(people(w).slice(0,4).map(p=>p.age),before);
  assert.equal(ranger.role,'Ranger');
  v.tick(w);
  assert.equal(ranger.retiredAt,w.tick);
  assert.equal(visitor.age,26);
  assert.deepEqual(people(w).slice(0,4).map(p=>p.age),before.map(n=>n+1));
});

test('courtship excludes children, close relatives and large age gaps',()=>{
  for(const cause of ['child','cousins','parent','age gap','eligible']){
    const w=v.create(12345);
    w.actors=people(w).slice(0,2);
    const [a,b]=w.actors;
    w.tick=299;w.food=0;w.nextAttack=1e6;
    if(cause==='child')a.birthday=300-17*yearTicks;
    if(cause==='cousins'){a.kin=[[890],[900]];b.kin=[[891],[900]]}
    if(cause==='parent')b.kin=[[a.id]];
    if(cause==='age gap')a.birthday=300-49*yearTicks;
    v.tick(w);
    assert.equal(!!w.family.match,cause==='eligible',cause);
  }
});

test('bereavement ends a marriage and settlers can rescue an empty village',()=>{
  const w=v.create(12345);
  w.actors=people(w).slice(0,2);w.tick=9;w.food=0;w.wood=0;
  for(const h of w.houses)h.build=0;
  const [a,b]=w.actors;
  a.spouse=b.id;b.spouse=a.id;
  a.birthday=10-a.lifespan*yearTicks;b.birthday=20-b.lifespan*yearTicks;
  v.tick(w);
  assert.equal(b.spouse,undefined);
  assert.equal(b.widowed,a.kind);
  assert.ok(b.mourning>w.tick);
  advance(w,10);
  assert.equal(people(w).length,0);
  advance(w,80);
  assert.equal(w.stats.deaths,2);
  assert.equal(people(w).length,1);
  assert.equal(Math.abs(people(w)[0].x),v.entry);
});
