'use strict';
const v=require('../src/world');
const watchDuty=require('./watch');

// The visit moves between transports on reconnect. Its receipts stay here,
// outside world saves. The same duty can run many times in one life.
let nextOrderId=1;
const historyLimit=32;
const terminal=outcome=>outcome==='completed'||outcome==='failed'||outcome==='dead';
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
  // A new job can be queued behind an earlier delivery. Keep its completion
  // notice separate from the current wait, even when both finish in one batch.
  function follow({order,orderId}){
    const watch=watchDuty(w,a,null,report=>{
      background.delete(order.duty);
      if(!terminal(report.outcome))return;
      const receipt={...report,orderId,cottage:order.cottage};
      remember(orderId,receipt);
      if(report.outcome!=='dead')notify(receipt);
    });
    background.set(order.duty,watch);
  }
  function select(args,options){
    const reason='A new order selected '+args.duty+'.';
    pending?.finish('reassigned',reason);
    background.get(args.duty)?.finish('reassigned');
    const previous=active;
    v.selectDuty(w,a,args.duty,args.cottage,options);
    const {order}=a;
    if(previous&&previous.order!==order){
      const {order:old,orderId}=previous;
      const retry=old.duty===args.duty&&old.cottage===args.cottage&&old.monsterId===args.monsterId;
      const outcome=retry&&a.failedDuty?{outcome:'failed',...a.failedDuty}:
        {outcome:'reassigned',requestedDuty:old.duty,cottage:old.cottage,monsterId:old.monsterId,reason};
      remember(orderId,{...outcome,orderId});
    }
    if(order&&order!==previous?.order)active={order,orderId:nextOrderId++};
    // Stop replaced orders before an unrelated idle nap can earn credit.
    check();
    if(order&&args.wait===false){
      order.progressRequested=false;
      order.clientWaiting=false;
      order.waitReason='The client requested an immediate reply (wait:false).';
      follow(active);
    }
  }
  function wait(request,unreadReason,respond){
    const record=active,{order,orderId}=record;
    background.get(order.duty)?.finish('reassigned');
    order.progressRequested=!!request.notify;
    order.clientWaiting=true;
    order.waitReason=undefined;
    return new Promise(resolve=>{
      pending=watchDuty(w,a,request,report=>{
        pending=null;
        order.clientWaiting=false;
        order.waitReason=report.reason??waitExplanations[report.outcome];
        const receipt={...report,orderId,cottage:order.cottage};
        if(terminal(report.outcome))remember(orderId,receipt);
        else if(a.order===order&&report.outcome!=='logged_out')follow(record);
        resolve(respond(receipt));
      });
      pending.check(false,unreadReason());
    });
  }
  function stop(){
    pending?.finish('logged_out','The visitor left the village.');
    for(const watch of background.values())watch.finish('logged_out');
  }
  return {select,wait,check,stop,
    get pending(){return pending},
    get orderId(){return !a.dead&&a.order===active?.order?active?.orderId:undefined},
    outcome:id=>history.get(id)};
}
module.exports=trackAssignments;
