'use strict';
const {performance}=require('node:perf_hooks');
const v=require('../src/world');
const duties=require('./duties');

// The simulation already advances independently. Observe its actual cycle
// counters, even when a visitor spends much longer than estimated on a job.
function watchDuty(w,a,{requestId,signal,notify},reply){
  const requestedDuty=a.duty,before={...a.completedCycles},start=performance.now();
  const elapsed=()=>performance.now()-start;
  // Auto queues behind an existing delivery or underground shift. Its first
  // delivery belongs to the old order, even if auto later picks the same job.
  if(a.autoAfterTrip){
    const previous=a.cargo?.duty||'mine';
    before[previous]=(before[previous]||0)+1;
  }
  let finished=false;
  function finish(outcome,completedDuty){
    if(finished)return;
    finished=true;
    clearInterval(checkTimer);
    clearInterval(progressTimer);
    signal.removeEventListener('abort',cancel);
    reply({outcome,requestedDuty,completedDuty,elapsedSeconds:Math.round(elapsed()/1000)});
  }
  const cancel=()=>finish('cancelled');
  function check(){
    if(finished)return;
    if(signal.aborted)return cancel();
    if(a.dead)return finish('dead');
    const id=requestedDuty==='auto'?a.lastCompletedDuty:requestedDuty;
    const credited=id&&a.completedCycles[id]>(before[id]||0);
    const rested=id==='sleep'&&a.rested&&a.inside&&a.rest===v.restMax;
    if(credited||rested)return finish('completed',id);
    if(a.down)return finish(a.downCause?'incapacitated':'wounded');
    if(a.duty!==requestedDuty)return finish('interrupted');
    // Tokenless clients cannot use progress to extend the common 60s timeout.
    if(!notify&&elapsed()>=50_000)finish('in_progress');
  }
  async function progress(){
    check();
    if(finished)return;
    const job=duties(w,a,requestedDuty)[0];
    // Elapsed real seconds always increase, including while the world is
    // paused. Only supply a projected total when the work is underway.
    const seconds=Math.round(elapsed()/1000),active=job.state==='active'&&!a.fear;
    const state=w.paused?'paused':a.fear?'taking cover':job.state;
    const duty=job.chosenDuty?requestedDuty+' / '+job.chosenDuty:requestedDuty;
    const message=[duty,state,a.action,...(a.conflict?[a.conflict.site+' claimed by '+a.conflict.owner]:[]),seconds+'s elapsed',
      ...(active?['~'+job.estimatedSeconds+'s remaining']:[]),
      Math.ceil(100*a.rest/v.restMax)+'% rest',Math.floor(a.hunger)+'% hunger'].join(' · ');
    try{
      await notify({progress:seconds,...(active?{total:seconds+job.estimatedSeconds}:{}),message});
    }catch{finish('disconnected')}
  }
  const checkTimer=setInterval(check,100);
  const progressTimer=notify&&setInterval(progress,20_000);
  signal.addEventListener('abort',cancel,{once:true});
  return {check,finish,requestId};
}
module.exports=watchDuty;
