'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {rates,pace,interpolate,mealMeter,visitorScore,visitorCaption,placeNames}=require('../src/frames');
const sim=require('../src/world');
const backup=require('../src/backup');

test('residents and visitors fade through a door without changing shelter or replaying entry on load',()=>{
  for(const remote of [false,true]){
    const w=sim.create(7),h=w.houses[0],a=remote?sim.joinVillage(w,'Reed'):w.actors[0];
    a.x=h.x+2;
    const p={},frame=(tick,t=0)=>interpolate(p,a,tick,t,remote,w.houses).door;
    assert.equal(frame(1),undefined);
    a.inside=true;
    const copy=structuredClone(a);
    assert.equal(frame(2).opacity,1);
    assert.equal(frame(4).open,1);
    assert.ok(frame(5).opacity>0&&p.door.opacity<1);
    assert.equal(frame(7).opacity,0);
    assert.equal(frame(10),undefined);
    assert.deepEqual(a,copy);
    assert.equal(interpolate({},a,10,1,remote,w.houses).door,undefined);
    a.inside=false;a.x+=3;
    assert.equal(frame(11).opacity,0);
    assert.equal(p.door.x,h.x);
    assert.ok(frame(12,.5).opacity>0&&p.door.opacity<1);
    assert.equal(frame(15).opacity,1);
    assert.ok(frame(18).open<1);
    assert.equal(frame(19),undefined);
  }
});

test('turning around mid-crossing keeps the current pose and a collapse removes the doorway',()=>{
  const w=sim.create(3),h=w.houses[0],a=w.actors[0],p={};
  const frame=t=>interpolate(p,a,t,.5,false,w.houses).door;
  a.x=h.x;frame(0);
  a.inside=true;frame(1);
  const opacity=frame(3).opacity;
  a.inside=false;
  assert.equal(frame(4).opacity,opacity);
  assert.equal(p.door.open,1);
  h.build=0;
  assert.equal(frame(5),undefined);
});

test('the hunger marker reports the meal average and walking loss independently of current hunger',()=>{
  assert.match(mealMeter({hunger:94}).text,/50% · Balanced · No meal penalty/);
  for(const [mealHungerAvg,label] of [[26.71,'Overfed'],[73.29,'Underfed']]){
    const {average,text}=mealMeter({mealHungerAvg,hunger:50});
    assert.equal(average,Math.round(mealHungerAvg*10)/10);
    assert.ok(text.includes(label+' · Walks 23.3% slower'));
  }
});

test('frame limits follow browser refresh and keep fractional time across rounded timestamps',()=>{
  assert.ok(rates.includes(60));
  assert.equal(rates.at(-1),0);
  for(const hz of [30,60,75,90,120,144,165,240,360]){
    for(const cap of rates){
      const due=pace(cap);
      let frames=0;
      for(let i=0;i<hz*10;i++)if(due(Math.round(1000*i/hz)))frames++;
      const expected=Math.min(hz,cap||hz)*10;
      assert.ok(Math.abs(frames-expected)<=1,hz+' Hz at '+cap+' FPS drew '+frames+' frames');
    }
  }
});

test('a stall discards obsolete frames and a new limit takes effect immediately',()=>{
  const due=pace(15);
  assert.ok(due(100));
  assert.ok(!due(115));
  assert.ok(due(2090));
  assert.ok(!due(2095));
  assert.ok(due(2157));
  const unlimited=pace(0);
  assert.ok(unlimited(2157)&&unlimited(2158));
  assert.ok(pace(60)(2159));
});

test('name anchors move each frame, rise before contact and settle smoothly when people part',()=>{
  for(const fps of [15,60,120]){
    const a={x:200,y:180,half:50,h:22},b={...a,x:330};
    const advance=x=>{b.x=x;placeNames([a,b],600,1/fps)};
    advance(330);
    assert.equal(b.top,180);
    advance(314.25);
    assert.equal(b.left,314.25);
    assert.ok(b.top<180&&b.top>152);
    advance(299.5);
    assert.equal(b.top,152);
    advance(346);
    assert.ok(b.top>152&&b.top<180);
    for(let i=0;i<fps;i++)advance(346+i*.25);
    assert.equal(b.top,180);
    assert.equal(a.top,180);
  }
});

test('visitor scores use time since login and ordinary rest, independent of the sky and playback rate',()=>{
  const w=sim.create(11,{visitorsOnly:true});
  w.tick=8400;w.speed=10;
  const a=sim.joinVillage(w,'Mara');
  assert.deepEqual(visitorScore(w,a),{health:10,hunger:0,exhaustion:0,minutes:0,efficiency:0,trend:''});
  w.tick+=899;
  assert.equal(visitorScore(w,a).minutes,1);
  w.tick++;
  Object.assign(a,{dutyTicks:300,life:7.26,hunger:99.99,bedWalk:{unassisted:sim.restMax/4}});
  const score={health:7.3,hunger:99,exhaustion:75,minutes:2,efficiency:33,trend:'falling'};
  assert.deepEqual(visitorScore(w,a),score);
  sim.setPaused(w,true);
  sim.tick(w);
  assert.deepEqual(visitorScore(w,a),{...score,trend:''});
  a.life=.014;
  assert.equal(visitorScore(w,a).health,.1);
  a.life=0;
  assert.equal(visitorScore(w,a).health,0);
  sim.leaveVillage(w,a);
  const next=sim.joinVillage(w,'Mara');
  assert.equal(visitorScore(w,next).minutes,0);
  assert.equal(next.dutyTicks,0);
  delete next.dutyTicks;
  const restored=sim.restore(JSON.parse(JSON.stringify(w)));
  assert.equal(restored.actors.find(p=>p.agent).dutyTicks,0);
});

test('efficiency follows the last credited tick even when the rounded score stays the same',()=>{
  const w=sim.create(11,{visitorsOnly:true});
  const a=sim.joinVillage(w,'Mara');
  delete a.travel;
  a.x=w.crops[0].x;
  w.tick=900;
  assert.equal(visitorScore(w,a).trend,''); // Still at zero.
  a.dutyTicks=300;
  assert.equal(visitorScore(w,a).trend,'falling');
  assert.ok(sim.selectDuty(w,a,'harvest'));
  sim.tick(w);
  assert.equal(visitorScore(w,a).efficiency,33);
  assert.equal(visitorScore(w,a).trend,'rising');
  for(let i=0;i<200&&!a.completedCycles.harvest;i++)sim.tick(w);
  assert.equal(a.completedCycles.harvest,1);
  assert.equal(visitorScore(w,a).trend,'rising'); // The handoff counted.
  sim.tick(w);
  assert.equal(visitorScore(w,a).trend,'falling');
});

test('only a genuinely flat score hides the arrow near 0% and 100%',()=>{
  const w={tick:1000};
  const a={joined:0,dutyTicks:1,lastDutyTick:1};
  assert.equal(visitorScore(w,a).efficiency,0);
  assert.equal(visitorScore(w,a).trend,'falling');
  a.dutyTicks=999;a.lastDutyTick=w.tick;
  assert.equal(visitorScore(w,a).efficiency,100);
  assert.equal(visitorScore(w,a).trend,'rising');
  a.dutyTicks=1000;
  assert.equal(visitorScore(w,a).trend,'');
});

test('a visitor keeps the duty reason in the same bubble while speaking',()=>{
  const reason='We need iron.',speech='I’ll take the west tunnel.';
  const visitor={agent:true,action:'Heading to the west tunnel',order:{duty:'mine',reason,progressRequested:true,clientWaiting:true}};
  const header={duty:'Mine iron',activity:visitor.action,progressRequested:true,clientWaiting:true,waitReason:undefined};
  assert.deepEqual(visitorCaption(visitor),{...header,reason,speech:undefined});
  visitor.speech=speech;
  assert.deepEqual(visitorCaption(visitor),{...header,reason,speech});
  visitor.order.clientWaiting=false;
  visitor.order.waitReason='Kit sent a message.';
  header.clientWaiting=false;
  header.waitReason='Kit sent a message.';
  assert.deepEqual(visitorCaption(visitor),{...header,reason,speech});
  visitor.speech=reason;
  assert.deepEqual(visitorCaption(visitor),{...header,reason,speech:reason});
  delete visitor.speech;
  assert.deepEqual(visitorCaption(visitor),{...header,reason,speech:undefined});
});

test('the duty and live activity are visible even without a reason or speech',()=>{
  const visitor={agent:true,action:'Climbing down the ladder',order:{duty:'mine'}};
  for(const duty of Object.keys(sim.dutyJobs)){
    const caption=visitorCaption({...visitor,order:{duty}});
    assert.ok(caption.duty&&!caption.duty.includes('_'),duty);
  }
  assert.equal(visitorCaption(visitor).duty,'Mine iron');
  assert.equal(visitorCaption(visitor).activity,visitor.action);
  visitor.action='Hauling ore to the ladder';
  assert.equal(visitorCaption(visitor).activity,visitor.action);
  assert.equal(visitorCaption({...visitor,agent:false}),undefined);
});

test('a queued order can change while the visitor speaks and delivers earlier work',()=>{
  const speech='Meet me at the bridge.';
  const activity='Delivering wheat';
  const visitor={agent:true,speech,action:activity,cargo:{duty:'harvest'},order:{duty:'repair',reason:'Repair the roof.',progressRequested:false}};
  visitor.order.clientWaiting=false;
  assert.deepEqual(visitorCaption(visitor),{duty:'Repair a cottage',activity,speech,reason:'Repair the roof.',progressRequested:false,clientWaiting:false,waitReason:undefined});
  visitor.order.progressRequested=true;
  assert.equal(visitorCaption(visitor).progressRequested,true);
  visitor.order.duty='guard';
  assert.equal(visitorCaption(visitor).duty,'Guard the village');
  delete visitor.order;
  assert.equal(visitorCaption(visitor).duty,'Idle');
  assert.equal(visitorCaption(visitor).progressRequested,undefined);
  assert.equal(visitorCaption(visitor).clientWaiting,undefined);
  delete visitor.speech;
  assert.equal(visitorCaption(visitor),undefined);
});

test('only speech opens a bubble over a cottage or downed visitor',()=>{
  for(const state of [{inside:true},{down:12}]){
    const visitor={...state,agent:true,action:'Resting',order:{duty:'sleep',reason:'Rest before dusk.'}};
    assert.equal(visitorCaption(visitor),undefined);
    visitor.speech='Is anyone nearby?';
    assert.deepEqual(visitorCaption(visitor),{duty:'Sleep',activity:'Resting',speech:visitor.speech,reason:undefined,progressRequested:undefined,clientWaiting:undefined,waitReason:undefined});
  }
  assert.equal(visitorCaption({speech:'Hello'}),undefined);
});

test('visitor speech and names stay apart at both window edges',()=>{
  for(const x of [1,479]){
    const names=[{x,y:280,half:72,h:22},{x,y:270,half:116,h:63},{x,y:253,half:81,h:22}];
    placeNames(names,480,1/60);
    for(const [i,n] of names.entries()){
      assert.ok(n.left-n.half>=8&&n.left+n.half<=472);
      if(i)assert.ok(n.top<=names[i-1].top-names[i-1].h-5);
    }
  }
});

test('valid frame limits travel in backups, including uncapped and old saves',()=>{
  const w=sim.create(72);
  for(const fpsLimit of [undefined,null,'60',-1,12,90.5,999,...rates]){
    const file=backup.write(w,{fpsLimit});
    const {world,settings}=backup.read(file,sim);
    assert.deepEqual(settings,rates.includes(fpsLimit)?{fpsLimit}:{});
    assert.equal(world.fpsLimit,undefined);
  }
});
