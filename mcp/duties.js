'use strict';
const v=require('../src/world');

// Describe the unit of work behind each estimate, including duties that
// have no target yet. All durations below use simulation seconds.
const cycles={
  auto:['Choose one village job','one automatically chosen job'],
  guard:['Patrol and defend the village','one patrol leg'],
  harvest:['Harvest ripe crops','one basket delivered'],
  pick_apples:['Pick apples','one basket delivered'],
  plant:['Plant crops','one plot planted'],
  water:['Water crops','one plot watered'],
  weed:['Weed crops','one plot weeded'],
  chop_wood:['Chop timber','one tree felled and timber delivered'],
  mine:['Mine iron','one load delivered'],
  repair:['Repair a cottage','one cottage repaired'],
  rebuild:['Rebuild a cottage','one cottage rebuilt'],
  build:['Build a cottage','one cottage completed'],
  sleep:['Sleep until reassigned','full rest, then keep sleeping until reassigned'],
  eat_supper:['Eat supper','one meal from the village pantry'],
  light_lantern:['Light a lantern','one path or porch lantern lit'],
  fight_fire:['Fight a cottage or tree fire','one fire, including repeat bucket trips'],
  rescue:['Help a wounded or collapsed villager up','one villager rescued'],
  attend_funeral:['Attend a funeral','the end of a service reached in time']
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
  // Before the village has chosen a job, allow for a long walk and rebuild.
  if(id==='auto')return walk(-v.entry,v.entry)+100;
  if(id==='fight_fire'){
    // A bucket is a single trip from the stream to a burning tree or house.
    const stream=25;
    const fire=t?.id?[...w.houses,...w.trees].find(b=>b.id===t.id):t;
    const leg=fire?Math.abs(stream-fire.x)/33:v.entry/33;
    const first=t?.phase==='carry'?Math.abs(a.x-(fire?.x??t.x))/33+1.1:
      Math.abs(a.x-stream)/35+leg+2;
    return first+((fire?.fire??60)>30?2*leg+2:0);
  }
  if(id==='rescue'){
    const patient=t&&w.actors.find(p=>p.id===t.id);
    if(patient?.depth){
      const approach=a.depth?0:walk(a.x,v.pitX);
      return approach+Math.max(0,patient.depth-(a.depth||0))/16+walk(v.pitX,patient.x)+v.aidTicks*v.step;
    }
    const distance=t?Math.abs(a.x-t.x)+14:v.entry*2;
    return distance/35+Math.max(0,v.aidTicks-work)*v.step;
  }
  if(id==='attend_funeral'){
    const f=w.funeral;
    const gathering=f?Math.max(0,f.start+v.funeralGather-w.tick):v.funeralGather;
    const travel=t?(Math.abs(a.x-t.x)+112)/22:v.entry*2/22;
    return Math.max(travel,gathering*v.step)+(v.funeralQuiet-(f?.quiet||0))*v.step;
  }
  if(id==='guard'){
    // Patrol legs vary from 66 to 188 units. A new arrival walks in first.
    const distance=a.route?.x===undefined?188:Math.abs(a.x-a.route.x);
    return distance/12+Math.max(0,Math.abs(a.x)-610)/22+3.5;
  }
  if(id==='mine')return mineSeconds(w,a,t);
  if(id==='eat_supper'||id==='light_lantern'){
    const travel=t?walk(a.x,t.x):walk(-v.entry,v.entry);
    return travel+Math.max(0,v.workTicks[v.dutyJobs[id]]-work)*v.step;
  }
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
    hunger:Math.min(100,a.hunger+delay/v.step*v.awakeHunger)},delay};
}

// Report observations alongside the assignment so clients can weigh their
// choices even when no target is immediately available.
function context(w,a,id){
  const owner=b=>w.actors.find(p=>p.task?.id===b.id)?.kind??null;
  if(['build','repair','rebuild'].includes(id)){
    const sites=w.houses.filter(v.suitableSite[id]);
    if(id==='build')sites.splice(1); // The village expands one site at a time.
    return {stores:{timber:w.wood,iron:w.mine.ore},sites:sites.map(h=>{
      const remaining=v.projectCost(h,id);
      return {cottage:h.style+1,x:h.x,worker:owner(h),remaining,
        nextStep:{timber:h.repairTicks===undefined?1:0,iron:remaining.iron}};
    })};
  }
  if(id==='mine')return {miner:w.actors.find(p=>p.task?.job==='mine'||p.depth)?.kind??null,
    rubblePercent:w.mine.blockage?100-w.mine.blockage.cleared:0};
  if(id==='sleep')return {safeCottages:w.houses.filter(v.suitableSite.sleep).length};
  if(id==='eat_supper')return {food:w.food,portionsPerMeal:1};
  if(id==='light_lantern'){
    const lamps=v.lanterns(w);
    return {...v.lampReport(w),
      unlit:lamps.filter(l=>!l.lit).map(l=>({name:l.name,x:l.x,worker:owner(l),reachable:v.reachableLamp(w,l)}))};
  }
  if(id==='fight_fire')return {fires:[...w.houses,...w.trees].filter(b=>b.fire).map(b=>({
    x:b.x,site:b.type||'Cottage '+(b.style+1),bucketsRemaining:Math.ceil(b.fire/30),
    responders:w.actors.filter(p=>p.task?.job==='douse'&&p.task.id===b.id).map(p=>p.kind)
  }))};
  if(id==='rescue')return {patients:w.actors.filter(p=>p.down&&!p.dead).map(p=>({
    name:p.kind,x:Math.round(p.x),depth:p.depth||0,cause:p.downCause||'wounds',helper:owner(p),reachable:v.canReachPatient(w,a,p),
    secondsLeft:Math.ceil(p.down*v.step/w.speed),receivingAid:p.tendedAt===w.tick
  }))};
  if(id==='attend_funeral')return {pending:w.family.graves.filter(g=>g.pending).length,
    service:w.funeral?.name??null,mourning:!!w.funeral?.quiet,
    pathClear:w.funeral?v.clearProcession(w,a,w.funeral):undefined};
  if(id==='guard'||id==='auto')return;
  const sites=(id==='pick_apples'||id==='chop_wood'?w.trees:w.crops).filter(v.suitableSite[id]);
  const occupied=sites.map(b=>({x:b.x,worker:owner(b)})).filter(b=>b.worker);
  return {matchingSites:sites.length,occupied};
}

function duties(w,visitor,only){
  // Before login use the next entry bank, without creating an actor.
  const joined=visitor&&!visitor.dead;
  const a=joined?visitor:{agent:true,x:w.next%2?v.entry:-v.entry,rest:v.restMax,life:10};
  const next=afterTrip(w,a);
  const jobs=v.dutyTasks(w,next.a,true);
  const hold=v.dutyHold(a);
  let chosen;
  if(a.duty==='auto'&&a.task&&!a.autoAfterTrip){
    chosen=a.cargo?.duty||Object.keys(v.dutyJobs).find(key=>v.dutyJobs[key]===a.task.job);
    if(a.task.job==='build')chosen=w.houses.some(h=>h.id===a.task.id&&h.burnedAt!==undefined)?'rebuild':'build';
  }
  return (only?[only]:Object.keys(v.dutyJobs)).map(requested=>{
    const id=requested==='auto'&&chosen?chosen:requested;
    const [label,estimateFor]=cycles[id];
    const hauling=a.cargo?.duty===id&&a.task?.job==='deliver';
    const active=a.task&&(hauling||a.task.job===v.dutyJobs[id]&&
      (a.duty===id||chosen===id||id==='mine'&&a.task.phase!=='approach'));
    const t=active?a.task:jobs[id];
    const waiting=!joined||w.paused||(!active&&hold)||!t;
    const resting=active&&id==='sleep'&&a.inside&&a.rested&&a.rest===v.restMax;
    const outdoorBreak=id==='sleep'&&a.duty==='sleep'&&!t&&!hold&&a.travel===undefined;
    const showActivity=outdoorBreak||active&&(a.vigil||id==='sleep'&&a.inside);
    const seconds=resting?60:active?duration(w,a,id,t,hauling):next.delay+duration(w,next.a,id,t,false);
    // Round up after allowing for positioning, target checks and tick latency.
    const estimatedSeconds=Math.ceil((seconds*1.25+2)/w.speed)+1;
    return {id:requested,chosenDuty:requested==='auto'?chosen:undefined,
      claim:active?v.workClaim(w,a):undefined,conflict:requested===a.duty?a.conflict:undefined,
      description:showActivity?a.action:t?.label||label,x:t?.x,estimatedSeconds,
      estimateFor:resting?'check in at full rest, sleeping until reassigned':estimateFor,
      state:waiting?'waiting':active?'active':'ready',context:context(w,a,id)};
  });
}
module.exports=duties;
