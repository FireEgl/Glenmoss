'use strict';
const v=require('../src/world');
const {catalog}=require('../src/catalog');
const {tunnelNames}=require('../src/core');
const {mealSeconds,awakeSeconds}=require('../src/work');
const {matchingSites}=require('../src/duties');
const {estimatedSecondsUntilCollapse,fireName}=require('../src/construction');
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
  if(id==='sleep'){
    const homes=matchingSites(w,id);
    return {safeCottages:homes.length,sites:single?undefined:homes.map(h=>({cottage:h.style+1,x:h.x}))};
  }
  if(id==='eat_supper')return {food:single?w.food:undefined,portionsPerMeal:1};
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

// Lists and assignments share the timed goal. The visitor's current
// movement belongs in villager.activity, even during delivery or a nap.
function cycleDescription(w,{id,target,cottage}){
  const rule=catalog[id];
  if(target?.job==='deliver'){
    if(id==='collect_eggs')return 'Deliver the collected eggs (1 food each)';
    if(id==='chop_wood')return 'Deliver the timber from one tree';
    if(id==='mine')return 'Deliver the current load of iron';
    return 'Deliver the current basket of '+(id==='pick_apples'?'apples':'produce');
  }
  const selected=rows=>target&&rows.find(b=>b.id===target.id);
  const site=rule.sites&&selected(w[rule.sites]);
  if(rule.sites==='crops'){
    const crop=site?.type.toLowerCase();
    if(id==='harvest'){
      const produce={carrot:'carrots',tomato:'tomatoes',pumpkin:'pumpkins'}[crop]||crop;
      return 'Harvest '+(produce||'ripe crops')+' and deliver one basket';
    }
    return {plant:'Plant',water:'Water',weed:'Weed'}[id]+' one '+(crop||'crop')+' plot';
  }
  if(rule.project){
    const n=cottage??(site&&site.style+1);
    const verb={repair:'Fully repair',rebuild:'Finish rebuilding',build:'Finish building'}[id];
    return verb+(n?' cottage '+n:' one cottage');
  }
  switch(id){
    case 'auto':return 'One passive break to read a book or stroll. No work.';
    case 'pick_apples':return (site?.windfall&&!site.fruit?'Gather a fallen apple':'Pick apples')+' and deliver one basket';
    case 'collect_eggs':return 'Deliver up to 3 eggs from one nest (1 food each)';
    case 'chop_wood':return 'Fell one tree and deliver its timber';
    case 'mine':{
      const side=tunnelNames[target?.index];
      if(!side)return 'Mine and deliver one load of iron';
      if(target.phase==='return'||target.phase==='up')return 'Deliver one load of iron from the '+side+' tunnel';
      return 'Mine the '+side+' tunnel and deliver one load of iron';
    }
    case 'fight_fire':{
      const fire=selected(w.houses)||selected(w.trees);
      return 'Extinguish '+(fire?'the fire at '+fireName(fire):'one cottage or tree fire')+', including refills';
    }
    case 'rescue':return 'Help '+(selected(w.actors)?.kind||'one wounded or collapsed villager')+
      ' up. Share your carried ration if available. Starvation requires one.';
    case 'attend_funeral':{
      const name=w.funeral?.name;
      const service=name?'Attend '+name+'’s funeral':target?.label||'Attend one funeral';
      return service+' to the end if you arrive in time';
    }
    case 'light_lantern':{
      const lamp=selected(v.lanterns(w));
      return lamp?'Light the '+lamp.name.toLowerCase():'Light one path or porch lantern';
    }
    case 'eat_supper':return 'Eat one pantry meal. Max '+mealSeconds+'s until starvation at 1×. Ready above 50% hunger. Early orders allowed.';
  }
}

// Guard and sleep have variable endpoints, so keep the timer explicit.
function listText(w,plan){
  const {id,target,active,resting}=plan;
  if(id==='sleep'){
    const home=target&&w.houses.find(h=>h.x===target.x);
    const where=home?' in cottage '+(home.style+1):'';
    return {description:'Sleep'+where+' until reassigned. Full rest lasts '+awakeSeconds+'s awake at 1×.',
      estimateFor:resting?'already rested':'time to full rest'};
  }
  if(id==='guard'){
    if(target.monsterId!==undefined)return {description:'Intercept the selected monster',estimateFor:'until target dies or escapes'};
    return assignmentText(w,plan);
  }
  return {description:cycleDescription(w,plan)};
}

function assignmentText(w,plan){
  const {a,id,target,active,resting,showActivity}=plan;
  const {label,estimateFor,targetEstimateFor}=catalog[id];
  const task=showActivity?a.action:target?.label||label;
  if(id==='guard'){
    if(target?.monsterId!==undefined)return {description:task,estimateFor:targetEstimateFor};
    const job=target?.job;
    const endpoint=job==='hunt'?'hunt and deliver meat':job==='collect'||job==='deliver'?'deliver meat':estimateFor;
    return {description:active?task:label,estimateFor:endpoint};
  }
  if(id==='sleep'){
    const description=target&&target!==a.task?label:task;
    return {description:target?description+'. Full rest lasts '+awakeSeconds+' seconds at 1×.':description,
      estimateFor:resting?'fully rested, sleeping until reassigned':estimateFor};
  }
  // Use just the endpoint when villager.activity already names the work.
  // Supper and leisure also explain the meal timer and the passive break.
  const covered=task===a.action&&id!=='eat_supper'&&id!=='auto';
  return {estimateFor:covered?estimateFor:cycleDescription(w,plan)};
}

function duties(w,visitor,only){
  return plans(w,visitor,only).map(plan=>{
    const {a,id,cottage,site,target,active,state,ticks,resting}=plan;
    const monsterId=id==='guard'?target?.monsterId:undefined;
    const {description,estimateFor}=only?assignmentText(w,plan):listText(w,plan);
    // Round up after allowing for positioning, target checks and tick latency.
    const estimatedSeconds=resting?0:Math.ceil((ticks*v.step*1.25+2)/w.speed)+1;
    return {id,cottage,monsterId,activity:id==='auto'?target.activity:undefined,
      claim:active?v.workClaim(w,a):undefined,
      ...(description?{description}:{}),
      x:monsterId===undefined?site?.x??target?.x:Math.round(target.x),estimatedSeconds,
      ...(estimateFor?{estimateFor}:{}),
      state,context:context(w,a,id,!!only)};
  });
}
module.exports=duties;
