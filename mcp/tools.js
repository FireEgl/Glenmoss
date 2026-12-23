'use strict';
const {McpServer}=require('@modelcontextprotocol/sdk/server/mcp.js');
const {z}=require('zod');
const {version}=require('../package.json');
const v=require('../src/world');
const duties=require('./duties');
const watchDuty=require('./watch');

const instructions='You are a visiting villager in Glenmoss. Call login once, then get_resources and list_duties. '+
  'Choose any duty, even at night. select_duty waits for one job and reports progress every 20 seconds when requested. '+
  'Without a progress token, a long job returns in_progress after 50 seconds and keeps running. '+
  'Check outcome and completedDuty. Use wait:false to return immediately, then get_status to check completedCycles. '+
  'Estimates use real seconds at current speed and exclude pauses, unpredictable waits and emergencies. '+
  'Idle visitors sleep in a safe cottage or read outdoors. You control meals with eat_supper and rest with sleep. '+
  'restPercent is energy remaining (100 fully rested, 0 exhausted). Hunger grows even during sleep. At 0 rest or 100 hunger, someone else must rescue you. '+
  'Choose light_lantern for one unlit lantern or attend_funeral to join a daytime service. '+
  'Do not poll continuously. Call logout when leaving the valley.';
const tools={
  login:{
    description:'Join this valley as one new villager. Pick a unique name of 1–20 characters starting with a letter.',
    input:{name:z.string().trim().min(1).max(20).regex(/^[\p{L}][\p{L}\p{M}\p{N} ’'-]*$/u)}
  },
  list_duties:{
    description:'List all duties with live site, supply and incident data, even before login. Each includes estimatedSeconds per cycle at current speed, excluding pauses and unpredictable waits. Waiting duties can still be selected.',
    readOnly:true
  },
  select_duty:{
    description:'Choose one job, day or night. Waits for completion or interruption, including time waiting for a worksite or an unpaused world. '+
      'Request MCP progress for updates every 20 real seconds. Without a progress token, returns in_progress after 50 seconds if still working. '+
      'Check get_status before repeating an order. Returns outcome, completedDuty and current status. '+
      'Auto chooses one job. Sleep returns at full rest and continues until reassigned. Use wait:false for an immediate assignment and estimatedSeconds.',
    input:{duty:z.string().min(1).max(32),wait:z.boolean().optional().describe('Wait for this cycle to finish. Defaults to true.')}
  },
  get_resources:{
    description:'Inspect stores, fields, trees, mine access, lanterns, threats, active funeral and projects. Each lit lantern cuts nighttime spawn chances by 5% of the cottage-based rate. Shortages are food needed to leave low supply (9), and extra timber and iron for repairs, rebuilding and the next cottage. Available before login.',
    readOnly:true
  },
  get_status:{
    description:'Check assignment, estimatedSeconds, idle, sleeping, lastCompletedDuty, completedCycles, health, cargo and clock. '+
      'restPercent is remaining energy from 100 (fully rested) to 0 (exhausted). At 1× it drains in 144 seconds awake and refills in 72 seconds asleep. '+
      'Hunger ranges from 0 (fed) to 100 (starving). At 1× it rises by '+(v.awakeHunger/v.step).toFixed(1)+' per second outside and '+(v.shelteredHunger/v.step).toFixed(1)+' indoors, including sleep. '+
      'At 0 rest or 100 hunger, the villager collapses and needs rescue. If dead, login again.',
    readOnly:true
  },
  logout:{description:'Leave the village and release your current job. Undelivered goods leave with you.'}
};
function serverFor(call){
  const server=new McpServer({name:'glenmoss',version},{instructions});
  for(const [name,spec] of Object.entries(tools)){
    server.registerTool(name,{
      description:spec.description,inputSchema:z.strictObject(spec.input||{}),
      annotations:{readOnlyHint:!!spec.readOnly,destructiveHint:name==='logout',openWorldHint:false}
    },(args,extra)=>{
      const progressToken=extra._meta?.progressToken;
      const notify=progressToken===undefined?undefined:progress=>extra.sendNotification({
        method:'notifications/progress',params:{...progress,progressToken}
      });
      return call(name,args,{signal:extra.signal,requestId:extra.requestId,notify});
    });
  }
  return server;
}

function reply(data){
  return {content:[{type:'text',text:JSON.stringify(data)}],structuredContent:data,...(data.error?{isError:true}:{})};
}
function status(a,speed){
  if(!a)return {state:'not_logged_in'};
  if(a.dead)return {state:'dead',name:a.kind};
  return {name:a.kind,state:a.down?(a.downCause?'incapacitated':'wounded'):a.travel!==undefined?'arriving':a.depth?'underground':a.inside?'indoors':'outside',
    ...(a.down?{cause:a.downCause||'wounds',secondsLeft:Math.ceil(a.down*v.step/speed)}:{}),
    duty:a.duty,activity:a.action,task:a.task?.job??null,x:Math.round(a.x),depth:Math.round(a.depth||0),
    restPercent:Math.ceil(100*a.rest/v.restMax),
    idle:a.duty==='sleep'&&!v.dutyHold(a),
    sleeping:!!a.inside&&(a.task?.job==='sleep'||a.action==='Sleeping'),
    lastCompletedDuty:a.lastCompletedDuty??null,completedCycles:{...a.completedCycles},
    health:Math.round(a.life*10)/10,maxHealth:10,hunger:Math.floor(a.hunger),
    carrying:a.cargo?{item:a.load,amount:a.cargo.amount}:null,
    delivered:{food:a.delivered.food,wheat:a.delivered.grain,timber:a.delivered.wood,iron:a.delivered.ore},
    cottagesCompleted:a.story.homes,repairs:a.story.repairs,rescues:a.story.rescues,monstersSlain:a.story.kills};
}
// Ownership lives only in this transport session. Neither a villager id nor a
// display name, both visible in the viewer, is a credential.
function villageSession(getWorld){
  let visitor,pending;
  function leave(){
    pending?.finish('logged_out');
    if(visitor&&!visitor.dead)v.leaveVillage(getWorld(),visitor);
    visitor=null;
  }
  const server=serverFor((name,args,request)=>{
    const w=getWorld();
    // Capture the clock and visitor together at reply time, including after a long wait.
    const result=extra=>{
      const minutes=Math.floor(v.time(w)*60+.00001);
      const time=[Math.floor(minutes/60),minutes%60].map(n=>String(n).padStart(2,'0')).join(':');
      const clock={tick:w.tick,day:v.day(w),time,dark:v.dark(w),weather:w.weather,
        season:v.season(w),paused:w.paused,speed:w.speed,locked:!!w.timeLock};
      return reply({clock,villager:status(visitor,w.speed),...extra});
    };
    pending?.check();
    if(name==='get_resources')return result(v.resources(w));
    const assignment=()=>visitor&&!visitor.dead?duties(w,visitor,visitor.duty)[0]:undefined;
    if(name==='get_status')return result({assignment:assignment()});
    if(name==='list_duties')return result({duties:duties(w,visitor)});
    if(name==='logout'){leave();return result()}
    if(name==='login'){
      const display=args.name.normalize('NFC').replace(/ +/g,' ');
      const match=s=>s.toLowerCase()===display.toLowerCase();
      if(visitor&&!visitor.dead){
        if(match(visitor.kind))return result();
        return result({error:'This session already has a villager. Log out before changing names.'});
      }
      if(w.actors.some(a=>match(a.kind))||Object.keys(v.species).some(match))
        return result({error:'Name taken. Pick a different villager name.'});
      if(w.actors.filter(a=>a.agent).length>=6)return result({error:'All six visiting places are occupied.'});
      visitor=v.joinVillage(w,display);
      return result();
    }
    if(!visitor||visitor.dead)return result({error:'Call login to join as a living villager first.'});
    if(!Object.hasOwn(v.dutyJobs,args.duty))
      return result({error:'Unknown duty. Choose an id from the list.',duties:duties(w,visitor)});
    pending?.finish('reassigned');
    v.selectDuty(w,visitor,args.duty);
    if(args.wait===false)return result({assignment:assignment()});
    return new Promise(resolve=>{
      pending=watchDuty(w,visitor,request,report=>{
        pending=null;
        // The SDK suppresses the response to a cancelled request, so there
        // will be no final event to close the HTTP response stream for us.
        if(report.outcome==='cancelled')server.server.transport?.closeSSEStream?.(request.requestId);
        resolve(result({...report,assignment:assignment()}));
      });
      pending.check();
    });
  });
  function disconnect(id){
    if(pending&&pending.requestId===id)pending.finish('disconnected');
  }
  return {server,leave,disconnect};
}
module.exports={serverFor,villageSession};
