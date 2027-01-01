/* Rules used by both the simulation and the Node visitor estimates.
   Positions are world pixels. Durations stay in ticks until the MCP boundary. */
const GlenmossWork=(()=>{
  const {dutyJobs,exclusive}=typeof module!=='undefined'?require('./catalog'):GlenmossCatalog;
  const {step,speed,walkingPace,personSpeed,mealTarget,mealPace,advance,paceFactor,company}=
    typeof module!=='undefined'?require('./motion'):GlenmossMotion;
  const yearTicks=216/step,visitorAge=25;
  // Keep the energy scale of existing saves. These are simulation seconds
  // to drain or refill a complete bar, independent of the calendar clock.
  const restMax=1440,awakeSeconds=480,sleepSeconds=72,mealSeconds=300;
  const restLoss=restMax/(awakeSeconds/step),restGain=restMax/(sleepSeconds/step);
  const hungerGain=100/(mealSeconds/step),rationHunger=50,slowHunger=99;
  // Nine-meal EMA. Sample before replacing hunger, never on a mere order.
  const nextMealAverage=(average=mealTarget,hunger)=>average+(hunger-average)*2/(9+1);
  function eat(a,remaining=0){
    if(a.agent)a.mealHungerAvg=nextMealAverage(a.mealHungerAvg,a.hunger);
    a.hunger=remaining;
  }
  function mealStats(a){
    const mealHungerAvg=Math.round((a.mealHungerAvg??mealTarget)*10)/10;
    return {mealHungerAvg,mealSlowdownPercent:Math.round((1-mealPace(mealHungerAvg))*1000)/10};
  }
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
  const workTicks={
    leisure:120,build:25,fell:40,eat:14,relight:18,reap:28,water:24,tend:32,
    pick:26,gather:14,sow:19,hunt:13,collect:13,deliver:7,repair:1/step,fill:9,douse:11,aid:2.5/step
  };
  // Each timber spans ten health points. Keep fractional work in the old
  // repair units so a paid section from an older save can finish in place.
  const workPause=.32,rebuildRate=10*workTicks.repair/workTicks.build;
  const rebuiltTicks=h=>Math.floor(((h.health%10)*workTicks.repair+(h.repairTicks||0))/rebuildRate);
  function constructionTicks(h,done=0){
    const sections=10-(h?.build||0);
    if(h?.burnedAt!==undefined)done=rebuiltTicks(h);
    return sections*workTicks.build-done+Math.max(0,sections-1)*Math.floor(workPause/step);
  }
  // A load takes about as long to break free as a round trip underground.
  const mine={ladderStep:1.65,strikePeriod:6,firstStrike:4,extractionStrikes:60,load:3};
  const patrol={minWalk:66,extraWalk:122,minSpeed:15,extraSpeed:6};
  const workSpeed=(rate,hunger)=>rate*(hunger>=slowHunger?.81:1);
  const streamX=style=>16+(style%3-1)*9;
  const douseX=(fire,style)=>fire.x-Math.sign(fire.x)*(fire.size!==undefined?25:35+style%2*6);
  const extractionTicks=mine.firstStrike+(mine.extractionStrikes-1)*mine.strikePeriod;
  const climbTicks=depth=>Math.ceil(Math.max(0,depth)/mine.ladderStep);

  // Only the choice of work differs. The same task carries the claim, location
  // and action label whether the order comes from a resident or an MCP client.
  function siteTask(w,duty,site,label){
    return {job:dutyJobs[duty],id:site.id,x:site.x,label,claimedAt:w.tick};
  }
  // Forecast just one leg with the same step as walk(). Keep direction for
  // hills, the current stride for work in progress and birthdays en route.
  // Nearby walkers can affect the approach. Beyond them the path is open
  // and the MCP margin covers traffic we can't predict.
  function travelTicks(w,a,from,to,rate,{delay=0,stop=0,underground=false,work=false}={}){
    const dir=Math.sign(to-from),run=rate===speed.run;
    const personal=run?1:paceFactor(a.id??w.next);
    const surface=!underground&&!run;
    const here=from===a.x&&!delay;
    const ease=here&&surface&&rate<30?company(w,a,dir):1;
    let x=from,vx=here?a.vx||0:0,ticks=0;
    let age=a.age??visitorAge;
    // Birthdays are processed by nature() once per simulation second.
    let birthday=a.birthday===undefined?Infinity:Math.ceil((a.birthday+(age+1)*yearTicks)/10)*10;
    let average=a.mealHungerAvg,pace=personSpeed(age,rate,average);
    const until=level=>Math.ceil((level-a.hunger-1e-9)/hungerGain);
    let hungry=work?until(slowHunger)-delay:Infinity;
    // A carried ration is eaten after movement. It changes the next step
    // and every later leg, including the trip home after working on site.
    const ration=a.ration?Math.max(1,until(100))-delay:Infinity;
    const afterRation=Math.max(1,ration+1);
    while((to-x)*dir>stop+1e-8){
      ticks++;
      if(ticks===afterRation){
        if(a.agent)average=nextMealAverage(average,100);
        if(work)hungry=ration+Math.ceil((slowHunger-rationHunger)/hungerGain);
        pace=personSpeed(age,rate,average);
      }
      if(w.tick+delay+ticks>=birthday){
        pace=personSpeed(++age,rate,average);
        birthday+=yearTicks;
      }
      const left=(to-x)*dir-stop;
      const nearby=ticks<12?ease+(1-ease)*ticks/12:1;
      vx=dir*advance(x,dir,left,vx,ticks>=hungry?workSpeed(pace,slowHunger):pace,personal,surface,nearby);
      x+=vx;
    }
    return ticks;
  }
  // Budget the same phases used by mineWork, starting at the current phase.
  // Birthdays spent mining also affect how fast the worker can haul the load home.
  function mineTripTicks(w,a,t,{entrance,drop,delay=0}){
    const phase=t?.phase||'approach',d=w.mine.drives[t?.index]||w.mine.drives.at(-1);
    const face=entrance+d.offset,depth=a.depth||0;
    let ticks=0;
    const walk=(from,to,rate,opts)=>{ticks+=travelTicks(w,a,from,to,rate,{delay:delay+ticks,...opts})};
    if(phase==='approach'){walk(a.x,entrance,speed.toMine);ticks++}
    if(phase==='approach'||phase==='down')ticks+=climbTicks(d.level-depth);
    if(['approach','down','tunnel'].includes(phase)){
      walk(phase==='tunnel'?a.x:entrance,face,speed.tunnel,{underground:true});ticks++;
    }
    if(phase!=='return'&&phase!=='up'){
      ticks+=Math.max(0,extractionTicks-(phase==='extract'?t.work||0:0));
    }
    if(phase!=='up'){
      walk(phase==='return'?a.x:face,entrance,speed.haul,{underground:true});ticks++;
      ticks+=climbTicks(d.level);
    }else ticks+=climbTicks(depth);
    walk(entrance,drop,speed.walk,{stop:3,work:true});
    return ticks+workTicks.deliver;
  }
  return {step,yearTicks,visitorAge,restMax,restLoss,restGain,awakeSeconds,sleepSeconds,mealSeconds,
    hungerGain,unassistedRest,afterAwake,hungerAfter,eat,rationHunger,mealStats,mealTarget,mealPace,
    speed,workTicks,mine,patrol,dutyJobs,exclusive,siteTask,
    workPause,rebuildRate,rebuiltTicks,constructionTicks,
    walkingPace,personSpeed,workSpeed,streamX,douseX,extractionTicks,climbTicks,mineTripTicks,travelTicks};
})();
if(typeof module!=='undefined')module.exports=GlenmossWork;
