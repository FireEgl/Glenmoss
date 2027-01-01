'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const v=require('../src/world');
const {unassistedRest,restGain,yearTicks}=require('../src/work');
const monster=require('./monster');
const run=(w,n)=>{for(let i=0;i<n;i++)v.tick(w)};

function quiet(){
  const w=v.create(7);
  w.actors=w.actors.filter(a=>a.role);
  w.forecast=w.nextAttack=w.mine.next=w.family.nextCourt=1e6;
  w.food=10;
  v.setTimeLock(w,true);
  return w;
}

for(const agent of [false,true]){
  test((agent?'a visitor':'a resident')+' heals twice as fast inside a cottage as on the walk to bed',()=>{
    const w=quiet(),p=agent?v.joinVillage(w,'Linden'):w.actors[0];
    w.actors=[p];delete p.travel;
    Object.assign(p,{x:270,rest:100,hunger:0,life:2});
    run(w,100);
    assert.ok(!p.inside&&p.move);
    assert.ok(Math.abs(p.life-2.7)<1e-9);
    p.x=w.houses[0].x;
    run(w,100);
    assert.ok(p.inside);
    assert.ok(Math.abs(p.life-4.1)<1e-9);
    run(w,422);
    assert.equal(p.life,10);
  });
}

test('healing continues past 95% hunger, stops at starvation and resumes with supper',()=>{
  const w=quiet(),p=v.joinVillage(w,'Linden');
  w.actors=[p];delete p.travel;
  Object.assign(p,{x:w.houses[0].x,life:4,hunger:95,rest:500});
  run(w,10);
  assert.ok(p.inside);
  assert.ok(Math.abs(p.life-4.14)<1e-9);
  p.hunger=99.99;
  const before=p.life;
  run(w,30);
  assert.equal(p.life,before);
  v.tick(w);
  assert.ok(Math.abs(p.life-(before-.1))<1e-9);
  run(w,16);
  v.selectDuty(w,p,'eat_supper');
  run(w,14); // Supper finishes just as the next hit would be due.
  assert.equal(p.hunger,0);
  assert.ok(Math.abs(p.life-(before-.1+.014))<1e-9);
  assert.equal(p.starvationTicks,0);
  p.hunger=100;
  const after=p.life;
  run(w,29);
  assert.equal(p.life,after);
  v.tick(w);
  assert.ok(Math.abs(p.life-(after-.1))<1e-9);
});

for(const agent of [false,true]){
  test((agent?'a visitor':'a resident')+' loses 0.1 HP per three seconds of starvation and collapses only at zero',()=>{
    const w=quiet(),p=agent?v.joinVillage(w,'Rowan'):w.actors[0];
    w.actors=[p];w.food=0;delete p.travel;
    Object.assign(p,{x:100,hunger:100,wait:400,life:10});
    delete p.starvationTicks; // Older save at the threshold.
    v.restore(w);
    run(w,29);
    assert.equal(p.life,10);
    const copy=v.restore(JSON.parse(JSON.stringify(w)));
    for(const world of [w,copy]){
      const a=world.actors[0];
      v.tick(world);
      assert.equal(a.life,9.9);
      run(world,2969);
      assert.equal(a.life,.1);
      assert.ok(!a.down);
      assert.equal(world.stats.injuries,0);
      v.tick(world);
      assert.equal(a.life,0);
      assert.equal(a.downCause,'hunger');
      assert.equal(a.down,v.woundTicks);
      assert.equal(world.stats.injuries,1);
      assert.equal(v.dailySummary(world).villagers.find(r=>r.id===a.id).healthLost,10);
      v.tick(world);
      assert.equal(a.down,v.woundTicks-1);
    }
  });
}

test('residents eat and nap independently in locked daylight, including retirement and childhood',()=>{
  for(const age of [8,29,73]){
    const w=quiet(),a=w.actors[0];
    w.actors=[a];
    a.age=age;a.birthday=-age*yearTicks;a.lifespan=95;
    if(age===73)a.retiredAt=0;
    a.x=w.houses[0].x;a.hunger=80;a.rest=v.restMax;
    run(w,20);
    assert.equal(w.food+Number(a.ration),9);
    assert.ok(a.hunger<2&&!a.down);
    a.rest=100;
    // Children can be back outside playing by the time the adults finish
    // eating. Count the walk home separately from actual sleep.
    for(let i=0;i<30&&!(a.napping&&a.inside);i++)v.tick(w);
    assert.ok(a.inside&&a.napping);
    const onArrival=a.rest;
    run(w,10);
    assert.equal(a.rest,onArrival+20);
    run(w,680);
    assert.ok(!a.napping&&!a.down&&a.rest>1400);
  }
});

test('a long alarm lets a tired resident sleep behind intact walls in daylight or at night',()=>{
  for(const seconds of [0,12*3600]){
    const w=quiet(),p=w.actors[0],foe=monster(w),home=w.houses[0];
    w.timeLock.seconds=seconds;
    w.actors=[p,foe];p.x=home.x;foe.x=p.x+35;
    p.rest=v.restMax*.15+v.restLoss;p.hunger=0;
    v.tick(w);
    assert.ok(p.inside&&p.fear&&!p.napping);
    assert.match(p.action,/Hiding from/);
    v.tick(w);
    assert.equal(p.action,'Sleeping');
    assert.equal(p.rest,v.restMax*.15+restGain);
    const copy=v.restore(JSON.parse(JSON.stringify(w)));
    for(const world of [w,copy]){
      const sleeper=world.actors[0];
      run(world,400);
      assert.ok(sleeper.inside&&sleeper.fear&&sleeper.napping&&!sleeper.down);
      assert.equal(sleeper.rest,v.restMax*.15+401*restGain);
      assert.ok(sleeper.hunger>0);
      run(world,211);
      assert.equal(sleeper.rest,v.restMax);
      assert.ok(sleeper.inside&&sleeper.fear&&!sleeper.napping);
    }
    assert.deepEqual(copy,w);
  }
});

test('a shelter nap stops on a breach or fire and resumes only inside another safe cottage',()=>{
  for(const damage of [{health:5},{fire:50}]){
    const w=quiet(),p=w.actors[0],foe=monster(w),[first,second]=w.houses;
    second.build=10;
    w.actors=[p,foe];p.x=first.x;foe.x=p.x-30;p.rest=100;
    v.tick(w);
    assert.ok(p.napping&&p.inside&&p.fear);
    Object.assign(first,damage);
    v.tick(w);
    assert.ok(!p.inside&&p.move&&p.x>first.x);
    assert.equal(p.goal,second.x);
    assert.equal(p.rest,100+restGain-v.restLoss);
    for(let i=0;i<150&&!p.inside;i++)v.tick(w);
    assert.ok(p.inside&&!p.down&&Math.abs(p.x-second.x)<=3);
    const rest=p.rest;
    v.tick(w);
    assert.equal(p.rest,rest+restGain);
  }
});

test('a tired resident at the mill can finish supper before taking an outdoor nap',()=>{
  const w=quiet(),p=w.actors[0];
  w.actors=[p];w.houses[0].build=0;
  p.x=218;p.rest=60;p.hunger=98;
  run(w,16);
  assert.equal(w.food,9);
  assert.ok(p.hunger<1&&!p.down&&p.camping);
  run(w,60);
  assert.ok(p.rest>150&&!p.down);
});

test('old residents receive a full rest bar once and a mid-nap reload preserves their energy',()=>{
  const w=quiet(),a=w.actors[0];
  delete a.rest;
  v.restore(w);
  assert.equal(a.rest,v.restMax);
  a.x=w.houses[0].x;a.rest=45;
  run(w,5);
  const copy=v.restore(JSON.parse(JSON.stringify(w)));
  assert.equal(copy.actors[0].rest,55);
  run(w,100);run(copy,100);
  assert.deepEqual(copy,w);
});

test('an older miner saves enough energy to come back from a deep drive',()=>{
  const w=quiet(),p=w.actors[0];
  w.actors=[p];w.mine.next=0;w.mine.ore=0;
  // The trip and meal would fit at today's pace. A birthday during the
  // shift will slow the miner down for the walk back.
  p.age=73;p.birthday=360-74*yearTicks;p.x=0;p.rest=1028*v.restLoss;p.hunger=10;
  for(const d of w.mine.drives.slice(0,-1))d.loads=1;
  v.tick(w);
  assert.notEqual(p.task?.job,'mine');
  p.rest=v.restMax;p.task=null;p.wait=0;
  v.tick(w);
  assert.equal(p.task?.job,'mine');
  assert.equal(p.task.index,w.mine.drives.length-1);
});

test('a tired ranger puts the hunt on hold, wakes for danger and returns to the same kill',()=>{
  const w=quiet(),r=w.actors[2],home=w.houses[0];
  w.actors=[r];w.food=7;w.timeLock.seconds=0;
  v.setSeasonMode(w,'north',new Date('2030-01-01T00:00:00Z'));
  // Before ground pickups the only record of this kill was the task.
  delete w.meat;
  const meat={job:'collect',x:405,label:'Gathering meat',amount:2,work:4};
  Object.assign(r,{x:home.x+20,hunger:0,rest:v.restMax/4,task:meat});
  v.restore(w);
  assert.deepEqual(w.meat,[{id:meat.id,x:meat.x,amount:2,t:w.tick}]);
  v.tick(w);
  assert.equal(r.action,'Heading home to sleep');
  assert.equal(r.goal,home.x);
  run(w,20);
  assert.ok(r.inside&&r.napping);
  assert.equal(r.task,meat);
  assert.equal(meat.work,4);
  const foe=monster(w);
  foe.x=r.x+70;w.actors.push(foe);
  v.tick(w);
  assert.equal(r.action,'Defending the village');
  assert.equal(r.shot,w.tick);
  assert.ok(!r.inside);
  w.actors=[r];w.arrows=[];
  v.tick(w);
  assert.ok(r.inside&&r.napping);
  assert.equal(w.food,7);
  const copy=v.restore(JSON.parse(JSON.stringify(w)));
  for(const world of [w,copy]){
    const guard=world.actors[0];
    for(let i=0;i<1600&&!guard.load;i++)v.tick(world);
    assert.equal(guard.load,'meat');
    assert.ok(!world.meat.some(drop=>drop.id===meat.id));
    assert.ok(Math.abs(guard.x-meat.x)<=3);
    assert.ok(guard.ration);
    assert.equal(world.food,6);
    for(let i=0;i<600&&guard.load;i++)v.tick(world);
    assert.equal(world.food,8);
    assert.ok(!guard.down);
  }
  assert.deepEqual(copy,w);
});

test('a ranger diverted across the valley brings meat to the nearest safe bed before sleeping',()=>{
  const w=quiet(),r=w.actors[2],near=w.houses[1];
  w.actors=[r];near.build=10;
  Object.assign(r,{x:near.x+60,rest:v.restMax/4,hunger:0,load:'meat',cargo:{amount:4,grain:0},
    task:{job:'deliver',x:w.houses[0].x,label:'Bringing meat home'}});
  v.tick(w);
  assert.equal(r.goal,near.x);
  assert.equal(w.food,10);
  assert.equal(r.load,'meat');
  run(w,40);
  assert.ok(r.inside&&r.napping&&!r.cargo);
  assert.ok(Math.abs(r.x-near.x)<=3);
  assert.equal(w.food,14);
  run(w,100);
  assert.equal(w.food,14);
});

for(const visitor of [false,true]){
  const who=visitor?'a visitor':'a resident';
  function journey(){
    const w=quiet(),p=visitor?v.joinVillage(w,'Nim'):w.actors[0];
    w.actors=[p];delete p.travel;
    p.x=w.houses[0].x+140;p.rest=v.restLoss*2;p.hunger=0;
    return {w,p};
  }
  test(who+' gets exactly enough stamina to reach bed, including after a reload',()=>{
    const {w,p}=journey();
    run(w,15);
    assert.ok(p.move&&!p.down&&!p.inside);
    assert.ok(p.rest>0&&p.rest<v.restMax/10);
    assert.equal(unassistedRest(p),0);
    const copy=v.restore(JSON.parse(JSON.stringify(w)));
    for(const world of [w,copy]){
      const a=world.actors[0],door=world.houses[0].x;
      const remaining=Math.round(a.rest/v.restLoss),start=world.tick;
      for(let i=0;i<120&&!a.inside;i++){
        const x=a.x,energy=a.rest;
        v.tick(world);
        assert.ok(!a.down&&Math.abs(a.x-x)<=2.21);
        if(!a.inside)assert.ok(a.rest>0&&Math.abs(energy-a.rest-v.restLoss)<1e-8);
      }
      assert.ok(a.inside&&Math.abs(a.x-door)<=3);
      assert.equal(world.tick-start,remaining);
      assert.equal(a.rest,restGain);
      assert.equal(world.stats.injuries,0);
    }
    assert.deepEqual(copy,w);
  });

  test(who+' takes starvation damage on the way to bed and can reach the door alive',()=>{
    const {w,p}=journey();
    p.hunger=99.99;
    run(w,20);
    assert.equal(p.hunger,100);
    assert.ok(!p.down&&p.move);
    for(let i=0;i<100&&!p.down&&!p.inside;i++)v.tick(w);
    assert.ok(Math.abs(p.x-w.houses[0].x)<=3);
    assert.ok(p.inside&&!p.down&&p.life<10);
    if(visitor){
      assert.equal(p.hunger,100);
      assert.equal(w.food,10);
    }else{
      assert.equal(p.hunger,0);
      assert.equal(w.food,9);
    }
  });

  test(who+' loses protection if the last safe cottage is breached, unfinished or burning',()=>{
    for(const damage of [{health:5},{build:9},{fire:50}]){
      const {w,p}=journey();
      run(w,4);
      assert.ok(!p.down&&p.rest>0);
      Object.assign(w.houses[0],damage);
      v.tick(w);
      assert.equal(p.downCause,'exhaustion');
    }
  });
}

test('a slower visitor can reroute to another intact cottage without gaining visible rest',()=>{
  const w=quiet(),a=v.joinVillage(w,'Ashby'),[first,second]=w.houses;
  delete a.travel;w.actors=[a];
  Object.assign(a,{x:first.x-45,age:69,birthday:10-70*yearTicks,lifespan:90,rest:v.restLoss});
  run(w,4);
  const short=a.rest;
  first.fire=30;second.build=10;
  v.tick(w);
  assert.equal(a.goal,second.x);
  assert.ok(a.rest>short);
  assert.equal(unassistedRest(a),0);
  const left=Math.round(a.rest/v.restLoss);
  run(w,left-1);
  assert.ok(!a.down&&!a.inside&&a.age>69);
  assert.equal(a.rest,v.restLoss);
  assert.equal(unassistedRest(a),0);
  v.tick(w);
  assert.ok(a.inside&&Math.abs(a.x-second.x)<=3);
  assert.equal(unassistedRest(a),restGain);
});

test('a visitor cannot bank extra stamina by changing duties or lose existing energy',()=>{
  const w=quiet(),a=v.joinVillage(w,'Briar');
  w.actors=[a];delete a.travel;a.x=400;
  for(const initial of [v.restMax,30]){
    const before=a.x;
    a.rest=initial;
    assert.ok(v.selectDuty(w,a,'sleep'));
    v.tick(w);
    assert.ok(a.x<before);
    if(initial===v.restMax)assert.equal(a.rest,initial-v.restLoss);
    else assert.ok(a.rest>initial);
    v.selectDuty(w,a,'guard');
    assert.equal(a.rest,initial-v.restLoss);
  }
});

test('answering an alarm ends the protected walk even when the ranger was already napping',()=>{
  const w=quiet(),r=w.actors[2],foe=monster(w);
  w.actors=[r];r.rest=v.restLoss;r.x=50;
  v.tick(w);
  assert.ok(!r.down&&r.napping&&r.move);
  foe.x=120;w.actors.push(foe);
  v.tick(w);
  assert.equal(r.downCause,'exhaustion');
});

for(const cause of ['hunger','exhaustion'])for(const agent of [false,true]){
  test((agent?'a visitor':'a resident')+' down from '+cause+' can receive hands-on aid',()=>{
    const w=quiet(),[resident,helper]=w.actors;
    const p=agent?v.joinVillage(w,'Nim'):resident;
    w.actors=[p];p.x=50;delete p.travel;
    // A patrol or arrival at a cottage is not a trip to bed.
    if(agent)v.selectDuty(w,p,'guard');
    else p.travel=w.houses[0].x;
    if(cause==='hunger'){w.food=0;p.hunger=100;p.life=.1}
    else p.rest=v.restLoss;
    run(w,cause==='hunger'?30:1);
    assert.equal(p.downCause,cause);
    assert.equal(p.down,v.woundTicks);
    assert.ok(!p.move&&!p.inside&&!p.task);
    const x=p.x;
    w.food=5;
    run(w,80);
    assert.equal(p.x,x);
    assert.equal(p.down,v.woundTicks-80);
    helper.x=x+14;helper.ration=true;w.actors.push(helper);
    run(w,v.aidTicks-1);
    assert.ok(p.down&&helper.ration);
    v.tick(w);
    assert.equal(p.down,0);
    assert.equal(helper.ration,false);
    assert.equal(w.food,5);
    assert.ok(!p.downCause&&p.life>0&&p.hunger<100&&p.rest>0);
    assert.equal(w.stats.rescues,1);
    assert.ok(helper.story.entries[0].msg.includes(cause));
    if(cause==='exhaustion')assert.equal(p.life,10);
  });
}

for(const agent of [false,true]){
  const who=agent?'a visitor':'a resident';
  test(who+' recovers a quarter bar in 18 seconds without aid or sleep credit',()=>{
    const w=quiet(),p=agent?v.joinVillage(w,'Linden'):w.actors[0];
    w.actors=[p];delete p.travel;
    Object.assign(p,{rest:0,hunger:20,life:7,x:100});
    if(agent)v.selectDuty(w,p,'harvest');
    v.tick(w);
    assert.equal(p.down,990);
    assert.equal(p.life,7);
    run(w,90);
    assert.equal(p.rest,v.restMax/8);
    assert.equal(p.hunger,23);
    assert.equal(p.down,900);
    const copy=v.restore(JSON.parse(JSON.stringify(w)));
    for(const world of [w,copy]){
      const a=world.actors[0];
      run(world,89);
      assert.ok(a.down&&!a.move);
      assert.equal(a.x,100);
      v.tick(world);
      assert.equal(a.down,0);
      assert.equal(a.downCause,undefined);
      assert.equal(a.rest,v.restMax/4);
      assert.equal(a.life,7);
      assert.equal(a.hunger,26);
      assert.equal(world.stats.rescues,0);
      assert.equal(a.story.rescues,0);
      if(agent){
        assert.deepEqual(a.completedCycles,{});
        assert.equal(a.order?.duty,'harvest');
      }
    }
  });

  test(who+' can be wounded by a monster while sleeping off exhaustion',()=>{
    const w=quiet(),p=agent?v.joinVillage(w,'Briar'):w.actors[0],m=monster(w);
    w.actors=[p];delete p.travel;
    Object.assign(p,{x:0,rest:0,hunger:0,life:7});
    run(w,80);
    m.x=4;m.cd=0;w.actors.push(m);
    v.tick(w);
    assert.equal(p.life,3);
    assert.equal(p.rest,0);
    assert.equal(p.down,910);
    assert.equal(p.downCause,'exhaustion');
    assert.equal(p.x,0);
    for(let i=0;i<30&&p.life;i++)v.tick(w);
    assert.equal(p.life,0);
    assert.equal(p.woundedBy,m.id);
    assert.equal(p.downCause,undefined);
    assert.equal(p.down,990);
    w.actors=[p];run(w,989);
    assert.equal(p.down,1);
    v.tick(w);
    assert.equal(p.deathCause,'wounds');
  });
}

test('an exhausted sleeper can use a ration, wake up starving or run out of HP during the nap',()=>{
  for(const [ration,life] of [[true,10],[false,10],[false,.2]]){
    const w=quiet(),p=w.actors[0];
    w.actors=[p];Object.assign(p,{rest:0,hunger:99,ration,life});
    run(w,31);
    assert.equal(p.downCause,'exhaustion');
    assert.equal(p.life,life);
    if(ration){
      assert.equal(p.ration,false);
      assert.equal(p.hunger,50);
      run(w,150);
      assert.equal(p.down,0);
      assert.equal(p.life,10);
    }else if(life===10){
      run(w,150);
      assert.equal(p.down,0);
      assert.equal(p.life,9.5);
    }else{
      run(w,59);
      assert.equal(p.downCause,'exhaustion');
      assert.equal(p.life,.1);
      v.tick(w);
      assert.equal(p.downCause,'hunger');
      assert.equal(p.life,0);
      assert.equal(p.down,990);
      run(w,989);
      assert.equal(p.down,1);
      v.tick(w);
      assert.equal(p.deathCause,'hunger');
    }
  }
});

test('an older zero-HP exhaustion save can wake without refreshing the timer on reload',()=>{
  const w=quiet(),p=w.actors[0];
  w.actors=[p];
  Object.assign(p,{down:300,downCause:'exhaustion',life:0,rest:0});
  v.restore(w);
  assert.equal(p.down,300);
  assert.ok(p.life>0);
  run(w,60);
  const copy=v.restore(JSON.parse(JSON.stringify(w)));
  assert.equal(copy.actors[0].down,240);
  run(copy,120);
  assert.equal(copy.actors[0].down,0);
});

test('an idle visitor needs supper even indoors and cannot revive themselves by ordering it',()=>{
  const w=quiet();
  w.actors=[];
  const a=v.joinVillage(w,'Nim');
  delete a.travel;a.x=w.houses[0].x;a.hunger=99;a.rest=500;
  run(w,5);
  assert.ok(a.inside&&a.hunger>99&&w.food===10);
  run(w,25);
  assert.ok(a.inside&&!a.down&&a.hunger===100);
  run(w,3000);
  assert.equal(a.downCause,'hunger');
  assert.ok(!a.inside);
  v.selectDuty(w,a,'eat_supper');
  run(w,a.down);
  assert.ok(a.dead);
  assert.equal(w.family.bodies[0].cause,'hunger');
  assert.ok(w.family.history.some(e=>e.msg.includes('died of hunger')));
});

test('a rescuer descends the shaft, reaches a fallen miner and both return via the ladder',()=>{
  const w=quiet(),helper=w.actors[0];
  w.actors=[];
  const p=v.joinVillage(w,'Nim');
  delete p.travel;p.x=v.pitX;
  v.selectDuty(w,p,'mine');
  for(let i=0;i<200&&Math.abs(p.x-v.pitX)<30;i++)v.tick(w);
  assert.ok(p.depth>=42);
  p.rest=v.restLoss;
  v.tick(w);
  assert.equal(p.downCause,'exhaustion');
  v.selectDuty(w,p,'sleep');
  helper.x=v.pitX+30;w.actors.push(helper);
  let met=false;
  for(let i=0;i<220&&(p.depth||helper.depth);i++){
    const before=[p.depth,helper.depth||0];
    v.tick(w);
    for(const [j,a] of [p,helper].entries()){
      assert.ok(Math.abs((a.depth||0)-before[j])<=1.651);
      if(a.depth!==before[j]&&a.depth)assert.equal(a.x,v.pitX);
    }
    if(p.tendedAt){
      assert.equal(helper.depth,p.depth);
      assert.ok(Math.abs(helper.x-p.x)<=15);
      met=true;
    }
  }
  assert.ok(met&&!p.down&&!p.depth&&!helper.depth);
  assert.equal(w.stats.rescues,1);
});

test('everyone spends a quarter of a rest bar and gains 40 hunger in 120 seconds outdoors',()=>{
  const w=quiet(),resident=w.actors[0];
  const visitor=v.joinVillage(w,'Maple');
  v.selectDuty(w,visitor,'harvest');
  w.actors=[resident,visitor];
  for(const p of w.actors)Object.assign(p,{x:0,travel:undefined,hunger:0,wait:400});
  run(w,1200);
  for(const p of [resident,visitor]){
    assert.equal(p.rest,v.restMax*.75);
    assert.equal(p.hunger,40);
    assert.ok(!p.inside&&!p.down);
  }
});

test('a full rest bar lasts exactly 480 seconds awake at normal speed with a meal midway',()=>{
  const w=quiet(),a=v.joinVillage(w,'Maple');
  w.actors=[a];
  delete a.travel;a.x=0;
  v.selectDuty(w,a,'harvest');a.wait=500;
  run(w,2400);
  assert.equal(a.rest,v.restMax/2);
  assert.equal(a.hunger,80);
  a.hunger=0;
  run(w,2399);
  assert.ok(!a.down&&a.rest>0);
  v.tick(w);
  assert.equal(a.rest,0);
  assert.equal(a.hunger,80);
  assert.equal(a.downCause,'exhaustion');
});

test('a full meal lasts exactly 300 seconds outdoors or asleep in a cottage',()=>{
  for(const inside of [false,true]){
    const w=quiet(),a=v.joinVillage(w,'Maple');
    w.actors=[a];delete a.travel;a.x=w.houses[0].x;a.inside=inside;
    if(inside){a.rest=v.restMax/2;assert.ok(v.selectDuty(w,a,'sleep'))}
    else{v.selectDuty(w,a,'harvest');a.wait=400}
    run(w,1500);
    assert.equal(a.hunger,50);
    assert.equal(!!a.inside,inside);
    run(w,1499);
    assert.ok(!a.down&&a.hunger<100);
    v.tick(w);
    assert.equal(a.hunger,100);
    assert.ok(!a.down);
    run(w,29);
    assert.equal(a.life,10);
    v.tick(w);
    assert.equal(a.life,9.9);
    assert.equal(!!a.inside,inside);
  }
});

test('sheltered residents still eat on their own, and an outdoor nap uses the same hunger rate',()=>{
  const w=quiet(),a=w.actors[0];
  w.actors=[a];w.timeLock.seconds=0;
  a.x=w.houses[0].x;a.hunger=55;a.rest=60;
  run(w,1);
  assert.ok(a.inside&&!a.down);
  assert.equal(w.food,9);
  assert.equal(a.hunger,0);
  run(w,30);
  assert.equal(a.hunger,1);
  w.houses[0].build=0;
  run(w,30);
  assert.ok(a.camping);
  assert.equal(a.hunger,2);
});

test('existing saves keep their rest percentage and a full refill still takes 72 seconds',()=>{
  const w=quiet(),p=w.actors[0];
  p.rest=720; // half the energy capacity in saves before the slower depletion rate
  const copy=v.restore(JSON.parse(JSON.stringify(w)));
  assert.equal(copy.actors[0].rest,v.restMax/2);
  const a=v.joinVillage(w,'Maple');
  w.actors=[a];delete a.travel;
  a.x=w.houses[0].x;a.rest=v.restLoss;
  run(w,719);
  assert.ok(a.inside&&a.rest<v.restMax&&!a.down);
  v.tick(w);
  assert.equal(a.rest,v.restMax);
  assert.equal(a.completedCycles.sleep,1);
  assert.ok(a.inside&&!a.order);
});
