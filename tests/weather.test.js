'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const v=require('../src/world');
const {yearTicks}=require('../src/work');
const {weatherTick,forecast,changeWeather}=require('../src/weather');
const {weatherSeeds}=require('./scenarios');
const monster=require('./monster');

test('the previous forecast crossfades for seven seconds across a save, independently of the sky clock',()=>{
  const w=v.create(42);
  v.setTimeLock(w,true);
  Object.assign(w,{tick:110,weather:'Storm',severe:true,windDir:-1,seed:65536});
  changeWeather(w,'Snow',420);
  assert.equal(w.windDir,1);
  assert.equal(v.weatherBlend(w).wind,-1.3);
  assert.equal(v.weatherBlend(w).severe,1);
  w.tick+=35;
  const copy=v.restore(structuredClone(w)),air=v.weatherBlend(copy);
  assert.deepEqual(air,v.weatherBlend(w));
  assert.equal(air.mix,.5);
  assert.equal(air.snow,.5);
  assert.equal(air.severe,.5);
  assert.equal(air.wet,1);
  copy.tick+=35;
  assert.equal(v.weatherBlend(copy).snow,1);
  assert.equal(v.weatherBlend(copy).severe,0);
  assert.ok(v.weatherBlend(copy).wind>0);
  changeWeather(copy,'Clear',420);
  assert.equal(v.wet(copy),false);
  assert.equal(v.weatherBlend(copy).wet,1);
  copy.tick+=70;
  assert.equal(v.weatherBlend(copy).wet,0);
});

test('an older valley keeps the direction of its tornado and starts with a settled sky',()=>{
  const w=v.create(15);
  delete w.skySeed;delete w.windDir;delete w.windTravel;
  w.tornado={dir:1,start:0,duration:200,peak:90};w.weather='Storm';
  const saved=v.restore(w);
  assert.ok(Number.isInteger(saved.skySeed));
  assert.ok(Number.isFinite(saved.windTravel));
  assert.equal(saved.windDir,1);
  assert.equal(v.weatherBlend(saved).mix,1);
});

function valley(keep=()=>false){
  const w=v.create(11);
  v.setTimeLock(w,true);
  w.actors=w.actors.filter(keep);w.nextRoofStrike=10000;w.forecast=10000;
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
    assert.ok(!w.tornado);
    if(w.realSeason==='Winter')assert.ok(!w.tornadoWarning&&w.weather!=='Storm');
    if(!w.tornadoWarning)continue;
    const storm=w.tornadoWarning;
    assert.ok(w.severe&&w.weather==='Storm');
    assert.equal(storm.start-w.tick,100);
    assert.ok(w.forecast>storm.start+storm.duration);
    w.tick=storm.start;
    weatherTick(w);
    assert.equal(w.tornado,storm);
    seen.add(v.weatherName(w));
    assert.equal(v.tornadoAt(storm,w.tick).x,-storm.dir*v.entry);
    directions.add(storm.dir);
  }
  assert.deepEqual(directions,new Set([1,-1]));
  for(const label of ['Wind','Storm','Hailstorm','Tornado','Blizzard','Snow'])assert.ok(seen.has(label));
});

test('the first warning gives both banks ten seconds to reach a door, including across a reload',()=>{
  for(const [seed,dir,site] of [[weatherSeeds.eastbound,1,4],[weatherSeeds.westbound,-1,5]]){
    const w=valley(a=>a.role==='Ranger'),ranger=w.actors[0],h=w.houses[site];
    const visitor=v.joinVillage(w,'Brook');
    delete visitor.travel;
    // Running back toward the entry would be too late without the warning.
    h.build=10;
    ranger.x=h.x+dir*160;
    visitor.x=-dir*v.edge;
    w.speed=5;w.tick=9;w.forecast=10;w.seed=seed;
    v.tick(w);
    const planned={...w.tornadoWarning};
    assert.equal(planned.dir,dir);
    assert.equal(v.tornadoCountdown(w),10);
    assert.equal(v.tornadoCountdown(w,w.speed),2);
    assert.equal(v.weatherName(w),'Hailstorm');
    for(const p of [ranger,visitor])assert.ok(p.sprinting&&p.goal===h.x);
    run(w,44);
    assert.ok(ranger.inside&&visitor.inside);
    const restored=v.restore(JSON.parse(JSON.stringify(w)));
    for(const world of [w,restored]){
      run(world,55);
      assert.equal(world.tick,planned.start-1);
      assert.equal(v.tornadoCountdown(world),1);
      assert.ok(!world.tornado);
      assert.equal(world.houses[site].health,100);
      assert.ok(world.actors.filter(a=>a.role).every(p=>p.inside&&p.life===10));
      v.tick(world);
      assert.deepEqual(world.tornado,planned);
      assert.ok(!world.tornadoWarning);
      assert.equal(v.tornadoCountdown(world),0);
      assert.equal(v.weatherName(world),'Tornado');
      assert.equal(v.tornadoAt(world.tornado,world.tick).x,-dir*v.entry);
      const [arrival,warning]=world.events.filter(e=>/tornado/i.test(e.msg));
      assert.equal(arrival.t-warning.t,100);
      run(world,40);
      assert.ok(world.houses[site].health<100);
      assert.ok(world.actors.filter(a=>a.role).every(p=>p.life===10));
    }
    assert.deepEqual(w,restored);
  }
});

test('a lightning bolt can hit a tree crown and uses the same fire cooldown as cottages',()=>{
  const w=v.create(1),apple=w.trees.find(t=>t.type==='Apple');
  w.weather='Storm';w.forecast=1000;
  for(const t of w.trees)if(t!==apple)t.soakedUntil=80;
  w.trees[0].size=.25;delete w.trees[0].soakedUntil;
  w.tick=10;w.seed=1978;weatherTick(w);
  assert.equal(w.strikeX,apple.x);
  assert.equal(w.strikeY,v.ground(apple.x)-Math.round(v.treeHeight(apple)*.85));
  assert.equal(apple.fire,30);
  assert.equal(apple.fruit,0);
  assert.equal(w.nextFire,610);
  assert.ok(w.events[0].msg.includes('Lightning set the apple tree'));
  const copy=v.restore(structuredClone(w));
  for(const valley of [w,copy]){
    valley.tick=20;valley.seed=1978;weatherTick(valley);
    assert.equal(valley.lightning,20);
    assert.equal(valley.trees.filter(t=>t.fire).length,1);
    assert.equal(valley.houses[0].health,100);
  }
  assert.deepEqual(copy,w);
});

test('lightning leaves wet trees and saplings alone even without an eligible roof',()=>{
  const w=valley();
  w.weather='Storm';w.seed=1978;w.tick=10;
  for(const [i,t] of w.trees.entries())if(i%2)t.size=.54;else t.soakedUntil=390;
  weatherTick(w);
  assert.equal(w.lightning,w.tick);
  assert.ok(!w.trees.some(t=>t.fire));
  assert.equal(w.nextFire,undefined);
});

test('winter cancels a pending tornado without announcing a funnel or a lift',()=>{
  const w=v.create(21);
  w.seed=weatherSeeds.eastbound;
  forecast(w);
  assert.ok(w.tornadoWarning);
  v.setSeasonMode(w,'north',new Date(2026,0,1));
  run(w,120);
  assert.ok(!w.tornadoWarning&&!w.tornado);
  assert.ok(w.events.some(e=>/warning was cancelled/.test(e.msg)));
  assert.ok(!w.events.some(e=>/sweeping in|lifted back/.test(e.msg)));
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

test('workers, rangers, children and idle visitors sprint indoors on the warning and remain safe',()=>{
  for(const dir of [-1,1]){
    const w=valley(a=>a.role);
    const guest=v.joinVillage(w,'Hazel');
    delete guest.travel;
    const people=w.actors.slice();
    const child=people[1];
    child.birthday=-9*yearTicks;child.age=9;
    for(const p of people)p.x=-85;
    const h=w.houses[0];
    h.armor=1;
    sweep(w,dir);
    v.tick(w);
    for(const p of people){
      assert.ok(p.move&&p.sprinting&&p.x<-85&&!p.inside);
      assert.equal(p.goal,h.x);
      assert.equal(p.fear.kind,'tornado');
    }
    run(w,20);
    for(const p of people)assert.ok(p.inside&&Math.abs(p.x-h.x)<=3);
    run(w,Math.ceil((v.entry+dir*h.x)/5)-w.tick);
    assert.ok(h.tiles&&v.safeHome(h));
    for(const p of people)assert.ok(p.inside&&p.life===10&&!p.hurt);
    run(w,10);
    for(const p of people)assert.ok(!p.fear);
    assert.equal(guest.dutyTicks,0);
  }
});

test('a runner skips the closer door when the tornado would beat them there',()=>{
  const w=valley(a=>a.role==='Ranger'),a=w.actors[0];
  w.houses[1].build=10;
  a.x=-76;
  sweep(w);
  w.tick=103; // The funnel is 17 pixels west of the first door.
  v.tick(w);
  assert.equal(a.goal,w.houses[1].x);
  assert.ok(a.sprinting&&a.dir===1);
  run(w,58);
  assert.ok(a.inside&&a.life===10);
});

test('a tornado overrides a shorter escape and animals keep running right up to contact',()=>{
  for(const dir of [-1,1]){
    const w=valley(a=>a.kind==='Fox'),fox=w.actors[0];
    sweep(w,dir);
    w.tick=77;
    fox.x=-140*dir;
    fox.flight={kind:dir===1?'villager':'tornado',x:fox.x-90*dir};
    const start=fox.x;
    while(!fox.tumble&&w.tick<190){
      const previous=fox.x;
      v.tick(w);
      const gap=(fox.x-v.tornadoAt(w.tornado,w.tick).x)*dir;
      if(!fox.tumble){
        assert.equal(fox.flight.kind,'tornado');
        assert.ok((fox.x-previous)*dir>0);
      }else assert.ok(Math.abs(gap)<=12);
    }
    assert.ok((fox.x-start)*dir>215);
    assert.ok(fox.tumble&&fox.resting&&!fox.move&&!fox.flight);
  }
});

test('all monster species break off a raid to flee a tornado from either side',()=>{
  for(const dir of [-1,1])for(const kind of v.monsters){
    const w=valley(),m=monster(w,kind),h=w.houses[0];
    Object.assign(h,{x:-109*dir,attackTicks:9});
    Object.assign(m,{x:-140*dir,dir:-dir,raid:true,cd:0,swing:77,wait:8});
    w.actors.push(m);
    sweep(w,dir);w.tick=77;
    run(w,6);
    assert.ok(m.move&&m.x*dir>-140&&m.dir===dir,kind);
    assert.equal(m.flight.kind,'tornado');
    assert.equal(m.swing,undefined);
    assert.equal(h.attackTicks,9);
  }
});

test('a caught monster takes repeated damage, stays grounded and resumes its raid after recovery',()=>{
  const w=valley(),m=monster(w,'Nightwing');
  Object.assign(m,{x:-140,cd:0});
  w.actors.push(m);
  sweep(w);w.tick=105;
  v.tick(w);
  assert.ok(m.tumble&&!m.move&&m.life===7);
  const copy=v.restore(JSON.parse(JSON.stringify(w)));
  for(const world of [w,copy]){
    const foe=world.actors[0];
    run(world,4);
    assert.equal(foe.life,5);
    assert.equal(foe.alt,0);
    assert.equal(foe.attacker,undefined);
    run(world,30);
    assert.ok(foe.resting&&!foe.move&&foe.x===-140);
    assert.equal(foe.life,5);
    v.tick(world);
    assert.ok(!foe.tumble&&!foe.resting&&foe.alt>0&&foe.move);
  }
  assert.deepEqual(copy,w);
});

test('a tornado can wound a monster badly enough to retreat after it gets back up',()=>{
  for(const dir of [-1,1]){
    const w=valley(),m=monster(w,'Stone brute');
    Object.assign(m,{x:-140*dir,life:5,dir:-dir});
    w.actors.push(m);
    sweep(w,dir);w.tick=105;
    run(w,36);
    assert.equal(m.life,2);
    assert.equal(m.retreat,dir);
    assert.ok(!m.tumble&&m.move&&m.x*dir>-140);
  }
});

test('a bluebird leaves its roost and can escape past the valley edge without doubling back',()=>{
  for(const dir of [-1,1]){
    const w=valley(a=>a.kind==='Bluebird'),bird=w.actors[0];
    sweep(w,dir);w.tornado.duration=272;w.tick=223;
    Object.assign(bird,{x:590*dir,alt:22,resting:true,bed:{x:590*dir,alt:22}});
    run(w,15);
    assert.ok(!bird.bed&&!bird.resting&&bird.move&&bird.x*dir>v.edge);
    run(w,w.tornado.duration-w.tick);
    assert.ok(!w.tornado&&!bird.flight&&bird.life===3);
    assert.equal(bird.dir,dir);
    assert.ok(bird.escaped&&!w.actors.includes(bird));
  }
});

test('an animal already past the edge finishes leaving when the wind stops',()=>{
  const w=valley(a=>a.kind==='Bluebird'),bird=w.actors[0];
  Object.assign(bird,{x:630,flight:{kind:'tornado',x:v.entry}});
  run(w,1);
  assert.ok(bird.x>630&&!bird.flight);
  run(w,30);
  assert.ok(bird.escaped&&!w.actors.includes(bird));
});

test('approaching wind interrupts nesting and sends trout deeper into the stream',()=>{
  const w=valley(a=>['Hen','Trout'].includes(a.kind));
  const hen=w.actors.find(a=>a.kind==='Hen'),fish=w.actors.find(a=>a.kind==='Trout');
  Object.assign(hen,{x:0,nesting:{id:w.nests[0].id,work:23}});
  Object.assign(fish,{x:0,alt:-10,leap:104});
  sweep(w);w.tick=105;
  v.tick(w);
  assert.ok(!hen.nesting&&hen.move&&hen.flight.kind==='tornado');
  assert.ok(fish.alt<-10&&fish.leap===undefined);
});

test('a brief graze stuns for three seconds while longer contact can kill, even across a reload',()=>{
  const w=valley(a=>a.kind==='Rabbit'||a.kind==='Frog');
  const rabbit=w.actors[0],frog=w.actors.find(a=>a.kind==='Frog');
  w.actors=[rabbit,frog];
  sweep(w);w.tick=105;
  rabbit.x=-140;frog.x=-160; // First and last edges of the same strong funnel.
  v.tick(w);
  for(const a of w.actors){
    assert.equal(a.life,2);
    assert.ok(a.resting&&!a.move&&!a.bed&&!a.down);
  }
  const copy=v.restore(JSON.parse(JSON.stringify(w)));
  for(const world of [w,copy]){
    const [caught,grazed]=world.actors;
    run(world,2);
    assert.equal(caught.life,1);
    assert.equal(grazed.life,2);
    assert.match(grazed.action,/Dazed/);
    run(world,2);
    assert.ok(caught.dead);
    assert.equal(world.stats.losses,1);
    run(world,26);
    assert.ok(grazed.resting&&grazed.tumble);
    v.tick(world);
    assert.ok(!grazed.tumble&&!grazed.resting);
    assert.equal(grazed.life,2);
  }
  assert.deepEqual(w,copy);
});

test('people take one hit, wildlife takes repeated damage and submerged fish stay safe',()=>{
  const w=valley(a=>['Sheep','Trout','Hen'].includes(a.kind));
  const guest=v.joinVillage(w,'Brook');
  delete guest.travel;
  const hen=w.actors.find(a=>a.kind==='Hen'),sheep=w.actors.find(a=>a.kind==='Sheep');
  hen.life=1;
  for(const h of w.houses)h.build=0;
  for(const a of w.actors)a.x=0;
  sheep.x=10;
  for(const fish of w.actors.filter(a=>a.kind==='Trout'))fish.alt=-18;
  sweep(w);
  w.tick=135; // Midstream at tick 136.
  v.tick(w);
  assert.equal(guest.hurt,w.tick);
  assert.ok(guest.life<10&&guest.life>0);
  assert.ok(sheep.life===2&&sheep.resting&&!sheep.flight);
  assert.ok(hen.dead);
  assert.equal(w.stats.losses,1);
  assert.equal(w.stats.hunts,0);
  const loss=w.daily.rows[guest.id].hpLost;
  assert.ok(loss>0);
  const copy=v.restore(JSON.parse(JSON.stringify(w)));
  for(const world of [w,copy]){
    run(world,12);
    assert.equal(world.daily.rows[guest.id].hpLost,loss);
    const survivor=world.actors.find(a=>a.id===sheep.id);
    assert.equal(survivor.life,1);
    assert.ok(survivor.resting&&!survivor.move);
    for(const fish of world.actors.filter(a=>a.kind==='Trout'))assert.equal(fish.life,3);
  }
  assert.deepEqual(w,copy);
});

test('a flattened refuge absorbs half a hit and its occupants run for another safe cottage',()=>{
  const w=valley(a=>a.role==='Farmer'),p=w.actors[0];
  const [west,east]=w.houses;
  east.build=10;p.x=west.x;p.inside=true;
  sweep(w);
  w.tornado.peak=112;
  run(w,107);
  assert.ok(p.inside&&p.life===10);
  v.tick(w);
  assert.ok(west.collapsed&&!p.inside&&p.sprinting);
  assert.equal(w.daily.rows[p.id].hpLost,3);
  assert.equal(p.goal,east.x);
  run(w,20);
  assert.equal(w.daily.rows[p.id].hpLost,3);
});

test('a tornado wound starts the normal rescue clock and a sheltered helper comes after the debris passes',()=>{
  const w=valley(a=>a.role&&a.role!=='Ranger');
  const [patient,helper]=w.actors;
  patient.x=helper.x=w.houses[0].x;patient.life=1;helper.inside=true;
  sweep(w);w.tick=107;
  v.tick(w);
  assert.equal(patient.down,v.woundTicks);
  assert.equal(patient.struckBy,'a tornado');
  assert.equal(w.stats.injuries,1);
  assert.ok(helper.inside&&helper.fear);
  run(w,50);
  assert.ok(!patient.down&&patient.life>0);
  assert.equal(w.stats.rescues,1);
});

test('a miner waits below the entrance until the funnel passes and brings the same ore back up',()=>{
  const w=valley(a=>a.role==='Carpenter'),miner=w.actors[0];
  Object.assign(miner,{x:v.pitX,depth:12,task:{job:'mine',phase:'up',index:0},load:'ore',cargo:{amount:3,grain:0}});
  sweep(w);w.tick=119;
  run(w,12);
  assert.equal(miner.depth,12);
  assert.equal(miner.task.blockedBy,'tornado');
  assert.equal(miner.life,10);
  run(w,15);
  assert.ok(!miner.depth&&miner.cargo.amount===3);
  run(w,60);
  assert.equal(w.mine.delivered,3);
  assert.ok(!miner.cargo);
});
