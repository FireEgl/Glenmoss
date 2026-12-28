'use strict';
const v=require('../src/world');

// Track the work the visitor actually started. Waiting for an initial
// assignment, the next bucket or a previous delivery is normal.
function monitorDuty(w,a,duty){
  let started=!w.paused,previous;
  return ()=>{
    const t=a.task;
    if(!w.paused)started=true;
    else if(started)return 'The simulation was paused.';
    // The visitor may have reached a stocked cottage on this tick. The
    // walk is over and the indoor meal starts on the next tick.
    if(a.fear&&a.inside&&duty==='eat_supper'&&!v.dutyHold(a,duty)){
      previous=undefined;
      return;
    }
    if(a.fear&&(v.dutyHold(a,duty)||previous&&!t)){
      if(a.fear.friendly)return 'Fleeing friendly fire'+(a.fear.shooter?' from '+a.fear.shooter:'')+'.';
      return 'Taking cover from a '+(a.fear.kind||'monster')+'.';
    }
    if(t?.blockedBy)return 'A '+t.blockedBy+' is blocking the mine entrance.';
    if(duty==='guard'&&a.guardRest)return 'Too injured to patrol. Seeking shelter.';
    // Defending the village is part of guard duty. Its patrol task comes
    // and goes as the ranger aims or follows a monster.
    if(duty==='guard')return;
    const last=previous;
    previous=t&&(t.job===v.dutyJobs[duty]||t.job==='deliver'&&a.cargo?.duty===duty)?t:undefined;
    if(!last||last===previous)return;
    if(previous?.job==='deliver'&&last.job!=='deliver')return;
    if(last.job==='douse'&&a.fireTarget===last.id){
      previous??=last;
      return;
    }
    if(last.job==='funeral'&&previous)return;
    if(last.job==='build'||last.job==='repair')return lostTask(w,last);
    if(a.conflict)return v.claimText(a.conflict)+'.';
    return lostTask(w,last);
  };
}

function lostTask(w,t){
  switch(t.job){
    case 'sleep':case 'eat':case 'deliver':{
      const home=w.houses.find(h=>h.x===t.x);
      if(home&&!v.suitableSite.sleep(home))return 'Cottage '+(home.style+1)+(home.fire?' caught fire.':' is no longer safe.');
      if(t.job==='eat')return 'No food remains available for supper.';
      return t.job==='sleep'?'The sleeping place became unavailable.':'The delivery destination changed.';
    }
    case 'build':case 'repair':{
      const h=w.houses.find(h=>h.id===t.id);
      if(!h)return 'The worksite is gone.';
      const name='Cottage '+(h.style+1);
      if(h.fire)return name+' caught fire.';
      if(t.job==='repair'&&h.build!==10)return name+' was destroyed.';
      if(!h.ironPaid&&!w.mine.ore)return name+' ran out of iron.';
      if(!w.wood&&h.repairTicks===undefined)return name+' ran out of timber.';
      return name+' is no longer available for this job.';
    }
    case 'douse':return 'The fire ended before the visitor could put it out.';
    case 'rescue':{
      const patient=w.actors.find(p=>p.id===t.id);
      if(!patient||patient.dead)return 'The patient died before help arrived.';
      if(!patient.down)return patient.kind+' no longer needs help.';
      if(patient.downCause==='hunger'&&!w.food)return 'No food remains to treat starvation.';
      return 'The rescue route to '+patient.kind+' is unsafe.';
    }
    case 'funeral':
      if(v.dark(w))return 'The funeral paused at nightfall.';
      return w.family.graves.some(g=>g.pending)?'The funeral procession became unsafe.':'The funeral ended before arrival.';
    case 'relight':return v.lanterns(w,true).find(l=>l.id===t.id)?.lit?
      'The lantern is already lit.':'The lantern is no longer reachable.';
    case 'leisure':return 'The resting spot became unsafe.';
    case 'gather':return 'The nest is empty.';
    case 'fell':case 'pick':
      if(w.trees.find(b=>b.id===t.id)?.fire)return 'The tree caught fire.';
      if(t.job==='fell')return 'The tree is no longer available.';
      return v.season(w)==='Winter'?'Winter cleared the orchard.':'The apples are gone.';
    case 'tend':case 'water':case 'sow':case 'reap':{
      if(v.season(w)==='Winter')return 'Winter froze the fields.';
      const crop=w.crops.find(c=>c.id===t.id);
      return crop&&v.suitableSite.harvest(crop)?'The crop finished growing.':'The crop is no longer available.';
    }
    default:return 'The worksite became unavailable.';
  }
}
module.exports=monitorDuty;
