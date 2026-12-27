'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const v=require('../src/world');
const {yearTicks}=require('../src/work');
const midnight=day=>((day-1)*24-8)*v.hour/v.step;
const reload=w=>v.restore(JSON.parse(JSON.stringify(w)));
const events=w=>w.events.filter(e=>e.icon==='fireworks');
function beforeMidnight(day,lead=50){
  const w=v.create(12345);
  w.tick=midnight(day)-lead;
  for(const lamp of v.lanterns(w)){lamp.litAt+=w.tick;lamp.burnAt+=w.tick}
  w.actors=w.actors.filter(a=>a.group==='person');
  for(const a of w.actors)a.birthday+=w.tick;
  w.forecast=w.nextAttack=w.mine.next=w.tick+800;
  return w;
}
function run(w,n){for(let i=0;i<n;i++)v.tick(w)}

test('only the midnight starting each hundredth day opens a show, once at every speed',()=>{
  for(const day of [99,100,101,199,200,300,1000]){
    for(const speed of [1,2,5,10]){
      const w=beforeMidnight(day);
      w.speed=speed;
      run(w,49);
      assert.equal(v.day(w),day-1);
      assert.equal(events(w).length,0);
      v.tick(w);
      assert.equal(v.time(w),0);
      assert.equal(v.day(w),day);
      if(day%100){
        assert.ok(!w.festival);
        assert.equal(events(w).length,0);
        continue;
      }
      const f=w.festival;
      assert.equal(f.number,day);
      assert.equal(f.shots[0].launch,w.tick);
      assert.equal(f.shots.length,12);
      assert.ok(f.shots.every(s=>s.launch>=f.t&&s.launch<s.burst&&s.burst<f.end));
      assert.ok(f.shots.every(s=>f.sites.some(site=>site.x===s.x)));
      assert.equal(events(w)[0].t,w.tick);
      run(w,190);
      assert.equal(events(w).length,1);
      assert.ok(!w.festival);
      assert.ok(!w.actors.some(a=>a.task?.job==='fireworks'));
    }
  }
});

test('adults walk to their racks and light fuses, while children stay in shelter',()=>{
  const w=beforeMidnight(100),child=w.actors.at(-1);
  child.age=10;child.birthday=w.tick-10*yearTicks;child.style=6;child.x=w.houses[0].x;
  for(const p of w.actors){p.x=child.x;p.inside=true}
  run(w,50);
  assert.ok(child.inside);
  const f=w.festival;
  assert.equal(f.sites.length,2);
  for(const s of f.sites){
    const p=w.actors.find(a=>a.id===s.id);
    assert.ok(p.age>=18&&!p.inside&&!p.move);
    assert.equal(p.x+p.dir*11,s.x);
    assert.equal(p.task.job,'fireworks');
    if(s.x===f.shots[0].x)assert.equal(p.action,'Lighting the fireworks');
  }
});

test('preparation, launches and sparks resume from saved ticks without rerolling',()=>{
  for(const offset of [-25,0,36,150]){
    const w=beforeMidnight(200);
    run(w,50+offset);
    const copy=reload(w);
    assert.deepEqual(copy.festival,w.festival);
    run(w,190-offset);run(copy,190-offset);
    assert.equal(JSON.stringify(copy),JSON.stringify(w));
    assert.equal(events(copy).length,1);
  }
});

test('a previous save one tick from midnight and a village under attack still get fireworks',()=>{
  const w=beforeMidnight(100,1);
  for(const a of w.actors)a.down=90;
  const copy=reload(w);
  v.tick(copy);
  assert.equal(copy.festival.shots[0].launch,midnight(100));
  assert.ok(copy.actors.every(a=>a.group!=='person'||a.down===89));
  assert.equal(events(copy).length,1);
});
