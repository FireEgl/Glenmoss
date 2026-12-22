'use strict';
const v=require('../src/world');

// Daytime combat fixtures represent survivors of the preceding night.
// Actual arrivals are exercised separately through the simulation clock.
module.exports=function monster(w,kind='Stone brute'){
  const raid=kind!=='Moss blob';
  return {id:w.next++,kind,group:'monster',raid,x:-v.entry,home:-440,goal:0,dir:1,
    alt:v.species[kind][2],move:true,wait:0,cd:.8,enteredAt:0,life:raid?8:3,
    action:'Arriving from the west'};
};
