/* Assignment lifecycle, shared claims and deliveries. A task can change without ending its order. */
const GlenmossOrders = (() => {
  const {dutyHold,pendingLoad,finishing,taskFor,condition,insideCottage}=typeof module!=='undefined'?require('./villagers'):GlenmossVillagers;
  const {catalog,suitableSite,standby}=typeof module!=='undefined'?require('./catalog'):GlenmossCatalog;
  const {safeHome,pitX,nearestHome,growing}=typeof module!=='undefined'?require('./core'):GlenmossCore;
  const {log,tally,memory,chapter}=typeof module!=='undefined'?require('./chronicle'):GlenmossChronicle;

  // Record the cause at the site, before another worker can change it.
  // Observations are transient. A retry starts after the last interruption,
  // and neither the save nor a later assignment inherits it.
  const interruptions=new WeakMap();
  function interrupt(a,reason){
    if(a.order)interruptions.set(a.order,{reason});
  }
  function releaseTask(a,reason){
    if(a.order&&taskFor(a,a.order.duty))interrupt(a,reason);
    a.task=null;
  }
  function danger(a){
    if(a.fear.friendly)return 'Fleeing friendly fire'+(a.fear.shooter?' from '+a.fear.shooter:'')+'.';
    return 'Taking cover from a '+(a.fear.kind||'monster')+'.';
  }
  // A monitor belongs to one cycle, including any delivery owed after a
  // new order. Background observers follow it through temporary danger.
  function observeOrder(w,a,background=false){
    const {order}=a;
    const {duty}=order;
    const before=a.completedCycles[duty]||0,initial=interruptions.get(order);
    let started=!w.paused;
    return ()=>{
      if(a.failedDuty?.requestedDuty===duty)return {outcome:'failed',reason:a.failedDuty.reason};
      if(a.dead)return {outcome:'dead',reason:'Died of '+a.deathCause+'.'};
      if(a.completedCycles[duty]>before)return {outcome:'completed'};
      if(!background){
        if(a.down)return {outcome:condition(a),reason:a.downCause?'Collapsed from '+a.downCause+'.':
          a.struckBy?'Struck down by '+a.struckBy+'.':'Wounded and awaiting rescue.'};
        const event=interruptions.get(order);
        let reason;
        if(!w.paused)started=true;
        if(w.paused&&started)reason='The simulation was paused.';
        else if(a.fear&&dutyHold(a,duty))reason=danger(a);
        else if(a.task?.blockedBy)reason='A '+a.task.blockedBy+' is blocking the mine entrance.';
        else if(duty==='guard'&&a.guardRest)reason='Too injured to patrol. Seeking shelter.';
        else if(event!==initial)reason=event?.reason;
        if(reason)return {outcome:'interrupted',reason};
      }
      if(a.order!==order&&!finishing(a,duty))return {outcome:'interrupted',reason:'The '+duty+' assignment ended.'};
    };
  }
  function checkFieldwork(w,a){
    const t=a.task;
    if(t?.job!=='water'&&t?.job!=='tend')return;
    const crop=w.crops.find(c=>c.id===t.id);
    if(crop&&growing(crop))return;
    releaseTask(a,crop&&suitableSite.harvest(crop)?'The crop finished growing.':'The crop is no longer available.');
    a.move=false;a.action='Checking the fields';
  }
  const responds=(a,duty)=>!a.agent||a.order?.duty===duty;
  function startOrder(a,duty,cottage,{monsterId,since,patient}){
    const order={duty};
    if(cottage!==undefined)order.cottage=cottage;
    if(monsterId!==undefined){
      order.monsterId=monsterId;
      // A previous hunt must not complete a newly targeted guard order.
      const load=pendingLoad(a);
      if(load?.duty==='guard')delete load.duty;
    }
    if(since!==undefined)order.since=since;
    if(duty==='rescue'&&patient)order.rescueFor=patient;
    a.order=order;
    delete a.stayAsleep;
  }
  function endOrder(a){
    delete a.order;
    a.style=5;a.wait=0;
  }
  function failDuty(a,reason){
    const {duty,cottage,monsterId}=a.order;
    a.failedDuty={requestedDuty:duty,reason};
    if(cottage!==undefined)a.failedDuty.cottage=cottage;
    if(monsterId!==undefined)a.failedDuty.monsterId=monsterId;
    // Bring existing goods home, but never credit a failed order. A
    // different load or mine shift preceding this order still has its owner.
    if(a.cargo?.duty===duty)delete a.cargo.duty;
    if(taskFor(a,duty)||a.task?.job==='watch')a.task=null;
    endOrder(a);
  }
  // The same safety checks apply before dispatch and during the order.
  function unsafeDutyReason(w,a,duty){
    if(a.fear?.mode==='cower'&&dutyHold(a,duty))return 'Cowering from a '+a.fear.kind+'.';
    if(duty!=='eat_supper')return;
    if(a.task?.blockedBy)return 'Cannot reach supper. A '+a.task.blockedBy+' is blocking the mine entrance.';
    if(!a.fear||a.fear.friendly||a.fear.kind==='tornado')return;
    if(!a.inside||!w.houses.some(h=>safeHome(h)&&Math.abs(h.x-a.x)<=3))
      return 'Cannot reach supper while under attack by a '+a.fear.kind+'.';
    if(!mealAvailable(w))return 'Hiding from a '+a.fear.kind+'. No food is available for supper.';
  }
  // A tended crop can keep growing and a watered one starts drying again.
  // Skip that pass for orders already in flight. A fresh order can repeat it.
  const care=new WeakMap();
  function needsPass(a,id,plot){
    const since=a?.order?.duty===id?a.order.since:undefined;
    const lastPass=care.get(plot)?.[id];
    return since===undefined||lastPass===undefined||lastPass<=since;
  }
  function completed(w,a,id,plot){
    if(plot)care.set(plot,{...care.get(plot),[id]:w.tick});
    const row=tally(w,a);
    row.cycles++;
    if(!a.agent)return;
    a.completedCycles[id]=(a.completedCycles[id]||0)+1;
    if(id!=='sleep')a.lastCompletedDuty=id;
    // Automatic naps and deliveries for a previous order still count as
    // cycles. Neither may end the current order or charge its estimate.
    const order=a.order;
    if(!order||order.duty!==id)return;
    if(order.estimate!==undefined){
      row.estimates++;
      row.errorMs+=order.elapsedMs-order.estimate*1000;
    }
    // Receipts can be read long after the visitor has left this building.
    if(catalog[id].preferHome){
      const home=insideCottage(w,a);
      order.cottage=home?home.style+1:undefined;
    }
    if(id==='sleep')a.stayAsleep=true;
    endOrder(a);
  }
  // Protect the last portion for each starving patient while aid is on the way.
  function reservedMeals(w,stock=w.food){
    let count=0;
    for(const p of w.actors)if(p.downCause==='hunger'&&p.down&&!p.dead)count++;
    return Math.min(count,stock);
  }
  const mealAvailable=(w,incoming=0)=>w.food+incoming>reservedMeals(w,w.food+incoming);
  const deliveryX=(w,x)=>nearestHome(w,x)?.x??220;
  function carry(w,a,load,amount,grain=0,duty=a.cargo?.duty){
    a.load=load;a.cargo={amount,grain};
    if(a.agent&&duty)a.cargo.duty=duty;
    a.task={job:'deliver',x:deliveryX(w,a.x),label:({ore:'Taking iron to the village',meat:'Bringing meat home',food:'Carrying produce',eggs:'Bringing eggs home',wood:'Carrying timber',fish:'Bringing trout home'})[load]};
    a.action=a.task.label;
  }
  function unload(w,a){
    if(!a.cargo)return;
    const {amount,grain}=a.cargo;
    const row=tally(w,a);
    row[a.load==='ore'?'iron':a.load==='wood'?'timber':'food']+=amount;
    row.wheat+=grain||0;
    if(!a.agent||a.cargo.duty)completed(w,a,a.cargo.duty);
    if(a.agent){
      const store=['ore','wood'].includes(a.load)?a.load:'food';
      a.delivered[store]+=amount;
      a.delivered.grain+=grain;
    }
    if(a.load==='ore'){
      w.mine.ore+=amount;w.mine.delivered+=amount;
      if(w.mine.delivered===amount)chapter(w,'First iron',a.kind+' brought the first load of iron back to the village.','mine',{x:pitX});
      if(!a.story.iron)memory(w,a,'Brought back their first load of iron.','mine');
      a.story.iron+=amount;
      log(w,a.kind+' brought home '+amount+' iron ore.','mine',a);
    }else if(a.load==='wood')w.wood+=amount;
    else {w.food+=amount;w.grain+=grain}
    if(a.load==='meat')log(w,a.kind+' delivered '+amount+(amount===1?' portion':' portions')+' of meat.','paw',a);
    if(a.load==='eggs')log(w,a.kind+' brought home '+amount+(amount===1?' egg.':' eggs.'),'egg',a);
    a.cargo=null;a.load='';
  }

  return {interrupt,releaseTask,observeOrder,danger,suitableSite,checkFieldwork,standby,responds,startOrder,failDuty,unsafeDutyReason,
    completed,needsPass,dutyHold,reservedMeals,mealAvailable,deliveryX,carry,unload};
})();
if(typeof module!=='undefined')module.exports=GlenmossOrders;
