/* Lantern fuel, monster pressure and lighting rounds. */
const GlenmossLanterns = (() => {
  const {step,speed,workTicks,travelTicks}=typeof module!=='undefined'?require('./work'):GlenmossWork;
  const {hour,secondsPerTick,time,dawn,nightfall,dark,rand,nearest,ground,safeHome,
    cottagePressure,walk,hostile,scorched}=typeof module!=='undefined'?require('./core'):GlenmossCore;
  const {log}=typeof module!=='undefined'?require('./chronicle'):GlenmossChronicle;
  const {releaseTask,completed}=typeof module!=='undefined'?require('./orders'):GlenmossOrders;

  const lanternReduction=w=>Math.min(100,5*lanterns(w).filter(l=>l.lit).length);
  const monsterPressure=w=>cottagePressure(w)*(1-lanternReduction(w)/100);


  // Street posts are permanent. A porch lantern belongs to its cottage and
  // goes away with it. Use the actual wick positions for lighting and work.
  const minBurn=Math.round(16*hour/step),maxBurn=Math.round(20*hour/step);
  const wickTick=w=>w.timeLock?.wick??(w.localClock?w.localClock.burnSeconds/secondsPerTick:w.tick);
  function lightWick(w,l,litAt=wickTick(w)){
    // One independent draw per ignition, preserved across dawn and reloads.
    l.lit=true;
    l.litAt=litAt;
    l.burnAt=litAt+minBurn+Math.floor(rand(w.lighting)*(maxBurn-minBurn+1));
  }
  function addPorch(w,h){
    h.lantern={id:'porch'+h.id,x:h.x+20,y:ground(h.x)-20,house:h.id,
      name:'Cottage '+(h.style+1)+' porch lantern'};
    lightWick(w,h.lantern);
  }
  function lanterns(w,includeUnsafe=false){
    const porches=w.houses.filter(h=>h.lantern&&(includeUnsafe||safeHome(h)));
    return w.lighting.posts.concat(porches.map(h=>h.lantern));
  }
  function wickSeconds(w,l){
    if(!l?.lit||w.timeLock||(!w.localClock&&w.paused))return null;
    const scale=w.localClock?secondsPerTick:step/w.speed;
    return Math.ceil(Math.max(0,l.burnAt-wickTick(w))*scale);
  }
  function lampReport(w){
    const lamps=lanterns(w),active=lamps.filter(l=>l.lit);
    const next=active.sort((a,b)=>a.burnAt-b.burnAt)[0];
    return {lit:active.length,total:lamps.length,monsterSpawnReductionPercent:lanternReduction(w),
      excludedPorches:lanterns(w,true).length-lamps.length,
      fuelClock:w.timeLock?'locked':w.localClock?'real_time':w.paused?'paused':'simulation',
      nextBurnout:next?{name:next.name,secondsRemaining:wickSeconds(w,next)}:null};
  }
  function lastLantern(w,a){
    if(!a.lastLamp)return;
    const l=lanterns(w,true).find(l=>l.id===a.lastLamp.id);
    return {name:a.lastLamp.name,tick:a.lastLamp.tick,
      state:!l?'removed':!lanterns(w).includes(l)?'unsafe':!l.lit?'out':l.lighter===a.id?'lit':'relit',
      secondsRemaining:wickSeconds(w,l)};
  }
  function initLanterns(w){
    if(!w.lighting){
      const posts=[-451,-304,-106,-29,58,163,285,466];
      w.lighting={seed:w.seed,posts:posts.map((x,i)=>({
        id:'post'+i,name:'Path lantern '+(i+1),x:x+6,y:ground(x)-20
      }))};
      for(const l of w.lighting.posts)lightWick(w,l);
    }
    for(const h of w.houses)if(h.build===10&&!h.lantern)addPorch(w,h);
    // Old saves picked a few lamps each night. Recover each existing flame's
    // latest recorded relight or construction, falling back to world start.
    delete w.lighting.day;delete w.lighting.dawnTick;delete w.lighting.burns;
    for(const l of lanterns(w,true)){
      delete l.outAt;delete l.outDay;
      if(!l.lit)continue;
      if(l.burnAt!==undefined){
        // Extend an old 8–10 hour wick once, keeping its ignition and random roll.
        // Clock switches can leave fractional ticks on both timestamps.
        const duration=Math.round(l.burnAt-l.litAt);
        if(duration>=minBurn/2&&duration<=maxBurn/2)l.burnAt+=duration;
        continue;
      }
      const last=w.events.find(e=>
        (e.id===l.id&&e.icon==='lantern'&&e.msg.includes(' relit '))||
        (l.house&&e.id===l.house&&e.icon==='home'&&e.msg.includes(' finished ')));
      lightWick(w,l,last?.t??0);
      if(wickTick(w)>=l.burnAt)l.lit=false;
    }
    return w;
  }
  function burnDuration(w,l){
    const minutes=Math.floor((Math.min(wickTick(w),l.burnAt)-l.litAt)*secondsPerTick/60+1e-7);
    return Math.floor(minutes/60)+'h '+String(minutes%60).padStart(2,'0')+'m';
  }
  function burnWicks(w){
    // Check even during the day or while a porch is unsafe.
    const now=wickTick(w);
    for(const h of w.houses)if(h.build===10&&!h.lantern)addPorch(w,h);
    for(const l of lanterns(w,true)){
      if(!l.lit||now<l.burnAt)continue;
      l.lit=false;
      w.fx.push({x:l.x,y:l.y,t:w.tick,type:'smoke'});
      log(w,l.name+' went out after '+burnDuration(w,l)+'.','lantern',l);
    }
  }
  const lampTime=w=>time(w)>=nightfall-1||time(w)<dawn;
  const reachableLamp=(w,l)=>!l.lit&&!scorched(w,l.x);
  function lampTask(w,a,accept=()=>true){
    const l=nearest(lanterns(w),a.x,l=>reachableLamp(w,l)&&accept(l)&&
      !w.actors.some(p=>p!==a&&p.task?.id===l.id));
    if(!l)return null;
    const dir=Math.sign(l.x-a.x)||1;
    return {job:'relight',id:l.id,label:'Heading to '+l.name.toLowerCase(),x:l.x-dir*10,dir,work:0,claimedAt:w.tick};
  }
  function lampRound(w,a,wasInside,home){
    let t=a.task?.job==='relight'?a.task:null;
    const ordered=a.order?.duty==='light_lantern';
    if(!ordered&&(wasInside||!lampTime(w)||w.weather==='Storm'||a.life<3)){
      if(t)a.task=null;
      return false;
    }
    if(!t){
      if(a.wait>0||a.cargo||a.travel!==undefined||a.depth||a.task?.job==='collect'||
         w.court?.pair.includes(a.id))return false;
      // A builder working on the village's only shelter stays on the job.
      if(!home&&['build','repair','fell'].includes(a.task?.job))return false;
      const night=dark(w);
      // Finish a meal and jobs already in progress. At night the usual
      // return home takes over from daytime work.
      if(!night&&a.task?.work&&a.task.job!=='watch'&&!a.task.rebuilding&&a.task.job!=='repair')return false;
      const end=night&&home&&a.style!==3?home.x:a.x;
      const clear=l=>a.style===3||!w.actors.some(m=>hostile(m)&&
        m.x>Math.min(a.x,l.x)-96&&m.x<Math.max(a.x,l.x)+96);
      // After dark, only pick up lamps nearby or on the walk back to shelter.
      // A round already underway can still finish beyond that stretch.
      const onRoute=l=>!night||Math.abs(l.x-a.x)<=64||
        (l.x-a.x)*(l.x-end)<=0;
      t=lampTask(w,a,l=>onRoute(l)&&clear(l));
      if(!t)return false;
      const workPerHour=w.localClock?3600*w.speed:hour;
      if(!w.timeLock&&time(w)<dawn&&(travelTicks(w,a,a.x,t.x,speed.lantern)+workTicks.relight)*step>(dawn-time(w))*workPerHour)return false;
      a.task=t;
    }
    const l=lanterns(w).find(l=>l.id===t.id);
    if(!l||!reachableLamp(w,l)){
      releaseTask(a,l?.lit?'The lantern is already lit.':'The lantern is no longer reachable.');
      return false;
    }
    a.action=t.label;
    if(!walk(w,a,t.x,speed.lantern,0))return true;
    a.dir=t.dir;t.work++;
    a.action='Relighting '+l.name.toLowerCase();
    t.lift=ground(a.x)-l.y;
    if(t.work<workTicks.relight)return true;
    lightWick(w,l);
    l.lighter=a.id;
    if(a.agent)a.lastLamp={id:l.id,name:l.name,tick:w.tick};
    w.fx.push({x:l.x,y:l.y,t:w.tick,type:'spark'});
    log(w,a.kind+' relit '+l.name.toLowerCase()+'.','lantern',l);
    a.task=null;a.action='Checking the flame';a.wait=.5;
    completed(w,a,'light_lantern');
    return true;
  }

  return {lanternReduction,monsterPressure,wickTick,addPorch,lanterns,lampReport,lastLantern,
    initLanterns,burnDuration,burnWicks,lampTime,reachableLamp,lampTask,lampRound};
})();
if(typeof module!=='undefined')module.exports=GlenmossLanterns;
