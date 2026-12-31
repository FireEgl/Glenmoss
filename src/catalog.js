/* Each key is a public duty. The job is the task a worker actually performs.
   Site eligibility applies before priorities, claims and available supplies. */
const GlenmossCatalog=(()=>{
  const appleCount=t=>t.fruit+(t.windfall?1:0);
  const harvestGrowth=.94;
  const growing=c=>c.growth>0&&c.growth<harvestGrowth;
  const standing=h=>h.build===10&&h.health>0&&!h.fire;
  const safeHome=h=>standing(h)&&h.health>5;
  const repairable=h=>h.build===10&&!h.fire&&
    (h.health<100||h.repairTicks!==undefined||h.scorch||h.tiles);

  const field='Heading to the fields',worksite='Heading to the worksite';
  const building={job:'build',reach:11,approach:worksite,sites:'houses',exclusive:true,project:true};
  const catalog={
    auto:{
      job:'leisure',shortLabel:'Leisure break',label:'Passive break only. Read a book or take a stroll.',
      estimateFor:'one reading break or stroll, with no village work'
    },
    guard:{
      job:'patrol',shortLabel:'Guard the village',
      label:'Patrol with crossbows to kill monsters first and hunt at 30 food or less. Collect nearby meat before hunting adult rabbits (2 food), deer or boar (4). Set monsterId to pursue only that monster.',
      estimateFor:'one patrol leg',targetEstimateFor:'until the selected monster dies or escapes'
    },
    harvest:{
      job:'reap',reach:7,approach:field,
      depleted:'No ripe crops remain to harvest.',
      sites:'crops',eligible:c=>c.growth>=harvestGrowth,exclusive:true,deliver:true,
      label:'Harvest ripe crops',estimateFor:'one basket delivered'
    },
    pick_apples:{
      depleted:'No apples remain to gather.',
      job:'pick',sites:'trees',eligible:t=>!t.fire&&appleCount(t)>0,exclusive:true,deliver:true,
      label:'Pick apples',estimateFor:'one basket delivered'
    },
    collect_eggs:{
      depleted:'The nests are empty.',
      job:'gather',reach:10,approach:'Walking to the nest',
      sites:'nests',eligible:n=>n.eggs>0,exclusive:true,deliver:true,
      label:'Collect eggs for food',estimateFor:'up to 3 eggs from one nest delivered, 1 food each'
    },
    plant:{
      depleted:'No empty plots remain to plant.',
      job:'sow',reach:7,approach:field,
      sites:'crops',eligible:c=>c.growth===0,exclusive:true,
      label:'Plant crops',estimateFor:'one plot planted'
    },
    water:{
      depleted:'No growing plots need watering on this round.',
      job:'water',reach:7,approach:field,
      sites:'crops',eligible:c=>c.water<1&&growing(c),exclusive:true,
      label:'Water crops',estimateFor:'one plot watered'
    },
    weed:{
      depleted:'No growing plots remain to weed on this round.',
      job:'tend',reach:7,approach:field,
      sites:'crops',eligible:growing,exclusive:true,
      label:'Weed crops',estimateFor:'one plot weeded'
    },
    chop_wood:{
      depleted:'No mature trees remain available to cut.',
      job:'fell',reach:9,approach:'Looking for timber',
      sites:'trees',eligible:t=>!t.fire&&t.size>=1&&!t.protected,exclusive:true,deliver:true,
      label:'Chop timber',estimateFor:'one tree felled and timber delivered'
    },
    mine:{
      job:'mine',exclusive:true,deliver:true,
      label:'Mine iron',estimateFor:'one load delivered'
    },
    repair:{
      depleted:'No cottages need repairs now.',
      job:'repair',reach:17,approach:worksite,
      sites:'houses',eligible:repairable,exclusive:true,project:true,
      label:'Repair a cottage',estimateFor:'one cottage repaired'
    },
    rebuild:{
      depleted:'No ruined cottages remain to rebuild.',
      ...building,eligible:h=>h.burnedAt!==undefined,
      label:'Rebuild a cottage',estimateFor:'one cottage rebuilt'
    },
    build:{
      depleted:'No building sites remain unfinished.',
      ...building,eligible:h=>h.build<10&&h.burnedAt===undefined,
      label:'Build a cottage',estimateFor:'one cottage completed'
    },
    sleep:{
      job:'sleep',sites:'houses',eligible:safeHome,standby:'Looking for a reading spot',
      idleBelow:.5,
      shortLabel:'Sleep',label:'Sleep until reassigned',estimateFor:'full rest, then keep sleeping until reassigned'
    },
    fight_fire:{
      depleted:'The fire has ended. No other fires remain.',
      job:'douse',shortLabel:'Fight fire',label:'Fight a cottage or tree fire',standby:'Responding to a fire',
      estimateFor:'one fire, including repeat bucket trips'
    },
    rescue:{
      job:'rescue',exclusive:true,shortLabel:'Rescue a villager',label:'Help a wounded or collapsed villager up',
      standby:'Responding to a call for help',estimateFor:'one villager rescued'
    },
    attend_funeral:{
      depleted:'The funeral ended before arrival.',
      job:'funeral',label:'Attend a funeral',standby:'Joining the funeral',
      estimateFor:'the end of a service reached in time'
    },
    light_lantern:{
      depleted:'No unlit lanterns are reachable now.',
      job:'relight',exclusive:true,label:'Light a lantern',standby:'Checking the lanterns',
      estimateFor:'one path or porch lantern lit'
    },
    eat_supper:{
      job:'eat',approach:'Heading to supper',label:'Eat supper',standby:'Waiting for supper',
      // Hunger rises from zero as the time left before starvation falls.
      canOrder:a=>a.hunger>50,
      estimateFor:'one meal from the village pantry'
    }
  };
  // Derive the fast lookup tables once. A new build and a rebuild share
  // one claim type, and the target cottage distinguishes the two.
  const dutyJobs={},byJob={},exclusive={},suitableSite={},standby={};
  for(const [id,rule] of Object.entries(catalog)){
    dutyJobs[id]=rule.job;
    if(id!=='rebuild'){
      byJob[rule.job]={id,...rule};
      if(rule.exclusive)exclusive[rule.job]=id;
    }
    if(rule.eligible)suitableSite[id]=rule.eligible;
    if(rule.standby)standby[id]=rule.standby;
  }
  const isProject=id=>!!catalog[id]?.project;
  function winterIssue(id){
    if(id==='pick_apples')return 'Winter cleared the orchard. There are no apples to pick.';
    if(catalog[id]?.sites==='crops')return 'Winter froze the fields.';
  }
  const waitingLabel=id=>standby[id]||'Waiting to '+id.replaceAll('_',' ');
  return {catalog,dutyJobs,byJob,exclusive,suitableSite,standby,isProject,waitingLabel,
    winterIssue,appleCount,harvestGrowth,growing,standing,safeHome};
})();
if(typeof module!=='undefined')module.exports=GlenmossCatalog;
