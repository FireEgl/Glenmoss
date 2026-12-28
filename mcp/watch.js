'use strict';
const {performance}=require('node:perf_hooks');
const v=require('../src/world');
const duties=require('./duties');
const needs=require('./needs');
const monitorDuty=require('./interruptions');

// The simulation already advances independently. Observe its actual cycle
// counters, even when a visitor spends much longer than estimated on a job.
// After an early reply, keep observing the cycle without a request, timeout
// or progress token. A session notification can still report its completion.
function watchDuty(w,a,request,reply){
  const {requestId,signal,notify}=request||{};
  const requestedDuty=a.duty,before=a.completedCycles[requestedDuty]||0,start=performance.now();
  const elapsed=()=>performance.now()-start;
  let finished=false;
  const interruption=request&&monitorDuty(w,a,requestedDuty);
  function finish(outcome,reason){
    if(finished)return;
    finished=true;
    unsubscribe?.();
    clearInterval(checkTimer);
    clearInterval(progressTimer);
    signal?.removeEventListener('abort',cancel);
    const completedDuty=outcome==='completed'?requestedDuty:undefined;
    reply({outcome,requestedDuty,completedDuty,reason,elapsedSeconds:Math.round(elapsed()/1000)});
  }
  const cancel=()=>finish('cancelled');
  function check(atTick=false){
    if(finished)return;
    if(signal?.aborted)return cancel();
    if(a.failedDuty?.requestedDuty===requestedDuty)return finish('failed',a.failedDuty.reason);
    if(a.dead)return finish('dead','Died of '+a.deathCause+'.');
    const credited=a.completedCycles[requestedDuty]>before;
    const rested=requestedDuty==='sleep'&&a.rested&&a.inside&&a.rest===v.restMax;
    // A later alarm cannot interrupt a cycle already credited. Keep the
    // usual reply-time snapshot for completed jobs at the end of a batch.
    if(credited||rested){
      if(!atTick)finish('completed');
      return;
    }
    if(request&&a.down)return a.downCause?
      finish('incapacitated','Collapsed from '+a.downCause+'.'):
      finish('wounded',a.struckBy?'Struck down by '+a.struckBy+'.':'Wounded and awaiting rescue.');
    const reason=interruption?.();
    if(reason)return finish('interrupted',reason);
    // A new order can queue behind a load already in transit. Only that
    // delivery (including a miner still underground) survives reassignment.
    const hauling=a.cargo?.duty===requestedDuty||
      requestedDuty==='mine'&&a.task?.job==='mine'&&a.task.phase!=='approach';
    if(a.duty!==requestedDuty&&!hauling)return finish('interrupted','The '+requestedDuty+' assignment ended.');
    // Tokenless clients cannot use progress to extend the common 60s timeout.
    if(request&&!notify&&elapsed()>=50_000)finish('in_progress');
  }
  async function progress(){
    check();
    if(finished)return;
    const job=duties(w,a,requestedDuty)[0];
    // Elapsed real seconds always increase, including while the world is
    // paused. Only supply a projected total when the work is underway.
    const seconds=Math.round(elapsed()/1000),active=job.state==='active'&&!a.fear;
    const state=w.paused?'paused':a.fear?'taking cover':job.state;
    const duty=job.activity?requestedDuty+' / '+job.activity:requestedDuty;
    const {secondsUntilExhaustion,secondsUntilStarvation}=needs(w,a);
    const message=[duty,state,a.action,...(a.conflict?[v.claimText(a.conflict)]:[]),seconds+'s elapsed',
      ...(active?['~'+job.estimatedSeconds+'s remaining']:[]),
      secondsUntilExhaustion+'s until exhaustion while awake',secondsUntilStarvation+'s until starvation'].join(' · ');
    try{
      await notify({progress:seconds,...(active?{total:seconds+job.estimatedSeconds}:{}),message});
    }catch{finish('disconnected')}
  }
  const checkTimer=setInterval(check,100);
  const unsubscribe=request?v.onTick(w,()=>check(true)):undefined;
  // A background order must not keep a stopped server alive.
  if(!request)checkTimer.unref?.();
  const progressTimer=notify&&setInterval(progress,20_000);
  signal?.addEventListener('abort',cancel,{once:true});
  return {check,finish,requestId};
}
module.exports=watchDuty;
