/* Monster encounters, patrols, targeting and crossbow physics. */
const GlenmossCombat = (() => {
  const Work=typeof module!=='undefined'?require('./work'):GlenmossWork;
  const {step,restMax}=Work;
  const {edge,clamp,pick,rand,nearest,ground,effect,standing,species,creature,enter,walk,pursue,
    hostile,crossbowRange,boltSpeed,exhausted,exposed,leaveBed}=typeof module!=='undefined'?require('./core'):GlenmossCore;
  const {log,tally,memory,recordResponse}=typeof module!=='undefined'?require('./chronicle'):GlenmossChronicle;
  const {failDuty,completed}=typeof module!=='undefined'?require('./orders'):GlenmossOrders;
  const {woundStatus,knockDown}=typeof module!=='undefined'?require('./survival'):GlenmossSurvival;
  const {collapse}=typeof module!=='undefined'?require('./construction'):GlenmossConstruction;

  function scheduleRaid(w){
    w.nextAttack=w.tick+125+Math.floor(rand(w)*65);
  }
  function raid(w,kind,side){
    const a=enter(w,creature(w,kind,side*440),side,0);
    a.raid=true;
    a.life=kind==='Stone brute'?monsterMaxLife:kind==='Dire wolf'?7:5;
    a.cd=.8;
    w.stats.visitors++;
    log(w,'A '+kind.toLowerCase()+' is approaching from the '+(side<0?'west.':'east.'),'shield',a);
    scheduleRaid(w);
    return a;
  }
  const boltDamage=2,guardReload=1.35,retreatTicks=30/step,monsterMaxLife=8;
  // A retreat can end again on the very next move. Settle every pursuit at
  // the actual hit, while the kill itself belongs only to the attacker.
  function finishIntercept(w,foe,outcome){
    for(const p of w.actors)if(!p.dead&&p.order?.duty==='guard'&&p.order.monsterId===foe.id){
      p.order.targetOutcome=outcome;
      completed(w,p,'guard');
    }
  }
  function feedMonster(w,a){
    if(a?.group!=='monster'||a.dead||a.life>=monsterMaxLife)return;
    a.life=Math.min(monsterMaxLife,a.life+1);
    effect(w,a,'heart',monsterHeights[a.kind]+4);
    if(a.retreat&&a.life>boltDamage)endRetreat(a);
  }
  function damage(w,a,hit,attacker,shot){
    const stray=shot&&shot.id!==a.id;
    if(stray){
      const bolt=attacker.kind+'’s bolt';
      if(a.group==='monster')log(w,'A '+a.kind.toLowerCase()+' intercepted '+bolt+'.','shield',a);
      else{
        const victim=a.group==='person'?a.kind:'a '+a.kind.toLowerCase();
        const verb=a.group==='animal'&&hit>=a.life?' killed ':' hit ';
        log(w,'Friendly fire · '+bolt+verb+victim+'.',a.group==='animal'?'paw':'shield',a);
      }
    }
    if(a.group==='person')tally(w,a).hpLost+=Math.min(hit,a.life);
    a.life-=hit;a.hurt=w.tick;effect(w,a,'hit',a.group==='animal'?5:12,a.group==='person'?'hurt':a.kind);
    // A monster can strike after the visitor's turn, before the escape
    // routine has had a chance to see it.
    if(attacker.group==='monster'&&a.order?.duty==='eat_supper'){
      failDuty(a,'Cannot eat supper while under attack by a '+attacker.kind+'.');
      a.action='Under attack';
    }
    if(a.life>0){
      if(exhausted(a)){
        // A blow interrupts sleep, but never resets the rescue deadline.
        a.rest=0;a.action=woundStatus(a);
      }
      if(a.group==='person'&&attacker.group==='person'&&a!==attacker){
        // Clear the line of fire. Run away from the shot unless that would
        // send the victim into a monster or pin them against the valley edge.
        // Someone struck at point-blank range can duck behind the shooter.
        const away=Math.sign(a.x-(shot?.x??attacker.x))||a.dir;
        const room=dir=>{
          let d=Math.min(120,edge-dir*a.x);
          for(const m of w.actors)if(hostile(m)&&(m.x-a.x)*dir>0)
            d=Math.min(d,Math.max(0,Math.abs(m.x-a.x)-24));
          return d;
        };
        const dir=room(away)>=room(-away)?away:-away;
        if(a.bed)leaveBed(a);
        if(a.task?.job!=='collect')a.task=null;
        delete a.activityCode;
        a.fear={friendly:true,shooter:attacker.kind,since:w.tick,until:w.tick+30,goal:a.x+dir*room(dir)};
        a.wait=0;a.action='Fleeing friendly fire';
      }
      if(a.group==='monster'){
        // Remember the source of the actual hit, including intercepted shots.
        recordResponse(w,a,attacker,'hit');
        if(!attacker.dead&&attacker.id!==a.id)a.attacker=attacker.id;
        delete a.prey;delete a.lastHouse;delete a.patrol;
        a.wait=0;
        if(a.life<=boltDamage&&!a.retreat){
          a.retreat=Math.sign(a.x-(shot?.x??attacker.x))||-a.dir;
          delete a.warned;delete a.swing;
          a.action='Retreating '+(a.retreat<0?'west':'east');
          finishIntercept(w,a,'retreated');
          log(w,'A wounded '+a.kind.toLowerCase()+' is retreating '+(a.retreat<0?'west.':'east.'),'shield',a);
        }
      }
      return;
    }
    if(a.group==='person'){
      knockDown(w,a,'wounds');
      const weather=attacker.group==='weather';
      a.struckBy=shot?attacker.kind+'’s bolt':weather?'a '+attacker.kind:attacker.kind;
      if(attacker.group==='monster')a.woundedBy=attacker.id;
      memory(w,a,'Struck down by '+(shot?attacker.kind+'’s bolt':'a '+attacker.kind.toLowerCase())+'.','shield');
      if(!stray)log(w,(weather?'The ':'')+attacker.kind+' struck down '+a.kind+'.',weather?'sky':'shield',a);
      return;
    }
    a.dead=true;
    feedMonster(w,attacker);
    if(a.group==='monster'){
      recordResponse(w,a,attacker,'killed');
      finishIntercept(w,a,'killed');
      if(attacker.story){
        attacker.story.kills++;
        if(attacker.story.kills===1||attacker.story.kills%5===0)
          memory(w,attacker,'Defeated a '+a.kind.toLowerCase()+' · Victory '+attacker.story.kills+'.','shield');
      }
      log(w,attacker.kind+' defeated a '+a.kind.toLowerCase()+'.','shield',a);
      effect(w,a,'poof',9);
    }else if(stray||(shot&&(attacker.down||attacker.dead))){
      // An accidental kill must not turn into a hunt or interrupt the defense.
      w.stats.losses++;
      effect(w,a,'poof',5);
    }else if(attacker.group==='person'&&a.kind==='Fox'){
      log(w,attacker.kind+' shot a fox to protect the flock.','shield',a);
      effect(w,a,'poof',5);
    }else if(attacker.group==='person'){
      const amount=a.kind==='Rabbit'?2:4;
      w.stats.hunts++;
      w.nextHunt=w.tick+400+Math.floor(rand(w)*170);
      attacker.task={job:'collect',x:a.x,amount,label:'Gathering meat'};
      attacker.wait=0;
      log(w,attacker.kind+' hunted a '+a.kind.toLowerCase()+' for meat.','paw',a);
    }else{
      w.stats.losses++;
      log(w,'A '+attacker.kind.toLowerCase()+' killed a '+a.kind.toLowerCase()+'.','paw',a);
      effect(w,a,'poof',7);
    }
  }
  const monsterHeights={'Stone brute':29,'Moss blob':21,Sporeling:24,Nightwing:19,
    'Marsh wisp':21,'Thorn imp':26,'Dire wolf':19,'Hollow shade':26};
  const aimHeight=a=>ground(a.x)-a.alt-(monsterHeights[a.kind]||10)/2;
  function boltAngle(a,target,endY){
    const dx=target.x-a.x,dy=endY-(ground(a.x)-11);
    const distance=Math.hypot(dx,dy);
    const rise=.9*Math.min(1,(distance/crossbowRange)**2);
    const pitch=Math.atan2(dy-4*rise,Math.max(6,Math.abs(dx)));
    return {distance,rise,pitch};
  }
  function sightBolt(w,a,target,endY){
    const {distance,rise,pitch}=boltAngle(a,target,endY);
    const offset=Math.min(19,distance*.6);
    const ticks=Math.max(2,Math.ceil((distance-offset)/boltSpeed));
    const x=a.x+a.dir*offset*Math.cos(pitch),y=ground(a.x)-11+offset*Math.sin(pitch);
    const shot={owner:a.id,shooter:a.kind,id:target.id,x,y,born:w.tick,hit:w.tick+ticks,rise,
      endX:target.x,endY,rangeLeft:Math.max(0,crossbowRange-Math.hypot(target.x-x,endY-y))};
    // Include the loaded rail, then trace the same curved segments as a live
    // bolt. Only check up to the target. Nothing reserves a clear path.
    const rail=firstContact(w,shot,{x:a.x,y:ground(a.x)-11},shot,w.tick,a.dir);
    let first=rail;
    for(let t=w.tick;!first&&t<shot.hit;t++)first=boltStep(w,shot,t).contact;
    if(first&&first.actor!==target&&first.actor.group!=='monster')return;
    return {shot,rail,pitch};
  }
  function aimCrossbow(w,a,target,pace,ready){
    const dx=target.x-a.x,defending=target.group==='monster';
    if(defending){
      a.activityCode='defend';
      recordResponse(w,target,a);
    }
    a.dir=Math.sign(dx)||a.dir;
    // Measure range before walk() clamps its destination at the valley edge.
    // When a moving target slips out of range, close the gap before stopping.
    if(Math.abs(dx)>crossbowRange||a.closingOn===target.id&&Math.abs(dx)>crossbowRange-16&&
        !(ready&&a.cd<=0)){
      a.closingOn=target.id;
      walk(w,a,target.x,pace,0);
      if(defending)a.action='Running into range';
      return false;
    }
    delete a.closingOn;
    a.move=false;a.goal=target.x;
    a.action=defending?'Defending the village':'Aiming at a '+target.kind.toLowerCase();
    if(ready&&a.cd<=0){
      // Aim at the centre first. Try higher and lower on the same body
      // before moving past a bystander. Keep the bolt loaded while moving.
      const centre=aimHeight(target),height=monsterHeights[target.kind]||bodies[target.kind][1];
      const aim=sightBolt(w,a,target,centre)||sightBolt(w,a,target,centre-height*.28)||
        sightBolt(w,a,target,centre+height*.25);
      if(!aim){
        walk(w,a,target.x,pace,0);
        if(!defending)a.activityCode='reposition';
        a.action='Seeking a clear shot';
        return false;
      }
      // Freeze the aim on release. A moving target can dodge a real bolt,
      // and people and animals can still cross in front of it.
      a.pitch=aim.pitch;
      if(aim.rail)strikeBolt(w,aim.shot,aim.rail,a);
      else w.arrows.push(aim.shot);
      a.shot=a.swing=w.tick;
      a.cd=defending?guardReload:1.65;
    }else a.pitch=boltAngle(a,target,aimHeight(target)).pitch;
    return true;
  }
  function boltPose(shot,target,tick){
    const f=clamp((tick-shot.born)/(shot.hit-shot.born),0,1);
    // Older saves reference a target without a recorded aim point.
    const dx=(shot.endX??target.x)-shot.x,dy=(shot.endY??aimHeight(target))-shot.y;
    const bend=4*(shot.rise??.9);
    const angle=Math.atan2(dy+bend*(2*f-1),dx);
    const extra=clamp((tick-shot.hit)*boltSpeed,0,shot.rangeLeft||0);
    return {x:shot.x+dx*f+extra*Math.cos(angle),y:shot.y+dy*f-bend*f*(1-f)+extra*Math.sin(angle),angle};
  }
  // Use the same altitude, hops and roosting pose for collision and drawing.
  function actorY(a,t,position){
    if(a.depth>0)return Math.round(position?.depth??a.depth);
    const k=a.kind,y=(k==='Trout'?0:ground(position?.x??a.x))-(position?.alt??a.alt);
    if(a.resting||a.group==='person')return Math.round(y);
    const steps=position?.steps??a.steps??0;
    const hop=a.move?Math.abs(Math.sin(Math.PI*steps))*(k==='Rabbit'||k==='Frog'||k==='Moss blob'?4:1):0;
    return Math.round(y-hop-(a.alt?Math.sin(t*2+a.id)*2:0));
  }
  // The painter and the listener follow the same sign. Give a fresh hit
  // priority, then rotate every two playback seconds even at 10× speed.
  function villagerSignal(a,t=0,speed=1){
    const hurt=a.life<10,hungry=a.hunger>=60;
    const tired=!a.camping&&Work.unassistedRest(a)<=restMax/4;
    const count=hurt+hungry+tired;
    if(!count&&!a.down)return;
    const clock=t/speed+a.id*.73;
    const hitAge=a.hurt===undefined?Infinity:(t-a.hurt*step)/speed;
    let kind;
    if(a.down){
      // The treatment heart replaces the injury sign. A collapsed
      // villager's bowl or Z still shows why they need help.
      kind=a.downCause;
      if(!kind&&a.tendedAt===undefined)kind='hurt';
    }else{
      const turn=Math.floor(clock/2)%count;
      if(hurt&&(hitAge<1.5||turn===0))kind='hurt';
      else if(hungry&&turn===Number(hurt))kind='hunger';
      else kind='exhaustion';
    }
    if(kind)return {kind,clock,hitAge};
  }
  // Body width and height in world pixels, excluding wings, antlers and tails.
  const bodies={
    Rabbit:[9,7],Deer:[19,16],Hen:[9,8],Sheep:[12,9],Fox:[11,7],Squirrel:[7,7],
    Boar:[12,7],Frog:[6,5],Bluebird:[8,5],Butterfly:[6,4],Bee:[5,4],Trout:[10,5]
  };
  const monsterWidths={'Stone brute':22,'Moss blob':23,Sporeling:16,Nightwing:12,
    'Marsh wisp':12,'Thorn imp':15,'Dire wolf':23,'Hollow shade':15};
  function firstContact(w,shot,from,to,tick,launchDir=0){
    const dx=to.x-from.x,dy=to.y-from.y;
    let first=null;
    for(const a of w.actors){
      if(a.id===shot.owner||a.dead||a.inside||a.hidden||a.depth>0||a.down)continue;
      if(launchDir&&(a.x-from.x)*launchDir<=0&&a.id!==shot.id)continue;
      if(a.kind==='Trout'&&a.alt<0)continue;
      if(a.x<Math.min(from.x,to.x)-12||a.x>Math.max(from.x,to.x)+12)continue;
      let width,height;
      if(a.group==='person'){
        width=a.age<18?9:10;
        height=a.age<2?11:a.age<13?16:a.age<18?19:21;
        if(a.fear&&!a.move)height-=3;
      }else if(a.group==='monster'){
        width=monsterWidths[a.kind];height=monsterHeights[a.kind];
      }else{
        [width,height]=bodies[a.kind];
        if(a.resting)height=Math.min(height,a.kind==='Deer'?12:6);
        if(a.born){width*=.72;height*=.72}
      }
      const bottom=actorY(a,tick*step);
      // Clip the entire tip movement against each body, including vertical
      // shots. The smallest entry fraction wins regardless of actor order.
      const x=a.x-from.x,y=bottom-from.y,r=width/2;
      if((!dx&&Math.abs(x)>r)||(!dy&&(y<0||y>height)))continue;
      const left=dx?(x-r)/dx:0,right=dx?(x+r)/dx:1;
      const top=dy?(y-height)/dy:0,base=dy?y/dy:1;
      const enter=Math.max(0,Math.min(left,right),Math.min(top,base));
      const exit=Math.min(1,Math.max(left,right),Math.max(top,base));
      if(enter<=exit&&(!first||enter<first.f||enter===first.f&&a.id<first.actor.id)){
        first={actor:a,f:enter,x:from.x+enter*dx,y:from.y+enter*dy};
      }
    }
    return first;
  }
  function boltStep(w,shot,tick){
    const target=shot.endX===undefined?w.actors.find(a=>a.id===shot.id):null;
    if(!target&&shot.endX===undefined)return null;
    const from=boltPose(shot,target,tick),to=boltPose(shot,target,tick+1);
    // Stop a low miss on the hillside before testing anything beyond it.
    let grounded=false;
    if(tick>=shot.hit){
      const steps=Math.ceil(Math.hypot(to.x-from.x,to.y-from.y));
      for(let i=1;i<=steps;i++){
        const x=from.x+(to.x-from.x)*i/steps,y=from.y+(to.y-from.y)*i/steps;
        if(y>=ground(x)){to.x=x;to.y=y;grounded=true;break}
      }
    }
    return {from,to,grounded,contact:firstContact(w,shot,from,to,tick)};
  }
  // Animate only as far as the first impact, even between simulation ticks.
  function boltFrame(w,shot,tick){
    const path=boltStep(w,shot,w.tick);
    if(!path)return null;
    const {from,to,contact}=path;
    const f=clamp(tick-w.tick,0,contact?.f??1);
    return {x:from.x+(to.x-from.x)*f,y:from.y+(to.y-from.y)*f,
      angle:Math.atan2(to.y-from.y,to.x-from.x)};
  }
  function strikeBolt(w,shot,contact,archer){
    const a=contact.actor;
    damage(w,a,a.group==='animal'?3:boltDamage,archer,shot);
    if(shot.id!==a.id)w.fx.push({type:'impact',t:w.tick,x:contact.x,y:contact.y});
  }
  function arrows(w){
    w.arrows=w.arrows.filter(shot=>{
      if(shot.endX===undefined){
        const target=w.actors.find(a=>a.id===shot.id);
        if(!target)return false;
        shot.endX=target.x;shot.endY=aimHeight(target);
      }
      const {contact,grounded}=boltStep(w,shot,w.tick-1);
      if(!contact)return !grounded&&w.tick<shot.hit+Math.ceil((shot.rangeLeft||0)/boltSpeed);
      const archer=w.actors.find(a=>a.id===shot.owner);
      strikeBolt(w,shot,contact,archer||{kind:shot.shooter||'The ranger',group:'person',dead:true});
      return false;
    });
  }
  function huntAnimal(w,a){
    if(w.tick<a.sated||Math.abs(a.x)>edge)return null;
    // Stay with a fleeing target beyond the initial detection radius. A miss
    // costs time so the same predator cannot restart an endless chase.
    if(a.prey){
      const prey=w.actors.find(b=>b.id===a.prey&&!b.dead&&b.group==='animal');
      if(prey&&w.tick<a.chase&&Math.abs(a.x-prey.x)<100)return prey;
      a.prey=null;a.sated=w.tick+48;
      return null;
    }
    const winged=a.kind==='Nightwing'||a.kind==='Marsh wisp';
    const reach=a.kind==='Dire wolf'?78:winged?66:54;
    const prey=nearest(w.actors,a.x,b=>b.group==='animal'&&!b.dead&&!b.hidden&&
      Math.abs(b.x)<=edge&&b.kind!=='Trout'&&(winged||!species[b.kind][2]),reach);
    if(prey){
      a.prey=prey.id;a.chase=w.tick+34;
    }
    return prey;
  }
  // Attribute the first contact on each tick, even before a full second
  // of damage accrues. This observation never needs to enter the save.
  const attackers=new WeakMap();
  const wallAttacker=(w,h)=>h.attackedAt===w.tick?attackers.get(h):undefined;
  function attackWall(w,a,h,side){
    // Count contact time on the cottage, once per simulation tick across all
    // attackers. A partial second survives interruptions and save/reload.
    if(h.attackedAt===w.tick)return;
    attackers.set(h,a);
    h.attackedAt=w.tick;
    h.attackTicks=(h.attackTicks||0)+1;
    if(h.attackTicks*step<1)return;
    h.attackTicks=0;
    a.swing=w.tick;
    const before=h.health;
    h.health=Math.max(0,before-(h.armor ? .5 : 1));
    if(h.armor)h.armor--;
    const wall={x:h.x+side*25};
    effect(w,wall,'chips',16);effect(w,wall,'hit',10,'plank');
    if(before>5&&h.health<=5){
      w.stats.breaches++;
      const loss=Math.min(3,w.food);w.food-=loss;
      log(w,'A '+a.kind.toLowerCase()+' broke into cottage '+(h.style+1)+' and destroyed '+loss+' food.','shield',h);
    }else if(!h.health){
      collapse(w,h,'A '+a.kind.toLowerCase(),'shield');
    }else if(a.lastHouse!==h.id){
      log(w,'A '+a.kind.toLowerCase()+' struck the walls of cottage '+(h.style+1)+'.','shield',h);
    }
    a.lastHouse=h.id;
  }
  function corneringFoe(w,a,attacker){
    // A quiet boundary is still a refuge. Fight if someone can reach the
    // monster there, or if a pursuer has caught up to its hiding place.
    const pinned=edge-a.retreat*a.x<=12;
    const close=b=>Math.abs(b.x-a.x)<=(pinned?crossbowRange:24);
    if((pinned||a.returnAt!==undefined)&&attacker&&close(attacker))return attacker;
    return nearest(w.actors,a.x,b=>{
      if(!exposed(b)||!(b===attacker||b.group==='person'))return false;
      const distance=(b.x-a.x)*a.retreat;
      if(distance>=0&&distance<=18)return true; // The escape route is blocked.
      if(pinned&&b.style===3&&close(b))return true;
      return (pinned||a.returnAt!==undefined)&&Math.abs(distance)<=18;
    });
  }
  function endRetreat(a){
    delete a.retreat;delete a.refuge;delete a.returnAt;
  }
  function withdraw(w,a,v){
    // Pick one destination inside the playable valley. The same actor stays
    // visible, vulnerable and counted against the population limit throughout.
    a.refuge??=clamp(a.x+a.retreat*280,-edge,edge);
    if(a.returnAt===undefined){
      const speed=a.kind==='Stone brute'?24:Math.max(32,v*2.2);
      a.action='Retreating '+(a.retreat<0?'west':'east');
      if(!walk(w,a,a.refuge,speed,0))return true;
      a.returnAt=w.tick+retreatTicks;
    }
    if(w.tick<a.returnAt){
      a.move=false;
      a.action='Lying low · '+Math.ceil((a.returnAt-w.tick)*step)+'s';
      return true;
    }
    endRetreat(a);
    return false;
  }
  function roam(w,a,v,range){
    // Travel in long legs independent of the entry point. A hunt can
    // temporarily overwrite goal without stranding the monster on the edge.
    a.action='Roaming';
    if(a.wait>0){a.move=false;return}
    if(a.patrol===undefined){
      const side=Math.abs(a.x)<100?pick(w,[-1,1]):-Math.sign(a.x);
      const distance=range*(.7+.3*rand(w));
      a.patrol=clamp(a.x+side*distance,60-edge,edge-60);
    }
    if(walk(w,a,a.patrol,v)){
      delete a.patrol;a.wait=rand(w)*1.5;
    }
  }
  function menace(w,a){
    const [v,range,fly]=species[a.kind];
    const previousAlt=a.alt;
    a.alt=previousAlt+clamp(fly-previousAlt,-5,5);
    let attacker=a.attacker===undefined?null:w.actors.find(b=>b.id===a.attacker&&exposed(b));
    if(a.retreat){
      const foe=corneringFoe(w,a,attacker);
      if(foe){
        endRetreat(a);
        attacker=foe;a.attacker=foe.id;a.wait=0;
        log(w,'A cornered '+a.kind.toLowerCase()+' turned on '+foe.kind+'.','shield',a);
      }else if(withdraw(w,a,v))return;
    }
    if(!attacker)delete a.attacker;
    const h=nearest(w.houses,a.x,standing);
    const person=nearest(w.actors,a.x,b=>b.group==='person'&&exposed(b)&&(b.style===3||Math.abs(a.x-b.x)<30),a.raid?58:32);
    if(attacker||person)a.prey=null;
    const prey=attacker||person||huntAnimal(w,a);
    if(prey){
      a.action=attacker?'Fighting back against '+attacker.kind:
        person?'Hunting '+person.kind:'Chasing a '+prey.kind.toLowerCase();
      const pace=attacker?Math.max(32,v*2):person?v*1.3:a.kind==='Dire wolf'?38:Math.max(28,v*1.65);
      const close=pursue(w,a,prey,pace,12);
      a.dir=Math.sign(prey.x-a.x)||a.dir;
      if(fly){
        const goal=prey.alt+Math.min(fly,4+Math.abs(prey.x-a.x)*.44);
        a.alt=previousAlt+clamp(goal-previousAlt,-5,5);
      }
      if(close&&Math.abs(a.alt-prey.alt)<=12&&a.cd<=0){
        a.swing=w.tick;a.cd=1.8;
        damage(w,prey,a.kind==='Stone brute'||a.kind==='Dire wolf'?4:3,a);
        if(prey.dead){a.prey=null;a.cd=2.6;a.sated=w.tick+170}
      }
      return;
    }
    const grazer=['Moss blob','Sporeling'].includes(a.kind);
    if(grazer){
      const c=nearest(w.crops,a.x,c=>c.growth>.48,64);
      if(c){
        a.action='Eating '+c.type.toLowerCase();
        if(walk(w,a,c.x,v,4)&&a.cd<=0){
          c.growth=.07;effect(w,a,'leaf',14,'crunch');a.cd=3.8;a.swing=w.tick;
          feedMonster(w,a);
          log(w,'A '+a.kind.toLowerCase()+' ruined the '+c.type.toLowerCase()+'.','shield',c);
        }
        return;
      }
    }
    if(a.raid&&h){
      const side=Math.sign(a.x-h.x)||1;
      a.action='Closing in on cottage '+(h.style+1);
      // Raiders cover open country briskly, slowing near their target.
      const pace=Math.abs(a.x-h.x)>48?Math.max(v,25):v;
      if(walk(w,a,h.x+side*31,pace,1)){
        a.action='Attacking cottage '+(h.style+1);a.dir=-side;
        if(fly)a.alt=Math.min(10,fly);
        if(a.cd<=0)attackWall(w,a,h,side);
      }
    }else roam(w,a,v,range);
  }

  const newRoute=(w,a)=>({seed:(w.seed^Math.imul(a.id,7919))>>>0});
  function planPatrol(w,a){
    // A private stream of random numbers keeps patrol choices reproducible
    // across saves without drawing from the weather and wildlife sequence.
    const r=a.route??=newRoute(w,a);
    const side=a.patrolSide??=(a.x>0?-1:1);
    r.end??=side*(edge-14-Math.floor(rand(r)*34));
    if(r.x===undefined){
      // Check a short stretch behind us occasionally, then make forward
      // progress again. Never chain detours or turn beyond the map.
      const ahead=(r.end-a.x)*side;
      r.detour=!!r.visited&&!r.detour&&ahead>70&&side*a.x>60-edge&&rand(r)<.24;
      const distance=r.detour?-(18+rand(r)*38):Math.min(ahead,Work.patrol.minWalk+rand(r)*Work.patrol.extraWalk);
      r.x=a.x+side*distance;
      r.pace=Work.patrol.minSpeed+rand(r)*Work.patrol.extraSpeed;
    }
    const label=r.detour?'Checking the trail':r.x>a.x?'Patrolling east':'Patrolling west';
    a.task={job:'patrol',x:r.x,label};
  }
  function patrol(w,a){
    const r=a.route;
    if(!walk(w,a,r.x,Work.workSpeed(r.pace,a.hunger)))return;
    completed(w,a,'guard');
    const end=Math.abs(a.x-r.end)<=1;
    if(end){
      a.patrolSide=-a.patrolSide;
      delete r.end;
    }
    if(end||r.detour||rand(r)<.52){
      a.wait=.9+rand(r)*2.6;
      if(end||rand(r)<.5)a.dir=-a.dir;
      a.action=Math.abs(a.x-16)<50?'Watching the stream':
        Math.abs(a.x)>340?'Watching the tree line':'Listening for trouble';
    }
    r.visited=!end;
    delete r.x;
    a.task=null;
  }

  return {scheduleRaid,raid,boltDamage,guardReload,monsterMaxLife,feedMonster,damage,monsterHeights,aimCrossbow,wallAttacker,
    boltPose,actorY,villagerSignal,boltFrame,arrows,endRetreat,menace,newRoute,planPatrol,
    patrol};
})();
if(typeof module!=='undefined')module.exports=GlenmossCombat;
