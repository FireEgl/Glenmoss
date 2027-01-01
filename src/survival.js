/* Hunger, rest, shelter, flight and rescue for all villagers. */
const GlenmossSurvival = (() => {
  const Work=typeof module!=='undefined'?require('./work'):GlenmossWork;
  const {step,speed,workTicks,restMax,restLoss}=Work;
  const {edge,clamp,nearest,effect,safeHome,pitX,mining,villagerRunSpeed,walk,hostile,exhausted,
    scorched,leaveBed,sleepReserve,sleepingIndoors,nearbyFoe}=typeof module!=='undefined'?require('./core'):GlenmossCore;
  const {log,tally,memory,recordResponse}=typeof module!=='undefined'?require('./chronicle'):GlenmossChronicle;
  const {releaseTask,danger,responds,completed,reservedMeals,mealAvailable,unload}=typeof module!=='undefined'?require('./orders'):GlenmossOrders;
  const {hasDelivery}=typeof module!=='undefined'?require('./villagers'):GlenmossVillagers;

  // Pack one real portion on the way out. Going past the door underground,
  // sleeping, eating and unloading at the door never draw another portion.
  function packRation(w,a,from){
    if(!a.move||a.down||a.depth||a.inside||w.food<2||a.task?.job==='eat')return;
    if(Math.abs(from-220)>3&&!w.houses.some(h=>safeHome(h)&&Math.abs(from-h.x)<=3))return;
    // Leave at least one shared meal and protect patients and current diners.
    const diners=w.actors.filter(p=>p.task?.job==='eat'&&!p.down&&!p.dead).length;
    if(w.food<=reservedMeals(w)+Math.max(1,diners))return;
    w.food--;a.ration=true;
  }
  // Report consumption on the tick it happens, independently of packing,
  // a normal supper or returning a portion on logout. Never enter the save.
  const rationTicks=new WeakMap();
  const ateRation=(w,a)=>rationTicks.get(a)===w.tick;
  function eatRation(w,a){
    rationTicks.set(a,w.tick);
    // Only consumed at 100% hunger. A ration lasts half as long as supper.
    a.ration=false;Work.eat(a,Work.rationHunger);
    effect(w,a,'heart',23);
    log(w,a.kind+' ate their last ration to avoid starvation.','heart',a);
    // No second helping if the emergency meal overtook a supper order.
    // A load, mine shift or escape in progress is independent of the ration.
    if(a.task?.job==='eat')a.task=null;
    if(a.order?.duty==='eat_supper')completed(w,a,'eat_supper');
  }
  const supperTask=home=>({job:'eat',x:home?.x??220,label:'Eating supper'});
  const sleepTask=h=>({job:'sleep',x:h.x,label:'Heading to cottage '+(h.style+1)+' to sleep'});
  function endBedWalk(a){
    if(!a.bedWalk)return;
    a.rest=a.bedWalk.unassisted;
    delete a.bedWalk;
  }
  // Budget for age, slopes and crowds before applying the meal penalty.
  const tripReserve=(a,x,rate)=>(8+Math.abs(x-a.x)/(.30*rate*Work.mealPace(a.mealHungerAvg)*step))*restLoss;
  // Recheck the remaining distance after each step. Store ordinary stamina
  // separately so the walking allowance cannot carry over to another job.
  function enterCottage(w,a,home,pace,toSleep){
    const reach=3;
    if(!walk(w,a,home.x,pace,reach)){
      if(toSleep&&a.rest<=tripReserve(a,home.x,pace)){
        // Count this step and the tick to enter, plus future walking ticks.
        const needed=(2+Work.travelTicks(w,a,a.x,home.x,pace,{stop:reach}))*restLoss;
        if(a.rest<needed){
          a.bedWalk={unassisted:Work.afterAwake(a.rest)};
          a.rest=Math.max(a.rest,needed);
        }
      }
      return false;
    }
    hideIn(w,a);
    return true;
  }
  function sleepAt(w,a,home){
    if(!enterCottage(w,a,home,speed.home,true))return false;
    a.action='Sleeping in cottage '+(home.style+1);
    return true;
  }
  function hideIn(w,a){
    unload(w,a);
    a.inside=true;a.move=false;
    // A long siege can outlast a full rest bar. Keep the alarm active so
    // sleepers still check their refuge and evacuate a fire or breach.
    if(a.fear&&a.rest<=sleepReserve(a))a.napping=true;
    a.action=sleepingIndoors(w,a)?'Sleeping':a.fear?'Hiding from the '+a.fear.kind.toLowerCase():'Sheltering';
    if(!a.agent&&a.hunger>55&&mealAvailable(w)){w.food--;Work.eat(a)}
  }
  // A door behind us is a bad escape route if the funnel will get there
  // first. Use the same sprint and braking distance as the actual walk.
  function beatsFunnel(w,a,h,wind){
    if((h.x-a.x)*wind.dir>=0)return true;
    const ticks=Work.travelTicks(w,a,a.x,h.x,villagerRunSpeed,{stop:3});
    return (h.x-wind.x)*wind.dir>ticks*wind.stride+wind.radius;
  }
  function escapeDanger(w,a,threat,wasInside){
    const funnel=threat?.group==='weather';
    // Remember the last sighting so reaching the edge of sight doesn't reverse a sprint.
    if(funnel){
      if(a.fear?.kind!==threat.kind)a.fear={kind:threat.kind,since:w.tick};
      a.fear.x=threat.x;
    }else if(threat){
      if(!a.fear){
        a.fear={since:w.tick};
        if(!wasInside&&w.tick>=(w.lastAlarm||0)){
          w.lastAlarm=w.tick+65;
          log(w,a.kind+' sounded the alarm about a '+threat.kind.toLowerCase()+'.','shield',a);
          a.alarm=w.tick;
        }
      }
      Object.assign(a.fear,{kind:threat.kind,x:threat.x,until:w.tick+36});
      threat.warned=w.tick+80;
    }else if(!a.fear||w.tick>=a.fear.until){
      a.fear=null;
      return false;
    }
    if(a.bed)leaveBed(a);
    a.wait=0;
    // In a side view every monster between a villager and a door blocks that route.
    // Already inside a sound cottage, stay put even if a monster reaches the door.
    let left=-edge,right=edge;
    for(const b of w.actors){
      if(!hostile(b))continue;
      if(b.x<a.x)left=Math.max(left,b.x+13);
      else right=Math.min(right,b.x-13);
    }
    // Wait for a clear opening before leaving cover for a previously blocked door.
    const margin=a.fear.mode==='cower'?12:0;
    const refuge=nearest(w.houses,a.x,h=>safeHome(h)&&
      (Math.abs(h.x-a.x)<=3||(h.x>=left+margin&&h.x<=right-margin&&
        (!funnel||beatsFunnel(w,a,h,threat)))));
    // Running to shelter is still progress toward an ordered nap. Follow
    // the escape route even when the nearest cottage is out of reach.
    if(a.task?.job==='sleep'){
      if(!refuge||a.order?.duty!=='sleep')releaseTask(a,danger(a));
      else if(a.task.x!==refuge.x)a.task=sleepTask(refuge);
    }else if(a.task?.job!=='collect')a.task=null;
    if(refuge){
      a.fear.mode='shelter';
      if(!enterCottage(w,a,refuge,villagerRunSpeed,a.rest<=sleepReserve(a)))
        a.action='Fleeing to cottage '+(refuge.style+1);
    }else if(funnel){
      // Never double back into the funnel or run through a monster.
      const goal=threat.dir>0?right:left;
      if((goal-a.x)*threat.dir>0&&!walk(w,a,goal,villagerRunSpeed,0)){
        a.fear.mode='run';a.action='Fleeing the tornado';
      }else{
        a.fear.mode='brace';a.move=false;a.action='Bracing for the tornado';
      }
    }else if(a.style===3){
      // If trapped, the ranger can still cover the evacuation with the crossbow.
      a.fear=null;return false;
    }else{
      const dir=a.x>a.fear.x?1:-1;
      // With no clear path, get out of reach or shelter between two threats.
      // Reserve separate stopping places within a fleeing group. The slots
      // travel with the threat and remain stable through a save or a pause.
      const trapped=left>-edge&&right<edge&&right-left<268;
      // When boxed in, the same spot stays safe even as the nearest
      // monster switches sides. Never reverse the order of the group.
      const side=trapped?0:dir;
      const peers=w.actors.filter(p=>p!==a&&p.fear?.side===side&&!p.inside&&
        !p.dead&&!p.down&&(trapped||Math.abs(p.fear.x-a.fear.x)<100));
      if(a.fear.side!==side||a.fear.mode==='shelter'){
        a.fear.side=side;
        let slot=0;
        while(peers.some(p=>p.fear.slot===slot))slot++;
        a.fear.slot=slot;
      }
      const last=peers.reduce((n,p)=>Math.max(n,p.fear.slot),a.fear.slot);
      const space=Math.min(18,Math.max(0,right-left)/(last+1));
      const front=clamp(a.fear.x+dir*(124+last*space),left,right);
      const safe=trapped?(left+right)/2+(last/2-a.fear.slot)*space:
        clamp(front-dir*a.fear.slot*space,left,right);
      // Never follow a retreating monster. Once at cover, wait until another
      // sprint would gain real distance, even as the monster moves each tick.
      const room=trapped?Math.abs(safe-a.x):(safe-a.x)*dir,running=a.fear.mode==='run';
      if(left>right||room<=(running?2:24)||(!running&&!threat)){
        if(a.fear.mode!=='cower')a.dir=-dir;
        a.fear.mode='cower';
        a.move=false;a.goal=a.x;
        a.action='Cowering';
      }else{
        a.fear.mode='run';
        walk(w,a,safe,villagerRunSpeed,2);
        a.action=trapped?'Seeking cover':'Fleeing the '+a.fear.kind.toLowerCase();
      }
    }
    return true;
  }
  const woundTicks=99/step,aidTicks=workTicks.aid,recoveryRest=restMax/4;
  function rescueTimers(p,rate=1){
    const secondsLeft=Math.ceil(p.down*step/rate);
    if(!exhausted(p)||p.tendedAt!==undefined)return {secondsLeft};
    const ticks=Math.ceil(Math.max(0,recoveryRest-p.rest)/Work.restGain);
    return {secondsLeft,wakeInSeconds:Math.ceil(ticks*step/rate)};
  }
  function woundStatus(p){
    if(p.tendedAt!==undefined)return 'Receiving aid';
    const {secondsLeft,wakeInSeconds}=rescueTimers(p);
    const condition=exhausted(p)?'Exhausted · wakes in '+wakeInSeconds+'s':p.downCause?'Collapsed from '+p.downCause:'Wounded';
    return condition+' · '+secondsLeft+'s to help';
  }
  // Keep fractional healing between hits, but never leave a floating-point
  // sliver of life after, for example, a hundred 0.1 HP hits.
  function loseHealth(w,a,hit){
    const before=a.life;
    a.life=Math.max(0,Math.round((before-hit)*1e9)/1e9);
    tally(w,a).hpLost+=before-a.life;
  }
  function knockDown(w,a,cause){
    endBedWalk(a);
    if(a.depth&&a.task?.job==='mine')a.mineIndex=a.task.index;
    delete a.downCause;delete a.tendedAt;
    delete a.activityCode;
    a.down=woundTicks;a.task=null;a.move=false;a.load='';a.cargo=null;
    a.inside=false;a.fear=null;a.wait=0;
    if(a.bed)leaveBed(a);
    if(a.order){delete a.order.fireTarget;delete a.order.doused}
    delete a.napping;delete a.camping;
    if(cause!=='wounds'){
      a.downCause=cause;
      memory(w,a,'Collapsed from '+cause+'.','heart');
      const event=cause==='hunger'?'hunger and needs food.':'exhaustion at 0 rest and fell asleep.';
      log(w,a.kind+' collapsed from '+event,'heart',a);
      effect(w,a,'hit',12,'hurt');
    }
    a.action=woundStatus(a);w.stats.injuries++;
  }
  function recoverFromExhaustion(w,p){
    if(p.tendedAt!==undefined)return;
    advanceHunger(p);
    updateHealth(w,p);
    if(!exhausted(p))return;
    p.rest=Math.min(recoveryRest,p.rest+Work.restGain);
    if(p.rest<recoveryRest){p.action=woundStatus(p);return}
    p.down=0;delete p.downCause;
    p.action='Waking up';
    log(w,p.kind+' woke up after collapsing from exhaustion.','heart',p);
  }
  const patientsByUrgency=w=>w.actors.filter(p=>p.down&&!p.dead).sort((a,b)=>a.down-b.down);
  const rescueHelper=(w,p)=>w.actors.find(a=>!a.dead&&a.task?.job==='rescue'&&a.task.id===p.id);
  function canReachPatient(w,a,p){
    // First aid alone cannot feed someone. Leave workers free to get food
    // instead of reviving a starving patient at 88 hunger every 36 seconds.
    if(p.downCause==='hunger'&&!w.food)return false;
    // Avoid sending a civilian through a monster, or into a burning home.
    const x=p.depth?pitX:p.x;
    if(a.depth)return !!p.depth&&a.task?.id===p.id;
    return a.life>=3&&!scorched(w,x)&&!w.actors.some(m=>hostile(m)&&
      m.x>Math.min(x,a.x)-96&&m.x<Math.max(x,a.x)+96);
  }
  function rescueSpot(helper,p){
    // Leave room beside the prone villager, even if the helper started
    // very close or the patient fell at the edge of the valley.
    let side=Math.sign(helper.x-p.x)||1;
    if(Math.abs(p.x+side*14)>edge)side=-side;
    return p.depth?p.x+clamp(pitX-p.x,-14,14):p.x+side*14;
  }
  function assignRescues(w){
    const patients=patientsByUrgency(w);
    if(!patients.length)return;
    const available=a=>a.group==='person'&&!a.dead&&!a.down&&a.age>=18&&responds(a,'rescue')&&
      !(a.agent&&hasDelivery(a))&&
      !a.fear&&a.travel===undefined&&!['mine','collect'].includes(a.task?.job)&&
      (a.depth?a.task?.job==='rescue':!nearbyFoe(w,a));
    for(const p of patients){
      const clear=a=>canReachPatient(w,a,p);
      const current=rescueHelper(w,p);
      if(current){
        if(available(current)&&clear(current))continue;
        releaseTask(current,p.downCause==='hunger'&&!w.food?'No food remains to treat starvation.':
          'The rescue route to '+p.kind+' is unsafe.');
      }
      const helper=nearest(w.actors,p.x,a=>a.task?.job!=='rescue'&&available(a)&&clear(a));
      if(!helper)continue;
      const x=rescueSpot(helper,p);
      helper.task={job:'rescue',id:p.id,x,work:0,claimedAt:w.tick};
      helper.wait=0;
    }
  }
  function helpUp(w,a){
    const t=a.task,p=w.actors.find(p=>p.id===t.id&&p.down&&!p.dead);
    if(!p){
      const patient=w.actors.find(b=>b.id===t.id&&!b.dead);
      releaseTask(a,patient?patient.kind+' no longer needs help.':'The patient died before help arrived.');
      // Order review will report a failure if nobody else needs help.
      return false;
    }
    if(p.downCause==='hunger'&&!w.food){releaseTask(a,'No food remains to treat starvation.');return false}
    if(p.depth&&(!a.depth||a.depth<p.depth)){
      if(!a.depth&&!walk(w,a,pitX,villagerRunSpeed,0))a.action='Running to the mine';
      else{
        a.depth=Math.min(p.depth,(a.depth||0)+mining.ladderStep);
        a.action='Climbing down to help '+p.kind;a.move=true;
      }
      return true;
    }
    if(!walk(w,a,t.x,villagerRunSpeed,1)||Math.abs(p.x-a.x)>15){
      a.action='Running to help '+p.kind;
      return true;
    }
    a.dir=Math.sign(p.x-a.x)||a.dir;
    p.dir=a.dir;
    a.action='Helping '+p.kind+' up';
    p.action='Receiving aid from '+a.kind;
    p.tendedAt=w.tick;
    if(++t.work<aidTicks)return true;
    delete p.tendedAt;
    delete p.woundedBy;
    delete p.struckBy;
    const cause=p.downCause||'wounds';
    delete p.downCause;
    p.down=0;p.life=Math.max(p.life,4);p.starvationTicks=0;
    if(w.food&&(cause==='hunger'||mealAvailable(w))){
      // Both portions are part of the same meal.
      w.food--;
      const extra=mealAvailable(w);
      if(extra){w.food--;p.life=Math.max(p.life,8)}
      Work.eat(p,Math.min(p.hunger,extra?30:50));
    }else p.hunger=Math.min(p.hunger,88);
    p.rest=Math.max(p.rest,restMax/2);
    p.action='Back on their feet';p.wait=1;
    a.task=null;a.action='Checking on '+p.kind;a.wait=1;
    w.stats.rescues++;a.story.rescues++;
    recordResponse(w,p,a,'rescued');
    completed(w,a,'rescue');
    memory(w,a,cause==='exhaustion'?'Helped '+p.kind+' recover from exhaustion.':'Saved '+p.kind+' from dying of '+cause+'.');
    memory(w,p,'Was helped back up by '+a.kind+'.');
    effect(w,p,'heart',26,'aid');
    log(w,a.kind+' helped '+p.kind+' back up.','heart',p);
    return true;
  }
  function residentSleep(w,a,home){
    if(a.travel!==undefined||w.court?.pair.includes(a.id))return false;
    const ranger=a.style===3,collecting=a.task?.job==='collect';
    if(!ranger&&(a.cargo||collecting))return false;
    // A fight can pull a ranger across the valley in the middle of a hunt.
    // Use the lull to rest with a quarter bar in reserve, plus the walk home.
    // An alarm still takes priority over this routine on every tick.
    if(!a.napping){
      const spare=a.rest-sleepReserve(a);
      if(spare>0&&(!home||spare>tripReserve(a,home.x,speed.home)||
        spare>Work.travelTicks(w,a,a.x,home.x,speed.home,{stop:3})*restLoss))return false;
    }
    if(!home){
      // A settlement with no roof still needs someone awake to rebuild.
      // Short outdoor naps provide no protection against attacks or fire.
      if(scorched(w,a.x))return false;
      // Let a hungry villager finish one meal without alternating between
      // supper and a nap as the rest meter crosses the wake-up threshold.
      if(!collecting&&!a.cargo&&a.hunger>65&&mealAvailable(w)){
        const trip=Work.travelTicks(w,a,a.x,220,speed.leisure,{stop:3});
        const eaten=a.task?.job==='eat'?a.task.work||0:0;
        if(a.rest>(trip+workTicks.eat-eaten+3)*restLoss){delete a.napping;return false}
      }
    }
    // Keep the kill at its original position until the ranger returns.
    // A load already in hand is deposited by hideIn at the nearest safe door.
    if(!collecting)a.task=null;
    a.napping=true;a.wait=0;
    if(home){
      a.action='Heading home to sleep';
      sleepAt(w,a,home);
    }else{
      a.camping=true;a.move=false;a.action='Napping outdoors';
    }
    return true;
  }
  function collapseIfExhausted(w,a){
    if(a.rest>0)return false;
    knockDown(w,a,'exhaustion');
    return true;
  }
  // Only a full tick at 100% counts. The tick that empties the food
  // timer starts the first interval, and a meal can still finish in time.
  function advanceHunger(a){
    if(a.hunger>=100)a.starvationTicks++;
    else a.hunger=Work.hungerAfter(a.hunger);
  }
  const healingPerSecond=.07,indoorMultiplier=2;
  const starvationInterval=3,starvationDamage=.1;
  function updateHealth(w,a){
    if(a.hunger>=100&&a.ration)eatRation(w,a);
    if(a.hunger>=100){
      if(a.starvationTicks>=starvationInterval/step){
        a.starvationTicks=0;
        loseHealth(w,a,starvationDamage);
        if(!a.life)knockDown(w,a,'hunger');
      }
      return;
    }
    a.starvationTicks=0;
    // Apply one rate after movement so the bonus starts at the cottage door.
    if(!a.down&&a.life<10){
      const rate=healingPerSecond*(a.inside?indoorMultiplier:1);
      a.life=Math.min(10,a.life+rate*step);
    }
  }
  function updateNeeds(w,a){
    if(a.down||a.dead)return;
    updateHealth(w,a);
    if(a.down)return;
    // A visitor's shelter nap ends with the interruption, leaving the
    // selected duty and its completion count untouched.
    if(a.agent&&a.napping&&!a.fear)delete a.napping;
    const sleeping=a.camping||a.inside&&sleepingIndoors(w,a);
    a.rest=sleeping?Math.min(restMax,a.rest+Work.restGain):Work.afterAwake(a.rest);
    if(a.rest===restMax||a.camping&&a.rest>=restMax*.65)delete a.napping;
    if(collapseIfExhausted(w,a))return;
    if(a.agent&&sleeping&&a.task?.job==='sleep'&&!a.stayAsleep&&a.rest===restMax)
      completed(w,a,'sleep');
  }

  return {packRation,ateRation,supperTask,sleepTask,endBedWalk,enterCottage,sleepAt,escapeDanger,woundTicks,
    aidTicks,rescueTimers,woundStatus,knockDown,recoverFromExhaustion,patientsByUrgency,rescueHelper,
    canReachPatient,rescueSpot,assignRescues,helpUp,residentSleep,collapseIfExhausted,advanceHunger,updateNeeds,
    loseHealth,starvationInterval,starvationDamage};
})();
if(typeof module!=='undefined')module.exports=GlenmossSurvival;
