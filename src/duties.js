/* Plan tasks, arbitrate claims and check orders against the current world. */
const GlenmossDuties = (() => {
  const {catalog,waitingLabel}=typeof module!=='undefined'?require('./catalog'):GlenmossCatalog;
  const {dutyJobs,exclusive,siteTask}=typeof module!=='undefined'?require('./work'):GlenmossWork;
  const {edge,clamp,season,farmPlots,readyOrchard,nearest,safeHome,cottagePercent,population,
    windfallX,tunnelNames,nearestHome,leaveBed,needsFood,ripeCones,growing}=typeof module!=='undefined'?require('./core'):GlenmossCore;
  const {log}=typeof module!=='undefined'?require('./chronicle'):GlenmossChronicle;
  const {suitableSite,needsPass,failDuty,stopUnsafeDuty,dutyHold,mealAvailable}=typeof module!=='undefined'?require('./orders'):GlenmossOrders;
  const {tunnelIndex,mineTunnels,mineLine,miningTask}=typeof module!=='undefined'?require('./mining'):GlenmossMining;
  const {lanterns,lampReport,reachableLamp,lampTask}=typeof module!=='undefined'?require('./lanterns'):GlenmossLanterns;
  const {supperTask,sleepTask,endBedWalk,patientsByUrgency,rescueHelper,canReachPatient}=typeof module!=='undefined'?require('./survival'):GlenmossSurvival;
  const {isProject,cottageIssue,projectSites,siteOpen,projectTasks,projectShortage,
    projectCost,fireName,fireTarget}=typeof module!=='undefined'?require('./construction'):GlenmossConstruction;
  const {clearProcession}=typeof module!=='undefined'?require('./families'):GlenmossFamilies;
  const {planPatrol}=typeof module!=='undefined'?require('./combat'):GlenmossCombat;
  const {leisureTask}=typeof module!=='undefined'?require('./wildlife'):GlenmossWildlife;

  function matchingSites(w,id,a){
    const rule=catalog[id];
    const sites=rule.sites==='crops'?farmPlots(w):w[rule.sites];
    return sites.filter(b=>rule.eligible(b)&&needsPass(a,id,b));
  }
  // Count real work even when every site is claimed. Dispatch can take
  // over a released claim, but a finished job must end its waiters' orders.
  function workSites(w,id,a){
    if(isProject(id))return projectSites(w,id,a?.dutyCottage);
    if(id==='light_lantern')return lanterns(w).filter(l=>reachableLamp(w,l));
    if(id==='fight_fire')return [...w.houses,...w.trees].filter(b=>b.fire);
    if(id==='attend_funeral')return w.family.graves.filter(g=>g.pending);
    return matchingSites(w,id,a);
  }
  function checkTargets(w,a,held){
    const id=a.duty,reason=catalog[id].depleted;
    if(!reason||a.cargo?.duty===id)return;
    const sites=workSites(w,id,a);
    if(sites.length){
      a.workSince??=w.tick;
      return sites;
    }
    if(a.workSince===undefined)return; // Explicit standby before work appears.
    failDuty(a,reason);
    if(!held&&a.travel===undefined&&!a.depth){
      a.action='Returning to rest';a.move=false;
    }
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
    const orchard=directed?find(w.trees,'pick_apples'):needsFood(w)&&nearest(w.trees,a.x,t=>readyOrchard(t)&&open(t));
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
  function reviewRescue(w,a,held){
    // Dispatch owns the claim. Remember an incident even while finishing a
    // delivery so it cannot turn into an order for an unrelated future fall.
    const {open,claimed}=rescueOptions(w,a);
    if(open.length){
      a.rescueFor=open[0].kind;
      if(held||w.food||open.some(p=>p.downCause!=='hunger'))return;
      failDuty(a,'Cannot treat '+a.rescueFor+' for starvation. The pantry has no food.');
      a.action='Out of supplies';a.move=false;
      return;
    }
    if(!claimed&&!a.rescueFor)return; // Deliberate standby before an incident.
    let reason;
    if(claimed){
      const {patient,helper}=claimed;
      reason=helper.kind+(patient.tendedAt===w.tick?' is already helping ':' is already on the way to help ')+patient.kind+'.';
      log(w,a.kind+' stood down. '+reason,'shield',a);
      w.events[0].conflict=true;
    }else reason=a.rescueFor+' is no longer awaiting rescue.';
    failDuty(a,reason);
    if(!held&&a.travel===undefined&&!a.depth){
      a.action=claimed?'Rescue covered':'Rescue ended';a.move=false;
    }
  }
  function checkVisitorWork(w,a){
    // A blaze can clear the actual task before the end-of-tick supply
    // check. While that site burns, let the interruption name it instead
    // of reporting a shortage at an unrelated cottage.
    if(isProject(a.duty)){
      if(a.task?.job===dutyJobs[a.duty])a.projectId=a.task.id;
      const site=a.projectId&&w.houses.find(h=>h.id===a.projectId);
      if(site?.fire)return;
      if(site&&!suitableSite[a.duty](site))delete a.projectId;
    }
    if(a.dutyCottage!==undefined){
      const issue=cottageIssue(w,a.duty,a.dutyCottage);
      if(issue){
        failDuty(a,issue);
        a.action='Worksite unavailable';a.move=false;
        return;
      }
    }
    // An earlier trip may supply the new order. Check for work that
    // finished elsewhere even while the visitor is on that trip.
    const held=a.down||a.fear||a.cargo||a.task?.job==='mine'||a.task?.job==='collect';
    if(a.duty==='rescue')return reviewRescue(w,a,held);
    const sites=checkTargets(w,a,held);
    if(held||a.failedDuty)return;
    let reason;
    if(isProject(a.duty))reason=projectShortage(w,a);
    else if(a.duty==='eat_supper'&&!mealAvailable(w)){
      reason='No food is available for supper. '+(w.food?'All remaining food is reserved for hunger rescues.':'The pantry is empty.');
    }
    if(!reason)return sites;
    failDuty(a,reason);
    a.action='Out of supplies';a.move=false;
  }
  // Listing targets never reserves a site or consumes random numbers.
  function dutyTasks(w,a,preview=false){
    if(!a.agent||a.dead||(!preview&&dutyHold(a)))return {};
    const {jobs}=siteTasks(w,a,true);
    jobs.auto=leisureTask(w,a);
    jobs.guard={label:'Patrol and defend the village'};
    if(preview){
      // Predict the next leg without advancing the worker's patrol RNG.
      const scout={id:a.id??w.next,x:clamp(a.x,-edge,edge),patrolSide:a.patrolSide,
        route:a.route&&{...a.route}};
      planPatrol(w,scout);
      jobs.guard.x=scout.route.x;
      jobs.guard.pace=scout.route.pace;
      // A preview can point to an incident without reserving a patient,
      // bucket or graveside before next tick's dispatch.
      const fire=fireTarget(w,a);
      if(fire)jobs.fight_fire={id:fire.id,x:fire.x,label:'Put out the fire at '+fireName(fire)};
      const patient=rescueOptions(w,a).open.find(p=>canReachPatient(w,a,p));
      if(patient)jobs.rescue={id:patient.id,x:patient.x,label:'Help '+patient.kind+' up'};
      if(w.funeral&&clearProcession(w,a,w.funeral))
        jobs.attend_funeral={x:w.funeral.x,label:'Mourn '+w.funeral.name};
    }
    const home=nearestHome(w,a.x);
    if(home)jobs.sleep=sleepTask(home);
    if(mealAvailable(w))jobs.eat_supper=supperTask(home);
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
    if(dutyHold(a)||a.task&&a.task.job!=='watch')return;
    const id=a.duty;
    if(id==='mine'){
      const tunnels=mineTunnels(w);
      if(tunnels.east&&tunnels.west)return {site:'mine',duty:'mine',tunnels};
      return;
    }
    if(!targets?.length||!catalog[id].exclusive)return;
    const owners=targets.map(t=>w.actors.find(p=>!p.dead&&p!==a&&p.task?.id===t.id&&exclusive[p.task.job]));
    if(owners.every(Boolean))return workClaim(w,owners[0]);
  }
  function claimText(held){
    if(held.tunnels)return 'East tunnel claimed by '+held.tunnels.east+' · West tunnel claimed by '+held.tunnels.west;
    return held.site+' claimed by '+held.owner;
  }
  function reviewVisitorOrders(w){
    // Assign each open tunnel to the next eligible visitor in ticket order.
    for(const next of mineLine(w)){
      const task=miningTask(w,next,true);
      if(!task)break;
      next.task=task;
      next.wait=0;
      if(next.travel===undefined)next.action=task.label;
    }
    for(const a of w.actors)if(a.agent&&!a.dead){
      // Check after all workers have spent or delivered supplies this tick,
      // before a pending MCP call observes a dropped task as an interruption.
      const sites=checkVisitorWork(w,a);
      const held=conflict(w,a,sites);
      if(!held){delete a.conflict;continue}
      const old=a.conflict;
      if(old&&old.site===held.site&&old.owner===held.owner&&
        old.tunnels?.east===held.tunnels?.east&&old.tunnels?.west===held.tunnels?.west)continue;
      a.conflict=held;
      if(held.tunnels)log(w,a.kind+' is waiting for the mine · '+claimText(held)+'.','mine',a);
      else log(w,a.kind+' is waiting for '+held.site+' · '+held.owner+' has the claim.','shield',a);
      w.events[0].conflict=true;
    }
  }
  function selectDuty(w,a,duty,cottage,reported={}){
    if(!a.agent||a.dead||!Object.hasOwn(dutyJobs,duty)||cottageIssue(w,duty,cottage))return false;
    delete a.failedDuty;
    if(a.duty===duty&&a.dutyCottage===cottage){
      stopUnsafeDuty(w,a);
      checkVisitorWork(w,a);
      return !a.failedDuty;
    }
    delete a.activityCode;
    endBedWalk(a);
    if(a.bed)leaveBed(a);
    delete a.order;delete a.ticket;delete a.conflict;
    if(duty==='mine')a.ticket=w.nextTicket=(w.nextTicket||0)+1;
    delete a.rested;
    delete a.vigil;
    delete a.fireTarget;delete a.doused;delete a.projectId;delete a.rescueFor;
    delete a.workSince;
    if(duty==='rescue'&&reported.patient)a.rescueFor=reported.patient;
    const seasonal=catalog[duty].sites==='crops'||duty==='pick_apples';
    if(reported.since!==undefined&&!(seasonal&&season(w)==='Winter'))a.workSince=reported.since;
    if(a.task?.job==='douse')a.task=null;
    if(cottage===undefined)delete a.dutyCottage;
    else a.dutyCottage=cottage;
    a.duty=duty;
    if(duty==='auto')a.style=5;
    stopUnsafeDuty(w,a);
    if(a.failedDuty)return false;
    if(dutyHold(a)){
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
      mine:{occupied:!!(tunnels.east||tunnels.west),tunnels,queue:mineLine(w).map(p=>p.kind)},
      claims:people.map(p=>workClaim(w,p)).filter(Boolean),
      undiscoveredBodies:w.family.bodies.length,pendingFunerals:w.family.graves.filter(g=>g.pending).length,
      funeral:w.funeral?{name:w.funeral.name,x:w.funeral.x,phase:w.funeral.quiet?'mourning':'gathering'}:null,
      threats:{monsters:w.actors.filter(a=>a.group==='monster'&&!a.dead).length,
        fires:[...w.houses,...w.trees].filter(b=>b.fire).length,wounded:people.filter(p=>p.down).length},
      residents:residents.length,visitors,residentCap,visitorsOnly:w.visitorsOnly
    };
  }

  return {matchingSites,workSites,siteTasks,dutyTasks,workClaim,claimText,reviewVisitorOrders,selectDuty,resources};
})();
if(typeof module!=='undefined')module.exports=GlenmossDuties;
