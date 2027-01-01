const test=require('node:test');
const assert=require('node:assert/strict');
const v=require('../src/world');
const {yearTicks}=require('../src/work');
const {addNightGame,weatherSeeds}=require('./scenarios');
const makeMonster=require('./monster');
const bundle=require('../bundle');
const run=(w,ticks)=>{for(let i=0;i<ticks;i++)v.tick(w)};

test('a saved world resumes with the same events',()=>{
  const w=v.create(9826);
  run(w,550);
  const copy=JSON.parse(JSON.stringify(w));
  run(w,1000);run(copy,1000);
  assert.equal(JSON.stringify(w),JSON.stringify(copy));
});

test('a builder uses existing wood and can finish the second cottage',()=>{
  const w=v.create(5353);
  const home=w.houses[1];
  const b=w.actors.find(a=>a.role==='Carpenter');
  const wood=w.wood;
  w.actors=[b];b.x=home.x+9;home.build=9;
  run(w,25);
  assert.equal(home.build,10);
  assert.equal(w.wood,wood-1);
  assert.equal(w.stats.built,1);
});

test('sheltered villagers escape when a wall fails',()=>{
  const w=v.create(423);
  const p=w.actors.find(a=>a.role==='Farmer'),h=w.houses[0];
  w.actors=[p];p.x=h.x;p.inside=true;
  w.tick=1130;
  run(w,2);
  assert.ok(p.inside);
  h.health=5;
  run(w,1);
  assert.equal(p.inside,false);
});

test('rain speeds up growth, snow accumulates, the mill processes grain',()=>{
  const dry=v.create(123),rain=v.create(123);
  for(const w of [dry,rain]){
    w.actors=[];w.grain=1;w.crops[0].water=.1;w.crops[0].growth=.2;
  }
  rain.weather='Rain';
  const stock=rain.food;
  run(dry,60);run(rain,60);
  assert.ok(rain.crops[0].growth>dry.crops[0].growth);
  assert.equal(rain.milled,1);
  assert.equal(rain.food,stock+2);
  dry.weather='Snow';run(dry,100);
  assert.ok(dry.snow>0);
});

test('ecosystem remains active through a full seasonal cycle and every species appears over time',()=>{
  // This valley sees both injuries and regular hunts within the first cycle.
  const w=v.create(19), seasons=new Set(), weather=new Set(), kinds=new Set();
  const firstOldAge=Math.min(...w.actors.filter(p=>p.role).map(p=>(p.lifespan-p.age)*yearTicks));
  let peakResidents=0;
  for(let i=0;i<26500;i++){
    v.tick(w);
    if(i%50!==0)continue;
    seasons.add(v.season(w));weather.add(w.weather);
    for(const a of w.actors){
      const crossing=a.enteredAt!==undefined||Math.abs(a.travel)===v.entry||Math.abs(a.flight?.x)===v.entry;
      assert.ok(Math.abs(a.x)<=(crossing?v.entry:v.edge));
      assert.ok(Number.isFinite(a.alt));
      if(a.group==='monster')assert.ok(a.life>0&&a.life<=8);
      kinds.add(a.kind);
    }
    assert.ok(w.wood>=0&&w.food>=0&&w.grain>=0);
    assert.ok(w.events.length<=90);
    peakResidents=Math.max(peakResidents,w.actors.filter(a=>a.group==='person').length);
    assert.ok(peakResidents<=6);
    assert.ok(w.actors.filter(a=>a.group==='animal').length<=20);
    assert.ok(w.crops.every(c=>c.growth>=0&&c.growth<=1&&c.water>=0&&c.water<=1));
  }
  assert.equal(seasons.size,4);
  assert.equal(weather.size,6);
  assert.ok(w.stats.built>=2&&w.stats.repairs>0&&w.stats.harvests>0);
  assert.ok(w.stats.losses>0&&w.stats.hunts>5);
  assert.ok(peakResidents>3);
  assert.ok(w.actors.some(p=>p.role&&p.age>=18));
  // A full cycle covers only twelve years now. Allow rare encounters and
  // the first death to happen by the end of the shortest founder lifespan.
  const allSeen=()=>[...v.animals,...v.monsters].every(k=>kinds.has(k));
  while(w.tick<firstOldAge&&(!w.stats.injuries||!w.stats.deaths||!allSeen())){
    run(w,50);
    for(const a of w.actors)kinds.add(a.kind);
  }
  assert.ok(w.stats.injuries>0);
  assert.ok(allSeen());
  assert.ok(w.stats.deaths>0);
});

test('a raid can still breach a cottage in an inhabited valley',()=>{
  // A raider is at the damaged west wall while the ranger is in the east.
  // The arrival roll is tested separately for each village size.
  const w=v.create(3),h=w.houses[0];
  v.setTimeLock(w,true);w.timeLock.seconds=0;
  w.forecast=w.nextAttack=1e6;
  h.health=7;
  w.actors=w.actors.filter(p=>p.role);
  for(const p of w.actors){
    p.inside=p.role!=='Ranger';
    p.x=p.inside?h.x:520;
  }
  w.actors.push({...makeMonster(w),x:h.x-31,cd:0});
  run(w,20);
  assert.equal(h.health,5);
  assert.equal(w.stats.breaches,1);
  assert.ok(w.events.some(e=>e.msg.includes('broke into cottage')));
});

test('only the last rebuilding strike opens a fourth home for a sixth resident',()=>{
  const w=cottageWeather(1,'Clear');
  w.actors=w.actors.filter(a=>a.role);
  for(const h of w.houses.slice(0,3))h.build=10;
  const h=w.houses[3];
  Object.assign(h,{build:9,health:99,burnedAt:0,repairTicks:0});
  w.tick=50;w.food=40;w.forecast=2000;
  // Let the other homes fill before the carpenter reaches the last one.
  const residents=()=>w.actors.filter(a=>a.group==='person').length;
  for(let i=0;i<900&&residents()<6;i++){
    if(h.build<10)assert.ok(residents()<6);
    v.tick(w);
  }
  assert.equal(h.build,10);
  assert.equal(residents(),6);
});

test('standalone bundle has no external assets or connection requirement',()=>{
  const html=bundle();
  assert.doesNotMatch(html,/<script src=|<link rel="stylesheet"|data-connected="yes"/);
  assert.match(html,/data:font\/ttf;base64/);
  assert.match(bundle(true),/data-connected="yes"/);
});

test('the viewer keeps mine access without a dedicated toolbar button',()=>{
  const html=bundle();
  assert.doesNotMatch(html,/mineView|id="pick"/);
  assert.match(html,/B for the mine/);
});

test('the opening raids leave time for work, a hunt, defense, damage and repair',()=>{
  // A sporeling reaches the wall while the ranger is still running into range.
  const w=v.create(27);
  assert.equal(w.actors.filter(a=>a.group==='person').length,3);
  assert.equal(w.actors.filter(a=>a.group==='animal').length,17);
  assert.equal(new Set(w.actors.filter(a=>a.group==='animal').map(a=>a.kind)).size,10);
  assert.ok(!w.actors.some(a=>a.group==='monster'));
  run(w,14);
  assert.equal(w.arrows.length,1);
  assert.equal(w.actors.find(a=>a.role==='Farmer').task.job,'reap');
  run(w,17);
  assert.equal(w.stats.hunts,1);
  assert.equal(w.stats.harvests,1);
  assert.equal(w.crops[0].growth,0);
  assert.equal(w.food,10,'food is still being carried');
  run(w,169);
  assert.equal(w.houses[0].health,100);
  assert.ok(w.houses[1].build>5);
  run(w,70);
  assert.ok(w.crops[0].growth>0,'field replanted after harvest');
  run(w,330);
  assert.ok(w.events.some(e=>e.msg.includes('portions of meat')));
  assert.ok(w.actors.some(a=>a.task?.phase==='extract'));
  assert.equal(w.mine.delivered,0);
  // Start at the repair threshold so even one hit before the ranger
  // arrives calls for a repair, without relying on later storm damage.
  const wall=w.houses[0];
  wall.health=86;
  for(let i=0;i<1000&&wall.health===86;i++)v.tick(w);
  assert.ok(w.mine.delivered>0);
  assert.ok(wall.health<86);
  assert.equal(wall.attackedAt,w.tick);
  // Isolate repairs after the raid from a second evacuation and total
  // destruction. Rebuilding after a tornado has its own scenario below.
  w.nextTornado=w.tick+6*24*v.hour/v.step;
  for(let i=0;i<6*24*v.hour/v.step&&(!w.stats.repairs||wall.health<100);i++)v.tick(w);
  assert.ok(w.stats.repairs>0);
  assert.equal(wall.health,100);
  // Include meal and sleep breaks as well as further interruptions.
  for(let i=0;i<3*24*v.hour/v.step&&w.houses[1].build<10;i++)v.tick(w);
  assert.equal(w.houses[1].build,10);
});

test('after a tornado the village finishes its nearly complete house first, then rebuilds the ruin',()=>{
  const w=cottageWeather(20,'Storm'),home=w.houses[0];
  // The funnel passes the west cottage on tick 108 and then lifts.
  w.tick=107;w.tornado={id:w.next++,start:0,dir:1,duration:132,peak:96};
  // Keep a second emergency from sending the builders to fight tree fires.
  w.nextFire=w.nextRoofStrike=1000;
  home.health=14;w.food=31;
  Object.assign(w.houses[1],{build:8,ironPaid:true});
  run(w,1);
  assert.equal(home.health,0);
  assert.equal(home.build,0);
  const lost=home.burnedAt;
  const second=w.houses[1];
  assert.equal(second.build,8);
  for(let i=0;i<300&&second.build<10;i++)v.tick(w);
  assert.equal(second.build,10);
  assert.equal(home.health,0);
  // Allow for full mining shifts and breaks, but finish before the next raid.
  const deadline=w.nextAttack;
  while(w.tick<deadline&&home.build<10)v.tick(w);
  assert.ok(w.tick-lost>=277);
  assert.equal(home.health,100);
  assert.equal(home.build,10);
  assert.equal(home.burnedAt,undefined);
});

test('a monster interrupts work, triggers flight and keeps a worker in shelter until the alarm passes',()=>{
  const w=v.create(286);
  const p=w.actors.find(a=>a.role==='Farmer'),m=makeMonster(w);
  w.actors=[p,m];
  run(w,8);
  assert.equal(p.task.job,'reap');
  m.x=p.x+76;
  const x=p.x;
  v.tick(w);
  assert.equal(p.task,null);
  assert.ok(p.fear&&p.x<x&&p.move);
  assert.equal(p.alarm,w.tick);
  run(w,12);
  assert.ok(p.inside&&p.fear);
  assert.equal(w.stats.harvests,0);
  w.actors=[p];
  run(w,20);
  assert.ok(p.inside);
  run(w,22);
  assert.ok(!p.inside&&!p.fear&&p.task);
});

test('workers avoid blocked doors and escape again if their shelter is breached',()=>{
  const w=v.create(42);
  const p=w.actors.find(a=>a.role==='Farmer'),m=makeMonster(w);
  w.actors=[p,m];p.x=-72;m.x=-105;
  w.houses[1].build=10;
  v.tick(w);
  assert.equal(p.goal,w.houses[1].x,'the nearest door is behind the monster');
  assert.ok(p.x>-72&&p.fear);
  run(w,51);
  assert.ok(p.inside);
  w.houses[1].health=5;m.x=p.x-45;
  const x=p.x;
  v.tick(w);
  assert.ok(p.move&&!p.inside&&p.x>x&&p.fear);
});

test('a villager holds still when the monster drifts and flees again when it closes in',()=>{
  const w=v.create(31);
  const p=w.actors.find(a=>a.role==='Farmer'),m=makeMonster(w);
  // The brute blocks the only cottage. Hold its position during the initial sprint.
  w.actors=[p,m];p.x=0;
  for(let i=0;i<15;i++){m.x=-76;v.tick(w)}
  assert.ok(p.x>0);
  assert.equal(p.action,'Cowering');
  const spot=p.x;
  for(let i=0;i<60;i++){
    m.x=-76+8*Math.sin(i/4);
    v.tick(w);
    assert.equal(p.action,'Cowering');
    assert.equal(p.move,false);
    assert.equal(p.x,spot);
  }
  m.x=spot-60;
  v.tick(w);
  assert.ok(p.move&&p.x>spot);
  assert.match(p.action,/^Fleeing/);
});

test('a trapped villager stays put between moving threats until a route to shelter opens',()=>{
  const w=v.create(75);
  const p=w.actors.find(a=>a.role==='Farmer'),left=makeMonster(w),right=makeMonster(w,'Moss blob');
  w.actors=[p,left,right];p.x=0;
  for(let i=0;i<40;i++){
    const drift=6*Math.sin(i/3);
    left.x=-52+drift;right.x=52+drift;
    v.tick(w);
    assert.equal(p.action,'Cowering');
    assert.equal(p.x,0);
  }
  w.actors=[p,right];
  v.tick(w);
  assert.equal(p.action,'Fleeing to cottage 1');
  assert.ok(p.x<0);
});

test('a wounded ranger withdraws to safety and a miner waits under a guarded entrance',()=>{
  const w=v.create(73);
  const ranger=w.actors.find(a=>a.role==='Ranger'),miner=w.actors.find(a=>a.role==='Farmer'),m=makeMonster(w);
  w.actors=[ranger,miner,m];
  ranger.life=2;ranger.x=-95;m.x=v.pitX;miner.x=v.pitX;
  miner.depth=24;miner.load='ore';miner.cargo={amount:2,grain:0};
  miner.task={job:'mine',phase:'up',index:0};
  run(w,5);
  assert.ok(ranger.x< -95&&ranger.fear);
  assert.equal(miner.depth,24);
  assert.equal(miner.action,'Hiding below the entrance');
  assert.equal(miner.life,10);
  w.actors=[ranger,miner];run(w,20);
  assert.equal(miner.depth,0);
  assert.equal(miner.load,'ore');
  assert.equal(w.mine.ore,2,'only the founding supply is in stores');
  run(w,65);
  assert.equal(w.mine.delivered,2);
});

test('both deep tunnels stay fully open and ore moves up the ladder before it reaches stores',()=>{
  const w=v.create(12345),m=w.mine;
  assert.equal(m.depth,118);
  assert.deepEqual(m.drives.map(d=>[d.level,d.offset,d.dug]),[[118,155,155],[118,-175,175]]);
  const phases=new Set();
  let walkedHome=false,delivered=0,sawBraces=false;
  for(let i=0;i<11000;i++){
    v.tick(w);
    assert.equal(m.depth,118);
    assert.ok(m.drives.every(d=>d.level===118&&d.dug===Math.abs(d.offset)));
    const miners=w.actors.filter(a=>a.task?.job==='mine');
    assert.ok(miners.length<=2);
    assert.equal(new Set(miners.map(a=>a.task.index)).size,miners.length);
    for(const a of miners){
      if(!a.depth)continue;
      phases.add(a.task.phase);
      assert.ok(a.depth<=m.depth);
      if(a.x!==v.pitX){
        const d=m.drives[a.task.index];
        assert.equal(a.depth,d.level);
        assert.ok((a.x-v.pitX)*Math.sign(d.offset)>0);
        assert.ok(Math.abs(a.x-v.pitX)<=d.dug+.001);
      }
      if(['up','return'].includes(a.task.phase))assert.equal(a.load,'ore');
    }
    if(w.actors.some(a=>!a.depth&&a.load==='ore'))walkedHome=true;
    if(m.delivered>delivered){
      assert.ok(walkedHome);
      walkedHome=false;
      delivered=m.delivered;
    }
    assert.equal(m.ore+m.used,m.delivered+2);
    if(w.houses.some(h=>h.armor>0))sawBraces=true;
  }
  assert.deepEqual([...phases],['down','tunnel','extract','return','up']);
  assert.ok(m.drives.every(d=>d.dug===Math.abs(d.offset)&&d.loads>0));
  assert.ok(delivered>=12&&sawBraces&&m.used>0);
});

test('previous settlements acquire a mine and can resume in the middle of hauling',()=>{
  const w=v.create(12345);
  delete w.mine;
  v.restore(w);
  assert.equal(w.mine.drives.length,2);
  for(let i=0;i<1200&&!w.actors.some(a=>a.depth&&a.load==='ore');i++)v.tick(w);
  assert.ok(w.actors.some(a=>a.depth&&a.load==='ore'));
  const copy=v.restore(JSON.parse(JSON.stringify(w)));
  run(copy,800);run(w,800);
  assert.ok(copy.mine.delivered>0);
  assert.equal(JSON.stringify(copy),JSON.stringify(w));
});

test('an older save retains the settlement, shrinks both populations and preserves existing threats',()=>{
  const w=v.create(123);
  w.version=1;w.tick=15021;w.houses[2].build=8;w.food=47;
  // Older valleys already had deer and boar on the first morning.
  addNightGame(w);
  const person=w.actors.find(a=>a.group==='person');
  for(const style of [2,4,5,6,7,8,9,10,11])w.actors.push({...person,id:w.next++,style});
  for(const a of w.actors.filter(a=>a.group==='animal'))w.actors.push({...a,id:w.next++});
  const survivor=makeMonster(w);survivor.x=250;w.actors.push(survivor);
  delete w.arrows;
  v.restore(w);
  assert.equal(w.version,2);
  assert.equal(w.tick,15021);
  assert.equal(w.food,47);
  assert.equal(w.houses[2].build,8);
  assert.equal(w.actors.filter(a=>a.group==='animal').length,20);
  assert.equal(w.actors.filter(a=>a.group==='person').length,6);
  assert.equal(w.actors.filter(a=>a.raid).length,1);
  assert.equal(w.actors.find(a=>a.raid),survivor);
  v.restore(w);
  assert.equal(w.actors.filter(a=>a.raid).length,1);
  run(w,1000);
});

test('a full pantry leaves the ranger on patrol and the villagers free for other work',()=>{
  const w=v.create(21);w.food=88;
  run(w,42);
  assert.equal(w.stats.harvests,0);
  assert.equal(w.stats.hunts,0);
  assert.ok(w.houses[1].build>5);
  assert.equal(w.actors.find(a=>a.role==='Ranger').task.job,'patrol');
});

test('every new arrival starts beyond the widest camera and moves continuously',()=>{
  // Leave room and provisions for a migrant before a newborn fills the spot.
  const w=v.create(1),sides=new Set(),groups=new Set(),raiders=new Set();
  w.houses[1].build=10;
  w.food=18;
  assert.ok(v.entry>v.valleyWidth/2+32);
  assert.ok(w.actors.filter(a=>a.group==='monster').every(a=>Math.abs(a.x)===v.entry));
  let young=false,landed=false;
  for(let i=0;i<13000;i++){
    const before=new Map(w.actors.map(a=>[a.id,{x:a.x,travel:a.travel}]));
    v.tick(w);
    for(const a of w.actors){
      const prev=before.get(a.id);
      if(prev){
        assert.ok(Math.abs(a.x-prev.x)<6,a.kind+' skipped part of the journey');
        if(a.kind==='Trout'&&prev.travel!==undefined&&a.travel===undefined){
          assert.ok(a.x>=-9&&a.x<=41&&a.alt<0);
          assert.ok(w.ospreys.some(b=>b.id===a.id));
          landed=true;
        }
        continue;
      }
      // A birth stays inside the nursery. All migrants come from beyond the camera.
      if(a.group==='person'&&a.age===0){
        assert.ok(a.inside&&a.parents.length===2);
        assert.ok(w.houses.some(h=>h.id===a.nursery&&h.x===a.x&&h.build===10));
        continue;
      }
      assert.equal(Math.abs(a.x),v.entry,a.kind);
      assert.equal(Math.sign(a.x),-a.dir);
      assert.equal(a.enteredAt,w.tick);
      sides.add(Math.sign(a.x));groups.add(a.group);
      if(a.group==='monster'||a.kind==='Deer'||a.kind==='Boar')assert.ok(v.dark(w));
      if(a.raid)raiders.add(Math.sign(a.x));
      if(a.born)young=true;
    }
  }
  assert.equal(sides.size,2);
  assert.equal(raiders.size,2);
  assert.equal(groups.size,3);
  assert.ok(young&&landed);
});

test('a saved approach continues from the same position without respawning',()=>{
  const w=v.create(42),brute=makeMonster(w);
  w.actors.push(brute);
  run(w,24);
  assert.ok(brute.x>-v.valleyWidth/2&&brute.x< -550);
  const copy=v.restore(JSON.parse(JSON.stringify(w)));
  assert.equal(copy.actors.find(a=>a.raid).x,brute.x);
  run(copy,85);run(w,85);
  assert.equal(JSON.stringify(copy),JSON.stringify(w));
});

function cottageWeather(seed,weather){
  const w=v.create(seed);
  w.weather=weather;w.forecast=550;w.nextAttack=10000;
  w.actors=w.actors.filter(a=>a.role);
  w.actors.forEach((a,i)=>{a.x=-144+i;a.inside=true});
  return w;
}

test('repairs restore one point per second of hammering, including the final strike',()=>{
  const w=cottageWeather(42,'Clear'),h=w.houses[0];
  const carpenter=w.actors.find(a=>a.role==='Carpenter');
  w.actors=[carpenter];w.wood=1;carpenter.x=h.x+55;carpenter.hunger=0;
  h.health=60;h.tiles=true;h.scorch=true;
  run(w,15);
  assert.equal(h.health,60);
  assert.equal(w.wood,1);
  for(let i=0;i<30&&!carpenter.task?.work;i++)v.tick(w);
  assert.equal(carpenter.task.job,'repair');
  assert.equal(carpenter.task.work,1);
  for(let tick=1;tick<=400;tick++){
    if(tick>1)v.tick(w);
    assert.equal(h.health,60+Math.floor(tick/10));
    assert.equal(carpenter.swing===w.tick,tick%10===0);
    assert.equal(w.wood,0);
    assert.equal(w.stats.repairs,tick===400?1:0);
    if(tick<400)assert.ok(h.tiles&&h.scorch);
  }
  assert.equal(carpenter.swingJob,'repair');
  assert.ok(!h.tiles&&!h.scorch);
  assert.equal(h.repairTicks,undefined);
  assert.equal(w.events.filter(e=>e.msg.includes('restored the roof')).length,1);
});

test('a storm and reload preserve partial work above the normal repair threshold',()=>{
  const w=cottageWeather(12,'Clear'),h=w.houses[0];
  w.actors=w.actors.filter(a=>a.role==='Carpenter');
  w.wood=1;h.health=85;
  run(w,25);
  assert.equal(h.health,87);
  assert.equal(w.wood,0);
  w.weather='Storm';
  run(w,20);
  assert.ok(w.actors[0].inside);
  assert.equal(h.health,87);
  const copy=v.restore(JSON.parse(JSON.stringify(w)));
  for(const world of [w,copy]){
    world.weather='Clear';
    run(world,4);
    assert.equal(world.houses[0].health,87);
    run(world,1);
    assert.equal(world.houses[0].health,88);
    run(world,120);
    assert.equal(world.houses[0].health,100);
    assert.equal(world.stats.repairs,1);
    assert.equal(world.wood,0);
  }
  assert.equal(JSON.stringify(w),JSON.stringify(copy));
});

test('lightning hits the roof, occupants evacuate, fetch water and repair the fire damage',()=>{
  const w=cottageWeather(28,'Storm'),h=w.houses[0];
  w.seed=weatherSeeds.roofStrike;
  run(w,60);
  assert.equal(w.lightning,w.tick);
  assert.equal(w.strikeX,h.x-14);
  assert.equal(w.strikeY,v.ground(h.x)-68);
  assert.ok(h.fire>0&&h.scorch);
  assert.equal(w.actors.filter(a=>a.task?.job==='douse').length,2);
  const hit=h.health;
  const copy=v.restore(JSON.parse(JSON.stringify(w)));
  let filled=false,threw=false;
  // Include the walk back to shelter after the second bucket lands.
  const response=130;
  for(let i=0;i<response;i++){
    if(h.fire)assert.ok(!w.actors.some(p=>p.inside));
    v.tick(w);
    if(w.actors.some(a=>a.task?.phase==='carry'&&a.x>=-18&&a.x<=50))filled=true;
    if(w.fx.some(f=>f.type==='bucket'&&f.end===h.x-14))threw=true;
  }
  run(copy,response);
  assert.equal(JSON.stringify(copy),JSON.stringify(w));
  assert.ok(filled&&threw&&!h.fire&&h.health<hit);
  assert.ok(w.events.some(e=>e.msg.includes('put out the fire')));
  const damaged=h.health;
  w.weather='Clear';w.forecast=1000;
  run(w,65);
  assert.ok(h.health>damaged&&h.health<=damaged+6&&h.scorch);
  // Keep the roof repair free of wedding and friendly fire interruptions.
  w.family.nextCourt=w.nextHunt=1000;
  run(w,(100-h.health)*10);
  assert.equal(h.health,100);
  assert.ok(!h.scorch&&w.stats.repairs>0);
});

function unattended(weather){
  const w=cottageWeather(1,weather);
  w.seed=weatherSeeds.embers;
  w.actors=[];w.trees=[];w.forecast=1000;w.nextGust=500;w.food=0;
  w.houses[0].fire=60;
  return w;
}

test('rain buys time but unattended fires destroy even reinforced cottages',()=>{
  for(const [weather,duration] of [['Clear',50],['Rain',68],['Wind',40],['Snow',68]]){
    const w=unattended(weather),h=w.houses[0];
    h.scorch=true;h.armor=3;
    const {estimatedSecondsUntilCollapse}=require('../src/construction');
    assert.equal(estimatedSecondsUntilCollapse(w,h),duration);
    run(w,200);
    assert.equal(h.health,weather==='Wind'?50:weather==='Clear'?60:70);
    assert.ok(h.fire);
    run(w,duration*10-201);
    assert.equal(estimatedSecondsUntilCollapse(w,h),.1);
    assert.ok(h.fire);
    v.tick(w);
    assert.equal(h.burnedAt,w.tick);
    assert.equal(h.health,0);
    assert.equal(h.build,0);
    assert.ok(!h.fire&&!h.armor&&!h.scorch);
    assert.ok(w.events.some(e=>e.msg.includes('burned to the ground')));
  }
});

test('wind can carry embers directly between the central cottages',()=>{
  for(const weather of ['Wind','Clear']){
    const w=unattended(weather);
    w.houses[1].build=10;
    run(w,110);
    assert.equal(!!w.houses[1].fire,weather==='Wind');
  }
});

test('embers survive a save, spread via a tree, and leave a stump that regrows',()=>{
  const w=cottageWeather(1,'Clear');
  w.seed=weatherSeeds.embers;
  w.actors=[];w.forecast=1000;w.food=0;
  w.trees=w.trees.filter(t=>t.x===-229);
  const tree=w.trees[0],near=w.houses[2],far=w.houses[5];
  // Outside direct roof-to-roof range, with an apple tree between them.
  near.x=-335;near.build=10;far.build=10;
  w.houses[0].fire=60;
  run(w,105);
  assert.ok(!tree.fire&&tree.fruit>0);
  assert.ok(w.fx.some(f=>f.type==='ember'&&f.id===tree.id));
  const copy=v.restore(JSON.parse(JSON.stringify(w)));
  run(w,5);
  assert.ok(tree.fire&&!near.fire);
  assert.equal(tree.fruit,0);
  run(w,110);run(copy,115);
  assert.equal(JSON.stringify(copy),JSON.stringify(w));
  assert.ok(near.fire&&!far.fire);
  run(w,170);
  assert.equal(tree.burnedAt,w.tick);
  assert.equal(tree.size,0);
  run(w,340);
  assert.equal(tree.size,0);
  run(w,30);
  assert.ok(tree.size>0&&!tree.fire);
  assert.equal(far.health,100);
});

test('saplings take 1,334 dry or 667 wet seconds to mature, even with a locked sky',()=>{
  const {nature}=require('../src/environment');
  for(const [weather,seconds] of [['Clear',1334],['Rain',667],['Snow',667]]){
    const w=v.create(9),tree=w.trees[0];
    v.setTimeLock(w,true);
    w.weather=weather;tree.size=0;
    for(let i=1;i<=seconds;i++){
      w.tick+=10;nature(w);
      if(i===300)assert.ok(Math.abs(tree.size-(weather==='Clear'?.225:.45))<1e-10);
      if(i===seconds-1)assert.ok(tree.size<1);
    }
    assert.equal(tree.size,1);
  }
});

test('trees burn for 28 dry or 38 wet seconds, even across a mid-interval save',()=>{
  for(const [weather,seconds] of [['Clear',28],['Wind',28],['Rain',38],['Snow',38]]){
    const w=unattended(weather);
    delete w.houses[0].fire;
    const tree=v.create(9).trees[0];
    w.trees=[Object.assign(tree,{fire:30,fireAge:0,spread:true})];
    run(w,15);
    const copy=v.restore(structuredClone(w));
    run(copy,seconds*10-16);
    assert.ok(copy.trees[0].fire);
    v.tick(copy);
    assert.equal(copy.trees[0].burnedAt,seconds*10);
  }
});

test('a bucket saves a burning tree and leaves it soaked',()=>{
  const w=cottageWeather(2,'Clear'),tree=w.trees.find(t=>t.x===-229);
  w.actors=w.actors.slice(0,1);
  w.actors[0].x=16;
  tree.fire=30;tree.fruit=0;
  run(w,130);
  assert.ok(!tree.fire&&tree.size===1&&tree.soakedUntil>w.tick);
  assert.ok(w.events.some(e=>e.msg.includes('put out the fire at the apple tree')));
});

test('residents save the last timber for a rebuild they can finish, even without shelter',()=>{
  for(const sheltered of [true,false]){
    const w=cottageWeather(432,'Clear'),[near,far,other]=w.houses;
    const a=w.actors.find(p=>p.role==='Carpenter');
    w.actors=[a];a.x=near.x;a.inside=false;a.hunger=0;
    w.tick=50;w.wood=1;w.mine.ore=0;
    Object.assign(near,{burnedAt:0,build:8,health:80,ironPaid:true});
    Object.assign(far,{burnedAt:0,build:9,health:90,ironPaid:true});
    if(sheltered)other.build=10;
    v.tick(w);
    assert.equal(a.task.id,far.id);
    run(w,180);
    assert.equal(far.build,10);
    assert.equal(near.health,80);
    assert.equal(w.wood,0);
  }
});

test('a lone carpenter can rebuild the last home from zero food and timber',()=>{
  const w=cottageWeather(432,'Clear'),h=w.houses[0];
  w.houses[1].build=0; // No quicker half-built cottage to finish first.
  w.actors=w.actors.filter(a=>a.role==='Carpenter');
  w.food=0;w.wood=0;w.forecast=10000;
  w.actors[0].x=h.x;
  h.fire=60;h.health=2;
  run(w,20);
  assert.equal(h.build,0);
  assert.equal(h.burnedAt,20);
  assert.ok(!w.actors[0].inside);
  let spent=0,points=0;
  for(let i=0;i<4000&&h.build<10;i++){
    const {wood}=w,{build,health}=h;
    v.tick(w);
    if(w.wood<wood)spent+=wood-w.wood;
    if(h.health!==health){
      assert.equal(h.health,health+1);
      points++;
    }
    if(h.build===build)continue;
    assert.equal(h.build,build+1);
    assert.equal(spent,h.build);
    assert.equal(h.health,h.build*10);
    if(h.build<10)assert.equal(h.burnedAt,20);
  }
  assert.equal(h.build,10);
  assert.equal(points,100);
  assert.equal(spent,10);
  assert.equal(h.burnedAt,undefined);
  assert.equal(w.stats.repairs,0);
  assert.ok(w.events.some(e=>e.msg.includes('finished rebuilding cottage 1')));
});

test('rebuilding advances one section per 25 work ticks with the same breaks as a new build',()=>{
  const w=cottageWeather(432,'Clear'),h=w.houses[0];
  w.houses[1].build=0;
  w.actors=w.actors.filter(a=>a.role==='Carpenter');
  w.actors[0].x=h.x;
  w.actors[0].hunger=0;
  w.tick=50;w.forecast=2000;w.wood=10;w.food=0;
  Object.assign(h,{burnedAt:0,health:0,build:0});
  for(let tick=1;tick<=277;tick++){
    // Measure uninterrupted work. A passing monster can scare the builder away.
    w.actors=w.actors.filter(a=>a.group!=='monster');
    v.tick(w);
    const section=Math.floor((tick-1)/28),phase=(tick-1)%28+1;
    assert.equal(h.health,10*section+Math.min(10,Math.floor(phase*10/25)));
    assert.equal(h.build,section+Number(phase>=25));
    assert.equal(w.wood,9-section);
    assert.equal(w.actors[0].swing===w.tick,[4,13,22].includes(phase));
    assert.equal(h.burnedAt===undefined,tick===277);
  }
  assert.equal(w.stats.built,1);
  assert.equal(w.stats.repairs,0);
});

test('an interrupted rebuild retains a partly used timber and fractional strike after reload',()=>{
  const w=cottageWeather(1,'Clear'),h=w.houses[0];
  w.houses[1].build=0;
  w.actors=w.actors.filter(a=>a.role==='Carpenter');
  w.actors[0].x=h.x;
  w.tick=50;w.wood=1;
  Object.assign(h,{burnedAt:0,health:40,build:4});
  run(w,8);
  assert.equal(h.health,43);
  assert.equal(h.repairTicks,2);
  assert.equal(w.wood,0);
  w.actors[0].task=null;
  const copy=v.restore(JSON.parse(JSON.stringify(w)));
  for(const world of [w,copy]){
    run(world,1);assert.equal(world.houses[0].health,43);
    run(world,1);assert.equal(world.houses[0].health,44);
    run(world,15);assert.equal(world.houses[0].health,50);
    run(world,15);assert.equal(world.houses[0].health,50);
    assert.equal(world.wood,0);
  }
  assert.equal(JSON.stringify(copy),JSON.stringify(w));
});
