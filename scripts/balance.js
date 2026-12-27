// Run the same seeds without rendering or reading the user's save.
// Example: node scripts/balance.js midnight 2 8
const v=require('../src/world');
const [mode='midnight',hours='2',seeds='8']=process.argv.slice(2);
const startHour={normal:0,noon:12,midnight:0,winter:0,dusk:18,sync:18,wintersync:0}[mode];
const selected=seeds.includes(',')?seeds.split(',').map(Number):null;
if(typeof startHour!=='number'||![hours,...(selected||[seeds])].every(n=>Number.isSafeInteger(+n)&&n>0)){
  console.error('Usage: node scripts/balance.js normal|midnight|noon|winter|dusk|sync|wintersync [hours] [seed count or comma-separated seeds]');
  process.exit(1);
}
const winter=mode==='winter'||mode==='wintersync',synced=mode==='sync'||mode==='wintersync';
const start=new Date(Date.UTC(2030,winter?0:2,1,startHour));
const ticksPerSecond=1/v.step;
const rows=[];
for(let i=0;i<(selected?.length??+seeds);i++){
  const seed=selected?selected[i]:i+1;
  const w=v.create(seed);
  if(mode!=='normal'){
    v.setClockMode(w,'local',start,'UTC');
    if(winter)v.setSeasonMode(w,'north',start);
    if(!synced)v.setTimeLock(w,true,start);
  }
  let empty=0,exposed=0,homes=0,population=0,hungerCollapses=0,exhaustion=0,rangerExhaustion=0;
  const down=new WeakSet();
  const seconds=3600*hours;
  for(let s=1;s<=seconds;s++){
    for(let j=1;j<=ticksPerSecond;j++){
      if(synced&&j===ticksPerSecond)v.refreshClock(w,new Date(+start+s*1000));
      v.tick(w);
      for(const p of w.actors)if(p.group==='person'){
        if(!p.down)down.delete(p);
        else if(!down.has(p)){
          down.add(p);
          if(p.downCause==='hunger')hungerCollapses++;
          if(p.downCause==='exhaustion'){
            exhaustion++;
            if(p.role==='Ranger')rangerExhaustion++;
          }
        }
      }
    }
    if(w.timeLock&&v.time(w)!==startHour)throw Error('Locked clock moved');
    const safe=w.houses.filter(h=>h.build===10&&h.health>5&&!h.fire).length;
    if(!safe)exposed++;
    if(!w.food)empty++;
    homes+=safe;
    population+=w.actors.filter(p=>p.group==='person').length;
  }
  const {visitors,harvests,births,deaths}=w.stats;
  rows.push({seed,emptyPct:100*empty/seconds,noShelterPct:100*exposed/seconds,
    residents:population/seconds,safeHomes:homes/seconds,finalIron:w.mine.ore,hungerCollapses,
    exhaustion,rangerExhaustion,
    visitors,harvests,births,deaths,pending:w.family.graves.filter(g=>g.pending).length});
}
const mean={seed:'Mean'};
for(const key of Object.keys(rows[0]).slice(1))mean[key]=rows.reduce((n,r)=>n+r[key],0)/rows.length;
console.log(mode+' · '+hours+' hours per valley · sampled once per simulation second');
console.table([...rows,mean].map(row=>Object.fromEntries(Object.entries(row).map(([key,n])=>
  [key,typeof n==='number'?+n.toFixed(2):n]))));
