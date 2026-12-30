'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const v=require('../src/world');
const run=(w,n)=>{for(let i=0;i<n;i++)v.tick(w)};
const reload=(w,now)=>v.restore(JSON.parse(JSON.stringify(w)),now);
const local=(h,m=0,s=0,d=1)=>new Date(2028,5,d,h,m,s);
const seconds=w=>Math.round(v.time(w)*3600);
const shows=w=>w.events.filter(e=>e.icon==='fireworks');

test('sync is opt-in and speed changes only advance work while it is on',()=>{
  const w=reload(v.create(45),local(19));
  assert.equal(v.time(w),8);
  assert.equal(v.refreshClock(w,local(19)),false);
  run(w,90);
  assert.equal(v.time(w),9);
  const prior=w.events[0];
  w.speed=10;
  v.setClockMode(w,'local',local(15,34,58));
  run(w,2160);
  assert.equal(w.tick,2250);
  assert.equal(seconds(w),15*3600+34*60+58);
  assert.equal(v.day(w),1);
  assert.equal(prior.hour,undefined);
  v.setClockMode(w,'cycle',local(15,35,2));
  assert.equal(seconds(w),15*3600+35*60+2);
  assert.equal(w.speed,10);
  run(w,90);
  assert.equal(seconds(w),16*3600+35*60+2);
  assert.equal(v.time(reload(w,local(1))),v.time(w));
});

test('dusk, shelter, lantern rounds and morning use the same clock',()=>{
  const w=v.create(71);
  const person=w.actors.find(a=>a.role==='Farmer'),bird=w.actors.find(a=>a.kind==='Bluebird');
  w.actors=[person,bird];
  w.nextAttack=w.forecast=10000;
  v.setClockMode(w,'local',local(17,35,59));
  assert.equal(v.lampTime(w),false);
  v.refreshClock(w,local(17,36));
  assert.equal(v.lampTime(w),true);
  v.refreshClock(w,local(18,35,59));
  assert.equal(v.dark(w),false);
  v.refreshClock(w,local(18,36));
  assert.ok(v.dark(w));
  assert.equal(w.nextAttack,w.tick);
  const dusk=w.events[0];
  assert.equal(dusk.hour,18.6);
  assert.equal(dusk.day,1);
  w.nextAttack=10000;
  run(w,140);
  assert.equal(person.action,'Sleeping');
  assert.ok(bird.bed);
  v.refreshClock(w,local(5,35,59,2));
  assert.ok(v.dark(w));
  v.refreshClock(w,local(5,36,0,2));
  assert.equal(v.dark(w),false);
  assert.equal(v.lampTime(w),false);
  assert.equal(w.events[0].day,2);
  assert.equal(w.events[0].hour,5.6);
  assert.equal(v.refreshClock(w,local(5,36,0,2)),false);
  run(w,2);
  assert.ok(!person.inside&&!bird.bed);
  assert.equal(w.events.filter(e=>e.icon==='sky').length,2);
  assert.equal(dusk.day,1);
});

test('paused saves advance by local midnights without replaying work or rewriting history',()=>{
  const w=v.create(8);
  w.paused=true;
  v.setClockMode(w,'local',local(23,59,59));
  const night=w.events[0];
  const next=reload(w,local(0,0,0,2));
  assert.equal(v.time(next),0);
  assert.equal(v.day(next),2);
  assert.equal(next.tick,0);
  assert.equal(next.paused,true);
  const later=reload(next,local(12,0,0,5));
  assert.equal(v.day(later),5);
  assert.equal(v.season(later),'Summer');
  assert.equal(later.tick,0);
  assert.deepEqual(later.actors,w.actors);
  assert.deepEqual(later.events.find(e=>e.msg===night.msg),night);
  v.setSeasonMode(later,'south',local(12,0,0,5));
  assert.equal(v.season(later),'Winter');
  assert.equal(v.time(later),12);
  v.setClockMode(later,'cycle',local(12,0,0,5));
  assert.equal(v.season(later),'Winter');
  assert.equal(v.day(later),5);
});

test('shared clocks handle fractional time zones, spring forward and repeated hours',()=>{
  const w=v.create(9);
  assert.throws(()=>v.setClockMode(w,'unknown'),RangeError);
  assert.throws(()=>v.setClockMode(w,'local',new Date(),'Invalid/Zone'),RangeError);
  assert.ok(!w.localClock);
  v.setClockMode(w,'local',new Date('2028-03-12T06:59:59Z'),'America/New_York');
  assert.equal(seconds(w),2*3600-1);
  v.refreshClock(w,new Date('2028-03-12T07:00:00Z'));
  assert.equal(v.time(w),3);
  assert.equal(v.day(w),1);
  const other=v.create(10);
  v.setClockMode(other,'local',new Date('2028-11-05T05:59:59Z'),'America/New_York');
  const next=reload(other,new Date('2028-11-05T06:00:00Z'));
  assert.equal(v.time(next),1);
  assert.equal(v.day(next),1);
  assert.equal(next.localClock.burnSeconds,1);
  v.refreshClock(next,new Date('2028-11-06T05:00:00Z'));
  assert.equal(v.day(next),2);
  assert.equal(v.time(next),0);
  v.setClockMode(next,'local',new Date('2028-11-06T05:00:00Z'),'Asia/Kathmandu');
  assert.equal(v.time(next),10.75);
});

test('changing the time zone moves the sky without counting a midnight or consuming fuel',()=>{
  const w=v.create(11),now=new Date('2028-03-01T03:30:00Z');
  w.paused=true;
  v.setClockMode(w,'local',now,'UTC');
  v.setSeasonMode(w,'north',now);
  v.setTimeZone(w,'America/New_York',now);
  assert.equal(v.time(w),22.5);
  assert.equal(v.season(w),'Winter');
  assert.ok(v.dark(w));
  const dusk=w.events.find(e=>e.icon==='sky');
  v.setTimeZone(w,'Asia/Tokyo',now);
  assert.equal(v.time(w),12.5);
  assert.equal(v.season(w),'Spring');
  assert.ok(!v.dark(w));
  assert.equal(v.day(w),1);
  assert.equal(w.localClock.burnSeconds,0);
  assert.equal(w.tick,0);
  assert.equal(w.events[0].hour,12.5);
  assert.equal(dusk.hour,3.5);
  assert.equal(w.paused,true);
  const later=reload(w,new Date('2028-03-01T15:00:00Z'));
  assert.equal(v.day(later),2);
  assert.equal(v.time(later),0);
  assert.equal(later.timeZone,'Asia/Tokyo');
});

test('the saved region governs seasons independently and survives a sync toggle',()=>{
  const now=new Date('2028-06-01T03:59:59Z');
  const w=v.create(12);
  v.setTimeZone(w,'America/New_York',now);
  v.setSeasonMode(w,'north',now);
  assert.equal(v.time(w),8);
  assert.equal(v.season(w),'Spring');
  v.setClockMode(w,'local',now);
  assert.equal(seconds(w),86399);
  v.setClockMode(w,'cycle',now);
  const midnight=new Date('2028-06-01T04:00:00Z');
  const copy=reload(w,midnight);
  assert.equal(v.season(copy),'Summer');
  assert.equal(seconds(copy),86399);
  v.setClockMode(copy,'local',midnight);
  assert.equal(copy.localClock.zone,'America/New_York');
  assert.equal(v.time(copy),0);
  assert.equal(v.day(copy),1);
  v.setTimeZone(copy,null,midnight,'Asia/Kathmandu');
  assert.equal(copy.timeZone,undefined);
  assert.equal(copy.localClock.zone,'Asia/Kathmandu');
  assert.equal(v.time(copy),9.75);
  v.setTimeZone(copy,null,midnight);
  assert.equal(copy.localClock.zone,null);
  assert.equal(seconds(copy),midnight.getHours()*3600+midnight.getMinutes()*60);
});

test('invalid time zones leave the current settings and calendar intact',()=>{
  const w=v.create(13),now=new Date('2028-01-31T17:30:00Z');
  v.setTimeZone(w,'Australia/Adelaide',now);
  for(const mode of ['cycle','local']){
    v.setClockMode(w,mode,now);
    const prior=JSON.stringify(w);
    for(const zone of ['Mars/Moon','',123,'a'.repeat(101)]){
      assert.throws(()=>v.setTimeZone(w,zone,new Date('2028-02-03T04:30:00Z')),RangeError);
      assert.equal(JSON.stringify(w),prior);
    }
  }
});

test('lanterns keep the same fuel through speed changes, clock switches and reload',()=>{
  const w=v.create(12);
  const l=w.lighting.posts[0],duration=l.burnAt;
  run(w,90);
  v.setClockMode(w,'local',local(20));
  w.speed=10;
  run(w,1000);
  assert.equal(v.burnDuration(w,l),'1h 00m');
  const later=reload(w,local(3,0,0,2));
  const post=later.lighting.posts[0];
  assert.equal(v.burnDuration(later,post),'8h 00m');
  v.setClockMode(later,'cycle',local(3,0,0,2));
  assert.equal(post.burnAt-later.tick,duration-720);
  run(later,duration-720);
  assert.equal(post.lit,false);
  const morning=reload(w,local(7,0,0,2));
  assert.ok(morning.lighting.posts.every(p=>p.lit));
  const afternoon=reload(w,local(15,0,0,2));
  assert.ok(afternoon.lighting.posts.every(p=>!p.lit));
});

test('a synced save extends old wicks before accounting for time away',()=>{
  const w=v.create(12);
  v.setClockMode(w,'local',local(19));
  w.lighting.posts[0].burnAt=9*v.hour/v.step;
  const later=reload(w,local(7,0,0,2)),l=later.lighting.posts[0];
  assert.ok(l.lit);
  assert.equal(v.burnDuration(later,l),'12h 00m');
  assert.equal(l.burnAt,18*v.hour/v.step);
  v.refreshClock(later,local(13,0,0,2));
  assert.equal(l.lit,false);
});

test('a hundredth day starts one show at local midnight or after resuming the short cycle',()=>{
  for(const synced of [true,false]){
    const w=v.create(10);
    w.tick=98*2160;
    v.setClockMode(w,'local',local(23,59,59));
    w.speed=10;
    run(w,300);
    assert.equal(v.day(w),99);
    assert.equal(w.festival.shots.length,0);
    assert.equal(shows(w).length,0);
    const sites=w.festival.sites;
    w.speed=1;
    if(synced)v.refreshClock(w,local(0,0,0,2));
    else v.setClockMode(w,'cycle',local(23,59,59));
    v.tick(w);
    if(synced)assert.deepEqual(w.festival.sites,sites);
    assert.equal(v.day(w),100);
    assert.equal(w.festival.shots[0].launch,w.tick);
    assert.equal(shows(w).length,1);
    assert.equal(shows(w)[0].day,100);
    run(w,200);
    assert.equal(w.festival,undefined);
    assert.equal(shows(w).length,1);
  }
});

function atDawn(){
  const w=v.create(2);
  w.tick=1943; // one tick before 05:36 on day two
  w.actors=w.actors.filter(p=>p.group==='person');
  w.forecast=w.nextAttack=10000;
  for(const a of w.actors)Object.assign(a,{inside:true,x:w.houses[0].x,hunger:0,task:null,wait:0});
  return w;
}

test('residents sharing a cottage emerge one at a time, even across a saved morning',()=>{
  const w=atDawn(),h=w.houses[0];
  v.tick(w);
  const inside=v.cottageOccupants(w,h);
  assert.equal(inside.length,2);
  assert.ok(inside.every(a=>a.action==='Getting ready for the day'&&!a.move&&!v.sleeping(w,a)));
  const copy=reload(w);
  const departures=world=>{
    const ticks=[];
    for(let i=0;i<45;i++){
      const inside=world.actors.filter(p=>p.inside);
      v.tick(world);
      for(const p of inside)if(!p.inside)ticks.push(i+1);
    }
    return ticks;
  };
  const times=departures(w);
  assert.equal(times.length,2);
  assert.ok(times[0]>=11&&times[0]<=18);
  assert.ok(times[1]-times[0]>=11&&times[1]-times[0]<=18);
  assert.deepEqual(departures(copy),times);
});

test('a storm at synced sunrise preserves spaced departures on a locked morning',()=>{
  const w=atDawn();
  w.actors=w.actors.slice(0,2);w.weather='Storm';
  w.houses[1].build=10;w.actors[1].x=w.houses[1].x;
  const sunrise=local(5,36);
  v.setClockMode(w,'local',local(5,35,59));
  v.refreshClock(w,sunrise);v.setTimeLock(w,true,sunrise);
  run(w,55);
  assert.ok(w.actors.every(a=>a.inside));
  w.weather='Clear';v.tick(w);
  assert.equal(w.actors.filter(a=>a.inside).length,1);
  run(w,20);
  assert.ok(w.actors.every(a=>!a.inside));
  assert.equal(v.time(w),5.6);
});

test('rescue, an unsafe home and a visitor order bypass morning preparations',()=>{
  const w=atDawn();
  const a=v.joinVillage(w,'Mallow');
  delete a.travel;Object.assign(a,{x:w.houses[0].x,inside:true});
  v.selectDuty(w,a,'guard');
  v.tick(w);
  assert.ok(!a.inside&&!a.morningDelay);
  const [helper,other,patient]=w.actors;
  assert.ok(helper.inside&&helper.morningDelay);
  Object.assign(patient,{x:helper.x+35,life:0,down:w.tick+990,inside:false,task:null});
  v.tick(w);
  assert.equal(helper.task?.job,'rescue');
  assert.ok(!helper.inside);
  assert.ok(other.inside);
  w.houses[0].build=0;
  v.tick(w);
  assert.ok(!other.inside&&!other.morningDelay);
});
