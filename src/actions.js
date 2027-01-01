/* Perform one task using the same movement, work and delivery rules for everyone. */
const GlenmossActions = (() => {
  const {byJob}=typeof module!=='undefined'?require('./catalog'):GlenmossCatalog;
  const Work=typeof module!=='undefined'?require('./work'):GlenmossWork;
  const {speed,workTicks}=Work;
  const {appleCount,clearApples,nearest,effect,huntingLimit,walk,ripeCones,
    growing,timberLoad,dayTicks}=typeof module!=='undefined'?require('./core'):GlenmossCore;
  const {log}=typeof module!=='undefined'?require('./chronicle'):GlenmossChronicle;
  const {interrupt,completed,mealAvailable,carry,unload}=typeof module!=='undefined'?require('./orders'):GlenmossOrders;
  const {mineWork}=typeof module!=='undefined'?require('./mining'):GlenmossMining;
  const {lampRound}=typeof module!=='undefined'?require('./lanterns'):GlenmossLanterns;
  const {workOnCottage}=typeof module!=='undefined'?require('./construction'):GlenmossConstruction;
  const {aimCrossbow,patrol}=typeof module!=='undefined'?require('./combat'):GlenmossCombat;

  function performTask(w,a,home,wasInside,guard){
    const t=a.task;
    a.action=t.label;
    if(t.cones){
      const tree=w.trees.find(b=>b.id===t.id);
      if(!tree||!ripeCones(w,tree)){a.task=null;return}
      a.action='Walking to a pine';
    }
    if(t.job==='relight'){lampRound(w,a,wasInside,home);return}
    if(t.job==='stroll'){
      if(walk(w,a,t.x,speed.leisure,4)){
        a.action=t.rest;a.wait=6+(w.tick+a.id)%8;a.task=null;
      }
      return;
    }
    if(t.job==='patrol'){patrol(w,a);return}
    if(t.job==='mine'){mineWork(w,a);return}
    if(t.job==='hunt'){
      const prey=w.actors.find(b=>b.id===t.id&&!b.dead);
      if(!prey||Math.abs(prey.x)>huntingLimit(w,true)){a.task=null;return}
      t.x=prey.x;
      if(aimCrossbow(w,a,prey,speed.hunt,t.work>=workTicks.hunt))t.work=(t.work||0)+1;
      return;
    }
    const rule=byJob[t.job];
    if(!walk(w,a,t.x,Work.workSpeed(guard?speed.guard:speed.walk,a.hunger),rule?.reach??3)){
      if(rule?.approach)a.action=rule.approach;
      return;
    }
    if(t.cones)a.action=t.label;
    a.dir=Math.sign(t.x-a.x)||a.dir;
    if(t.job==='repair'||t.job==='build')return workOnCottage(w,a,t);
    t.work=(t.work||0)+1;
    if(t.job==='watch'){
      if(t.work%20===0)a.dir*=-1;
      if(t.work>=45)a.task=null;
      return;
    }
    if(t.job==='collect'){
      if(t.work<workTicks.collect)return;
      const index=w.meat.findIndex(b=>b.id===t.id);
      if(index<0){a.task=null;return}
      const [drop]=w.meat.splice(index,1);
      carry(w,a,'meat',drop.amount,0,t.duty);
      return;
    }
    if(t.job==='deliver'){
      if(t.work>=workTicks.deliver){unload(w,a);a.task=null}
      return;
    }
    if(t.job==='eat'&&a.agent&&home?.x===t.x)a.inside=true;
    if(t.job==='fish'){
      a.dir=1;
      if(t.work<52)return;
      const fish=nearest(w.actors,15,b=>b.kind==='Trout'&&b.travel===undefined&&!b.dead,36);
      w.nextFish=w.tick+620;
      a.task=null;
      if(fish){
        fish.dead=true;carry(w,a,'fish',2);
        effect(w,{x:fish.x,alt:-10},'drop',1);
        log(w,a.kind+' caught a trout for supper.','paw',a);
      }
      return;
    }
    const sites=rule?.sites;
    const b=sites&&w[sites].find(b=>b.id===t.id);
    if(t.work%9===4){
      // The final swing may change the task to hauling before audio runs.
      a.swing=w.tick;a.swingJob=t.job;
      const kind={fell:'chips',water:'drop',gather:'straw'}[t.job]||'leaf';
      effect(w,b||a,kind,7);
    }
    if(t.work<(workTicks[t.job]||19))return;
    a.task=null;
    const duty=rule?.id;
    switch(t.job){
      case 'eat':
        if(mealAvailable(w)){w.food--;Work.eat(a);effect(w,a,'heart',23);completed(w,a,'eat_supper')}
        else interrupt(a,'No food remains available for supper.');
        break;
      case 'fell':
        b.size=0;b.age=0;clearApples(b);carry(w,a,'wood',timberLoad,0,duty);
        log(w,a.kind+' cut '+(b.type==='Oak'?'an ':'a ')+b.type.toLowerCase()+' and planted a sapling.','tree',b);
        effect(w,b,'leaf',32,'timber');break;
      case 'reap':
        if(b.growth<.55){interrupt(a,'The crop is no longer available.');break}
        w.stats.harvests++;b.growth=0;
        carry(w,a,'food',b.type==='Wheat'?1:2,b.type==='Wheat'?1:0,duty);
        log(w,a.kind+' gathered a basket of '+b.type.toLowerCase()+'.','leaf',b);break;
      case 'pick':
        if(t.cones){
          b.nextCones=w.tick+dayTicks;
          carry(w,a,'food',2);
          log(w,a.kind+' gathered pine nuts for the village.','leaf',b);
          break;
        }
        if(appleCount(b))carry(w,a,'food',appleCount(b),0,duty);
        else interrupt(a,'The apples are gone.');
        clearApples(b);break;
      case 'gather':{
        if(!b?.eggs){interrupt(a,'The nest is empty.');break}
        const count=Math.min(3,b.eggs);
        b.eggs-=count;
        carry(w,a,'eggs',count,0,duty);
        break;
      }
      case 'sow':b.growth=.09;b.water=.78;completed(w,a,duty);break;
      case 'water':b.water=1;completed(w,a,duty,b);break;
      case 'tend':
        completed(w,a,duty,b);
        b.growth=Math.min(1,b.growth+.14);
        if(!growing(b))a.action='Checking the harvest';
        break;
    }
    a.wait=Work.workPause;
  }

  return {performTask};
})();
if(typeof module!=='undefined')module.exports=GlenmossActions;
