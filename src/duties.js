/* Plan tasks, arbitrate claims and check orders against the current world. */
const GlenmossDuties = (() => {
  const {catalog,waitingLabel,winterIssue}=typeof module!=='undefined'?require('./catalog'):GlenmossCatalog;
  const {dutyJobs,exclusive,siteTask}=typeof module!=='undefined'?require('./work'):GlenmossWork;
  const {restedInBed,taskFor,waterTrip}=typeof module!=='undefined'?require('./villagers'):GlenmossVillagers;
  const {edge,clamp,season,farmPlots,readyOrchard,nearest,safeHome,cottagePercent,population,monsterById,
    game,huntingLimit,crossbowRange,dark,extended,nearbyFoe,
    windfallX,tunnelNames,nearestHome,leaveBed,needsFood,ripeCones,growing}=typeof module!=='undefined'?require('./core'):GlenmossCore;
  const {log}=typeof module!=='undefined'?require('./chronicle'):GlenmossChronicle;
  const {suitableSite,needsPass,startOrder,failDuty,unsafeDutyReason,dutyHold,mealAvailable}=typeof module!=='undefined'?require('./orders'):GlenmossOrders;
  const {tunnelIndex,mineTunnels,miningTask}=typeof module!=='undefined'?require('./mining'):GlenmossMining;
  const {lanterns,lampReport,reachableLamp,lampTask}=typeof module!=='undefined'?require('./lanterns'):GlenmossLanterns;
  const {supperTask,sleepTask,endBedWalk,patientsByUrgency,rescueHelper,canReachPatient}=typeof module!=='undefined'?require('./survival'):GlenmossSurvival;
  const {isProject,cottageIssue,projectSites,siteOpen,siteOwner,projectTasks,projectShortage,
    projectCost,cottageByNumber,fireName,fireTarget}=typeof module!=='undefined'?require('./construction'):GlenmossConstruction;
  const {funeralIssue}=typeof module!=='undefined'?require('./families'):GlenmossFamilies;
  const {planPatrol,meatTask}=typeof module!=='undefined'?require('./combat'):GlenmossCombat;
  const {leisureTask}=typeof module!=='undefined'?require('./wildlife'):GlenmossWildlife;

  function matchingSites(w,id,a){
    const rule=catalog[id];
    if(id==='pick_apples'&&season(w)==='Winter')return [];
    const sites=rule.sites==='crops'?farmPlots(w):w[rule.sites];
    return sites.filter(b=>rule.eligible(b)&&needsPass(a,id,b));
  }
  // Check existence separately from ownership. An empty site list can
  // never turn into an order for work that might appear in the future.
  function workSites(w,id,a){
    if(isProject(id))return projectSites(w,id,a.order.cottage);
    if(id==='light_lantern')return lanterns(w).filter(l=>reachableLamp(w,l));
    if(id==='fight_fire')return [...w.houses,...w.trees].filter(b=>b.fire);
    return matchingSites(w,id,a);
  }
  function unavailable(a,reason,label='Returning to rest'){
    const held=dutyHold(a);
    failDuty(a,reason);
    if(!held&&a.travel===undefined){a.action=label;a.move=false}
  }

  // A plot, nest, tree or construction site belongs to one worker at a time.
  // Construct the actual jobs here so reservations, coordinates and work
  // are the same for a resident's choice and an explicit visitor order.
  function siteTasks(w,a,directed=false){
    const open=b=>siteOpen(w,a,b);
    const find=(sites,id)=>nearest(sites,a.x,b=>suitableSite[id](b)&&needsPass(a,id,b)&&open(b));
    const tree=find(w.trees,'chop_wood');
    const plots=farmPlots(w);
    const ripe=(directed||needsFood(w))&&find(plots,'harvest');
    const dry=directed?find(plots,'water'):nearest(plots,a.x,c=>open(c)&&c.water<.43&&growing(c));
    const empty=find(plots,'plant');
    const orchard=season(w)!=='Winter'&&(directed?find(w.trees,'pick_apples'):
      needsFood(w)&&nearest(w.trees,a.x,t=>readyOrchard(t)&&open(t)));
    const nest=(directed||needsFood(w))&&find(w.nests,'collect_eggs');
    // A real, finite fallback for long winters. Reserve trees just like
    // picking apples so a woodcutter cannot claim the same one.
    const pine=!directed&&w.food<=5&&season(w)==='Winter'&&
      nearest(w.trees,a.x,t=>ripeCones(w,t)&&open(t));
    const bed=find(plots,'weed');
    const jobs={};
    const offer=(duty,target,label)=>jobs[duty]=siteTask(w,duty,target,label);
    if(ripe)offer('harvest',ripe,'Harvesting '+ripe.type.toLowerCase());
    if(orchard){
      const task=offer('pick_apples',orchard,orchard.fruit?'Picking apples':'Gathering a fallen apple');
      if(!orchard.fruit)task.x=windfallX(orchard);
    }
    if(nest)offer('collect_eggs',nest,'Collecting eggs');
    if(pine)jobs.cones={...siteTask(w,'pick_apples',pine,'Gathering pine nuts'),cones:true};
    if(empty)offer('plant',empty,'Planting '+empty.type.toLowerCase());
    if(dry)offer('water',dry,'Watering '+dry.type.toLowerCase());
    if(bed)offer('weed',bed,'Weeding '+bed.type.toLowerCase());
    if(tree)offer('chop_wood',tree,'Chopping timber');
    const {hasRuin,repairFirst}=projectTasks(w,a,directed,offer);
    return {jobs,hasRuin,repairFirst};
  }
  function rescueOptions(w,a){
    const open=[];
    let claimed;
    for(const patient of patientsByUrgency(w)){
      if(patient===a)continue;
      const helper=rescueHelper(w,patient);
      if(!helper||helper===a)open.push(patient);
      else claimed??={patient,helper};
    }
    return {open,claimed};
  }
  function incomingFood(a){
    if(a.task?.job==='collect')return a.task.amount;
    return a.cargo&&!['wood','ore'].includes(a.load)?a.cargo.amount:0;
  }
  function reviewRescue(w,a,held){
    // Dispatch owns the claim. Remember an incident even while finishing a
    // delivery so it cannot turn into an order for an unrelated future fall.
    const {order}=a;
    const {open,claimed}=rescueOptions(w,a);
    if(open.length){
      const reachable=open.find(p=>canReachPatient(w,a,p));
      order.rescueFor=(reachable||open[0]).kind;
      if(reachable)return;
      if(!w.food&&open.every(p=>p.downCause==='hunger')){
        if(incomingFood(a))return;
        return unavailable(a,'Cannot treat '+order.rescueFor+' for starvation. The pantry has no food.','Out of supplies');
      }
      if(held)return;
      unavailable(a,a.life<3?'Too injured to perform a rescue.':'No safe rescue route to '+order.rescueFor+'.');
      return;
    }
    let reason;
    if(claimed){
      const {patient,helper}=claimed;
      reason=helper.kind+(patient.tendedAt===w.tick?' is already helping ':' is already on the way to help ')+patient.kind+'.';
      log(w,a.kind+' stood down. '+reason,'shield',a);
      w.events[0].conflict=true;
    }else reason=order.rescueFor?order.rescueFor+' is no longer awaiting rescue.':'Nobody needs rescuing.';
    unavailable(a,reason,claimed?'Rescue covered':'Rescue ended');
  }
  // Only meals and sleep can switch to another home. A building job or
  // fire order must keep its exact site, even if a better one opens up.
  function preferredHome(w,n){
    if(n===undefined)return;
    const h=cottageByNumber(w,n);
    if(h&&safeHome(h))return h;
  }
  function dutyHome(w,a,id,nearest){
    return a.order?.duty===id&&preferredHome(w,a.order.cottage)||nearest;
  }
  // An unavailable bedroom or supper preference is the automatic order,
  // including when a client retries the same request.
  function orderCottage(w,duty,n){
    return catalog[duty].preferHome&&!preferredHome(w,n)?undefined:n;
  }
  // Validate explicit destinations before replacing an existing order.
  function targetIssue(w,duty,cottage,monsterId,queued=false){
    if(monsterId===undefined)return cottageIssue(w,duty,cottage,queued);
    if(duty!=='guard')return 'Only guard accepts a monsterId.';
    if(cottage!==undefined)return 'A guard order cannot also target a cottage.';
    if(queued)return;
    const foe=monsterById(w,monsterId);
    if(!foe)return 'Monster '+monsterId+' is no longer present or the ID is invalid.';
  }
  function checkVisitorWork(w,a){
    const {order}=a;
    if(!order||a.cargo?.duty===order.duty)return;
    if(order.cottage!==undefined&&catalog[order.duty].preferHome){
      const h=preferredHome(w,order.cottage);
      // A forced detour takes priority, including a refuge reached mid-walk.
      if(!h||a.fear&&a.task?.x!==h.x)delete order.cottage;
    }
    const {duty:id,cottage}=order;
    if(id==='sleep'){
      if(!w.houses.some(safeHome))
        return unavailable(a,'No safe cottage is available for sleep.',waitingLabel('sleep'));
      order.since??=w.tick;
      return;
    }
    if(id==='attend_funeral'){
      const issue=funeralIssue(w,a,w.family.graves.findLast(g=>g.pending));
      if(issue)unavailable(a,issue);
      return;
    }
    if(isProject(id)){
      if(a.task?.job===dutyJobs[id])order.projectId=a.task.id;
      const site=order.projectId&&w.houses.find(h=>h.id===order.projectId);
      if(site?.fire)return unavailable(a,'Cottage '+(site.style+1)+' caught fire.');
      if(site&&!suitableSite[id](site))delete order.projectId;
    }
    if(cottage!==undefined||order.monsterId!==undefined){
      const issue=targetIssue(w,id,cottage,order.monsterId);
      if(issue)return unavailable(a,issue,'Worksite unavailable');
    }
    // An earlier trip may supply the new order. Check for work that
    // finished elsewhere even while the visitor is on that trip.
    if(id==='rescue')return reviewRescue(w,a,dutyHold(a));
    const rule=catalog[id];
    const sites=rule.depleted?workSites(w,id,a):undefined;
    if(sites&&!sites.length){
      const frost=season(w)==='Winter'&&winterIssue(id);
      if(id==='fight_fire'&&order.since===undefined)return unavailable(a,'There are no fires to put out.');
      if(id==='light_lantern'&&lanterns(w).every(l=>l.lit))return unavailable(a,'All accessible lanterns are already lit.');
      return unavailable(a,frost||rule.depleted);
    }
    if(sites)order.since??=w.tick;
    if(id==='fight_fire'&&a.life<3&&!order.fireTarget&&!a.down)return unavailable(a,'Too injured to fight a fire.');
    const busy=conflict(w,a,sites);
    if(busy){
      const reason=claimText(busy)+'.';
      log(w,a.kind+' stood down · '+reason,busy.tunnels?'mine':'shield',a);
      w.events[0].conflict=true;
      unavailable(a,reason);
      a.failedDuty.conflict=busy;
      return;
    }
    let reason;
    if(isProject(id))reason=projectShortage(w,a,sites);
    else if(id==='eat_supper'&&!mealAvailable(w,incomingFood(a))){
      reason='No food is available for supper. '+(w.food?'All remaining food is reserved for hunger rescues.':'The pantry is empty.');
    }
    if(reason)unavailable(a,reason,'Out of supplies');
  }
  // Both kinds of ranger share game, hunting grounds and the recovery
  // interval. Only residents restrict night hunting to a close emergency shot.
  function huntingTask(w,a){
    if(!needsFood(w))return;
    const drop=nearest(w.meat,a.x,b=>siteOpen(w,a,b),380);
    if(drop)return meatTask(a,drop);
    if(w.tick<w.nextHunt)return;
    const nightWatch=!a.agent&&dark(w);
    if(nightWatch&&(w.food>8||!extended(w)&&season(w)!=='Winter'))return;
    const limit=huntingLimit(w);
    const prey=nearest(w.actors,a.x,b=>b.group==='animal'&&!b.dead&&!b.born&&game.includes(b.kind)&&
      Math.abs(b.x)<=limit&&siteOpen(w,a,b),nightWatch?crossbowRange:380);
    if(prey)return {job:'hunt',x:prey.x,id:prey.id,claimedAt:w.tick,label:'Tracking a '+prey.kind.toLowerCase()};
  }
  function guardTask(w,a,preview){
    const id=a.order?.monsterId;
    if(id!==undefined){
      const foe=monsterById(w,id);
      if(foe)return {monsterId:id,x:foe.x,life:foe.life,kind:foe.kind,retreat:foe.retreat,label:'Intercepting '+foe.kind};
    }else if(!nearbyFoe(w,a.style===3?a:{...a,style:3})){
      const hunt=huntingTask(w,a);
      if(hunt)return hunt;
    }
    const patrol={label:'Patrol and defend the village'};
    if(preview){
      // Predict the next leg without advancing the worker's patrol RNG.
      const scout={id:a.id??w.next,x:clamp(a.x,-edge,edge),patrolSide:a.patrolSide,
        route:a.route&&{...a.route}};
      planPatrol(w,scout);
      patrol.x=scout.route.x;
      patrol.pace=scout.route.pace;
    }
    return patrol;
  }
  // Listing targets never reserves a site or consumes random numbers.
  function dutyTasks(w,a,preview=false){
    if(!a.agent||a.dead||(!preview&&dutyHold(a)))return {};
    const {jobs}=siteTasks(w,a,true);
    jobs.auto=leisureTask(w,a);
    jobs.guard=guardTask(w,a,preview);
    if(preview){
      // A preview can point to an incident without reserving a patient,
      // bucket or graveside before next tick's dispatch.
      const fire=fireTarget(w,a);
      if(fire)jobs.fight_fire={id:fire.id,x:fire.x,label:'Put out the fire at '+fireName(fire)};
      const patient=rescueOptions(w,a).open.find(p=>canReachPatient(w,a,p));
      if(patient)jobs.rescue={id:patient.id,x:patient.x,label:'Help '+patient.kind+' up'};
      const grave=w.family.graves.findLast(g=>g.pending);
      if(!funeralIssue(w,a,grave))
        jobs.attend_funeral={x:grave.x,label:'Mourn '+(w.funeral?.name||grave.name)};
    }
    const home=nearestHome(w,a.x);
    if(home)jobs.sleep=sleepTask(dutyHome(w,a,'sleep',home));
    if(mealAvailable(w))jobs.eat_supper=supperTask(dutyHome(w,a,'eat_supper',home));
    const lamp=lampTask(w,a);
    if(lamp)jobs.light_lantern=lamp;
    const shift=miningTask(w,a,true);
    if(shift)jobs.mine=shift;
    return jobs;
  }
  // A lease lives on the actual work task. Abandoning a task releases its
  // site without a second reservation table or an arbitrary time limit.
  function workClaim(w,p){
    if(p.dead)return;
    const t=p.task;
    let duty=exclusive[t?.job],site;
    const index=tunnelIndex(p);
    if(index!==undefined){
      site=tunnelNames[index]+' tunnel';duty='mine';
    }else if(!duty)return;
    else if(duty==='build'||duty==='repair'){
      const h=w.houses.find(b=>b.id===t.id);
      if(!h)return;
      if(h.burnedAt!==undefined)duty='rebuild';
      site='cottage '+(h.style+1);
    }else if(duty==='light_lantern')site=lanterns(w,true).find(l=>l.id===t.id)?.name;
    else if(duty==='rescue')site='aid for '+w.actors.find(a=>a.id===t.id)?.kind;
    else if(duty==='collect_eggs')site='nest at '+t.x;
    else site=(['pick','fell'].includes(t.job)?'tree':'plot')+' at '+t.x;
    return {site,duty:t?.cones?'gather_pine_nuts':duty,owner:p.kind,sinceTick:t?.claimedAt??null};
  }
  function conflict(w,a,targets){
    const {order}=a;
    const {duty:id,cottage}=order;
    if(id==='mine'){
      if(tunnelIndex(a)!==undefined)return;
      const tunnels=mineTunnels(w);
      if(tunnels.east&&tunnels.west)return {site:'mine',duty:id,tunnels};
      return;
    }
    if(id==='fight_fire'){
      // A worker who has already thrown a bucket shares credit when the
      // final bucket lands. Count only the remaining places for newcomers.
      if(order.doused||taskFor(a,id)||a.down||fireTarget(w,a))return;
      const fire=targets.find(b=>order.fireTarget?b.id===order.fireTarget:
        cottage===undefined||b.style+1===cottage);
      if(!fire)return;
      const helpers=w.actors.filter(p=>p.task?.job==='douse'&&p.task.id===fire.id);
      if(helpers.length)return {site:fireName(fire),duty:id,owner:helpers.map(p=>p.kind).join(' and ')};
      return;
    }
    if(!targets?.length||!catalog[id].exclusive)return;
    // One available alternative is enough. Ignore the visitor's own claim,
    // including while a client switches from a background job to waiting.
    let first;
    for(const site of targets){
      const owner=siteOwner(w,a,site);
      if(!owner)return;
      first??=owner;
    }
    return workClaim(w,first);
  }
  function claimText(held){
    if(held.tunnels)return 'Both mine tunnels are busy. East tunnel claimed by '+held.tunnels.east+' · West tunnel claimed by '+held.tunnels.west;
    if(held.duty==='fight_fire')return 'The fire at '+held.site+' already has enough help from '+held.owner;
    return 'No free worksite. '+held.site[0].toUpperCase()+held.site.slice(1)+' is already claimed by '+held.owner;
  }
  function reviewVisitorOrders(w){
    // Check after all workers have spent or delivered supplies this tick,
    // before a pending MCP call observes a dropped task as an interruption.
    for(const a of w.actors)if(a.order&&!a.dead)checkVisitorWork(w,a);
  }
  function selectDuty(w,a,duty,cottage,options={}){
    if(!a.agent||a.dead||!Object.hasOwn(dutyJobs,duty)||targetIssue(w,duty,cottage,options.monsterId))return false;
    delete a.failedDuty;
    cottage=orderCottage(w,duty,cottage);
    const nap=duty==='sleep'&&a.task?.job==='sleep';
    const sameBed=nap&&(cottage===undefined||a.task.x===cottageByNumber(w,cottage).x);
    // An explicit nap lasts until reassignment. Repeating it at full rest
    // in the same safe bed needs no new order or second cycle of credit.
    if(sameBed&&restedInBed(w,a))return true;
    const same=a.order?.duty===duty&&a.order.cottage===cottage&&a.order.monsterId===options.monsterId;
    const danger=unsafeDutyReason(w,a,duty);
    // A matching order can take over an automatic nap or a spare bucket
    // already on its way. Preserve the destination and progress.
    const adopt=!a.order&&sameBed||
      duty==='fight_fire'&&a.task?.job==='douse'&&(cottage===undefined||cottageByNumber(w,cottage)?.id===a.task.id);
    if(!same){
      startOrder(a,duty,cottage,options);
      delete a.activityCode;delete a.vigil;
      if(!nap)endBedWalk(a);
      if(a.bed)leaveBed(a);
      if(a.task?.job==='douse'){
        if(adopt)a.order.fireTarget=a.task.id;
        else if(!waterTrip(a.task))a.task=null;
      }
      if(duty==='auto')a.style=5;
    }
    if(danger){failDuty(a,danger);return false}
    if(same||adopt||dutyHold(a)){
      checkVisitorWork(w,a);
      return !a.failedDuty;
    }
    if(a.task?.job==='rescue'&&duty==='rescue')return true;
    a.style=duty==='guard'?3:5;
    const task=dutyTasks(w,a)[duty];
    a.task=task?.job?task:null;
    a.wait=0;
    if(a.travel===undefined&&!a.inside)a.action=task?.label||waitingLabel(duty);
    reviewVisitorOrders(w);
    return !a.failedDuty;
  }
  function resources(w){
    // Count remaining materials for damaged homes, ruins and the next
    // construction site. A paid repair or rebuild section stays paid.
    const next=w.houses.find(suitableSite.build);
    const projects=[];
    for(const h of w.houses){
      const constructing=h===next||h.build>0&&h.build<10;
      const job=suitableSite.rebuild(h)?'rebuild':suitableSite.repair(h)?'repair':constructing?'build':null;
      if(!job)continue;
      projects.push({cottage:h.style+1,job,...projectCost(h,job),
        progress:cottagePercent(h)});
    }
    const plots=farmPlots(w);
    const gap=(key,stock)=>Math.max(0,projects.reduce((n,p)=>n+p[key],0)-stock);
    const people=w.actors.filter(p=>p.group==='person'&&!p.dead),tunnels=mineTunnels(w);
    const {residents,visitors,residentCap}=population(w);
    return {
      stores:{food:w.food,wheat:w.grain,timber:w.wood,iron:w.mine.ore},
      shortages:{food:Math.max(0,9-w.food),timber:gap('timber',w.wood),iron:gap('iron',w.mine.ore)},
      foodPriority:w.food<=8?'low':needsFood(w)?'gather':'full',
      eggsInNests:w.nests.reduce((sum,n)=>sum+n.eggs,0),
      fields:{ripe:plots.filter(suitableSite.harvest).length,
        dry:plots.filter(c=>growing(c)&&c.water<.43).length,empty:plots.filter(suitableSite.plant).length,
        frozen:w.crops.length-plots.length},
      trees:{canFell:w.trees.filter(suitableSite.chop_wood).length,
        appleBaskets:w.trees.filter(readyOrchard).length},
      safeCottages:w.houses.filter(safeHome).length,projects,
      lanterns:lampReport(w),
      mine:{occupied:!!(tunnels.east||tunnels.west),tunnels,queue:[]},
      claims:people.map(p=>workClaim(w,p)).filter(Boolean),
      undiscoveredBodies:w.family.bodies.length,pendingFunerals:w.family.graves.filter(g=>g.pending).length,
      funeral:w.funeral?{name:w.funeral.name,x:w.funeral.x,phase:w.funeral.quiet?'mourning':'gathering'}:null,
      threats:{monsters:w.actors.filter(a=>a.group==='monster'&&!a.dead).length,
        fires:[...w.houses,...w.trees].filter(b=>b.fire).length,wounded:people.filter(p=>p.down).length},
      residents:residents.length,visitors,residentCap,visitorsOnly:w.visitorsOnly
    };
  }

  return {matchingSites,siteTasks,huntingTask,dutyHome,dutyTasks,workClaim,claimText,reviewVisitorOrders,targetIssue,orderCottage,selectDuty,resources};
})();
if(typeof module!=='undefined')module.exports=GlenmossDuties;
