/* Animal behavior, roosts and quiet places shared with villagers. */
const GlenmossWildlife = (() => {
  const {hour,edge,entry,clamp,time,day,dawn,dark,wet,season,rand,nearest,ground,effect,safeHome,
    species,nightArrival,windfallX,pitX,walk,pursue,hostile,scorched,leaveBed,growing}=typeof module!=='undefined'?require('./core'):GlenmossCore;
  const {step}=typeof module!=='undefined'?require('./work'):GlenmossWork;
  const {log}=typeof module!=='undefined'?require('./chronicle'):GlenmossChronicle;
  const {suitableSite,checkFieldwork,releaseTask,standby}=typeof module!=='undefined'?require('./orders'):GlenmossOrders;
  const {damage}=typeof module!=='undefined'?require('./combat'):GlenmossCombat;
  const {approachingTornado}=typeof module!=='undefined'?require('./weather'):GlenmossWeather;

  const frogBank=(a,x)=>a.home<12?clamp(x,-44,-16):clamp(x,50,72);
  const canLeave=a=>a.group==='animal'&&a.kind!=='Hen'&&a.kind!=='Sheep'&&a.kind!=='Trout';
  const leaving=a=>Math.abs(a.travel)===entry;
  // The same offscreen point ends a quiet departure or a sprint to safety.
  function followRoute(w,a,x,pace,stop=0){
    const arrived=walk(w,a,x,pace,stop,entry);
    if(Math.abs(x)===entry&&a.x===x&&canLeave(a))a.escaped=true;
    return arrived;
  }
  function wander(w,a,v,range,label){
    if(a.wait>0){a.move=false;return}
    a.action=label;
    if(walk(w,a,a.goal,v)){
      const goal=a.home+(rand(w)*2-1)*range;
      // Roll only when choosing a new path. Young animals can still flee.
      if(canLeave(a)&&(Math.abs(goal)>edge||!a.born&&rand(w)<.02)){
        a.travel=(Math.sign(a.x)||a.dir)*entry;
        return;
      }
      // A quiet stop is still a chance to eat when the fields are bare.
      // Nearby fruit, crops and nests have already had first priority.
      if(nightArrival(a.kind)&&dark(w)&&a.cd<=0){
        a.action=a.kind==='Boar'?'Rooting for food':'Browsing shoots';
        feed(w,a,'browse',14+rand(w)*10);
      }else a.wait=rand(w)*2;
      a.goal=clamp(goal,-edge,edge);
      if(a.kind==='Frog')a.goal=frogBank(a,a.goal);
      if (a.kind==='Trout') a.goal=clamp(a.goal,-9,41);
    }
  }
  // A trout reaches the enclosed stream in an osprey's talons. The same
  // fish remains visible throughout the flight, fall and splash.
  function flyIn(w,a){
    const landing=16-12*a.dir;
    if(!a.fall){
      a.action='Carried by an osprey';
      a.alt=72+Math.min(25,Math.abs(a.x-landing)*.14);
      if(!walk(w,a,landing,36,0))return;
      (w.ospreys??=[]).push({x:a.x,dir:a.dir,t:w.tick,id:a.id});
      a.fall=0;
    }
    a.action='Escaping an osprey';
    a.fall++;
    a.x+=a.dir*1.2;
    a.alt=72-92*(a.fall/10)**2;
    if(a.fall<10)return;
    delete a.fall;delete a.travel;
    a.home=a.goal=a.x;a.cd=10;a.action='Swimming';
    effect(w,{x:a.x,alt:-11},'drop',1,'Trout');
  }
  // These stems and low boughs have matching coordinates in the artwork.
  const wildflowers=[-568,-512,-386,-312,-256,-190,-100,-71,-27,65,102,156,196,257,313,378,426,475,560];
  const hedges=[-578,-525,-449,-362,-254,-195,-107,-52,-39,61,149,191,262,314,387,469,504,576];
  const roostHeight=tree=>Math.round(30*tree.size);
  const soundTree=t=>!t.fire&&t.burnedAt===undefined&&t.size>=.65;
  function chooseBed(w,a){
    const k=a.kind;
    let best=null,cost=Infinity;
    function offer(x,alt,label,extra=0,tree){
      if(!alt&&Math.abs(x-pitX)<13)return;
      if(Math.abs(x)>edge||k!=='Trout'&&scorched(w,x))return;
      let score=Math.abs(x-a.x)+extra;
      for(const b of w.actors){
        if(a===b||b.dead)continue;
        if(b.bed&&Math.abs(b.bed.alt-alt)<8&&Math.abs(b.bed.x-x)<13)score+=160;
        if(k!=='Trout'&&hostile(b)&&Math.abs(b.x-x)<52)score+=200;
      }
      if(score<cost){
        best={x,alt,label};
        if(tree)best.tree=tree.id;
        if(a.agent&&tree)best.dir=Math.sign(x-tree.x);
        cost=score;
      }
    }
    if(k==='Trout'){
      offer(5,-32,'Resting by the streambed');offer(28,-32,'Resting by the streambed');
      return best;
    }
    if(k==='Butterfly'||k==='Bee'){
      for(const x of wildflowers)offer(x,10,'Resting on a wildflower');
    }else{
      const bird=k==='Bluebird';
      if(k==='Hen'||k==='Sheep'){
        for(const h of w.houses)if(safeHome(h))for(const side of [-1,1])
          offer(h.x+side*29,0,'Sleeping beside a cottage',-30);
      }
      for(const t of w.trees)if(soundTree(t))for(const side of [-1,1]){
        const x=t.x+side*12;
        if(bird)offer(x,roostHeight(t)+ground(x)-ground(t.x),'Roosting on a branch',0,t);
        else offer(x,0,a.agent?'Reading under a tree':'Sleeping under a tree',0,t);
      }
    }
    // A nearby hedge provides cover even when the forest has burned.
    for(const x of hedges)offer(x,0,a.agent?'Reading in the grass':'Sleeping in the grass',k==='Bluebird'?240:95);
    return best;
  }
  function settle(w,a,v,fly){
    let bed=a.bed;
    if(bed&&bed.tree){
      const tree=w.trees.find(t=>t.id===bed.tree);
      if(!tree||!soundTree(tree))bed=null;
      else if(bed.alt)bed.alt=roostHeight(tree)+ground(bed.x)-ground(tree.x);
    }
    if(!bed||a.kind!=='Trout'&&scorched(w,bed.x)){
      leaveBed(a);
      bed=chooseBed(w,a);
      if(!bed)return false;
      a.bed=bed;
    }
    const fish=a.kind==='Trout';
    if(!a.resting){
      const arrived=walk(w,a,bed.x,Math.max(v,11),0);
      // Fold wings only once both feet are on the perch.
      const alt=fly?Math.min(Math.max(fly,bed.alt+6),bed.alt+Math.abs(a.x-bed.x)*.65):bed.alt;
      a.alt+=clamp(alt-a.alt,-1.6,1.6);
      if(!arrived||a.alt!==bed.alt){
        a.action=a.agent?standby.sleep:fish?'Swimming to the streambed':fly?'Flying to shelter':'Looking for a resting place';
        return true;
      }
      a.resting=true;
      if(bed.dir)a.dir=bed.dir;
      if(fish){delete a.leap;a.cd=9}
    }
    a.alt=bed.alt;a.move=false;a.action=bed.label;
    return true;
  }
  // Commit to an escape route, rather than turning back at the edge of sight.
  const sprint={Fox:215,Deer:175,Rabbit:138,Squirrel:132,Boar:126,Sheep:108,Hen:98,
    Frog:58,Bluebird:165,Butterfly:86,Bee:100};
  // Domestic animals are comfortable around people. A bird already high
  // overhead or a trout resting on the bottom is out of reach.
  const shy={Deer:54,Fox:48,Boar:40,Rabbit:36,Squirrel:28,Bluebird:34,
    Butterfly:12,Bee:9,Frog:15,Trout:15};
  function passingPerson(w,a){
    const radius=shy[a.kind];
    if(!radius||a.flight||a.alt>52||a.alt<=-30||a.shyUntil>w.tick)return;
    return nearest(w.actors,a.x,p=>p.group==='person'&&!p.dead&&!p.down&&!p.camping&&
      !p.inside&&!p.hidden&&!p.depth,radius);
  }
  function escapeTarget(a,foe){
    const distance=foe.group==='person'?shy[a.kind]*2:sprint[a.kind];
    let dir=Math.sign(a.x-foe.x)||foe.dir||1;
    if(canLeave(a)&&edge-dir*a.x<=distance)return dir*entry;
    // Livestock and fish turn back if boxed in at the boundary.
    if(edge-dir*a.x<Math.min(60,distance*.55))dir=-dir;
    const x=clamp(a.x+dir*distance,-edge,edge);
    if(a.kind==='Frog'&&a.travel===undefined)return frogBank(a,x);
    return a.kind==='Trout'?clamp(x,-9,41):x;
  }
  function flee(w,a,foe,v,fly){
    if(a.bed)leaveBed(a);
    // Run beyond the visible valley, overriding even a short route from an older save.
    const refuge=foe?.group==='weather'?entry*foe.dir:undefined;
    if(!a.flight||refuge&&a.flight.x!==refuge){
      const person=foe.group==='person',x=refuge??escapeTarget(a,foe);
      if(a.kind==='Trout')delete a.leap;
      a.flight={x,kind:person?(foe.agent?'visitor':'villager'):foe.kind};
      // A passerby can startle a flock once without keeping it in
      // perpetual flight. Predators and wind still take priority.
      if(person)a.shyUntil=w.tick+90;
      a.startled=w.tick;a.wait=0;
    }
    const threat=a.flight.kind;
    a.action='Fleeing a '+threat.toLowerCase();
    if(a.kind==='Trout')a.alt=Math.max(-32,a.alt-2);
    else if(a.kind==='Bluebird')a.alt=102;
    else if(a.group==='monster')a.alt+=clamp(fly-a.alt,-5,5);
    else a.alt=fly?fly+12:0;
    const arrived=followRoute(w,a,a.flight.x,Math.max(17,v*(a.kind==='Fox'?2.5:2.3)));
    if(a.escaped)delete a.flight;
    else if(arrived&&threat!=='tornado'){
      delete a.flight;
      a.goal=a.x;
      // Catch breath before foraging. At night seek cover immediately.
      if(!dark(w)&&a.travel===undefined){a.action='Catching breath';a.wait=2.5}
    }
  }
  // Hop between patches on the same bank and call during short stops.
  // Keep the frog's rhythm independent of the valley's weather and raids.
  function frogNight(w,a,v){
    // In the last twenty minutes before sunrise return to the water's edge.
    // On a real-time clock keep foraging until only the short trip remains.
    const remaining=(dawn-time(w))*(w.localClock?3600*w.speed:hour);
    if(!w.timeLock&&remaining>0&&remaining<=3){
      a.wait=0;
      a.action='Returning to the reeds';
      if(walk(w,a,a.home<12?-21:53,v,0)){
        if(w.tick-(a.croak??-100)>15)a.croak=w.tick;
        a.action='Calling from the reeds';
      }
      return;
    }
    if(a.wait>0){a.move=false;return}
    a.action='Hopping';
    if(!walk(w,a,a.goal,v,0))return;
    a.seed??=(w.seed^Math.imul(a.id,1949))>>>0;
    const bank=a.home<12?-37:51;
    a.goal=bank+(a.x<bank+10?12:0)+Math.floor(rand(a)*8);
    if(w.tick>=(a.nextCall??0)){
      a.croak=w.tick;a.nextCall=w.tick+48+Math.floor(rand(a)*48);
      a.action='Calling from the reeds';a.wait=1;
    }else a.wait=.3+rand(a)*.65;
  }
  function layEgg(w,a){
    const today=day(w);
    // Use the displayed day, including when the sky is locked or synced.
    // Stagger morning visits, and let late arrivals try until nightfall.
    if(a.born||a.travel!==undefined||a.laidDay===today||
       (!w.timeLock&&!a.nesting&&time(w)<6.25+a.id%3))return false;
    const nest=nearest(w.nests,a.home,n=>!scorched(w,n.x));
    if(!nest||w.actors.some(p=>p!==a&&!p.dead&&p.nesting?.id===nest.id))return false;
    if(a.bed)leaveBed(a);
    if(a.nesting?.id!==nest.id)a.nesting={id:nest.id,work:0};
    a.action='Heading to the nest';
    if(!walk(w,a,nest.x,11,0))return true;
    a.action='Laying an egg';
    if(++a.nesting.work<24)return true;
    nest.eggs++;
    a.laidDay=today;
    delete a.nesting;
    a.goal=a.home;a.wait=0;
    a.action='Laid an egg';
    effect(w,nest,'straw',6,'Hen');
    log(w,'A hen laid an egg.','egg',nest);
    return true;
  }
  function feed(w,a,item,cooldown){
    a.feeding={item,start:w.tick};
    a.goal=a.home;a.move=false;a.wait=2.4;a.cd=cooldown;
    effect(w,a,item==='egg'?'straw':'leaf',6,'crunch');
  }
  function releaseCollectors(w,site,job,reason){
    for(const p of w.actors){
      if(p.task?.job===job&&p.task.id===site.id&&!p.task.cones)releaseTask(p,reason);
    }
  }
  function forage(w,a,v){
    const squirrel=a.kind==='Squirrel';
    const tree=nearest(w.trees,a.x,suitableSite.pick_apples,squirrel?180:92);
    const food=tree||nearest(w.crops,a.x,c=>c.growth>.54,54);
    if(!food)return false;
    a.action=tree?'Seeking apples':'Heading to the '+food.type.toLowerCase()+' patch';
    const target=tree?.windfall?windfallX(tree):food.x+(a.id%5-2)*2;
    if(!walk(w,a,target,v,4))return true;
    if(tree){
      a.action=tree.windfall?'Eating a fallen apple':'Eating an apple';
      if(tree.windfall)delete tree.windfall;
      else tree.fruit--;
      feed(w,a,'apple',(squirrel?9:14)+rand(w)*13);
      if(!suitableSite.pick_apples(tree))
        releaseCollectors(w,tree,'pick','A '+a.kind.toLowerCase()+' ate the last apple on this tree.');
    }else{
      a.action='Nibbling '+food.type.toLowerCase();
      food.growth-=.28;
      feed(w,a,'crop',22+rand(w)*24);
      if(rand(w)<.42)log(w,'A '+a.kind.toLowerCase()+' nibbled the '+food.type.toLowerCase()+' patch.','paw',a);
    }
    return true;
  }
  // Like laying, each animal gets one successful raid per village day.
  // Check the live nest on every step. A collector can still get there first.
  function stealEgg(w,a,v){
    if(a.stoleEggDay===day(w))return false;
    const nest=nearest(w.nests,a.x,n=>suitableSite.collect_eggs(n)&&!scorched(w,n.x),105);
    if(!nest)return false;
    a.action='Sneaking up to a nest';
    if(!walk(w,a,nest.x,v,0))return true;
    nest.eggs--;
    a.stoleEggDay=day(w);
    a.action='Stealing an egg';
    feed(w,a,'egg',3.8);
    const thief='A '+a.kind.toLowerCase();
    log(w,thief+' stole an egg.','egg',nest);
    if(!nest.eggs)releaseCollectors(w,nest,'gather',thief+' stole the last egg from the nest.');
    return true;
  }
  // Animals and monsters both abandon their usual pursuits until the funnel passes.
  function evadeTornado(w,a){
    const k=a.kind;
    if(a.tumble){
      const age=w.tick-a.tumble.last;
      if(age<=3/step){
        if(a.bed)leaveBed(a);
        delete a.flight;delete a.nesting;delete a.swing;
        a.resting=true;a.move=false;
        a.alt=Math.max(k==='Trout'?-32:0,a.alt-12);
        a.action=age?'Dazed after the tornado':'Caught in the tornado';
        return true;
      }
      delete a.tumble;leaveBed(a);
    }
    const wind=w.tornado&&approachingTornado(w,a.x,150,0);
    if(!wind){
      if(a.flight?.kind==='tornado'){
        if(canLeave(a)&&Math.abs(a.x)>edge)a.travel=Math.sign(a.x)*entry;
        delete a.flight;a.goal=a.home;
      }
      return false;
    }
    if(k==='Trout'){
      delete a.leap;a.alt=Math.max(-32,a.alt-2);
      a.move=false;a.action='Diving away from the tornado';
    }else{
      if(a.retreat)a.retreat=wind.dir;
      delete a.nesting;delete a.swing;
      const [v,,fly]=species[k];
      flee(w,a,wind,v,fly);
    }
    return true;
  }
  function nightRest(w,a){
    if(!nightArrival(a.kind))return a.kind!=='Frog';
    // Deer and boar sometimes sleep between meals. The feeding cooldown
    // also wakes them on a locked night. Never stop an arrival or exit.
    if(a.travel!==undefined)return false;
    if(a.bed)return a.cd>0;
    if(!a.feeding||a.wait>0||rand(w)>=.5)return false;
    a.cd=Math.max(12,a.cd);
    return true;
  }
  function wildlife(w,a) {
    // A trout carried over land stays in the osprey's talons until release.
    if(a.kind==='Trout'&&a.travel!==undefined)return flyIn(w,a);
    if(evadeTornado(w,a)){delete a.feeding;return}
    const [v,range,fly]=species[a.kind], k=a.kind;
    const night=dark(w);
    const shelter=(night&&nightRest(w,a))||((wet(w)||season(w)==='Winter'&&k==='Butterfly')&&
      ['Bluebird','Bee','Butterfly','Hen','Sheep','Squirrel'].includes(k));
    // Other arrivals can camp overnight. Departing animals keep going.
    const restHere=shelter&&(a.travel===undefined||night&&!leaving(a)&&Math.abs(a.x)<=edge);
    if(a.bed&&!restHere)leaveBed(a);
    if(k==='Frog'&&!night&&a.nextCall!==undefined){
      delete a.nextCall;delete a.croak;
      a.wait=0;a.goal=a.home;
    }
    if(k==='Trout'){
      const person=passingPerson(w,a);
      if(a.flight||person)return flee(w,a,person,v,fly);
      const leaping=w.tick-a.leap<8;
      if(night&&!leaping&&settle(w,a,v,fly))return;
      wander(w,a,v,range,'Swimming');
      const depth=-18-(a.id%3)*4;
      a.alt=a.alt<depth?Math.min(depth,a.alt+1):depth;
      if(!night&&a.cd<=0){a.cd=19+rand(w)*27;a.leap=w.tick}
      if(w.tick-a.leap<8){
        a.action='Jumping for insects';
        a.alt+=Math.sin((w.tick-a.leap)*Math.PI/8)*(-a.alt-4);
        if(w.tick-a.leap===6)effect(w,{x:a.x,alt:-11},'drop',1,'Trout');
      }
      return;
    }
    const hunter=k==='Fox';
    const foe=nearest(w.actors,a.x,b=>!b.dead&&(hostile(b)||
      (!night&&!hunter&&b.kind==='Fox'&&['Hen','Rabbit','Squirrel'].includes(k))),37)||passingPerson(w,a);
    if(a.feeding){
      if(a.wait>0&&!foe&&!a.flight&&!shelter)return;
      delete a.feeding;
    }
    if(k==='Hen'){
      if(!a.flight&&!foe&&!night&&layEgg(w,a))return;
      delete a.nesting;
    }
    if(a.flight||foe)return flee(w,a,foe,v,fly);
    if(restHere&&settle(w,a,v,fly))return;
    if(a.travel!==undefined){
      // A dawn or clock change can catch a late arrival still outside.
      if(!night&&nightArrival(k)&&Math.abs(a.x)>edge)a.travel=Math.sign(a.x)*entry;
      const outbound=leaving(a);
      a.alt=fly;
      a.action=outbound?'Leaving the valley':fly?'Flying into the valley':'Entering the valley';
      if(!followRoute(w,a,a.travel,Math.max(16,v*1.6),outbound?0:3)||outbound)return;
      delete a.travel;
      if(shelter)return;
    }
    if(Math.abs(a.x)>595&&!canLeave(a)){a.action='Returning home';walk(w,a,clamp(a.home,-520,520),v*1.9);return}
    if(k==='Frog'&&a.cd<=0){
      const insect=nearest(w.actors,a.x,b=>['Bee','Butterfly'].includes(b.kind)&&!b.hidden&&(!night||!b.bed)&&!b.dead&&b.alt<=16,8);
      if(insect){
        insect.dead=true;effect(w,insect,'pollen',2,'catch');a.action='Catching insects';a.move=false;a.cd=50;a.wait=2;return;
      }
    }
    if(k==='Frog'&&night)return frogNight(w,a,v);
    if((hunter||k==='Squirrel'||k==='Boar')&&a.cd<=0&&a.wait<=0&&stealEgg(w,a,v))return;
    if(hunter){
      const prey=nearest(w.actors,a.x,b=>!b.dead&&['Hen','Rabbit','Squirrel'].includes(b.kind),63);
      if(prey){
        a.action='Chasing a '+prey.kind.toLowerCase();
        if(pursue(w,a,prey,v*1.7,5)&&a.cd<=0) {damage(w,prey,1,a);a.cd=3.8}
        return;
      }
    }
    const altitude=a.alt;
    a.alt=fly;
    if(k==='Bee'||k==='Butterfly'||k==='Bluebird'){
      if(a.cd<=0){
        const c=nearest(w.crops,a.x,c=>c.growth>.01&&c.growth<.95,135);
        if(c){
          a.action=k==='Bluebird'?'Catching insects':'Pollinating '+c.type.toLowerCase();
          a.alt=Math.min(fly,10+Math.abs(a.x-c.x)*.55);
          if(walk(w,a,c.x,v,2)&&altitude<=12.5){
            a.goal=a.home;c.growth=Math.min(1,c.growth+.09);
            // A pollinator can ripen a crop after the gardener's turn.
            if(!growing(c))for(const p of w.actors)if(p.task?.id===c.id)checkFieldwork(w,p);
            effect(w,c,'pollen',14,k==='Bluebird'?'catch':k);a.cd=8+rand(w)*14;
          }
          return;
        }
        a.cd=3;
      }
      // Each bird climbs and glides on its own rhythm between visits.
      if(k==='Bluebird')a.alt+=62*(.5+.5*Math.sin(w.tick*.026+a.id*2.4))**2;
    }else if(a.cd<=0&&['Rabbit','Boar','Deer','Hen','Sheep','Squirrel'].includes(k)&&forage(w,a,v))return;
    wander(w,a,v,range,fly?'Fluttering':hunter?'Prowling':k==='Frog'?'Hopping':'Foraging');
  }
  // Alternate breaks per visitor. Previews can predict the destination
  // without reserving a reading spot or advancing the world's random stream.
  const strollStops=[16,...hedges].map(x=>({x}));
  function leisureTask(w,a,inCottage=a.inside){
    const turn=(a.id??w.next)+(a.completedCycles?.auto||0);
    if(turn%2===0){
      const x=inCottage?a.x:chooseBed(w,a)?.x;
      if(x!==undefined)return {job:'leisure',activity:'read',x,label:standby.sleep,work:0};
    }
    const goal=nearest(strollStops,a.x,p=>Math.abs(p.x-a.x)>=55&&!scorched(w,p.x));
    return {job:'leisure',activity:'stroll',x:goal?.x??a.x,label:'Taking a stroll',work:0};
  }

  return {wildflowers,roostHeight,soundTree,settle,evadeTornado,wildlife,leisureTask};
})();
if(typeof module!=='undefined')module.exports=GlenmossWildlife;
