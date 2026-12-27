/* Rules used by both the simulation and the Node visitor estimates.
   Positions are world pixels. Durations stay in ticks until the MCP boundary. */
const GlenmossWork=(()=>{
  const step=.1,yearTicks=216/step,visitorAge=25;
  // Keep the energy scale of existing saves. These are simulation seconds
  // to drain or refill a complete bar, independent of the calendar clock.
  const restMax=1440,awakeSeconds=480,sleepSeconds=72,mealSeconds=300;
  const restLoss=restMax/(awakeSeconds/step),restGain=restMax/(sleepSeconds/step);
  const hungerGain=100/(mealSeconds/step);
  // Only ordinary rest is available for other work or shown in a meter.
  const unassistedRest=a=>a.bedWalk?.unassisted??a.rest;
  // A third of a hunger point per second and fractional energy use can
  // otherwise leave a sliver at a threshold and delay collapse by a tick.
  function afterAwake(rest,ticks=1){
    return Math.max(0,Math.round((rest-ticks*restLoss)*10)/10);
  }
  function hungerAfter(hunger,ticks=1){
    const value=Math.min(100,hunger+hungerGain*ticks),whole=Math.round(value);
    return Math.abs(value-whole)<1e-9?whole:value;
  }
  const speed={
    walk:19,guard:21,run:40,home:22,leisure:15,lantern:25,procession:28,
    toWater:37,bucket:34,toMine:20,tunnel:18,haul:16
  };
  const workTicks={
    leisure:120,build:25,fell:40,eat:14,relight:18,reap:28,water:24,tend:32,
    pick:26,gather:14,sow:19,deliver:7,repair:1/step,fill:9,douse:11,aid:2.5/step
  };
  // Each timber spans ten health points. Keep fractional work in the old
  // repair units so a paid section from an older save can finish in place.
  const sectionWait=.32,rebuildRate=10*workTicks.repair/workTicks.build;
  const rebuiltTicks=h=>Math.floor(((h.health%10)*workTicks.repair+(h.repairTicks||0))/rebuildRate);
  function constructionTicks(h,done=0){
    const sections=10-(h?.build||0);
    if(h?.burnedAt!==undefined)done=rebuiltTicks(h);
    return sections*workTicks.build-done+Math.max(0,sections-1)*Math.floor(sectionWait/step);
  }
  // A load takes about as long to break free as a round trip underground.
  const mine={ladderStep:1.65,strikePeriod:6,firstStrike:4,extractionStrikes:60,load:3};
  const patrol={minWalk:66,extraWalk:122,minSpeed:15,extraSpeed:6};
  const dutyJobs={
    auto:'leisure',guard:'patrol',harvest:'reap',pick_apples:'pick',collect_eggs:'gather',plant:'sow',
    water:'water',weed:'tend',chop_wood:'fell',mine:'mine',repair:'repair',rebuild:'build',build:'build',sleep:'sleep',
    fight_fire:'douse',rescue:'rescue',attend_funeral:'funeral',light_lantern:'relight',eat_supper:'eat'
  };
  // Rebuilding uses the build task and is distinguished by the ruin on site.
  const exclusive={};
  for(const id of ['harvest','pick_apples','collect_eggs','chop_wood','plant','water','weed',
      'build','repair','light_lantern','rescue','mine'])exclusive[dutyJobs[id]]=id;

  const walkingPace=age=>1-Math.min(50,Math.max(0,age-30))/100;
  const personSpeed=(age,rate)=>rate===speed.run?rate:rate*walkingPace(age);
  const workSpeed=(rate,hunger)=>rate*(hunger>=99?.81:1);
  const streamX=style=>16+(style%3-1)*9;
  const douseX=(fire,style)=>fire.x-Math.sign(fire.x)*(fire.size!==undefined?25:35+style%2*6);
  const extractionTicks=mine.firstStrike+(mine.extractionStrikes-1)*mine.strikePeriod;
  const climbTicks=depth=>Math.ceil(Math.max(0,depth)/mine.ladderStep);

  // Only the choice of work differs. The same task carries the claim, location
  // and action label whether the order comes from a resident or an MCP client.
  function siteTask(w,duty,site,label){
    return {job:dutyJobs[duty],id:site.id,x:site.x,label,claimedAt:w.tick};
  }
  function walkTicks(distance,rate,age){
    return Math.ceil(Math.abs(distance)/(personSpeed(age,rate)*step));
  }
  // Advance by birthdays, without ticking a copy of the world or consuming RNG.
  // A worker can have a birthday partway through a shift.
  function travelTicks(w,a,distance,rate,delay=0){
    const age=a.age??visitorAge;
    const phase=a.birthday===undefined?0:(w.tick-a.birthday)%yearTicks;
    let elapsed=0,remaining=Math.abs(distance);
    while(remaining>0){
      const time=phase+delay+elapsed;
      const years=age+Math.floor(time/yearTicks);
      const duration=walkTicks(remaining,rate,years);
      const untilBirthday=yearTicks-time%yearTicks;
      if(duration<=untilBirthday||years>=80||rate===speed.run)return elapsed+duration;
      remaining-=untilBirthday*personSpeed(years,rate)*step;
      elapsed+=untilBirthday;
    }
    return elapsed;
  }
  // Budget the same phases used by mineWork, starting at the current phase.
  // Birthdays spent mining also affect how fast the worker can haul the load home.
  function mineTripTicks(w,a,t,{entrance,drop,delay=0}){
    const phase=t?.phase||'approach',d=w.mine.drives[t?.index]||w.mine.drives.at(-1);
    const length=Math.abs(d.offset),depth=a.depth||0;
    let ticks=0;
    const walk=(distance,rate)=>{ticks+=travelTicks(w,a,distance,rate,delay+ticks)};
    if(phase==='approach')walk(a.x-entrance,speed.toMine);
    if(phase==='approach'||phase==='down')ticks+=climbTicks(d.level-depth);
    if(['approach','down','tunnel'].includes(phase)){
      walk(phase==='tunnel'?entrance+d.offset-a.x:length,speed.tunnel);
    }
    if(phase!=='return'&&phase!=='up'){
      ticks+=Math.max(0,extractionTicks-(phase==='extract'?t.work||0:0));
    }
    if(phase!=='up'){
      walk(phase==='return'?a.x-entrance:length,speed.haul);
      ticks+=climbTicks(d.level);
    }else ticks+=climbTicks(depth);
    walk(drop-entrance,speed.walk);
    return ticks+workTicks.deliver;
  }
  return {step,yearTicks,visitorAge,restMax,restLoss,restGain,awakeSeconds,sleepSeconds,mealSeconds,
    hungerGain,unassistedRest,afterAwake,hungerAfter,speed,workTicks,mine,patrol,dutyJobs,exclusive,siteTask,
    sectionWait,rebuildRate,rebuiltTicks,constructionTicks,
    walkingPace,personSpeed,workSpeed,streamX,douseX,extractionTicks,climbTicks,mineTripTicks,walkTicks,travelTicks};
})();
if(typeof module!=='undefined')module.exports=GlenmossWork;
