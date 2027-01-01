// A viewer preference. The final slider stop follows every browser frame.
const GlenmossFrames=(()=>{
  const {catalog}=typeof module!=='undefined'?require('./catalog'):GlenmossCatalog;
  const {step,restMax,unassistedRest,mealStats,mealTarget}=typeof module!=='undefined'?require('./work'):GlenmossWork;
  const {displayedHealth}=typeof module!=='undefined'?require('./villagers'):GlenmossVillagers;
  const rates=[15,20,24,30,40,45,48,50,60,72,75,90,100,120,144,165,180,200,240,0];
  function pace(limit){
    if(limit===0)return ()=>true;
    const interval=1000/limit;
    let next=-Infinity;
    return now=>{
      // Keep the fractional deadline across uneven refresh intervals. Allow
      // for rounded browser timestamps and discard missed frames after stalls.
      if(now<next-.7)return false;
      next=(now-next>=interval?now:next)+interval;
      return true;
    };
  }
  // Occupancy and shelter change immediately. The viewer animates the
  // crossing separately, including a quick reversal at the same door.
  const ease=t=>t<=0?0:t>=1?1:t*t*(3-2*t);
  function doorway(p,a,tick,fraction,houses,reset){
    const inside=!!a.inside;
    if(reset||a.down||a.age<2)delete p.door;
    else if(inside!==p.inside){
      const threshold=inside?a.x:p.toX;
      const h=houses.find(h=>h.build===10&&Math.abs(h.x-threshold)<=3);
      if(h)p.door={x:h.x,start:tick,openFrom:p.door?.open||0,from:p.door?.opacity??(inside?1:0)};
    }
    p.inside=inside;
    const d=p.door;
    if(!d)return;
    const elapsed=(tick+fraction-d.start)*step;
    if(elapsed>=.8||!houses.some(h=>h.x===d.x&&h.build===10)){delete p.door;return}
    d.open=(d.openFrom+(1-d.openFrom)*ease(elapsed/.2))*ease((.8-elapsed)/.26);
    const crossing=ease((elapsed-(inside ? .14 : .06))/.34);
    d.opacity=d.from+((inside?0:1)-d.from)*crossing;
  }
  // Travel and gait share a single interpolation fraction. On a live
  // server, start at the last visible position if a snapshot was late.
  function interpolate(p,a,tick,fraction,remote,houses){
    const depth=a.depth||0,alt=a.alt||0,steps=a.steps||0;
    const reset=p.tick===undefined||tick<p.tick||(!a.agent&&Math.abs(p.x-a.x)>30);
    if(houses&&a.group==='person')doorway(p,a,tick,fraction,houses,reset);
    if(reset||p.tick!==tick||fraction>=1){
      const snap=reset||fraction>=1;
      const continuous=!remote&&tick===p.tick+1;
      p.fromX=snap?a.x:continuous?p.toX:p.x;
      p.fromDepth=snap?depth:continuous?p.toDepth:p.depth;
      p.fromAlt=snap?alt:continuous?p.toAlt:p.alt;
      p.fromSteps=snap?steps:continuous?p.toSteps:p.steps;
      // At high simulation speeds a frame can span several ticks. Only
      // interpolate the last one rather than replaying the entire gap.
      if(!snap&&!remote&&!continuous&&tick>p.tick+1){
        const part=1/(tick-p.tick);
        p.fromX=a.x-(a.vx||0);
        p.fromDepth=depth-(depth-p.toDepth)*part;
        p.fromAlt=alt-(alt-p.toAlt)*part;
        p.fromSteps=steps-(steps-p.toSteps)*part;
      }
      p.toX=a.x;p.toDepth=depth;p.toAlt=alt;p.toSteps=steps;p.tick=tick;
    }
    p.x=p.fromX+(a.x-p.fromX)*fraction;
    p.depth=p.fromDepth+(depth-p.fromDepth)*fraction;
    p.alt=p.fromAlt+(alt-p.fromAlt)*fraction;
    p.steps=p.fromSteps+(steps-p.fromSteps)*fraction;
    return p;
  }
  // Reserve a full meter for the tick when the sleep order actually ends.
  function restPercent(a){
    const rest=unassistedRest(a);
    return rest>=restMax?100:Math.min(99,Math.ceil(100*rest/restMax));
  }
  function mealMeter(a){
    const {mealHungerAvg:average,mealSlowdownPercent:loss}=mealStats(a);
    const label=average<mealTarget?'Overfed':average>mealTarget?'Underfed':'Balanced';
    const pace=loss?'Walks '+loss+'% slower':'No meal penalty';
    return {average,text:'Avg. hunger before meals '+average+'% · '+label+' · '+pace};
  }
  // Use the same clock as survivedSeconds. Waiting at a paused world
  // changes neither the visitor's minutes nor their efficiency.
  function visitorScore(w,a){
    const elapsed=w.tick-a.joined;
    // Between 0% and 100% a credited tick always raises the ratio and
    // an uncredited one lowers it, even if the rounded score stays put.
    const changing=!w.paused&&a.dutyTicks>0&&a.dutyTicks<elapsed;
    return {
      health:displayedHealth(a),hunger:Math.floor(a.hunger),
      exhaustion:100-restPercent(a),
      minutes:Math.round(elapsed*step/60),
      efficiency:elapsed?Math.round(100*a.dutyTicks/elapsed):0,
      trend:changing?(a.lastDutyTick===w.tick?'rising':'falling'):''
    };
  }
  // A new assignment can be queued while the visitor finishes a delivery.
  // Keep its title separate from the activity the viewer can see right now.
  function visitorCaption(a){
    if(!a.agent)return;
    const visible=!a.inside&&!a.down;
    const rule=catalog[a.order?.duty];
    if(!a.speech&&(!visible||!rule))return;
    return {duty:rule?.shortLabel||rule?.label||'Idle',activity:a.action,
      progressRequested:a.order?.progressRequested,clientWaiting:a.order?.clientWaiting,waitReason:a.order?.waitReason,
      speech:a.speech,reason:visible?a.order?.reason:undefined};
  }
  // Coordinates are in screen pixels. Keep the horizontal anchor exact.
  // Make room before two labels touch and ease back down as they part.
  function placeNames(names,width,dt){
    const boxes=[],decay=Math.exp(-14*dt);
    for(const n of names){
      n.left=Math.max(n.half+8,Math.min(width-n.half-8,n.x));
      let top=n.y-(n.lift||0)*decay;
      for(const box of boxes){
        const gap=Math.abs(n.left-box.left)-n.half-box.half;
        const clear=box.top-box.h-6;
        if(gap>=22||top<=clear||top-n.h>=box.top+5)continue;
        const rise=Math.min(1,(22-gap)/17);
        top=Math.min(top,n.y-(n.y-clear)*rise);
      }
      n.lift=n.y-top<.1?0:n.y-top;
      n.top=n.y-n.lift;
      boxes.push(n);
      boxes.sort((a,b)=>b.top-a.top);
    }
  }
  return {rates,pace,interpolate,restPercent,mealMeter,visitorScore,visitorCaption,placeNames};
})();
if(typeof module!=='undefined')module.exports=GlenmossFrames;
