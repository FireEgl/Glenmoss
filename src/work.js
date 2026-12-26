/* Rules used by both the simulation and the Node visitor estimates.
   Positions are world pixels. Durations stay in ticks until the MCP boundary. */
const GlenmossWork=(()=>{
  const step=.1,yearTicks=240,visitorAge=25;
  // Keep the energy scale of existing saves. These are simulation seconds
  // to drain or refill a complete bar, independent of the calendar clock.
  const restMax=1440,awakeSeconds=240,sleepSeconds=72,outdoorSeconds=300,indoorSeconds=500;
  const restLoss=restMax/(awakeSeconds/step),restGain=restMax/(sleepSeconds/step);
  const awakeHunger=100/(outdoorSeconds/step),shelteredHunger=100/(indoorSeconds/step);
  // A third of a hunger point per second and fractional energy use can
  // otherwise leave a sliver at a threshold and delay collapse by a tick.
  function afterAwake(rest,ticks=1){
    return Math.max(0,Math.round((rest-ticks*restLoss)*10)/10);
  }
  function hungerAfter(hunger,rate,ticks=1){
    const value=Math.min(100,hunger+rate*ticks),whole=Math.round(value);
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
  const mine={ladderStep:1.65,shaftStep:6,tunnelStep:7,rubbleStep:10,
    strikePeriod:6,firstStrike:4,extractionStrikes:4};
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
  const digTicks=(distance,increment)=>Math.ceil(Math.max(0,distance)/increment)*mine.strikePeriod;

  // Only the choice of work differs. The same task carries the claim, location
  // and action label whether the order comes from a resident or an MCP client.
  function siteTask(w,duty,site,label){
    return {job:dutyJobs[duty],id:site.id,x:site.x,label,claimedAt:w.tick};
  }
  function walkTicks(distance,rate,age){
    return Math.ceil(Math.abs(distance)/(personSpeed(age,rate)*step));
  }
  // Advance by birthdays, without ticking a copy of the world or consuming RNG.
  // A visitor can age several years on a single trip across the valley.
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
  // The caller supplies its walking forecast (current pace or future birthdays).
  function mineTripTicks(m,a,t,{entrance,drop,travel,cleared=m.blockage?.cleared||0}){
    const phase=t?.phase||'approach',d=m.drives[t?.index]||m.drives.at(-1);
    const length=Math.abs(d.offset),depth=a.depth||0;
    let ticks=0;
    const walk=(distance,rate)=>{ticks+=travel(distance,rate,ticks)};
    if(phase==='approach')walk(a.x-entrance,speed.toMine);
    if(phase==='approach'||phase==='down'){
      ticks+=climbTicks(d.level-depth)+digTicks(d.level-m.depth,mine.shaftStep);
      if(m.blockage)ticks+=digTicks(100-cleared,mine.rubbleStep);
    }
    if(['approach','down','dig'].includes(phase)){
      walk(Math.max(0,length-(phase==='dig'?Math.abs(a.x-entrance):0)),speed.tunnel);
      ticks+=digTicks(length-d.dug,mine.tunnelStep);
    }
    if(!['return','up','collapse'].includes(phase)){
      ticks+=Math.max(0,extractionTicks-(phase==='extract'?t.work||0:0));
    }
    if(phase!=='up'&&phase!=='collapse'){
      walk(phase==='return'?a.x-entrance:length,speed.haul);
      ticks+=climbTicks(d.level);
    }else ticks+=climbTicks(depth);
    walk(drop-entrance,speed.walk);
    return ticks+workTicks.deliver;
  }
  return {step,yearTicks,visitorAge,restMax,restLoss,restGain,awakeSeconds,sleepSeconds,outdoorSeconds,indoorSeconds,
    awakeHunger,shelteredHunger,afterAwake,hungerAfter,speed,workTicks,mine,patrol,dutyJobs,exclusive,siteTask,
    walkingPace,personSpeed,workSpeed,streamX,douseX,extractionTicks,climbTicks,mineTripTicks,walkTicks,travelTicks};
})();
if(typeof module!=='undefined')module.exports=GlenmossWork;
