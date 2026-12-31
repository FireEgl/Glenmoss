'use strict';
const v=require('../src/world');
const {wallAttacker}=require('../src/combat');
const {estimatedSecondsUntilCollapse}=require('../src/construction');
const {responsesThisTick}=require('../src/chronicle');
const {ateRation,rescueHelper}=require('../src/survival');
const {sleeping}=require('../src/villagers');
const needs=require('./needs');
const warningSeconds=60,reminderSeconds=10;
const reminderTicks=Math.round(reminderSeconds/v.step);

const fireSite=b=>b.size===undefined?{cottage:b.style+1,x:b.x}:{tree:b.type,x:b.x};
const monsterInfo=p=>({monster:p.kind,monsterId:p.id});

// Public speech and order explanations reach current visitors in this
// valley immediately, even when the simulation clock is paused.
const messageListeners=new WeakMap();
function shareMessage(w,author,data){
  const notice={...data,name:author.kind,tick:w.tick};
  let recipients=0;
  for(const peer of w.actors){
    if(!peer.agent||peer.dead||peer===author)continue;
    const receive=messageListeners.get(peer);
    if(receive){receive(notice);recipients++}
  }
  return recipients;
}

// Trigger at the same point in the visitor's day at every game speed.
// The client compares the readings with duties in real seconds.
function personalAlerts(w,a,add){
  const {secondsUntilStarvation,secondsUntilExhaustion}=needs(w,a);
  const limit=warningSeconds/w.speed,asleep=sleeping(w,a);
  if(ateRation(w,a))add('ration_eaten',{type:'ration_eaten',secondsUntilStarvation});
  // Hunger keeps rising during sleep, including an unassisted recovery nap.
  if((!a.down||asleep)&&secondsUntilStarvation<=limit)
    add('hunger',{type:'hunger',secondsUntilStarvation,ration:!!a.ration});
  if(!a.down&&!asleep&&secondsUntilExhaustion<=limit)
    add('exhaustion',{type:'exhaustion',secondsUntilExhaustion});
}

// Each live incident has its own reminder clock. Reading a tool result
// acknowledges the latest warning without moving the next reminder.
function watchAlerts(w,visitor,onAlert){
  let active=new Map(),shelter,reportedPatient,reportedFire;
  const unseen=new Map();
  function remember(key,alert){
    unseen.delete(key);
    unseen.set(key,alert);
    if(unseen.size>8){
      // A burst of messages must not displace danger or outcome notices.
      const message=[...unseen].find(([,entry])=>entry.type==='duty_reason'||entry.type==='say');
      unseen.delete(message?.[0]??unseen.keys().next().value);
    }
  }
  function scan(initial=false){
    const current=new Map(),fresh=[],reminders=[],resolved=[];
    const responses=responsesThisTick(w),endedAttacks=new Map();
    // Follow the exact target, including during the run to get water or
    // into range. A patrol or a queued order cannot cover a different threat.
    const helperFor=target=>responses.find(r=>r.target===target&&!r.outcome&&
      !r.helper.dead&&!r.helper.down&&!r.helper.fear)?.helper.kind;
    const inside=visitor.inside&&w.houses.find(h=>Math.abs(visitor.x-h.x)<=3);
    function add(key,data){
      if(data.type==='fire')reportedFire=w.tick;
      const old=active.get(key);
      const changed=!old||data.type!==old.type||data.cause!==old.cause||data.yourShelter&&!old.yourShelter||
        data.type==='hunger'&&data.secondsUntilStarvation===0&&old.secondsUntilStarvation>0||
        data.nearby&&!old.approached||data.monsterId!==old.monsterId||old.helper&&!data.helper;
      const due=changed||!data.helper&&w.tick-old.tick>=reminderTicks;
      const alert={...data,tick:due?w.tick:old.tick};
      // The first close approach is urgent. Crossing back and forth does
      // not restart the clock on every step.
      current.set(key,{...alert,approached:data.nearby||old?.approached});
      // Only new incidents and escalations can wake a duty wait. Reminders
      // refresh live readings and status waits without becoming unread.
      if(changed){
        fresh.push(alert);
        remember(key,alert);
      }else if(due)reminders.push(alert);
    }
    function resolve(key,data,helper){
      unseen.delete(key);
      if(helper===visitor)return;
      const notice={...data,helper:helper?.kind,tick:w.tick};
      // Keep the result even if the same place needs help again before a read.
      remember(key+'@'+w.tick,notice);
      resolved.push(notice);
    }
    // One incident, two distinct notifications, even for late arrivals.
    const storm=w.tornadoWarning||w.tornado;
    if(storm){
      const direction=storm.dir>0?'east':'west';
      if(w.tornadoWarning)add('tornado',{type:'tornado_warning',direction,secondsUntilTornado:v.tornadoCountdown(w,w.speed)});
      else add('tornado',{type:'tornado',x:v.tornadoAt(storm,w.tick).x,direction});
    }else if(active.has('tornado')){
      const cancelled=active.get('tornado').type==='tornado_warning';
      resolve('tornado',{type:cancelled?'tornado_warning_cancelled':'tornado_lifted'});
    }
    for(const h of w.houses){
      const cottage=h.style+1;
      const location={cottage,x:h.x,intactPercent:v.cottagePercent(h),
        yourShelter:inside===h||undefined};
      if(h.fire||h.burnedAt===w.tick){
        // Evacuation can happen on the very tick that ignites the roof.
        if(shelter===h&&inside!==h)location.justLeft=true;
        if(h.fire)add('fire'+h.id,{type:'fire',...location,bucketsRemaining:Math.ceil(h.fire/30),
          estimatedSecondsUntilCollapse:estimatedSecondsUntilCollapse(w,h),helper:helperFor(h)});
        else add('ruin'+h.id,{type:'cottage_destroyed',...location});
      }
      const key='wall'+h.id,attacker=wallAttacker(w,h);
      if(attacker&&!attacker.dead&&!attacker.retreat){
        add(key,{type:'cottage_attack',...location,...monsterInfo(attacker),helper:helperFor(attacker)});
      }else if(active.has(key)&&h.burnedAt!==w.tick){
        const attack=active.get(key);
        unseen.delete(key);
        endedAttacks.set(attack.monsterId,{key,cottage,monster:attack.monster});
      }
    }
    shelter=inside;
    for(const p of w.actors){
      if(p.dead)continue;
      const x=Math.round(p.x);
      if(p.group==='person'&&p.down){
        if(p!==visitor)reportedPatient=p.kind;
        add('down'+p.id,{type:'villager_down',name:p.kind,cause:p.downCause||'wounds',x,
          depth:p.depth||undefined,...v.rescueTimers(p,w.speed),helper:rescueHelper(w,p)?.kind??null,
          receivingAid:p.tendedAt===w.tick||undefined});
      }else if(p.group==='monster'&&!p.retreat){
        const distance=Math.abs(p.x-visitor.x);
        add('monster'+p.id,{type:'monster',...monsterInfo(p),x,nearby:!visitor.depth&&distance<=v.crossbowRange,
          helper:helperFor(p)});
      }
    }
    for(const tree of w.trees)if(tree.fire)
      add('fire'+tree.id,{type:'fire',...fireSite(tree),bucketsRemaining:Math.ceil(tree.fire/30),helper:helperFor(tree)});
    personalAlerts(w,visitor,add);
    // A retreat can precede the fatal bolt. Only the actual blow earns a
    // kill, even if the sighting already cleared or the bolt hit a bystander.
    if(!initial)for(const {target,helper,outcome} of responses){
      if(outcome==='rescued')resolve('down'+target.id,{type:'villager_rescued',name:target.kind},helper);
      if(outcome==='extinguished')resolve('fire'+target.id,{type:'fire_extinguished',...fireSite(target)},helper);
      if(outcome==='escaped'){
        resolve('monster'+target.id,{type:'monster_escaped',...monsterInfo(target),x:Math.round(target.x)});
      }
      if(outcome==='killed'){
        const cottage=endedAttacks.get(target.id)?.cottage;
        endedAttacks.delete(target.id);
        resolve('monster'+target.id,{type:'monster_killed',...monsterInfo(target),x:Math.round(target.x),cottage},helper);
      }
    }
    for(const [monsterId,{key,monster,cottage}] of endedAttacks){
      // An attacker may simply wander off. Credit a defender only for
      // a confirmed hit on that attacker as wall contact ended.
      const hit=responses.find(r=>r.outcome==='hit'&&r.target.id===monsterId);
      resolve(key,{type:'cottage_attack_ended',monsterId,monster,cottage},hit?.helper);
    }
    active=current;
    return {fresh,reminders,resolved};
  }
  scan(true); // Login includes live dangers, never outcomes from before the visit.
  messageListeners.set(visitor,notice=>{
    // Several distinct messages can arrive on the same tick.
    remember(Symbol(notice.type),notice);
    onAlert({reason:unreadReason(),resolved:[notice]});
  });
  function stop(){
    messageListeners.delete(visitor);
    stopTicks();
  }
  const stopTicks=v.onTick(w,()=>{
    if(visitor.dead){
      stop();active.clear();unseen.clear();
      onAlert({});
      return;
    }
    const updates=scan();
    if(updates.fresh.length)updates.reason=unreadReason(true);
    if(updates.fresh.length||updates.reminders.length||updates.resolved.length)onAlert(updates);
  });
  function read(villager){
    // Some clients never forward logging notifications to the model.
    // Keep short-lived incidents until a normal tool reply carries them.
    const alerts=[];
    for(const [key,{approached,...alert}] of active){
      if(unseen.get(key)?.justLeft)alert.justLeft=true;
      // Speed can change while paused, without an intervening scan.
      if(alert.type==='hunger')alert.secondsUntilStarvation=villager.secondsUntilStarvation;
      if(alert.type==='exhaustion')alert.secondsUntilExhaustion=villager.secondsUntilExhaustion;
      if(alert.type==='tornado_warning')alert.secondsUntilTornado=v.tornadoCountdown(w,w.speed);
      if(alert.type==='fire'&&alert.cottage)
        alert.estimatedSecondsUntilCollapse=estimatedSecondsUntilCollapse(w,v.cottageByNumber(w,alert.cottage));
      alerts.push(alert);
    }
    const recentAlerts=[];
    for(const [key,alert] of unseen)if(!active.has(key))recentAlerts.push(alert);
    unseen.clear();
    // A client may still be acting on a warning after the incident ends.
    // A fresh reply showing the all-clear ends that ambiguity.
    if(!alerts.some(alert=>alert.type==='villager_down'&&alert.name!==visitor.kind))reportedPatient=undefined;
    if(!alerts.some(alert=>alert.type==='fire'))reportedFire=undefined;
    return {alerts:alerts.length?alerts:undefined,recentAlerts:recentAlerts.length?recentAlerts:undefined};
  }
  function hasAlerts(afterTick=-1){
    if(unseen.size)return true;
    for(const alert of active.values())if(!alert.helper&&alert.tick>afterTick)return true;
    return false;
  }
  // A warning or message can arrive while the client is deciding what to
  // do. Check again at order time, giving outstanding dangers priority.
  function unreadReason(afterDispatch=false){
    const {inside}=visitor,duty=visitor.order?.duty;
    for(const key of unseen.keys()){
      const alert=active.get(key);
      if(!alert||alert.helper)continue;
      const {type,monster,cottage,name,cause}=alert;
      if(type==='tornado_warning')return 'Tornado warning. A tornado will move '+alert.direction+' in '+v.tornadoCountdown(w,w.speed)+'s.';
      if(type==='tornado')return 'A tornado is moving '+alert.direction+' through the valley.';
      if(type==='villager_down'){
        if(duty==='rescue'&&(!afterDispatch||visitor.task?.job==='rescue'))continue;
        return name+' is down from '+cause+'. No helper is assigned.';
      }
      if(type==='cottage_destroyed')return 'Cottage '+cottage+' was destroyed.';
      if(type==='fire'){
        if(duty==='fight_fire')continue;
        return (cottage?'Cottage '+cottage:'The '+alert.tree.toLowerCase()+' tree at x='+alert.x)+' is on fire.';
      }
      if(type==='ration_eaten')return 'Ate the emergency ration.';
      if(type==='hunger'){
        if(visitor.task?.job==='eat')continue;
        if(alert.secondsUntilStarvation===0)return 'Starving. Healing stops and HP falls until fed.';
        return 'Hungry. '+needs(w,visitor).secondsUntilStarvation+'s until '+
          (visitor.ration?'the emergency ration is used.':'starvation.');
      }
      if(type==='exhaustion'){
        if(visitor.task?.job==='sleep')continue;
        return 'Tired. '+needs(w,visitor).secondsUntilExhaustion+'s of awake time left.';
      }
      // A patrol can engage nearby threats. A pursuit covers only its target.
      if(duty==='guard'&&(visitor.order.monsterId===undefined||visitor.order.monsterId===alert.monsterId))continue;
      if(duty==='eat_supper'&&inside)continue;
      if(type==='cottage_attack')return (monster||'A monster')+' is attacking cottage '+cottage+'.';
      if(type==='monster')return monster+(alert.nearby?' is nearby.':' sighted at x='+alert.x+'.');
    }
    // Keep the visitor's own words in recentAlerts, separate from the
    // server's explanation for returning early. Outcomes can wait.
    for(const {type,name} of unseen.values()){
      if(type==='say')return name+' sent a message.';
      if(type==='duty_reason')return name+' shared a duty reason.';
    }
  }
  return {stop,read,hasAlerts,unreadReason,get reportedPatient(){return reportedPatient},get reportedFire(){return reportedFire}};
}
module.exports={watchAlerts,shareMessage,warningSeconds,reminderSeconds};
