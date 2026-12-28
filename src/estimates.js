'use strict';
// Read-only planning for visitor orders. The browser simulation doesn't
// need to load forecasts. The actual tasks and timings come from its rules.
const Work=require('./work');
const {speed,workTicks,step,restMax}=Work;
const {catalog,dutyJobs}=require('./catalog');
const {pitX,edge,entry}=require('./core');
const {deliveryX,minNap}=require('./orders');
const {onShift,assignmentState}=require('./villagers');
const {aidTicks}=require('./survival');
const {funeralGather,funeralQuiet}=require('./families');
const {cottageByNumber}=require('./construction');
const {dutyTasks}=require('./duties');

// Plan in simulation ticks and convert to real seconds only at the boundary.
// Each leg uses the same walking speed as the worker, including birthdays en route.
function mineTicks(w,a,t,delay=0){
  return Work.mineTripTicks(w,a,t,{entrance:pitX,drop:deliveryX(w,pitX),delay});
}
function afterTravel(a,x,ticks){
  return {...a,x,rest:Work.afterAwake(a.rest,ticks),hunger:Work.hungerAfter(a.hunger,ticks)};
}
function duration(w,a,id,t,hauling,delay=0){
  // A new arrival walks to the edge before switching to the job's pace.
  if(Math.abs(a.x)>edge){
    const x=Math.sign(a.x)*edge;
    const entry=Work.travelTicks(w,a,a.x-x,speed.home,delay);
    return entry+duration(w,afterTravel(a,x,entry),id,t,hauling,delay+entry);
  }
  const done=t?.work||0;
  const walk=(from,to,rate,elapsed=0)=>Work.travelTicks(w,a,to-from,rate,delay+elapsed);
  const pace=Work.workSpeed(speed.walk,a.hunger);
  const delivery=(x,elapsed)=>walk(x,deliveryX(w,x),pace,elapsed)+workTicks.deliver;
  if(hauling)return walk(a.x,t.x,pace)+Math.max(0,workTicks.deliver-done);
  if(id==='auto')return walk(a.x,t.x,speed.leisure)+Math.max(0,workTicks.leisure-done);
  if(id==='mine')return mineTicks(w,a,t,delay);
  if(id==='fight_fire'){
    const fire=t?.id?[...w.houses,...w.trees].find(b=>b.id===t.id):undefined;
    const stream=Work.streamX(a.style),target=fire?Work.douseX(fire,a.style):-entry;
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
    const aid=Math.max(0,aidTicks-done);
    if(patient?.depth){
      const approach=a.depth?0:walk(a.x,pitX,speed.run);
      return approach+Work.climbTicks(patient.depth-(a.depth||0))+
        walk(a.depth?a.x:pitX,patient.x,speed.run)+aid;
    }
    const distance=t?Math.abs(a.x-t.x)+14:entry*2;
    return walk(0,distance,speed.run)+aid;
  }
  if(id==='attend_funeral'){
    const f=w.funeral;
    const gathering=f?Math.max(0,f.start+funeralGather-w.tick):funeralGather;
    // Leave room for the mourner's spot on the far side of the grave.
    const travel=walk(0,t?Math.abs(a.x-t.x)+112:entry*2,speed.procession);
    return Math.max(travel,gathering)+funeralQuiet-(f?.quiet||0);
  }
  if(id==='guard'){
    const rate=Work.workSpeed(t.pace??a.route.pace,a.hunger);
    return walk(a.x,t.x,rate);
  }
  if(id==='eat_supper'||id==='light_lantern'){
    const rate=id==='light_lantern'?speed.lantern:pace;
    const travel=t?walk(a.x,t.x,rate):walk(-entry,entry,rate);
    return travel+Math.max(0,workTicks[dutyJobs[id]]-done);
  }
  const house=w.houses.find(h=>h.id===t?.id);
  // Without a target, allow for the farthest potential site and its return
  // trip. Waiting for that site to become available has no fixed duration.
  const rule=catalog[id];
  const sites=rule.sites?w[rule.sites]:[];
  const work=workTicks[dutyJobs[id]]||0;
  const trip=x=>{
    const outward=walk(a.x,x,id==='sleep'?speed.home:pace);
    return outward+(rule.deliver?delivery(x,outward+work-done):0);
  };
  const travel=t?trip(t.x):Math.max(0,...sites.map(b=>trip(b.x)));
  if(id==='sleep'){
    const deficit=restMax-Work.afterAwake(Work.unassistedRest(a),travel);
    return travel+Math.max(minNap-done,Math.ceil(deficit/Work.restGain));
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
  const mining=onShift(a);
  if(!mining&&t?.job!=='deliver')return {a,delay:0};
  const x=mining?deliveryX(w,pitX):t.x;
  const delay=mining?mineTicks(w,a,t):duration(w,a,a.cargo?.duty,t,true);
  return {a:{...afterTravel(a,x,delay),depth:0,cargo:null,task:null},delay};
}

// Resolve the same job for list, status, initial selection and progress.
// Previews must not consume randomness or reserve the next worksite.
function plans(w,visitor,only){
  const joined=visitor&&!visitor.dead;
  const a=joined?visitor:{agent:true,age:Work.visitorAge,style:5,hunger:0,x:w.next%2?entry:-entry,rest:restMax,life:10};
  const next=afterTrip(w,a);
  const jobs=dutyTasks(w,next.a,true);
  return (only?[only]:Object.keys(catalog)).map(id=>{
    const {target,task,combat,active,hold,state}=assignmentState(w,a,id,jobs[id],joined);
    const cottage=a.duty===id?a.dutyCottage:undefined;
    // A claim can delay the start. Estimate the trip to the selected site
    // even when the task cannot be assigned yet.
    const site=cottage===undefined?undefined:cottageByNumber(w,cottage);
    const resting=active&&id==='sleep'&&a.inside&&a.rested&&a.rest===restMax;
    const outdoorBreak=id==='sleep'&&a.duty==='sleep'&&!target&&!hold&&a.travel===undefined;
    const showActivity=combat||outdoorBreak||active&&(a.vigil||id==='sleep'&&a.inside);
    const ticks=resting?60/step:active?duration(w,a,id,target,task?.job==='deliver'):
      next.delay+duration(w,next.a,id,target||site,false,next.delay);
    return {a,id,cottage,site,target,active,state,ticks,resting,showActivity};
  });
}
module.exports=plans;
