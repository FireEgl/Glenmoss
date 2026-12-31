'use strict';
const v=require('../src/world');
const {catalog}=require('../src/catalog');
const {mealSeconds,awakeSeconds}=require('../src/work');
const {matchingSites}=require('../src/duties');
const {estimatedSecondsUntilCollapse}=require('../src/construction');
const {rescueHelper}=require('../src/survival');
const plans=require('../src/estimates');

// Report observations alongside the assignment so clients can weigh their
// choices even when no target is immediately available.
// A single assignment includes its own supplies. The list shares one set of stores.
function context(w,a,id,single){
  const owner=b=>w.actors.find(p=>p.task?.id===b.id)?.kind;
  if(v.isProject(id)){
    return {stores:single?{timber:w.wood,iron:w.mine.ore}:undefined,sites:matchingSites(w,id).map(h=>({
      cottage:h.style+1,x:h.x,worker:owner(h),remaining:v.projectCost(h,id),nextStep:v.nextSection(h)
    }))};
  }
  if(id==='mine')return {tunnels:v.mineTunnels(w)};
  if(id==='sleep')return {safeCottages:matchingSites(w,id).length};
  if(id==='eat_supper')return {food:single?w.food:undefined,portionsPerMeal:1,reservedForAid:v.reservedMeals(w)};
  if(id==='collect_eggs')return {nests:w.nests.map(n=>({x:n.x,eggs:n.eggs,worker:owner(n)}))};
  if(id==='light_lantern'){
    const lamps=v.lanterns(w);
    return {...v.lampReport(w),
      unlit:lamps.filter(l=>!l.lit).map(l=>({name:l.name,x:l.x,worker:owner(l),reachable:v.reachableLamp(w,l)}))};
  }
  if(id==='fight_fire')return {fires:[...w.houses,...w.trees].filter(b=>b.fire).map(b=>({
    x:b.x,site:b.type||'Cottage '+(b.style+1),cottage:b.type?undefined:b.style+1,bucketsRemaining:Math.ceil(b.fire/30),
    estimatedSecondsUntilCollapse:estimatedSecondsUntilCollapse(w,b),
    responders:w.actors.filter(p=>p.task?.job==='douse'&&p.task.id===b.id).map(p=>p.kind)
  }))};
  if(id==='rescue')return {foodInStores:single?w.food:undefined,patients:w.actors.filter(p=>p.down&&!p.dead).map(p=>({
    name:p.kind,x:Math.round(p.x),depth:p.depth||0,cause:p.downCause||'wounds',helper:rescueHelper(w,p)?.kind??null,reachable:v.canReachPatient(w,a,p),
    foodRequired:p.downCause==='hunger'?1:0,...v.rescueTimers(p,w.speed),receivingAid:p.tendedAt===w.tick
  }))};
  if(id==='attend_funeral')return {pending:w.family.graves.filter(g=>g.pending).length,
    service:w.funeral?.name??null,mourning:!!w.funeral?.quiet,
    pathClear:w.funeral?v.clearProcession(w,a,w.funeral):undefined};
  if(id==='guard'||id==='auto')return;
  const sites=matchingSites(w,id,a);
  const occupied=sites.map(b=>({x:b.x,worker:owner(b)})).filter(b=>b.worker);
  return {matchingSites:sites.length,occupied:occupied.length?occupied:undefined,
    ...(catalog[id].sites==='crops'&&v.season(w)==='Winter'?{frozen:true}:{})};
}

function duties(w,visitor,only){
  return plans(w,visitor,only).map(plan=>{
    const {a,id,cottage,site,target,active,state,ticks,resting,showActivity}=plan;
    const {label,estimateFor}=catalog[id];
    const monsterId=id==='guard'?target?.monsterId:undefined;
    const describeDuty=id==='auto'||id==='guard'&&!active&&monsterId===undefined||id==='sleep'&&target&&target!==a.task;
    let description=describeDuty?label:showActivity?a.action:target?.label||label;
    if(id==='eat_supper')description+='. Maximum time until starvation is '+mealSeconds+' seconds at 1×.';
    if(id==='sleep'&&target)description+='. Full rest lasts '+awakeSeconds+' seconds at 1×.';
    // Round up after allowing for positioning, target checks and tick latency.
    const estimatedSeconds=resting?0:Math.ceil((ticks*v.step*1.25+2)/w.speed)+1;
    return {id,cottage,monsterId,activity:id==='auto'?target.activity:undefined,
      claim:active?v.workClaim(w,a):undefined,
      description,x:monsterId===undefined?site?.x??target?.x:Math.round(target.x),estimatedSeconds,
      estimateFor:monsterId!==undefined?catalog[id].targetEstimateFor:
        resting?'fully rested, sleeping until reassigned':estimateFor,
      state,context:context(w,a,id,!!only)};
  });
}
module.exports=duties;
