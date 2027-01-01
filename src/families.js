/* Aging, households, immigration, bereavement and childhood. */
const GlenmossFamilies = (() => {
  const Work=typeof module!=='undefined'?require('./work'):GlenmossWork;
  const {catalog}=typeof module!=='undefined'?require('./catalog'):GlenmossCatalog;
  const {step,yearTicks,speed,restMax,restLoss}=Work;
  const {hour,dark,extended,daylightLeft,wet,pick,nearest,stamp,effect,roles,arrivals,safeHome,
    creature,settler,enter,walk,hostile,exhausted,exposed,scorched,nearbyFoe}=typeof module!=='undefined'?require('./core'):GlenmossCore;
  const {closeRow,remember,memory,beginStory,chapter,recoverStory}=typeof module!=='undefined'?require('./chronicle'):GlenmossChronicle;
  const {checkFieldwork,failDuty,completed,mealAvailable,responds}=typeof module!=='undefined'?require('./orders'):GlenmossOrders;
  const {enterCottage,woundStatus}=typeof module!=='undefined'?require('./survival'):GlenmossSurvival;

  const rangerRetirementAge=65;
  const given=['Willow','Sage','Ivy','Kit','Hazel','Jory','Tansy','Lark','Reed','Iris','Finch','Elm',
    'Wren','Orla','Thyme','Robin','Alder','June','Sorrel','Birch','Dove','Jasper','Rose','Cedar','May','Flint'];
  function nextName(w){
    let name;
    do{
      const index=w.family.names++;
      name=given[index%given.length]+(index<given.length?'':' '+(1+Math.floor(index/given.length)));
    }while(w.actors.some(p=>p.agent&&p.kind.toLowerCase()===name.toLowerCase()));
    return name;
  }
  function initLife(w,a,age){
    a.age=age;a.birthday=w.tick-age*yearTicks;
    a.rest=restMax;
    a.ration=false;
    a.starvationTicks=0;
    a.lifespan=72+((Math.imul(a.id,13)+w.seed%17)%17);
    a.joined=w.tick;a.generation=1;
    a.parents=[];a.kin=[];a.children=[];
  }
  const firstBabyWait=30/step;
  function initFamilies(w){
    w.family??={names:0,history:[],graves:[],nextCourt:w.tick+300,yearTicks};
    for(const key of ['marriages','births','deaths','rescues'])w.stats[key]??=0;
    w.family.chronicle??=[];w.family.archive??=[];w.family.bodies??=[];
    const oldYear=w.family.yearTicks??240,oldLives=[];
    if(!Number.isSafeInteger(oldYear)||oldYear<=0)throw Error('Invalid year length');
    for(const p of w.actors)if(p.group==='person'){
      if(p.birthday===undefined)initLife(w,p,[29,26,22,41,30,24][p.style]??28);
      else if(oldYear!==yearTicks)oldLives.push(p);
      p.rest??=restMax;
      p.ration??=false;
      p.starvationTicks??=0;
      // Older exhaustion collapses zeroed HP. Give those sleepers the
      // minimum health from first aid without restarting their deadline.
      if(exhausted(p)&&p.life<=0){
        p.life=4;p.rest=0;p.action=woundStatus(p);
      }
      if(!p.story){
        if(w.tick)recoverStory(w,p);
        else beginStory(w,p,'Founded Glenmoss as a '+p.role.toLowerCase()+', aged '+p.age+'.');
      }
      // Older saves may be paused with an over-age ranger or a ripe crop
      // still assigned to a worker.
      retireRanger(w,p);
      checkFieldwork(w,p);
    }
    for(const g of w.family.graves)if(!g.story)recoverStory(w,g);
    // Recover stories against the original birth dates first. Rebase only
    // age and year-based waits, keeping fractional years and journal dates.
    const rescale=t=>w.tick+Math.round((t-w.tick)*yearTicks/oldYear);
    for(const p of oldLives){
      p.birthday=rescale(p.birthday);
      if(p.mourning>w.tick)p.mourning=rescale(p.mourning);
      // The first baby has a fixed 30-second wait after the wedding.
      if(p.nextBaby>w.tick&&p.nextBaby!==p.married+firstBabyWait)p.nextBaby=rescale(p.nextBaby);
    }
    w.family.yearTicks=yearTicks;
    if(dark(w))archiveGraves(w);
    return w;
  }
  function vacantTrade(people){
    return arrivals.find(i=>!people.some(p=>p.style===i));
  }
  function retireRanger(w,p){
    // A visitor on guard wears the ranger's gear without holding the trade.
    if(p.agent||p.style!==3||p.age<rangerRetirementAge)return;
    // Switch to the teal civilian outfit, freeing the ranger's trade. The
    // same person keeps their family, belongings, appearance and life story.
    p.look??=p.style;p.style=7;p.role='Retired ranger';p.retiredAt=w.tick;
    delete p.route;delete p.patrolSide;delete p.pitch;
    if(['hunt','fish','patrol','watch'].includes(p.task?.job))p.task=null;
    if(!p.task&&!p.down&&!p.inside&&!p.fear){
      p.wait=0;p.move=false;p.action='Retired from patrol';
    }
    memory(w,p,'Retired from ranger duty at age '+p.age+'.','shield');
    remember(w,p.kind+' retired as the village ranger at age '+p.age+'.',p,'shield');
  }
  function related(a,b){
    // Compare identities, never names or trades. Preserve four generations of
    // ancestry including deceased relatives without retaining whole actors.
    const ids=new Set([a.id,...a.kin.flat()]);
    return ids.has(b.id)||b.kin.some(level=>level.some(id=>ids.has(id)));
  }
  function memorial(w,p,people,cause='old age'){
    closeRow(w,p,'died');
    const mate=people.find(q=>q.id===p.spouse);
    for(const q of people){
      if(q===p||q.dead||q.group!=='person')continue;
      const bond=q===mate?'spouse':q.parents.some(r=>r.id===p.id)?'parent':
        q.children.some(r=>r.id===p.id)?'child':p.parents.some(r=>q.parents.some(k=>k.id===r.id))?'sibling':null;
      if(bond)memory(w,q,'Lost their '+bond+' '+p.kind+' to '+cause+'.','memorial');
    }
    if(mate){
      delete mate.spouse;delete mate.married;
      mate.widowed=p.kind;mate.mourning=w.tick+2*yearTicks;
    }
    if(w.court?.pair.includes(p.id))delete w.court;
    if(w.family.match?.pair.includes(p.id))delete w.family.match;
    p.dead=true;p.deathTick=w.tick;p.deathCause=cause;w.stats.deaths++;
    memory(w,p,'Died of '+cause+' at '+p.age+'.','memorial');
    const record={id:p.id,name:p.kind,age:p.age,role:p.role,story:p.story,...stamp(w),cause};
    if(!p.inside&&!p.depth){
      // A body is scenery, never a worker, target or patient. Keep the death
      // date and appearance even if the body isn't found for several days.
      Object.assign(record,{x:p.x,dir:p.dir,style:p.style,look:p.look??p.style});
      if(p.agent)record.agent=true;
      w.family.bodies.unshift(record);
    }else bury(w,record);
    remember(w,p.kind+' died of '+cause+' at age '+p.age+'.',record,'memorial');
  }
  function bury(w,record){
    const graves=w.family.graves;
    const x=[-448,-433,-418,-403,-388,-373].find(x=>!graves.some(g=>g.x===x))??-358;
    Object.assign(record,{x,pending:true});
    graves.unshift(record);
    archiveGraves(w);
  }
  function discoverBodies(w){
    const bodies=w.family.bodies;
    for(let i=bodies.length-1;i>=0;i--){
      const body=bodies[i];
      if(w.tick===body.t)continue;
      const finder=nearest(w.actors,body.x,a=>a.group==='person'&&a.age>=2&&!a.down&&exposed(a),28);
      if(!finder)continue;
      bodies.splice(i,1);
      const text='Found '+body.name+'’s body.';
      memory(w,finder,text,'memorial');
      remember(w,finder.kind+' found '+body.name+'’s body.',body,'memorial');
      effect(w,body,'farewell',12);
      body.foundAt=w.tick;
      bury(w,body);
    }
  }
  function archiveGraves(w){
    const {graves,archive}=w.family;
    for(let i=graves.length-1;i>=3;i--){
      // In a very long night the cemetery can fill many times over. Save
      // the biographies as usual and remember everyone together at dawn.
      if(graves[i].pending){
        if(!dark(w))continue;
        w.family.sharedLosses=(w.family.sharedLosses||0)+1;
        delete graves[i].pending;
      }
      const [g]=graves.splice(i,1);
      archive.unshift(g);
      archive.length=Math.min(32,archive.length);
    }
  }
  const funeralWalk=f=>f.shared?'Going to the village memorial':'Going to '+f.name+'’s funeral';
  const funeralQuiet=70,funeralGather=380;
  function clearProcession(w,a,g){
    return !w.actors.some(m=>hostile(m)&&m.x>Math.min(g.x,a.x)-56&&m.x<Math.max(g.x,a.x)+56);
  }
  const unsafeService=(w,g)=>w.houses.some(h=>h.fire)||scorched(w,g.x)||
    w.actors.some(m=>hostile(m)&&Math.abs(m.x-g.x)<105);
  // A visitor may be the only mourner, so a safe pending grave is enough
  // to start a service even before the first procession has formed.
  function funeralIssue(w,a,g){
    if(!g)return 'No funeral is pending.';
    if(dark(w))return 'Funerals take place only in daylight.';
    if(w.court)return 'The village is holding a wedding.';
    if(unsafeService(w,g))return 'The funeral is suspended because of fire or danger near the grave.';
    if(!clearProcession(w,a,g))return 'A monster is blocking the route to the grave.';
  }
  function pauseFuneral(w){
    if(!w.funeral)return;
    // Keep the grave pending. Clear poses immediately, even when the local
    // clock changes at dusk while the simulation is paused.
    for(const p of w.actors)if(w.funeral.spots.includes(p.id)&&(p.vigil||p.activityCode==='procession')){
      delete p.vigil;delete p.activityCode;
      p.move=false;p.action='Leaving the graveside';
    }
    delete w.funeral;
  }
  function funeral(w){
    if(dark(w)){pauseFuneral(w);return}
    // Deaths can come in quick succession. Keep the oldest unheld service first.
    const g=w.family.graves.findLast(g=>g.pending);
    if(!g||w.tick<(g.foundAt??g.t)+12||w.court)return;
    if(unsafeService(w,g)){delete w.funeral;return}
    const exposedVillage=!w.houses.some(safeHome);
    const eligible=w.actors.filter(a=>a.group==='person'&&responds(a,'attend_funeral')&&!a.dead&&!a.down&&!a.depth&&
      !a.fear&&a.age>=2&&a.travel===undefined&&!a.cargo&&!nearbyFoe(w,a)&&
      (a.agent||!a.napping&&a.rest>restMax*.2&&a.hunger<70)&&
      !(exposedVillage&&['build','repair'].includes(a.task?.job))&&
      !['mine','collect','rescue','douse'].includes(a.task?.job)&&
      clearProcession(w,a,g));
    if(!eligible.length){delete w.funeral;return}
    const f=w.funeral??={id:g.id,x:g.x,name:g.name,start:w.tick,spots:[],quiet:0};
    if(w.family.sharedLosses&&!f.shared){
      f.shared=w.family.graves.filter(b=>b.pending&&(b.foundAt??b.t)+12<=w.tick).map(b=>b.id);
      f.name=(w.family.sharedLosses+f.shared.length)+' villagers';
    }
    // Keep places stable while people arrive from opposite ends of the valley.
    f.spots=f.spots.map(id=>eligible.some(p=>p.id===id)?id:null);
    for(const p of eligible)if(!f.spots.includes(p.id)){
      const empty=f.spots.indexOf(null);
      f.spots[empty<0?f.spots.length:empty]=p.id;
    }
    const present=eligible.filter(p=>p.vigil===g.id);
    if(!present.length){f.quiet=0;return}
    // Only residents can hold the procession. A visitor may join in progress.
    if(eligible.every(p=>p.agent||p.vigil===g.id)||w.tick-f.start>funeralGather)f.quiet++;
    if(f.quiet<funeralQuiet)return;
    delete w.funeral;
    if(f.shared)delete w.family.sharedLosses;
    for(const b of w.family.graves)if(b===g||f.shared?.includes(b.id)){
      delete b.pending;b.flowers=true;
    }
    for(const p of present){
      memory(w,p,'Mourned '+f.name+' at the graveside.','memorial');
      completed(w,p,'attend_funeral');
    }
    // Include visitors still travelling, hauling goods or taking shelter.
    // This service ends their order even if another grave is pending.
    for(const p of w.actors)if(!p.dead&&p.order?.duty==='attend_funeral')
      failDuty(p,catalog.attend_funeral.depleted);
    const text='The village gathered to mourn '+f.name+'.';
    remember(w,text,g,'memorial');
    chapter(w,'Farewell to '+f.name,present.map(p=>p.kind).join(', ')+' · At the graveside','memorial',g);
    archiveGraves(w);
  }
  function attendFuneral(w,a){
    const f=w.funeral,i=f.spots.indexOf(a.id);
    if(i<0)return false;
    const side=i%2?1:-1,x=f.x+side*(16+16*Math.floor(i/2));
    a.task=a.agent?{job:'funeral',x,label:funeralWalk(f)}:null;a.wait=0;
    if(walk(w,a,x,speed.procession,1)){
      a.dir=-side;a.vigil=f.id;
      a.action='Mourning '+f.name;
    }else{
      a.activityCode='procession';
      a.action=funeralWalk(f);
    }
    return true;
  }
  function newBaby(w,a,b,h){
    const child=settler(w,h.x,6+w.stats.births%2);
    initLife(w,child,0);
    child.kind=nextName(w);child.role='Baby';child.look=a.look??a.style;
    child.generation=1+Math.max(a.generation,b.generation);
    child.parents=[a,b].map(p=>({id:p.id,name:p.kind}));
    beginStory(w,child,'Born to '+a.kind+' and '+b.kind+' in cottage '+(h.style+1)+'.');
    child.kin=[[a.id,b.id]];
    for(let i=0;i<3;i++){
      const level=[...new Set([...(a.kin[i]||[]),...(b.kin[i]||[])])];
      if(!level.length)break;
      child.kin.push(level);
    }
    child.inside=true;child.nursery=h.id;child.action='Sleeping in cottage '+(h.style+1);
    for(const p of [a,b]){
      p.children.push({id:child.id,name:child.kind});
      memory(w,p,'Welcomed '+child.kind+' with '+(p===a?b:a).kind+'.');
      p.nextBaby=w.tick+9*yearTicks;
      p.home=h.id;
    }
    w.food-=3;w.stats.births++;
    if(w.stats.births===1)chapter(w,'The first valley birth',child.kind+' was born to '+a.kind+' and '+b.kind+'.','heart',h);
    remember(w,a.kind+' and '+b.kind+' welcomed '+child.kind+' in cottage '+(h.style+1)+'.',h);
    effect(w,h,'heart',56,'baby');
  }
  function courtship(w,people,homes){
    const available=p=>!p.down&&!p.fear&&!p.depth&&!p.cargo&&p.travel===undefined&&
      !['mine','douse','collect','rescue'].includes(p.task?.job);
    const f=w.family;
    if(!w.court&&w.tick<f.nextCourt)return;
    const safe=(!dark(w)||extended(w))&&w.weather!=='Storm'&&homes.length&&!w.houses.some(h=>h.fire);
    if(w.court){
      const c=w.court,[a,b]=c.pair.map(id=>people.find(p=>p.id===id));
      if(!safe||!a||!b||!available(a)||!available(b)||w.tick>=c.until||!homes.some(h=>h.id===c.home)){
        delete w.court;f.nextCourt=w.tick+90;return;
      }
      if(c.wed){
        if(w.tick>=c.wed+55)delete w.court;
      }else if(Math.abs(a.x-c.x+8)<=2&&Math.abs(b.x-c.x-8)<=2){
        c.wed=w.tick;
        for(const [p,q] of [[a,b],[b,a]]){
          memory(w,p,'Married '+q.kind+' at cottage '+(homes.find(h=>h.id===c.home).style+1)+'.');
          p.spouse=q.id;p.married=w.tick;p.home=c.home;p.nextBaby=w.tick+firstBabyWait;
          delete p.widowed;delete p.mourning;
          effect(w,p,'heart',29);
        }
        delete f.match;w.stats.marriages++;f.nextCourt=w.tick+700;
        if(w.stats.marriages===1)chapter(w,'The first wedding',a.kind+' and '+b.kind+' exchanged vows.','heart',c);
        remember(w,a.kind+' and '+b.kind+' married at cottage '+(homes.find(h=>h.id===c.home).style+1)+'.',c);
      }
      return;
    }
    if(!f.match){
      const singles=people.filter(p=>p.age>=18&&!p.spouse&&!(p.mourning>w.tick)&&
        p.travel===undefined&&w.tick-p.joined>=300);
      let score=Infinity;
      for(const a of singles)for(const b of singles){
        const gap=Math.abs(a.age-b.age);
        if(b.id<=a.id||gap>16||related(a,b))continue;
        const cost=gap+Math.abs(a.x-b.x)/80;
        if(cost<score){
          f.match={pair:[a.id,b.id],since:w.tick};score=cost;
        }
      }
      if(f.match){
        const [a,b]=f.match.pair.map(id=>people.find(p=>p.id===id));
        remember(w,a.kind+' and '+b.kind+' began courting.',a);
      }
      return;
    }
    const [a,b]=f.match.pair.map(id=>people.find(p=>p.id===id));
    if(!a||!b){delete f.match;return}
    if(w.wood&&w.houses.some(h=>h.build===9&&h.burnedAt===undefined))return;
    if(!safe||(!dark(w)&&daylightLeft(w)<1.1*hour)||w.tick-f.match.since<270||!available(a)||!available(b))return;
    // A couple cannot nap or eat while walking to the ceremony or waiting
    // for each other. Keep the match and try again after a break.
    const weddingTicks=42/step;
    if([a,b].some(p=>p.napping||p.rest<=weddingTicks*restLoss||
      p.task?.job==='eat'||Work.hungerAfter(p.hunger,weddingTicks)>=100))return;
    const h=nearest(homes,(a.x+b.x)/2);
    if(w.actors.some(m=>hostile(m)&&Math.abs(m.x-h.x)<112))return;
    w.court={pair:[a.id,b.id],home:h.id,x:h.x+5,until:w.tick+weddingTicks};
  }
  function attendWedding(w,a){
    const c=w.court,i=c?.pair.indexOf(a.id)??-1;
    if(i<0||a.cargo||a.depth||a.task?.job==='douse')return false;
    const mate=w.actors.find(p=>p.id===c.pair[1-i]);
    if(!mate)return false;
    a.task=null;a.wait=0;
    const side=i===0?1:-1;
    if(walk(w,a,c.x-side*8,23,2)){
      a.dir=side;
      a.action=(c.wed?'Celebrating with ':'Waiting for ')+mate.kind;
      if(c.wed&&(w.tick-c.wed)%20===12)effect(w,a,'heart',27);
    }else a.action='Going to marry '+mate.kind;
    return true;
  }
  // Birthdays follow simulation time, even during a locked day or a visit.
  function advanceAges(w,people){
    for(const p of people){
      const age=Math.floor((w.tick-p.birthday)/yearTicks);
      if(age===p.age)continue;
      const was=p.age;p.age=age;
      if(age>=p.lifespan){memorial(w,p,people);continue}
      if(age===60){
        memory(w,p,'Celebrated their 60th birthday.','leaf');
        remember(w,p.kind+' celebrated a 60th birthday.',p,'leaf');
      }
      if(p.agent)continue;
      if(was<18&&age>=18){
        p.style=vacantTrade(people.filter(q=>!q.dead&&!q.agent));p.role=roles[p.style];
        p.joined=w.tick;delete p.nursery;
        memory(w,p,'Became a '+p.role.toLowerCase()+' at 18.','leaf');
        remember(w,p.kind+' turned 18 and became a '+p.role.toLowerCase()+'.',p,'leaf');
        effect(w,p,'heart',25);
      }else if(age===2)p.role='Child';
      else if(age===13)p.role='Teen';
    }
  }
  function generations(w){
    const people=w.actors.filter(a=>a.group==='person'&&!a.dead);
    advanceAges(w,people);
    // Only permanent residents hold trades, marry or occupy family slots.
    const living=people.filter(p=>!p.dead&&!p.agent),homes=w.houses.filter(safeHome);
    for(const p of living)retireRanger(w,p);
    if(w.stats.deaths||living.some(p=>p.retiredAt!==undefined)){
      // An experienced villager takes up an essential trade if it falls vacant.
      const trade=vacantTrade(living);
      if([0,1,3].includes(trade)){
        const helper=living.find(p=>p.age>=18&&(trade!==3||p.age<rangerRetirementAge)&&
          [2,4,5].includes(p.style)&&!p.depth&&!p.cargo&&
          !p.down&&!p.fear&&p.travel===undefined&&!['mine','douse','collect','rescue'].includes(p.task?.job));
        if(helper){
          helper.look??=helper.style;helper.style=trade;helper.role=roles[trade];helper.task=null;helper.wait=0;
          memory(w,helper,'Took over as the village '+helper.role.toLowerCase()+'.','home');
          remember(w,helper.kind+' took over as the village '+helper.role.toLowerCase()+'.',helper,'home');
        }
      }
    }
    if(!w.funeral)courtship(w,living,homes);
    // A nursery can share its parents' cottage, but a sixth villager needs
    // four sound homes. Newborns first appear indoors, never in open fields.
    const room=homes.length>=4?6:Math.min(5,3+homes.length);
    if(!homes.length||living.length>=room||w.food<6||w.weather==='Storm')return;
    for(const a of living){
      if(!a.spouse||a.spouse<a.id||w.tick<a.nextBaby||a.children.length>=2||a.down)continue;
      const b=living.find(p=>p.id===a.spouse);
      if(!b||b.down||b.children.length>=2||w.tick<b.nextBaby||Math.max(a.age,b.age)>54)continue;
      const h=homes.find(h=>h.id===a.home)||nearest(homes,a.x);
      newBaby(w,a,b,h);break;
    }
  }
  function childhood(w,a,home){
    const house=w.houses.find(h=>h.id===a.nursery&&safeHome(h))||home;
    if(house)a.nursery=house.id;
    const meal=a.hunger>60&&mealAvailable(w);
    if(meal&&!house){
      a.action='Going to the mill for supper';
      if(walk(w,a,220,19,3)){w.food--;Work.eat(a);a.action='Eating supper'}
      return;
    }
    if(house&&(a.age<2||dark(w)||wet(w)||meal)){
      a.action='Going home';
      if(enterCottage(w,a,house,19,a.age<2||dark(w))){
        if(a.age<2)a.action='Sleeping in cottage '+(house.style+1);
        else if(meal)a.action='Eating at home';
      }
      return;
    }
    const canVisit=p=>a.parents.some(q=>p.id===q.id)&&!p.dead&&!p.depth&&!p.down&&!p.inside;
    // Keep following the same parent when both walk past one another.
    const parent=w.actors.find(p=>p.id===a.companion&&canVisit(p)&&Math.abs(p.x-a.x)<145)||
      nearest(w.actors,a.x,canVisit,145);
    const center=house?.x??parent?.x??0;
    const visit=parent&&Math.abs(parent.x-center)<125&&(a.age>=13||Math.floor(w.tick/130+a.id)%2);
    if(visit)a.companion=parent.id;
    else delete a.companion;
    const goal=visit?parent.x-parent.dir*13:center+Math.sin(Math.floor(w.tick/72)+a.id)*42;
    // Follow a moving parent in stride. At a stop, give them room to shift
    // their feet without switching between a walk and a lesson every tick.
    const arrived=walk(w,a,goal,a.age<2?10:a.age<13?16:20,visit?(parent.move?0:a.move?3:10):5);
    if(visit&&parent.move){
      a.action='Following '+parent.kind;
      return;
    }
    a.action=visit?(arrived?(a.age>=13?'Learning from ':'Playing with '):'Following ')+parent.kind:
      arrived?'Picking wildflowers':'Exploring near home';
    if(arrived&&visit&&a.age>=13&&!a.mentor){
      a.mentor=parent.id;
      memory(w,a,'Began learning from '+parent.kind+', the village '+parent.role.toLowerCase()+'.','leaf');
      memory(w,parent,'Began teaching '+a.kind+' the work of a '+parent.role.toLowerCase()+'.','leaf');
    }
    if(arrived&&!visit){
      a.activityCode='wildflowers';
      if(w.tick%100===0)effect(w,a,'pollen',10);
    }
  }
  function immigrant(w,kind,home){
    const side=kind==='Trout'?pick(w,[-1,1]):Math.sign(home)||1;
    const a=enter(w,creature(w,kind,home),side,home);
    if(a.group==='animal')a.travel=home;
    if(kind==='Trout'){a.alt=97;a.action='Carried by an osprey'}
    return a;
  }

  return {nextName,initLife,initFamilies,vacantTrade,memorial,discoverBodies,archiveGraves,
    funeralQuiet,funeralGather,clearProcession,funeralIssue,pauseFuneral,funeral,attendFuneral,attendWedding,
    generations,childhood,immigrant};
})();
if(typeof module!=='undefined')module.exports=GlenmossFamilies;
