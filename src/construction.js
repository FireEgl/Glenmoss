/* Cottage sites, materials, building, maintenance and fire damage. */
const GlenmossConstruction = (() => {
  const {catalog,isProject,safeHome}=typeof module!=='undefined'?require('./catalog'):GlenmossCatalog;
  const {waterTrip}=typeof module!=='undefined'?require('./villagers'):GlenmossVillagers;
  const Work=typeof module!=='undefined'?require('./work'):GlenmossWork;
  const {speed,workTicks}=Work;
  const {wet,clearApples,rand,nearest,ground,treeHeight,effect,cottagePercent,walk,timberLoad}=typeof module!=='undefined'?require('./core'):GlenmossCore;
  const {log,memory,chapter,recordResponse}=typeof module!=='undefined'?require('./chronicle'):GlenmossChronicle;
  const {releaseTask,suitableSite,responds,completed,failDuty}=typeof module!=='undefined'?require('./orders'):GlenmossOrders;
  const {addPorch}=typeof module!=='undefined'?require('./lanterns'):GlenmossLanterns;

  function payIron(w,h){
    if(h.ironPaid)return true;
    if(w.mine.ore<1)return false;
    w.mine.ore--;w.mine.used++;
    h.ironPaid=true;
    return true;
  }
  function reinforce(w,h){
    delete h.ironPaid;
    h.armor=3;
    log(w,'The builders fitted iron braces to cottage '+(h.style+1)+'.','mine',h);
  }
  const cottageByNumber=(w,n)=>w.houses.find(h=>h.style+1===n);
  function cottageIssue(w,id,n,queued=false){
    if(n===undefined||catalog[id]?.preferHome)return;
    if(!isProject(id)&&id!=='fight_fire')return 'The '+id+' duty does not accept a cottage number.';
    const h=cottageByNumber(w,n);
    if(!h)return 'There is no cottage '+n+'.';
    if(queued)return; // The state of the site can change before dispatch.
    const name='Cottage '+n;
    if(h.fire)return id==='fight_fire'?undefined:name+' is on fire.';
    if(id==='fight_fire'){
      if(h.burnedAt===undefined)return name+' is not on fire.';
      return name+(h.collapsed?' was destroyed.':' was destroyed by fire.');
    }
    if(suitableSite[id](h))return;
    if(h.burnedAt!==undefined)return name+' was destroyed.';
    if(h.build<10)return name+' is still under construction.';
    return name+(id==='repair'?' needs no repairs.':' is already standing.');
  }
  const matchesSite=(a,id,h)=>a.order?.duty!==id||a.order.cottage===undefined||h.style+1===a.order.cottage;
  function projectSites(w,id,cottage){
    if(cottage!==undefined){
      const h=cottageByNumber(w,cottage);
      return h&&suitableSite[id](h)?[h]:[];
    }
    return w.houses.filter(suitableSite[id]);
  }
  const nextSection=h=>({timber:h.repairTicks===undefined?1:0,iron:h.ironPaid?0:1});
  const siteOwner=(w,a,b)=>w.actors.find(p=>!p.dead&&p!==a&&p.task?.id===b.id);
  const siteOpen=(w,a,b)=>!siteOwner(w,a,b);
  // Prefer a rebuild we can finish now. If none is affordable, minimize
  // the timber still needed. Include travel when breaking ties.
  function rebuildTarget(w,a,ruins,directed){
    let target,shortage=Infinity,soonest=Infinity;
    for(const h of ruins){
      if(h.fire||!directed&&w.tick<h.burnedAt+45)continue;
      const cost=projectCost(h,'rebuild');
      if(cost.iron>w.mine.ore||!w.wood&&h.repairTicks===undefined)continue;
      const missing=Math.max(0,cost.timber-w.wood);
      const ticks=Work.travelTicks(w,a,a.x,h.x,speed.walk,{work:true,stop:11})+Work.constructionTicks(h);
      if(missing<shortage||missing===shortage&&ticks<soonest){
        target=h;shortage=missing;soonest=ticks;
      }
    }
    return target;
  }
  function projectTasks(w,a,directed,offer){
    const open=b=>siteOpen(w,a,b);
    const ruins=w.houses.filter(h=>suitableSite.rebuild(h)&&matchesSite(a,'rebuild',h)&&open(h));
    const rebuild=rebuildTarget(w,a,ruins,directed);
    const supplied=h=>h.ironPaid||w.mine.ore>=1;
    const site=directed?w.houses.find(h=>suitableSite.build(h)&&matchesSite(a,'build',h)&&open(h)&&supplied(h)):
      !ruins.length&&w.houses.find(h=>h.build<10);
    const ready=site&&supplied(site)&&site.burnedAt===undefined&&(directed||site.build>0||w.food>=7);
    // Minor damage can be repaired on request, but residents wait until
    // the wall needs attention unless roof damage or paid work remains.
    const priority=h=>h.health<86||h.repairTicks!==undefined||h.scorch||h.tiles;
    const damaged=h=>suitableSite.repair(h)&&(directed?matchesSite(a,'repair',h):priority(h))&&
      open(h)&&supplied(h)&&(h.repairTicks!==undefined||w.wood);
    const breach=nearest(w.houses,a.x,h=>h.health<=5&&damaged(h));
    const repair=breach||nearest(w.houses,a.x,damaged);
    if(repair)offer('repair',repair,directed?'Repairing cottage '+(repair.style+1):'Repairing a cottage');
    if(rebuild)offer('rebuild',rebuild,'Rebuilding cottage '+(rebuild.style+1));
    if(ready&&w.wood&&open(site))
      offer('build',site,directed?'Building cottage '+(site.style+1):'Building a cottage');
    // Residents patch breaches first, but the carpenter can finish the last
    // section of a new home before making minor repairs.
    const finishFirst=site?.build===9&&repair?.health>40;
    const repairFirst=repair&&(breach||!ready||!open(site)||(a.role==='Carpenter'&&!finishFirst));
    return {hasRuin:ruins.length>0,repairFirst};
  }
  function projectShortage(w,a,sites=projectSites(w,a.order.duty,a.order.cottage)){
    const {duty,projectId}=a.order;
    // Credit a pending load only for deciding whether the order can
    // proceed after delivery. The stockpile itself changes on unloading.
    const wood=w.wood>0||a.load==='wood'&&!!a.cargo;
    const ore=w.mine.ore>0||a.load==='ore'&&!!a.cargo||a.task?.job==='mine';
    if(wood&&ore)return;
    let blocked;
    for(const h of sites){
      if(h.fire||!siteOpen(w,a,h))continue;
      const cost=nextSection(h);
      const timber=!!cost.timber&&!wood,iron=!!cost.iron&&!ore;
      if(!timber&&!iron)return;
      if(!blocked||h.id===projectId||
          blocked.h.id!==projectId&&blocked.timber&&blocked.iron)blocked={h,timber,iron};
    }
    if(!blocked)return;
    const {h,timber,iron}=blocked;
    const missing=timber&&iron?'timber and iron':timber?'timber':'iron';
    return 'Cannot '+duty+' cottage '+(h.style+1)+'. Missing '+missing+' for the next step.';
  }
  function projectCost(h,job){
    const timber=(job==='repair'?1:10-h.build)-(h.repairTicks===undefined?0:1);
    return {timber,iron:h.ironPaid?0:1};
  }
  // During a housing emergency compare time to a usable door, not time to
  // 100% health. Finish active sites before starting a brand new foundation.
  function emergencyProject(w,a,rebuild){
    let choice,soonest=Infinity;
    const paid=!w.mine.ore&&w.houses.some(h=>h.ironPaid&&!h.fire);
    for(const h of w.houses){
      if(h.fire||paid&&!h.ironPaid)continue;
      const job=h.burnedAt!==undefined?'rebuild':h.build===10?'repair':'build';
      // Compare the chosen rebuild with other routes to shelter. When
      // no ruin is workable, still plan supply runs for blocked sites.
      if(job==='rebuild'&&rebuild&&h.id!==rebuild.id)continue;
      if(job==='build'&&!h.build)continue;
      const cost=projectCost(h,job);
      const work=job==='repair'?(Math.floor(5-h.health)+1)*workTicks.repair-(h.repairTicks||0):
        Work.constructionTicks(h);
      const delay=job==='rebuild'?Math.max(0,h.burnedAt+45-w.tick):0;
      const arrival=Work.travelTicks(w,a,a.x,h.x,speed.walk,{work:true,stop:job==='repair'?17:11});
      const trips=Math.ceil(Math.max(0,cost.timber-w.wood)/timberLoad);
      const score=work+Math.max(delay,arrival)+trips*workTicks.fell+
        (cost.iron>w.mine.ore?Work.climbTicks(w.mine.depth)*2:0);
      if(score<soonest){choice={h,job,cost,delay};soonest=score}
    }
    return choice;
  }
  const isTree=b=>b.size!==undefined;
  const fireName=b=>isTree(b)?'the '+b.type.toLowerCase()+' tree':'cottage '+(b.style+1);
  function firePoint(b){
    // Water and flying embers meet the flames among the lower branches.
    if(isTree(b))return {x:b.x,y:ground(b.x)-Math.round(treeHeight(b)*b.size*.68)};
    return {x:b.x+(b.style%2?7:-14),y:ground(b.x)-62};
  }
  function flammable(w,b){
    return !b.fire&&!(b.soakedUntil>w.tick)&&(isTree(b)?b.size>=.55:b.build===10);
  }
  function lostCottage(h,job){
    if(!h)return job==='sleep'?'The sleeping place became unavailable.':'The worksite is gone.';
    const name='Cottage '+(h.style+1);
    if(h.fire)return name+' caught fire.';
    if(job==='repair'&&h.build!==10)return name+' was destroyed.';
    return name+' is no longer safe.';
  }
  // A claim can be released and replaced in the same tick. Capture the
  // original destination while we still know which door it was.
  function checkDestination(w,a){
    const t=a.task;
    if(!t||!['repair','deliver','eat','sleep'].includes(t.job))return;
    const h=w.houses.find(b=>b.x===t.x);
    if(!h&&t.job!=='sleep')return; // Meals and deliveries can use the mill.
    const shelter=t.job==='sleep'||t.job==='eat';
    const unsafe=shelter?(!h||!safeHome(h)):h.fire||h.build!==10;
    if(unsafe)releaseTask(a,lostCottage(h,t.job));
  }
  function ignite(w,b){
    b.fire=isTree(b)?30:60;b.fireAge=0;
    if(isTree(b))clearApples(b);
    else b.scorch=true;
    // Cancel work on this object before anyone can fell or repair it.
    for(const p of w.actors){
      if(p.task?.id===b.id&&['fell','pick','repair'].includes(p.task.job))
        releaseTask(p,isTree(b)?'The tree caught fire.':lostCottage(b,p.task.job));
    }
  }
  function putOut(w,b,who){
    delete b.fire;delete b.fireAge;delete b.spread;
    b.soakedUntil=w.tick+380;
    recordResponse(w,b,who,'extinguished');
    log(w,who.kind+' put out the fire at '+fireName(b)+'.',isTree(b)?'tree':'home',b);
    finishFire(w,b,who);
  }
  function collapse(w,h,cause,icon='sky'){
    // burnedAt is the existing save field for a ruin awaiting reconstruction.
    h.burnedAt=w.tick;h.build=0;h.health=0;delete h.lantern;
    for(const key of ['armor','tiles','scorch','hit','fire','fireAge','spread','soakedUntil',
      'ironPaid','repairTicks','attackTicks','attackedAt'])delete h[key];
    const district=['Orchard Lane','Eastbank','West Meadow','Mill Hill','Pine Hollow','High Ridge'][h.style];
    const name=chapter(w,cause?'The fall of '+district:'The '+district+' fire',
      'Cottage '+(h.style+1)+(cause?' fell to '+cause.toLowerCase()+'.':' burned to the ground.'),cause?icon:'fire',h);
    for(const p of w.actors)if(p.group==='person'&&!p.dead&&(p.home===h.id||Math.abs(p.x-h.x)<55))
      memory(w,p,'Survived '+name[0].toLowerCase()+name.slice(1)+'.',cause?icon:'fire');
    if(cause){
      h.collapsed=true;
      log(w,cause+' destroyed cottage '+(h.style+1)+'.',icon,h);
    }else log(w,'Cottage '+(h.style+1)+' burned to the ground.','fire',h);
    finishFire(w,h);
  }
  function burnDown(w,b){
    if(!isTree(b))return collapse(w,b);
    delete b.fire;delete b.fireAge;delete b.spread;
    b.burnedAt=w.tick;b.size=0;b.age=0;clearApples(b);
    log(w,'Fire left a charred stump where '+fireName(b)+' stood.','fire',b);
    finishFire(w,b);
  }
  function scatterEmbers(w,source){
    const windy=w.weather==='Wind'||w.weather==='Storm';
    const chance=w.weather==='Wind'?.85:w.weather==='Storm'?.56:wet(w)?.22:.65;
    if(isTree(source)&&source.spread)return;
    if(rand(w)>chance*(isTree(source)?.72:source.spread?.35:1))return;
    // Roofs shed embers high enough to reach the next cottage. Prefer
    // closer targets and the direction of the wind shown in the rain.
    let target,weight=0;
    for(const b of [...w.houses,...w.trees]){
      if(!flammable(w,b))continue;
      const distance=Math.abs(b.x-source.x);
      const reach=isTree(b)?(windy?150:110):isTree(source)?(windy?190:110):(windy?270:185);
      if(distance>reach||w.fx.some(f=>f.type==='ember'&&f.id===b.id))continue;
      const downwind=(b.x-source.x)*w.windDir>0;
      const score=(windy&&downwind?1.6:1)*(isTree(b)?1:2)/(45+distance);
      weight+=score;
      if(rand(w)*weight<score)target=b;
    }
    if(!target)return;
    source.spread=true;
    const dest=firePoint(target);
    w.fx.push({...firePoint(source),end:dest.x,top:dest.y,id:target.id,t:w.tick,type:'ember'});
  }
  // Damage, tree loss and ember rolls advance together. The first bucket
  // slows roof damage without restarting the two-second interval.
  const burnInterval=2;
  function fireDamage(w,h){
    const damage=wet(w)?3:w.weather==='Wind'?5:4;
    return h.fire<=30?Math.ceil(damage/2):damage;
  }
  function estimatedSecondsUntilCollapse(w,h){
    if(!h?.fire||isTree(h))return;
    const hits=Math.ceil(h.health/fireDamage(w,h));
    const seconds=hits*burnInterval-(h.fireAge||0)%burnInterval;
    // Weather runs on whole simulation seconds. Account for the partial
    // second already elapsed, including after a speed change or reload.
    const ticksPerSecond=1/Work.step;
    const ticks=seconds*ticksPerSecond-w.tick%ticksPerSecond;
    return Math.round(ticks*Work.step*100/w.speed)/100;
  }
  function burn(w){
    // Land embers a second after launch. Snapshot the fires before adding
    // new ones so a chain cannot cross the valley in a single tick.
    const fuel=[...w.houses,...w.trees];
    const burning=fuel.filter(b=>b.fire);
    for(const f of w.fx){
      if(f.type!=='ember'||w.tick-f.t!==10)continue;
      const b=fuel.find(b=>b.id===f.id);
      if(!b||!flammable(w,b))continue;
      ignite(w,b);
      log(w,'Flying embers ignited '+fireName(b)+'.','fire',b);
    }
    for(const b of burning){
      b.fireAge=(b.fireAge||0)+1;
      if(b.fireAge%burnInterval)continue;
      const stage=b.fireAge/burnInterval;
      if(isTree(b)){
        if(stage>=(wet(w)?19:14)){burnDown(w,b);continue}
      }else{
        b.health=Math.max(0,b.health-fireDamage(w,b));
        if(!b.health){burnDown(w,b);continue}
      }
      if(stage%7===5&&(isTree(b)||b.fire>30))scatterEmbers(w,b);
    }
  }
  const needsWater=(w,b)=>b.fire&&w.actors.filter(p=>p.task?.job==='douse'&&p.task.id===b.id).length<Math.ceil(b.fire/30);
  const throwTick=4,nearbyFireRange=270;
  const fullBucket=t=>waterTrip(t)&&t.work<throwTick;
  function nearestFire(w,x,range){
    const open=b=>needsWater(w,b);
    return nearest(w.houses,x,open,range)||nearest(w.trees,x,open,range);
  }
  function fireTarget(w,a){
    if(a.life<3)return null;
    if(a.order?.fireTarget)return [...w.houses,...w.trees].find(b=>b.id===a.order.fireTarget&&needsWater(w,b));
    if(a.order?.duty==='fight_fire'&&a.order.cottage!==undefined)
      return w.houses.find(h=>matchesSite(a,'fight_fire',h)&&needsWater(w,h));
    return nearestFire(w,a.x);
  }
  function bucketTrip(a,b,full){
    if(a.order?.duty==='fight_fire'&&matchesSite(a,'fight_fire',b))a.order.fireTarget=b.id;
    a.wait=0;
    const x=full?Work.douseX(b,a.style):Work.streamX(a.style);
    a.task={job:'douse',id:b.id,x,phase:full?'carry':'fill',work:0};
    return a.task;
  }
  // Settle the old assignment before handing off an unthrown bucket.
  // A numbered order can fail even though the water still saves a tree.
  function finishFire(w,b,who){
    const lastRoofLost=!who&&!isTree(b)&&!w.houses.some(h=>h.fire)&&!w.trees.some(t=>t.fire);
    for(const a of w.actors){
      const task=a.task?.job==='douse'&&a.task.id===b.id?a.task:null;
      if(task)a.task=null;
      const order=a.order;
      if(order?.fireTarget===b.id){
        if(who&&order.doused)completed(w,a,'fight_fire');
        else if(order.cottage!==undefined||lastRoofLost){
          failDuty(a,who?who.kind+' put out the fire at '+fireName(b)+'.':cottageIssue(w,'fight_fire',b.style+1));
        }else{
          delete order.fireTarget;delete order.doused;
        }
      }
      if(!fullBucket(task)||a.life<3||a.dead)continue;
      // A resident or an open-ended fire order would also make a longer
      // trip if nothing local needs water. Keep the bucket for that trip.
      const next=nearestFire(w,a.x,nearbyFireRange)||(responds(a,'fight_fire')&&fireTarget(w,a));
      if(!next)continue;
      bucketTrip(a,next,true);
      a.action='Carrying water to '+fireName(next);
      recordResponse(w,next,a);
    }
  }
  // Responders carry water from the bridge. A threat can interrupt the run,
  // and the ranger stays on guard if there is a monster to fight.
  function fightFire(w,a){
    let task=a.task?.job==='douse'?a.task:null;
    let h=task&&(w.houses.find(b=>b.id===task.id&&b.fire)||w.trees.find(b=>b.id===task.id&&b.fire));
    if(h&&!a.agent&&isTree(h)&&!task.work&&w.houses.some(b=>
      (task.phase==='fill'||Math.abs(b.x-a.x)<nearbyFireRange)&&needsWater(w,b)))h=null;
    if(!h){
      if(task)a.task=null;
      // A visitor can deliver a spare bucket, but only an explicit order
      // can send them back to the stream.
      if(!responds(a,'fight_fire')||a.cargo||a.travel!==undefined||a.task?.job==='collect')return false;
      h=fireTarget(w,a);
      if(!h)return false;
      task=bucketTrip(a,h,fullBucket(task));
    }
    // Include the tick between emptying a bucket and fetching the next one.
    recordResponse(w,h,a);
    if(task.phase==='fill'){
      a.action='Running to the stream';
      if(!walk(w,a,task.x,speed.toWater,2))return true;
      a.action='Filling a bucket';
      if(++task.work===workTicks.fill){
        task.phase='carry';task.work=0;
        effect(w,{x:a.x,alt:-10},'drop',0);
      }
    }else{
      task.x=Work.douseX(h,a.style);
      a.action='Carrying water to '+fireName(h);
      if(!walk(w,a,task.x,speed.bucket,2))return true;
      a.action='Dousing the flames';a.dir=Math.sign(h.x-a.x);
      if(++task.work===throwTick){
        const end=firePoint(h);
        w.fx.push({type:'bucket',x:a.x+a.dir*9,y:ground(a.x)-14,end:end.x,top:end.y,t:w.tick});
      }
      if(task.work===workTicks.douse){
        h.fire-=30;
        if(a.order?.fireTarget===h.id)a.order.doused=true;
        w.fx.push({...firePoint(h),type:'drop',t:w.tick,sound:'hiss'});
        if(h.fire<=0){
          putOut(w,h,a);
          memory(w,a,'Put out the fire at '+fireName(h)+'.','fire');
        }
        a.task=null;
      }
    }
    return true;
  }
  function releaseProject(w,a,h){
    const name='Cottage '+(h.style+1);
    const reason=h.fire||a.task.job==='repair'&&h.build!==10?lostCottage(h,a.task.job):
      !h.ironPaid&&!w.mine.ore?name+' ran out of iron.':
      h.repairTicks===undefined&&!w.wood?name+' ran out of timber.':
      name+' is no longer available for this job.';
    releaseTask(a,reason);
  }
  function workOnCottage(w,a,t){
    const h=w.houses.find(h=>h.id===t.id);
    if(!h)return releaseTask(a,'The worksite is gone.');
    if(t.job==='repair')return repairCottage(w,a,t,h);
    const rebuilding=h.burnedAt!==undefined;
    if(rebuilding){
      if(h.fire||!paySection(w,h))return releaseProject(w,a,h);
      t.rebuilding=true;t.work=Work.rebuiltTicks(h);
      if(!h.health&&!h.repairTicks)log(w,a.kind+' began rebuilding cottage '+(h.style+1)+'.','home',h);
      h.repairTicks+=Work.rebuildRate;
      if(h.repairTicks>=workTicks.repair){
        h.repairTicks-=workTicks.repair;
        h.health++;
      }
      a.action='Rebuilding cottage '+(h.style+1)+' · '+cottagePercent(h)+'%';
    }
    t.work=(t.work||0)+1;
    if(t.work%9===4){
      a.swing=w.tick;a.swingJob=t.job;
      effect(w,{x:a.x+a.dir*9},'chips',17);
    }
    if(t.work<workTicks.build)return;
    a.wait=Work.workPause;
    if(rebuilding)delete h.repairTicks;
    else{
      if(!w.wood||h.build>=10||!payIron(w,h))return releaseProject(w,a,h);
      if(!h.build)log(w,a.kind+' laid the foundations of a new cottage.','home',h);
      w.wood--;
    }
    h.build++;
    if(h.build===10){
      a.task=null;
      finishCottage(w,a,h);
    }else if(!w.wood)releaseProject(w,a,h);
    else if(a.agent)t.work=0; // Keep an explicit order's claim across sections.
    else a.task=null; // Residents reconsider their priorities between sections.
  }
  function finishCottage(w,a,h){
    const rebuilt=h.burnedAt!==undefined;
    completed(w,a,rebuilt?'rebuild':'build');
    delete h.burnedAt;delete h.collapsed;
    addPorch(w,h);
    a.story.homes++;
    memory(w,a,(rebuilt?'Rebuilt':'Completed')+' cottage '+(h.style+1)+'.','home');
    if(rebuilt)chapter(w,'Cottage '+(h.style+1)+' rises again',a.kind+' finished rebuilding the cottage.','home',h);
    w.stats.built++;reinforce(w,h);effect(w,h,'heart',63);
    log(w,a.kind+(rebuilt?' finished rebuilding cottage '+(h.style+1)+'.':' finished a cottage for the village.'),'home',h);
  }
  // Keep paid timber and partial work on the site through interruptions.
  function paySection(w,h){
    if((h.repairTicks===undefined&&!w.wood)||!payIron(w,h))return false;
    if(h.repairTicks===undefined){w.wood--;h.repairTicks=0}
    return true;
  }
  function repairCottage(w,a,t,h){
    if(h.fire||h.build!==10||!paySection(w,h))return releaseProject(w,a,h);
    t.work=++h.repairTicks;
    if(t.work>=workTicks.repair){
      h.repairTicks=0;
      h.health=Math.min(100,h.health+1);
      a.swing=w.tick;a.swingJob=t.job;
      effect(w,{x:a.x+a.dir*9},'chips',7);
    }
    a.action='Repairing cottage '+(h.style+1)+' · '+cottagePercent(h)+'%';
    if(h.health<100)return;
    const roof=h.tiles||h.scorch;
    delete h.repairTicks;delete h.tiles;delete h.scorch;
    delete h.attackedAt;delete h.attackTicks;
    a.story.repairs++;
    completed(w,a,'repair');
    if(a.story.repairs===1)memory(w,a,'Completed their first repair at cottage '+(h.style+1)+'.','home');
    w.stats.repairs++;reinforce(w,h);
    log(w,a.kind+(roof?' restored the roof of cottage '+(h.style+1)+'.':' mended a cottage wall.'),'home',h);
    a.task=null;a.wait=Work.workPause;
  }

  return {checkDestination,isProject,cottageByNumber,cottageIssue,projectSites,nextSection,
    siteOwner,siteOpen,projectTasks,projectShortage,projectCost,emergencyProject,fireName,firePoint,
    flammable,ignite,collapse,burn,estimatedSecondsUntilCollapse,fullBucket,fireTarget,fightFire,workOnCottage};
})();
if(typeof module!=='undefined')module.exports=GlenmossConstruction;
