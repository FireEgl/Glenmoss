'use strict';
const v=require('../src/world');
const Work=require('../src/work');
const {speed,workTicks}=Work;

// Describe the unit of work behind each estimate, including duties that
// have no target yet.
const cycles={
  auto:['Passive break only. Read a book or take a stroll.','one reading break or stroll, with no village work'],
  guard:['Guards patrol the village and use crossbows to kill monsters.','one patrol leg'],
  harvest:['Harvest ripe crops','one basket delivered'],
  pick_apples:['Pick apples','one basket delivered'],
  collect_eggs:['Collect eggs for food','up to 3 eggs from one nest delivered, 1 food each'],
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
// Plan in simulation ticks and convert to real seconds only at the boundary.
// Each leg uses the same walking speed as the worker, including birthdays en route.
function mineTicks(w,a,t,delay=0){
  return Work.mineTripTicks(w,a,t,{entrance:v.pitX,drop:v.deliveryX(w,v.pitX),delay});
}
function afterTravel(a,x,ticks){
  return {...a,x,rest:Work.afterAwake(a.rest,ticks),hunger:Work.hungerAfter(a.hunger,ticks)};
}
function duration(w,a,id,t,hauling,delay=0){
  // A new arrival walks to the edge before switching to the job's pace.
  if(Math.abs(a.x)>v.edge){
    const x=Math.sign(a.x)*v.edge;
    const entry=Work.travelTicks(w,a,a.x-x,speed.home,delay);
    return entry+duration(w,afterTravel(a,x,entry),id,t,hauling,delay+entry);
  }
  const done=t?.work||0;
  const walk=(from,to,rate,elapsed=0)=>Work.travelTicks(w,a,to-from,rate,delay+elapsed);
  const pace=Work.workSpeed(speed.walk,a.hunger);
  const delivery=(x,elapsed)=>walk(x,v.deliveryX(w,x),pace,elapsed)+workTicks.deliver;
  if(hauling)return walk(a.x,t.x,pace)+Math.max(0,workTicks.deliver-done);
  if(id==='auto')return walk(a.x,t.x,speed.leisure)+Math.max(0,workTicks.leisure-done);
  if(id==='mine')return mineTicks(w,a,t,delay);
  if(id==='fight_fire'){
    const fire=t?.id?[...w.houses,...w.trees].find(b=>b.id===t.id):undefined;
    const stream=Work.streamX(a.style),target=fire?Work.douseX(fire,a.style):-v.entry;
    const carrying=t?.phase==='carry';
    let ticks=carrying?walk(a.x,target,speed.bucket):
      walk(a.x,stream,speed.toWater)+Math.max(0,workTicks.fill-done);
    if(!carrying)ticks+=walk(stream,target,speed.bucket,ticks);
    ticks+=Math.max(0,workTicks.douse-(carrying?done:0));
    if((fire?.fire??60)>30){
      ticks+=walk(target,stream,speed.toWater,ticks)+workTicks.fill;
      ticks+=walk(stream,target,speed.bucket,ticks)+workTicks.douse;
    }
    return ticks;
  }
  if(id==='rescue'){
    const patient=t&&w.actors.find(p=>p.id===t.id);
    const aid=Math.max(0,v.aidTicks-done);
    if(patient?.depth){
      const approach=a.depth?0:walk(a.x,v.pitX,speed.run);
      return approach+Work.climbTicks(patient.depth-(a.depth||0))+
        walk(a.depth?a.x:v.pitX,patient.x,speed.run)+aid;
    }
    const distance=t?Math.abs(a.x-t.x)+14:v.entry*2;
    return walk(0,distance,speed.run)+aid;
  }
  if(id==='attend_funeral'){
    const f=w.funeral;
    const gathering=f?Math.max(0,f.start+v.funeralGather-w.tick):v.funeralGather;
    // Leave room for the mourner's spot on the far side of the grave.
    const travel=walk(0,t?Math.abs(a.x-t.x)+112:v.entry*2,speed.procession);
    return Math.max(travel,gathering)+v.funeralQuiet-(f?.quiet||0);
  }
  if(id==='guard'){
    const rate=Work.workSpeed(t.pace??a.route.pace,a.hunger);
    return walk(a.x,t.x,rate);
  }
  if(id==='eat_supper'||id==='light_lantern'){
    const rate=id==='light_lantern'?speed.lantern:pace;
    const travel=t?walk(a.x,t.x,rate):walk(-v.entry,v.entry,rate);
    return travel+Math.max(0,workTicks[v.dutyJobs[id]]-done);
  }
  const house=w.houses.find(h=>h.id===t?.id);
  // Without a target, allow for the farthest potential site and its return
  // trip. Waiting for that site to become available has no fixed duration.
  const fruit=id==='pick_apples'||id==='chop_wood';
  const supplies=fruit||id==='harvest'||id==='collect_eggs';
  const sites=fruit?w.trees:id==='collect_eggs'?w.nests:['build','repair','rebuild','sleep'].includes(id)?w.houses:w.crops;
  const work=workTicks[v.dutyJobs[id]]||0;
  const trip=x=>{
    const outward=walk(a.x,x,id==='sleep'?speed.home:pace);
    return outward+(supplies?delivery(x,outward+work-done):0);
  };
  const travel=t?trip(t.x):Math.max(0,...sites.map(b=>trip(b.x)));
  if(id==='sleep'){
    const deficit=v.restMax-Work.afterAwake(Work.unassistedRest(a),travel);
    return travel+Math.max(v.minNap-done,Math.ceil(deficit/Work.restGain));
  }
  if(id==='repair'){
    const strikes=Math.max(1,Math.ceil(100-(house?.health||0)));
    return travel+strikes*workTicks.repair-(house?.repairTicks||0);
  }
  if(id==='build'||id==='rebuild')return travel+Work.constructionTicks(house,done);
  return travel+Math.max(0,work-done);
}

// New orders given underground or while hauling start from the drop-off.
// Include this known delay even though the next target may still change.
function afterTrip(w,a){
  const t=a.task;
  const mining=t?.job==='mine'&&t.phase!=='approach';
  if(!mining&&t?.job!=='deliver')return {a,delay:0};
  const x=mining?v.deliveryX(w,v.pitX):t.x;
  const delay=mining?mineTicks(w,a,t):duration(w,a,a.cargo?.duty,t,true);
  return {a:{...afterTravel(a,x,delay),depth:0,cargo:null,task:null},delay};
}

// Report observations alongside the assignment so clients can weigh their
// choices even when no target is immediately available.
function context(w,a,id){
  const owner=b=>w.actors.find(p=>p.task?.id===b.id)?.kind??null;
  if(v.isProject(id)){
    return {stores:{timber:w.wood,iron:w.mine.ore},sites:w.houses.filter(v.suitableSite[id]).map(h=>({
      cottage:h.style+1,x:h.x,worker:owner(h),remaining:v.projectCost(h,id),nextStep:v.nextSection(h)
    }))};
  }
  if(id==='mine')return {tunnels:v.mineTunnels(w)};
  if(id==='sleep')return {safeCottages:w.houses.filter(v.suitableSite.sleep).length};
  if(id==='eat_supper')return {food:w.food,portionsPerMeal:1,reservedForAid:v.reservedMeals(w)};
  if(id==='collect_eggs')return {nests:w.nests.map(n=>({x:n.x,eggs:n.eggs,worker:owner(n)}))};
  if(id==='light_lantern'){
    const lamps=v.lanterns(w);
    return {...v.lampReport(w),
      unlit:lamps.filter(l=>!l.lit).map(l=>({name:l.name,x:l.x,worker:owner(l),reachable:v.reachableLamp(w,l)}))};
  }
  if(id==='fight_fire')return {fires:[...w.houses,...w.trees].filter(b=>b.fire).map(b=>({
    x:b.x,site:b.type||'Cottage '+(b.style+1),cottage:b.type?undefined:b.style+1,bucketsRemaining:Math.ceil(b.fire/30),
    responders:w.actors.filter(p=>p.task?.job==='douse'&&p.task.id===b.id).map(p=>p.kind)
  }))};
  if(id==='rescue')return {foodInStores:w.food,patients:w.actors.filter(p=>p.down&&!p.dead).map(p=>({
    name:p.kind,x:Math.round(p.x),depth:p.depth||0,cause:p.downCause||'wounds',helper:owner(p),reachable:v.canReachPatient(w,a,p),
    foodRequired:p.downCause==='hunger'?1:0,...v.rescueTimers(p,w.speed),receivingAid:p.tendedAt===w.tick
  }))};
  if(id==='attend_funeral')return {pending:w.family.graves.filter(g=>g.pending).length,
    service:w.funeral?.name??null,mourning:!!w.funeral?.quiet,
    pathClear:w.funeral?v.clearProcession(w,a,w.funeral):undefined};
  if(id==='guard'||id==='auto')return;
  const orchard=id==='pick_apples'||id==='chop_wood';
  const sites=(orchard?w.trees:v.farmPlots(w)).filter(v.suitableSite[id]);
  const occupied=sites.map(b=>({x:b.x,worker:owner(b)})).filter(b=>b.worker);
  return {matchingSites:sites.length,occupied,...(!orchard&&v.season(w)==='Winter'?{frozen:true}:{})};
}

function duties(w,visitor,only){
  // Before login use the next entry bank, without creating an actor.
  const joined=visitor&&!visitor.dead;
  const a=joined?visitor:{agent:true,age:Work.visitorAge,style:5,hunger:0,x:w.next%2?v.entry:-v.entry,rest:v.restMax,life:10};
  const next=afterTrip(w,a);
  const jobs=v.dutyTasks(w,next.a,true);
  return (only?[only]:Object.keys(v.dutyJobs)).map(id=>{
    const [label,estimateFor]=cycles[id];
    const hold=v.dutyHold(a,id);
    const hauling=a.cargo?.duty===id&&a.task?.job==='deliver';
    const active=a.task&&(hauling||a.task.job===v.dutyJobs[id]&&
      (a.duty===id||id==='mine'&&a.task.phase!=='approach'));
    const t=active?a.task:jobs[id];
    const cottage=a.duty===id?a.dutyCottage:undefined;
    // A claim can delay the start, but the client already chose the walk
    // and the amount of work. Don't estimate a trip to a different site.
    const site=cottage===undefined?undefined:v.cottageByNumber(w,cottage);
    const waiting=!joined||w.paused||(!active&&hold)||!t||t.blockedBy||id==='guard'&&a.guardRest;
    const resting=active&&id==='sleep'&&a.inside&&a.rested&&a.rest===v.restMax;
    const outdoorBreak=id==='sleep'&&a.duty==='sleep'&&!t&&!hold&&a.travel===undefined;
    const showActivity=outdoorBreak||active&&(a.vigil||id==='sleep'&&a.inside);
    const describeDuty=id==='auto'||id==='guard'&&!active;
    const ticks=resting?60/v.step:active?duration(w,a,id,t,hauling):
      next.delay+duration(w,next.a,id,t||site,false,next.delay);
    // Round up after allowing for positioning, target checks and tick latency.
    const estimatedSeconds=Math.ceil((ticks*v.step*1.25+2)/w.speed)+1;
    return {id,cottage,activity:id==='auto'?t.activity:undefined,
      claim:active?v.workClaim(w,a):undefined,conflict:id===a.duty?a.conflict:undefined,
      description:describeDuty?label:showActivity?a.action:t?.label||label,x:site?.x??t?.x,estimatedSeconds,
      estimateFor:resting?'check in at full rest, sleeping until reassigned':estimateFor,
      state:waiting?'waiting':active?'active':'ready',context:context(w,a,id)};
  });
}
module.exports=duties;
