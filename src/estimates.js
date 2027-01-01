'use strict';
// Read-only planning for visitor orders. The browser simulation doesn't
// need to load forecasts. The actual tasks and timings come from its rules.
const Work=require('./work');
const {stopAt}=require('./motion');
const {speed,workTicks,step,restMax}=Work;
const {catalog,dutyJobs}=require('./catalog');
const {pitX,edge,entry,nearestHome,crossbowRange,boltSpeed}=require('./core');
const {boltDamage,guardReload,retreatSpeed,blocksPursuit,firingGap,turnGap,chargeSpeed}=require('./combat');
const {deliveryX}=require('./orders');
const {onShift,waterTrip,restedInBed,assignmentState}=require('./villagers');
const {aidTicks,rescueSpot,supperTask}=require('./survival');
const {funeralGather,funeralQuiet}=require('./families');
const {cottageByNumber}=require('./construction');
const {dutyTasks}=require('./duties');

// Plan in simulation ticks and convert to real seconds only at the boundary.
// Each leg uses the same walking speed as the worker, including birthdays en route.
function mineTicks(w,a,t,delay=0){
  return Work.mineTripTicks(w,a,t,{entrance:pitX,drop:deliveryX(w,pitX),delay});
}
function afterTravel(a,x,ticks){
  return {...a,x,vx:0,rest:Work.afterAwake(a.rest,ticks)};
}
const reloadTicks=Math.ceil(guardReload/step);
function volleyTicks(foe,blocking=false){
  const reloads=Math.ceil(foe.life/boltDamage)-1;
  // A charging foe can keep the guard running past the reload. The
  // last hit before a kill makes it flee, so that reload is unopposed.
  const gain=speed.run-chargeSpeed(foe.kind);
  const run=gain>0?Math.ceil((firingGap-turnGap)/(gain*step)):0;
  const delay=Math.max(0,run-reloadTicks)*Math.max(0,reloads-1);
  // After a detour, allow time to cover the lost ground again.
  return reloads*reloadTicks+delay*(blocking?2:1);
}
function interceptTicks(w,a,t,approach,delay){
  let extra=0,nearest=Math.abs(t.x-a.x);
  for(const b of w.actors)if(blocksPursuit(a,t,b)){
    extra+=volleyTicks(b,true)+reloadTicks;
    nearest=Math.min(nearest,Math.abs(b.x-a.x));
  }
  const room=Math.ceil(Math.max(0,firingGap-nearest)/(speed.run*step));
  const ready=Math.max(approach,Math.ceil((a.cd||0)/step)-delay)+room*(extra?2:1);
  const flight=Math.ceil(crossbowRange/boltSpeed)+1;
  const attack=extra+ready+volleyTicks(t)+flight;
  const pace=retreatSpeed(t.kind);
  if(!t.retreat){
    // A faster monster can pull away after the next hit. Allow for
    // running to the far edge in that direction instead of a final shot.
    if(pace<speed.run||t.life<=boltDamage)return attack;
    const distance=entry-Math.sign(t.x-a.x)*a.x;
    return Math.max(attack,extra+Math.ceil(distance/(speed.run*step)));
  }
  // A fleeing target needs one more hit. Close enough of the gap for
  // the bolt to catch up, or finish sooner if it will escape first.
  const exit=Math.ceil((entry-t.retreat*t.x)/(pace*step));
  const gap=(t.x-a.x)*t.retreat;
  if(gap<=0)return Math.min(exit,attack);
  if(pace>=speed.run)return exit;
  const distance=gap+pace*step*(delay+extra+flight)-crossbowRange;
  const chase=Math.ceil(distance/((speed.run-pace)*step));
  return Math.min(exit,extra+Math.max(ready,chase)+flight);
}
// A firefighting order can require two buckets. An unrelated order waits
// only for the bucket already in hand, including the flight of the water.
function fireTrip(w,a,t,delay,oneBucket=false){
  const fire=t?.id?[...w.houses,...w.trees].find(b=>b.id===t.id):undefined;
  const style=t?.phase?a.style:5;
  const stream=Work.streamX(style),target=fire?Work.douseX(fire,style):-entry;
  let ticks=0,x=a.x;
  function trip(to,rate,work){
    ticks+=Work.travelTicks(w,a,x,to,rate,{delay:delay+ticks,stop:2})+work;
    x=stopAt(x,to,2);
  }
  const carrying=waterTrip(t),done=t?.work||0;
  if(!carrying)trip(stream,speed.toWater,Math.max(0,workTicks.fill-done));
  trip(target,speed.bucket,Math.max(0,workTicks.douse-(carrying?done:0)));
  if(!oneBucket&&(fire?.fire??60)>30){
    trip(stream,speed.toWater,workTicks.fill);
    trip(target,speed.bucket,workTicks.douse);
  }
  return {x,ticks};
}
function duration(w,a,id,t,hauling,delay=0){
  // A new arrival walks to the edge before switching to the job's pace.
  if(Math.abs(a.x)>edge){
    const x=Math.sign(a.x)*edge;
    const entry=Work.travelTicks(w,a,a.x,x,speed.home,{delay});
    return entry+duration(w,afterTravel(a,x,entry),id,t,hauling,delay+entry);
  }
  const done=t?.work||0;
  const walk=(from,to,rate,opts={},elapsed=0)=>
    Work.travelTicks(w,a,from,to,rate,{delay:delay+elapsed,...opts});
  const delivery=(x,drop,elapsed,unloaded=0)=>
    walk(x,drop,speed.walk,{stop:3,work:true},elapsed)+Math.max(0,workTicks.deliver-unloaded);
  if(hauling){
    const wait=Math.max(0,Math.floor(a.wait/step));
    return wait+delivery(a.x,t.x,wait,done);
  }
  if(id==='auto')return walk(a.x,t.x,speed.leisure,{stop:t.activity==='read'?0:4})+Math.max(0,workTicks.leisure-done);
  if(id==='mine')return mineTicks(w,a,t,delay);
  if(id==='fight_fire')return fireTrip(w,a,t,delay).ticks;
  if(id==='rescue'){
    const patient=t&&w.actors.find(p=>p.id===t.id);
    const aid=Math.max(0,aidTicks-done);
    if(!patient)return walk(-entry,entry,speed.run)+aid;
    const spot=t.job==='rescue'?t.x:rescueSpot(a,patient);
    if(!patient.depth)return walk(a.x,spot,speed.run,{stop:1})+aid;
    const approach=a.depth?0:walk(a.x,pitX,speed.run);
    const down=Work.climbTicks(patient.depth-(a.depth||0));
    return approach+down+walk(a.depth?a.x:pitX,spot,speed.run,
      {stop:1,underground:true},approach+down)+aid;
  }
  if(id==='attend_funeral'){
    const f=w.funeral;
    const gathering=f?Math.max(0,f.start+funeralGather-w.tick):funeralGather;
    // Leave room for the mourner's spot on the far side of the grave.
    const travel=t?walk(a.x,t.x+112*(Math.sign(t.x-a.x)||1),speed.procession):
      walk(-entry,entry,speed.procession);
    return Math.max(travel,gathering)+funeralQuiet-(f?.quiet||0);
  }
  if(id==='guard'){
    if(t.monsterId!==undefined){
      const approach=walk(a.x,t.x,speed.run,{stop:crossbowRange});
      return interceptTicks(w,a,t,approach,delay);
    }
    if(t.job==='hunt'||t.job==='collect'){
      // Aim and fire from range, then walk the rest of the way for the meat.
      const tracking=t.job==='hunt',x=tracking?stopAt(a.x,t.x,crossbowRange):a.x;
      const approach=tracking?walk(a.x,t.x,speed.hunt,{stop:crossbowRange}):0;
      const shot=tracking?Math.max(approach+Math.max(0,workTicks.hunt-done),Math.ceil((a.cd||0)/step)-delay)
        +Math.ceil(crossbowRange/boltSpeed)+1:0;
      const pickup=stopAt(x,t.x,3);
      const trip=shot+walk(x,t.x,speed.guard,{stop:3,work:true},shot)+workTicks.collect-(tracking?0:done);
      return trip+delivery(pickup,deliveryX(w,pickup),trip);
    }
    return walk(a.x,t.x,t.pace??a.route.pace,{stop:1,work:true})+1;
  }
  if(id==='eat_supper'||id==='light_lantern'){
    const meal=id==='eat_supper',rate=meal?speed.walk:speed.lantern;
    // Even an empty pantry has a known dining spot for the estimate.
    if(meal&&!t)t=supperTask(nearestHome(w,a.x));
    const travel=t?walk(a.x,t.x,rate,{stop:meal?3:0,work:meal}):walk(-entry,entry,rate,{work:meal});
    return travel+Math.max(0,workTicks[dutyJobs[id]]-done);
  }
  const house=w.houses.find(h=>h.id===t?.id);
  // Without a target, allow for the farthest potential site and its return
  // trip. Waiting for that site to become available has no fixed duration.
  const rule=catalog[id];
  const sites=rule.sites?w[rule.sites]:[];
  const work=workTicks[dutyJobs[id]]||0;
  const trip=x=>{
    const sleep=id==='sleep',reach=rule.reach??3;
    const outward=walk(a.x,x,sleep?speed.home:speed.walk,{stop:reach,work:!sleep});
    // The return trip starts where the worker stopped, which can even
    // change which cottage is closest to the basket.
    if(!rule.deliver)return outward;
    const pickup=stopAt(a.x,x,reach),wait=Math.floor(Work.workPause/step);
    return outward+wait+delivery(pickup,deliveryX(w,pickup),outward+work-done+wait);
  };
  const travel=t?trip(t.x):Math.max(0,...sites.map(b=>trip(b.x)));
  if(id==='sleep'){
    const deficit=restMax-Work.afterAwake(Work.unassistedRest(a),travel);
    return travel+Math.ceil(deficit/Work.restGain);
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
  if(waterTrip(t)){
    const {x,ticks}=fireTrip(w,a,t,0,true);
    return {a:{...afterTravel(a,x,ticks),task:null},delay:ticks};
  }
  if(t?.job==='collect'){
    const pickup=stopAt(a.x,t.x,3),x=stopAt(pickup,deliveryX(w,pickup),3);
    const delay=duration(w,a,'guard',t,false);
    return {a:{...afterTravel(a,x,delay),task:null},delay};
  }
  const mining=onShift(a);
  if(!mining&&t?.job!=='deliver')return {a,delay:0};
  const x=mining?stopAt(pitX,deliveryX(w,pitX),3):stopAt(a.x,t.x,3);
  const delay=mining?mineTicks(w,a,t):duration(w,a,a.cargo?.duty,t,true);
  return {a:{...afterTravel(a,x,delay),depth:0,cargo:null,task:null},delay};
}

// Resolve the same job for list, status, initial selection and progress.
// Previews must not consume randomness or reserve the next worksite.
function plans(w,visitor,only){
  const joined=visitor&&!visitor.dead;
  const a=joined?visitor:{agent:true,id:w.next,age:Work.visitorAge,style:5,hunger:0,x:w.next%2?entry:-entry,rest:restMax,life:10};
  const next=afterTrip(w,a);
  const jobs=dutyTasks(w,next.a,true);
  return (only?[only]:Object.keys(catalog)).map(id=>{
    // Matching orders can continue an automatic nap or a spare bucket.
    // Use that progress without marking a preview as an active order.
    const nap=id==='sleep'&&a.task?.job==='sleep'?a.task:undefined;
    const bucket=id==='fight_fire'&&waterTrip(a.task)&&a.order?.duty!==id?a.task:undefined;
    const {target,task,combat,active,hold,state}=assignmentState(w,a,id,nap||bucket||jobs[id],joined);
    // A meal or nap can change doors. Report the actual destination while
    // keeping the preference on the order for retries and route planning.
    const requested=a.order?.duty===id?a.order.cottage:undefined;
    const site=catalog[id].preferHome&&target?w.houses.find(h=>h.x===target.x):
      requested===undefined?undefined:cottageByNumber(w,requested);
    const cottage=site&&site.style+1;
    // A bed switch starts while the visitor is still inside the old home.
    const inBed=nap&&a.inside&&Math.abs(a.x-nap.x)<=3;
    const resting=id==='sleep'&&restedInBed(w,a);
    const outdoorBreak=id==='sleep'&&!a.order&&!target&&!hold&&a.travel===undefined;
    const showActivity=combat||outdoorBreak||inBed||active&&a.vigil;
    const ticks=active||bucket?duration(w,a,id,target,task?.job==='deliver'):
      next.delay+duration(w,next.a,id,target||site,false,next.delay);
    return {a,id,cottage,site,target,active,state,ticks,resting,showActivity};
  });
}
module.exports=plans;
