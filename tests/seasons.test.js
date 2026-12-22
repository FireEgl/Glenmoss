'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const v=require('../src/world');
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
  assert.ok(winter.crops[0].growth<autumn.crops[0].growth);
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
