/* Glenmoss — world creation, save compatibility, the fixed-step loop and public API. */
const Glenmoss = (() => {
  const {aiming,doingDuty,sleeping,cottageOccupants}=typeof module!=='undefined'?require('./villagers'):GlenmossVillagers;
  const {finishMove,footLength}=typeof module!=='undefined'?require('./motion'):GlenmossMotion;
  const Work=typeof module!=='undefined'?require('./work'):GlenmossWork;
  const {step,visitorAge,walkingPace,workTicks,dutyJobs,restMax,restLoss}=Work;
  const {hour,edge,valleyWidth,entry,clamp,time,day,dark,wet,season,farmPlots,rand,ground,
    arrivals,safeHome,cottagePercent,species,animals,monsters,sites,fruitTrees,treeHeight,
    appleX,newNests,creature,settler,enter,pitX,crossbowRange,exhausted,leaveBed}=typeof module!=='undefined'?require('./core'):GlenmossCore;
  const {log,tally,closeRow,rollDay,dailySummary,beginStory,chapter}=typeof module!=='undefined'?require('./chronicle'):GlenmossChronicle;
  const {suitableSite,failDuty,unsafeDutyReason,dutyHold,reservedMeals,deliveryX}=typeof module!=='undefined'?require('./orders'):GlenmossOrders;
  const {newMine,restoreMine,tunnelIndex,mineTunnels}=typeof module!=='undefined'?require('./mining'):GlenmossMining;
  const {lanternReduction,monsterPressure,lanterns,lampReport,lastLantern,initLanterns,burnDuration,
    burnWicks,lampTime,reachableLamp}=typeof module!=='undefined'?require('./lanterns'):GlenmossLanterns;
  const {packRation,endBedWalk,woundTicks,aidTicks,rescueTimers,woundStatus,recoverFromExhaustion,
    canReachPatient,assignRescues,collapseIfExhausted,advanceHunger,updateNeeds}=typeof module!=='undefined'?require('./survival'):GlenmossSurvival;
  const {isProject,cottageByNumber,cottageIssue,projectSites,nextSection,projectCost,firePoint}=typeof module!=='undefined'?require('./construction'):GlenmossConstruction;
  const {initLife,initFamilies,memorial,discoverBodies,funeralQuiet,funeralGather,clearProcession,
    pauseFuneral,funeral}=typeof module!=='undefined'?require('./families'):GlenmossFamilies;
  const {boltDamage,monsterMaxLife,feedMonster,monsterHeights,boltPose,actorY,villagerSignal,
    boltFrame,arrows,endRetreat,menace,newRoute}=typeof module!=='undefined'?require('./combat'):GlenmossCombat;
  const {wildflowers,roostHeight,soundTree,evadeTornado,wildlife}=typeof module!=='undefined'?require('./wildlife'):GlenmossWildlife;
  const {weatherName,weatherBlend,weatherTick,tornadoAt,tornadoCountdown}=typeof module!=='undefined'?require('./weather'):GlenmossWeather;
  const {setTimeZone,setTimeLock,setClockMode,refreshClock,setSeasonMode,refreshSeason,
    seasonalHarvest,transitionSeason,validFirework,fireworks,nature,transitionLight}=typeof module!=='undefined'?require('./environment'):GlenmossEnvironment;
  const {dutyTasks,workClaim,claimText,reviewVisitorOrders,selectDuty,resources}=typeof module!=='undefined'?require('./duties'):GlenmossDuties;
  const {worker}=typeof module!=='undefined'?require('./behavior'):GlenmossBehavior;

  // A login releases only the pause caused by an empty visitors-only valley.
  // Recheck live actors on roster changes, including after loading a save.
  function setPaused(w,manual=w.paused&&!w.autoPaused){
    w.paused=manual;
    if(!w.visitorsOnly)return;
    w.autoPaused=!manual&&!w.actors.some(p=>p.agent&&!p.dead);
    if(w.autoPaused)w.paused=true;
  }
  function joinVillage(w,name){
    const side=w.next%2?1:-1;
    const a=enter(w,settler(w,side*edge,5),side,side*edge);
    initLife(w,a,visitorAge);
    // Set aside the patrol seed before the walk in. Wildlife and weather
    // can advance the world's random stream between an estimate and a job.
    a.route=newRoute(w,a);
    Object.assign(a,{kind:name,role:'AI villager',look:7,agent:true,dutyTicks:0,mealHungerAvg:Work.mealTarget,
      travel:side*edge,delivered:{food:0,grain:0,wood:0,ore:0},completedCycles:{},hunger:0});
    if(w.visitorsOnly)setPaused(w);
    beginStory(w,a,'Joined Glenmoss as a visiting worker.','home');
    rollDay(w);tally(w,a);
    log(w,name+' is joining the village from the '+(side<0?'west.':'east.'),'home',a);
    return a;
  }
  function leaveVillage(w,a){
    if(!a?.agent||!w.actors.includes(a))return;
    rollDay(w);
    closeRow(w,a,'left');
    if(a.ration){w.food++;a.ration=false}
    w.actors=w.actors.filter(p=>p!==a);
    if(w.visitorsOnly)setPaused(w);
    log(w,a.kind+' left Glenmoss.','home',a);
    reviewVisitorOrders(w);
  }

  function create(seed=Date.now()>>>0,{visitorsOnly=false}={}){
    const w={version:2,mine:newMine(0),seed,skySeed:seed,windDir:1,windTravel:0,next:1,tick:0,weather:'Clear',changed:0,forecast:550,
      actors:[],houses:[],trees:[],crops:[],nests:newNests(),meat:[],food:10,wood:5,grain:0,milled:0,blades:0,snow:0,events:[],fx:[],arrows:[],nextAttack:0,nextHunt:0,
      stats:{hunts:0,losses:0,breaches:0,injuries:0,harvests:0,built:0,repairs:0,visitors:0},speed:1,paused:false};
    // The initial stores cover two iron projects. Later loads have to be mined.
    w.mine.ore=2;
    sites.forEach((x,i)=>w.houses.push({id:w.next++,x,build:i===0?10:i===1?5:0,health:100,style:i}));
    [-601,-581,-554,-435,-416,-398,-377,-274,-249,-229,-202,-56,175,269,292,389,415,451,478,496,580,604].forEach((x,i)=>{
      w.trees.push({id:w.next++,x,size:1,fruit:fruitTrees.includes(x)?4:0,
        type:fruitTrees.includes(x)?'Apple':i%4===0?'Birch':(x<-360||x>310)?'Pine':'Oak',age:0,
        protected:[-274,-249,-229,-56,175,269,451,-398,-601,604].includes(x)});
    });
    for(const [x,type,count] of [[-98,'Wheat',5],[68,'Carrot',3],[90,'Pumpkin',2],[-366,'Tomato',2],[303,'Wheat',2],[242,'Tomato',2]]){
      for(let j=0;j<count;j++)w.crops.push({x:x+j*7,id:w.next++,type,growth:.4+.59*rand(w),water:.42+rand(w)*.5});
    }
    if(visitorsOnly){w.visitorsOnly=true;setPaused(w)}
    else [138,-106,5].forEach((x,i)=>settler(w,x,arrivals[i]));
    w.crops[0].growth=1;
    // The valley opens at 8 a.m. Deer and boar first visit after dark.
    const starts={Rabbit:[59,-365,304],Hen:[-115,317],Sheep:[196],
      Fox:[-436],Squirrel:[-231],Frog:[-19],Bluebird:[-179,321],
      Butterfly:[104,-378],Bee:[-64,252],Trout:[6,32]};
    for(const [kind,xs] of Object.entries(starts))for(const x of xs)creature(w,kind,x);
    initFamilies(w);
    if(visitorsOnly){
      log(w,'Glenmoss is open to MCP visitors.','home',w.houses[0]);
      chapter(w,'An empty village','A cottage, garden and mine await the first visitors.','home',w.houses[0]);
    }else{
      log(w,'The village has begun work on a second cottage.','home',w.houses[1]);
      log(w,'Pip planted wheat beside the apple grove.','leaf',w.crops[0]);
      chapter(w,'The founding of Glenmoss','Rowan, Pip and Ash settled in the valley.','home',w.houses[0]);
    }
    return initLanterns(w);
  }
  // The journal stores the rendered text, including in lives no longer on the map.
  // Update those fields only, without replaying events or touching identities.
  function renameVillage(w){
    function update(entries){
      for(const e of entries??[]){
        if(e.msg)e.msg=e.msg.replaceAll('Mossvale','Glenmoss');
      }
    }
    update(w.events);
    update(w.family?.history);
    update(w.family?.chronicle);
    for(const e of w.family?.chronicle??[]){
      if(e.name)e.name=e.name.replaceAll('Mossvale','Glenmoss');
    }
    for(const group of [w.actors,w.family?.graves,w.family?.archive]){
      for(const p of group??[])update(p.story?.entries);
    }
  }
  function restoreVisitor(a){
    a.dutyTicks??=0;
    if(!Number.isFinite(a.mealHungerAvg)||a.mealHungerAvg<0||a.mealHungerAvg>100)a.mealHungerAvg=Work.mealTarget;
    if(!a.duty)return;
    // Before 1.60 the actor carried the duty and its bookkeeping in
    // separate fields. An idle visitor also had duty "sleep", but no
    // start tick or client request. Never turn that into an assignment.
    if(a.rested)a.stayAsleep=true;
    if(a.duty!=='sleep'||a.order||a.workSince!==undefined){
      a.order??={};
      a.order.duty??=a.duty;
      if(a.dutyCottage!==undefined)a.order.cottage=a.dutyCottage;
      if(a.workSince!==undefined)a.order.since=a.workSince;
      for(const key of ['projectId','rescueFor','fireTarget','doused']){
        if(a[key]!==undefined)a.order[key]=a[key];
      }
    }
    delete a.duty;delete a.dutyCottage;delete a.workSince;delete a.rested;
    delete a.projectId;delete a.rescueFor;delete a.fireTarget;delete a.doused;
    delete a.ticket;delete a.conflict;
  }
  // Check permanent records before any migration can modify the loaded world.
  // Disk saves, local storage and portable backups share these checks.
  const onMap=x=>Number.isFinite(x)&&Math.abs(x)<=2048;
  const validOutfit=n=>Number.isInteger(n)&&n>=0&&n<8;
  const validPoint=p=>onMap(p?.x)&&onMap(p.y);
  function validateSave(w){
    if(!w||!Array.isArray(w.actors)||![1,2].includes(w.version))throw Error('Unrecognized save file');
    for(const a of w.actors){
      if(!Number.isSafeInteger(a?.id)||!onMap(a.x)||typeof a.kind!=='string')throw Error('Invalid actor');
      if(a.group==='person'){
        // Version one had twelve uniforms. Its population migration retires the extras.
        if(w.version===2&&(!validOutfit(a.style)||a.look!==undefined&&!validOutfit(a.look)))
          throw Error('Invalid villager outfit');
      }else{
        const kinds=a.group==='animal'?animals:a.group==='monster'?monsters:null;
        if(!kinds?.includes(a.kind))throw Error('Invalid creature group or species');
      }
    }
    for(const b of w.family?.bodies??[]){
      if(!onMap(b?.x)||typeof b.name!=='string'||![-1,1].includes(b.dir)||!validOutfit(b.style)||!validOutfit(b.look))
        throw Error('Invalid outdoor death record');
    }
    if(w.meat!==undefined&&(!Array.isArray(w.meat)||w.meat.some(b=>!onMap(b?.x)||
       !Number.isSafeInteger(b.id)||!Number.isSafeInteger(b.t)||![1,2,4].includes(b.amount))))
      throw Error('Invalid meat drop');
    if(!Array.isArray(w.houses))throw Error('Invalid cottage list');
    for(const h of w.houses){
      if(!onMap(h?.x))throw Error('Invalid cottage position');
      if(h.lantern&&!validPoint(h.lantern))throw Error('Invalid porch lantern position');
    }
    if(w.lighting&&(!Array.isArray(w.lighting.posts)||!w.lighting.posts.every(validPoint)))
      throw Error('Invalid lantern post position');
  }
  function restoreEffects(w){
    // Transient effects can be discarded independently, without rerolling a show.
    w.fx=(w.fx??[]).filter(f=>validPoint(f)&&Number.isFinite(f.t)&&
      (f.type!=='ember'&&f.type!=='bucket'||onMap(f.end)&&onMap(f.top)));
    const show=w.festival;
    if(show){
      if(!Array.isArray(show.sites)||!show.sites.length||!show.sites.every(s=>onMap(s?.x))||
         !onMap(show.x)||!Array.isArray(show.shots))delete w.festival;
      else show.shots=show.shots.filter(validFirework);
    }
  }
  function restore(w,now){
    validateSave(w);
    restoreEffects(w);
    if(w.visitorsOnly)setPaused(w);
    renameVillage(w);
    w.skySeed??=w.seed;
    w.windDir??=w.tornado?.dir??w.tornadoWarning?.dir??-1;
    w.windTravel??=w.tick*step*.32;
    delete w.nextGust; // Older saves rolled remote wind damage.
    for(const p of w.actors)if(p.agent)restoreVisitor(p);
    for(const r of Object.values(w.daily?.rows||{})){
      if(r.visitor&&!r.outcome&&!w.actors.some(a=>a.id===r.id))closeRow(w,r,'left');
    }
    for(const a of w.actors)if(a.kind==='Frog'&&!a.tumble&&(a.bed||a.resting)){
      leaveBed(a);a.action='Hopping';
    }
    // Migrate poses in older paused saves once. New frames use
    // the activity code even when the visible label changes.
    for(const p of w.actors)if(p.group==='person'&&!p.activityCode){
      if(p.action==='Running into range'||p.action==='Defending the village')p.activityCode='defend';
      if(p.action==='Seeking a clear shot')p.activityCode=p.task?.job==='hunt'?'reposition':'defend';
      if(p.action==='Picking wildflowers')p.activityCode='wildflowers';
      if(w.funeral?.spots.includes(p.id)&&p.action?.startsWith('Going to '))p.activityCode='procession';
    }
    // Old saves stored time until automatic recovery. Give those villagers
    // the full rescue window once, without resetting new saves on reload.
    if(w.stats.rescues===undefined)for(const p of w.actors)if(p.down){
      p.down=woundTicks;p.action=woundStatus(p);
    }
    restoreMine(w);
    w.nests??=newNests();
    // Old saves kept the entire kill on the hunter's collection task.
    if(!w.meat){
      w.meat=[];
      for(const {task} of w.actors)if(task?.job==='collect'&&onMap(task.x)){
        task.id=w.next++;
        w.meat.push({id:task.id,x:task.x,amount:task.amount,t:w.tick});
      }
    }
    // Apply frost to pre-1.40 saves before the real calendar can thaw them.
    seasonalHarvest(w);
    // Migrate existing wicks before a synced clock charges time away.
    initLanterns(w);
    if(w.localClock)refreshClock(w,now);
    if(w.localClock||w.timeLock)w.phaseStart??=w.tick;
    refreshSeason(w,now);
    if(dark(w))pauseFuneral(w);
    // Older raiding brutes started at nine HP. Keep injuries on load.
    for(const a of w.actors)if(a.group==='monster'){
      a.life=Math.min(a.life,monsterMaxLife);
      // Before 1.68 a wounded monster stopped in the valley for 30 seconds.
      if(a.refuge!==undefined||a.returnAt!==undefined){
        delete a.refuge;delete a.returnAt;
        if(a.retreat)a.action='Retreating '+(a.retreat<0?'west':'east');
      }
      if(a.retreat&&a.life>boltDamage){
        endRetreat(a);a.action='Regrouping';a.move=false;
      }
    }
    // Older saves can contain a daytime lamp round, even while paused.
    for(const a of w.actors)if(a.task?.job==='relight'&&(!lampTime(w)||a.inside)){
      a.task=null;a.move=false;a.action=a.inside?'Sheltering':'Ending lantern rounds';
    }
    if(w.version===2)return initFamilies(w);
    // Keep the original landscape, residents' identities, inventories, clock and journal.
    const people=w.actors.filter(a=>a.group==='person');
    const keep=arrivals.slice(0,Math.min(6,Math.ceil(people.length/2)));
    const counts={};
    w.actors=w.actors.filter(a=>{
      if(a.group==='person'){
        a.task=null;a.load='';a.wait=0;
        return keep.includes(a.style);
      }
      if(a.group==='monster')return true;
      counts[a.kind]=(counts[a.kind]||0)+1;
      return counts[a.kind]<=species[a.kind][3];
    });
    w.version=2;w.arrows=[];w.nextHunt=w.tick;
    Object.assign(w.stats,{hunts:0,losses:0,breaches:0,injuries:0});
    return initFamilies(w);
  }
  function advanceWounds(w){
    // Run once before any worker moves. Only hands-on treatment pauses
    // the countdown, never a promise to help from across the valley.
    for(const p of w.actors)if(p.down&&!p.dead){
      p.move=false;
      if(p.tendedAt===w.tick-1)continue;
      delete p.tendedAt;
      if(--p.down<=0){
        if(p.woundedBy)feedMonster(w,w.actors.find(a=>a.id===p.woundedBy));
        memorial(w,p,w.actors,p.downCause||'wounds');
      }
      else if(!exhausted(p))p.action=woundStatus(p);
    }
  }
  // A server frame can advance many ticks. Notify pending calls at tick
  // boundaries so even a brief interruption is seen. Never save listeners.
  const tickListeners=new WeakMap();
  function onTick(w,listener){
    let listeners=tickListeners.get(w);
    if(!listeners)tickListeners.set(w,listeners=new Set());
    listeners.add(listener);
    return ()=>{
      listeners.delete(listener);
      if(!listeners.size)tickListeners.delete(w);
    };
  }
  // Negative canvas angles turn anticlockwise so the wooden spars lead the cloth.
  const fullTurn=2*Math.PI;
  const bladeRate=w=>-(w.weather==='Wind' ? .52 : w.weather==='Storm' ? .77 : w.grain ? .32 : .18);
  function tick(w) {
    if(w.visitorsOnly&&w.paused)return;
    if(!w.daily)rollDay(w);
    const night=dark(w),before=season(w);w.tick++;
    if(day(w)!==w.daily.day)rollDay(w);
    for(const p of w.actors)if(p.order?.estimate!==undefined)p.order.elapsedMs+=step*1000/w.speed;
    transitionSeason(w,before);
    w.snow=clamp((w.snow||0)+(w.weather==='Snow'?.004:season(w)==='Winter'?-.00055:-.006),0,1);
    w.blades=((w.blades||0)+step*bladeRate(w)+fullTurn)%fullTurn;
    burnWicks(w);
    transitionLight(w,night);
    advanceWounds(w);
    weatherTick(w);
    if(w.tick%10===0)nature(w);
    fireworks(w);
    arrows(w);
    assignRescues(w);
    funeral(w);
    if(w.ospreys)w.ospreys=w.ospreys.filter(b=>Math.abs(b.x+b.dir*(w.tick-b.t)*3.6)<entry);
    for(const a of w.actors){
      if(a.dead||a.enteredAt===w.tick)continue;
      if(a.born&&w.tick-a.born>760)delete a.born;
      const startX=a.x,startDepth=a.depth||0;
      a.wait-=step;a.cd-=step;a.hidden=false;
      if(a.group==='person'){
        if(exhausted(a)){recoverFromExhaustion(w,a);finishMove(a,startX,startDepth);continue}
        if(a.bedWalk&&!w.houses.some(safeHome))endBedWalk(a);
        if(!a.down&&!collapseIfExhausted(w,a))advanceHunger(a);
        // The worker renews the walking allowance only for another step
        // toward an intact cottage, including after a mid-trip reload.
        endBedWalk(a);
        const canPack=!a.ration&&!a.depth&&!a.move&&!a.down,from=a.x;
        const previousTask=a.task;
        worker(w,a);
        if(a.agent&&doingDuty(a,previousTask)){
          a.dutyTicks++;
          a.lastDutyTick=w.tick;
        }
        if(a.order){
          const reason=unsafeDutyReason(w,a,a.order.duty);
          if(reason)failDuty(a,reason);
        }
        updateNeeds(w,a);
        if(canPack)packRation(w,a,from);
      }
      else if(a.group==='monster'){
        if(!evadeTornado(w,a))menace(w,a);
      }else {
        const altitude=a.alt;
        wildlife(w,a);
        // Lift off smoothly at dawn or when startled. Landing is handled by settle().
        if(!a.bed&&!a.tumble&&species[a.kind][2])a.alt=clamp(a.alt,altitude-2.5,altitude+2.5);
      }
      finishMove(a,startX,startDepth);
    }
    w.actors=w.actors.filter(a=>!a.dead&&!a.escaped);
    if(w.actors.some(p=>p.agent))reviewVisitorOrders(w);
    else if(w.visitorsOnly)setPaused(w);
    for(const a of w.actors)if(a.group==='person'&&!w.daily.rows[a.id])tally(w,a);
    discoverBodies(w);
    w.fx=w.fx.filter(f=>w.tick-f.t<19);
    tickListeners.get(w)?.forEach(listener=>listener());
  }
  return {validateSave,validFirework,footLength,joinVillage,leaveVillage,dutyJobs,dutyTasks,dutyHold,selectDuty,resources,dailySummary,workClaim,claimText,mineTunnels,tunnelIndex,lampReport,lastLantern,deliveryX,workTicks,restMax,lanternReduction,reachableLamp,
    aiming,weatherName,weatherBlend,tornadoAt,tornadoCountdown,bladeRate,restLoss,cottagePercent,safeHome,cottageOccupants,sleeping,villagerSignal,onTick,rescueTimers,
    aidTicks,funeralQuiet,funeralGather,suitableSite,farmPlots,isProject,cottageIssue,cottageByNumber,projectSites,nextSection,projectCost,canReachPatient,clearProcession,reservedMeals,
    create,restore,setPaused,setTimeZone,setClockMode,setTimeLock,refreshClock,setSeasonMode,refreshSeason,lanterns,burnDuration,lampTime,crossbowRange,actorY,boltPose,boltFrame,monsterHeights,wildflowers,roostHeight,soundTree,treeHeight,appleX,firePoint,valleyWidth,entry,pitX,woundTicks,monsterPressure,walkingPace,tick,time,day,step,hour,edge,ground,clamp,wet,dark,season,animals,monsters,species};
})();
if(typeof module!=='undefined')module.exports=Glenmoss;
