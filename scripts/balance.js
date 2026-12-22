// Run the same seeds without rendering or reading the user's save.
// Example: node scripts/balance.js midnight 2 8
const v=require('../src/world');
const [mode='midnight',hours='2',seeds='8']=process.argv.slice(2);
const startHour={noon:12,midnight:0,winter:0,dusk:18,sync:18}[mode];
if(typeof startHour!=='number'||![hours,seeds].every(n=>Number.isSafeInteger(+n)&&n>0)){
  console.error('Usage: node scripts/balance.js midnight|noon|winter|dusk|sync [hours] [seeds]');
  process.exit(1);
}
const start=new Date(Date.UTC(2030,mode==='winter'?0:2,1,startHour));
const ticksPerSecond=1/v.step;
const rows=[];
for(let seed=1;seed<=+seeds;seed++){
  const w=v.create(seed);
  v.setClockMode(w,'local',start,'UTC');
  if(mode==='winter')v.setSeasonMode(w,'north',start);
  if(mode!=='sync')v.setTimeLock(w,true,start);
  let empty=0,exposed=0,homes=0,population=0;
  const seconds=3600*hours;
  for(let s=1;s<=seconds;s++){
    for(let j=1;j<=ticksPerSecond;j++){
      if(mode==='sync'&&j===ticksPerSecond)v.refreshClock(w,new Date(+start+s*1000));
      v.tick(w);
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
    residents:population/seconds,safeHomes:homes/seconds,finalIron:w.mine.ore,
    visitors,harvests,births,deaths,pending:w.family.graves.filter(g=>g.pending).length});
}
const mean={seed:'Mean'};
for(const key of Object.keys(rows[0]).slice(1))mean[key]=rows.reduce((n,r)=>n+r[key],0)/rows.length;
console.log(mode+' · '+hours+' hours per valley · sampled once per simulation second');
console.table([...rows,mean].map(row=>Object.fromEntries(Object.entries(row).map(([key,n])=>
  [key,typeof n==='number'?+n.toFixed(2):n]))));
