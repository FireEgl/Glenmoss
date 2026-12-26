'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const v=require('../src/world');
const duties=require('../mcp/duties');
const reload=w=>v.restore(JSON.parse(JSON.stringify(w)));
function shortage(){
  const w=v.create(12);
  v.setTimeLock(w,true);
  w.mine.ore=w.mine.next=0;
  w.forecast=w.nextAttack=w.family.nextCourt=1e5;
  w.actors=w.actors.slice(0,2);
  for(const a of w.actors){a.x=v.pitX;a.hunger=0}
  return w;
}
function visitor(w,name){
  const a=v.joinVillage(w,name);
  delete a.travel;a.x=v.pitX;
  v.selectDuty(w,a,'mine');
  return a;
}

test('two residents share the ladder, work opposite faces, then deliver three iron apiece',()=>{
  const w=shortage(),[east,west]=w.actors;
  v.tick(w);
  assert.deepEqual(v.mineTunnels(w),{east:east.kind,west:west.kind});
  const strikes=[0,0];
  let copy,both=false;
  for(let i=0;i<500&&w.mine.delivered<6;i++){
    v.tick(w);
    if(copy)v.tick(copy);
    if(east.task?.phase==='extract'&&west.task?.phase==='extract'){
      assert.equal(east.x,v.pitX+155);
      assert.equal(west.x,v.pitX-175);
      both=true;copy??=reload(w);
    }
    for(const [index,p] of [east,west].entries()){
      if(p.swing===w.tick&&p.swingJob==='mine')strikes[index]++;
      if(p.depth)assert.ok(!w.mine.delivered);
    }
    assert.equal(w.mine.ore+w.mine.used,w.mine.delivered);
  }
  assert.ok(both);
  assert.deepEqual(strikes,[4,4]);
  assert.deepEqual(w.mine.drives.map(d=>d.loads),[1,1]);
  assert.equal(w.mine.delivered,6);
  assert.deepEqual(v.mineTunnels(w),{east:null,west:null});
  assert.deepEqual(copy,w);
});

test('a resident and a visitor can work side by side and hand off a free tunnel before delivery',()=>{
  const w=shortage(),resident=w.actors[0];
  w.actors=[resident];
  v.tick(w);
  const second=visitor(w,'Oak'),third=visitor(w,'Willow');
  assert.equal(second.task.index,1);
  assert.equal(duties(w,third,'mine')[0].state,'waiting');
  assert.deepEqual(v.resources(w).mine.queue,['Willow']);
  const waiting=reload(w);
  for(let i=0;i<500&&resident.task?.job==='mine';i++){
    v.tick(w);v.tick(waiting);
    assert.ok(w.actors.filter(a=>a.task?.job==='mine').length<=2);
  }
  assert.equal(resident.depth,0);
  assert.equal(resident.load,'ore');
  assert.equal(w.mine.delivered,0);
  assert.ok(second.depth>0);
  assert.equal(third.task.index,0);
  assert.equal(third.conflict,undefined);
  assert.deepEqual(v.mineTunnels(w),{east:'Willow',west:'Oak'});
  assert.deepEqual(waiting,w);
});

test('rescue holds just the injured miner’s tunnel until they reach the surface',()=>{
  const w=shortage(),helper=w.actors[0];
  w.actors=[];
  const first=visitor(w,'Fern');
  for(let i=0;i<90;i++)v.tick(w);
  first.rest=v.restLoss;
  v.tick(w);
  assert.ok(first.down);
  v.selectDuty(w,first,'sleep');
  w.actors.push(helper);
  const second=visitor(w,'Oak'),third=visitor(w,'Willow');
  assert.equal(second.task.index,1);
  for(let i=0;i<290&&first.depth;i++){
    assert.equal(v.workClaim(w,first).site,'east tunnel');
    assert.notEqual(third.task?.job,'mine');
    assert.deepEqual(v.resources(w).mine.queue,['Willow']);
    v.tick(w);
  }
  assert.ok(!first.down&&!first.depth);
  assert.equal(w.stats.rescues,1);
  assert.equal(third.task.index,0);
  assert.deepEqual(v.mineTunnels(w),{east:'Willow',west:'Oak'});
});
