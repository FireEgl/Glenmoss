'use strict';
const v=require('../src/world');
const watchDuty=require('./watch');
const {targetIssue,orderCottage}=require('../src/duties');
const {currentAssignment}=require('./visitor');
const {shareMessage}=require('./alerts');
const {insideCottage}=require('../src/villagers');

// The visit moves between transports on reconnect. Its receipts stay here,
// outside world saves. The same duty can run many times in one life.
let nextOrderId=1;
const historyLimit=32;
const terminal=outcome=>outcome==='completed'||outcome==='failed'||outcome==='dead';
const sameTarget=(x,y)=>x.duty===y.duty&&x.cottage===y.cottage&&x.monsterId===y.monsterId;
const waitExplanations={
  in_progress:'The 50-second wait limit was reached without a progress token.',
  cancelled:'The client cancelled the wait.',
  disconnected:'The client connection closed during the wait.'
};

function trackAssignments(w,a,notify){
  const history=new Map(),background=new Map();
  let active,pending;
  function remember(orderId,report){
    if(active?.orderId===orderId)active=undefined;
    history.set(orderId,report);
    if(history.size>historyLimit)history.delete(history.keys().next().value);
  }
  function check(){
    pending?.check();
    for(const watch of background.values())watch.check();
  }
  // Keep the single pending choice private to the visit. Observers can
  // change as the client waits, disconnects or retries the same order.
  function queueIssue(next,prior){
    if(!Object.hasOwn(v.dutyJobs,next.duty))return 'Unknown queued duty. Call list_duties for details.';
    if(prior&&(!sameTarget(prior,next)||prior.reason!==next.reason))
      return 'One duty is already queued. The current order and queue are unchanged.';
    return targetIssue(w,next.duty,next.cottage,next.monsterId,true);
  }
  function enqueue(next){
    if(!active||active.order!==a.order||a.dead)return 'No active duty to queue behind.';
    const error=queueIssue(next,active.next);
    if(error)return error;
    active.next=next;
  }
  function advance(receipt,next){
    // No prior observations or claims carry over to this new cycle.
    const result=dispatch(next,{},true);
    receipt.nextOrderId=result.orderId??nextOrderId++;
    if(!result.outcome)return;
    // A blocked job or a repeat of fully rested sleep can finish at dispatch.
    // Give it its own replayable outcome without changing the first success.
    const done={...result,orderId:receipt.nextOrderId};
    remember(done.orderId,done);
    if(done.reason)receipt.nextFailure=done.reason;
    return done;
  }
  function settle(record,report,deliver){
    const {order,orderId,next}=record;
    const receipt={...report,orderId,cottage:order.cottage};
    let instant;
    if(terminal(report.outcome)){
      const runNext=active===record&&next&&report.outcome==='completed';
      remember(orderId,receipt);
      if(runNext)instant=advance(receipt,next);
    }
    // Even if both orders finish on the same tick, report the first one first.
    deliver?.(receipt);
    if(instant)notify(instant);
  }
  // A new job can be queued behind an earlier delivery. Keep its completion
  // notice separate from the current wait, even when both finish in one batch.
  function follow(record){
    const {order}=record;
    const watch=watchDuty(w,a,null,report=>{
      background.delete(order.duty);
      if(!terminal(report.outcome))return;
      settle(record,report,report.outcome==='dead'?undefined:notify);
    },record);
    background.set(order.duty,watch);
  }
  function select(args,options){
    const result=dispatch(args,options);
    if(args.next&&result.outcome==='completed'){
      const instant=advance(result,args.next);
      if(instant)notify(instant);
    }
    return result;
  }
  function dispatch(args,options,automatic=false){
    const {duty,cottage,monsterId,next}=args;
    const issue=targetIssue(w,duty,cottage,monsterId);
    if(issue){
      const failure={requestedDuty:duty,cottage,monsterId,reason:issue};
      if(automatic)a.failedDuty=failure;
      return {outcome:'failed',...failure,elapsedSeconds:0};
    }
    const retry=active&&sameTarget(active.order,{duty,cottage:orderCottage(w,duty,cottage),monsterId});
    if(next){
      const error=queueIssue(next,retry?active.next:undefined);
      if(error)return {error};
    }
    if(active&&!retry)delete active.next;
    const reason='A new order selected '+args.duty+'.';
    pending?.finish('reassigned',reason);
    background.get(args.duty)?.finish('reassigned');
    const previous=active;
    v.selectDuty(w,a,duty,cottage,{...options,monsterId});
    const {order}=a;
    if(previous&&previous.order!==order){
      const {order:old,orderId}=previous;
      const outcome=retry&&a.failedDuty?{outcome:'failed',...a.failedDuty}:
        {outcome:'reassigned',requestedDuty:old.duty,cottage:old.cottage,monsterId:old.monsterId,reason};
      remember(orderId,{...outcome,orderId});
    }
    if(order&&order!==previous?.order)active={order,orderId:nextOrderId++};
    // Stop replaced orders before an unrelated idle nap can earn credit.
    check();
    if(a.failedDuty)return {outcome:'failed',...a.failedDuty,elapsedSeconds:0};
    if(!order){
      const home=insideCottage(w,a);
      return {outcome:'completed',completedDuty:duty,cottage:home&&home.style+1,elapsedSeconds:0};
    }
    if(next)active.next=next;
    if(args.reason!==undefined&&args.reason!==order.reason){
      order.reason=args.reason;
      shareMessage(w,a,{type:'duty_reason',duty,cottage:order.cottage,monsterId,reason:order.reason});
    }
    const assignment=currentAssignment(w,a);
    order.estimate??=assignment.estimatedSeconds;
    order.elapsedMs??=0;
    if(automatic||args.wait===false){
      order.progressRequested=false;
      order.clientWaiting=false;
      order.waitReason=automatic?'Queued duty started in the background.':'The client requested an immediate reply (wait:false).';
      follow(active);
    }
    return {orderId:active.orderId,assignment};
  }
  function wait(request,unreadReason,respond){
    const record=active,{order}=record;
    background.get(order.duty)?.finish('reassigned');
    order.progressRequested=!!request.notify;
    order.clientWaiting=true;
    order.waitReason=undefined;
    return new Promise(resolve=>{
      pending=watchDuty(w,a,request,report=>{
        pending=null;
        order.clientWaiting=false;
        order.waitReason=report.reason??waitExplanations[report.outcome];
        if(!terminal(report.outcome)&&a.order===order&&report.outcome!=='logged_out')follow(record);
        settle(record,report,receipt=>resolve(respond(receipt)));
      },record);
      pending.check(false,unreadReason());
    });
  }
  function stop(){
    pending?.finish('logged_out','The visitor left the village.');
    for(const watch of background.values())watch.finish('logged_out');
  }
  return {select,enqueue,wait,check,stop,
    get pending(){return pending},
    get queued(){return !a.dead&&a.order===active?.order?active?.next:undefined},
    get orderId(){return !a.dead&&a.order===active?.order?active?.orderId:undefined},
    outcome:id=>history.get(id)};
}
module.exports=trackAssignments;
