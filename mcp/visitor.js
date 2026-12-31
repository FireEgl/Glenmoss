'use strict';
const v=require('../src/world');
const {condition,sleeping}=require('../src/villagers');
const {fullBucket}=require('../src/construction');
const needs=require('./needs');

// Older clients use "sleep" as the idle duty id. Keep that convention
// here at the two public boundaries. It must never create an order.
const reportedDuty=a=>a.order?.duty??'sleep';

function status(a,w){
  if(!a)return {state:'not_logged_in'};
  if(a.dead)return {state:'dead',name:a.kind,age:a.age,cause:a.deathCause};
  const duty=reportedDuty(a);
  return {name:a.kind,age:a.age,state:condition(a),
    ...(a.down?{cause:a.downCause||'wounds',...v.rescueTimers(a,w.speed)}:{}),
    lastLantern:v.lastLantern(w,a),reason:a.order?.reason,
    duty,activity:a.action,task:a.task?.job??null,x:Math.round(a.x),depth:Math.round(a.depth||0),
    ...needs(w,a),
    idle:duty==='sleep'&&!v.dutyHold(a)&&a.task?.job!=='douse',
    sleeping:sleeping(w,a),
    lastCompletedDuty:a.lastCompletedDuty??null,completedCycles:{...a.completedCycles},
    health:Math.round(a.life*10)/10,maxHealth:10,ration:!!a.ration,
    carrying:fullBucket(a.task)?{item:'water',amount:1}:a.cargo?{item:a.load,amount:a.cargo.amount}:null,
    delivered:{food:a.delivered.food,wheat:a.delivered.grain,timber:a.delivered.wood,iron:a.delivered.ore},
    cottagesCompleted:a.story.homes,repairs:a.story.repairs,rescues:a.story.rescues,monstersSlain:a.story.kills};
}

// The /world viewer also exposes the original flat fields. Always
// project them from the current order, leaving the simulation untouched.
function viewerActor(a){
  const {order}=a;
  return {...a,duty:reportedDuty(a),dutyCottage:order?.cottage,workSince:order?.since,
    projectId:order?.projectId,rescueFor:order?.rescueFor,fireTarget:order?.fireTarget,
    doused:order?.doused,rested:a.stayAsleep};
}
module.exports={reportedDuty,status,viewerActor};
