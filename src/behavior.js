/* Villager priorities. Residents choose their own work and visitors follow orders. */
const GlenmossBehavior = (() => {
  const {onShift,wantsBed}=typeof module!=='undefined'?require('./villagers'):GlenmossVillagers;
  const {speed,workTicks,siteTask}=typeof module!=='undefined'?require('./work'):GlenmossWork;
  const {edge,dark,wet,extended,nearest,safeHome,game,huntingLimit,season,villagerRunSpeed,walk,
    crossbowRange,nearestHome,scorched,leaveBed,needsFood,guardRecovery,nearbyFoe,monsterById}=typeof module!=='undefined'?require('./core'):GlenmossCore;
  const {log}=typeof module!=='undefined'?require('./chronicle'):GlenmossChronicle;
  const {releaseTask,interrupt,checkFieldwork,responds,completed,dutyHold,mealAvailable,carry}=typeof module!=='undefined'?require('./orders'):GlenmossOrders;
  const {startShift,mineWork,leaveMine}=typeof module!=='undefined'?require('./mining'):GlenmossMining;
  const {lampRound}=typeof module!=='undefined'?require('./lanterns'):GlenmossLanterns;
  const {supperTask,sleepTask,enterCottage,sleepAt,escapeDanger,helpUp,residentSleep}=typeof module!=='undefined'?require('./survival'):GlenmossSurvival;
  const {emergencyProject,fightFire,checkDestination}=typeof module!=='undefined'?require('./construction'):GlenmossConstruction;
  const {attendFuneral,attendWedding,childhood}=typeof module!=='undefined'?require('./families'):GlenmossFamilies;
  const {aimCrossbow,planPatrol}=typeof module!=='undefined'?require('./combat'):GlenmossCombat;
  const {settle,leisureTask}=typeof module!=='undefined'?require('./wildlife'):GlenmossWildlife;
  const {performTask}=typeof module!=='undefined'?require('./actions'):GlenmossActions;
  const {approachingTornado}=typeof module!=='undefined'?require('./weather'):GlenmossWeather;
  const {celebrate}=typeof module!=='undefined'?require('./environment'):GlenmossEnvironment;
  const {siteTasks,dutyTasks}=typeof module!=='undefined'?require('./duties'):GlenmossDuties;

  // Readers keep their seat indoors. Outside, a leisure break or a tired
  // visitor without shelter seeks a quiet spot. Other idle readers stay put.
  function readBook(w,a,inCottage,seekSpot){
    if(inCottage||!seekSpot)a.bed??={x:a.x,alt:0,label:'Reading a book'};
    if(!settle(w,a,speed.leisure,0)){
      a.action='Watching the sky';a.move=false;
    }else if(inCottage&&a.resting)a.inside=true;
  }
  function restVisitor(w,a,home,bedtime,inCottage){
    a.wait=0;
    if(!bedtime||!home){
      a.task=null;
      return readBook(w,a,inCottage,bedtime);
    }
    if(a.bed)leaveBed(a);
    if(a.task?.job!=='sleep')a.task=sleepTask(home);
    else if(a.task.x!==home.x){
      const destination=w.houses.find(h=>h.x===a.task.x&&safeHome(h));
      if(destination)home=destination;
      else a.task=sleepTask(home);
    }
    a.action=a.task.label;
    if(sleepAt(w,a,home))a.task.work=(a.task.work||0)+1;
  }
  function takeBreak(w,a,inCottage){
    let t=a.task;
    if(t?.job==='leisure'&&t.activity==='stroll'&&scorched(w,t.x)){
      releaseTask(a,'The resting spot became unsafe.');
      t=null;
    }
    if(t?.job!=='leisure')t=a.task=leisureTask(w,a,inCottage);
    if(t.activity==='read'){
      readBook(w,a,inCottage,true);
      if(a.bed){
        t.x=a.bed.x;
        if(!a.resting)return;
      }
    }else{
      a.action=t.label;
      if(!walk(w,a,t.x,speed.leisure,4))return;
      a.action=t.x===16?'Watching the stream':'Watching the clouds';
    }
    if(++t.work<workTicks.leisure)return;
    if(a.bed)leaveBed(a);
    a.task=null;a.action='Finishing a break';
    completed(w,a,'auto');
  }
  function chooseVisitor(w,a){
    if(!a.order)return;
    if(a.order.duty==='guard'){
      if(a.order.monsterId===undefined)planPatrol(w,a);
      return;
    }
    // A missing target is checked at the end of this tick. Leave the
    // worker free for dispatch instead of assigning a stationary watch.
    a.task=dutyTasks(w,a)[a.order.duty]??null;
  }
  function chooseResident(w,a,home){
    if(a.hunger>60&&mealAvailable(w))return a.task=supperTask(home);
    if(a.retiredAt!==undefined){
      const cottage=w.houses.find(h=>h.id===a.home&&safeHome(h))||home;
      const stream=!cottage||Math.abs(a.x-16)>24;
      a.task={job:'stroll',x:stream?16:cottage.x,label:'Taking a stroll',
        rest:stream?'Watching the stream':'Resting by the cottage'};
      return;
    }
    if(a.style===3){
      if(!needsFood(w))return planPatrol(w,a);
      // On winter nights and extended nights, take a close shot for a low pantry.
      const night=dark(w);
      if(w.tick>=w.nextHunt&&(!night||w.food<=8&&(extended(w)||season(w)==='Winter'))){
        const limit=huntingLimit(w);
        const prey=nearest(w.actors,a.x,b=>!b.dead&&!b.born&&game.includes(b.kind)&&Math.abs(b.x)<=limit,
          night?crossbowRange:380);
        if(prey)return a.task={job:'hunt',x:prey.x,id:prey.id,claimedAt:w.tick,label:'Tracking a '+prey.kind.toLowerCase()};
      }
      if(!dark(w)&&w.actors.filter(b=>b.kind==='Trout'&&b.travel===undefined).length>1&&w.tick>=(w.nextFish||0)){
        a.task={job:'fish',x:4,label:'Fishing for trout'};return;
      }
      return planPatrol(w,a);
    }
    const {jobs,hasRuin,repairFirst}=siteTasks(w,a);
    const {harvest,collect_eggs:eggs,plant,pick_apples:apples,chop_wood:timber}=jobs;
    const builder=[0,5,2].includes(a.style);
    const grower=a.role==='Farmer'||a.role==='Gardener';
    if((extended(w)&&w.food<=8)||(!w.food&&a.hunger>55)||jobs.cones){
      const food=eggs||harvest||apples||jobs.cones;
      if(food)return a.task=food;
    }
    if(!home){
      const project=emergencyProject(w,a,jobs.rebuild);
      if(project){
        const {h,job,cost,delay}=project;
        const busy=w.actors.some(p=>p!==a&&p.task?.id===h.id);
        // Any free working adult can take over an abandoned site until
        // shelter returns. The ranger keeps watch and retirees stay retired.
        if(!busy&&!delay&&cost.iron<=w.mine.ore&&(w.wood||h.repairTicks!==undefined)){
          return a.task=siteTask(w,job,h,job==='repair'?'Repairing a cottage':
            job==='rebuild'?'Rebuilding cottage '+(h.style+1):'Building a cottage');
        }
        // A second worker can fetch supplies without taking the builder's site.
        if(cost.timber>w.wood&&timber&&!w.actors.some(p=>p.load==='wood'||p.task?.job==='fell'))
          return a.task={...timber,label:'Cutting timber for shelter'};
        if(cost.iron>w.mine.ore&&startShift(w,a))return;
        return a.task=eggs||harvest||apples||{job:'watch',x:a.x,label:'Keeping watch'};
      }
    }
    // Rebuild a lost home before expanding. The mill accepts deliveries
    // even when no cottage survives.
    if(builder&&hasRuin){
      if(jobs.rebuild)return a.task=jobs.rebuild;
      if(!w.wood&&timber)return a.task={...timber,label:'Cutting timber to rebuild'};
    }
    if(builder&&repairFirst)return a.task=jobs.repair;
    // Don't leave a village without iron doing fieldwork forever.
    if(!w.mine.ore&&w.houses.some(h=>!h.ironPaid&&(h.build<10||h.health<86||h.tiles||h.scorch))&&startShift(w,a))return;
    if(a.role==='Farmer'&&plant&&Math.abs(a.x-plant.x)<50)return a.task=plant;
    if(eggs&&(grower||w.food<=8))return a.task=eggs;
    // Keep a worker bringing in food while other villagers fix storm damage.
    if(w.food<=10&&harvest&&(grower||(builder&&w.actors.some(p=>p.task?.job==='repair'))))return a.task=harvest;
    if(startShift(w,a))return;
    if(builder){
      if(timber&&(!w.wood||(a.style===2&&w.wood<6)))return a.task=timber;
      if(jobs.build)return a.task=jobs.build;
      if(timber&&w.wood<5)return a.task=timber;
    }
    if(eggs)return a.task=eggs;
    // Seed a nearby empty plot before walking to a distant harvest.
    if(plant&&(!harvest||Math.abs(a.x-plant.x)<Math.abs(a.x-harvest.x)+12))return a.task=plant;
    a.task=harvest||jobs.water||apples||jobs.weed||{job:'watch',x:a.x,label:'Keeping watch'};
  }
  // Only residents interrupt work on their own initiative for a festival,
  // a meal, a nap or the evening lantern round.
  function residentRoutine(w,a,home,wasInside){
    if(w.festival&&celebrate(w,a))return true;
    if(residentSleep(w,a,home))return true;
    if(!a.cargo&&a.hunger>65&&a.travel===undefined&&!w.court?.pair.includes(a.id)&&
       !['eat','pick','reap','gather','collect'].includes(a.task?.job)){
      // Stop a long construction job for supper, or forage if the pantry
      // is empty. Cottage progress is stored on the structure itself.
      if(mealAvailable(w)){a.task=supperTask(home);a.wait=0}
      else if(a.task?.job==='build'||a.task?.job==='repair')a.task=null;
    }
    // A walk to supper is part of the meal. Don't replace it with a lamp
    // round before the first bite, even if the nearest wick is on the way.
    if(a.task?.job==='eat'||a.hunger>60&&mealAvailable(w))return false;
    return lampRound(w,a,wasInside,home);
  }
  function nightShift(w,a){
    if(!extended(w)||a.age<18||a.retiredAt!==undefined)return false;
    // Trades start 30 seconds apart, with the farmer and carpenter on
    // opposite halves of a 180-second rotation. Finish short jobs first.
    const phase=(w.tick-w.phaseStart+900*(a.style%2)+300*Math.floor(a.style/2))%1800;
    return phase<1100||!!a.cargo||['reap','pick','gather','sow','fell','eat'].includes(a.task?.job);
  }
  // A storm can keep everyone indoors past dawn. Resume the countdown
  // when it clears, leaving emergencies and ongoing tasks to the usual rules.
  function gettingReady(w,a,home,shelter){
    if(a.task||a.napping||shelter||a.age<18&&wet(w))return false;
    if(w.houses.some(h=>h.fire)||w.trees.some(t=>t.fire))return false;
    if(--a.morningDelay<=0)delete a.morningDelay;
    enterCottage(w,a,home,speed.home,false);
    a.action='Getting ready for the day';
    return true;
  }
  function worker(w,a){
    if(a.activityCode)delete a.activityCode;
    delete a.vigil;
    delete a.camping;
    if(a.agent)delete a.guardRest;
    if(a.task?.job==='funeral'){
      // The procession assigns a fresh standing position each tick.
      if(a.order?.duty==='attend_funeral'&&!w.funeral?.spots.includes(a.id))
        interrupt(a,dark(w)?'The funeral paused at nightfall.':'The funeral procession became unsafe.');
      a.task=null;
    }
    if(a.down)return;
    if(a.depth&&a.task?.job!=='mine'){
      if(a.task?.job==='rescue'&&helpUp(w,a))return;
      leaveMine(w,a);return;
    }
    const funnel=!a.depth&&approachingTornado(w,a.x);
    if(!funnel&&a.fear?.kind==='tornado')a.fear=null;
    if(!funnel&&a.fear?.friendly){
      if(w.tick<a.fear.until&&!walk(w,a,a.fear.goal,villagerRunSpeed,0))return;
      a.fear=null;
    }
    if(a.order?.fireTarget&&![...w.houses,...w.trees].some(b=>b.id===a.order.fireTarget&&b.fire)){
      if(a.task?.job==='douse')a.task=null;
      delete a.order.fireTarget;delete a.order.doused;
    }
    checkFieldwork(w,a);
    if(a.agent&&!dutyHold(a))a.style=a.order?.duty==='guard'?3:5;
    const home=nearestHome(w,a.x),guard=a.style===3;
    if(a.travel!==undefined&&Math.abs(a.x)>edge){walk(w,a,a.travel,funnel?villagerRunSpeed:speed.home,0);return}
    if(a.agent&&a.travel!==undefined)delete a.travel;
    const wasInside=a.inside;
    a.inside=false;
    if(!w.festival&&a.task?.job==='fireworks')a.task=null;
    const directed=a.agent;
    const shelter=!directed&&(w.weather==='Storm'||w.severe||dark(w)&&!nightShift(w,a)&&!w.court?.pair.includes(a.id));
    // Once below the entrance, finish the trip and take the ladder back to the surface.
    if(onShift(a)){mineWork(w,a);return}
    let foe=nearbyFoe(w,a);
    const retreat=!guard||a.life<3||(a.fear&&a.life<guardRecovery);
    // A visitor can eat or sleep in the cottage reached while fleeing.
    // A pending pickup still takes precedence over a queued order.
    const bedtime=a.agent&&wantsBed(a);
    const inCottage=wasInside&&home&&Math.abs(home.x-a.x)<=3;
    if(a.morningDelay&&!inCottage)delete a.morningDelay;
    const indoorOrder=inCottage&&a.agent&&a.task?.job!=='collect'&&
      (bedtime||a.order?.duty==='eat_supper'&&mealAvailable(w));
    if(!indoorOrder&&(funnel||retreat)){
      const threat=funnel||(foe&&Math.abs(foe.x-a.x)<134?foe:null);
      if(escapeDanger(w,a,threat,wasInside))return;
    }else a.fear=null;
    // An explicit target changes aim only after the usual safety checks.
    if(guard&&a.order?.monsterId!==undefined)foe=retreat?null:monsterById(w,a.order.monsterId);
    // A visitor can flee or finish a prior haul, but never delegate
    // decisions about work, meals or emergencies to the resident planner.
    if(a.order?.duty==='auto'&&!dutyHold(a))return takeBreak(w,a,inCottage);
    if(a.morningDelay&&!foe&&gettingReady(w,a,home,shelter))return;
    if(w.funeral&&!foe&&a.task?.job!=='rescue'&&attendFuneral(w,a))return;
    if(a.age<18)return residentSleep(w,a,home)||childhood(w,a,home);
    if(a.task?.job==='rescue'&&!foe&&helpUp(w,a))return;
    checkDestination(w,a);
    // Only villagers who were outside this tick can tend a lamp before bed.
    if(!(guard&&foe)){
      if(responds(a,'fight_fire')&&fightFire(w,a))return;
      if(a.order?.fireTarget){a.move=false;a.action='Watching the fire';return}
      if(!directed&&residentRoutine(w,a,home,wasInside))return;
    }
    if(a.agent&&(!a.order||bedtime)&&!dutyHold(a))return restVisitor(w,a,home,bedtime,inCottage);
    if(((!guard&&shelter)||(guard&&a.life<3&&!foe))&&home){
      if(a.agent)a.guardRest=true;
      a.action='Heading indoors';
      if(a.task?.job!=='collect')a.task=null;
      a.wait=0;
      enterCottage(w,a,home,speed.home,dark(w));
      return;
    }
    if(guard&&foe){
      if(!['deliver','collect'].includes(a.task?.job))a.task=null;
      a.wait=0;
      aimCrossbow(w,a,foe,villagerRunSpeed,true);
      return;
    }
    if(a.travel!==undefined){
      a.action='Walking to the village';
      if(!walk(w,a,a.travel,speed.home,3))return;
      delete a.travel;
      log(w,a.kind+' moved in to work as a '+a.role.toLowerCase()+'.','home',a);
    }
    if(w.court&&attendWedding(w,a))return;
    // A passing fox is a threat to the hens. Take a shot from the patrol
    // route without turning it into a chase or taking on a second delivery.
    if(guard&&!directed&&a.task?.job!=='eat'){
      const fox=nearest(w.actors,a.x,b=>b.kind==='Fox'&&!b.dead&&!b.hidden&&
        Math.abs(b.x)<=edge&&Math.abs(b.x-a.x)<=crossbowRange);
      if(fox){
        a.wait=0;a.activityCode='defend';
        aimCrossbow(w,a,fox,speed.guard,true);
        return;
      }
    }
    if(a.wait>0){a.move=false;return}
    if(a.cargo&&a.task?.job!=='deliver')carry(w,a,a.load,a.cargo.amount,a.cargo.grain);
    // Finish hauling cargo and collecting an existing kill, but don't start
    // or continue gathering more food while the pantry is full.
    if(!directed&&!needsFood(w)&&['fish','hunt','pick','reap','gather'].includes(a.task?.job))a.task=null;
    // Replace older stationary watch orders and fixed end-to-end patrols.
    if(!a.task||guard&&(a.task.job==='watch'||a.task.job==='patrol'&&!a.route)){
      if(directed){
        chooseVisitor(w,a);
        if(!a.task){a.move=false;return}
      }else chooseResident(w,a,home);
    }
    performTask(w,a,home,wasInside,guard);
  }

  return {worker};
})();
if(typeof module!=='undefined')module.exports=GlenmossBehavior;
