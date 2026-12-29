'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const v=require('../src/world');
const {weatherTick,forecast}=require('../src/weather');

function valley(){
  const w=v.create(11);
  v.setTimeLock(w,true);
  w.actors=[];w.nextRoofStrike=10000;w.forecast=10000;
  return w;
}
function sweep(w,dir=1){
  w.weather='Storm';w.severe=true;
  w.tornado={id:w.next++,start:w.tick,dir,duration:216,peak:92};
}
function run(w,ticks){
  for(let i=0;i<ticks;i++)v.tick(w);
}

test('wind and thunderstorms without a funnel never rip off shingles, including old gust saves',()=>{
  const w=valley(),h=w.houses[0];
  h.health=5;w.nextGust=1;
  v.restore(w);
  assert.equal(w.nextGust,undefined);
  for(const weather of ['Wind','Storm']){
    w.weather=weather;
    for(let i=0;i<1500;i++){w.tick++;weatherTick(w)}
    assert.equal(h.health,5);
    assert.ok(!h.tiles&&!w.tornado);
  }
});

test('the forecast rolls real hailstorms, blizzards and tornadoes entering from either edge',()=>{
  const w=valley(),seen=new Set(),directions=new Set();
  for(let i=0;i<450;i++){
    w.tick+=2000;w.realSeason=i<300?'Spring':'Winter';
    forecast(w);
    seen.add(v.weatherName(w));
    if(w.realSeason==='Winter')assert.ok(!w.tornado&&w.weather!=='Storm');
    if(!w.tornado)continue;
    const storm=w.tornado;
    assert.ok(w.severe&&w.weather==='Storm');
    assert.ok(w.forecast>w.tick+storm.duration);
    assert.equal(v.tornadoAt(storm,w.tick).x,-storm.dir*v.entry);
    directions.add(storm.dir);
  }
  assert.deepEqual(directions,new Set([1,-1]));
  for(const label of ['Wind','Storm','Hailstorm','Tornado','Blizzard','Snow'])assert.ok(seen.has(label));
});

test('a passing funnel hits each crossed roof once and spends a single brace to halve damage',()=>{
  for(const dir of [1,-1])for(const armor of [0,3]){
    const w=valley();
    sweep(w,dir);
    for(const h of w.houses)Object.assign(h,{build:10,armor});
    const near=w.houses[dir===1?0:1],far=w.houses[dir===1?5:4];
    const contact=Math.ceil((v.entry+near.x*dir)/5);
    run(w,contact-1);
    assert.equal(near.health,100);
    run(w,1);
    const force=Math.round(v.tornadoAt(w.tornado,w.tick).power);
    assert.equal(near.health,100-(armor?force/2:force));
    assert.equal(near.armor,armor?2:0);
    assert.ok(near.tiles);
    assert.ok(w.fx.some(f=>f.type==='shingles'&&f.dir===dir));
    const left=near.health;
    run(w,216-contact);
    assert.equal(near.health,left);
    assert.equal(far.health,100);
    assert.equal(w.tornado,undefined);
    assert.equal(v.weatherName(w),'Hailstorm');
    assert.equal(w.events.filter(e=>e.msg.includes('lifted back')).length,1);
  }
});

test('a locked sky and reload preserve the track, destruction, cooldown and exact tick of impact',()=>{
  const w=valley();
  sweep(w);
  w.tornado.peak=112;
  const [west,east]=w.houses;
  Object.assign(east,{build:10,nextWeatherHit:600});
  run(w,105);
  const copy=v.restore(JSON.parse(JSON.stringify(w)));
  run(w,3);run(copy,3);
  assert.equal(west.burnedAt,108);
  assert.equal(west.health,0);
  assert.ok(west.collapsed&&!west.lantern);
  assert.ok(w.events.some(e=>e.msg==='A tornado destroyed cottage 1.'));
  run(w,110);run(copy,110);
  assert.equal(east.health,100);
  assert.equal(v.time(w),8);
  assert.deepEqual(copy,w);
});

test('a roof gets a full minute of protection after a tornado and winter ends a live track',()=>{
  const w=valley(),h=w.houses[0];
  sweep(w);
  run(w,108);
  assert.equal(h.health,8);
  assert.equal(h.nextWeatherHit,708);
  for(const contact of [707,708]){
    w.tick=contact-1;
    w.tornado.start=contact-108;
    weatherTick(w);
    w.tick++;weatherTick(w);
    assert.equal(h.health,contact===707?8:0);
  }
  v.setSeasonMode(w,'north',new Date(2026,0,1));
  assert.equal(v.weatherName(w),'Snow');
  assert.ok(!w.tornado&&!w.severe);
});
