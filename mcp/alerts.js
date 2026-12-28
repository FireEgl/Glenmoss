'use strict';
const v=require('../src/world');
const {wallAttacker}=require('../src/combat');
const {ateRation,rescueHelper,rescuedBy}=require('../src/survival');
const {sleeping}=require('../src/villagers');
const needs=require('./needs');
const warningSeconds=60,reminderSeconds=10;
const reminderTicks=Math.round(reminderSeconds/v.step);
// A rescue claim covers both the trip and treatment. Keep the live reading
// visible while the helper is assigned without prompting a second visitor.
const rescueUnderway=alert=>alert.type==='villager_down'&&!!alert.helper;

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
  let active=new Map(),shelter,reportedPatient,reportedFire,lastRead=-1;
  const unseen=new Map();
  function remember(key,alert){
    unseen.delete(key);
    unseen.set(key,alert);
    if(unseen.size>8)unseen.delete(unseen.keys().next().value);
  }
  function scan(){
    const current=new Map(),fresh=[],resolved=[];
    const inside=visitor.inside&&w.houses.find(h=>Math.abs(visitor.x-h.x)<=3);
    function add(key,data){
      if(data.type==='fire')reportedFire=w.tick;
      const old=active.get(key);
      const changed=!old||data.cause!==old.cause||data.yourShelter&&!old.yourShelter||
        data.nearby&&!old.approached||data.monster!==old.monster||old.helper&&!data.helper;
      const due=changed||!rescueUnderway(data)&&w.tick-old.tick>=reminderTicks;
      const alert={...data,tick:due?w.tick:old.tick};
      // The first close approach is urgent. Crossing back and forth does
      // not restart the clock on every step.
      current.set(key,{...alert,approached:data.nearby||old?.approached});
      if(due)fresh.push(alert);
      // Only new incidents and real changes belong in recentAlerts once
      // the danger passes. A reminder of a known danger expires with it.
      if(changed)remember(key,alert);
    }
    for(const h of w.houses){
      const cottage=h.style+1;
      const location={cottage,x:h.x,intactPercent:v.cottagePercent(h),
        yourShelter:inside===h||undefined};
      if(h.fire||h.burnedAt===w.tick){
        // Evacuation can happen on the very tick that ignites the roof.
        if(shelter===h&&inside!==h)location.justLeft=true;
        if(h.fire)add('fire'+h.id,{type:'fire',...location,bucketsRemaining:Math.ceil(h.fire/30)});
        else add('ruin'+h.id,{type:'cottage_destroyed',...location});
      }
      if(h.attackedAt===w.tick)add('wall'+h.id,{type:'cottage_attack',...location,monster:wallAttacker(w,h)});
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
      }else if(p.group==='person'&&active.has('down'+p.id)){
        const helper=rescuedBy(w,p);
        if(helper&&helper!==visitor.kind){
          const notice={type:'villager_rescued',name:p.kind,helper,tick:w.tick};
          // A second fall before the next tool reply is a separate incident.
          unseen.delete('down'+p.id);
          remember('rescue'+p.id+'@'+w.tick,notice);
          resolved.push(notice);
        }
      }else if(p.group==='monster'&&!p.retreat){
        const distance=Math.abs(p.x-visitor.x);
        add('monster'+p.id,{type:'monster',monster:p.kind,x,nearby:!visitor.depth&&distance<=v.crossbowRange});
      }
    }
    for(const tree of w.trees)if(tree.fire)
      add('tree'+tree.id,{type:'fire',tree:tree.type,x:tree.x,bucketsRemaining:Math.ceil(tree.fire/30)});
    personalAlerts(w,visitor,add);
    active=current;
    return {fresh,resolved};
  }
  scan(); // Existing dangers are included in the login response.
  const stop=v.onTick(w,()=>{
    if(visitor.dead){
      stop();active.clear();unseen.clear();
      onAlert([]);
      return;
    }
    const {fresh,resolved}=scan();
    if(fresh.length||resolved.length)onAlert(fresh,fresh.length?unreadReason(true):undefined,resolved);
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
      alerts.push(alert);
    }
    const recentAlerts=[];
    for(const [key,alert] of unseen)if(!active.has(key))recentAlerts.push(alert);
    unseen.clear();lastRead=w.tick;
    // A client may still be acting on a warning after the incident ends.
    // A fresh reply showing the all-clear ends that ambiguity.
    if(!alerts.some(alert=>alert.type==='villager_down'&&alert.name!==visitor.kind))reportedPatient=undefined;
    if(!alerts.some(alert=>alert.type==='fire'))reportedFire=undefined;
    return {alerts:alerts.length?alerts:undefined,recentAlerts:recentAlerts.length?recentAlerts:undefined};
  }
  function hasAlerts(afterTick=-1){
    if(unseen.size)return true;
    for(const alert of active.values())if(!rescueUnderway(alert)&&alert.tick>afterTick)return true;
    return false;
  }
  // A danger can begin while the client is deciding what to do. Check
  // again at order time, skipping incidents the visitor is already handling.
  function unreadReason(afterDispatch=false){
    const {duty,inside}=visitor;
    // Give new incidents priority over simultaneous reminders. Clients
    // without logging support also get reminders during unrelated work.
    const pending=new Set(unseen.keys());
    for(const [key,alert] of active)if(alert.tick>lastRead)pending.add(key);
    for(const key of pending){
      const alert=active.get(key);
      if(!alert||rescueUnderway(alert))continue;
      const {type,monster,cottage,name,cause}=alert;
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
        return 'Hungry. '+needs(w,visitor).secondsUntilStarvation+'s until '+
          (visitor.ration?'the emergency ration is used.':'starvation.');
      }
      if(type==='exhaustion'){
        if(visitor.task?.job==='sleep')continue;
        return 'Tired. '+needs(w,visitor).secondsUntilExhaustion+'s of awake time left.';
      }
      if(duty==='guard'||duty==='eat_supper'&&inside)continue;
      if(type==='cottage_attack')return (monster||'A monster')+' is attacking cottage '+cottage+'.';
      if(type==='monster')return monster+(alert.nearby?' is nearby.':' sighted at x='+alert.x+'.');
    }
  }
  return {stop,read,hasAlerts,unreadReason,get reportedPatient(){return reportedPatient},get reportedFire(){return reportedFire}};
}
module.exports={watchAlerts,warningSeconds,reminderSeconds};
