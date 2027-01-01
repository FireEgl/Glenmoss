/* Horizontal travel and footfalls. A world pixel is one sprite pixel.
   Both the tick loop and the read-only trip planner use advance(). */
const GlenmossMotion=(()=>{
  // Start beyond the widest camera with space for a monster and its glow.
  const step=.1,edge=610,valleyWidth=1284,entry=valleyWidth/2+38;
  const speed={
    walk:19,guard:21,hunt:23,run:40,home:22,leisure:15,lantern:25,procession:28,
    toWater:37,bucket:34,toMine:20,tunnel:18,haul:16
  };
  const hills=[[-680,-26],[-550,-26],[-526,-13],[-450,-13],[-427,0],[-354,0],[-292,0],[-269,-10],[-201,-10],[-185,-5],[-111,-5],[-94,0],[-26,0],[60,0],[69,-3],[155,-3],[190,-16],[279,-16],[304,-4],[384,-4],[400,5],[481,5],[511,-10],[562,-10],[585,-21],[680,-21]];
  function height(x){
    if(x>=-18&&x<=50)return -Math.sin(Math.PI*(x+18)/68)*5;
    for(let i=1;i<hills.length;i++){
      const [r,b]=hills[i];
      if(x<=r){const [l,a]=hills[i-1];return a+(b-a)*Math.max(0,(x-l)/(r-l))}
    }
    return -21;
  }
  const ground=x=>Math.round(height(x));
  // Sample the unrounded path across a boot length. A single pixel stair
  // in the artwork shouldn't cause a sudden change in walking speed.
  const grades=new Float32Array(2*entry+1);
  for(let x=-entry;x<=entry;x++)grades[x+entry]=(height(x+3)-height(x-3))/6;

  const walkingPace=age=>1-Math.min(50,Math.max(0,age-30))/100;
  const mealTarget=50;
  const mealPace=(average=mealTarget)=>1-Math.abs(average-mealTarget)/100;
  const personSpeed=(age,rate,average)=>rate===speed.run?rate:rate*walkingPace(age)*mealPace(average);
  // Stable across saves, jobs and changes of clothing. Don't consume RNG.
  const trait=(id,n)=>(Math.imul(id,n)>>>0)/4294967296;
  const paceFactor=id=>.94+.06*trait(id,0x9e3779b1);
  function footLength(a,ladder=false){
    if(ladder)return 6;
    if(a.group==='person')return (a.age<13?4.5:a.sprinting?8:6.5)+.8*(trait(a.id,0x6c8e9cf5)-.5);
    if(a.group==='monster')return a.kind==='Stone brute'?10:8;
    return a.kind==='Frog'?4:a.kind==='Rabbit'?6:8;
  }
  // A count of steps, including the fraction under way. Switch gaits
  // without changing which foot is planted. Old saves start at zero.
  function finishMove(a,x,depth){
    const dx=a.x-x,dy=(a.depth||0)-depth;
    if(!dx&&!dy){
      a.move=false;
      if(a.vx)a.vx=0;
      if(a.sprinting)a.sprinting=false;
      return;
    }
    a.vx=dx;
    if(dy)a.sprinting=false;
    a.steps=(a.steps||0)+Math.abs(dy||dx)/footLength(a,!!dy);
  }

  // Leave a little space behind other walkers. With a single path through
  // the valley this must never form a queue behind a slower or stopped actor.
  function company(w,a,dir){
    let ease=1;
    for(const b of w.actors){
      if(b===a||b.group!=='person'||b.dead||b.inside||b.down||b.depth||b.hidden)continue;
      const gap=dir*(b.x-a.x);
      if(gap<0||gap>=22||gap===0&&a.id<b.id)continue;
      const following=b.move&&b.dir===dir;
      const yieldBy=following?.16:.06;
      ease=Math.min(ease,1-yieldBy*Math.min(1,(22-gap)/12));
    }
    return ease;
  }
  // vx is the signed displacement of the previous tick. A turn starts
  // with a short planting step. Cap the approach so the last stride lands
  // at working distance, even for a ladder that needs exact alignment.
  function advance(x,dir,left,vx,rate,personal,surface,ease){
    let pace=personal;
    if(surface){
      const downhill=dir*grades[Math.round(x)+entry]||0;
      pace=Math.min(1,pace+downhill*(downhill>0?.08:.23));
    }
    const limit=rate*step*pace*ease;
    const previous=vx*dir;
    const launch=rate>=30?.75:previous<0?.16:.34;
    const accelerating=Math.max(0,previous)+limit*launch;
    const braking=limit*.18+left*.42;
    return Math.min(left,limit,accelerating,braking);
  }
  const stopAt=(from,to,stop)=>Math.abs(to-from)<=stop?from:to-Math.sign(to-from)*stop;
  function walk(w,a,x,rate,stop=1,boundary=edge){
    const goal=a.goal=Math.min(boundary,Math.max(-boundary,x));
    const distance=goal-a.x,dir=Math.sign(distance),remaining=Math.abs(distance)-stop;
    a.move=remaining>1e-8;
    if(!a.move){a.vx=0;return true}
    const person=a.group==='person',run=person&&rate===speed.run;
    const surface=!a.depth&&!a.alt&&a.kind!=='Trout'&&!run;
    const ease=person&&surface&&rate<30?company(w,a,dir):1;
    const pace=person?personSpeed(a.age,rate,a.mealHungerAvg):rate;
    const stride=advance(a.x,dir,remaining,a.vx||0,pace,run?1:paceFactor(a.id),surface,ease);
    a.dir=dir;
    a.vx=dir*stride;
    a.x=stride===remaining?stopAt(a.x,goal,stop):a.x+dir*stride;
    if(person)a.sprinting=run;
    return false;
  }
  // Braking at the edge of biting range would let even the slowest
  // moving prey stay just out of reach. Close the gap until in range.
  function pursue(w,a,prey,rate,reach){
    if(Math.abs(prey.x-a.x)<=reach){
      a.move=false;a.goal=prey.x;
      return true;
    }
    walk(w,a,prey.x,rate,0);
    return false;
  }
  return {step,edge,valleyWidth,entry,speed,ground,walkingPace,personSpeed,mealTarget,mealPace,
    paceFactor,footLength,finishMove,company,advance,stopAt,walk,pursue};
})();
if(typeof module!=='undefined')module.exports=GlenmossMotion;
