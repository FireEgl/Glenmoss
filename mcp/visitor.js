'use strict';
const v=require('../src/world');
const {condition,sleeping}=require('../src/villagers');
const {fullBucket}=require('../src/construction');
const duties=require('./duties');
const needs=require('./needs');

// Idle is a report, never an order. Only forecast work the client chose.
function currentAssignment(w,a){
  if(!a||a.dead)return;
  if(a.order)return duties(w,a,a.order.duty)[0];
  return {id:'idle',state:'idle',estimatedSeconds:0,description:a.action,
    context:{safeCottages:w.houses.filter(v.safeHome).length}};
}

function status(a,w){
  if(!a)return {state:'not_logged_in'};
  if(a.dead)return {state:'dead',name:a.kind,age:a.age,cause:a.deathCause};
  return {name:a.kind,age:a.age,state:condition(a),
    ...(a.down?{cause:a.downCause||'wounds',...v.rescueTimers(a,w.speed)}:{}),
    lastLantern:v.lastLantern(w,a),reason:a.order?.reason,
    duty:a.order?.duty??'idle',activity:a.action,task:a.task?.job??null,x:Math.round(a.x),depth:Math.round(a.depth||0),
    ...needs(w,a),
    idle:!a.order&&!v.dutyHold(a),
    sleeping:sleeping(w,a),
    lastCompletedDuty:a.lastCompletedDuty??null,completedCycles:{...a.completedCycles},
    health:Math.round(a.life*10)/10,maxHealth:10,ration:!!a.ration,
    carrying:fullBucket(a.task)?{item:'water',amount:1}:a.cargo?{item:a.load,amount:a.cargo.amount}:null,
    delivered:{food:a.delivered.food,wheat:a.delivered.grain,timber:a.delivered.wood,iron:a.delivered.ore},
    cottagesCompleted:a.story.homes,repairs:a.story.repairs,rescues:a.story.rescues,monstersSlain:a.story.kills};
}

// Legacy /world snapshots use "sleep" for an unassigned visitor. The
// save reader understands that value and the viewer reads order directly.
function viewerActor(a){
  const {order}=a;
  return {...a,duty:order?.duty??'sleep',dutyCottage:order?.cottage,workSince:order?.since,
    projectId:order?.projectId,rescueFor:order?.rescueFor,fireTarget:order?.fireTarget,
    doused:order?.doused,rested:a.stayAsleep};
}
module.exports={currentAssignment,status,viewerActor};
