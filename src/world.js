/* Glenmoss — fixed-step ecosystem. All randomness affecting the world is stored in the save. */
const Glenmoss = (() => {
  const Work=typeof module!=='undefined'?require('./work'):GlenmossWork;
  const {step,yearTicks,visitorAge,walkingPace,speed,workTicks,dutyJobs,exclusive,siteTask}=Work;
  const {restMax,restLoss}=Work;
  const hour=9,edge=610;
  // The camera never sees past these banks, even in whole-valley mode.
  // Leave space beyond them for the widest monster sprite and its glow.
  const valleyWidth=1284,entry=valleyWidth/2+38;
  const clamp = (x,a,b) => Math.min(b,Math.max(a,x));
  // Jobs, movement and animation always run on w.tick. Only daylight and
  // calendar events switch clocks. Keep exact seconds when switching back.
  const daySeconds=86400,secondsPerTick=3600*step/hour;
  const cycleSeconds=w=>8*3600+w.tick*secondsPerTick;
  const clockSeconds=w=>w.timeLock?.seconds??w.localClock?.seconds??(cycleSeconds(w)+(w.clockOffset||0));
  const time=w=>(clockSeconds(w)%daySeconds)/3600;
  const day=w=>1+Math.floor(clockSeconds(w)/daySeconds);
  const dawn=5.6, nightfall=18.6;
  const dark = w => time(w) >= nightfall || time(w) < dawn;
  // Long phases can span many lifetimes. Measure continuous daylight or
  // darkness in work ticks, whether the sky is locked or moving in real time.
  const nightHours=24-(nightfall-dawn);
  const normalNight=Math.round(nightHours*hour/step),normalDay=Math.round((24-nightHours)*hour/step);
  const extended=w=>w.phaseStart!==undefined&&w.tick-w.phaseStart>=(dark(w)?normalNight:normalDay);
  const daylightLeft=w=>w.timeLock?Infinity:(nightfall-time(w))*(w.localClock?3600*w.speed:hour);
  const wet = w => ['Rain','Storm','Snow'].includes(w.weather);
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
  const seasons=['Spring','Summer','Autumn','Winter'];
  // Only the owner of the simulation clock reads the calendar. Connected
  // windows use the same saved season even across different time zones.
  const season = w => w.realSeason??seasons[Math.floor((day(w)-1)/3)%4];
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
  const farmPlots=w=>season(w)==='Winter'?[]:w.crops;
  const appleCount=t=>t.fruit+(t.windfall?1:0);
  const readyOrchard=t=>!t.fire&&(t.fruit>=3||!!t.windfall);
  function clearApples(t){
    t.fruit=0;
    delete t.windfall;
  }
  function seasonalHarvest(w){
    const current=season(w);
    if(current==='Autumn')return;
    delete w.autumnStart;
    for(const t of w.trees)delete t.windfall;
    if(current!=='Winter')return;
    for(const tree of w.trees)clearApples(tree);
    for(const plot of w.crops)plot.growth=0;
    // Release field and orchard claims immediately, even while paused.
    // Keep visitor orders queued and let any baskets already in transit arrive.
    for(const a of w.actors){
      if(['sow','reap','water','tend','pick'].includes(a.task?.job)){
        a.task=null;a.move=false;a.wait=0;a.action='Leaving the frozen fields';
      }
      if(['plant','harvest','water','weed','pick_apples'].includes(a.duty))delete a.conflict;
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
  const pick = (w,a) => a[Math.floor(rand(w)*a.length)];
  function rand(w) {
    w.seed = (Math.imul(w.seed,1664525) + 1013904223) >>> 0;
    return w.seed/4294967296;
  }
  function nearest(list,x,fn = ()=>true,limit=Infinity) {
    let n=null;
    for (const a of list) {
      const d=Math.abs(a.x-x);
      if(d<limit && fn(a)){n=a;limit=d}
    }
    return n;
  }
  const hills=[[-680,-26],[-550,-26],[-526,-13],[-450,-13],[-427,0],[-354,0],[-292,0],[-269,-10],[-201,-10],[-185,-5],[-111,-5],[-94,0],[-26,0],[60,0],[69,-3],[155,-3],[190,-16],[279,-16],[304,-4],[384,-4],[400,5],[481,5],[511,-10],[562,-10],[585,-21],[680,-21]];
  function ground(x){
    if(x>=-18 && x<=50) return -Math.round(Math.sin(Math.PI*(x+18)/68)*5);
    for(let i=1;i<hills.length;i++){
      const [r,b]=hills[i];
      if(x<=r){const [l,a]=hills[i-1];return Math.round(a+(b-a)*clamp((x-l)/(r-l),0,1))}
    }
    return -21;
  }
  function stamp(w){
    return w.timeLock||w.localClock||w.clockOffset?{t:w.tick,day:day(w),hour:time(w)}:{t:w.tick};
  }
  function log(w,msg,icon='leaf',at=null){
    w.eventSerial=(w.eventSerial??w.events.length)+1;
    w.events.unshift({msg,icon,...stamp(w),x:at?.x??null,id:at?.id??null});
    if(at?.group==='person')w.events[0].person=true;
    w.events.length=Math.min(w.events.length,90);
  }
  // Count work when it happens. The journal is bounded and healing can
  // conceal considerable damage between two snapshots.
  function blankRow(a){
    return {id:a.id,name:a.kind,visitor:!!a.agent,food:0,wheat:0,timber:0,iron:0,
      hpLost:0,cycles:0,midnights:0,estimates:0,errorMs:0};
  }
  function tally(w,a){
    return w.daily.rows[a.id]??=blankRow(a);
  }
  function closeRow(w,a,outcome){
    const row=tally(w,a);
    row.outcome=outcome;row.ended=w.tick;
    // A locked sky can last for generations. Bound departed records only.
    const retired=Object.values(w.daily.rows).filter(r=>r.outcome);
    if(retired.length>128)delete w.daily.rows[retired.sort((a,b)=>a.ended-b.ended)[0].id];
  }
  function rollDay(w){
    const today=day(w),old=w.daily;
    if(old?.day===today)return;
    w.daily={day:today,rows:{}};
    if(old)w.daily.previous={day:old.day,rows:old.rows};
    for(const p of w.actors)if(p.group==='person'&&!p.dead){
      const row=tally(w,p);
      if(old?.rows[p.id]){
        row.midnights=old.rows[p.id].midnights+Math.max(0,today-old.day);
        old.rows[p.id].midnights=row.midnights;
      }
    }
  }
  function dailySummary(w,previous=false){
    const report=previous?w.daily?.previous:w.daily;
    if(previous&&!report)return null;
    const rows={...report?.rows};
    if(!previous)for(const a of w.actors)if(a.group==='person'&&!a.dead)rows[a.id]??=blankRow(a);
    return {day:report?.day??day(w),villagers:Object.values(rows).map(r=>({
      id:r.id,name:r.name,...(r.visitor?{visitor:true}:{}),...(r.outcome?{outcome:r.outcome}:{}),
      delivered:{food:r.food,wheat:r.wheat,timber:r.timber,iron:r.iron},
      healthLost:Math.round(10*r.hpLost)/10,completedCycles:r.cycles,midnightsSurvived:r.midnights,
      estimates:r.estimates,estimateErrorSeconds:r.estimates?Math.round(r.errorMs/100/r.estimates)/10:null
    }))};
  }
  function effect(w,obj,type,h=14,sound) {
    const event={x:obj.x,y:ground(obj.x)-(obj.alt||0)-h,type,t:w.tick};
    // Keep the source with the visible event even if it dies or changes jobs.
    if(sound)event.sound=sound;
    w.fx.push(event);
  }
  const roles=['Carpenter','Farmer','Forester','Ranger','Gardener','Builder'];
  const names=['Rowan','Pip','Fern','Ash','Mira','Bryn'];
  const arrivals=[0,1,3,2,4,5];
  // Evacuate failing walls, but keep them exposed until they actually fall.
  const standing=h=>h.build===10&&h.health>0&&!h.fire;
  const safeHome=h=>standing(h)&&h.health>5;
  // Iron braces absorb half of a hit. Round only the reported percentage.
  const cottagePercent=h=>Math.ceil(h.build<10&&h.burnedAt===undefined?h.build*10:h.health);
  // Six sound cottages produce the original encounter rate. A damaged
  // cottage contributes its remaining integrity until it becomes unsafe.
  const cottagePressure=w=>clamp(w.houses.reduce((n,h)=>n+(safeHome(h)?h.health:0),0)/(sites.length*100),0,1);
  const lanternReduction=w=>Math.min(100,5*lanterns(w).filter(l=>l.lit).length);
  const monsterPressure=w=>cottagePressure(w)*(1-lanternReduction(w)/100);
  // Only incoming settlers compete with visitors for places. Count live
  // visitors so ending a visit releases its place without any saved state.
  function population(w){
    const residents=[];
    let visitors=0;
    for(const p of w.actors){
      if(p.dead||p.group!=='person')continue;
      if(p.agent)visitors++;
      else residents.push(p);
    }
    return {residents,visitors,residentCap:w.visitorsOnly?0:Math.max(0,arrivals.length-visitors)};
  }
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
  function remember(w,msg,at,icon='heart'){
    log(w,msg,icon,at);
    w.family.history.unshift(w.events[0]);
    w.family.history.length=Math.min(48,w.family.history.length);
  }
  // Keep each life separate from the much shorter rolling events feed.
  // Limit storage for unattended worlds, preserving the opening entry.
  function memory(w,p,msg,icon='heart'){
    if(!p?.story)return;
    const entries=p.story.entries;
    entries.unshift({msg,icon,...stamp(w)});
    if(entries.length>48)entries.splice(47,1);
  }
  function beginStory(w,p,msg){
    p.story={entries:[],kills:0,rescues:0,homes:0,repairs:0,iron:0};
    memory(w,p,msg,'home');
  }
  function chapter(w,name,msg,icon,at){
    const events=w.family.chronicle;
    events.unshift({name,msg,icon,x:at.x,...stamp(w)});
    events.length=Math.min(events.length,48);
    return name;
  }
  function recoverStory(w,p){
    // Match older family records by identity or the known dates of family
    // milestones. Never attribute an event by a reused first name alone.
    const births=new Set([p.birthday]);
    for(const child of p.children||[]){
      const q=w.actors.find(a=>a.id===child.id);
      if(q)births.add(q.birthday);
    }
    const entries=w.family.history.filter(e=>e.id===p.id||
      (e.t===p.married&&e.msg.includes(' married at '))||
      (births.has(e.t)&&e.msg.includes(' welcomed ')));
    if(p.group==='person'){
      beginStory(w,p,'Detailed records began at age '+p.age+'.');
      p.story.since=w.tick;
      p.story.entries.push(...entries.slice(0,47));
    }else if(entries.length)p.story={entries};
  }
  function initLife(w,a,age){
    a.age=age;a.birthday=w.tick-age*yearTicks;
    a.rest=restMax;
    a.ration=false;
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
  function pauseFuneral(w){
    if(!w.funeral)return;
    // Keep the grave pending. Clear poses immediately, even when the local
    // clock changes at dusk while the simulation is paused.
    for(const p of w.actors)if(w.funeral.spots.includes(p.id)&&(p.vigil||p.action===funeralWalk(w.funeral))){
      delete p.vigil;
      p.move=false;p.action='Leaving the graveside';
    }
    delete w.funeral;
  }
  function funeral(w){
    if(dark(w)){pauseFuneral(w);return}
    // Deaths can come in quick succession. Keep the oldest unheld service first.
    const g=w.family.graves.findLast(g=>g.pending);
    if(!g||w.tick<(g.foundAt??g.t)+12||w.court)return;
    const danger=w.houses.some(h=>h.fire)||scorched(w,g.x)||
      w.actors.some(m=>hostile(m)&&Math.abs(m.x-g.x)<105);
    if(danger){delete w.funeral;return}
    const exposedVillage=!w.houses.some(safeHome);
    const eligible=w.actors.filter(a=>a.group==='person'&&(!a.agent||a.duty==='attend_funeral')&&!a.dead&&!a.down&&!a.depth&&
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
    // Late arrivals miss this service. They don't sign up for the next one.
    for(const p of eligible)if(p.agent&&p.duty==='attend_funeral')idle(p);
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
    if(walk(a,x,speed.procession,1)){
      a.dir=-side;a.vigil=f.id;
      a.action='Mourning '+f.name;
    }else a.action=funeralWalk(f);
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
    if(walk(a,c.x-side*8,23,2)){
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
      if(walk(a,220,19,3)){w.food--;a.hunger=0;a.action='Eating supper'}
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
    const arrived=walk(a,goal,a.age<2?10:a.age<13?16:20,visit?(parent.move?0:a.move?3:10):5);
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
    if(arrived&&!visit&&w.tick%100===0)effect(w,a,'pollen',10);
  }
  const game=['Rabbit','Deer','Boar'];
  // On a long winter night, arriving game often beds down at the banks.
  // Let the ranger take a close shot there while passing on patrol.
  const winterPatrol=w=>dark(w)&&extended(w)&&season(w)==='Winter';
  // Species speed, preferred range, flight height and natural population
  const species={
    Rabbit:[12,64,0,3], Deer:[10,96,0,2], Hen:[7,40,0,2], Sheep:[7,65,0,1],
    Fox:[14,125,0,1], Squirrel:[13,70,0,1], Boar:[9,100,0,1], Frog:[8,30,0,1],
    Bluebird:[19,126,46,2], Butterfly:[8,55,15,2], Bee:[12,90,18,2], Trout:[9,26,0,2],
    'Moss blob':[10,680,0,1], 'Sporeling':[10,720,0,1], 'Stone brute':[8,740,0,1],
    'Nightwing':[21,940,45,3], 'Marsh wisp':[11,750,21,2], 'Thorn imp':[12,760,0,2],
    'Dire wolf':[18,900,0,2], 'Hollow shade':[10,880,9,2]
  };
  const animals=Object.keys(species).slice(0,12), monsters=Object.keys(species).slice(12);
  const sites=[-143,125,-322,344,-485,534];
  const fruitTrees=[-229,-56,175,-398,451];
  // The canopy and the place an apple lands share the same tree geometry.
  // Use a private seed so measuring a tree never advances the valley RNG.
  const treeHeights={'-229':103,'-249':84,'-56':66,'-202':53,'175':62,'269':88,'-274':130};
  const treeHeight=({x})=>treeHeights[x]??(62+Math.floor(rand({seed:x*x+1})*47));
  const appleOffsets=[-.26,.24,-.09,.32,.09,-.32];
  const appleX=(tree,slot)=>tree.x+appleOffsets[slot]*treeHeight(tree)*tree.size;
  const windfallX=tree=>appleX(tree,tree.windfall.slot);
  // Keep nests in the world even when the hens migrate or are killed.
  // Stable ids also let older saves add them without renumbering actors.
  const newNests=()=>[-182,185,380].map((x,i)=>({id:'nest'+i,x,eggs:0}));
  function creature(w,kind,x) {
    const spec=species[kind], bad=monsters.includes(kind);
    const a={kind,x,home:x,dir:rand(w)<.5?1:-1,alt:spec[2],goal:x,id:w.next++,
      group:bad?'monster':'animal',action:bad?'Lurking':'Wandering',cd:2+rand(w)*10,wait:rand(w)*1.7,life:kind==='Stone brute'?6:3,move:false};
    w.actors.push(a);
    return a;
  }
  function settler(w,x,i) {
    const a={id:w.next++,group:'person',kind:names[i],role:roles[i],style:i,x,alt:0,dir:i%2?-1:1,goal:x,move:false,action:'Looking around',cd:0,wait:0,life:10,hunger:15+rand(w)*40,task:null,load:''};
    w.actors.push(a);
    return a;
  }
  // Keep habitat and entry separate. The same arrival is visible to every
  // observer regardless of camera position, zoom or connection type.
  function enter(w,a,side,destination){
    a.x=side*entry;a.dir=-side;a.goal=destination;a.move=true;a.wait=0;
    a.enteredAt=w.tick;
    a.action=side<0?'Arriving from the west':'Arriving from the east';
    return a;
  }
  // A login releases only the pause caused by an empty visitors-only valley.
  // Recheck live actors on roster changes, including after loading a save.
  function setPaused(w,manual=w.paused&&!w.autoPaused){
    w.paused=manual;
    if(!w.visitorsOnly)return;
    w.autoPaused=!manual&&!w.actors.some(p=>p.agent&&!p.dead);
    if(w.autoPaused)w.paused=true;
  }
  function joinVillage(w,name){
    const side=w.next%2?1:-1;
    const a=enter(w,settler(w,side*edge,5),side,side*edge);
    initLife(w,a,visitorAge);
    // Set aside the patrol seed before the walk in. Wildlife and weather
    // can advance the world's random stream between an estimate and a job.
    a.route=newRoute(w,a);
    Object.assign(a,{kind:name,role:'AI villager',look:7,agent:true,duty:'sleep',
      travel:side*edge,delivered:{food:0,grain:0,wood:0,ore:0},completedCycles:{},hunger:0});
    if(w.visitorsOnly)setPaused(w);
    beginStory(w,a,'Joined Glenmoss as a visiting worker.','home');
    rollDay(w);tally(w,a);
    log(w,name+' is joining the village from the '+(side<0?'west.':'east.'),'home',a);
    return a;
  }
  function leaveVillage(w,a){
    if(!a?.agent||!w.actors.includes(a))return;
    rollDay(w);
    closeRow(w,a,'left');
    if(a.ration){w.food++;a.ration=false}
    w.actors=w.actors.filter(p=>p!==a);
    if(w.visitorsOnly)setPaused(w);
    log(w,a.kind+' left Glenmoss.','home',a);
    reviewVisitorOrders(w);
  }
  function immigrant(w,kind,home){
    const side=kind==='Trout'?pick(w,[-1,1]):Math.sign(home)||1;
    const a=enter(w,creature(w,kind,home),side,home);
    if(a.group==='animal')a.travel=home;
    if(kind==='Trout'){a.alt=97;a.action='Carried by an osprey'}
    return a;
  }
  const pitX=-42,mining=Work.mine,tunnelNames=['east','west'];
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
        if(walk(a,pitX,speed.toMine,0)){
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
        if(walk(a,pitX+d.offset,speed.tunnel,0)){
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
        if(walk(a,pitX,speed.haul,0))t.phase='up';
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
  function payIron(w,h){
    if(h.ironPaid)return true;
    if(w.mine.ore<1)return false;
    w.mine.ore--;w.mine.used++;
    h.ironPaid=true;
    return true;
  }
  function reinforce(w,h){
    delete h.ironPaid;
    h.armor=3;
    log(w,'The builders fitted iron braces to cottage '+(h.style+1)+'.','mine',h);
  }


  // Street posts are permanent. A porch lantern belongs to its cottage and
  // goes away with it. Use the actual wick positions for lighting and work.
  const minBurn=Math.round(8*hour/step),maxBurn=Math.round(10*hour/step);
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
      if(!l.lit||l.burnAt!==undefined)continue;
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
    const ordered=a.agent&&a.duty==='light_lantern';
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
      if(!w.timeLock&&time(w)<dawn&&Math.abs(t.x-a.x)/speed.lantern+workTicks.relight*step>(dawn-time(w))*workPerHour)return false;
      a.task=t;
    }
    const l=lanterns(w).find(l=>l.id===t.id);
    if(!l||!reachableLamp(w,l)){a.task=null;return false}
    a.action=t.label;
    if(!walk(a,t.x,speed.lantern,0))return true;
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

  function create(seed=Date.now()>>>0,{visitorsOnly=false}={}){
    const w={version:2,mine:newMine(0),seed,next:1,tick:0,weather:'Clear',changed:0,forecast:550,
      actors:[],houses:[],trees:[],crops:[],nests:newNests(),food:10,wood:5,grain:0,milled:0,blades:0,snow:0,events:[],fx:[],arrows:[],nextAttack:0,nextHunt:0,
      stats:{hunts:0,losses:0,breaches:0,injuries:0,harvests:0,built:0,repairs:0,visitors:0},speed:1,paused:false};
    // The initial stores cover two iron projects. Later loads have to be mined.
    w.mine.ore=2;
    sites.forEach((x,i)=>w.houses.push({id:w.next++,x,build:i===0?10:i===1?5:0,health:100,style:i}));
    [-601,-581,-554,-435,-416,-398,-377,-274,-249,-229,-202,-56,175,269,292,389,415,451,478,496,580,604].forEach((x,i)=>{
      w.trees.push({id:w.next++,x,size:1,fruit:fruitTrees.includes(x)?4:0,
        type:fruitTrees.includes(x)?'Apple':i%4===0?'Birch':(x<-360||x>310)?'Pine':'Oak',age:0,
        protected:[-274,-249,-229,-56,175,269,451,-398,-601,604].includes(x)});
    });
    for(const [x,type,count] of [[-98,'Wheat',5],[68,'Carrot',3],[90,'Pumpkin',2],[-366,'Tomato',2],[303,'Wheat',2],[242,'Tomato',2]]){
      for(let j=0;j<count;j++)w.crops.push({x:x+j*7,id:w.next++,type,growth:.4+.59*rand(w),water:.42+rand(w)*.5});
    }
    if(visitorsOnly){w.visitorsOnly=true;setPaused(w)}
    else [138,-106,5].forEach((x,i)=>settler(w,x,arrivals[i]));
    w.crops[0].growth=1;
    const starts={Rabbit:[59,-365,304],Deer:[-281,428],Hen:[-115,317],Sheep:[196],
      Fox:[-436],Squirrel:[-231],Boar:[514],Frog:[-19],Bluebird:[-179,321],
      Butterfly:[104,-378],Bee:[-64,252],Trout:[6,32]};
    for(const [kind,xs] of Object.entries(starts))for(const x of xs)creature(w,kind,x);
    initFamilies(w);
    if(visitorsOnly){
      log(w,'Glenmoss is open to MCP visitors.','home',w.houses[0]);
      chapter(w,'An empty village','A cottage, garden and mine await the first visitors.','home',w.houses[0]);
    }else{
      log(w,'The village has begun work on a second cottage.','home',w.houses[1]);
      log(w,'Pip planted wheat beside the apple grove.','leaf',w.crops[0]);
      chapter(w,'The founding of Glenmoss','Rowan, Pip and Ash settled in the valley.','home',w.houses[0]);
    }
    return initLanterns(w);
  }
  // The journal stores the rendered text, including in lives no longer on the map.
  // Update those fields only, without replaying events or touching identities.
  function renameVillage(w){
    function update(entries){
      for(const e of entries??[]){
        if(e.msg)e.msg=e.msg.replaceAll('Mossvale','Glenmoss');
      }
    }
    update(w.events);
    update(w.family?.history);
    update(w.family?.chronicle);
    for(const e of w.family?.chronicle??[]){
      if(e.name)e.name=e.name.replaceAll('Mossvale','Glenmoss');
    }
    for(const group of [w.actors,w.family?.graves,w.family?.archive]){
      for(const p of group??[])update(p.story?.entries);
    }
  }
  function restore(w,now){
    if(!w||!Array.isArray(w.actors)||![1,2].includes(w.version))throw Error('Unrecognized save file');
    if(w.visitorsOnly)setPaused(w);
    renameVillage(w);
    for(const r of Object.values(w.daily?.rows||{})){
      if(r.visitor&&!r.outcome&&!w.actors.some(a=>a.id===r.id))closeRow(w,r,'left');
    }
    for(const a of w.actors)if(a.kind==='Frog'&&(a.bed||a.resting)){
      leaveBed(a);a.action='Hopping';
    }
    // Old saves stored time until automatic recovery. Give those villagers
    // the full rescue window once, without resetting new saves on reload.
    if(w.stats.rescues===undefined)for(const p of w.actors)if(p.down){
      p.down=woundTicks;p.action=woundStatus(p);
    }
    restoreMine(w);
    w.nests??=newNests();
    // Apply frost to pre-1.40 saves before the real calendar can thaw them.
    seasonalHarvest(w);
    if(w.localClock)refreshClock(w,now);
    if(w.localClock||w.timeLock)w.phaseStart??=w.tick;
    refreshSeason(w,now);
    if(dark(w))pauseFuneral(w);
    // Older raiding brutes started at nine HP. Keep injuries on load.
    for(const a of w.actors)if(a.group==='monster'){
      a.life=Math.min(a.life,monsterMaxLife);
      if(a.retreat&&a.life>boltDamage){
        endRetreat(a);a.action='Regrouping';a.move=false;
      }
    }
    // Older saves can contain a daytime lamp round, even while paused.
    for(const a of w.actors)if(a.task?.job==='relight'&&(!lampTime(w)||a.inside)){
      a.task=null;a.move=false;a.action=a.inside?'Sheltering':'Ending lantern rounds';
    }
    if(w.version===2)return initLanterns(initFamilies(w));
    // Keep the original landscape, residents' identities, inventories, clock and journal.
    const people=w.actors.filter(a=>a.group==='person');
    const keep=arrivals.slice(0,Math.min(6,Math.ceil(people.length/2)));
    const counts={};
    w.actors=w.actors.filter(a=>{
      if(a.group==='person'){
        a.task=null;a.load='';a.wait=0;
        return keep.includes(a.style);
      }
      if(a.group==='monster')return true;
      counts[a.kind]=(counts[a.kind]||0)+1;
      return counts[a.kind]<=species[a.kind][3];
    });
    w.version=2;w.arrows=[];w.nextHunt=w.tick;
    Object.assign(w.stats,{hunts:0,losses:0,breaches:0,injuries:0});
    return initLanterns(initFamilies(w));
  }
  const villagerRunSpeed=speed.run;
  function walk(a,x,v,stop=1) {
    if(a.group==='person')v=Work.personSpeed(a.age,v);
    a.goal=clamp(x,-edge,edge);
    const d=a.goal-a.x;
    a.move=Math.abs(d)>stop;
    if (a.move) {a.dir=Math.sign(d);a.x+=a.dir*Math.min(Math.abs(d),v*step)}
    return !a.move;
  }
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
  const boltDamage=2,retreatTicks=30/step,monsterMaxLife=8;
  function feedMonster(w,a){
    if(a?.group!=='monster'||a.dead||a.life>=monsterMaxLife)return;
    a.life=Math.min(monsterMaxLife,a.life+1);
    effect(w,a,'heart',monsterHeights[a.kind]+4);
    if(a.retreat&&a.life>boltDamage)endRetreat(a);
  }
  const hostile=a=>a.group==='monster'&&!a.dead&&!a.retreat;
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
    if(a.agent&&attacker.group==='monster'&&a.duty==='eat_supper'){
      failDuty(a,'Cannot eat supper while under attack by a '+attacker.kind+'.');
      a.action='Under attack';
    }
    if(a.life>0){
      if(exhausted(a)&&attacker.group==='monster'){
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
        a.fear={friendly:true,shooter:attacker.kind,since:w.tick,until:w.tick+30,goal:a.x+dir*room(dir)};
        a.wait=0;a.action='Fleeing friendly fire';
      }
      if(a.group==='monster'){
        // Remember the source of the actual hit, including intercepted shots.
        if(!attacker.dead&&attacker.id!==a.id)a.attacker=attacker.id;
        delete a.prey;delete a.lastHouse;delete a.patrol;
        a.wait=0;
        if(a.life<=boltDamage&&!a.retreat){
          a.retreat=Math.sign(a.x-(shot?.x??attacker.x))||-a.dir;
          delete a.warned;delete a.swing;
          a.action='Retreating '+(a.retreat<0?'west':'east');
          log(w,'A wounded '+a.kind.toLowerCase()+' is retreating '+(a.retreat<0?'west.':'east.'),'shield',a);
        }
      }
      return;
    }
    if(a.group==='person'){
      knockDown(w,a,'wounds');
      a.struckBy=shot?attacker.kind+'’s bolt':attacker.kind;
      if(attacker.group==='monster')a.woundedBy=attacker.id;
      memory(w,a,'Struck down by '+(shot?attacker.kind+'’s bolt':'a '+attacker.kind.toLowerCase())+'.','shield');
      if(!stray)log(w,attacker.kind+' struck down '+a.kind+'.','shield',a);
      return;
    }
    a.dead=true;
    feedMonster(w,attacker);
    if(a.group==='monster'){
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
  // One world pixel is one sprite pixel. The rail sits at shoulder height.
  const crossbowRange=150,boltSpeed=22;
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
    a.dir=Math.sign(dx)||a.dir;
    // Measure range before walk() clamps its destination at the valley edge.
    // When a moving target slips out of range, close the gap before stopping.
    if(Math.abs(dx)>crossbowRange||a.closingOn===target.id&&Math.abs(dx)>crossbowRange-16&&
        !(ready&&a.cd<=0)){
      a.closingOn=target.id;
      walk(a,target.x,pace,0);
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
        walk(a,target.x,pace,0);
        a.action='Seeking a clear shot';
        return false;
      }
      // Freeze the aim on release. A moving target can dodge a real bolt,
      // and people and animals can still cross in front of it.
      a.pitch=aim.pitch;
      if(aim.rail)strikeBolt(w,aim.shot,aim.rail,a);
      else w.arrows.push(aim.shot);
      a.shot=a.swing=w.tick;
      a.cd=defending?1.35:1.65;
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
  function actorY(a,t){
    if(a.depth>0)return Math.round(a.depth);
    const k=a.kind,y=(k==='Trout'?0:ground(a.x))-a.alt;
    if(a.resting)return Math.round(y);
    const hop=a.move?Math.abs(Math.sin(t*6+a.id))*(k==='Rabbit'||k==='Frog'||k==='Moss blob'?4:1):0;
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
    Rabbit:[9,7],Deer:[12,11],Hen:[9,8],Sheep:[12,9],Fox:[11,7],Squirrel:[7,7],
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
        if(a.resting)height=Math.min(height,a.kind==='Deer'?9:6);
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
  function nearestHome(w,x){
    return nearest(w.houses,x,safeHome);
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
  function attackWall(w,a,h,side){
    // Count contact time on the cottage, once per simulation tick across all
    // attackers. A partial second survives interruptions and save/reload.
    if(h.attackedAt===w.tick)return;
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
  const exhausted=p=>!!p.down&&p.downCause==='exhaustion';
  const exposed=b=>!b.dead&&!b.hidden&&!b.inside&&!b.depth&&(!b.down||exhausted(b));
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
      if(!walk(a,a.refuge,speed,0))return true;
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
    if(walk(a,a.patrol,v)){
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
      const close=walk(a,prey.x,pace,12);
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
        if(walk(a,c.x,v,4)&&a.cd<=0){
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
      if(walk(a,h.x+side*31,pace,1)){
        a.action='Attacking cottage '+(h.style+1);a.dir=-side;
        if(fly)a.alt=Math.min(10,fly);
        if(a.cd<=0)attackWall(w,a,h,side);
      }
    }else roam(w,a,v,range);
  }

  function wander(w,a,v,range,label){
    if(a.wait>0){a.move=false;return}
    a.action=label;
    if(walk(a,a.goal,v)){
      a.goal=clamp(a.home+(rand(w)*2-1)*range,-edge,edge);
      a.wait=rand(w)*2;
      if(a.kind==='Frog')a.goal=a.home<12?clamp(a.goal,-44,-16):clamp(a.goal,50,72);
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
      if(!walk(a,landing,36,0))return;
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
  const scorched=(w,x)=>w.trees.some(t=>t.fire&&Math.abs(t.x-x)<25)||
    w.houses.some(h=>h.fire&&Math.abs(h.x-x)<39);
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
  function leaveBed(a){
    delete a.bed;delete a.resting;
    a.goal=a.agent?a.x:a.home;a.wait=0;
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
      const arrived=walk(a,bed.x,Math.max(v,11),0);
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
  function flee(w,a,foe,v,fly){
    if(a.bed)leaveBed(a);
    if(!a.flight){
      const distance=sprint[a.kind];
      let dir=Math.sign(a.x-foe.x)||foe.dir||1;
      // If boxed in at the boundary, make one break toward open country.
      if(edge-dir*a.x<Math.min(60,distance*.55))dir=-dir;
      a.flight={x:clamp(a.x+dir*distance,-edge,edge),kind:foe.kind};
      a.startled=w.tick;a.wait=0;
    }
    const threat=a.flight.kind;
    a.action='Fleeing a '+threat.toLowerCase();
    a.alt=fly?fly+12:0;
    if(walk(a,a.flight.x,Math.max(17,v*(a.kind==='Fox'?2.5:2.3)),0)){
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
      if(walk(a,a.home<12?-21:53,v,0)){
        if(w.tick-(a.croak??-100)>15)a.croak=w.tick;
        a.action='Calling from the reeds';
      }
      return;
    }
    if(a.wait>0){a.move=false;return}
    a.action='Hopping';
    if(!walk(a,a.goal,v,0))return;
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
    if(!walk(a,nest.x,11,0))return true;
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
  function wildlife(w,a) {
    const [v,range,fly]=species[a.kind], k=a.kind;
    const night=dark(w);
    const shelter=(night&&k!=='Frog')||((wet(w)||season(w)==='Winter'&&k==='Butterfly')&&
      ['Bluebird','Bee','Butterfly','Hen','Sheep','Squirrel'].includes(k));
    if(a.bed&&(!shelter||!night&&a.travel!==undefined))leaveBed(a);
    if(k==='Frog'&&!night&&a.nextCall!==undefined){
      delete a.nextCall;delete a.croak;
      a.wait=0;a.goal=a.home;
    }
    if(k==='Trout'){
      if(a.travel!==undefined){flyIn(w,a);return}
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
      (!night&&!hunter&&b.kind==='Fox'&&['Hen','Rabbit','Squirrel'].includes(k))),37);
    if(k==='Hen'){
      if(!a.flight&&!foe&&!night&&layEgg(w,a))return;
      delete a.nesting;
    }
    if(a.flight||foe)return flee(w,a,foe,v,fly);
    // Migrants reach the visible valley, then bed down before finishing
    // their journey in the morning. Never interrupt an osprey's flight.
    if(shelter&&(a.travel===undefined||night&&Math.abs(a.x)<=edge)&&settle(w,a,v,fly))return;
    if(a.travel!==undefined){
      a.alt=fly;
      a.action=fly?'Flying into the valley':'Entering the valley';
      if(!walk(a,a.travel,Math.max(16,v*1.6),3))return;
      delete a.travel;
    }
    if(Math.abs(a.x)>595){a.action='Returning home';walk(a,clamp(a.home,-520,520),v*1.9);return}
    if(k==='Frog'&&a.cd<=0){
      const insect=nearest(w.actors,a.x,b=>['Bee','Butterfly'].includes(b.kind)&&!b.hidden&&(!night||!b.bed)&&!b.dead&&b.alt<=16,8);
      if(insect){
        insect.dead=true;effect(w,insect,'pollen',2,'catch');a.action='Catching insects';a.move=false;a.cd=50;a.wait=2;return;
      }
    }
    if(k==='Frog'&&night)return frogNight(w,a,v);
    if(hunter){
      const prey=nearest(w.actors,a.x,b=>!b.dead&&['Hen','Rabbit','Squirrel'].includes(b.kind),63);
      if(prey){
        a.action='Chasing a '+prey.kind.toLowerCase();
        if(walk(a,prey.x,v*1.7,5)&&a.cd<=0) {damage(w,prey,1,a);a.cd=3.8}
        return;
      }
    }
    a.alt=fly;
    if(k==='Bee'||k==='Butterfly'||k==='Bluebird'){
      if(a.cd<=0){
        const c=nearest(w.crops,a.x,c=>c.growth>.01&&c.growth<.95,135);
        if(c){
          a.action=k==='Bluebird'?'Catching insects':'Pollinating '+c.type.toLowerCase();
          a.alt=Math.min(fly,10+Math.abs(a.x-c.x)*.55);
          if(walk(a,c.x,v,2)){
            a.goal=a.home;c.growth=Math.min(1,c.growth+.09);
            // A pollinator can ripen a crop after the gardener's turn.
            if(!growing(c))for(const p of w.actors)if(p.task?.id===c.id)checkFieldwork(w,p);
            effect(w,c,'pollen',14,k==='Bluebird'?'catch':k);a.cd=8+rand(w)*14;
          }
          return;
        }
        a.cd=3;
      }
    }else if(a.cd<=0&&['Rabbit','Boar','Deer','Hen','Sheep','Squirrel'].includes(k)){
      const tree=nearest(w.trees,a.x,suitableSite.pick_apples,45);
      const crop=nearest(w.crops,a.x,c=>c.growth>.54,54);
      const food=tree||crop;
      if(food){
        a.action=tree?'Eating fallen apples':'Nibbling '+crop.type.toLowerCase();
        const target=tree?.windfall?windfallX(tree):food.x+(a.id%5-2)*2;
        if(walk(a,target,v,4)){
          if(tree?.windfall)delete tree.windfall;
          else if(tree)tree.fruit--;
          else crop.growth-=.28;
          a.goal=a.home;
          effect(w,a,'leaf',6,'crunch'); a.cd=22+rand(w)*24;a.wait=1.8;
          if(!tree&&rand(w)<.42)log(w,'A '+k.toLowerCase()+' nibbled the '+crop.type.toLowerCase()+' patch.','paw',a);
        }
        return;
      }
    }
    wander(w,a,v,range,fly?'Fluttering':hunter?'Prowling':k==='Frog'?'Hopping':'Foraging');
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
    if(!walk(a,r.x,Work.workSpeed(r.pace,a.hunger)))return;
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

  const needsFood=w=>w.food<=30;
  const ripeCones=(w,t)=>t.type==='Pine'&&t.size>=1&&!t.fire&&w.tick>=(t.nextCones||0);
  const harvestGrowth=.94;
  const growing=c=>c.growth>0&&c.growth<harvestGrowth;
  const needsRepair=h=>h.build===10&&!h.fire&&(h.repairTicks!==undefined||h.health<86||h.scorch||h.tiles);
  // Count sites before checking reservations and materials. Use these
  // same criteria for MCP observations and the worker's destination.
  const suitableSite={
    build:h=>h.build<10&&h.burnedAt===undefined,
    rebuild:h=>h.burnedAt!==undefined,
    repair:h=>needsRepair(h)||h.build===10&&!h.fire&&h.health<100,
    chop_wood:t=>!t.fire&&t.size>=1&&!t.protected,
    pick_apples:t=>!t.fire&&appleCount(t)>0,
    collect_eggs:n=>n.eggs>0,
    harvest:c=>c.growth>=harvestGrowth,
    plant:c=>c.growth===0,
    water:c=>c.water<1&&growing(c),
    weed:growing,
    sleep:safeHome
  };
  const isProject=id=>id==='build'||id==='rebuild'||id==='repair';
  const cottageByNumber=(w,n)=>w.houses.find(h=>h.style+1===n);
  function cottageIssue(w,id,n){
    if(n===undefined)return;
    if(!isProject(id)&&id!=='fight_fire')return 'The '+id+' duty does not accept a cottage number.';
    const h=cottageByNumber(w,n);
    if(!h)return 'There is no cottage '+n+'.';
    const name='Cottage '+n;
    if(id==='fight_fire')return h.fire?undefined:name+' is not on fire.';
    if(h.fire)return name+' is on fire.';
    if(suitableSite[id](h))return;
    if(h.burnedAt!==undefined)return name+' was destroyed.';
    if(h.build<10)return name+' is still under construction.';
    return name+(id==='repair'?' needs no repairs.':' is already standing.');
  }
  const matchesSite=(a,id,h)=>a.duty!==id||a.dutyCottage===undefined||h.style+1===a.dutyCottage;
  function projectSites(w,id,cottage){
    if(cottage!==undefined){
      const h=cottageByNumber(w,cottage);
      return h&&suitableSite[id](h)?[h]:[];
    }
    const sites=w.houses.filter(suitableSite[id]);
    if(id==='build')sites.splice(1); // Automatic expansion starts at the first open plot.
    return sites;
  }
  const nextSection=h=>({timber:h.repairTicks===undefined?1:0,iron:h.ironPaid?0:1});
  const siteOpen=(w,a,b)=>!w.actors.some(p=>p!==a&&p.task?.id===b.id);
  function checkFieldwork(w,a){
    const t=a.task;
    if(t?.job!=='water'&&t?.job!=='tend')return;
    if(w.crops.some(c=>c.id===t.id&&growing(c)))return;
    a.task=null;a.move=false;a.action='Checking the fields';
  }
  // Prefer a rebuild we can finish now. If none is affordable, minimize
  // the timber still needed. Include travel when breaking ties.
  function rebuildTarget(w,a,ruins,directed){
    let target,shortage=Infinity,soonest=Infinity;
    for(const h of ruins){
      if(h.fire||!directed&&w.tick<h.burnedAt+45)continue;
      const cost=projectCost(h,'rebuild');
      if(cost.iron>w.mine.ore||!w.wood&&h.repairTicks===undefined)continue;
      const missing=Math.max(0,cost.timber-w.wood);
      const ticks=Work.walkTicks(h.x-a.x,speed.walk,a.age)+Work.constructionTicks(h);
      if(missing<shortage||missing===shortage&&ticks<soonest){
        target=h;shortage=missing;soonest=ticks;
      }
    }
    return target;
  }
  // A plot, nest, tree or construction site belongs to one worker at a time.
  // Construct the actual jobs here so reservations, coordinates and work
  // are the same for a resident's choice and an explicit visitor order.
  function siteTasks(w,a,directed=false){
    const open=b=>siteOpen(w,a,b);
    const ruins=w.houses.filter(h=>suitableSite.rebuild(h)&&matchesSite(a,'rebuild',h)&&open(h));
    const rebuild=rebuildTarget(w,a,ruins,directed);
    const site=directed?w.houses.find(h=>suitableSite.build(h)&&matchesSite(a,'build',h)):
      !ruins.length&&w.houses.find(h=>h.build<10);
    const supplied=h=>h.ironPaid||w.mine.ore>=1;
    const ready=site&&supplied(site)&&site.burnedAt===undefined&&(directed||site.build>0||w.food>=7);
    const damaged=h=>(directed?suitableSite.repair(h)&&matchesSite(a,'repair',h):needsRepair(h))&&
      open(h)&&supplied(h)&&(h.repairTicks!==undefined||w.wood);
    const breach=nearest(w.houses,a.x,h=>h.health<=5&&damaged(h));
    const repair=breach||nearest(w.houses,a.x,damaged);
    const find=(sites,id)=>nearest(sites,a.x,b=>suitableSite[id](b)&&open(b));
    const tree=find(w.trees,'chop_wood');
    const plots=farmPlots(w);
    const ripe=(directed||needsFood(w))&&find(plots,'harvest');
    const dry=directed?find(plots,'water'):nearest(plots,a.x,c=>open(c)&&c.water<.43&&growing(c));
    const empty=find(plots,'plant');
    const orchard=directed?find(w.trees,'pick_apples'):needsFood(w)&&nearest(w.trees,a.x,t=>readyOrchard(t)&&open(t));
    const nest=(directed||needsFood(w))&&find(w.nests,'collect_eggs');
    // A real, finite fallback for long winters. Reserve trees just like
    // picking apples so a woodcutter cannot claim the same one.
    const pine=!directed&&w.food<=5&&season(w)==='Winter'&&
      nearest(w.trees,a.x,t=>ripeCones(w,t)&&open(t));
    const bed=find(plots,'weed');
    const jobs={};
    const offer=(duty,target,label)=>jobs[duty]=siteTask(w,duty,target,label);
    if(ripe)offer('harvest',ripe,'Harvesting '+ripe.type.toLowerCase());
    if(orchard){
      const task=offer('pick_apples',orchard,orchard.fruit?'Picking apples':'Gathering a fallen apple');
      if(!orchard.fruit)task.x=windfallX(orchard);
    }
    if(nest)offer('collect_eggs',nest,'Collecting eggs');
    if(pine)jobs.cones={...siteTask(w,'pick_apples',pine,'Gathering pine nuts'),cones:true};
    if(empty)offer('plant',empty,'Planting '+empty.type.toLowerCase());
    if(dry)offer('water',dry,'Watering '+dry.type.toLowerCase());
    if(bed)offer('weed',bed,'Weeding '+bed.type.toLowerCase());
    if(tree)offer('chop_wood',tree,'Chopping timber');
    if(repair)offer('repair',repair,directed?'Repairing cottage '+(repair.style+1):'Repairing a cottage');
    if(rebuild)offer('rebuild',rebuild,'Rebuilding cottage '+(rebuild.style+1));
    if(ready&&w.wood&&open(site))
      offer('build',site,directed?'Building cottage '+(site.style+1):'Building a cottage');
    // Residents patch breaches first, but the carpenter can finish the last
    // section of a new home before making minor repairs.
    const finishFirst=site?.build===9&&repair?.health>40;
    const repairFirst=repair&&(breach||!ready||!open(site)||(a.role==='Carpenter'&&!finishFirst));
    return {jobs,hasRuin:ruins.length>0,repairFirst};
  }
  // The catalog stays fixed. An order may have to wait for a site
  // or the safe end of a shift before it can become a task.
  const standby={sleep:'Looking for a reading spot',fight_fire:'Watching for fires',
    rescue:'Standing by to help the fallen',attend_funeral:'Waiting for a funeral',
    light_lantern:'Checking the lanterns',eat_supper:'Waiting for supper'};
  const responds=(a,duty)=>!a.agent||a.duty===duty;
  const minNap=hour/step;
  function idle(a){
    a.duty='sleep';a.style=5;a.wait=0;
    delete a.order;delete a.conflict;delete a.ticket;
    delete a.dutyCottage;delete a.projectId;
    delete a.rested;delete a.fireTarget;delete a.doused;
  }
  function failDuty(a,reason){
    a.failedDuty={requestedDuty:a.duty,reason};
    if(a.dutyCottage!==undefined)a.failedDuty.cottage=a.dutyCottage;
    // Bring existing goods home, but never credit a failed order. A
    // different load or mine shift preceding this order still has its owner.
    if(a.cargo?.duty===a.duty)delete a.cargo.duty;
    if(a.task?.job===dutyJobs[a.duty]||a.task?.job==='watch')a.task=null;
    idle(a);
  }
  function stopUnsafeDuty(w,a){
    if(a.fear?.mode==='cower'&&dutyHold(a)){
      failDuty(a,'Cowering from a '+a.fear.kind+'.');
    }else if(a.duty==='eat_supper'){
      if(a.task?.blockedBy){
        failDuty(a,'Cannot reach supper. A '+a.task.blockedBy+' is blocking the mine entrance.');
      }else if(a.fear&&!a.fear.friendly){
        if(!a.inside||!w.houses.some(h=>safeHome(h)&&Math.abs(h.x-a.x)<=3))
          failDuty(a,'Cannot reach supper while under attack by a '+a.fear.kind+'.');
        else if(!mealAvailable(w))
          failDuty(a,'Hiding from a '+a.fear.kind+'. No food is available for supper.');
      }
    }
  }
  function projectShortage(w,a){
    if(w.wood&&w.mine.ore)return;
    let blocked;
    for(const h of projectSites(w,a.duty,a.dutyCottage)){
      if(h.fire)continue;
      const cost=nextSection(h);
      const timber=cost.timber>w.wood,iron=cost.iron>w.mine.ore;
      // An affordable site can still have a worker. That is a claim wait.
      if(!timber&&!iron)return;
      if(!siteOpen(w,a,h))continue;
      if(!blocked||h.id===a.projectId||
          blocked.h.id!==a.projectId&&blocked.timber&&blocked.iron)blocked={h,timber,iron};
    }
    if(!blocked)return;
    const {h,timber,iron}=blocked;
    const missing=timber&&iron?'timber and iron':timber?'timber':'iron';
    return 'Cannot '+a.duty+' cottage '+(h.style+1)+'. Missing '+missing+' for the next step.';
  }
  function checkVisitorWork(w,a){
    // A blaze can clear the actual task before the end-of-tick supply
    // check. While that site burns, let the interruption name it instead
    // of reporting a shortage at an unrelated cottage.
    if(isProject(a.duty)){
      if(a.task?.job===dutyJobs[a.duty])a.projectId=a.task.id;
      const site=a.projectId&&w.houses.find(h=>h.id===a.projectId);
      if(site?.fire)return;
      if(site&&!suitableSite[a.duty](site)&&a.dutyCottage===undefined){
        delete a.projectId;
        return;
      }
    }
    if(a.dutyCottage!==undefined){
      const issue=cottageIssue(w,a.duty,a.dutyCottage);
      if(issue){
        failDuty(a,issue);
        a.action='Worksite unavailable';a.move=false;
        return;
      }
    }
    // Finish an earlier shift or delivery first. It may supply this order.
    if(a.down||a.fear||a.cargo||a.task?.job==='mine'||a.task?.job==='collect')return;
    let reason;
    if(isProject(a.duty))reason=projectShortage(w,a);
    else if(a.duty==='eat_supper'&&!mealAvailable(w)){
      reason='No food is available for supper. '+(w.food?'All remaining food is reserved for hunger rescues.':'The pantry is empty.');
    }else if(a.duty==='rescue'&&!w.food){
      const patients=patientsByUrgency(w).filter(p=>p!==a&&siteOpen(w,a,p));
      if(patients.length&&patients.every(p=>p.downCause==='hunger'))
        reason='Cannot treat '+patients[0].kind+' for starvation. The pantry has no food.';
    }
    if(!reason)return;
    failDuty(a,reason);
    a.action='Out of supplies';a.move=false;
  }
  function completed(w,a,id){
    const row=tally(w,a);
    row.cycles++;
    if(!a.agent)return;
    if(a.order&&a.duty===id){
      row.estimates++;
      row.errorMs+=a.order.elapsedMs-a.order.estimate*1000;
      delete a.order;
    }
    a.completedCycles[id]=(a.completedCycles[id]||0)+1;
    if(id==='sleep')return;
    a.lastCompletedDuty=id;
    // A delivery can finish after the client has queued a different order.
    if(a.duty===id)idle(a);
  }
  const guardRecovery=6;
  function dutyHold(a,duty=a.duty){
    if(a.down||a.cargo||a.depth||a.task?.job==='mine'&&a.task.phase!=='approach'||a.task?.job==='collect')return true;
    if(!a.fear)return false;
    if(a.fear.friendly)return true;
    // A visitor can take up the crossbow once healthy or meet their own
    // needs under cover. Other orders still wait for the danger to pass.
    if(duty==='guard')return a.life<guardRecovery;
    return !a.inside||duty!=='sleep'&&duty!=='eat_supper';
  }
  // Protect the last portion for each starving patient while aid is on the way.
  function reservedMeals(w){
    let count=0;
    for(const p of w.actors)if(p.downCause==='hunger'&&p.down&&!p.dead)count++;
    return Math.min(count,w.food);
  }
  const mealAvailable=w=>w.food>0&&w.food>reservedMeals(w);
  // Pack one real portion on the way out. Going past the door underground,
  // sleeping, eating and unloading at the door never draw another portion.
  function packRation(w,a,from){
    if(!a.move||a.down||a.depth||a.inside||w.food<2||a.task?.job==='eat')return;
    if(Math.abs(from-220)>3&&!w.houses.some(h=>safeHome(h)&&Math.abs(from-h.x)<=3))return;
    // Leave at least one shared meal and protect patients and current diners.
    const diners=w.actors.filter(p=>p.task?.job==='eat'&&!p.down&&!p.dead).length;
    if(w.food<=reservedMeals(w)+Math.max(1,diners))return;
    w.food--;a.ration=true;
  }
  function eatRation(w,a){
    a.ration=false;a.hunger=0;
    effect(w,a,'heart',23);
    log(w,a.kind+' ate their last ration to avoid starvation.','heart',a);
    // No second helping if the emergency meal overtook a supper order.
    // A load, mine shift or escape in progress is independent of the ration.
    if(a.task?.job==='eat')a.task=null;
    if(a.agent&&a.duty==='eat_supper')completed(w,a,'eat_supper');
  }
  const supperTask=home=>({job:'eat',x:home?.x??220,label:'Eating supper'});
  const sleepTask=h=>({job:'sleep',x:h.x,label:'Heading to cottage '+(h.style+1)+' to sleep'});
  function endBedWalk(a){
    if(!a.bedWalk)return;
    a.rest=a.bedWalk.unassisted;
    delete a.bedWalk;
  }
  // Recheck the remaining distance after each step. Store ordinary stamina
  // separately so the walking allowance cannot carry over to another job.
  function enterCottage(w,a,home,pace,toSleep){
    const reach=3;
    if(!walk(a,home.x,pace,reach)){
      if(toSleep){
        const remaining=Math.max(0,Math.abs(home.x-a.x)-reach);
        // Count this step and the tick to enter, plus future walking ticks.
        const needed=(2+Work.travelTicks(w,a,remaining,pace,1))*restLoss;
        if(a.rest<needed||a.hunger>=100){
          a.bedWalk={unassisted:Work.afterAwake(a.rest)};
          a.rest=Math.max(a.rest,needed);
        }
      }
      return false;
    }
    hideIn(w,a);
    return true;
  }
  function sleepAt(w,a,home){
    if(!enterCottage(w,a,home,speed.home,true))return false;
    a.action='Sleeping in cottage '+(home.style+1);
    return true;
  }
  function sleepVisitor(w,a,home){
    // Recheck shelter every tick. A reading spot never reserves a job,
    // earns sleep credit or delays the walk back to a safe cottage.
    a.wait=0;
    if(!home){
      a.task=null;
      if(!settle(w,a,speed.leisure,0)){a.action='Watching the sky';a.move=false}
      return;
    }
    if(a.bed)leaveBed(a);
    if(a.task?.job!=='sleep')a.task=sleepTask(home);
    else if(a.task.x!==home.x){
      const destination=w.houses.find(h=>h.x===a.task.x&&safeHome(h));
      if(destination)home=destination;
      else a.task=sleepTask(home);
    }
    a.action=a.task.label;
    if(sleepAt(w,a,home))a.task.work=(a.task.work||0)+1;
  }
  // Alternate breaks per visitor. Previews can predict the destination
  // without reserving a reading spot or advancing the world's random stream.
  const strollStops=[16,...hedges].map(x=>({x}));
  function leisureTask(w,a){
    const turn=(a.id??w.next)+(a.completedCycles?.auto||0);
    const seat=turn%2===0&&chooseBed(w,a);
    if(seat)return {job:'leisure',activity:'read',x:seat.x,label:standby.sleep,work:0};
    const goal=nearest(strollStops,a.x,p=>Math.abs(p.x-a.x)>=55&&!scorched(w,p.x));
    return {job:'leisure',activity:'stroll',x:goal?.x??a.x,label:'Taking a stroll',work:0};
  }
  function takeBreak(w,a){
    let t=a.task;
    if(t?.job!=='leisure'||t.activity==='stroll'&&scorched(w,t.x))t=a.task=leisureTask(w,a);
    if(t.activity==='read'){
      if(settle(w,a,speed.leisure,0)){
        t.x=a.bed.x;
        if(!a.resting)return;
      }else{a.move=false;a.action='Watching the sky'}
    }else{
      a.action=t.label;
      if(!walk(a,t.x,speed.leisure,4))return;
      a.action=t.x===16?'Watching the stream':'Watching the clouds';
    }
    if(++t.work<workTicks.leisure)return;
    if(a.bed)leaveBed(a);
    a.task=null;a.action='Finishing a break';
    completed(w,a,'auto');
  }
  // Listing targets never reserves a site or consumes random numbers.
  function dutyTasks(w,a,preview=false){
    if(!a.agent||a.dead||(!preview&&dutyHold(a)))return {};
    const {jobs}=siteTasks(w,a,true);
    jobs.auto=leisureTask(w,a);
    jobs.guard={label:'Patrol and defend the village'};
    if(preview){
      // Predict the next leg without advancing the worker's patrol RNG.
      const scout={id:a.id??w.next,x:clamp(a.x,-edge,edge),patrolSide:a.patrolSide,
        route:a.route&&{...a.route}};
      planPatrol(w,scout);
      jobs.guard.x=scout.route.x;
      jobs.guard.pace=scout.route.pace;
      // A preview can point to an incident without reserving a patient,
      // bucket or graveside before next tick's dispatch.
      const fire=fireTarget(w,a);
      if(fire)jobs.fight_fire={id:fire.id,x:fire.x,label:'Put out the fire at '+fireName(fire)};
      const patient=patientsByUrgency(w).find(p=>p!==a&&canReachPatient(w,a,p)&&
        !w.actors.some(b=>b!==a&&b.task?.job==='rescue'&&b.task.id===p.id));
      if(patient)jobs.rescue={id:patient.id,x:patient.x,label:'Help '+patient.kind+' up'};
      if(w.funeral&&clearProcession(w,a,w.funeral))
        jobs.attend_funeral={x:w.funeral.x,label:'Mourn '+w.funeral.name};
    }
    const home=nearestHome(w,a.x);
    if(home)jobs.sleep=sleepTask(home);
    if(mealAvailable(w))jobs.eat_supper=supperTask(home);
    const lamp=lampTask(w,a);
    if(lamp)jobs.light_lantern=lamp;
    const shift=miningTask(w,a,true);
    if(shift)jobs.mine=shift;
    return jobs;
  }
  // A lease lives on the actual work task. Abandoning a task releases its
  // site without a second reservation table or an arbitrary time limit.
  function workClaim(w,p){
    if(p.dead)return;
    const t=p.task;
    let duty=exclusive[t?.job],site;
    const index=tunnelIndex(p);
    if(index!==undefined){
      site=tunnelNames[index]+' tunnel';duty='mine';
    }else if(!duty)return;
    else if(duty==='build'||duty==='repair'){
      const h=w.houses.find(b=>b.id===t.id);
      if(!h)return;
      if(h.burnedAt!==undefined)duty='rebuild';
      site='cottage '+(h.style+1);
    }else if(duty==='light_lantern')site=lanterns(w,true).find(l=>l.id===t.id)?.name;
    else if(duty==='rescue')site='aid for '+w.actors.find(a=>a.id===t.id)?.kind;
    else if(duty==='collect_eggs')site='nest at '+t.x;
    else site=(['pick','fell'].includes(t.job)?'tree':'plot')+' at '+t.x;
    return {site,duty:t?.cones?'gather_pine_nuts':duty,owner:p.kind,sinceTick:t?.claimedAt??null};
  }
  function conflict(w,a){
    if(dutyHold(a)||a.task&&a.task.job!=='watch')return;
    const id=a.duty;
    if(id==='mine'){
      const tunnels=mineTunnels(w);
      if(tunnels.east&&tunnels.west)return {site:'mine',duty:'mine',tunnels};
      return;
    }
    if(id==='sleep')return;
    let targets;
    if(id==='rescue')targets=patientsByUrgency(w).filter(p=>p!==a&&canReachPatient(w,a,p));
    else if(id==='light_lantern')targets=lanterns(w).filter(l=>reachableLamp(w,l));
    else if(isProject(id))targets=projectSites(w,id,a.dutyCottage);
    else if(suitableSite[id]){
      const sites=id==='collect_eggs'?w.nests:['pick_apples','chop_wood'].includes(id)?w.trees:farmPlots(w);
      targets=sites.filter(suitableSite[id]);
    }else return;
    if(!targets.length)return;
    const owners=targets.map(t=>w.actors.find(p=>!p.dead&&p!==a&&p.task?.id===t.id&&exclusive[p.task.job]));
    if(owners.every(Boolean))return workClaim(w,owners[0]);
  }
  function claimText(held){
    if(held.tunnels)return 'East tunnel claimed by '+held.tunnels.east+' · West tunnel claimed by '+held.tunnels.west;
    return held.site+' claimed by '+held.owner;
  }
  function reviewVisitorOrders(w){
    // Assign each open tunnel to the next eligible visitor in ticket order.
    for(const next of mineLine(w)){
      const task=miningTask(w,next,true);
      if(!task)break;
      next.task=task;
      next.wait=0;
      if(next.travel===undefined)next.action=task.label;
    }
    for(const a of w.actors)if(a.agent&&!a.dead){
      // Check after all workers have spent or delivered supplies this tick,
      // before a pending MCP call observes a dropped task as an interruption.
      checkVisitorWork(w,a);
      const held=conflict(w,a);
      if(!held){delete a.conflict;continue}
      const old=a.conflict;
      if(old&&old.site===held.site&&old.owner===held.owner&&
        old.tunnels?.east===held.tunnels?.east&&old.tunnels?.west===held.tunnels?.west)continue;
      a.conflict=held;
      if(held.tunnels)log(w,a.kind+' is waiting for the mine · '+claimText(held)+'.','mine',a);
      else log(w,a.kind+' is waiting for '+held.site+' · '+held.owner+' has the claim.','shield',a);
      w.events[0].conflict=true;
    }
  }
  function selectDuty(w,a,duty,cottage){
    if(!a.agent||a.dead||!Object.hasOwn(dutyJobs,duty)||cottageIssue(w,duty,cottage))return false;
    delete a.failedDuty;
    if(a.duty===duty&&a.dutyCottage===cottage){
      stopUnsafeDuty(w,a);
      checkVisitorWork(w,a);
      return !a.failedDuty;
    }
    endBedWalk(a);
    if(a.bed)leaveBed(a);
    delete a.order;delete a.ticket;delete a.conflict;
    if(duty==='mine')a.ticket=w.nextTicket=(w.nextTicket||0)+1;
    delete a.rested;
    delete a.vigil;
    delete a.fireTarget;delete a.doused;delete a.projectId;
    if(a.task?.job==='douse')a.task=null;
    if(cottage===undefined)delete a.dutyCottage;
    else a.dutyCottage=cottage;
    a.duty=duty;
    if(duty==='auto')a.style=5;
    stopUnsafeDuty(w,a);
    if(a.failedDuty)return false;
    if(dutyHold(a))return true;
    if(a.task?.job==='rescue'&&duty==='rescue')return true;
    a.style=duty==='guard'?3:5;
    const task=dutyTasks(w,a)[duty];
    a.task=task?.job?task:null;
    a.wait=0;
    if(a.travel===undefined&&!a.inside)a.action=task?.label||standby[duty]||'Waiting to '+duty.replaceAll('_',' ');
    reviewVisitorOrders(w);
    return !a.failedDuty;
  }
  function projectCost(h,job){
    const timber=(job==='repair'?1:10-h.build)-(h.repairTicks===undefined?0:1);
    return {timber,iron:h.ironPaid?0:1};
  }
  // During a housing emergency compare time to a usable door, not time to
  // 100% health. Finish active sites before starting a brand new foundation.
  function emergencyProject(w,a,rebuild){
    let choice,soonest=Infinity;
    const paid=!w.mine.ore&&w.houses.some(h=>h.ironPaid&&!h.fire);
    for(const h of w.houses){
      if(h.fire||paid&&!h.ironPaid)continue;
      const job=h.burnedAt!==undefined?'rebuild':h.build===10?'repair':'build';
      // Compare the chosen rebuild with other routes to shelter. When
      // no ruin is workable, still plan supply runs for blocked sites.
      if(job==='rebuild'&&rebuild&&h.id!==rebuild.id)continue;
      if(job==='build'&&!h.build)continue;
      const cost=projectCost(h,job);
      const work=job==='repair'?(Math.floor(5-h.health)+1)*workTicks.repair-(h.repairTicks||0):
        Work.constructionTicks(h);
      const delay=job==='rebuild'?Math.max(0,h.burnedAt+45-w.tick):0;
      const arrival=Work.walkTicks(h.x-a.x,speed.walk,a.age);
      const trips=Math.ceil(Math.max(0,cost.timber-w.wood)/timberLoad);
      const score=work+Math.max(delay,arrival)+trips*workTicks.fell+
        (cost.iron>w.mine.ore?Work.climbTicks(w.mine.depth)*2:0);
      if(score<soonest){choice={h,job,cost,delay};soonest=score}
    }
    return choice;
  }
  function resources(w){
    // Count remaining materials for damaged homes, ruins and the next
    // construction site. A paid repair or rebuild section stays paid.
    const next=w.houses.find(h=>h.build<10&&h.burnedAt===undefined);
    const projects=[];
    for(const h of w.houses){
      const constructing=h===next||h.build>0&&h.build<10;
      const job=h.burnedAt!==undefined?'rebuild':needsRepair(h)?'repair':constructing?'build':null;
      if(!job)continue;
      projects.push({cottage:h.style+1,job,...projectCost(h,job),
        progress:cottagePercent(h)});
    }
    const plots=farmPlots(w);
    const gap=(key,stock)=>Math.max(0,projects.reduce((n,p)=>n+p[key],0)-stock);
    const people=w.actors.filter(p=>p.group==='person'&&!p.dead),tunnels=mineTunnels(w);
    const {residents,visitors,residentCap}=population(w);
    return {
      stores:{food:w.food,wheat:w.grain,timber:w.wood,iron:w.mine.ore},
      shortages:{food:Math.max(0,9-w.food),timber:gap('timber',w.wood),iron:gap('iron',w.mine.ore)},
      foodPriority:w.food<=8?'low':needsFood(w)?'gather':'full',
      eggsInNests:w.nests.reduce((sum,n)=>sum+n.eggs,0),
      fields:{ripe:plots.filter(suitableSite.harvest).length,
        dry:plots.filter(c=>growing(c)&&c.water<.43).length,empty:plots.filter(suitableSite.plant).length,
        frozen:w.crops.length-plots.length},
      trees:{canFell:w.trees.filter(t=>!t.fire&&t.size>=1&&!t.protected).length,
        appleBaskets:w.trees.filter(readyOrchard).length},
      safeCottages:w.houses.filter(safeHome).length,projects,
      lanterns:lampReport(w),
      mine:{occupied:!!(tunnels.east||tunnels.west),tunnels,queue:mineLine(w).map(p=>p.kind)},
      claims:people.map(p=>workClaim(w,p)).filter(Boolean),
      undiscoveredBodies:w.family.bodies.length,pendingFunerals:w.family.graves.filter(g=>g.pending).length,
      funeral:w.funeral?{name:w.funeral.name,x:w.funeral.x,phase:w.funeral.quiet?'mourning':'gathering'}:null,
      threats:{monsters:w.actors.filter(a=>a.group==='monster'&&!a.dead).length,
        fires:[...w.houses,...w.trees].filter(b=>b.fire).length,wounded:people.filter(p=>p.down).length},
      residents:residents.length,visitors,residentCap,visitorsOnly:w.visitorsOnly
    };
  }
  function chooseVisitor(w,a){
    if(a.duty==='guard')return planPatrol(w,a);
    // An unfinished order survives danger and depleted targets.
    // Recheck periodically without reserving unavailable work.
    a.task=dutyTasks(w,a)[a.duty]||{job:'watch',x:a.x,work:35,label:standby[a.duty]||'Waiting to '+a.duty.replaceAll('_',' ')};
  }
  const timberLoad=5;
  function chooseResident(w,a,home){
    if(a.hunger>60&&mealAvailable(w))return a.task=supperTask(home);
    if(a.retiredAt!==undefined){
      const cottage=w.houses.find(h=>h.id===a.home&&safeHome(h))||home;
      const stream=!cottage||Math.abs(a.x-16)>24;
      a.task={job:'stroll',x:stream?16:cottage.x,label:'Taking a stroll',
        rest:stream?'Watching the stream':'Resting by the cottage'};
      return;
    }
    if(a.style===3){
      if(!needsFood(w))return planPatrol(w,a);
      // On a long night with dwindling stores, hunt nearby game without
      // leaving the patrol route for a distant animal. Defense still wins.
      const night=dark(w);
      if(w.tick>=w.nextHunt&&(!night||extended(w)&&w.food<=8)){
        const limit=winterPatrol(w)?edge:310;
        const prey=nearest(w.actors,a.x,b=>!b.dead&&!b.born&&game.includes(b.kind)&&Math.abs(b.x)<limit,
          night?crossbowRange:380);
        if(prey)return a.task={job:'hunt',x:prey.x,id:prey.id,claimedAt:w.tick,label:'Tracking a '+prey.kind.toLowerCase()};
      }
      if(!dark(w)&&w.actors.filter(b=>b.kind==='Trout'&&b.travel===undefined).length>1&&w.tick>=(w.nextFish||0)){
        a.task={job:'fish',x:4,label:'Fishing for trout'};return;
      }
      return planPatrol(w,a);
    }
    const {jobs,hasRuin,repairFirst}=siteTasks(w,a);
    const {harvest,collect_eggs:eggs,plant,pick_apples:apples,chop_wood:timber}=jobs;
    const builder=[0,5,2].includes(a.style);
    const grower=a.role==='Farmer'||a.role==='Gardener';
    if((extended(w)&&w.food<=8)||(!w.food&&a.hunger>55)||jobs.cones){
      const food=eggs||harvest||apples||jobs.cones;
      if(food)return a.task=food;
    }
    if(!home){
      const project=emergencyProject(w,a,jobs.rebuild);
      if(project){
        const {h,job,cost,delay}=project;
        const busy=w.actors.some(p=>p!==a&&p.task?.id===h.id);
        // Any free working adult can take over an abandoned site until
        // shelter returns. The ranger keeps watch and retirees stay retired.
        if(!busy&&!delay&&cost.iron<=w.mine.ore&&(w.wood||h.repairTicks!==undefined)){
          return a.task=siteTask(w,job,h,job==='repair'?'Repairing a cottage':
            job==='rebuild'?'Rebuilding cottage '+(h.style+1):'Building a cottage');
        }
        // A second worker can fetch supplies without taking the builder's site.
        if(cost.timber>w.wood&&timber&&!w.actors.some(p=>p.load==='wood'||p.task?.job==='fell'))
          return a.task={...timber,label:'Cutting timber for shelter'};
        if(cost.iron>w.mine.ore&&startShift(w,a))return;
        return a.task=eggs||harvest||apples||{job:'watch',x:a.x,label:'Keeping watch'};
      }
    }
    // Rebuild a lost home before expanding. The mill accepts deliveries
    // even when no cottage survives.
    if(builder&&hasRuin){
      if(jobs.rebuild)return a.task=jobs.rebuild;
      if(!w.wood&&timber)return a.task={...timber,label:'Cutting timber to rebuild'};
    }
    if(builder&&repairFirst)return a.task=jobs.repair;
    // Don't leave a village without iron doing fieldwork forever.
    if(!w.mine.ore&&w.houses.some(h=>!h.ironPaid&&(h.build<10||h.health<86||h.tiles||h.scorch))&&startShift(w,a))return;
    if(a.role==='Farmer'&&plant&&Math.abs(a.x-plant.x)<50)return a.task=plant;
    if(eggs&&(grower||w.food<=8))return a.task=eggs;
    // Keep a worker bringing in food while other villagers fix storm damage.
    if(w.food<=10&&harvest&&(grower||(builder&&w.actors.some(p=>p.task?.job==='repair'))))return a.task=harvest;
    if(startShift(w,a))return;
    if(builder){
      if(timber&&(!w.wood||(a.style===2&&w.wood<6)))return a.task=timber;
      if(jobs.build)return a.task=jobs.build;
      if(timber&&w.wood<5)return a.task=timber;
    }
    if(eggs)return a.task=eggs;
    // Seed a nearby empty plot before walking to a distant harvest.
    if(plant&&(!harvest||Math.abs(a.x-plant.x)<Math.abs(a.x-harvest.x)+12))return a.task=plant;
    a.task=harvest||jobs.water||apples||jobs.weed||{job:'watch',x:a.x,label:'Keeping watch'};
  }
  const deliveryX=(w,x)=>nearestHome(w,x)?.x??220;
  function carry(w,a,load,amount,grain=0,duty=a.cargo?.duty){
    a.load=load;a.cargo={amount,grain};
    if(a.agent&&duty)a.cargo.duty=duty;
    a.task={job:'deliver',x:deliveryX(w,a.x),label:({ore:'Taking iron to the village',meat:'Bringing meat home',food:'Carrying produce',eggs:'Bringing eggs home',wood:'Carrying timber',fish:'Bringing trout home'})[load]};
    a.action=a.task.label;
  }
  function unload(w,a){
    if(!a.cargo)return;
    const {amount,grain}=a.cargo;
    const row=tally(w,a);
    row[a.load==='ore'?'iron':a.load==='wood'?'timber':'food']+=amount;
    row.wheat+=grain||0;
    if(!a.agent||a.cargo.duty)completed(w,a,a.cargo.duty);
    if(a.agent){
      const store=['ore','wood'].includes(a.load)?a.load:'food';
      a.delivered[store]+=amount;
      a.delivered.grain+=grain;
    }
    if(a.load==='ore'){
      w.mine.ore+=amount;w.mine.delivered+=amount;
      if(w.mine.delivered===amount)chapter(w,'First iron',a.kind+' brought the first load of iron back to the village.','mine',{x:pitX});
      if(!a.story.iron)memory(w,a,'Brought back their first load of iron.','mine');
      a.story.iron+=amount;
      log(w,a.kind+' brought home '+amount+' iron ore.','mine',a);
    }else if(a.load==='wood')w.wood+=amount;
    else {w.food+=amount;w.grain+=grain}
    if(a.load==='meat')log(w,a.kind+' delivered '+amount+' portions of meat.','paw',a);
    if(a.load==='eggs')log(w,a.kind+' brought home '+amount+(amount===1?' egg.':' eggs.'),'egg',a);
    a.cargo=null;a.load='';
  }
  const sleepReserve=a=>a.style===3?restMax/4:restMax*.15;
  const sleepingIndoors=(w,a)=>a.napping||!a.fear&&(a.task?.job==='sleep'||a.age<2||!a.agent&&dark(w));
  function hideIn(w,a){
    unload(w,a);
    a.inside=true;a.move=false;
    // A long siege can outlast a full rest bar. Keep the alarm active so
    // sleepers still check their refuge and evacuate a fire or breach.
    if(a.fear&&a.rest<=sleepReserve(a))a.napping=true;
    a.action=sleepingIndoors(w,a)?'Sleeping':a.fear?'Hiding from the '+a.fear.kind.toLowerCase():'Sheltering';
    a.life=Math.min(10,a.life+.085);
    if(!a.agent&&a.hunger>55&&mealAvailable(w)){w.food--;a.hunger=0}
  }
  function escapeDanger(w,a,threat,wasInside){
    // Remember the last sighting so reaching the edge of sight doesn't reverse a sprint.
    if(threat){
      if(!a.fear){
        a.fear={since:w.tick};
        if(!wasInside&&w.tick>=(w.lastAlarm||0)){
          w.lastAlarm=w.tick+65;
          log(w,a.kind+' sounded the alarm about a '+threat.kind.toLowerCase()+'.','shield',a);
          a.alarm=w.tick;
        }
      }
      Object.assign(a.fear,{kind:threat.kind,x:threat.x,until:w.tick+36});
      threat.warned=w.tick+80;
    }else if(!a.fear||w.tick>=a.fear.until){
      a.fear=null;
      return false;
    }
    if(a.task?.job!=='collect')a.task=null;
    if(a.bed)leaveBed(a);
    a.wait=0;
    // In a side view every monster between a villager and a door blocks that route.
    // Already inside a sound cottage, stay put even if a monster reaches the door.
    let left=-edge,right=edge;
    for(const b of w.actors){
      if(!hostile(b))continue;
      if(b.x<a.x)left=Math.max(left,b.x+13);
      else right=Math.min(right,b.x-13);
    }
    // Wait for a clear opening before leaving cover for a previously blocked door.
    const margin=a.fear.mode==='cower'?12:0;
    const refuge=nearest(w.houses,a.x,h=>safeHome(h)&&
      (Math.abs(h.x-a.x)<=3||(h.x>=left+margin&&h.x<=right-margin)));
    if(refuge){
      a.fear.mode='shelter';
      if(walk(a,refuge.x,villagerRunSpeed,3))hideIn(w,a);
      else a.action='Fleeing to cottage '+(refuge.style+1);
    }else if(a.style===3){
      // If trapped, the ranger can still cover the evacuation with the crossbow.
      a.fear=null;return false;
    }else{
      const dir=a.x>a.fear.x?1:-1;
      // With no clear path, get out of reach or shelter between two threats.
      // Reserve separate stopping places within a fleeing group. The slots
      // travel with the threat and remain stable through a save or a pause.
      const trapped=left>-edge&&right<edge&&right-left<268;
      // When boxed in, the same spot stays safe even as the nearest
      // monster switches sides. Never reverse the order of the group.
      const side=trapped?0:dir;
      const peers=w.actors.filter(p=>p!==a&&p.fear?.side===side&&!p.inside&&
        !p.dead&&!p.down&&(trapped||Math.abs(p.fear.x-a.fear.x)<100));
      if(a.fear.side!==side||a.fear.mode==='shelter'){
        a.fear.side=side;
        let slot=0;
        while(peers.some(p=>p.fear.slot===slot))slot++;
        a.fear.slot=slot;
      }
      const last=peers.reduce((n,p)=>Math.max(n,p.fear.slot),a.fear.slot);
      const space=Math.min(18,Math.max(0,right-left)/(last+1));
      const front=clamp(a.fear.x+dir*(124+last*space),left,right);
      const safe=trapped?(left+right)/2+(last/2-a.fear.slot)*space:
        clamp(front-dir*a.fear.slot*space,left,right);
      // Never follow a retreating monster. Once at cover, wait until another
      // sprint would gain real distance, even as the monster moves each tick.
      const room=trapped?Math.abs(safe-a.x):(safe-a.x)*dir,running=a.fear.mode==='run';
      if(left>right||room<=(running?2:24)||(!running&&!threat)){
        if(a.fear.mode!=='cower')a.dir=-dir;
        a.fear.mode='cower';
        a.move=false;a.goal=a.x;
        a.action='Cowering';
      }else{
        a.fear.mode='run';
        walk(a,safe,villagerRunSpeed,2);
        a.action=trapped?'Seeking cover':'Fleeing the '+a.fear.kind.toLowerCase();
      }
    }
    return true;
  }
  const isTree=b=>b.size!==undefined;
  const fireName=b=>isTree(b)?'the '+b.type.toLowerCase()+' tree':'cottage '+(b.style+1);
  function firePoint(b){
    const tree=isTree(b);
    return {x:b.x+(tree?0:b.style%2?7:-14),y:ground(b.x)-(tree?Math.round(b.size*54):62)};
  }
  function flammable(w,b){
    return !b.fire&&!(b.soakedUntil>w.tick)&&(isTree(b)?b.size>=.55:b.build===10);
  }
  function ignite(w,b){
    b.fire=isTree(b)?30:60;b.fireAge=0;
    if(isTree(b))clearApples(b);
    else b.scorch=true;
    // Cancel work on this object before anyone can fell or repair it.
    for(const p of w.actors){
      if(p.task?.id===b.id&&['fell','pick','repair'].includes(p.task.job))p.task=null;
    }
  }
  function putOut(w,b,who){
    delete b.fire;delete b.fireAge;delete b.spread;
    b.soakedUntil=w.tick+380;
    log(w,who+' put out the fire at '+fireName(b)+'.',isTree(b)?'tree':'home',b);
    for(const a of w.actors)if(a.agent&&a.fireTarget===b.id){
      if(a.task?.job==='douse')a.task=null;
      if(a.doused)completed(w,a,'fight_fire');
      else idle(a);
    }
  }
  function collapse(w,h,cause,icon='sky'){
    // burnedAt is the existing save field for a ruin awaiting reconstruction.
    h.burnedAt=w.tick;h.build=0;h.health=0;delete h.lantern;
    for(const key of ['armor','tiles','scorch','hit','fire','fireAge','spread','soakedUntil',
      'ironPaid','repairTicks','attackTicks','attackedAt'])delete h[key];
    const district=['Orchard Lane','Eastbank','West Meadow','Mill Hill','Pine Hollow','High Ridge'][h.style];
    const name=chapter(w,cause?'The fall of '+district:'The '+district+' fire',
      'Cottage '+(h.style+1)+(cause?' fell to '+cause.toLowerCase()+'.':' burned to the ground.'),cause?icon:'fire',h);
    for(const p of w.actors)if(p.group==='person'&&!p.dead&&(p.home===h.id||Math.abs(p.x-h.x)<55))
      memory(w,p,'Survived '+name[0].toLowerCase()+name.slice(1)+'.',cause?icon:'fire');
    if(cause){
      h.collapsed=true;
      log(w,cause+' destroyed cottage '+(h.style+1)+'.',icon,h);
    }else log(w,'Cottage '+(h.style+1)+' burned to the ground.','fire',h);
  }
  function burnDown(w,b){
    if(!isTree(b))return collapse(w,b);
    delete b.fire;delete b.fireAge;delete b.spread;
    b.burnedAt=w.tick;b.size=0;b.age=0;clearApples(b);
    log(w,'Fire left a charred stump where '+fireName(b)+' stood.','fire',b);
  }
  function scatterEmbers(w,source){
    const windy=w.weather==='Wind'||w.weather==='Storm';
    const chance=w.weather==='Wind'?.85:w.weather==='Storm'?.56:wet(w)?.22:.65;
    if(isTree(source)&&source.spread)return;
    if(rand(w)>chance*(isTree(source)?.72:source.spread?.35:1))return;
    // Roofs shed embers high enough to reach the next cottage. Prefer
    // closer targets and the direction of the wind shown in the rain.
    let target,weight=0;
    for(const b of [...w.houses,...w.trees]){
      if(!flammable(w,b))continue;
      const distance=Math.abs(b.x-source.x);
      const reach=isTree(b)?(windy?150:110):isTree(source)?(windy?190:110):(windy?270:185);
      if(distance>reach||w.fx.some(f=>f.type==='ember'&&f.id===b.id))continue;
      const score=(windy&&b.x<source.x?1.6:1)*(isTree(b)?1:2)/(45+distance);
      weight+=score;
      if(rand(w)*weight<score)target=b;
    }
    if(!target)return;
    source.spread=true;
    const dest=firePoint(target);
    w.fx.push({...firePoint(source),end:dest.x,top:dest.y,id:target.id,t:w.tick,type:'ember'});
  }
  function burn(w){
    // Land embers a second after launch. Snapshot the fires before adding
    // new ones so a chain cannot cross the valley in a single tick.
    const fuel=[...w.houses,...w.trees];
    const burning=fuel.filter(b=>b.fire);
    for(const f of w.fx){
      if(f.type!=='ember'||w.tick-f.t!==10)continue;
      const b=fuel.find(b=>b.id===f.id);
      if(!b||!flammable(w,b))continue;
      ignite(w,b);
      log(w,'Flying embers ignited '+fireName(b)+'.','fire',b);
    }
    for(const b of burning){
      b.fireAge=(b.fireAge||0)+1;
      if(isTree(b)){
        if(b.fireAge>=(wet(w)?19:14)){burnDown(w,b);continue}
      }else{
        const damage=wet(w)?3:w.weather==='Wind'?5:4;
        b.health=Math.max(0,b.health-(b.fire<=30?Math.ceil(damage/2):damage));
        if(!b.health){burnDown(w,b);continue}
      }
      if(b.fireAge%7===5&&(isTree(b)||b.fire>30))scatterEmbers(w,b);
    }
  }
  const needsWater=(w,b)=>b.fire&&w.actors.filter(p=>p.task?.job==='douse'&&p.task.id===b.id).length<Math.ceil(b.fire/30);
  function fireTarget(w,a){
    if(a.life<3)return null;
    if(a.fireTarget)return [...w.houses,...w.trees].find(b=>b.id===a.fireTarget&&needsWater(w,b));
    if(a.duty==='fight_fire'&&a.dutyCottage!==undefined)
      return w.houses.find(h=>matchesSite(a,'fight_fire',h)&&needsWater(w,h));
    return nearest(w.houses,a.x,b=>needsWater(w,b))||nearest(w.trees,a.x,b=>needsWater(w,b));
  }
  // Responders carry water from the bridge. A threat can interrupt the run,
  // and the ranger stays on guard if there is a monster to fight.
  function fightFire(w,a){
    let task=a.task?.job==='douse'?a.task:null;
    let h=task&&(w.houses.find(b=>b.id===task.id&&b.fire)||w.trees.find(b=>b.id===task.id&&b.fire));
    if(h&&!a.agent&&isTree(h)&&!task.work&&w.houses.some(b=>needsWater(w,b)))h=null;
    if(!h){
      if(task)a.task=null;
      if(a.cargo||a.travel!==undefined||a.life<3||a.task?.job==='collect')return false;
      h=fireTarget(w,a);
      if(!h)return false;
      if(a.agent)a.fireTarget=h.id;
      const full=task?.phase==='carry'&&task.work<4;
      task=a.task={job:'douse',id:h.id,x:Work.streamX(a.style),phase:full?'carry':'fill',work:0};
      a.wait=0;
    }
    if(task.phase==='fill'){
      a.action='Running to the stream';
      if(!walk(a,task.x,speed.toWater,2))return true;
      a.action='Filling a bucket';
      if(++task.work===workTicks.fill){
        task.phase='carry';task.work=0;
        effect(w,{x:a.x,alt:-10},'drop',0);
      }
    }else{
      task.x=Work.douseX(h,a.style);
      a.action='Carrying water to '+fireName(h);
      if(!walk(a,task.x,speed.bucket,2))return true;
      a.action='Dousing the flames';a.dir=Math.sign(h.x-a.x);
      if(++task.work===4){
        const end=firePoint(h);
        w.fx.push({type:'bucket',x:a.x+a.dir*9,y:ground(a.x)-14,end:end.x,top:end.y,t:w.tick});
      }
      if(task.work===workTicks.douse){
        h.fire-=30;
        if(a.agent)a.doused=true;
        w.fx.push({...firePoint(h),type:'drop',t:w.tick,sound:'hiss'});
        if(h.fire<=0){
          putOut(w,h,a.kind);
          memory(w,a,'Put out the fire at '+fireName(h)+'.','fire');
        }
        a.task=null;
      }
    }
    return true;
  }
  function finishCottage(w,a,h){
    const rebuilt=h.burnedAt!==undefined;
    completed(w,a,rebuilt?'rebuild':'build');
    delete h.burnedAt;delete h.collapsed;
    addPorch(w,h);
    a.story.homes++;
    memory(w,a,(rebuilt?'Rebuilt':'Completed')+' cottage '+(h.style+1)+'.','home');
    if(rebuilt)chapter(w,'Cottage '+(h.style+1)+' rises again',a.kind+' finished rebuilding the cottage.','home',h);
    w.stats.built++;reinforce(w,h);effect(w,h,'heart',63);
    log(w,a.kind+(rebuilt?' finished rebuilding cottage '+(h.style+1)+'.':' finished a cottage for the village.'),'home',h);
  }
  // Keep paid timber and partial work on the site through interruptions.
  function paySection(w,h){
    if((h.repairTicks===undefined&&!w.wood)||!payIron(w,h))return false;
    if(h.repairTicks===undefined){w.wood--;h.repairTicks=0}
    return true;
  }
  function repairCottage(w,a,t,h){
    if(h.fire||h.build!==10||!paySection(w,h)){a.task=null;return}
    t.work=++h.repairTicks;
    if(t.work>=workTicks.repair){
      h.repairTicks=0;
      h.health=Math.min(100,h.health+1);
      a.swing=w.tick;a.swingJob=t.job;
      effect(w,{x:a.x+a.dir*9},'chips',7);
    }
    a.action='Repairing cottage '+(h.style+1)+' · '+cottagePercent(h)+'%';
    if(h.health<100)return;
    const roof=h.tiles||h.scorch;
    delete h.repairTicks;delete h.tiles;delete h.scorch;
    delete h.attackedAt;delete h.attackTicks;
    a.story.repairs++;
    completed(w,a,'repair');
    if(a.story.repairs===1)memory(w,a,'Completed their first repair at cottage '+(h.style+1)+'.','home');
    w.stats.repairs++;reinforce(w,h);
    log(w,a.kind+(roof?' restored the roof of cottage '+(h.style+1)+'.':' mended a cottage wall.'),'home',h);
    a.task=null;a.wait=.32;
  }
  // Midnight starts the numbered day. Racks can be ready before we know
  // which simulation tick will be the first one after local midnight.
  const dayTicks=daySeconds/secondsPerTick;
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
    if(!walk(a,a.task.x,22,0)){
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
  const woundTicks=99/step,aidTicks=workTicks.aid,recoveryRest=restMax/4;
  function rescueTimers(p,rate=1){
    const secondsLeft=Math.ceil(p.down*step/rate);
    if(!exhausted(p)||p.tendedAt!==undefined)return {secondsLeft};
    const ticks=Math.ceil(Math.max(0,recoveryRest-p.rest)/Work.restGain);
    return {secondsLeft,wakeInSeconds:Math.ceil(ticks*step/rate)};
  }
  function woundStatus(p){
    if(p.tendedAt!==undefined)return 'Receiving aid';
    const {secondsLeft,wakeInSeconds}=rescueTimers(p);
    const condition=exhausted(p)?'Exhausted · wakes in '+wakeInSeconds+'s':p.downCause?'Collapsed from '+p.downCause:'Wounded';
    return condition+' · '+secondsLeft+'s to help';
  }
  function knockDown(w,a,cause){
    endBedWalk(a);
    if(a.depth&&a.task?.job==='mine')a.mineIndex=a.task.index;
    if(cause!=='exhaustion'){
      if(a.life>0)tally(w,a).hpLost+=a.life;
      a.life=0;
    }
    delete a.downCause;delete a.tendedAt;
    a.down=woundTicks;a.task=null;a.move=false;a.load='';a.cargo=null;
    a.inside=false;a.fear=null;a.wait=0;
    if(a.bed)leaveBed(a);
    delete a.fireTarget;delete a.doused;delete a.napping;delete a.camping;
    if(cause!=='wounds'){
      a.downCause=cause;
      memory(w,a,'Collapsed from '+cause+'.','heart');
      const event=cause==='hunger'?'hunger and needs food.':'exhaustion at 0 rest and fell asleep.';
      log(w,a.kind+' collapsed from '+event,'heart',a);
      effect(w,a,'hit',12,'hurt');
    }
    a.action=woundStatus(a);w.stats.injuries++;
  }
  function recoverFromExhaustion(w,p){
    if(p.tendedAt!==undefined)return;
    p.hunger=Work.hungerAfter(p.hunger);
    if(p.hunger>=100){
      if(!p.ration)return knockDown(w,p,'hunger');
      eatRation(w,p);
    }
    p.rest=Math.min(recoveryRest,p.rest+Work.restGain);
    if(p.rest<recoveryRest){p.action=woundStatus(p);return}
    p.down=0;delete p.downCause;
    p.action='Waking up';
    log(w,p.kind+' woke up after collapsing from exhaustion.','heart',p);
  }
  function advanceWounds(w){
    // Run once before any worker moves. Only hands-on treatment pauses
    // the countdown, never a promise to help from across the valley.
    for(const p of w.actors)if(p.down&&!p.dead){
      p.move=false;
      if(p.tendedAt===w.tick-1)continue;
      delete p.tendedAt;
      if(--p.down<=0){
        if(p.woundedBy)feedMonster(w,w.actors.find(a=>a.id===p.woundedBy));
        memorial(w,p,w.actors,p.downCause||'wounds');
      }
      else if(!exhausted(p))p.action=woundStatus(p);
    }
  }
  function nearbyFoe(w,a){
    const guard=a.style===3;
    const foe=nearest(w.actors,a.x,b=>hostile(b)&&(
      !guard||Math.abs(b.x-a.x)<crossbowRange+(b.raid?70:23)||b.warned>w.tick||(b.raid&&(b.lastHouse||Math.abs(b.x)<166))),guard?Infinity:a.fear?134:96);
    // A ranger can fire a follow-up shot, but won't chase a fugitive across the map.
    if(foe||!guard||a.life<3)return foe;
    return nearest(w.actors,a.x,b=>b.retreat&&!b.dead&&Math.abs(b.x-a.x)<=crossbowRange);
  }
  const patientsByUrgency=w=>w.actors.filter(p=>p.down&&!p.dead).sort((a,b)=>a.down-b.down);
  function canReachPatient(w,a,p){
    // First aid alone cannot feed someone. Leave workers free to get food
    // instead of reviving a starving patient at 88 hunger every 36 seconds.
    if(p.downCause==='hunger'&&!w.food)return false;
    // Avoid sending a civilian through a monster, or into a burning home.
    const x=p.depth?pitX:p.x;
    if(a.depth)return !!p.depth&&a.task?.id===p.id;
    return a.life>=3&&!scorched(w,x)&&!w.actors.some(m=>hostile(m)&&
      m.x>Math.min(x,a.x)-96&&m.x<Math.max(x,a.x)+96);
  }
  function assignRescues(w){
    const patients=patientsByUrgency(w);
    if(!patients.length)return;
    const available=a=>a.group==='person'&&!a.dead&&!a.down&&a.age>=18&&responds(a,'rescue')&&
      !(a.agent&&a.cargo)&&
      !a.fear&&a.travel===undefined&&!['mine','collect'].includes(a.task?.job)&&
      (a.depth?a.task?.job==='rescue':!nearbyFoe(w,a));
    for(const p of patients){
      const clear=a=>canReachPatient(w,a,p);
      const current=w.actors.find(a=>a.task?.job==='rescue'&&a.task.id===p.id);
      if(current){
        if(available(current)&&clear(current))continue;
        current.task=null;
      }
      const helper=nearest(w.actors,p.x,a=>a.task?.job!=='rescue'&&available(a)&&clear(a));
      if(!helper)continue;
      // Leave room beside the prone villager, even if the helper started
      // very close or the patient fell at the edge of the valley.
      let side=Math.sign(helper.x-p.x)||1;
      if(Math.abs(p.x+side*14)>edge)side=-side;
      const x=p.depth?p.x+clamp(pitX-p.x,-14,14):p.x+side*14;
      helper.task={job:'rescue',id:p.id,x,work:0,claimedAt:w.tick};
      helper.wait=0;
    }
  }
  function helpUp(w,a){
    const t=a.task,p=w.actors.find(p=>p.id===t.id&&p.down&&!p.dead);
    if(!p){a.task=null;if(a.agent)idle(a);return false}
    if(p.downCause==='hunger'&&!w.food){a.task=null;return false}
    if(p.depth&&(!a.depth||a.depth<p.depth)){
      if(!a.depth&&!walk(a,pitX,villagerRunSpeed,0))a.action='Running to the mine';
      else{
        a.depth=Math.min(p.depth,(a.depth||0)+mining.ladderStep);
        a.action='Climbing down to help '+p.kind;a.move=true;
      }
      return true;
    }
    if(!walk(a,t.x,villagerRunSpeed,1)||Math.abs(p.x-a.x)>15){
      a.action='Running to help '+p.kind;
      return true;
    }
    a.dir=Math.sign(p.x-a.x)||a.dir;
    p.dir=a.dir;
    a.action='Helping '+p.kind+' up';
    p.action='Receiving aid from '+a.kind;
    p.tendedAt=w.tick;
    if(++t.work<aidTicks)return true;
    delete p.tendedAt;
    delete p.woundedBy;
    delete p.struckBy;
    const cause=p.downCause||'wounds';
    delete p.downCause;
    p.down=0;p.life=Math.max(p.life,4);p.hunger=Math.min(p.hunger,88);
    if(w.food&&(cause==='hunger'||mealAvailable(w))){
      w.food--;p.hunger=Math.min(p.hunger,50);
      if(mealAvailable(w)){w.food--;p.life=Math.max(p.life,8);p.hunger=Math.min(p.hunger,30)}
    }
    p.rest=Math.max(p.rest,restMax/2);
    p.action='Back on their feet';p.wait=1;
    a.task=null;a.action='Checking on '+p.kind;a.wait=1;
    w.stats.rescues++;a.story.rescues++;
    completed(w,a,'rescue');
    memory(w,a,cause==='exhaustion'?'Helped '+p.kind+' recover from exhaustion.':'Saved '+p.kind+' from dying of '+cause+'.');
    memory(w,p,'Was helped back up by '+a.kind+'.');
    effect(w,p,'heart',26,'aid');
    log(w,a.kind+' helped '+p.kind+' back up.','heart',p);
    return true;
  }
  // After a rescue both people must reach the ladder before climbing out.
  function leaveMine(a){
    a.action='Returning to the ladder';
    if(!walk(a,pitX,speed.home,0))return;
    a.action='Climbing out of the mine';a.move=true;
    a.depth=Math.max(0,a.depth-mining.ladderStep);
    if(!a.depth)delete a.mineIndex;
  }
  function residentSleep(w,a,home){
    if(a.travel!==undefined||w.court?.pair.includes(a.id))return false;
    const ranger=a.style===3,collecting=a.task?.job==='collect';
    if(!ranger&&(a.cargo||collecting))return false;
    // A fight can pull a ranger across the valley in the middle of a hunt.
    // Use the lull to rest with a quarter bar in reserve, plus the walk home.
    // An alarm still takes priority over this routine on every tick.
    const trip=home?Math.abs(a.x-home.x)/(Work.personSpeed(a.age,speed.home)*step):0;
    if(!a.napping&&a.rest>sleepReserve(a)+trip*restLoss)return false;
    if(!home){
      // A settlement with no roof still needs someone awake to rebuild.
      // Short outdoor naps provide no protection against attacks or fire.
      if(scorched(w,a.x))return false;
      // Let a hungry villager finish one meal without alternating between
      // supper and a nap as the rest meter crosses the wake-up threshold.
      if(!collecting&&!a.cargo&&a.hunger>65&&mealAvailable(w)){
        const trip=Math.ceil(Math.abs(220-a.x)/(15*walkingPace(a.age)*step));
        const eaten=a.task?.job==='eat'?a.task.work||0:0;
        if(a.rest>(trip+workTicks.eat-eaten+3)*restLoss){delete a.napping;return false}
      }
    }
    // Keep the kill at its original position until the ranger returns.
    // A load already in hand is deposited by hideIn at the nearest safe door.
    if(!collecting)a.task=null;
    a.napping=true;a.wait=0;
    if(home){
      a.action='Heading home to sleep';
      sleepAt(w,a,home);
    }else{
      a.camping=true;a.move=false;a.action='Napping outdoors';
    }
    return true;
  }
  // Only residents interrupt work on their own initiative for a festival,
  // a meal, a nap or the evening lantern round.
  function residentRoutine(w,a,home,wasInside){
    if(w.festival&&celebrate(w,a))return true;
    if(residentSleep(w,a,home))return true;
    if(!a.cargo&&a.hunger>65&&a.travel===undefined&&!w.court?.pair.includes(a.id)&&
       !['eat','pick','reap','gather','collect'].includes(a.task?.job)){
      // Stop a long construction job for supper, or forage if the pantry
      // is empty. Cottage progress is stored on the structure itself.
      if(mealAvailable(w)){a.task=supperTask(home);a.wait=0}
      else if(a.task?.job==='build'||a.task?.job==='repair')a.task=null;
    }
    // A walk to supper is part of the meal. Don't replace it with a lamp
    // round before the first bite, even if the nearest wick is on the way.
    if(a.task?.job==='eat'||a.hunger>60&&mealAvailable(w))return false;
    return lampRound(w,a,wasInside,home);
  }
  function nightShift(w,a){
    if(!extended(w)||a.age<18||a.retiredAt!==undefined)return false;
    // Trades start 30 seconds apart, with the farmer and carpenter on
    // opposite halves of a 180-second rotation. Finish short jobs first.
    const phase=(w.tick-w.phaseStart+900*(a.style%2)+300*Math.floor(a.style/2))%1800;
    return phase<1100||!!a.cargo||['reap','pick','gather','sow','fell','eat'].includes(a.task?.job);
  }
  function worker(w,a){
    delete a.vigil;
    delete a.camping;
    if(a.agent)delete a.guardRest;
    if(a.task?.job==='funeral')a.task=null;
    if(a.down)return;
    if(a.depth&&a.task?.job!=='mine'){
      if(a.task?.job==='rescue'&&helpUp(w,a))return;
      leaveMine(a);return;
    }
    if(a.fear?.friendly){
      if(w.tick<a.fear.until&&!walk(a,a.fear.goal,villagerRunSpeed,0))return;
      a.fear=null;
    }
    if(a.fireTarget&&![...w.houses,...w.trees].some(b=>b.id===a.fireTarget&&b.fire)){
      if(a.task?.job==='douse')a.task=null;
      idle(a);
    }
    checkFieldwork(w,a);
    if(a.agent&&!dutyHold(a))a.style=a.duty==='guard'?3:5;
    const home=nearestHome(w,a.x),guard=a.style===3;
    if(a.travel!==undefined&&Math.abs(a.x)>edge){walk(a,a.travel,speed.home,0);return}
    if(a.agent&&a.travel!==undefined)delete a.travel;
    const wasInside=a.inside;
    a.inside=false;
    if(!w.festival&&a.task?.job==='fireworks')a.task=null;
    const directed=a.agent;
    const shelter=!directed&&(w.weather==='Storm'||dark(w)&&!nightShift(w,a)&&!w.court?.pair.includes(a.id));
    if(a.hunger<95&&a.life<10)a.life=Math.min(10,a.life+.007);
    // Once below the entrance, finish the trip and take the ladder back to the surface.
    if(a.task?.job==='mine'&&a.task.phase!=='approach'){mineWork(w,a);return}
    const foe=nearbyFoe(w,a);
    const retreat=!guard||a.life<3||(a.fear&&a.life<guardRecovery);
    // A visitor can eat or sleep in the cottage reached while fleeing.
    // A pending pickup still takes precedence over a queued order.
    const indoorOrder=wasInside&&a.agent&&a.task?.job!=='collect'&&home&&Math.abs(home.x-a.x)<=3&&
      (a.duty==='sleep'||a.duty==='eat_supper'&&mealAvailable(w));
    if(retreat&&!indoorOrder){
      if(escapeDanger(w,a,foe&&Math.abs(foe.x-a.x)<134?foe:null,wasInside))return;
    }else a.fear=null;
    // A visitor can flee or finish a prior haul, but never delegate
    // decisions about work, meals or emergencies to the resident planner.
    if(a.agent&&a.duty==='auto'&&!dutyHold(a))return takeBreak(w,a);
    if(w.funeral&&!foe&&a.task?.job!=='rescue'&&attendFuneral(w,a))return;
    if(a.age<18)return residentSleep(w,a,home)||childhood(w,a,home);
    if(a.task?.job==='rescue'&&!foe&&helpUp(w,a))return;
    if(a.task&&['repair','deliver','eat'].includes(a.task.job)&&w.houses.some(h=>h.x===a.task.x&&(h.fire||h.build!==10)))a.task=null;
    // Only villagers who were outside this tick can tend a lamp before bed.
    if(!(guard&&foe)){
      if((a.fireTarget||responds(a,'fight_fire'))&&fightFire(w,a))return;
      if(a.fireTarget){a.move=false;a.action='Watching the fire';return}
      if(!directed&&residentRoutine(w,a,home,wasInside))return;
    }
    if(a.agent&&a.duty==='sleep'&&!dutyHold(a))return sleepVisitor(w,a,home);
    if(((!guard&&shelter)||(guard&&a.life<3&&!foe))&&home){
      if(a.agent)a.guardRest=true;
      a.action='Heading indoors';
      if(a.task?.job!=='collect')a.task=null;
      a.wait=0;
      enterCottage(w,a,home,speed.home,dark(w));
      return;
    }
    if(guard&&foe){
      if(!['deliver','collect'].includes(a.task?.job))a.task=null;
      a.wait=0;
      aimCrossbow(w,a,foe,villagerRunSpeed,true);
      return;
    }
    if(a.travel!==undefined){
      a.action='Walking to the village';
      if(!walk(a,a.travel,speed.home,3))return;
      delete a.travel;
      log(w,a.kind+' moved in to work as a '+a.role.toLowerCase()+'.','home',a);
    }
    if(w.court&&attendWedding(w,a))return;
    if(a.wait>0){a.move=false;return}
    if(a.cargo&&a.task?.job!=='deliver')carry(w,a,a.load,a.cargo.amount,a.cargo.grain);
    // Finish hauling cargo and collecting an existing kill, but don't start
    // or continue gathering more food while the pantry is full.
    if(!directed&&!needsFood(w)&&['fish','hunt','pick','reap','gather'].includes(a.task?.job))a.task=null;
    // Replace older stationary watch orders and fixed end-to-end patrols.
    if(!a.task||guard&&(a.task.job==='watch'||a.task.job==='patrol'&&!a.route)){
      if(directed)chooseVisitor(w,a);
      else chooseResident(w,a,home);
    }
    performTask(w,a,home,wasInside,guard);
  }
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
      if(walk(a,t.x,speed.leisure,4)){
        a.action=t.rest;a.wait=6+(w.tick+a.id)%8;a.task=null;
      }
      return;
    }
    if(t.job==='patrol'){patrol(w,a);return}
    if(t.job==='mine'){mineWork(w,a);return}
    if(t.job==='hunt'){
      const prey=w.actors.find(b=>b.id===t.id&&!b.dead);
      if(!prey||Math.abs(prey.x)>(winterPatrol(w)?edge:336)){a.task=null;return}
      if(aimCrossbow(w,a,prey,23,t.work>=13))t.work=(t.work||0)+1;
      return;
    }
    const reach=({build:11,repair:17,fell:9,reap:7,gather:10,sow:7,tend:7,water:7})[t.job]||3;
    if(!walk(a,t.x,Work.workSpeed(guard?speed.guard:speed.walk,a.hunger),reach)){
      if(t.job==='eat')a.action='Heading to supper';
      if(t.job==='gather')a.action='Walking to the nest';
      if(['sow','reap','tend','water'].includes(t.job))a.action='Heading to the fields';
      if(t.job==='fell')a.action='Looking for timber';
      if(t.job==='repair'||t.job==='build')a.action='Heading to the worksite';
      return;
    }
    if(t.cones)a.action=t.label;
    a.dir=Math.sign(t.x-a.x)||a.dir;
    if(t.job==='repair'||t.job==='build'){
      const h=w.houses.find(h=>h.id===t.id);
      if(!h){a.task=null;return}
      if(t.job==='repair')return repairCottage(w,a,t,h);
      if(h.burnedAt!==undefined){
        if(h.fire||!paySection(w,h)){a.task=null;return}
        t.rebuilding=true;t.work=Work.rebuiltTicks(h);
        if(!h.health&&!h.repairTicks)log(w,a.kind+' began rebuilding cottage '+(h.style+1)+'.','home',h);
        h.repairTicks+=Work.rebuildRate;
        if(h.repairTicks>=workTicks.repair){
          h.repairTicks-=workTicks.repair;
          h.health++;
        }
        a.action='Rebuilding cottage '+(h.style+1)+' · '+cottagePercent(h)+'%';
      }
    }
    t.work=(t.work||0)+1;
    if(t.job==='watch'){
      if(t.work%20===0)a.dir*=-1;
      if(t.work>=45)a.task=null;
      return;
    }
    if(t.job==='collect'){
      if(t.work>=13)carry(w,a,'meat',t.amount);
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
    const b=[...w.houses,...w.trees,...w.crops,...w.nests].find(b=>b.id===t.id);
    if(t.work%9===4){
      // The final swing may change the task to hauling before audio runs.
      a.swing=w.tick;a.swingJob=t.job;
      const hit=t.job==='build'?{x:a.x+a.dir*9}:b||a;
      effect(w,hit,['build','fell'].includes(t.job)?'chips':t.job==='water'?'drop':t.job==='gather'?'straw':'leaf',t.job==='build'?17:7);
    }
    if(t.work<(workTicks[t.job]||19))return;
    a.task=null;
    switch(t.job){
      case 'eat':
        if(mealAvailable(w)){w.food--;a.hunger=0;effect(w,a,'heart',23);completed(w,a,'eat_supper')}
        break;
      case 'build':
        if(b.burnedAt!==undefined)delete b.repairTicks;
        else{
          if(!w.wood||b.build>=10||!payIron(w,b))break;
          if(!b.build)log(w,a.kind+' laid the foundations of a new cottage.','home',b);
          w.wood--;
        }
        b.build++;
        if(b.build===10)finishCottage(w,a,b);
        else if(a.agent&&w.wood){
          // Keep a supplied site between sections until the cottage is complete.
          t.work=0;a.task=t;
        }
        break;
      case 'fell':
        b.size=0;b.age=0;clearApples(b);carry(w,a,'wood',timberLoad,0,'chop_wood');
        log(w,a.kind+' cut '+(b.type==='Oak'?'an ':'a ')+b.type.toLowerCase()+' and planted a sapling.','tree',b);
        effect(w,b,'leaf',32,'timber');break;
      case 'reap':
        if(b.growth<.55)break;
        w.stats.harvests++;b.growth=0;
        carry(w,a,'food',b.type==='Wheat'?1:2,b.type==='Wheat'?1:0,'harvest');
        log(w,a.kind+' gathered a basket of '+b.type.toLowerCase()+'.','leaf',b);break;
      case 'pick':
        if(t.cones){
          b.nextCones=w.tick+dayTicks;
          carry(w,a,'food',2);
          log(w,a.kind+' gathered pine nuts for the village.','leaf',b);
          break;
        }
        if(appleCount(b))carry(w,a,'food',appleCount(b),0,'pick_apples');
        clearApples(b);break;
      case 'gather':{
        if(!b?.eggs)break;
        const count=Math.min(3,b.eggs);
        b.eggs-=count;
        carry(w,a,'eggs',count,0,'collect_eggs');
        break;
      }
      case 'sow':b.growth=.09;b.water=.78;completed(w,a,'plant');break;
      case 'water':b.water=1;completed(w,a,'water');break;
      case 'tend':
        completed(w,a,'weed');
        b.growth=Math.min(1,b.growth+.14);
        if(!growing(b))a.action='Checking the harvest';
        break;
    }
    a.wait=t.job==='build'?Work.sectionWait:.32;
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
      // Consolidate a daytime backlog when night falls. Reloading at night
      // must leave the same graves and the same service waiting for dawn.
      if(w.family?.archive)archiveGraves(w);
      const out=lanterns(w).filter(l=>!l.lit).length;
      log(w,out?'Night fell with '+out+(out===1?' lantern out.':' lanterns out.'):'The lamps are lit. Night has fallen.','sky');
      w.nextAttack=w.tick;
    }
  }
  function collapseFromNeeds(w,a){
    if(a.hunger>=100&&a.ration)eatRation(w,a);
    // Walking to bed supplies stamina only. Check unmet hunger at the
    // door or as soon as the walk stops.
    if(a.rest>0&&(a.hunger<100||a.bedWalk))return false;
    knockDown(w,a,a.hunger>=100?'hunger':'exhaustion');
    return true;
  }
  function updateNeeds(w,a){
    if(a.down||a.dead)return;
    // A visitor's shelter nap ends with the interruption, leaving the
    // selected duty and its completion count untouched.
    if(a.agent&&a.napping&&!a.fear)delete a.napping;
    const sleeping=a.camping||a.inside&&sleepingIndoors(w,a);
    a.rest=sleeping?Math.min(restMax,a.rest+Work.restGain):Work.afterAwake(a.rest);
    if(a.rest===restMax||a.camping&&a.rest>=restMax*.65)delete a.napping;
    if(collapseFromNeeds(w,a))return;
    if(a.agent&&sleeping&&a.task?.job==='sleep'&&!a.rested&&a.task.work>=minNap&&a.rest===restMax){
      // Record full rest once per order. Only the client ends this duty.
      a.rested=true;
      completed(w,a,'sleep');
    }
  }
  // A server frame can advance many ticks. Notify pending calls at tick
  // boundaries so even a brief interruption is seen. Never save listeners.
  const tickListeners=new WeakMap();
  function onTick(w,listener){
    let listeners=tickListeners.get(w);
    if(!listeners)tickListeners.set(w,listeners=new Set());
    listeners.add(listener);
    return ()=>{
      listeners.delete(listener);
      if(!listeners.size)tickListeners.delete(w);
    };
  }
  function tick(w) {
    if(w.visitorsOnly&&w.paused)return;
    if(!w.daily)rollDay(w);
    const night=dark(w),before=season(w);w.tick++;
    if(day(w)!==w.daily.day)rollDay(w);
    for(const p of w.actors)if(p.order)p.order.elapsedMs+=step*1000/w.speed;
    transitionSeason(w,before);
    w.snow=clamp((w.snow||0)+(w.weather==='Snow'?.004:season(w)==='Winter'?-.00055:-.006),0,1);
    w.blades=((w.blades||0)+step*(w.weather==='Wind'?.52:w.weather==='Storm'?.77:w.grain?.32:.18))%(Math.PI*2);
    burnWicks(w);
    transitionLight(w,night);
    advanceWounds(w);
    if(w.tick%10===0)nature(w);
    fireworks(w);
    arrows(w);
    assignRescues(w);
    funeral(w);
    if(w.ospreys)w.ospreys=w.ospreys.filter(b=>Math.abs(b.x+b.dir*(w.tick-b.t)*3.6)<entry);
    for(const a of w.actors){
      if(a.dead||a.enteredAt===w.tick)continue;
      if(a.born&&w.tick-a.born>760)delete a.born;
      a.wait-=step;a.cd-=step;a.hidden=false;
      if(a.group==='person'){
        if(exhausted(a)){recoverFromExhaustion(w,a);continue}
        if(a.bedWalk&&!w.houses.some(safeHome))endBedWalk(a);
        if(!a.down&&!collapseFromNeeds(w,a))a.hunger=Work.hungerAfter(a.hunger);
        // The worker renews the walking allowance only for another step
        // toward an intact cottage, including after a mid-trip reload.
        endBedWalk(a);
        const canPack=!a.ration&&!a.depth&&!a.move&&!a.down,from=a.x;
        worker(w,a);
        if(a.agent&&(a.duty!=='sleep'||a.order))stopUnsafeDuty(w,a);
        updateNeeds(w,a);
        if(canPack)packRation(w,a,from);
      }
      else if(a.group==='monster')menace(w,a);
      else {
        const altitude=a.alt;
        wildlife(w,a);
        // Lift off smoothly at dawn or when startled. Landing is handled by settle().
        if(!a.bed&&species[a.kind][2])a.alt=clamp(a.alt,altitude-2.5,altitude+2.5);
      }
    }
    w.actors=w.actors.filter(a=>!a.dead);
    if(w.actors.some(p=>p.agent))reviewVisitorOrders(w);
    else if(w.visitorsOnly)setPaused(w);
    for(const a of w.actors)if(a.group==='person'&&!w.daily.rows[a.id])tally(w,a);
    discoverBodies(w);
    w.fx=w.fx.filter(f=>w.tick-f.t<19);
    tickListeners.get(w)?.forEach(listener=>listener());
  }
  return {joinVillage,leaveVillage,dutyJobs,dutyTasks,dutyHold,selectDuty,resources,dailySummary,workClaim,claimText,mineTunnels,tunnelIndex,lampReport,lastLantern,deliveryX,workTicks,restMax,minNap,lanternReduction,reachableLamp,
    restLoss,cottagePercent,villagerSignal,onTick,rescueTimers,
    aidTicks,funeralQuiet,funeralGather,suitableSite,farmPlots,isProject,cottageIssue,cottageByNumber,projectSites,nextSection,projectCost,canReachPatient,clearProcession,reservedMeals,
    create,restore,setPaused,setTimeZone,setClockMode,setTimeLock,refreshClock,setSeasonMode,refreshSeason,lanterns,burnDuration,lampTime,crossbowRange,actorY,boltPose,boltFrame,monsterHeights,wildflowers,roostHeight,soundTree,treeHeight,appleX,firePoint,valleyWidth,entry,pitX,woundTicks,monsterPressure,walkingPace,tick,time,day,step,hour,edge,ground,clamp,wet,dark,season,animals,monsters,species};
})();
if(typeof module!=='undefined') module.exports=Glenmoss;
