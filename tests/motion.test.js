'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const sim=require('../src/world');
const {walk,pursue,speed,step,finishMove,footLength}=require('../src/motion');
const {travelTicks,yearTicks}=require('../src/work');
const {carry}=require('../src/orders');
const {interpolate}=require('../src/frames');
const plans=require('../src/estimates');
const duties=require('../mcp/duties');

function walker(id,x){
  return {id,x,age:25,group:'person',move:false,dir:1,hunger:0};
}
function stride(w,a,goal,rate=speed.walk,reach=0){
  const before=a.x;
  walk(w,a,goal,rate,reach);
  finishMove(a,before,a.depth||0);
  return a.x-before;
}

test('steady walks accelerate, plant on turns and brake precisely at the work radius',()=>{
  const a=walker(3,80),w={actors:[a]};
  const speeds=Array.from({length:7},()=>stride(w,a,150));
  assert.ok(speeds[0]>0&&speeds[0]<speeds[1]&&speeds[1]<speeds[2]);
  assert.equal(speeds[3],speeds[6]);
  const turn=stride(w,a,70,speed.walk,3);
  assert.ok(turn<0&&-turn<speeds[0]);
  const approach=[];
  while(a.move&&approach.length<40){
    const dx=stride(w,a,70,speed.walk,3);
    if(dx)approach.push(-dx);
    assert.ok(a.x>=73);
  }
  assert.ok(approach.at(-1)<approach.at(-2)&&approach.at(-2)<approach.at(-3));
  assert.equal(a.x,73);
  assert.equal(a.vx,0);
  const steps=a.steps;
  assert.equal(stride(w,a,70,speed.walk,3),0);
  assert.equal(a.steps,steps);
});

test('hill direction changes walking time, tunnels and emergency sprints ignore the grade',()=>{
  const a=walker(7,155),w={actors:[a],tick:1};
  function trip(from,to,rate,underground=false){
    return travelTicks(w,a,from,to,rate,{underground});
  }
  assert.ok(trip(155,190,speed.walk)>trip(190,155,speed.walk));
  assert.equal(trip(155,190,speed.tunnel,true),trip(190,155,speed.tunnel,true));
  const run=trip(155,190,speed.run);
  a.age=80;
  assert.equal(trip(190,155,speed.run),run);
  assert.ok(trip(155,190,speed.walk)>run*3);
});

test('both extremes of meal timing slow normal walking equally at every age, never sprints',()=>{
  for(const age of [25,55,80]){
    function pace(mealHungerAvg,rate=speed.walk){
      const a={...walker(3,80),agent:true,age,mealHungerAvg},w={actors:[a]};
      for(let i=0;i<5;i++)stride(w,a,150,rate);
      return a.vx;
    }
    for(const avg of [0,10,25,50,75,90,100]){
      assert.ok(Math.abs(pace(avg)-pace(50)*(1-Math.abs(avg-50)/100))<1e-9);
      assert.equal(pace(avg,speed.run),pace(50,speed.run));
    }
  }
});

test('a companion ahead makes a walker ease up, without blocking passage or a rescue',()=>{
  const a=walker(16,90),b=walker(17,102),w={actors:[a,b]};
  b.move=true;
  const slower=stride(w,a,140);
  b.inside=true;
  const clear=stride({actors:[b]},walker(16,90),140);
  assert.ok(slower>0&&slower<clear);
  b.inside=false;
  assert.equal(stride(w,walker(16,90),140,speed.run),3);
  b.move=false;
  for(let i=0;i<50;i++)stride(w,a,140);
  assert.equal(a.x,140);
});

test('a pursuing predator closes the gap on moving prey instead of braking at bite range',()=>{
  const wolf={id:3,x:80,group:'monster',kind:'Dire wolf'},hare={x:96};
  const w={actors:[wolf,hare]};
  for(let i=0;i<12;i++){
    hare.x+=1.2;
    if(pursue(w,wolf,hare,38,12)){
      assert.ok(Math.abs(wolf.x-hare.x)<=12);
      return;
    }
  }
  assert.fail('The wolf failed to catch slower prey');
});

test('feet and ladder hands follow the same distance through a turn, pause and late server update',()=>{
  const a=walker(9,90),p=interpolate({},a,0,0,false),w={actors:[a]};
  const dx=stride(w,a,130);
  interpolate(p,a,1,.5,false);
  assert.equal(p.x,90+dx/2);
  assert.equal(p.steps,dx/footLength(a)/2);
  const previous=p.x;
  stride(w,a,80);
  interpolate(p,a,2,0,true);
  assert.equal(p.x,previous);
  interpolate(p,a,2,1,true);
  assert.equal(p.x,a.x);
  assert.equal(p.steps,a.steps);
  const start=a.steps;
  a.depth=3;
  finishMove(a,a.x,0);
  interpolate(p,a,3,.5,false);
  assert.equal(p.depth,1.5);
  assert.equal(p.steps,start+.25);
  assert.equal(a.vx,0);
});

function valley(id,age=25){
  const w=sim.create(12,{visitorsOnly:true});
  w.actors=[];w.wood=15;w.forecast=w.nextAttack=1e6;
  sim.setTimeLock(w,true);
  w.next+=id;
  const a=sim.joinVillage(w,'Fern');
  Object.assign(a,{x:610,age,birthday:-age*yearTicks-1980,lifespan:88});
  delete a.travel;
  return {w,a};
}

test('personal speed and stride are stable and affect the visitor’s actual trip and quoted seconds',()=>{
  const times=new Set(),quotes=new Set(),lengths=new Set();
  for(let i=0;i<5;i++){
    const {w,a}=valley(i);
    a.hunger=60;
    const before=JSON.stringify(w);
    const quote=duties(w,a,'eat_supper')[0].estimatedSeconds;
    const expected=plans(w,a,'eat_supper')[0].ticks;
    assert.equal(JSON.stringify(w),before);
    sim.selectDuty(w,a,'eat_supper');
    while(!a.completedCycles.eat_supper&&w.tick<600)sim.tick(w);
    assert.equal(expected,w.tick);
    assert.equal(quote,Math.ceil(w.tick*step*1.25+2)+1);
    quotes.add(quote);times.add(w.tick);lengths.add(footLength(a));
  }
  assert.ok(times.size>=3&&quotes.size>=2&&lengths.size>=3);
});

for(const job of ['harvest','mine','fight_fire','rescue','light_lantern','build','sleep']){
  test('the unpadded '+job+' forecast tracks each leg of an uninterrupted trip',()=>{
    const {w,a}=valley(0,job==='fight_fire'?25:79);
    if(job==='sleep')a.rest=sim.restMax/2;
    if(job==='light_lantern')w.lighting.posts[0].lit=false;
    if(job==='fight_fire'){w.houses[0].fire=30;a.x=100}
    if(job==='rescue')Object.assign(sim.joinVillage(w,'Birch'),{x:-410,travel:undefined,down:sim.woundTicks,life:0});
    const forecast=()=>w.tick+plans(w,a,job)[0].ticks;
    const expected=forecast();
    assert.ok(sim.selectDuty(w,a,job));
    while(!a.completedCycles[job]&&w.tick<2400){
      if(w.tick%41===0)assert.equal(forecast(),expected,'tick '+w.tick+' · '+a.action);
      sim.tick(w);
    }
    assert.equal(a.completedCycles[job],1);
    assert.equal(w.tick,expected);
  });
}

for(const duty of ['sleep','eat_supper'])test('queued '+duty+' uses the preferred cottage after delivery and forecasts a lost roof',()=>{
  for(const fire of [false,true]){
    const {w,a}=valley(0),[near,far]=w.houses;
    far.build=10;
    a.x=near.x+85;
    carry(w,a,'eggs',2,0,'collect_eggs');
    assert.ok(sim.selectDuty(w,a,duty,2));
    assert.equal(a.task.job,'deliver');
    assert.equal(duties(w,a,duty)[0].x,far.x);
    const forecast=()=>w.tick+plans(w,a,duty)[0].ticks;
    const initial=forecast();
    if(fire)Object.assign(far,{fire:60,fireAge:0,spread:true});
    sim.tick(w);
    const expected=forecast(),home=fire?near:far;
    assert.ok(fire?expected<initial:expected===initial);
    assert.equal(duties(w,a,duty)[0].x,home.x);
    while(a.order&&w.tick<=expected)sim.tick(w);
    assert.equal(w.tick,expected);
    assert.equal(a.completedCycles.collect_eggs,1);
    assert.equal(a.completedCycles[duty],1);
    assert.ok(a.inside&&Math.abs(a.x-home.x)<=3);
  }
});

test('the mining estimate follows meal pace through a birthday and a ration mid-trip',()=>{
  const {w,a}=valley(0,53);
  const initial=plans(w,a,'mine')[0].ticks;
  Object.assign(a,{hunger:95,ration:true,mealHungerAvg:75});
  const forecast=()=>w.tick+plans(w,a,'mine')[0].ticks;
  const expected=forecast();
  assert.ok(expected>initial);
  assert.ok(sim.selectDuty(w,a,'mine'));
  while(!a.completedCycles.mine&&w.tick<3000){
    if(w.tick%71===0)assert.equal(forecast(),expected,'tick '+w.tick+' · '+a.action);
    sim.tick(w);
  }
  assert.equal(a.mealHungerAvg,80);
  assert.equal(a.age,54);
  assert.equal(w.tick,expected);
  assert.equal(a.completedCycles.mine,1);
});

test('an older save without motion fields starts normally, and a mid-stride reload preserves the gait',()=>{
  const {w,a}=valley(1);
  a.hunger=60;
  sim.selectDuty(w,a,'eat_supper');
  for(const key of ['steps','vx','sprinting'])delete a[key];
  sim.restore(w);
  for(let i=0;i<37;i++)sim.tick(w);
  assert.ok(a.vx<0&&a.steps>0);
  const copy=sim.restore(JSON.parse(JSON.stringify(w)));
  for(let i=0;i<70;i++){sim.tick(w);sim.tick(copy)}
  assert.deepEqual(copy,w);
});
