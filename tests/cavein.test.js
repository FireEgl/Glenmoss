'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const v=require('../src/world');
const reload=w=>v.restore(JSON.parse(JSON.stringify(w)));
const miner=w=>w.actors.find(a=>a.task?.job==='mine');
// Pin the mine's own random sequence so events above ground cannot
// change whether the first loaded ascent is safe.
function firstHaulCollapse(){
  const w=v.create(12);
  w.mine.seed=1439009986;
  return w;
}
function until(w,done,limit=1400){
  while(!done(w)&&limit-->0)v.tick(w);
  assert.ok(done(w),'Expected mine state by tick '+w.tick);
}

test('a fatal cave-in survives reload, buries only the carried ore and leaves a memorial',()=>{
  const w=firstHaulCollapse();
  until(w,w=>miner(w)?.task.phase==='up');
  const p=miner(w),mate=w.actors.find(a=>a.role==='Farmer');
  assert.equal(p.x,v.pitX);
  assert.equal(p.load,'ore');
  p.spouse=mate.id;mate.spouse=p.id;
  w.mine.ore=w.mine.delivered=6;
  const copy=reload(w);
  until(copy,w=>miner(w)?.task.phase==='collapse',15);
  assert.ok(miner(copy).depth>25);
  const mid=reload(copy);
  for(const world of [w,copy,mid]){
    until(world,w=>!!w.mine.blockage,25);
    assert.ok(!world.actors.some(a=>a.id===p.id));
    assert.ok(!world.actors.some(a=>a.load==='ore'));
    assert.equal(world.mine.delivered,6);
    assert.equal(world.mine.ore,6);
    assert.equal(world.stats.deaths,1);
    assert.equal(world.family.graves[0].cause,'mine collapse');
    assert.equal(world.family.graves[0].id,p.id);
    assert.match(world.family.history[0].msg,/Rowan died in a mine collapse/);
    const survivor=world.actors.find(a=>a.id===mate.id);
    assert.equal(survivor.spouse,undefined);
    assert.equal(survivor.widowed,p.kind);
    assert.ok(survivor.mourning>world.tick);
    assert.ok(world.events.some(e=>e.icon==='mine'&&e.msg.includes('collapsed')));
  }
  assert.equal(JSON.stringify(mid),JSON.stringify(w));
  assert.equal(JSON.stringify(copy),JSON.stringify(w));
});

test('the next miner clears ten layers from above, then returns to the existing tunnel',()=>{
  let w=firstHaulCollapse();
  until(w,w=>!!w.mine.blockage);
  const {index,y}=w.mine.blockage,dug=w.mine.drives[index].dug;
  const deceased=w.family.graves[0].id;
  const progress=[];
  // Allow for the funeral and a night indoors before the next shift.
  for(let i=0;i<2500&&w.mine.blockage;i++){
    const b=w.mine.blockage,p=miner(w);
    if(p){
      assert.notEqual(p.id,deceased);
      assert.equal(p.task.index,index);
      assert.ok((p.depth||0)<=y-22+b.cleared*.2);
    }
    assert.equal(w.mine.drives[index].dug,dug);
    assert.equal(w.mine.delivered,0);
    const last=b.cleared;
    v.tick(w);
    if(b.cleared!==last){
      assert.equal(p.swing,w.tick);
      progress.push(b.cleared);
      if(b.cleared===50)w=reload(w);
    }
  }
  assert.deepEqual(progress,[10,20,30,40,50,60,70,80,90,100]);
  assert.ok(!w.mine.blockage);
  assert.ok(w.events.some(e=>e.msg.includes('reopened the mine')));
  until(w,w=>w.mine.delivered>0);
  assert.equal(w.mine.delivered,2);
  assert.equal(w.stats.deaths,1);
});

test('a safe ascent gets only one roll and retains its outcome at any speed',()=>{
  const w=v.create(12345);
  w.mine.seed=3346271299;
  until(w,w=>miner(w)?.task.phase==='up');
  const seed=w.mine.seed;
  assert.equal(miner(w).task.caveDepth,undefined);
  for(const speed of [1,2,5,10]){
    const copy=reload(w);copy.speed=speed;
    until(copy,w=>w.mine.delivered>0);
    assert.equal(copy.mine.seed,seed);
    assert.equal(copy.stats.deaths,0);
    assert.equal(copy.mine.blockage,undefined);
  }
});
