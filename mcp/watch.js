'use strict';
const {performance}=require('node:perf_hooks');
const v=require('../src/world');
const duties=require('./duties');
const needs=require('./needs');
const {observeOrder}=require('../src/orders');

// The simulation already advances independently. Observe its actual cycle
// counters, even when a visitor spends much longer than estimated on a job.
// After an early reply, keep observing the cycle without a request, timeout
// or progress token. A session notification can still report its completion.
function watchDuty(w,a,request,reply,record){
  const {requestId,signal,notify}=request||{};
  const order=a.order,requestedDuty=order.duty,start=performance.now();
  const elapsed=()=>performance.now()-start;
  let finished=false;
  const observe=observeOrder(w,a,!request);
  function finish(outcome,reason){
    if(finished)return;
    finished=true;
    unsubscribe?.();
    clearInterval(checkTimer);
    clearInterval(progressTimer);
    signal?.removeEventListener('abort',cancel);
    const duty=outcome==='completed'?{completedDuty:requestedDuty}:{requestedDuty};
    const conflict=outcome==='failed'?a.failedDuty?.conflict:undefined;
    reply({outcome,...duty,reason,conflict,monsterId:order.monsterId,
      targetOutcome:order.targetOutcome,elapsedSeconds:Math.round(elapsed()/1000)});
  }
  const cancel=()=>finish('cancelled');
  function check(atTick=false,alert){
    if(finished)return;
    if(signal?.aborted)return cancel();
    const result=observe();
    if(result){
      // A queued duty needs the exact handoff tick even in a long batch.
      // Other completions can use the usual end-of-batch snapshot.
      if(!atTick||record?.next||result.outcome!=='completed')finish(result.outcome,result.reason);
      return;
    }
    // Completion, failure and actual interruptions on this tick win over
    // an unrelated warning. The underlying order continues on an alert.
    if(alert)return finish('in_progress',alert);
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
    const message=[duty,state,a.action,seconds+'s elapsed',
      ...(active?['~'+job.estimatedSeconds+'s remaining']:[]),
      secondsUntilExhaustion+'s until exhaustion while awake',secondsUntilStarvation?secondsUntilStarvation+'s until starvation':'starving'].join(' · ');
    try{
      await notify({progress:seconds,...(active?{total:seconds+job.estimatedSeconds}:{}),message});
    }catch{finish('disconnected')}
  }
  const checkTimer=setInterval(check,100);
  const unsubscribe=v.onTick(w,()=>{
    if(request||record?.next)check(true);
  });
  // A background order must not keep a stopped server alive.
  if(!request)checkTimer.unref?.();
  // Allow 15 seconds for delivery before the SDK's default 60-second timeout.
  const progressTimer=notify&&setInterval(progress,45_000);
  signal?.addEventListener('abort',cancel,{once:true});
  return {check,finish,requestId};
}
module.exports=watchDuty;
