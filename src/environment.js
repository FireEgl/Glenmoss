/* Clock controls, seasons, weather, population events and festivals. */
const GlenmossEnvironment = (() => {
  const {winterIssue}=typeof module!=='undefined'?require('./catalog'):GlenmossCatalog;
  const {failDuty,releaseTask}=typeof module!=='undefined'?require('./orders'):GlenmossOrders;
  const {step}=typeof module!=='undefined'?require('./work'):GlenmossWork;
  const {hour,edge,clamp,daySeconds,secondsPerTick,cycleSeconds,clockSeconds,day,dark,nightHours,
    extended,daylightLeft,wet,seasons,season,clearApples,pick,rand,nearest,ground,effect,
    standing,safeHome,cottagePressure,population,game,species,animals,monsters,settler,enter,
    walk,scorched,dayTicks}=typeof module!=='undefined'?require('./core'):GlenmossCore;
  const {log,rollDay,beginStory,chapter}=typeof module!=='undefined'?require('./chronicle'):GlenmossChronicle;
  const {monsterPressure,wickTick,lanterns,burnWicks}=typeof module!=='undefined'?require('./lanterns'):GlenmossLanterns;
  const {flammable,ignite,collapse,burn}=typeof module!=='undefined'?require('./construction'):GlenmossConstruction;
  const {nextName,initLife,vacantTrade,archiveGraves,pauseFuneral,funeralIssue,generations,immigrant}=typeof module!=='undefined'?require('./families'):GlenmossFamilies;
  const {scheduleRaid,raid}=typeof module!=='undefined'?require('./combat'):GlenmossCombat;

  // An explicit zone applies to both calendar settings. Without one the
  // standalone clock follows the device and Node uses the enabling browser.
  let cachedZone,formatter,cachedSecond,cachedReading;
  function localReading(now,zone){
    const second=Math.floor(now.getTime()/1000);
    let y,m,d,h,min,s;
    if(zone===null){
      y=now.getFullYear();m=now.getMonth()+1;d=now.getDate();
      h=now.getHours();min=now.getMinutes();s=now.getSeconds();
    }else{
      if(typeof zone!=='string'||!zone||zone.length>100)throw new RangeError('Invalid time zone');
      // Node can check the calendar many times in the same second.
      if(zone===cachedZone&&second===cachedSecond)return cachedReading;
      if(zone!==cachedZone){
        formatter=new Intl.DateTimeFormat('en-GB',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',
          hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
        cachedZone=zone;
      }
      const parts={};
      for(const p of formatter.formatToParts(now))parts[p.type]=Number(p.value);
      ({year:y,month:m,day:d,hour:h,minute:min,second:s}=parts);
    }
    const reading={date:Date.UTC(y,m-1,d)/86400000,month:m-1,seconds:h*3600+min*60+s};
    if(zone!==null){cachedReading=reading;cachedSecond=second}
    return reading;
  }
  function setTimeZone(w,zone,now=new Date(),deviceZone=null){
    const resolved=zone??deviceZone;
    // Validate before touching the save. A change of region is not a
    // midnight, even if the two places are on different calendar dates.
    if(w.localClock)setClockMode(w,'local',now,resolved);
    else if(resolved!==null)localReading(now,resolved);
    if(zone===null)delete w.timeZone;
    else w.timeZone=zone;
    refreshSeason(w,now);
  }
  function setTimeLock(w,locked,now=new Date()){
    if(locked===!!w.timeLock)return;
    if(locked){
      if(w.localClock)refreshClock(w,now);
      w.timeLock={seconds:clockSeconds(w),wick:wickTick(w)};
      w.phaseStart??=w.tick;
      // Let a show already in flight finish, but wait for a real midnight
      // before gathering the villagers for the next one.
      if(w.festival&&(w.festival.t===undefined||w.festival.t>w.tick))delete w.festival;
      return;
    }
    const {seconds,wick}=w.timeLock;
    delete w.timeLock;
    if(w.localClock){
      // Rejoin today's wall clock as a fresh sync. No skipped midnights,
      // fireworks or fuel charges for the interval spent locked.
      w.localClock.utc=Math.floor(now.getTime()/1000);
      setClockMode(w,'local',now,w.localClock.zone);
    }else resumeCycle(w,seconds,wick);
  }
  function resumeCycle(w,seconds,wick){
    delete w.phaseStart;
    w.clockOffset=seconds-cycleSeconds(w);
    const shift=w.tick-wick;
    for(const l of lanterns(w,true))if(l.lit){l.litAt+=shift;l.burnAt+=shift}
    delete w.localClock;
  }
  function setClockMode(w,mode,now=new Date(),zone=w.timeZone??null){
    if(mode!=='local'&&mode!=='cycle')throw new RangeError('Unknown clock mode');
    const reading=mode==='local'?localReading(now,zone):null;
    if(w.localClock)refreshClock(w,now);
    if(mode==='cycle'){
      if(!w.localClock)return;
      if(w.timeLock){delete w.localClock;return}
      if(w.festival&&w.festival.t===undefined)delete w.festival;
      resumeCycle(w,clockSeconds(w),wickTick(w));
      return;
    }
    const {date,seconds}=reading,night=dark(w);
    w.localClock={zone,date,utc:Math.floor(now.getTime()/1000),
      seconds:w.timeLock?.seconds??((day(w)-1)*daySeconds+seconds),
      burnSeconds:w.localClock?.burnSeconds??wickTick(w)*secondsPerTick};
    delete w.clockOffset;
    w.phaseStart??=w.tick;
    if(w.timeLock)return;
    if(w.festival?.t>w.tick)delete w.festival;
    localFireworks(w);
    transitionLight(w,night);
  }
  function refreshClock(w,now=new Date()){
    const c=w.localClock,utc=Math.floor(now.getTime()/1000);
    if(!c||w.timeLock||c.utc===utc)return false;
    const night=dark(w),before=season(w),{date,seconds}=localReading(now,c.zone);
    // Count civil midnights, including on 23- and 25-hour days. Lanterns
    // consume fuel by elapsed time, even across the repeated hour in autumn.
    const elapsedDays=Math.max(0,date-c.date);
    if(elapsedDays&&!w.daily)rollDay(w);
    c.seconds=(day(w)-1+elapsedDays)*daySeconds+seconds;
    if(elapsedDays)rollDay(w);
    c.date=Math.max(c.date,date);
    c.burnSeconds+=Math.max(0,utc-c.utc);
    c.utc=utc;
    transitionSeason(w,before,true);
    burnWicks(w);
    transitionLight(w,night);
    localFireworks(w,elapsedDays);
    return true;
  }
  function setSeasonMode(w,mode,now=new Date()){
    const before=season(w);
    if(mode==='cycle')delete w.realSeason;
    else{
      if(mode!=='north'&&mode!=='south')throw new RangeError('Unknown hemisphere');
      w.hemisphere=mode;
      // Count three-month periods from March. The hemispheres differ by six months.
      const month=w.timeZone?localReading(now,w.timeZone).month:now.getMonth();
      const monthsFromMarch=(month-2+12)%12;
      const north=Math.floor(monthsFromMarch/3);
      w.realSeason=seasons[(north+(mode==='south'?2:0))%4];
    }
    return transitionSeason(w,before,true);
  }
  function refreshSeason(w,now){
    return !!w.realSeason&&setSeasonMode(w,w.hemisphere,now);
  }
  function seasonalHarvest(w){
    const current=season(w);
    if(current==='Autumn')return;
    delete w.autumnStart;
    for(const t of w.trees)delete t.windfall;
    if(current!=='Winter')return;
    for(const tree of w.trees)clearApples(tree);
    for(const plot of w.crops)plot.growth=0;
    // Calendar changes can happen between ticks, even while paused. Stop
    // outdoor work immediately, but a picked basket still belongs to its trip.
    for(const a of w.actors){
      const duty=a.order?.duty;
      const reason=duty&&winterIssue(duty);
      if(reason&&a.cargo?.duty!==duty){
        failDuty(a,reason);
        if(!a.task&&!a.fear&&!a.down){a.move=false;a.action='Leaving the frozen fields'}
      }
      if(['sow','reap','water','tend','pick'].includes(a.task?.job)){
        releaseTask(a,a.task.job==='pick'?'Winter cleared the orchard.':'Winter froze the fields.');
        a.move=false;a.wait=0;a.action='Leaving the frozen fields';
      }
    }
  }
  function transitionSeason(w,before,immediate=false){
    const current=season(w);
    if(current==='Autumn')w.autumnStart??=w.tick;
    if(current===before)return false;
    seasonalHarvest(w);
    log(w,current+' came to the valley.','tree');
    if(current==='Winter'){
      w.weather='Snow';w.forecast=w.tick+420;w.changed=w.tick;
    }else if(w.weather==='Snow'){
      // Calendar changes can happen while paused. Regular midnight changes
      // keep the forecast in its usual place in the simulation tick.
      if(immediate)forecast(w);
      else w.forecast=w.tick;
    }
    return true;
  }
  function placeRacks(w,number){
    const sites=[];
    const adults=w.actors.filter(a=>a.group==='person'&&!a.agent&&a.age>=18&&!a.dead&&!a.down&&
      !a.depth&&!a.fear&&!a.cargo&&a.travel===undefined&&a.life>=3&&
      !['mine','douse','collect','relight'].includes(a.task?.job));
    // Set racks on open ground on opposite sides of the cottages.
    for(const a of adults){
      const h=nearest(w.houses,a.x,h=>h.build>0,48),base=h?h.x:Math.round(a.x);
      const inward=base>0?-1:1;
      for(const dir of [inward,-inward]){
        const x=base+dir*(h?44:16);
        if(Math.abs(x)>edge||sites.some(s=>Math.abs(s.x-x)<34)||scorched(w,x))continue;
        sites.push({x,dir,id:a.id});
        break;
      }
      if(sites.length===3)break;
    }
    // A timed rack still fires if the villagers have to shelter during a raid.
    if(!sites.length)sites.push({x:(w.houses.find(safeHome)||w.houses[0]).x+44,dir:1});
    sites.sort((a,b)=>a.x-b.x);
    const x=Math.round((sites[0].x+sites[sites.length-1].x)/2);
    return {number,sites,x,shots:[]};
  }
  function planFireworks(w,t,number){
    const {sites,x}=w.festival?.number===number?w.festival:placeRacks(w,number);
    const shots=[],rng={seed:(w.seed^Math.imul(number,0x9e3779b9))>>>0};
    // Alternate sides, then finish with a fan of three nearly simultaneous bursts.
    const score=[[0,0],[17,-1],[26,1],[46,0],[62,-1],[66,1],[85,0],
                 [103,1],[109,-1],[129,-1],[132,1],[135,0]];
    for(const [i,[delay,side]] of score.entries()){
      const site=sites[Math.round((side+1)*(sites.length-1)/2)];
      const launch=t+delay,burst=launch+(side?12:15);
      const cx=clamp(x+side*94+Math.round(rand(rng)*26-13),site.x-126,site.x+126);
      shots.push({launch,burst,x:site.x,cx,cy:-(side?113:138)-Math.floor(rand(rng)*14),
        color:(i+number/100-1)%6,pattern:i%3,seed:Math.floor(rand(rng)*1000)});
    }
    w.festival={t,number,sites,shots,x,end:shots.at(-1).burst+29};
  }
  function localFireworks(w,elapsedDays=0){
    if(w.festival?.t!==undefined)return;
    const number=day(w),seconds=clockSeconds(w)%daySeconds;
    if(elapsedDays===1&&seconds<5&&number%100===0)planFireworks(w,w.tick+1,number);
    else if(seconds>=daySeconds-4&&(number+1)%100===0)w.festival??=placeRacks(w,number+1);
    else if(w.festival)delete w.festival;
  }
  function fireworks(w){
    if(!w.festival){
      if(w.timeLock||w.localClock)return;
      const clock=Math.floor(clockSeconds(w)/secondsPerTick),midnight=Math.ceil(clock/dayTicks)*dayTicks;
      const number=1+midnight/dayTicks;
      if(midnight-clock>40||number%100!==0)return;
      planFireworks(w,w.tick+midnight-clock,number);
    }
    const show=w.festival;
    if(show.t===undefined)return;
    if(w.tick===show.t){
      log(w,'Midnight fireworks lit up the valley for Day '+show.number+'.','fireworks',show);
      chapter(w,'The Day '+show.number+' jubilee','Fireworks lit the sky at midnight.','fireworks',show);
    }
    if(w.tick>=show.end)delete w.festival;
  }
  function celebrate(w,a){
    const show=w.festival,site=show.sites.find(s=>s.id===a.id);
    if(!site||a.life<3||a.cargo||a.task?.job==='douse'||a.task?.job==='relight')return false;
    if(a.task?.job!=='fireworks'){
      if(show.t!==undefined&&w.tick>=show.t)return false;
      a.task={job:'fireworks',x:site.x-11*site.dir};
      a.wait=0;
    }
    if(!walk(w,a,a.task.x,22,0)){
      a.action='Setting up fireworks';
      return true;
    }
    a.dir=site.dir;
    const next=show.shots.find(s=>s.x===site.x&&s.launch>=w.tick-1);
    a.task.igniteAt=next?.launch;
    a.action=next&&next.launch-w.tick<7?'Lighting the fireworks':
      show.t===undefined||w.tick<show.t?'Ready for midnight':'Watching the fireworks';
    return true;
  }

  function weatherDamage(w){
    const storm=w.weather==='Storm';
    // Give each roof a minute between direct weather hits. Existing fires,
    // embers and monster attacks keep doing damage during that interval.
    const vulnerable=h=>standing(h)&&w.tick>=(h.nextWeatherHit||0);
    if(storm&&rand(w)<.055){
      w.lightning=w.tick;
      const roofs=w.tick>=(w.nextRoofStrike||0)?w.houses.filter(vulnerable):[];
      const h=roofs.length&&rand(w)<.69?pick(w,roofs):null;
      if(h){
        // Follow-up flashes can still hit open ground while the village
        // responds. Iron braces also reduce the chance of roof ignition.
        w.nextRoofStrike=w.tick+300;h.nextWeatherHit=w.tick+600;
        w.strikeX=h.x+(h.style%2?7:-14);w.strikeY=ground(h.x)-68;
        h.scorch=true;h.health=Math.max(0,h.health-9);
        if(!h.health)collapse(w,h,'Lightning');
        else if(h.health>5&&flammable(w,h)&&w.tick>=(w.nextFire||0)&&rand(w)<(h.armor ? .30 : .68)){
          ignite(w,h);w.nextFire=w.tick+600;
          log(w,'Lightning set the roof of cottage '+(h.style+1)+' on fire!','fire',h);
        }else log(w,'Lightning scorched cottage '+(h.style+1)+'.','sky',h);
      }else{
        w.strikeX=pick(w,[-570,-407,-250,278,454,590]);
        w.strikeY=ground(w.strikeX)-36;
      }
    }
    if((storm||w.weather==='Wind')&&w.tick>=(w.nextGust||0)&&rand(w)<(storm?.04:.018)){
      const roofs=w.houses.filter(vulnerable);
      if(roofs.length){
        const h=pick(w,roofs),force=storm?24:16;
        h.health=Math.max(0,h.health-(h.armor?force/2:force));
        if(h.armor)h.armor--;
        h.tiles=true;w.nextGust=w.tick+300;h.nextWeatherHit=w.tick+600;
        w.fx.push({type:'shingles',x:h.x+(h.style%2?-17:18),y:ground(h.x)-51,t:w.tick,blue:h.style%2});
        if(!h.health)collapse(w,h,'Strong winds');
        else log(w,'A gust tore shingles off cottage '+(h.style+1)+'.','sky',h);
      }
    }
    burn(w);
  }

  function forecast(w){
    const next=pick(w,['Clear','Clear','Rain','Rain','Wind','Mist','Storm']);
    w.weather=next===w.weather?(next==='Clear'?'Wind':'Clear'):next;
    if(season(w)==='Winter'&&['Rain','Storm'].includes(w.weather))w.weather='Snow';
    w.changed=w.tick;w.forecast=w.tick+Math.floor(180+rand(w)*370);
    log(w,{Snow:'Snow is settling on the rooftops.',Clear:'The skies cleared.',Wind:'A strong breeze is scattering leaves.',Mist:'Mist is drifting in from the lake.',Storm:'Thunder rolled across the valley.',Rain:'A shower is watering the fields.'}[w.weather],'sky');
  }
  function nature(w){
    const seasonNow=season(w),winter=seasonNow==='Winter';
    if(w.tick>=w.forecast)forecast(w);
    weatherDamage(w);
    if(w.grain&&w.tick%(w.weather==='Wind'?20:50)===0){
      w.grain--;w.milled++;w.food+=2;
      effect(w,{x:220},'pollen',21,'grain');
      if(w.milled%8===1)log(w,'The mill turned wheat into flour for the village.','leaf',{x:220});
    }
    for(const c of w.crops){
      c.water=clamp(c.water+(wet(w)?.055:dark(w)?-.002:-.011),0,1);
      if(winter)c.growth=0;
      else if(c.growth)c.growth=Math.min(1,c.growth+(dark(w)?.001:.008)*(.25+c.water)*(seasonNow==='Summer'?1.3:1));
    }
    for(const t of w.trees){
      if(t.fire)continue;
      if(t.burnedAt!==undefined){
        if(w.tick-t.burnedAt<350)continue;
        delete t.burnedAt;
      }
      t.age++;
      if(t.size<1)t.size=Math.min(1,t.size+(wet(w)?.006:.003));
      if(t.type!=='Apple'||t.size<.8||winter)continue;
      // A single autumn harvest, even with a frozen clock. Stagger drops
      // by tree, leaving time to gather each apple before it spoils.
      if(t.windfall&&(w.tick-t.windfall.tick)*step>=30)delete t.windfall;
      if(seasonNow==='Autumn'&&(w.tick-w.autumnStart)*step>=36){
        if(t.fruit&&(t.age+t.id*17)%36===0)t.windfall={slot:--t.fruit,tick:w.tick};
      }else if(t.age%(seasonNow==='Autumn'?12:26)===0)t.fruit=Math.min(6,t.fruit+1);
    }
    generations(w);
    // Lanterns change both arrival rolls, never the population cap or the
    // monsters already here. Applying the discount twice would overcount it.
    const pressure=monsterPressure(w),capacity=cottagePressure(w);
    if(w.tick%100===0){
      // Births are independent of visitor places. Count any new baby
      // before deciding whether another settler can move in.
      const {residents:people,residentCap}=population(w);
      const space=people.length<residentCap;
      const homes=w.houses.filter(safeHome);
      const long=extended(w);
      const adults=people.filter(p=>p.age>=18&&(!long||p.retiredAt===undefined));
      const rescue=space&&adults.length<3&&
        (w.stats.deaths||long&&people.some(p=>p.retiredAt!==undefined));
      // Keep room for the next generation. If the village loses its workforce,
      // pioneers can bring relief even when there are no safe cottages left.
      const room=space&&people.length<2+homes.length&&(people.length<4||w.tick<900||
        !people.some(p=>p.spouse&&p.children.length<2&&p.age<=54));
      if((rescue&&w.tick>=(w.family.nextAid||0))||
         (room&&homes.length&&w.food>12&&(!dark(w)||long)&&rand(w)<.42)){
        const x=homes.length?pick(w,homes).x:w.houses[0].x,style=vacantTrade(people);
        const p=enter(w,settler(w,x,style),Math.sign(x),x);
        initLife(w,p,20+((w.seed>>>8)%14));
        if(w.stats.deaths||people.some(q=>q.kind===p.kind)||
           w.actors.some(q=>q.agent&&q.kind.toLowerCase()===p.kind.toLowerCase()))p.kind=nextName(w);
        beginStory(w,p,'Came to Glenmoss as a '+p.role.toLowerCase()+', aged '+p.age+'.');
        p.travel=x;
        if(rescue){w.family.nextAid=w.tick+360;w.food+=3}
        else w.food-=4;
      }
      const roamLimit=Math.ceil(capacity*(species['Moss blob'][3]+species.Sporeling[3]));
      for(const k of dark(w)?[...animals,...monsters.slice(0,2)]:animals){
        const roaming=monsters.includes(k);
        if(roaming&&w.actors.filter(a=>a.group==='monster'&&!a.raid&&!a.dead).length>=roamLimit)continue;
        // Leave daylight for the osprey to cross both banks.
        if(k==='Trout'&&(dark(w)||daylightLeft(w)<4.5*hour))continue;
        const count=w.actors.filter(a=>a.kind===k).length;
        const chance=roaming?.25*pressure*(long?nightHours/24:1):game.includes(k)?.38:.25;
        if(count<species[k][3]&&rand(w)<chance){
          const parent=w.actors.find(b=>b.kind===k);
          let x=pick(w,[-1,1])*(roaming?380+rand(w)*150:197+rand(w)*340);
          if(k==='Deer'||k==='Boar')x=pick(w,[-1,1])*(172+rand(w)*124);
          if(k==='Trout')x=16;
          else if(k==='Frog')x=pick(w,[-19,53]);
          else if(k==='Hen'||k==='Sheep')x=pick(w,[-189,-110,147,235]);
          else if(k==='Rabbit'||k==='Squirrel')x=pick(w,[-230,-174,58,241,318,-372]);
          else if(k==='Bee'||k==='Butterfly')x=pick(w,w.crops).x;
          const young=parent&&['Rabbit','Deer','Hen','Sheep','Fox','Boar'].includes(k)&&!winter;
          const a=immigrant(w,k,young?parent.home:x);
          if(young)a.born=w.tick;
        }
      }
    }
    const raidLimit=Math.ceil(capacity*2);
    if(dark(w)&&w.tick>=w.nextAttack&&w.actors.filter(a=>a.raid&&!a.dead).length<raidLimit){
      // A missed opportunity consumes the normal cooldown as well. Never
      // retry once a second or remove monsters already in the valley.
      if(pressure===1||rand(w)<pressure){
        const kind=pick(w,monsters);
        raid(w,kind,pick(w,[-1,1]));
      }else scheduleRaid(w);
      // Spread the usual night's raids over a full cycle during long nights.
      if(extended(w))w.nextAttack=w.tick+Math.round((w.nextAttack-w.tick)*24/nightHours);
    }
    // Unpreserved food spoils in a full pantry.
    if(w.food>38&&w.tick%30===0)w.food--;
  }
  function transitionLight(w,night){
    if((w.localClock||w.timeLock)&&night!==dark(w))w.phaseStart=w.tick;
    if(night&&!dark(w))log(w,'Dawn broke over Glenmoss.','sky');
    if(!night&&dark(w)){
      pauseFuneral(w);
      // A clock sync can end daylight before the next simulation tick.
      for(const p of w.actors)if(!p.dead&&p.order?.duty==='attend_funeral'){
        failDuty(p,funeralIssue(w,p,w.family.graves.findLast(g=>g.pending)));
      }
      // Consolidate a daytime backlog when night falls. Reloading at night
      // must leave the same graves and the same service waiting for dawn.
      if(w.family?.archive)archiveGraves(w);
      const out=lanterns(w).filter(l=>!l.lit).length;
      log(w,out?'Night fell with '+out+(out===1?' lantern out.':' lanterns out.'):'The lamps are lit. Night has fallen.','sky');
      w.nextAttack=w.tick;
    }
  }

  return {setTimeZone,setTimeLock,setClockMode,refreshClock,setSeasonMode,refreshSeason,
    seasonalHarvest,transitionSeason,fireworks,celebrate,nature,transitionLight};
})();
if(typeof module!=='undefined')module.exports=GlenmossEnvironment;
