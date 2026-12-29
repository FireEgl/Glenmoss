'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const v=require('../src/world');
const duties=require('../mcp/duties');
const backup=require('../src/backup');
const local=(month,date=1)=>new Date(2028,month-1,date,0,0,0);
const reload=(w,when)=>v.restore(JSON.parse(JSON.stringify(w)),when);
const run=(w,count)=>{for(let i=0;i<count;i++)v.tick(w)};

test('the local calendar uses all twelve months in both hemispheres',()=>{
  const north=['Winter','Winter','Spring','Spring','Spring','Summer','Summer','Summer','Autumn','Autumn','Autumn','Winter'];
  const w=v.create(9);
  for(let i=0;i<12;i++){
    v.setSeasonMode(w,'north',local(i+1));
    assert.equal(v.season(w),north[i]);
    v.setSeasonMode(w,'south',local(i+1));
    assert.equal(v.season(w),north[(i+6)%12]);
  }
  assert.equal(w.tick,0);
  assert.throws(()=>v.setSeasonMode(w,'other'),RangeError);
});

test('reloading over a season boundary updates paused worlds once, even in a leap year',()=>{
  const w=v.create(21);
  w.paused=true;
  v.setSeasonMode(w,'north',local(2,29));
  assert.equal(w.weather,'Snow');
  const lastMinute=new Date(2028,1,29,23,59,59);
  const copy=reload(w,lastMinute);
  assert.deepEqual(copy.events,w.events);
  assert.equal(v.refreshSeason(copy,local(3)),true);
  assert.equal(v.refreshSeason(copy,local(3,2)),false);
  assert.equal(v.season(copy),'Spring');
  assert.notEqual(copy.weather,'Snow');
  assert.equal(copy.events.filter(e=>e.msg==='Spring came to the valley.').length,1);
  assert.equal(copy.tick,0);
  assert.ok(copy.paused);
  assert.deepEqual(reload(w,local(3)),copy);
});

test('a locked season survives a whole valley year without stopping time or weather',()=>{
  const w=v.create(2);
  v.setSeasonMode(w,'south',local(6,15));
  w.speed=10;
  const weather=new Set();
  for(let i=0;i<24*12;i++){
    run(w,v.hour/v.step);
    assert.equal(v.season(w),'Winter');
    weather.add(w.weather);
  }
  assert.ok(weather.has('Snow')&&weather.has('Clear'));
  assert.ok(!weather.has('Rain')&&!weather.has('Storm'));
  assert.equal(v.day(w),13);
  const copy=reload(w,local(6,25));
  assert.equal(copy.hemisphere,'south');
  assert.equal(copy.realSeason,'Winter');
  v.setSeasonMode(copy,'cycle');
  assert.equal(v.season(copy),'Spring');
  assert.equal(copy.tick,w.tick);
  assert.equal(copy.speed,10);
  assert.equal(v.refreshSeason(copy,local(12)),false);
  run(copy,3*24*v.hour/v.step);
  assert.equal(v.season(copy),'Summer');
});

test('the season changes crop growth and apple fruiting independently of the day number',()=>{
  const summer=v.create(11),winter=v.create(11),autumn=v.create(11);
  v.setSeasonMode(summer,'north',local(6));
  v.setSeasonMode(winter,'south',local(6));
  v.setSeasonMode(autumn,'south',local(4));
  const apple=w=>w.trees.find(t=>t.type==='Apple');
  for(const w of [summer,winter,autumn]){
    w.actors=[];w.weather='Clear';
    w.crops[0].growth=.25;
    apple(w).fruit=0;apple(w).age=11;
    run(w,10);
  }
  assert.equal(winter.crops[0].growth,0);
  assert.ok(autumn.crops[0].growth<summer.crops[0].growth);
  assert.equal(apple(autumn).fruit,1);
  assert.equal(apple(summer).fruit,0);
  assert.equal(apple(winter).fruit,0);
});

test('older saves use the original cycle until the lock is enabled',()=>{
  const w=v.create(1);
  w.tick=6*24*v.hour/v.step;
  const copy=reload(w,local(1));
  assert.equal(v.season(copy),'Autumn');
  assert.equal(v.refreshSeason(copy,local(7)),false);
  assert.equal(v.season(copy),'Autumn');
  v.setSeasonMode(copy,'north',local(1));
  assert.equal(v.season(copy),'Winter');
  v.setSeasonMode(copy,'cycle');
  assert.equal(v.season(copy),'Autumn');
  assert.notEqual(copy.weather,'Snow');
});

test('autumn drops a finite harvest even with time locked, and saves preserve the drop',()=>{
  const w=v.create(2);
  w.tick=6*24*v.hour/v.step;
  v.setTimeLock(w,true);
  const orchard=reload(w,local(10));
  orchard.forecast=orchard.tick+4000; // No lightning fires during the count.
  const apples=orchard.trees.filter(t=>t.type==='Apple');
  const drops=new Set();
  // Keep passersby from eating the fruit during this observation.
  for(let i=0;i<3600;i++){
    orchard.actors=[];v.tick(orchard);
    for(const t of apples)if(t.windfall?.tick===orchard.tick){
      if(!drops.size){
        assert.equal(t.fruit,5);
        const restored=backup.read(backup.write(orchard,{}),v).world;
        assert.equal(restored.autumnStart,orchard.autumnStart);
        assert.deepEqual(restored.trees,orchard.trees);
        restored.trees.find(t=>t.windfall).windfall.slot=6;
        assert.throws(()=>backup.read(backup.write(restored,{}),v),/Invalid Glenmoss backup/);
      }
      drops.add(orchard.tick);
    }
  }
  assert.equal(v.season(orchard),'Autumn');
  assert.equal(drops.size,6*apples.length);
  assert.ok(apples.every(t=>!t.fruit&&!t.windfall));
});

test('a fallen apple can be eaten or carried home exactly once, even across the first frost',()=>{
  for(const animal of [true,false]){
    const w=v.create(4);
    v.setSeasonMode(w,'north',local(10));
    const t=w.trees.find(t=>t.x===-56);
    for(const tree of w.trees)tree.fruit=0;
    w.tick=500;
    t.windfall={slot:0,tick:w.tick-15};
    const x=v.appleX(t,0);
    const rabbit=w.actors.find(p=>p.kind==='Rabbit');
    w.actors=[];
    if(animal){
      w.actors.push(rabbit);
      Object.assign(rabbit,{x,cd:0,wait:0});
      v.tick(w);
      assert.equal(t.windfall,undefined);
      assert.equal(t.fruit,0);
      assert.equal(v.resources(w).trees.appleBaskets,0);
    }else{
      const a=v.joinVillage(w,'Thyme');
      a.x=x;delete a.travel;
      v.selectDuty(w,a,'pick_apples');
      assert.equal(a.task.x,x);
      const food=w.food;
      run(w,v.workTicks.pick);
      assert.equal(a.cargo.amount,1);
      assert.equal(w.food,food);
      v.setSeasonMode(w,'north',local(12));
      assert.equal(a.task.job,'deliver');
      run(w,110);
      assert.equal(a.completedCycles.pick_apples,1);
      assert.equal(w.food,food+1);
    }
  }
});

test('the first winter tick kills standing crops, releases claims and leaves the plots for spring',()=>{
  const w=v.create(4);
  w.tick=(9*24-8)*v.hour/v.step-1;
  assert.equal(v.season(w),'Autumn');
  const plot=w.crops[0],tree=w.trees.find(t=>t.fruit);
  tree.windfall={slot:tree.fruit,tick:w.tick-20};
  const farmer=w.actors[1];
  farmer.task={job:'reap',id:plot.id,x:plot.x,work:v.workTicks.reap-1};
  const a=v.joinVillage(w,'Thyme');
  a.x=tree.x;delete a.travel;
  v.selectDuty(w,a,'pick_apples');
  a.task.work=v.workTicks.pick-1;
  v.tick(w);
  assert.equal(v.season(w),'Winter');
  assert.ok(w.crops.every(c=>c.growth===0));
  assert.ok(w.trees.every(t=>!t.fruit&&!t.windfall));
  assert.ok(!farmer.cargo&&!a.cargo);
  assert.equal(a.order,undefined);
  assert.match(a.failedDuty.reason,/winter.*apples/i);
  assert.equal(v.workClaim(w,a),undefined);
  assert.equal(w.stats.harvests,0);
  assert.deepEqual(v.resources(w).fields,{ripe:0,dry:0,empty:0,frozen:16});
  for(const id of ['plant','water','weed','harvest','pick_apples']){
    const d=duties(w,a,id)[0];
    assert.equal(d.state,'waiting');
    assert.equal(d.context.matchingSites,0);
    if(id!=='pick_apples')assert.equal(d.context.frozen,true);
  }
  w.actors=[a];a.x=plot.x;
  assert.equal(v.selectDuty(w,a,'plant'),false);
  run(w,80);
  assert.equal(a.order,undefined);
  assert.ok(w.crops.every(c=>c.growth===0));
  v.setSeasonMode(w,'north',local(3));
  assert.equal(v.resources(w).fields.empty,16);
  assert.ok(w.crops.every(c=>c.growth===0));
  run(w,60);
  assert.equal(a.completedCycles.plant,undefined);
  assert.ok(v.selectDuty(w,a,'plant'));
  run(w,80);
  assert.equal(a.completedCycles.plant,1);
  assert.ok(plot.growth>0&&plot.growth<.2);
});

test('an old winter save thaws without reviving its crops or finishing stale work',()=>{
  const w=v.create(6);
  w.paused=true;w.realSeason='Winter';w.hemisphere='north';
  w.food=18;w.grain=5;
  w.actors[0].task={job:'sow',id:w.crops[1].id,work:v.workTicks.sow-1};
  for(const month of [1,3]){
    const copy=reload(w,local(month));
    assert.ok(copy.trees.every(t=>!t.fruit));
    assert.ok(copy.crops.every(c=>c.growth===0));
    assert.equal(copy.actors[0].task,null);
    assert.equal(copy.food,18);
    assert.equal(copy.grain,5);
    assert.equal(copy.tick,0);
    if(month===1)assert.deepEqual(copy.events,w.events);
  }
});
