/* A visitor's order is the client's assignment, absent when idle. The
   task is the physical work under way, which can outlast the order or
   pause during danger. An action is display text, never a decision input. */
const GlenmossVillagers=(()=>{
  const {catalog,dutyJobs}=typeof module!=='undefined'?require('./catalog'):GlenmossCatalog;
  const {restMax,unassistedRest,mealTarget}=typeof module!=='undefined'?require('./work'):GlenmossWork;
  const {guardRecovery,safeHome,sleepingIndoors}=typeof module!=='undefined'?require('./core'):GlenmossCore;

  const defending=a=>a.activityCode==='defend';
  const aiming=a=>defending(a)||a.activityCode==='reposition';
  const restedInBed=(w,a)=>a.stayAsleep&&a.inside&&a.task?.job==='sleep'&&a.rest===restMax&&
    w.houses.some(h=>h.x===a.task.x&&safeHome(h));
  // The idle threshold starts a nap. Finish it even after crossing back
  // above half rest. Only an explicit order keeps the visitor in bed at full.
  function wantsBed(a){
    if(a.order)return a.order.duty==='sleep';
    if(a.stayAsleep)return true;
    if(a.task?.job==='sleep')return a.rest<restMax;
    return unassistedRest(a)<restMax*catalog.sleep.idleBelow;
  }
  // Sample after the worker acts. A final handoff can clear the task in
  // this very tick, while a queued order may outlive the client's wait.
  function doingDuty(a,previousTask){
    if(a.travel!==undefined||a.down||a.dead||a.fear||a.guardRest)return false;
    if(defending(a))return true;
    const task=a.task||previousTask;
    if(!task||task.blockedBy||task.job==='watch')return false;
    return task.job!=='sleep'||a.order?.duty==='sleep';
  }
  const onShift=a=>a.task?.job==='mine'&&a.task.phase!=='approach';
  // A thrown bucket is still in transit until the splash reaches the fire.
  const waterTrip=t=>t?.job==='douse'&&t.phase==='carry';
  const hasDelivery=a=>!!a.cargo||waterTrip(a.task);
  // A load (or a miner below ground) belongs to the old order even if
  // the client has already chosen what to do after the return trip.
  const pendingLoad=a=>a.cargo||(a.task?.job==='collect'?a.task:undefined);
  const finishing=(a,id)=>pendingLoad(a)?.duty===id||id==='mine'&&onShift(a);
  function taskFor(a,id){
    const task=a.task;
    if(!task)return;
    if(task.job==='collect'||task.job==='deliver')return pendingLoad(a)?.duty===id?task:undefined;
    if(task.job==='hunt'&&id==='guard'&&a.order?.duty===id)return task;
    if(task.job==='douse'&&a.order?.fireTarget!==task.id)return;
    if(task.job===dutyJobs[id]&&(a.order?.duty===id||onShift(a)))return task;
  }
  function dutyHold(a,duty=a.order?.duty){
    if(a.down||hasDelivery(a)||a.depth||onShift(a)||a.task?.job==='collect')return true;
    if(!a.fear)return false;
    if(a.fear.friendly)return true;
    // A healthy guard can confront a monster. Everyone shelters from a funnel.
    if(duty==='guard')return a.fear.kind==='tornado'||a.life<guardRecovery;
    if(duty==='sleep'&&a.fear.mode==='shelter')return false;
    const indoors=!duty||duty==='sleep'||duty==='eat_supper';
    return !a.inside||!indoors;
  }
  // Reserve a visible zero for someone who has actually lost their last HP.
  const displayedHealth=a=>a.life>0?Math.max(.1,Math.round(a.life*10)/10):0;
  function condition(a){
    if(a.dead)return 'dead';
    if(a.down)return a.downCause?'incapacitated':'wounded';
    if(a.travel!==undefined)return 'arriving';
    if(a.depth)return 'underground';
    return a.inside?'indoors':'outside';
  }
  function sleeping(w,a){
    if(a.down)return a.downCause==='exhaustion'&&a.tendedAt===undefined;
    return !!(a.camping||a.inside&&sleepingIndoors(w,a));
  }
  // Entry stops within three pixels of the door. A visitor can shelter
  // in any cottage, and people outside can stand at the same position.
  const atDoor=(a,h)=>Math.abs(a.x-h.x)<=3;
  const insideCottage=(w,a)=>a.inside?w.houses.find(h=>atDoor(a,h)):undefined;
  function cottageOccupants(w,h){
    return w.actors.filter(a=>a.inside&&a.group==='person'&&!a.dead&&atDoor(a,h));
  }
  function assignmentState(w,a,id,preview,joined){
    const task=taskFor(a,id);
    // Fighting is active guard work. Its forecast follows the selected
    // monster or, for an ordinary patrol, the remaining leg.
    const combat=id==='guard'&&a.order?.duty===id&&defending(a);
    const active=!!task||combat;
    const target=task||preview;
    const hold=dutyHold(a,id);
    // Early supper has a destination and a travel estimate even while listed as waiting.
    const earlyMeal=id==='eat_supper'&&a.hunger<=mealTarget;
    const waiting=!joined||w.paused||!active&&(hold||earlyMeal)||!target||target.blockedBy||id==='guard'&&a.guardRest;
    return {target,task,combat,active,hold,state:waiting?'waiting':active?'active':'ready'};
  }

  return {aiming,doingDuty,onShift,waterTrip,hasDelivery,pendingLoad,finishing,taskFor,dutyHold,displayedHealth,condition,sleeping,cottageOccupants,
    insideCottage,restedInBed,wantsBed,assignmentState};
})();
if(typeof module!=='undefined')module.exports=GlenmossVillagers;
