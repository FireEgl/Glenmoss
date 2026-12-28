// A viewer preference. The final slider stop follows every browser frame.
const GlenmossFrames=(()=>{
  const {catalog}=typeof module!=='undefined'?require('./catalog'):GlenmossCatalog;
  const {step,restMax,unassistedRest}=typeof module!=='undefined'?require('./work'):GlenmossWork;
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
  // Use the same clock as survivedSeconds. Waiting at a paused world
  // changes neither the visitor's minutes nor their efficiency.
  function visitorScore(w,a){
    const elapsed=w.tick-a.joined;
    return {
      health:Math.round(a.life*10)/10,hunger:Math.floor(a.hunger),
      exhaustion:100-Math.ceil(100*unassistedRest(a)/restMax),
      minutes:Math.round(elapsed*step/60),
      efficiency:elapsed?Math.round(100*a.dutyTicks/elapsed):0
    };
  }
  // A new assignment can be queued while the visitor finishes a delivery.
  // Keep its title separate from the activity the viewer can see right now.
  function visitorCaption(a){
    if(!a.agent)return;
    const visible=!a.inside&&!a.down;
    const rule=a.duty==='sleep'&&!a.order?undefined:catalog[a.duty];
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
  return {rates,pace,visitorScore,visitorCaption,placeNames};
})();
if(typeof module!=='undefined')module.exports=GlenmossFrames;
