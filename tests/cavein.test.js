'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const v=require('../src/world');
const {extractionTicks}=require('../src/work');
const reload=w=>v.restore(JSON.parse(JSON.stringify(w)));

// Reproduce old five-drive saves at the points where loading could leave
// someone stranded, erase a carried load, or replay a fatal cave-in.
function legacyMine(index,phase,depth,offset=0){
  const w=v.create(12);
  v.setTimeLock(w,true);
  w.forecast=w.nextAttack=w.family.nextCourt=1e5;
  const routes=[[42,-56],[80,81],[80,-125],[118,155],[118,-175]];
  w.mine={depth:118,ore:7,delivered:9,used:4,seed:1439009986,next:0,
    drives:routes.map(([level,offset],i)=>({level,offset,dug:Math.abs(offset),loads:i+1}))};
  w.actors=w.actors.slice(0,1);
  const p=w.actors[0];
  p.task={job:'mine',index,phase,x:v.pitX,work:4,claimedAt:0};
  p.depth=depth;p.x=v.pitX+offset;
  if(['return','up','collapse'].includes(phase)){
    p.load='ore';p.cargo={amount:index<3?2:3,grain:0};
  }
  return w;
}
function delivered(w,amount){
  for(let i=0;i<600+extractionTicks&&w.mine.delivered===9;i++)v.tick(w);
  assert.equal(w.mine.delivered,9+amount);
  assert.equal(w.mine.ore,7+amount);
  assert.equal(w.stats.deaths,0);
  assert.equal(w.actors[0].depth,0);
  assert.ok(!w.mine.blockage);
}
test('a miner saved in falling rock resumes the ascent and delivers the original load',()=>{
  const w=legacyMine(0,'collapse',35);
  Object.assign(w.actors[0].task,{fallTick:0,caveDepth:36});
  const copy=reload(w),p=copy.actors[0];
  assert.equal(p.task.phase,'up');
  assert.equal(p.depth,35);
  assert.equal(p.task.index,1);
  assert.equal(p.task.fallTick,undefined);
  assert.equal(p.task.caveDepth,undefined);
  assert.equal(copy.mine.seed,undefined);
  assert.equal(copy.mine.used,4);
  assert.deepEqual(copy.mine.drives.map(d=>d.loads),[4,5]);
  assert.deepEqual(reload(copy),copy);
  delivered(copy,2);
});

test('a blocked shaft opens immediately and workers resume on the correct side',()=>{
  for(const [index,phase,depth,x,expected] of [
    [0,'down',18,0,'down'],[1,'dig',80,25,'tunnel'],[2,'extract',80,-125,'tunnel'],
    [1,'return',80,29,'return'],[3,'extract',118,155,'extract'],[4,'up',60,0,'up']
  ]){
    const w=legacyMine(index,phase,depth,x);
    if(phase==='down')w.mine.blockage={index,y:40,cleared:50};
    if(phase==='up')w.actors[0].task.caveDepth=55;
    const copy=reload(w),p=copy.actors[0];
    assert.equal(copy.mine.blockage,undefined);
    assert.equal(p.task.phase,expected);
    assert.equal(p.task.index,[1,0,1,0,1][index]);
    assert.equal(p.x,v.pitX+x);
    assert.equal(p.depth,x?118:depth);
    assert.deepEqual(reload(copy),copy);
    delivered(copy,phase==='return'?2:3);
  }
});
