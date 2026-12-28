/* World geometry, calendar, seeded randomness, actor factories and shared predicates. */
const GlenmossCore = (() => {
  const {appleCount,standing,safeHome,harvestGrowth,growing}=typeof module!=='undefined'?require('./catalog'):GlenmossCatalog;
  const Work=typeof module!=='undefined'?require('./work'):GlenmossWork;
  const {step,speed,restMax}=Work;

  const hour=9,edge=610;
  // The camera never sees past these banks, even in whole-valley mode.
  // Leave space beyond them for the widest monster sprite and its glow.
  const valleyWidth=1284,entry=valleyWidth/2+38;
  const clamp = (x,a,b) => Math.min(b,Math.max(a,x));
  // Jobs, movement and animation always run on w.tick. Only daylight and
  // calendar events switch clocks. Keep exact seconds when switching back.
  const daySeconds=86400,secondsPerTick=3600*step/hour;
  const cycleSeconds=w=>8*3600+w.tick*secondsPerTick;
  const clockSeconds=w=>w.timeLock?.seconds??w.localClock?.seconds??(cycleSeconds(w)+(w.clockOffset||0));
  const time=w=>(clockSeconds(w)%daySeconds)/3600;
  const day=w=>1+Math.floor(clockSeconds(w)/daySeconds);
  const dawn=5.6, nightfall=18.6;
  const dark = w => time(w) >= nightfall || time(w) < dawn;
  // Long phases can span many lifetimes. Measure continuous daylight or
  // darkness in work ticks, whether the sky is locked or moving in real time.
  const nightHours=24-(nightfall-dawn);
  const normalNight=Math.round(nightHours*hour/step),normalDay=Math.round((24-nightHours)*hour/step);
  const extended=w=>w.phaseStart!==undefined&&w.tick-w.phaseStart>=(dark(w)?normalNight:normalDay);
  const daylightLeft=w=>w.timeLock?Infinity:(nightfall-time(w))*(w.localClock?3600*w.speed:hour);
  const wet = w => ['Rain','Storm','Snow'].includes(w.weather);
  const seasons=['Spring','Summer','Autumn','Winter'];
  // Only the owner of the simulation clock reads the calendar. Connected
  // windows use the same saved season even across different time zones.
  const season = w => w.realSeason??seasons[Math.floor((day(w)-1)/3)%4];
  const farmPlots=w=>season(w)==='Winter'?[]:w.crops;
  const readyOrchard=t=>!t.fire&&(t.fruit>=3||!!t.windfall);
  function clearApples(t){
    t.fruit=0;
    delete t.windfall;
  }
  const pick = (w,a) => a[Math.floor(rand(w)*a.length)];
  function rand(w) {
    w.seed = (Math.imul(w.seed,1664525) + 1013904223) >>> 0;
    return w.seed/4294967296;
  }
  function nearest(list,x,fn = ()=>true,limit=Infinity) {
    let n=null;
    for (const a of list) {
      const d=Math.abs(a.x-x);
      if(d<limit && fn(a)){n=a;limit=d}
    }
    return n;
  }
  const hills=[[-680,-26],[-550,-26],[-526,-13],[-450,-13],[-427,0],[-354,0],[-292,0],[-269,-10],[-201,-10],[-185,-5],[-111,-5],[-94,0],[-26,0],[60,0],[69,-3],[155,-3],[190,-16],[279,-16],[304,-4],[384,-4],[400,5],[481,5],[511,-10],[562,-10],[585,-21],[680,-21]];
  function ground(x){
    if(x>=-18 && x<=50) return -Math.round(Math.sin(Math.PI*(x+18)/68)*5);
    for(let i=1;i<hills.length;i++){
      const [r,b]=hills[i];
      if(x<=r){const [l,a]=hills[i-1];return Math.round(a+(b-a)*clamp((x-l)/(r-l),0,1))}
    }
    return -21;
  }
  function stamp(w){
    return w.timeLock||w.localClock||w.clockOffset?{t:w.tick,day:day(w),hour:time(w)}:{t:w.tick};
  }
  function effect(w,obj,type,h=14,sound) {
    const event={x:obj.x,y:ground(obj.x)-(obj.alt||0)-h,type,t:w.tick};
    // Keep the source with the visible event even if it dies or changes jobs.
    if(sound)event.sound=sound;
    w.fx.push(event);
  }
  const roles=['Carpenter','Farmer','Forester','Ranger','Gardener','Builder'];
  const names=['Rowan','Pip','Fern','Ash','Mira','Bryn'];
  const arrivals=[0,1,3,2,4,5];
  // Iron braces absorb half of a hit. Round only the reported percentage.
  const cottagePercent=h=>Math.ceil(h.build<10&&h.burnedAt===undefined?h.build*10:h.health);
  // Six sound cottages produce the original encounter rate. A damaged
  // cottage contributes its remaining integrity until it becomes unsafe.
  const cottagePressure=w=>clamp(w.houses.reduce((n,h)=>n+(safeHome(h)?h.health:0),0)/(sites.length*100),0,1);
  // Only incoming settlers compete with visitors for places. Count live
  // visitors so ending a visit releases its place without any saved state.
  function population(w){
    const residents=[];
    let visitors=0;
    for(const p of w.actors){
      if(p.dead||p.group!=='person')continue;
      if(p.agent)visitors++;
      else residents.push(p);
    }
    return {residents,visitors,residentCap:w.visitorsOnly?0:Math.max(0,arrivals.length-visitors)};
  }
  const game=['Rabbit','Deer','Boar'];
  // On a long winter night, arriving game often beds down at the banks.
  // Let the ranger take a close shot there while passing on patrol.
  const winterPatrol=w=>dark(w)&&extended(w)&&season(w)==='Winter';
  // Species speed, preferred range, flight height and natural population
  const species={
    Rabbit:[12,64,0,3], Deer:[10,96,0,2], Hen:[7,40,0,2], Sheep:[7,65,0,1],
    Fox:[14,125,0,1], Squirrel:[13,70,0,1], Boar:[9,100,0,1], Frog:[8,30,0,1],
    Bluebird:[19,126,46,2], Butterfly:[8,55,15,2], Bee:[12,90,18,2], Trout:[9,26,0,2],
    'Moss blob':[10,680,0,1], 'Sporeling':[10,720,0,1], 'Stone brute':[8,740,0,1],
    'Nightwing':[21,940,45,3], 'Marsh wisp':[11,750,21,2], 'Thorn imp':[12,760,0,2],
    'Dire wolf':[18,900,0,2], 'Hollow shade':[10,880,9,2]
  };
  const animals=Object.keys(species).slice(0,12), monsters=Object.keys(species).slice(12);
  const sites=[-143,125,-322,344,-485,534];
  const fruitTrees=[-229,-56,175,-398,451];
  // The canopy and the place an apple lands share the same tree geometry.
  // Use a private seed so measuring a tree never advances the valley RNG.
  const treeHeights={'-229':103,'-249':84,'-56':66,'-202':53,'175':62,'269':88,'-274':130};
  const treeHeight=({x})=>treeHeights[x]??(62+Math.floor(rand({seed:x*x+1})*47));
  const appleOffsets=[-.26,.24,-.09,.32,.09,-.32];
  const appleX=(tree,slot)=>tree.x+appleOffsets[slot]*treeHeight(tree)*tree.size;
  const windfallX=tree=>appleX(tree,tree.windfall.slot);
  // Keep nests in the world even when the hens migrate or are killed.
  // Stable ids also let older saves add them without renumbering actors.
  const newNests=()=>[-182,185,380].map((x,i)=>({id:'nest'+i,x,eggs:0}));
  function creature(w,kind,x) {
    const spec=species[kind], bad=monsters.includes(kind);
    const a={kind,x,home:x,dir:rand(w)<.5?1:-1,alt:spec[2],goal:x,id:w.next++,
      group:bad?'monster':'animal',action:bad?'Lurking':'Wandering',cd:2+rand(w)*10,wait:rand(w)*1.7,life:kind==='Stone brute'?6:3,move:false};
    w.actors.push(a);
    return a;
  }
  function settler(w,x,i) {
    const a={id:w.next++,group:'person',kind:names[i],role:roles[i],style:i,x,alt:0,dir:i%2?-1:1,goal:x,move:false,action:'Looking around',cd:0,wait:0,life:10,hunger:15+rand(w)*40,task:null,load:''};
    w.actors.push(a);
    return a;
  }
  // Keep habitat and entry separate. The same arrival is visible to every
  // observer regardless of camera position, zoom or connection type.
  function enter(w,a,side,destination){
    a.x=side*entry;a.dir=-side;a.goal=destination;a.move=true;a.wait=0;
    a.enteredAt=w.tick;
    a.action=side<0?'Arriving from the west':'Arriving from the east';
    return a;
  }
  const pitX=-42,mining=Work.mine,tunnelNames=['east','west'];
  const villagerRunSpeed=speed.run;
  function walk(a,x,v,stop=1) {
    if(a.group==='person')v=Work.personSpeed(a.age,v);
    a.goal=clamp(x,-edge,edge);
    const d=a.goal-a.x;
    a.move=Math.abs(d)>stop;
    if (a.move) {a.dir=Math.sign(d);a.x+=a.dir*Math.min(Math.abs(d),v*step)}
    return !a.move;
  }
  const hostile=a=>a.group==='monster'&&!a.dead&&!a.retreat;
  // One world pixel is one sprite pixel. The rail sits at shoulder height.
  const crossbowRange=150,boltSpeed=22;
  function nearestHome(w,x){
    return nearest(w.houses,x,safeHome);
  }
  const exhausted=p=>!!p.down&&p.downCause==='exhaustion';
  const exposed=b=>!b.dead&&!b.hidden&&!b.inside&&!b.depth&&(!b.down||exhausted(b));
  const scorched=(w,x)=>w.trees.some(t=>t.fire&&Math.abs(t.x-x)<25)||
    w.houses.some(h=>h.fire&&Math.abs(h.x-x)<39);
  function leaveBed(a){
    delete a.bed;delete a.resting;
    a.goal=a.agent?a.x:a.home;a.wait=0;
  }

  const needsFood=w=>w.food<=30;
  const ripeCones=(w,t)=>t.type==='Pine'&&t.size>=1&&!t.fire&&w.tick>=(t.nextCones||0);
  const guardRecovery=6;
  const timberLoad=5;
  const sleepReserve=a=>a.style===3?restMax/4:restMax*.15;
  const sleepingIndoors=(w,a)=>a.napping||!a.fear&&(a.task?.job==='sleep'||a.age<2||!a.agent&&dark(w));
  // Midnight starts the numbered day. Racks can be ready before we know
  // which simulation tick will be the first one after local midnight.
  const dayTicks=daySeconds/secondsPerTick;
  function nearbyFoe(w,a){
    const guard=a.style===3;
    const foe=nearest(w.actors,a.x,b=>hostile(b)&&(
      !guard||Math.abs(b.x-a.x)<crossbowRange+(b.raid?70:23)||b.warned>w.tick||(b.raid&&(b.lastHouse||Math.abs(b.x)<166))),guard?Infinity:a.fear?134:96);
    // A ranger can fire a follow-up shot, but won't chase a fugitive across the map.
    if(foe||!guard||a.life<3)return foe;
    return nearest(w.actors,a.x,b=>b.retreat&&!b.dead&&Math.abs(b.x-a.x)<=crossbowRange);
  }

  return {hour,edge,valleyWidth,entry,clamp,daySeconds,secondsPerTick,cycleSeconds,clockSeconds,
    time,day,dawn,nightfall,dark,nightHours,extended,daylightLeft,wet,seasons,season,
    farmPlots,appleCount,readyOrchard,clearApples,pick,rand,nearest,ground,stamp,effect,
    roles,arrivals,standing,safeHome,cottagePercent,cottagePressure,population,game,
    winterPatrol,species,animals,monsters,sites,fruitTrees,treeHeight,appleX,windfallX,
    newNests,creature,settler,enter,pitX,mining,tunnelNames,villagerRunSpeed,walk,hostile,
    crossbowRange,boltSpeed,nearestHome,exhausted,exposed,scorched,leaveBed,needsFood,
    ripeCones,harvestGrowth,growing,guardRecovery,timberLoad,sleepReserve,
    sleepingIndoors,dayTicks,nearbyFoe};
})();
if(typeof module!=='undefined')module.exports=GlenmossCore;
