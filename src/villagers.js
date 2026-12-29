/* What a villager is doing, what order owns the work, and their physical
   condition can all change independently. Display text is never a job id. */
const GlenmossVillagers=(()=>{
  const {catalog,dutyJobs}=typeof module!=='undefined'?require('./catalog'):GlenmossCatalog;
  const {restMax,unassistedRest}=typeof module!=='undefined'?require('./work'):GlenmossWork;
  const {guardRecovery,sleepingIndoors}=typeof module!=='undefined'?require('./core'):GlenmossCore;

  const defending=a=>a.activityCode==='defend';
  const aiming=a=>defending(a)||a.activityCode==='reposition';
  // Idle sleep uses the same task as a requested nap. Only an explicit
  // order has a start tick, which is cleared when the nap reaches full rest.
  const orderedSleep=a=>a.duty==='sleep'&&a.workSince!==undefined;
  const canOrderSleep=a=>orderedSleep(a)||unassistedRest(a)<restMax*catalog.sleep.restBelow;
  // The idle threshold starts a nap. Finish it even after crossing back
  // above half rest. Only an explicit order keeps the visitor in bed at full.
  function wantsBed(a){
    if(orderedSleep(a)||a.rested)return true;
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
    // Automatic rest looks like an ordered nap, even after it fills the bar.
    return task.job!=='sleep'||!!a.order;
  }
  const onShift=a=>a.task?.job==='mine'&&a.task.phase!=='approach';
  // A load (or a miner below ground) belongs to the old order even if
  // the client has already chosen what to do after the return trip.
  const finishing=(a,id)=>a.cargo?.duty===id||id==='mine'&&onShift(a);
  function taskFor(a,id){
    const task=a.task;
    if(!task)return;
    if(task.job==='deliver')return a.cargo?.duty===id?task:undefined;
    if(task.job===dutyJobs[id]&&(a.duty===id||onShift(a)))return task;
  }
  function dutyHold(a,duty=a.duty){
    if(a.down||a.cargo||a.depth||onShift(a)||a.task?.job==='collect')return true;
    if(!a.fear)return false;
    if(a.fear.friendly)return true;
    // Healthy guards can fight. People can eat or sleep under cover.
    if(duty==='guard')return a.life<guardRecovery;
    return !a.inside||duty!=='sleep'&&duty!=='eat_supper';
  }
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
  function assignmentState(w,a,id,preview,joined){
    const task=taskFor(a,id);
    // Fighting suspends the patrol task but is still active guard work.
    // Keep using the preview of the remaining patrol leg for its estimate.
    const combat=id==='guard'&&a.duty===id&&defending(a);
    const active=!!task&&(id!=='sleep'||orderedSleep(a))||combat;
    const target=task||preview;
    const hold=dutyHold(a,id);
    const waiting=!joined||w.paused||!active&&hold||!target||target.blockedBy||
      id==='guard'&&a.guardRest||id==='sleep'&&!canOrderSleep(a);
    return {target,task,combat,active,hold,state:waiting?'waiting':active?'active':'ready'};
  }

  return {aiming,doingDuty,onShift,finishing,taskFor,dutyHold,condition,sleeping,
    orderedSleep,canOrderSleep,wantsBed,assignmentState};
})();
if(typeof module!=='undefined')module.exports=GlenmossVillagers;
