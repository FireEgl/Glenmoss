'use strict';
const v=require('../src/world');

// Describe the unit of work behind each estimate, including duties that
// have no target yet. All durations below use simulation seconds.
const cycles={
  auto:['Help wherever needed','review ongoing work'],
  guard:['Patrol and defend the village','one patrol leg'],
  harvest:['Harvest ripe crops','one basket delivered','An unclaimed ripe crop'],
  pick_apples:['Pick apples','one basket delivered','An unclaimed fruiting tree'],
  plant:['Plant crops','one plot planted','An empty plot'],
  water:['Water crops','one plot watered','A growing crop needing water'],
  weed:['Weed crops','one plot weeded','An unclaimed growing crop'],
  chop_wood:['Chop timber','one tree felled and timber delivered','An unclaimed mature tree'],
  mine:['Mine iron','one load delivered','The current miner to leave the shaft'],
  repair:['Repair a cottage','one cottage repaired','A free damaged cottage and materials'],
  rebuild:['Rebuild a cottage','one cottage rebuilt','A free ruin and materials'],
  build:['Build a cottage','one cottage completed','A free construction site and materials'],
  sleep:['Sleep until rested','one nap, then resume the previous duty','A safe cottage']
};
// Even a hungry visitor walks a little faster than 15 units per second.
const walk=(x,y)=>Math.abs(x-y)/15;
const delivery=(w,x)=>walk(x,v.deliveryX(w,x))+v.workTicks.deliver*v.step;

function mineSeconds(w,a,t){
  const m=w.mine,phase=t?.phase||'approach';
  const d=m.drives[t?.index]||m.drives.at(-1);
  const length=Math.abs(d.offset),depth=a.depth||0;
  // Budget a strike every six ticks, plus movement between strikes.
  const climb=y=>Math.ceil(Math.max(0,y)/1.65)*v.step;
  const strikes=n=>Math.ceil(Math.max(0,n))*6*v.step;
  let seconds=delivery(w,v.pitX)+climb(phase==='up'?depth:d.level);
  if(phase==='up'||phase==='collapse')return seconds;
  if(phase==='return')return seconds+walk(a.x,v.pitX);
  seconds+=length/16+22*v.step;
  if(phase==='extract')return seconds;
  seconds+=Math.max(0,length-(phase==='dig'?Math.abs(a.x-v.pitX):0))/18+
    strikes((length-d.dug)/7);
  if(phase==='dig')return seconds;
  seconds+=climb(d.level-(phase==='down'?depth:0))+strikes((d.level-m.depth)/6);
  if(m.blockage)seconds+=strikes((100-m.blockage.cleared)/10);
  return seconds+(phase==='approach'?walk(a.x,v.pitX):0);
}

function duration(w,a,id,t,hauling){
  const work=t?.work||0;
  if(hauling)return delivery(w,a.x);
  if(id==='auto')return 60;
  if(id==='guard'){
    // Patrol legs vary from 66 to 188 units. A new arrival walks in first.
    // Patrol planning happens after the meal check, even on a new order.
    const eat=w.food&&a.hunger>=70&&t?.job!=='patrol';
    const start=eat?v.deliveryX(w,a.x):a.x;
    const meal=eat?walk(a.x,start)+v.workTicks.eat*v.step:0;
    const distance=a.route?.x===undefined?188:Math.abs(start-a.route.x);
    return meal+distance/12+Math.max(0,Math.abs(a.x)-610)/22+3.5;
  }
  if(id==='mine')return mineSeconds(w,a,t);
  const house=w.houses.find(h=>h.id===t?.id);
  // Without a target, allow for the farthest potential site and its return
  // trip. Waiting for that site to become available has no fixed duration.
  const fruit=id==='pick_apples'||id==='chop_wood';
  const supplies=fruit||id==='harvest';
  const sites=fruit?w.trees:['build','repair','rebuild','sleep'].includes(id)?w.houses:w.crops;
  const trip=x=>walk(a.x,x)+(supplies?delivery(w,x):0);
  const travel=t?trip(t.x):Math.max(0,...sites.map(b=>trip(b.x)));
  if(id==='sleep'){
    const deficit=Math.min(v.restMax,v.restMax-a.rest+Math.ceil(travel/v.step));
    return travel+Math.max(v.minNap-work,Math.ceil(deficit/2))*v.step;
  }
  if(id==='repair'||id==='rebuild')return travel+Math.max(1,100-(house?.health||0));
  if(id==='build'){
    const sections=10-(house?.build||0);
    return travel+sections*(v.workTicks.build*v.step+.4)-work*v.step;
  }
  return travel+(v.workTicks[v.dutyJobs[id]]-work)*v.step;
}

// New orders given underground or while hauling start from the drop-off.
// Include this known delay even though the next target may still change.
function afterTrip(w,a){
  const t=a.task;
  const mining=t?.job==='mine'&&t.phase!=='approach';
  if(!mining&&t?.job!=='deliver')return {a,delay:0};
  const x=mining?v.deliveryX(w,v.pitX):t.x;
  const delay=mining?mineSeconds(w,a,t):walk(a.x,x)+v.workTicks.deliver*v.step;
  return {a:{...a,x,depth:0,cargo:null,task:null,rest:Math.max(0,a.rest-delay/v.step),
    hunger:a.hunger+delay/v.step*.143},delay};
}

function duties(w,visitor,only){
  // Before login use the next entry bank, without creating an actor.
  const joined=visitor&&!visitor.dead;
  const a=joined?visitor:{agent:true,x:w.next%2?v.entry:-v.entry,rest:v.restMax};
  const next=afterTrip(w,a);
  const jobs=v.dutyTasks(w,next.a,true);
  const hold=v.dutyHold(a);
  return (only?[only]:Object.keys(v.dutyJobs)).map(id=>{
    const [label,estimateFor,missing]=cycles[id];
    const hauling=a.cargo?.duty===id&&a.task?.job==='deliver';
    const active=a.task&&(hauling||a.task.job===v.dutyJobs[id]&&
      (a.duty===id||id==='mine'&&a.task.phase!=='approach'));
    const t=active?a.task:jobs[id];
    const waitingFor=!joined?'Login':(!active&&hold)||(!t&&missing)||(w.paused?'Simulation to resume':undefined);
    const seconds=active?duration(w,a,id,t,hauling):next.delay+duration(w,next.a,id,t,false);
    // Round up after allowing for positioning, target checks and tick latency.
    const estimatedSeconds=Math.ceil((seconds*1.25+2)/w.speed)+1;
    const info={id,description:t?.label||label,x:t?.x,estimatedSeconds,estimateFor,
      state:waitingFor?'waiting':active?'active':'ready',waitingFor};
    if((id==='build'||id==='rebuild')&&t){
      const h=w.houses.find(b=>b.id===t.id);
      const short=10-h.build-(h.repairTicks===undefined?0:1)-w.wood;
      if(short>0)info.extraTimberNeeded=short;
    }
    return info;
  });
}
module.exports=duties;
