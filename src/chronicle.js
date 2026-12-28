/* The event log, life histories and daily accounting. */
const GlenmossChronicle = (() => {
  const {day,stamp}=typeof module!=='undefined'?require('./core'):GlenmossCore;

  // A completed task or defeated monster can be gone before tick listeners
  // run. Keep the actual participants for this tick only, outside the save.
  const responses=new WeakMap();
  function recordResponse(w,target,helper,outcome){
    let batch=responses.get(w);
    if(batch?.tick!==w.tick){
      batch={tick:w.tick,entries:[]};
      responses.set(w,batch);
    }
    batch.entries.push({target,helper,outcome});
  }
  function responsesThisTick(w){
    const batch=responses.get(w);
    return batch?.tick===w.tick?batch.entries:[];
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

  return {log,recordResponse,responsesThisTick,tally,closeRow,rollDay,dailySummary,remember,memory,beginStory,chapter,recoverStory};
})();
if(typeof module!=='undefined')module.exports=GlenmossChronicle;
