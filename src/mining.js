/* Tunnel reservations and the stages of a mining shift. */
const GlenmossMining = (() => {
  const Work=typeof module!=='undefined'?require('./work'):GlenmossWork;
  const {step,speed,workTicks,restLoss}=Work;
  const {nearest,safeHome,pitX,mining,tunnelNames,walk,hostile}=typeof module!=='undefined'?require('./core'):GlenmossCore;
  const {log}=typeof module!=='undefined'?require('./chronicle'):GlenmossChronicle;
  const {dutyHold,deliveryX,carry}=typeof module!=='undefined'?require('./orders'):GlenmossOrders;

  const mineLabel=index=>'Heading to the '+tunnelNames[index]+' tunnel';
  // Both faces of the original lowest level are open from the first tick.
  function newMine(tick,old){
    const depth=118;
    const drives=[155,-175].map(offset=>({
      level:depth,offset,dug:Math.abs(offset),
      loads:old?.drives?.find(d=>d.offset===offset)?.loads??0
    }));
    return {depth,ore:old?.ore??0,delivered:old?.delivered??0,used:old?.used??0,
      next:old?.next??tick+86,drives};
  }
  function restoreMine(w){
    const old=w.mine,m=w.mine=newMine(w.tick,old);
    // Keep progress along the ladder. Anyone on a retired horizontal
    // tunnel moves to the same x on the open level, including rescue pairs.
    for(const a of w.actors){
      if(a.group!=='person')continue;
      if(a.depth&&a.x!==pitX)a.depth=m.depth;
      const t=a.task;
      if(t?.job!=='mine'){
        if(a.depth&&a.down&&old?.drives?.length>2)a.mineIndex=a.x<pitX?1:0;
        continue;
      }
      const route=old?.drives?.[t.index];
      t.index=route?.offset<0?1:0;
      const d=m.drives[t.index];
      t.label=mineLabel(t.index);
      delete t.caveDepth;delete t.fallTick;
      // A save during falling rock still has a living miner with a load.
      if(t.phase==='collapse'){
        t.phase='up';a.action='Climbing with iron ore';
      }else if(t.phase==='dig'||(t.phase==='extract'&&a.x!==pitX+d.offset)){
        t.phase='tunnel';t.work=0;a.action='Walking to the ore face';
      }else if(old?.blockage||old?.drives?.length!==m.drives.length){
        if(t.phase==='approach')a.action=t.label;
        if(t.phase==='down'){t.work=0;a.action='Climbing down the ladder'}
      }
      if(['tunnel','extract','return'].includes(t.phase))a.depth=m.depth;
    }
  }
  // A claim follows its miner from approach to surfacing. A fallen miner
  // keeps that side during rescue. Helpers can share the ladder freely.
  function tunnelIndex(a){
    if(a.dead)return;
    if(a.task?.job==='mine')return a.task.index;
    if(a.depth)return a.mineIndex;
  }
  function mineTunnels(w){
    const tunnels={east:null,west:null};
    for(const a of w.actors){
      const index=tunnelIndex(a);
      if(index!==undefined)tunnels[tunnelNames[index]]=a.kind;
    }
    return tunnels;
  }
  function mineLine(w){
    return w.actors.filter(p=>p.agent&&p.duty==='mine'&&!p.dead&&p.task?.job!=='mine'&&!dutyHold(p))
      .sort((a,b)=>a.ticket-b.ticket);
  }
  function miningTask(w,a,directed=false){
    const mine=w.mine,{east,west}=mineTunnels(w);
    if(east&&west)return false;
    const first=mineLine(w)[0];
    if(first&&first!==a)return false;
    // Only automatic workers take breaks between shifts or defer to other trades.
    if(!directed){
      if(a.style===3||w.tick<mine.next)return false;
      // Account for both tunnels and returning loads, exactly once. A village
      // without shelter needs only enough iron to start the first job.
      let iron=mine.ore;
      for(const p of w.actors)if(!p.dead){
        if(p.load==='ore')iron+=p.cargo.amount;
        else if(p.task?.job==='mine')iron+=mining.load;
      }
      if(iron>=2*w.houses.length||(!w.houses.some(safeHome)&&
          (iron||w.houses.some(h=>h.ironPaid&&!h.fire))))return false;
      if(mine.ore&&a.style===1&&w.tick<mine.next+110)return false;
      if(mine.ore&&mine.delivered&&w.houses[1].build<10&&w.tick<mine.next+650)return false;
    }
    // When both are free, prefer the seam with fewer previous loads.
    const preferWest=mine.drives[1].loads<mine.drives[0].loads;
    const index=east||(!west&&preferWest)?1:0;
    return {job:'mine',phase:'approach',index,label:mineLabel(index),x:pitX,claimedAt:w.tick};
  }
  function startShift(w,a){
    const task=miningTask(w,a);
    if(!task)return false;
    // The resident planner reserves energy for a round trip and a meal.
    // Direct orders leave that decision to the visitor.
    const trip=Work.mineTripTicks(w,a,task,{entrance:pitX,drop:deliveryX(w,pitX)});
    const budget=Math.max(65/step,trip+workTicks.eat+10);
    if(a.rest<=budget*restLoss||a.hunger>60||Work.hungerAfter(a.hunger,budget)>=100)return false;
    a.task=task;
    return true;
  }
  function mineWork(w,a){
    const m=w.mine,t=a.task,d=m.drives[t.index],side=Math.sign(d.offset);
    function strike(){
      a.move=false;t.work=(t.work||0)+1;
      if(t.work%mining.strikePeriod!==mining.firstStrike)return false;
      a.swing=w.tick;a.swingJob='mine';
      w.fx.push({x:a.x+side*11,y:d.level-11,t:w.tick,type:'chips'});
      return true;
    }
    function climb(limit,dir){
      const step=Math.min(Math.abs(limit-a.depth),mining.ladderStep);
      a.depth+=dir*step;
      a.move=step>0;
      if(Math.abs(a.depth-limit)<.01)a.depth=limit;
    }
    switch(t.phase){
      case 'approach':
        a.action=t.label;
        if(walk(w,a,pitX,speed.toMine,0)){
          a.depth=0;t.phase='down';
          log(w,a.kind+' started a shift in the '+tunnelNames[t.index]+' tunnel.','mine',a);
        }
        break;
      case 'down':
        a.action='Climbing down the ladder';
        climb(d.level,1);
        if(a.depth===d.level)t.phase='tunnel';
        break;
      case 'tunnel':
        a.action='Walking to the ore face';
        if(walk(w,a,pitX+d.offset,speed.tunnel,0)){
          t.phase='extract';t.work=0;
        }
        break;
      case 'extract':
        a.action='Mining iron ore';
        if(strike()&&t.work>=Work.extractionTicks){
          d.loads++;t.phase='return';t.work=0;
          a.load='ore';a.cargo={amount:mining.load,grain:0};
          log(w,a.kind+' extracted iron in the '+tunnelNames[t.index]+' tunnel.','mine',a);
        }
        break;
      case 'return':
        a.action='Hauling ore to the ladder';
        if(walk(w,a,pitX,speed.haul,0))t.phase='up';
        break;
      case 'up':{
        const danger=a.depth<=25&&nearest(w.actors,pitX,hostile,51);
        if(danger){
          t.blockedBy=danger.kind;
          a.action='Hiding below the entrance';
          danger.warned=w.tick+80;
          a.move=false;
          return;
        }
        delete t.blockedBy;
        a.action='Climbing with iron ore';
        climb(0,-1);
        if(a.depth===0){
          m.next=w.tick+265;
          carry(w,a,'ore',a.cargo.amount,0,'mine');
        }
        break;
      }
    }
  }
  // After a rescue both people must reach the ladder before climbing out.
  function leaveMine(w,a){
    a.action='Returning to the ladder';
    if(!walk(w,a,pitX,speed.home,0))return;
    a.action='Climbing out of the mine';a.move=true;
    a.depth=Math.max(0,a.depth-mining.ladderStep);
    if(!a.depth)delete a.mineIndex;
  }

  return {newMine,restoreMine,tunnelIndex,mineTunnels,mineLine,miningTask,startShift,mineWork,
    leaveMine};
})();
if(typeof module!=='undefined')module.exports=GlenmossMining;
