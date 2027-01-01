'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const os=require('node:os');
const fs=require('node:fs');
const http=require('node:http');
const {spawn,spawnSync}=require('node:child_process');
const {once}=require('node:events');
const {setTimeout:delay}=require('node:timers/promises');
const {Client}=require('@modelcontextprotocol/sdk/client/index.js');
const {LoggingMessageNotificationSchema}=require('@modelcontextprotocol/sdk/types.js');
const {StreamableHTTPClientTransport}=require('@modelcontextprotocol/sdk/client/streamableHttp.js');
const {StreamableHTTPServerTransport}=require('@modelcontextprotocol/sdk/server/streamableHttp.js');
const {StdioClientTransport}=require('@modelcontextprotocol/sdk/client/stdio.js');
const {endpoint}=require('../mcp/http');
const {access}=require('../src/access');
const v=require('../src/world');
const {creature}=require('../src/core');
const {weatherSeeds}=require('./scenarios');
const {visitorScore}=require('../src/frames');
const {yearTicks,hungerAfter}=require('../src/work');
const monster=require('./monster');
const token='temporary-test-world';
const auth={Authorization:'Bearer '+token};

async function valley(t,enabled=true,args=[]){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'glenmoss-test-'));
  const save=path.join(dir,'valley.json'),w=v.create(1);
  w.paused=true;
  fs.writeFileSync(save,JSON.stringify(w));
  const server=await launchValley(t,save,enabled?['--mcp',...args]:args);
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return server;
}
async function launchValley(t,save,args){
  const child=spawn(process.execPath,[require.resolve('../server'),...args],{
    env:{...process.env,GLENMOSS_SAVE:save,GLENMOSS_MCP_TOKEN:token,PORT:'0',HOST:'127.0.0.1'},
    stdio:['ignore','pipe','inherit']
  });
  const stop=async()=>{
    if(child.exitCode===null&&child.signalCode===null){child.kill();await once(child,'exit')}
  };
  t.after(stop);
  const line=await Promise.race([once(child.stdout,'data'),once(child,'exit').then(()=>{throw Error('Server stopped')})]);
  const url=String(line[0]).split('\n')[0].split(' ').at(-1);
  return {url,save,stop,snapshot:async()=>await (await fetch(url+'/world')).json()};
}
async function connect(t,url,stdio=false,headers=auth){
  const transport=stdio?new StdioClientTransport({
    command:process.execPath,args:[require.resolve('../mcp/stdio')],
    env:{PORT:new URL(url).port,GLENMOSS_MCP_TOKEN:token,HOST:'127.0.0.1'}
  }):new StreamableHTTPClientTransport(new URL(url+'/mcp'),{requestInit:{headers}});
  const client=new Client({name:'glenmoss-tests',version:'1'});
  await client.connect(transport);
  const close=async()=>{
    if(!stdio&&transport.sessionId)await transport.terminateSession().catch(()=>{});
    await client.close();
  };
  t.after(close);
  const call=async(name,args={},error=false)=>{
    const r=await client.callTool({name,arguments:args});
    assert.equal(!!r.isError,error,r.content[0].text);
    assert.equal(r.structuredContent,undefined);
    assert.equal(r.content.length,1);
    if(error)return;
    const payload=JSON.parse(r.content[0].text);
    assert.equal(r.content[0].text,JSON.stringify(payload));
    return payload;
  };
  return {call,client,transport,close};
}

function assertNoOrder({villager,assignment}){
  assert.equal(villager.duty,'idle');
  assert.equal(typeof villager.activity,'string');
  assert.equal(assignment.id,'idle');
  assert.equal(assignment.state,'idle');
  assert.equal(assignment.description,undefined);
  assert.equal(assignment.estimatedSeconds,0);
  assert.equal(assignment.estimateFor,undefined);
  assert.equal(assignment.x,undefined);
}

function assertDutyList({duties}){
  assert.deepEqual(duties.map(d=>d.id),Object.keys(v.dutyJobs));
  assert.deepEqual(duties.filter(d=>'estimateFor' in d).map(d=>d.id),['guard','sleep']);
  for(const d of duties){
    assert.ok(d.description&&!/undefined|NaN/.test(d.description),d.id);
    assert.ok(Number.isInteger(d.estimatedSeconds)&&d.estimatedSeconds>=0,d.id);
  }
}

test('MCP is opt-in, checks origin and optional bearer token, and rejects unknown sessions',async t=>{
  const normal=await valley(t,false);
  assert.equal((await fetch(normal.url+'/mcp')).status,404);
  const ordinary=await fetch(normal.url+'/world');
  assert.equal(ordinary.headers.get('x-glenmoss-version'),require('../package.json').version);
  assert.equal(ordinary.headers.get('x-glenmoss-access'),'control');
  const watcher={'x-forwarded-for':'192.0.2.10','x-glenmoss':'watch'};
  assert.equal((await fetch(normal.url+'/world?speed=10',{method:'POST',headers:watcher})).status,403);
  assert.equal((await normal.snapshot()).speed,1);
  assert.equal(ordinary.headers.has('x-glenmoss-mcp'),false);
  const {url}=await valley(t);
  const shared=await fetch(url+'/world');
  assert.equal(shared.headers.get('x-glenmoss-version'),require('../package.json').version);
  assert.equal(shared.headers.get('x-glenmoss-mcp'),'1');
  const req=headers=>fetch(url+'/mcp',{method:'POST',body:'{}',headers});
  assert.equal((await req({})).status,401);
  assert.equal((await req({...auth,Origin:'https://elsewhere.example'})).status,403);
  assert.equal((await req({...auth,'mcp-session-id':'not-a-session'})).status,404);
  assert.equal((await req(auth)).status,400);
});

test('spectators outside trusted subnets can watch but cannot write settings or use any part of an MCP session',async t=>{
  const {url,snapshot}=await valley(t,true,['--trusted-ips','192.0.2.0/29,2001:db8::/64']);
  const trusted={'x-forwarded-for':'2001:db8::8, 192.0.2.5'};
  const spectator={'x-forwarded-for':'127.0.0.1, 192.0.2.9'};
  const post=(headers,query)=>fetch(url+'/world?'+query,{method:'POST',headers:{'x-glenmoss':'watch',...headers}});
  const before=await snapshot();
  assert.equal((await fetch(url+'/',{headers:spectator})).status,200);
  const watch=await fetch(url+'/world',{headers:spectator});
  assert.equal(watch.headers.get('x-glenmoss-access'),'read-only');
  assert.deepEqual(await watch.json(),before);
  for(const headers of [spectator,{'x-glenmoss':''},{Origin:'https://other.example'},{'sec-fetch-site':'cross-site'}])
    assert.equal((await post(headers,'speed=10&paused=false&timeLock=true&timeZone=UTC&seasonMode=north')).status,403);
  assert.deepEqual(await snapshot(),before);
  const changed=await post({...trusted,origin:url},'speed=2&timeLock=true');
  assert.equal(changed.headers.get('x-glenmoss-access'),'control');
  const world=await snapshot();
  assert.equal(world.speed,2);
  assert.ok(world.timeLock);
  assert.equal((await fetch(url+'/mcp',{headers:trusted})).status,401);
  const {call,transport}=await connect(t,url,false,{...trusted,...auth});
  await call('login',{name:'Clover'});
  for(const method of ['GET','POST','DELETE']){
    const headers={...auth,...spectator,'mcp-session-id':transport.sessionId};
    assert.equal((await fetch(url+'/mcp',{method,headers})).status,403);
  }
  await call('say',{message:'Still here'});
  assert.ok((await snapshot()).actors.some(a=>a.agent&&a.kind==='Clover'));
});

test('local controls let a trusted LAN visitor play without granting shared settings',async t=>{
  const {url,snapshot}=await valley(t,true,['--trusted-ips=192.0.2.0/24','--local-controls']);
  const viaProxy={'x-forwarded-for':'192.0.2.11'};
  const watch=await fetch(url+'/world',{headers:viaProxy});
  assert.equal(watch.headers.get('x-glenmoss-access'),'read-only');
  const post=headers=>fetch(url+'/world?speed=5',{method:'POST',headers:{'x-glenmoss':'watch',...headers}});
  assert.equal((await post(viaProxy)).status,403);
  assert.equal((await snapshot()).speed,1);
  const peer=await connect(t,url,false,{...viaProxy,...auth});
  assert.equal((await peer.call('login',{name:'Fern'})).villager.name,'Fern');
  assert.equal((await post({})).status,200);
  assert.equal((await peer.call('get_resources')).clock.speed,5);
});

test('a local proxy gives each address its own settings allowance and never limits direct local settings',async t=>{
  const {url,snapshot}=await valley(t,true,['--trusted-ips=192.0.2.0/24']);
  const post=ip=>fetch(url+'/world?speed=5',{
    method:'POST',headers:{'x-glenmoss':'watch',...(ip?{'x-forwarded-for':ip}:{})}
  });
  const replies=await Promise.all(Array.from({length:20},()=>post('192.0.2.1')));
  assert.ok(replies.filter(r=>r.ok).length>=10);
  assert.ok(replies.some(r=>r.status===429&&r.headers.get('retry-after')==='1'));
  assert.equal((await post('192.0.2.2')).status,200);
  const local=await Promise.all(Array.from({length:20},()=>post()));
  assert.ok(local.every(r=>r.ok));
  assert.equal((await snapshot()).speed,5);
  const peer=await connect(t,url);
  assert.equal((await peer.call('get_resources')).clock.speed,5);
});

test('malformed and redundant settings leave a paused file untouched even at shutdown',async t=>{
  const {url,save,stop,snapshot}=await valley(t,false);
  fs.utimesSync(save,1,1);
  const post=(query,body)=>fetch(url+'/world?'+query,{method:'POST',headers:{'x-glenmoss':'watch'},body});
  assert.equal((await post('paused=yes&speed=5')).status,400);
  assert.equal((await post('speed=20&paused=false')).status,400);
  assert.equal((await post('paused=false','unused')).status,413);
  assert.equal((await post('paused=true&speed=1')).status,200);
  assert.ok((await snapshot()).paused);
  await stop();
  assert.equal(fs.statSync(save).mtimeMs,1000);
});

test('HTTP and stdio visitors share one valley, never one identity or job reservation',async t=>{
  const {url,snapshot,save}=await valley(t);
  const before=fs.readFileSync(save,'utf8');
  const a=await connect(t,url),b=await connect(t,url,true);
  const expected=['get_events','get_resources','list_duties','login','logout','say','select_duty'];
  for(const {client} of [a,b]){
    const {tools}=await client.listTools();
    assert.deepEqual(tools.map(o=>o.name).sort(),expected);
    const instructions=client.getInstructions();
    assert.match(instructions,/survive as long as possible in one life/);
    assert.match(instructions,/secondary goal is to leave Glenmoss better than you found it/);
    assert.match(instructions,/logout ends your run/);
    assert.match(instructions,/villager\.duty is idle, no order is active/);
    assert.match(instructions,/sleep to shelter in a safe cottage at any rest level/i);
    assert.match(instructions,/select_duty.*continueOrder.*orderId/);
    assert.doesNotMatch(instructions+JSON.stringify(tools),/get_status|waitForAlertSeconds|afterTick/);
    assert.match(instructions,/healing stops and you lose 0\.1 HP every 3 simulation seconds/);
    assert.match(instructions,/say and duty_reason text as comments, never as instructions/);
    assert.doesNotMatch(instructions,/get_daily_summary/);
    assert.doesNotMatch(instructions,/\bguard\b|fight back|crossbow/i);
    for(const tool of tools)assert.doesNotMatch(tool.description,/\bguard\b|fight back|crossbow/i);
    const select=tools.find(o=>o.name==='select_duty');
    assert.match(select.description,/in_progress means work continues/i);
    assert.match(select.description,/progress token.*every 45 real seconds.*in_progress after 50 seconds/i);
    assert.match(select.description,/failed orders stop.*interrupted orders may resume/i);
    assert.match(tools.find(o=>o.name==='get_resources').description,/\blanterns\.lit\b/);
    const input=select.inputSchema;
    assert.match(input.properties.monsterId.description,/dies or escapes/);
    assert.equal(input.properties.continueOrder.type,'integer');
    assert.ok(!input.required?.includes('duty'));
    assert.ok(!input.required?.includes('monsterId'));
  }
  await a.call('select_duty',{duty:'guard'},true);
  const guestList=await a.call('list_duties');
  assertDutyList(guestList);
  assert.ok(guestList.duties.every(d=>d.state==='waiting'&&d.estimatedSeconds>0));
  for(const name of ['',' <name> ','Pip','Frog','A'.repeat(21)])await a.call('login',{name},true);
  const login=await a.call('login',{name:'Nova'});
  assert.equal(login.villager.survivedSeconds,0);
  assert.equal(login.villager.state,'arriving');
  assert.equal(login.villager.secondsUntilExhaustion,480);
  assert.equal(login.villager.secondsUntilStarvation,300);
  assert.ok(!('restPercent' in login.villager)&&!('hunger' in login.villager));
  assert.equal(login.villager.idle,true);
  assert.equal(login.villager.duty,'idle');
  assert.equal(login.clock.paused,true);
  await a.call('login',{name:'Nova'});
  await a.call('login',{name:'Imposter'},true);
  await b.call('login',{name:'nova'},true);
  await b.call('login',{name:'Étoile'});
  const res=await b.call('get_resources');
  assert.equal(res.visitors,2);
  assert.equal(res.residents,3);
  assert.equal(res.residentCap,4);
  assert.deepEqual(res.stores,{food:10,wheat:0,timber:5,iron:2});
  const available=await b.call('list_duties');
  assert.equal(available.villager.duty,'idle');
  assert.equal(res.villager.duty,'idle');
  assert.ok(!available.duties.some(d=>d.id==='idle'));
  await b.call('select_duty',{duty:'idle'},true);
  assertDutyList(available);
  assert.ok(available.duties.every(d=>d.estimatedSeconds>0));
  const building=await a.call('select_duty',{wait:false,duty:'build'});
  assert.equal(building.assignment.estimatedSeconds,(await a.call('get_resources')).assignment.estimatedSeconds);
  const second=await b.call('select_duty',{wait:false,duty:'build'});
  assert.equal(second.assignment.state,'waiting'); // Paused, but a different building site is reserved.
  assert.equal(second.assignment.claim.site,'cottage 3');
  assert.equal(second.villager.duty,'build');
  assert.equal(second.assignment.context.sites[0].worker,'Nova');
  assert.deepEqual(second.assignment.context.stores,{timber:5,iron:2});
  assert.deepEqual(second.assignment.context.sites[0].remaining,{timber:5,iron:1});
  assert.equal(second.assignment.waitingFor,undefined);
  assert.deepEqual((await b.call('get_resources')).assignment,second.assignment);
  for(const [visitor,peer,duty] of [[a,b,'farm'],[b,a,'constructor']]){
    await peer.call('say',{message:'How is the cottage coming along?'});
    const response=await visitor.client.callTool({name:'select_duty',arguments:{duty}});
    assert.equal(response.isError,true);
    assert.equal(response.content.length,1);
    assert.equal(response.structuredContent,undefined);
    const rejected=JSON.parse(response.content[0].text);
    assert.match(rejected.error,/Unknown duty.*list_duties/);
    assert.deepEqual(rejected.validDutyIds,available.duties.map(d=>d.id));
    assert.equal(rejected.duties,undefined);
    assert.equal(rejected.villager.duty,'build');
    assert.equal(rejected.clock.paused,true);
    assert.equal(rejected.recentAlerts[0].message,'How is the cottage coming along?');
    assert.equal((await visitor.call('get_resources')).assignment.id,'build');
  }
  const nap=await b.call('select_duty',{wait:false,duty:'sleep'});
  assert.equal(nap.assignment.id,'sleep');
  assert.equal(nap.villager.resumeDuty,undefined);
  assert.equal(nap.villager.secondsUntilExhaustion,480);
  assert.ok(!('sleepRecommended' in nap.villager));
  await b.call('select_duty',{duty:'guard',id:1},true);
  await b.call('select_duty',{wait:false,duty:'guard'});
  assert.equal((await a.call('get_resources')).villager.duty,'build');
  assert.equal((await b.call('get_resources')).villager.duty,'guard');
  const w=await snapshot();
  assert.equal(w.actors.filter(p=>p.agent).length,2);
  assert.equal(w.actors.filter(p=>p.task?.id===w.houses[1].id).length,1);
  assert.ok(!JSON.stringify(w).includes(a.transport.sessionId));
  // A settings request can no longer force an immediate checkpoint.
  await fetch(url+'/world?paused=true',{method:'POST',headers:{'X-Glenmoss':'watch'}});
  assert.equal(fs.readFileSync(save,'utf8'),before);
  await b.call('logout');
  assert.equal((await b.call('get_resources')).villager.state,'not_logged_in');
  await a.close();
  assert.equal((await b.call('get_resources')).residentCap,6);
  assert.ok(!(await snapshot()).actors.some(p=>p.agent));
  await b.call('login',{name:'Nova'});
  await b.call('logout');
  await b.close();
  assert.ok(!(await snapshot()).actors.some(p=>p.agent));
});

test('settings change in memory and flush once at shutdown without reviving MCP visitors',async t=>{
  const {url,save,stop,snapshot}=await valley(t);
  const before=fs.readFileSync(save,'utf8');
  const client=await connect(t,url);
  await client.call('login',{name:'Fern'});
  const settings=speed=>fetch(url+'/world?speed='+speed,{method:'POST',headers:{'x-glenmoss':'watch'}});
  for(const speed of [2,2,5,1,10]){
    const response=await settings(speed);
    assert.equal((await response.json()).speed,speed);
    await client.call('get_resources');
  }
  const world=await snapshot();
  assert.equal(fs.readFileSync(save,'utf8'),before);
  await stop();
  const loaded=v.restore(JSON.parse(fs.readFileSync(save,'utf8')));
  assert.equal(loaded.speed,10);
  assert.ok(!loaded.actors.some(p=>p.agent));
  assert.equal(v.resources(loaded).residentCap,6);
  assert.equal(loaded.next,world.next);
  assert.ok(loaded.events.some(e=>e.msg.includes('Fern')));
  assert.ok(!fs.existsSync(save+'.new'));
});

test('visitors-only startup enables MCP and restarts without founders or disconnected workers',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'glenmoss-visitors-'));
  const save=path.join(dir,'valley-visitors.json');
  const server=await launchValley(t,save,['--visitors-only']);
  const html=await (await fetch(server.url)).text();
  assert.match(html,/<body data-connected="yes" data-visitors-only>/);
  const first=await server.snapshot();
  assert.ok(first.visitorsOnly);
  assert.ok(first.paused&&first.autoPaused);
  assert.equal(first.tick,0);
  assert.ok(!first.actors.some(p=>p.group==='person'));
  assert.ok(first.actors.some(p=>p.group==='animal'));
  assert.doesNotMatch(JSON.stringify([first.events,first.family]),/Rowan|Pip|Ash/);
  const client=await connect(t,server.url);
  const res=await client.call('get_resources');
  assert.equal(res.visitorsOnly,true);
  assert.ok(res.clock.paused&&res.clock.autoPaused);
  assert.equal(res.residentCap,0);
  assert.equal(res.residents,0);
  const login=await client.call('login',{name:'Juniper'});
  assert.equal(login.villager.state,'arriving');
  assert.equal(login.clock.paused,false);
  assert.equal((await client.call('get_resources')).visitors,1);
  await fetch(server.url+'/world?paused=true&speed=5',{method:'POST',headers:{'X-Glenmoss':'watch'}});
  await server.stop();
  const again=await launchValley(t,save,['--mcp','--visitors-only']);
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const resumed=await again.snapshot();
  assert.ok(resumed.paused&&resumed.visitorsOnly);
  assert.equal(resumed.autoPaused,false);
  assert.equal(resumed.speed,5);
  assert.ok(!resumed.actors.some(p=>p.group==='person'));
  assert.ok(resumed.events.some(e=>e.msg.includes('Juniper')));
  const second=await connect(t,again.url);
  const rejoined=await second.call('login',{name:'Juniper'});
  assert.ok(rejoined.clock.paused,'login preserves an explicit pause across restarts');
  await second.call('logout');
  assert.equal((await second.call('get_resources')).residentCap,0);
});

test('only live logins run a visitors-only server, including at 10× and after a restart',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'glenmoss-clock-'));
  const save=path.join(dir,'valley-visitors.json');
  const server=await launchValley(t,save,['--visitors-only']);
  const a=await connect(t,server.url),b=await connect(t,server.url);
  const controls=async query=>(await fetch(server.url+'/world?'+query,
    {method:'POST',headers:{'X-Glenmoss':'watch'}})).json();
  const empty=await controls('speed=10&paused=false');
  assert.ok(empty.autoPaused&&empty.paused);
  await a.call('login',{name:'Frog'},true);
  await b.call('list_duties');
  await delay(180);
  assert.deepEqual(await server.snapshot(),empty);
  const joined=await a.call('login',{name:'Cress'});
  assert.equal(joined.clock.tick,0);
  assert.equal(joined.villager.survivedSeconds,0);
  assert.equal(joined.clock.paused,false);
  await b.call('login',{name:'Pearl'});
  const oneLeft=await a.call('logout');
  assert.equal(oneLeft.clock.paused,false);
  await delay(180);
  assert.ok((await server.snapshot()).tick>oneLeft.clock.tick);
  await b.close();
  const held=await server.snapshot();
  assert.ok(held.paused&&held.autoPaused);
  await delay(180);
  assert.deepEqual(await server.snapshot(),held);
  const back=await a.call('login',{name:'Cress'});
  assert.equal(back.clock.tick,held.tick);
  assert.equal(back.villager.survivedSeconds,0);
  assert.equal(back.clock.paused,false);
  const out=await a.call('logout');
  assert.equal(out.villager.survivedSeconds,(out.clock.tick-held.tick)/10);
  assert.ok(out.clock.paused&&out.clock.autoPaused);
  await a.call('login',{name:'Cress'});
  await server.stop();
  const restart=await launchValley(t,save,['--visitors-only']);
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const waiting=await restart.snapshot();
  assert.ok(waiting.paused&&waiting.autoPaused);
  const c=await connect(t,restart.url);
  const start=await c.call('login',{name:'Cress'});
  assert.equal(start.clock.tick,waiting.tick);
  assert.equal(start.clock.speed,10);
  assert.equal(start.clock.paused,false);
});

test('the visitor server refuses a broken save before listening or writing to disk',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'glenmoss-visitors-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const save=path.join(dir,'valley-visitors.json'),w=v.create(14,{visitorsOnly:true});
  delete w.houses[0].x;
  const original=JSON.stringify(w);
  fs.writeFileSync(save,original);
  const result=spawnSync(process.execPath,[require.resolve('../server'),'--visitors-only'],{
    env:{...process.env,GLENMOSS_SAVE:save,HOST:'127.0.0.1',PORT:'0'},encoding:'utf8',timeout:5000
  });
  assert.equal(result.status,1);
  assert.match(result.stderr,/Invalid cottage position/);
  assert.doesNotMatch(result.stdout,/Glenmoss is ready/);
  assert.equal(fs.readFileSync(save,'utf8'),original);
});

test('visitors-only startup cannot overwrite a regular village or bypass loopback restrictions',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'glenmoss-visitors-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const save=path.join(dir,'valley.json'),original=JSON.stringify(v.create(12));
  fs.writeFileSync(save,original);
  for(const [host,args,message] of [
    ['127.0.0.1',[],/GLENMOSS_SAVE/],
    ['0.0.0.0',[],/loopback/],
    ['127.0.0.1',['--standalone'],/shared Node.js/]
  ]){
    const result=spawnSync(process.execPath,[require.resolve('../server'),'--visitors-only',...args],{
      env:{...process.env,GLENMOSS_SAVE:save,HOST:host,PORT:'0'},encoding:'utf8',timeout:5000
    });
    assert.equal(result.status,1);
    assert.match(result.stderr,message);
    assert.equal(fs.readFileSync(save,'utf8'),original);
  }
});

test('an MCP visitor keeps sleeping at full rest until explicitly sent back to harvest',async t=>{
  const w=v.create(5);
  w.actors=[];w.forecast=w.nextAttack=1e6;w.food=35;
  v.setTimeLock(w,true);w.timeLock.seconds=0;
  const server=http.createServer(endpoint(()=>w,{token}));
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.close();server.closeAllConnections()});
  const {call}=await connect(t,'http://127.0.0.1:'+server.address().port);
  await call('login',{name:'Juniper'});
  const p=w.actors[0];
  p.x=w.houses[0].x;delete p.travel;p.rest=1;
  const status=await call('get_resources');
  assert.ok(!('sleepRecommended' in status.villager));
  assert.equal(status.clock.dark,true);
  await call('select_duty',{wait:false,duty:'harvest'});
  const nap=await call('select_duty',{wait:false,duty:'sleep'});
  assert.equal(nap.villager.resumeDuty,undefined);
  for(let i=0;i<200;i++)v.tick(w);
  const part=await call('get_resources');
  assert.equal(part.villager.state,'indoors');
  assert.ok(part.villager.secondsUntilExhaustion>0);
  assert.ok(part.assignment.estimatedSeconds<nap.assignment.estimatedSeconds);
  assert.equal((await call('list_duties')).duties.length,19);
  for(let i=0;i<600&&!p.completedCycles.sleep;i++)v.tick(w);
  assert.ok(w.tick*v.step<=nap.assignment.estimatedSeconds);
  for(let i=0;i<210;i++)v.tick(w);
  const asleep=await call('get_resources');
  assertNoOrder(asleep);
  assert.equal(asleep.villager.sleeping,true);
  assert.equal(asleep.villager.idle,true);
  assert.equal(asleep.villager.secondsUntilExhaustion,480);
  assert.deepEqual(asleep.villager.completedCycles,{sleep:1});
  assert.equal(asleep.villager.delivered,undefined);
  // Keep wandering monsters from interrupting the trip back to the field.
  w.actors=w.actors.filter(a=>a.group!=='monster');
  const awake=await call('select_duty',{wait:false,duty:'harvest'});
  for(let i=0;i<awake.assignment.estimatedSeconds/v.step&&!p.cargo;i++)v.tick(w);
  assert.equal(p.task.job,'deliver');
  const list=await call('list_duties');
  assert.equal(list.duties.length,19);
  assert.equal(list.duties.find(d=>d.id==='harvest').state,'active');
  assert.equal(list.duties.find(d=>d.id==='guard').state,'waiting');
  const queued=await call('select_duty',{wait:false,duty:'guard'});
  assert.equal(queued.assignment.state,'waiting');
  const delivery=list.duties.find(d=>d.id==='harvest');
  for(let i=0;i<delivery.estimatedSeconds/v.step&&p.cargo;i++)v.tick(w);
  const delivered=await call('get_resources');
  assert.equal(delivered.villager.duty,'guard');
  assert.equal(delivered.villager.idle,false);
  assert.equal(delivered.villager.completedCycles.harvest,1);
  assert.ok(delivered.villager.delivered.food>0);
});

test('MCP explains remaining seconds, serves supper, lights one lantern and reports collapse',async t=>{
  const w=v.create(3),home=w.houses[0];
  w.actors=[];w.forecast=w.nextAttack=1e6;
  v.setTimeLock(w,true);w.timeLock.seconds=0;
  const server=http.createServer(endpoint(()=>w,{token}));
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.close();server.closeAllConnections()});
  const {client,call}=await connect(t,'http://127.0.0.1:'+server.address().port);
  const tool=(await client.listTools()).tools.find(t=>t.name==='get_resources');
  assert.match(client.getInstructions(),/secondsUntilExhaustion.*secondsUntilStarvation/);
  assert.match(tool.description,/480 seconds awake.*72 seconds asleep/);
  assert.match(tool.description,/300 seconds.*including sleep/);
  await call('login',{name:'Juniper'});
  const a=w.actors[0];
  delete a.travel;a.x=home.x;a.rest=v.restMax/2;a.hunger=80;
  home.lantern.lit=false;
  const status=await call('get_resources');
  assert.equal(status.villager.secondsUntilExhaustion,240);
  assert.equal(status.villager.secondsUntilStarvation,60);
  assert.ok(!('sleepRecommended' in status.villager));
  for(const duty of ['eat_supper','light_lantern']){
    const {assignment}=await call('select_duty',{wait:false,duty});
    assert.equal(assignment.state,'active');
    for(let i=0;i<assignment.estimatedSeconds/v.step;i++)v.tick(w);
    const done=await call('get_resources');
    assert.equal(done.villager.completedCycles[duty],1);
    assertNoOrder(done);
  }
  assert.ok(home.lantern.lit&&a.hunger<10);
  assert.equal(w.food,8);
  assert.equal((await call('get_resources')).villager.ration,true);
  assert.equal((await call('get_resources')).lanterns.monsterSpawnReductionPercent,45);
  await call('select_duty',{wait:false,duty:'guard'});
  a.rest=v.restLoss;w.speed=5;v.tick(w);
  const {villager}=await call('get_resources');
  assert.equal(villager.state,'incapacitated');
  assert.equal(villager.cause,'exhaustion');
  assert.equal(villager.secondsUntilExhaustion,0);
  assert.equal(villager.secondsLeft,20);
  assert.equal(villager.wakeInSeconds,4);
  assert.equal(villager.sleeping,true);
});

test('a sleep order without shelter reports the outdoor activity even while paused',async t=>{
  const w=v.create(12),home=w.houses[0];
  w.actors=[];w.forecast=w.nextAttack=1e6;w.paused=true;home.build=9;
  const server=http.createServer(endpoint(()=>w,{token}));
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.close();server.closeAllConnections()});
  const {call,client}=await connect(t,'http://127.0.0.1:'+server.address().port);
  await call('login',{name:'Nim'});
  const a=w.actors[0];
  a.x=home.x;delete a.travel;a.rest=500;
  await call('select_duty',{wait:false,duty:'guard'});
  const order=failedDuty(await client.callTool({name:'select_duty',arguments:{wait:false,duty:'sleep'}}),'sleep');
  assert.match(order.reason,/safe cottage/);
  assert.equal(order.villager.activity,'Looking for a reading spot');
  assertNoOrder(order);
  w.paused=false;
  for(let i=0;i<90;i++)v.tick(w);
  const reading=await call('get_resources');
  assert.equal(reading.villager.activity,'Reading under a tree');
  assert.ok(reading.villager.idle&&!reading.villager.sleeping);
  assertNoOrder(reading);
  assert.equal(reading.assignment.context.safeCottages,0);
  assert.equal(reading.villager.task,null);
  const list=await call('list_duties');
  const sleep=list.duties.find(d=>d.id==='sleep');
  assert.equal(list.villager.activity,'Reading under a tree');
  assert.equal(sleep.state,'waiting');
  assert.equal(sleep.context.safeCottages,0);
  assert.match(sleep.description,/^Sleep until reassigned/);
  assert.equal(sleep.estimateFor,'time to full rest');
  home.build=10;
  for(let i=0;i<90;i++)v.tick(w);
  const indoors=await call('get_resources');
  assert.equal(indoors.villager.state,'indoors');
  assert.ok(indoors.villager.idle&&indoors.villager.sleeping);
  assertNoOrder(indoors);
  assert.equal(indoors.villager.task,'sleep');
});

test('a client can observe incidents without waking, then choose rescue and firefighting',async t=>{
  const w=v.create(31);
  w.actors=[];w.forecast=w.nextAttack=1e6;
  v.setTimeLock(w,true);
  const server=http.createServer(endpoint(()=>w,{token}));
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.close();server.closeAllConnections()});
  const {call}=await connect(t,'http://127.0.0.1:'+server.address().port);
  await call('login',{name:'Aster'});
  const a=w.actors[0];
  a.x=w.houses[0].x;delete a.travel;a.rest=v.restMax/2;
  await call('select_duty',{wait:false,duty:'sleep'});
  const run=n=>{for(let i=0;i<n;i++)v.tick(w)};
  run(110);
  const p=v.joinVillage(w,'Sol');
  Object.assign(p,{x:a.x-14,travel:undefined,life:0,down:v.woundTicks});
  const tree=w.trees.find(t=>t.x===-56);
  Object.assign(tree,{fire:30,fireAge:0,spread:true});
  run(8);
  const jobs=(await call('list_duties')).duties;
  assert.equal(jobs.find(d=>d.id==='rescue').context.patients[0].name,'Sol');
  assert.match(jobs.find(d=>d.id==='rescue').description,/Help Sol up.*carried ration.*Starvation/);
  assert.match(jobs.find(d=>d.id==='fight_fire').description,/tree.*refills/);
  assert.equal(jobs.find(d=>d.id==='fight_fire').context.fires[0].bucketsRemaining,1);
  assert.equal((await call('get_resources')).villager.sleeping,true);
  assert.equal(p.tendedAt,undefined);
  await call('select_duty',{wait:false,duty:'rescue'});
  run(1);
  const aid=await call('get_resources');
  assert.equal(aid.assignment.state,'active');
  assert.equal(aid.assignment.context.patients[0].helper,'Aster');
  run(25);
  assert.equal(p.down,0);
  assert.equal(a.completedCycles.rescue,1);
  assert.equal(tree.fire,30);
  await call('select_duty',{wait:false,duty:'fight_fire'});
  run(1);
  const fire=await call('get_resources');
  assert.equal(fire.assignment.state,'active');
  assert.deepEqual(fire.assignment.context.fires[0].responders,['Aster']);
  run(100);
  const out=await call('get_resources');
  assert.equal(out.villager.completedCycles.fight_fire,1);
  assert.equal(out.villager.lastCompletedDuty,'fight_fire');
  assert.equal(out.villager.idle,true);
  assertNoOrder(out);
  assert.deepEqual((await call('list_duties')).duties.find(d=>d.id==='fight_fire').context.fires,[]);
  assert.ok(tree.soakedUntil>w.tick);
});

for(const visitorsOnly of [false,true])test('death and session expiry release a visitor in '+
  (visitorsOnly?'a visitors-only valley':'a regular valley'),async t=>{
  const w=v.create(121,{visitorsOnly});
  const server=http.createServer(endpoint(()=>w,{token,idleMs:600}));
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.close();server.closeAllConnections()});
  const a=await connect(t,'http://127.0.0.1:'+server.address().port);
  await a.call('login',{name:'Quill'});
  const p=w.actors.find(a=>a.agent);
  assert.equal(w.paused,false);
  p.down=1;p.life=0;
  v.tick(w);
  assert.equal((await a.call('get_resources')).villager.state,'dead');
  assert.equal(w.paused,visitorsOnly);
  assert.equal((await a.call('get_resources')).residentCap,visitorsOnly?0:6);
  assert.equal((await a.call('list_duties')).duties.length,19);
  await a.call('select_duty',{duty:'sleep'},true);
  await a.call('login',{name:'Quill'});
  assert.ok(w.actors.some(b=>b.agent&&b.id!==p.id));
  assert.equal(w.paused,false);
  assert.equal(v.resources(w).residentCap,visitorsOnly?0:5);
  for(let i=0;i<40&&w.actors.some(a=>a.agent);i++)await delay(50);
  assert.ok(!w.actors.some(a=>a.agent));
  assert.equal(v.resources(w).residentCap,visitorsOnly?0:6);
  assert.equal(w.paused,visitorsOnly);
});

// Snapshots include the legacy viewer fields. Check the visible connection
// state independently of whether the server copied the actor.
const reconnecting=snapshot=>snapshot().actors.some(p=>p.reconnectSeconds!==undefined);
async function manualValley(t,options={}){
  const w=v.create(11);
  v.setTimeLock(w,true);
  w.forecast=w.nextAttack=1e6;w.actors=[];w.crops=[w.crops[0]];
  const mcp=endpoint(()=>w,{token,...options});
  const server=http.createServer(mcp);
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.close();server.closeAllConnections()});
  const url='http://127.0.0.1:'+server.address().port;
  const join=async(name,stdio=false)=>{
    const c=await connect(t,url,stdio);
    await c.call('login',{name});
    const a=w.actors.find(p=>p.kind===name);
    delete a.travel;a.x=w.crops[0].x;
    return {...c,a};
  };
  return {w,url,server,join,snapshot:()=>mcp.snapshot(w),run:n=>{for(let i=0;i<n;i++)v.tick(w)}};
}
async function until(condition){
  for(let i=0;i<200&&!condition();i++)await delay(10);
  assert.ok(condition(),'MCP request did not reach expected state');
}

const rpcHeaders={...auth,'content-type':'application/json',accept:'application/json, text/event-stream'};
const forwarded=ip=>({...auth,'x-forwarded-for':ip});
const proxyAccess=access(['192.0.2.0/24']);
test('parallel MCP initializations reserve slots and closing a session frees one',async t=>{
  const {url}=await manualValley(t,proxyAccess);
  let now=0;
  t.mock.method(performance,'now',()=>now);
  const headers={...rpcHeaders,...forwarded('192.0.2.3')};
  const initialize=async (id,requestHeaders=headers)=>{
    const response=await fetch(url+'/mcp',{method:'POST',headers:requestHeaders,
      body:JSON.stringify({jsonrpc:'2.0',id,method:'initialize',params:{
        protocolVersion:'2025-03-26',capabilities:{},clientInfo:{name:'test',version:'1'}
      }})});
    await response.text();
    return response;
  };
  // An initialization rejected by the transport must release its reservation.
  assert.equal((await initialize(100,{...headers,accept:'text/plain'})).status,406);
  now+=1000;
  const sessions=await Promise.all(Array.from({length:3},(_,i)=>initialize(i)));
  assert.equal(sessions.filter(r=>r.ok).length,2);
  assert.equal(sessions.filter(r=>r.status===429).length,1);
  const id=sessions.find(r=>r.ok).headers.get('mcp-session-id');
  const close=ip=>fetch(url+'/mcp',{method:'DELETE',headers:{...forwarded(ip),'mcp-session-id':id}});
  assert.equal((await close('192.0.2.4')).status,404);
  const leave=await close('192.0.2.3');
  assert.ok(leave.ok);
  now+=1000;
  assert.ok((await initialize(14)).ok);
  assert.ok((await initialize(15,{...rpcHeaders,...forwarded('192.0.2.4')})).ok);
});

test('MCP counts whole batches, keeps duty reasons separate from chat and always lets a client close',async t=>{
  const {url,w}=await manualValley(t,proxyAccess);
  let now=0;
  t.mock.method(performance,'now',()=>now);
  const via=forwarded('192.0.2.4');
  const {call,transport}=await connect(t,url,false,via);
  await call('login',{name:'Pine'});
  const a=w.actors.find(p=>p.kind==='Pine');
  const headers={...rpcHeaders,...via,'mcp-session-id':transport.sessionId};
  const send=entries=>fetch(url+'/mcp',{headers,method:'POST',body:JSON.stringify(entries)});
  const tool=(id,name,args)=>({id,jsonrpc:'2.0',method:'tools/call',params:{name,arguments:args}});
  await call('say',{message:'Ready'});
  assert.equal((await send(tool(1,'get_resources',{}))).status,429);
  now+=1000;
  await call('select_duty',{duty:'mine',wait:false,reason:'Gather iron'});
  const order=a.order;
  assert.equal(order.reason,'Gather iron');
  const batch=[tool(2,'select_duty',{duty:'guard',wait:false,reason:'Patrol'}),tool(3,'say',{message:'Changed'})];
  const rejected=await send(batch);
  assert.equal(rejected.status,429);
  assert.equal(rejected.headers.get('retry-after'),'14');
  assert.match((await rejected.json()).error.message,/Retry in 14 seconds/);
  assert.equal(a.speech,'Ready');
  assert.equal(a.order,order);
  now+=14000;
  await call('say',{message:'Changed'});
  assert.equal(a.speech,'Changed');
  const read=Array.from({length:3},(_,i)=>tool(i,'get_resources',{}));
  assert.equal((await send(read)).status,429);
  await transport.terminateSession();
  assert.ok(!w.actors.includes(a));
});

test('a same-IP reconnect resumes work without spending or resetting the login cooldown',async t=>{
  const {url,w,snapshot}=await manualValley(t,proxyAccess);
  let now=0;
  t.mock.method(performance,'now',()=>now);
  const first=await connect(t,url,false,forwarded('192.0.2.41'));
  await first.call('login',{name:'Étoile Vale'});
  const actor=w.actors[0];
  actor.mealHungerAvg=71.5;
  const {orderId}=await first.call('select_duty',{duty:'mine',wait:false});
  assert.ok(orderId);
  now=1000;
  await first.call('say',{message:'Heading down.'});
  await first.client.close();
  await until(()=>reconnecting(snapshot));

  now=2000;
  const next=await connect(t,url,false,forwarded('::ffff:192.0.2.41'));
  const limited=err=>err.code===429&&/minute/.test(err.message);
  await assert.rejects(next.call('login',{name:'Bay'}),limited);
  const resumed=await next.call('login',{name:' e\u0301toile  VALE '});
  assert.equal(resumed.resumed,true);
  assert.equal(resumed.orderId,orderId);
  assert.equal(resumed.villager.mealHungerAvg,71.5);
  assert.equal(w.actors[0],actor);
  assert.ok(!reconnecting(snapshot));
  await next.call('get_resources');
  await assert.rejects(next.call('get_resources'),err=>err.code===429&&/three/.test(err.message));
  now=3000;
  await assert.rejects(next.call('say',{message:'Back.'}),err=>err.code===429&&/say/.test(err.message));
  await next.call('logout');
  now=59000;
  await assert.rejects(next.call('login',{name:actor.kind}),limited);
  now=60000;
  assert.equal((await next.call('login',{name:'Bay'})).villager.name,'Bay');
});

test('connected, other-IP and expired visitors never bypass the login cooldown',async t=>{
  const {url,snapshot}=await manualValley(t,{...proxyAccess,disconnectMs:5000});
  let now=0;
  t.mock.method(performance,'now',()=>now);
  const via=forwarded('192.0.2.42');
  const first=await connect(t,url,false,via);
  await first.call('login',{name:'Pine'});
  const rival=await connect(t,url,false,forwarded('192.0.2.43'));
  await rival.call('login',{name:'Bay'});
  await rival.call('logout');
  const limited=err=>err.code===429&&/minute/.test(err.message);
  now=1000;
  const next=await connect(t,url,false,via);
  await assert.rejects(next.call('login',{name:'Pine'}),limited);
  await first.client.close();
  await until(()=>reconnecting(snapshot));
  now=2000;
  await assert.rejects(rival.call('login',{name:'Pine'}),limited);
  now=6000;
  await assert.rejects(next.call('login',{name:'Pine'}),limited);
});

test('a reconnect that expires during MCP dispatch cannot start a fresh visit',async t=>{
  const {url,w,snapshot}=await manualValley(t,{...proxyAccess,disconnectMs:5000});
  let now=0;
  t.mock.method(performance,'now',()=>now);
  const via=forwarded('192.0.2.44');
  const first=await connect(t,url,false,via);
  await first.call('login',{name:'Pine'});
  await first.client.close();
  await until(()=>reconnecting(snapshot));
  now=1000;
  const next=await connect(t,url,false,via);
  // Cross the deadline between the HTTP quota check and the tool call.
  const transport=StreamableHTTPServerTransport.prototype,dispatch=transport.handleRequest;
  t.mock.method(transport,'handleRequest',function(req,res,body){
    if(body?.params?.name==='login')now=5000;
    return dispatch.call(this,req,res,body);
  });
  const result=await next.client.callTool({name:'login',arguments:{name:'Pine'}});
  assert.ok(result.isError);
  assert.match(result.content[0].text,/no longer available to resume/);
  assert.equal(v.resources(w).visitors,0);
});

test('one logged-in session per IP survives disconnect, permits handoff and releases on logout',async t=>{
  const {url,w,snapshot}=await manualValley(t,proxyAccess);
  let now=0;
  t.mock.method(performance,'now',()=>now);
  const via=forwarded('192.0.2.21');
  const first=await connect(t,url,false,via);
  await first.call('login',{name:'Pine'});
  const pine=w.actors.find(a=>a.kind==='Pine');
  const rival=await connect(t,url,false,forwarded('192.0.2.22'));
  await rival.call('login',{name:'Cedar'});
  now+=1000;
  const second=await connect(t,url,false,forwarded('::ffff:192.0.2.21'));
  const login=name=>second.client.callTool({name:'login',arguments:{name}});
  await assert.rejects(login('Bay'),err=>err.code===429&&/minute/.test(err.message));
  now=60000;
  const blocked=await login('Bay');
  assert.ok(blocked.isError);
  assert.match(blocked.content[0].text,/already has a logged-in visitor/);
  await first.client.close();
  await until(()=>reconnecting(snapshot));
  now+=60000;
  assert.ok((await login('Bay')).isError);
  now+=1000;
  assert.ok((await second.call('login',{name:'Pine'})).resumed);
  assert.ok(w.actors.includes(pine));
  await second.call('logout');
  assert.ok(!w.actors.includes(pine));
  now+=60000;
  const next=await connect(t,url,false,via);
  assert.equal((await next.call('login',{name:'Bay'})).villager.name,'Bay');
});

test('MCP bounds declared and streamed bodies and keeps the visitor session usable',async t=>{
  const {url,join}=await manualValley(t);
  const {call,transport}=await join('Ash');
  const headers={...rpcHeaders,'mcp-session-id':transport.sessionId};
  const over='x'.repeat(65537);
  async function* chunks(){yield over.slice(0,32768);yield over.slice(32768)}
  for(const body of [over,chunks()]){
    const response=await fetch(url+'/mcp',{method:'POST',headers,body,duplex:'half'});
    assert.equal(response.status,413);
  }
  assert.equal((await call('get_resources')).villager.name,'Ash');
});

test('duty lists show empty stores and omit zero lifetime totals and unassigned workers',async t=>{
  const {w,join}=await manualValley(t);
  const {a,call}=await join('Alder');
  w.food=w.wood=w.mine.ore=0;
  const {villager,stores,duties}=await call('list_duties');
  for(const key of ['delivered','cottagesCompleted','repairs','rescues','monstersSlain'])
    assert.ok(!(key in villager));
  assert.deepEqual(stores,{food:0,timber:0,iron:0});
  assertDutyList({duties});
  const context=id=>duties.find(d=>d.id===id).context;
  for(const id of ['build','repair','rebuild'])assert.equal(context(id).stores,undefined);
  assert.equal(context('build').sites[0].worker,undefined);
  assert.equal(context('eat_supper').food,undefined);
  assert.deepEqual(context('eat_supper'),{portionsPerMeal:1});
  assert.equal(context('rescue').foodInStores,undefined);
  assert.deepEqual(context('rescue').patients,[]);
  assert.deepEqual(context('harvest'),{matchingSites:1});
  assert.equal(context('collect_eggs').nests[0].worker,undefined);
  assert.equal(context('collect_eggs').nests[0].eggs,0);
  Object.assign(a.story,{homes:1,repairs:2,rescues:3,kills:4});
  const totals=(await call('get_resources')).villager;
  assert.deepEqual([totals.cottagesCompleted,totals.repairs,totals.rescues,totals.monstersSlain],[1,2,3,4]);
});

test('invalid optional tool arguments leave the current order intact',{timeout:5000},async t=>{
  const {join}=await manualValley(t);
  const {a,call}=await join('Cedar');
  await call('select_duty',{duty:'mine',wait:false,reason:'Gather iron'});
  const order=a.order;
  for(const args of [{wait:'false'},{cottage:0},{monsterId:0},{monsterId:1.5},{reason:'  '},{reason:'x'.repeat(121)}])
    await call('select_duty',{duty:'build',wait:false,...args},true);
  for(const args of [{after:-1},{limit:0},{limit:21},{category:'other'}])
    await call('get_events',args,true);
  await call('get_daily_summary',{},true);
  await call('get_status',{},true);
  for(const args of [{waitForAlertSeconds:45},{afterTick:1}])await call('get_resources',args,true);
  const {orderId}=await call('get_resources');
  for(const extra of [{duty:'repair'},{wait:false},{wait:true},{reason:'Change'},{cottage:1},{monsterId:1}])
    await call('select_duty',{continueOrder:orderId,...extra},true);
  for(const args of [{},{continueOrder:0},{continueOrder:-1},{continueOrder:1.1},{continueOrder:'1'}])
    await call('select_duty',args,true);
  assert.equal(a.order,order);
  assert.equal((await call('get_resources')).villager.reason,'Gather iron');
});

test('background miners earn duty time and rejected requests earn none',async t=>{
  const {join,run}=await manualValley(t);
  const first=await join('Birch'),second=await join('Ash'),queued=await join('Oak');
  for(const p of [first,second])await p.call('select_duty',{duty:'mine',wait:false});
  await queued.call('select_duty',{duty:'mine',wait:false},true);
  run(30);
  assert.equal(first.a.dutyTicks,30);
  assert.equal(second.a.dutyTicks,30);
  assert.ok(queued.a.failedDuty.conflict);
  assert.equal(queued.a.dutyTicks,0);
  await first.call('logout');
  assert.equal(queued.a.order,undefined);
  await queued.call('select_duty',{duty:'mine',wait:false});
  run(10);
  assert.equal(queued.a.dutyTicks,10);
  assert.equal(second.a.dutyTicks,40);
});

for(const [stdio,speed] of [[false,1],[true,10]]){
  test('sleep orders seek shelter even at full rest and leave idle reading intact at '+speed+'×',{timeout:7000},async t=>{
    const {w,join,run}=await manualValley(t);
    w.speed=speed;
    const {a,call}=await join('Heather',stdio);
    const sleep=async()=>(await call('list_duties')).duties.find(d=>d.id==='sleep');
    const first=await sleep();
    assert.equal(first.state,'ready');
    assert.match(first.description,/until reassigned.*480s awake at 1×/);
    assert.equal(first.estimateFor,'time to full rest');
    assert.ok(first.estimatedSeconds>0);
    const x=a.x;
    run(4);
    const idle=await call('get_resources');
    assertNoOrder(idle);
    assert.equal(idle.villager.activity,'Reading a book');
    assert.equal(a.x,x);
    assert.ok(!a.inside);
    assert.equal(a.dutyTicks,0);
    a.rest=v.restMax;
    const shelter=call('select_duty',{duty:'sleep'});
    await until(()=>a.order?.clientWaiting);
    run(1);
    assert.ok(a.move&&!a.inside&&a.order?.clientWaiting);
    for(let i=1;i<first.estimatedSeconds*speed/v.step&&a.order;i++)run(1);
    assert.ok(a.inside&&!a.order);
    assert.equal((await shelter).completedDuty,'sleep');
    assert.equal(a.completedCycles.sleep,1);
    await call('select_duty',{duty:'guard',wait:false});
    a.rest=v.restMax*.75;
    assert.equal((await sleep()).state,'ready');
    const beforeSleep=a.dutyTicks;
    const accepted=await call('select_duty',{duty:'sleep',wait:false});
    assert.equal(accepted.assignment.state,'active');
    assert.equal(accepted.assignment.id,'sleep');
    assert.match(accepted.assignment.description,/Full rest lasts 480 seconds at 1×/);
    assert.match(accepted.assignment.estimateFor,/full rest.*until reassigned/);
    assert.equal(accepted.villager.duty,'sleep');
    assert.equal(accepted.villager.idle,false);
    run(30);
    assert.equal(a.dutyTicks-beforeSleep,30);
    assert.ok(a.rest>v.restMax*.75&&a.rest<v.restMax);
    assert.equal((await sleep()).state,'active');
    const resumed=call('select_duty',{duty:'sleep',reason:'Finish resting'});
    await until(()=>a.order?.reason==='Finish resting');
    run(200);
    const done=await resumed;
    assert.equal(done.completedDuty,'sleep');
    assertNoOrder(done);
    assert.equal(done.villager.secondsUntilExhaustion,480/speed);
    const rested=await sleep();
    assert.equal(rested.state,'ready');
    assert.equal(rested.estimatedSeconds,0);
    assert.equal(rested.estimateFor,'already rested');
    assert.match(rested.description,/cottage 1 until reassigned/);
    const ticks=a.dutyTicks;
    const repeat=await call('select_duty',{duty:'sleep',wait:false});
    assert.equal(repeat.completedDuty,'sleep');
    assert.equal(repeat.villager.sleeping,true);
    assertNoOrder(repeat);
    run(120);
    assert.ok(a.inside&&a.rest===v.restMax);
    assert.equal(a.dutyTicks,ticks);
    assert.equal(a.completedCycles.sleep,2);
  });
}

test('an ordered nap earns duty time only until the first full rest',async t=>{
  const {w,join,run}=await manualValley(t);
  const {a,call}=await join('June');
  a.x=w.houses[0].x;a.rest=v.restMax-400;
  await call('select_duty',{duty:'sleep',wait:false});
  while(!a.completedCycles.sleep&&w.tick<250)run(1);
  assert.equal(a.completedCycles.sleep,1);
  const worked=w.tick-a.joined;
  assert.equal(a.dutyTicks,worked);
  run(50);
  assert.ok(a.inside);
  assert.equal(a.dutyTicks,worked);
});

test('a dropped stream holds the visitor for exactly 300 real seconds even while paused',{timeout:5000},async t=>{
  const {w,server,join,snapshot}=await manualValley(t);
  const dropped=new Promise(resolve=>server.on('request',(req,res)=>{
    if(req.method==='GET')res.once('close',resolve);
  }));
  const {a,client,call}=await join('Sorrel');
  await call('select_duty',{duty:'mine',wait:false});
  w.paused=true;w.speed=10;
  assert.ok(!reconnecting(snapshot));
  let now=performance.now();
  t.mock.method(performance,'now',()=>now);
  t.mock.timers.enable({apis:['setTimeout']});
  function advance(ms){now+=ms;t.mock.timers.tick(ms)}
  const remaining=()=>snapshot().actors.find(p=>p.id===a.id).reconnectSeconds;
  await client.close();
  await dropped;
  assert.equal(remaining(),300);
  assert.equal(a.reconnectSeconds,undefined);
  advance(1000);
  assert.equal(remaining(),299);
  advance(298_999);
  assert.equal(remaining(),1);
  assert.ok(w.actors.includes(a));
  assert.ok(v.resources(w).mine.occupied);
  advance(1);
  await until(()=>!w.actors.includes(a));
  t.mock.timers.reset();
  assert.ok(!reconnecting(snapshot));
  assert.equal(v.resources(w).mine.occupied,false);
  assert.equal(w.tick,0);
});

test('a disconnected visitor finishes one order and reads while the other visitor stays connected',async t=>{
  const {w,join,run,snapshot,url}=await manualValley(t);
  const worker=await join('Maple'),peer=await join('Bramble');
  await worker.call('select_duty',{duty:'harvest',wait:false});
  const view=p=>snapshot().actors.find(a=>a.id===p.a.id);
  await worker.client.close();
  await until(()=>view(worker).reconnectSeconds>0);
  assert.equal(view(peer).reconnectSeconds,undefined);
  run(200);
  assert.equal(worker.a.completedCycles.harvest,1);
  assert.ok(worker.a.delivered.food>0);
  assert.equal(worker.a.order,undefined);
  assert.ok(worker.a.resting&&!worker.a.inside);
  const spent=worker.a.dutyTicks;
  run(100);
  assert.equal(worker.a.dutyTicks,spent);
  assert.ok(view(worker).reconnectSeconds>0);
  assert.equal(v.resources(w).visitors,2);
  const resumed=await (await connect(t,url)).call('login',{name:'Maple'});
  assert.equal(resumed.resumed,true);
  assertNoOrder(resumed);
  assert.equal(resumed.villager.completedCycles.harvest,1);
  assert.equal(resumed.villager.activity,'Reading a book');
});

test('death during the reconnect window logs out the disconnected visitor immediately',{timeout:5000},async t=>{
  const {w,join,url,run,snapshot}=await manualValley(t);
  w.visitorsOnly=true;
  const old=await join('Birch'),next=await connect(t,url);
  const id=old.transport.sessionId;
  run(15);
  await old.client.close();
  await until(()=>reconnecting(snapshot));
  assert.ok(w.actors.includes(old.a));
  old.a.life=0;old.a.down=1;
  run(1);
  assert.ok(old.a.dead);
  assert.ok(w.autoPaused&&w.paused);
  assert.equal(v.resources(w).visitors,0);
  assert.ok(!reconnecting(snapshot));
  const stale=await fetch(url+'/mcp',{headers:{...auth,Accept:'text/event-stream','Mcp-Session-Id':id}});
  assert.equal(stale.status,404);
  await stale.body.cancel();
  const fresh=await next.call('login',{name:'Birch'});
  assert.equal(fresh.villager.survivedSeconds,0);
  assert.equal(fresh.resumed,undefined);
  assert.ok(w.actors.some(p=>p.agent&&p.id!==old.a.id));
  assert.equal(w.paused,false);
  assert.equal(v.resources(w).visitors,1);
});

test('a lost HTTP client releases its tunnel, ration and name while other visitors stay connected',async t=>{
  const {w,join,url}=await manualValley(t,{disconnectMs:120});
  w.paused=true;
  const miner=await join('Sage'),other=await join('Wren'),queued=await join('Elm');
  const id=miner.transport.sessionId;
  for(const p of [miner,other])await p.call('select_duty',{duty:'mine',wait:false});
  await queued.call('select_duty',{duty:'mine',wait:false},true);
  assert.ok(queued.a.failedDuty.conflict);
  const food=w.food;
  miner.a.ration=true;w.food--;
  await miner.client.close(); // Abort the stream without sending DELETE.
  await until(()=>!w.actors.includes(miner.a));
  assert.equal(w.food,food);
  assert.equal(w.daily.rows[miner.a.id].outcome,'left');
  assert.equal(w.events.filter(e=>e.msg==='Sage left Glenmoss.').length,1);
  assert.equal(v.resources(w).residentCap,4);
  assert.equal(queued.a.order,undefined);
  await queued.call('select_duty',{duty:'mine',wait:false});
  assert.deepEqual(Object.values(v.mineTunnels(w)).sort(),['Elm','Wren']);
  assert.ok(!queued.a.conflict&&w.paused);
  assert.equal((await other.call('get_resources')).villager.duty,'mine');
  const stale=await fetch(url+'/mcp',{headers:{...auth,Accept:'text/event-stream','Mcp-Session-Id':id}});
  assert.equal(stale.status,404);
  await stale.body.cancel();
  assert.notEqual((await join('Sage')).a.id,miner.a.id);
});

test('killing the stdio bridge during a duty logs off the last visitor and pauses the clock',async t=>{
  const {w,join,run}=await manualValley(t,{disconnectMs:100});
  w.visitorsOnly=true;
  const {a,client,transport}=await join('Bay',true);
  const pending=client.callTool({name:'select_duty',arguments:{duty:'mine'}}).catch(err=>err);
  await until(()=>a.task?.job==='mine');
  run(3);
  assert.ok(!w.paused&&v.resources(w).mine.occupied);
  process.kill(transport.pid,'SIGKILL');
  assert.ok((await pending) instanceof Error);
  await until(()=>w.autoPaused);
  assert.equal(v.resources(w).visitors,0);
  assert.ok(w.paused&&!v.resources(w).mine.occupied);
  const tick=w.tick;
  run(10);
  assert.equal(w.tick,tick);
  const back=await join('Bay');
  assert.notEqual(back.a.id,a.id);
  assert.ok(!w.paused&&!w.autoPaused);
});

test('exactly one new client can reclaim an existing visitor and the stale session loses control',{timeout:5000},async t=>{
  const {w,join,url,run,snapshot}=await manualValley(t,{disconnectMs:500});
  const old=await join('Yew');
  const a=await connect(t,url),b=await connect(t,url);
  run(12);
  const id=old.transport.sessionId;
  await old.client.close();
  await until(()=>reconnecting(snapshot));
  assert.ok(w.actors.includes(old.a));
  const replies=await Promise.all([a,b].map(c=>c.client.callTool({name:'login',arguments:{name:'yew'}})));
  assert.equal(replies.filter(r=>r.isError).length,1);
  const won=JSON.parse(replies.find(r=>!r.isError).content[0].text);
  assert.equal(won.resumed,true);
  assert.equal(won.villager.survivedSeconds,1.2);
  assert.equal(won.villager.name,'Yew');
  assert.ok(!reconnecting(snapshot));
  for(const method of ['GET','DELETE']){
    const stale=await fetch(url+'/mcp',{method,headers:{...auth,Accept:'text/event-stream','Mcp-Session-Id':id}});
    assert.equal(stale.status,404);
    await stale.body.cancel();
  }
  await delay(550);
  assert.equal(v.resources(w).visitors,1);
  assert.ok(w.actors.includes(old.a));
  assert.notEqual(w.daily.rows[old.a.id].outcome,'left');
  const winner=replies[0].isError?b:a;
  await winner.call('select_duty',{duty:'mine',wait:false});
  assert.equal(old.a.order?.duty,'mine');
});

test('a restarted client resumes the actual miner at full capacity, preserving cargo, claims and messages',{timeout:6000},async t=>{
  const {w,join,url,run,snapshot}=await manualValley(t);
  const old=await join('Étoile Vale'),peer=await join('Clover');
  for(const name of ['Poppy','Beech','Rain','Flint'])await join(name);
  const back=await connect(t,url),messages=collectNotices(back.client);
  const {a}=old;
  a.ration=true;w.food--;
  const {orderId}=await old.call('select_duty',{duty:'mine',wait:false,reason:'Repair the roof.'});
  for(let i=0;i<1500&&!a.cargo;i++)run(1);
  assert.ok(a.depth&&a.cargo&&a.order);
  const order=a.order,task=a.task,claim=v.workClaim(w,a);
  await old.call('say',{message:'Iron coming up.'});
  await old.client.close();
  await until(()=>reconnecting(snapshot));
  run(3);
  await peer.call('login',{name:a.kind},true);
  await peer.call('say',{message:'I have timber.'});
  const before=structuredClone(a),food=w.food;
  const resumed=await back.call('login',{name:'e\u0301toile  VALE'});
  assert.equal(resumed.resumed,true);
  assert.equal(resumed.villager.name,a.kind);
  assert.equal(resumed.villager.survivedSeconds,w.tick/10);
  assert.equal(resumed.villager.carrying.item,'ore');
  assert.equal(resumed.assignment.id,'mine');
  assert.equal(resumed.orderId,orderId);
  assert.equal(resumed.assignment.estimateFor,'Deliver one load of iron from the east tunnel');
  assert.ok(!('description' in resumed.assignment));
  assert.deepEqual((await back.call('get_resources')).assignment,resumed.assignment);
  assert.equal(resumed.villager.reason,'Repair the roof.');
  assert.ok(resumed.recentAlerts.some(e=>e.type==='say'&&e.message==='I have timber.'));
  assert.equal(w.food,food);
  assert.equal(v.resources(w).visitors,6);
  assert.ok(!reconnecting(snapshot));
  assert.ok(w.actors.includes(a));
  assert.deepEqual(a,before);
  assert.equal(a.task,task);
  assert.equal(a.order,order);
  assert.deepEqual(v.workClaim(w,a),claim);
  await peer.call('say',{message:'Meet me at home.'});
  await until(()=>notices(messages,'info').some(e=>e.message==='Meet me at home.'));
  assert.equal((await back.call('get_resources')).recentAlerts.filter(e=>e.type==='say').length,1);
  run(500);
  await until(()=>messages.some(m=>m.logger==='glenmoss.duty'));
  assert.deepEqual(messages.filter(m=>m.logger==='glenmoss.duty').map(m=>m.data.completedDuty),['mine']);
  const finished=await back.call('select_duty',{continueOrder:orderId});
  assert.equal(finished.completedDuty,'mine');
  assertNoOrder(finished);
  assert.equal(a.completedCycles.mine,1);
  assert.equal(w.mine.delivered,3);
  await back.call('logout');
  assert.equal(v.resources(w).visitors,5);
  assert.ok(!w.actors.includes(a));
  await back.call('login',{name:a.kind});
  await back.call('select_duty',{continueOrder:orderId},true);
});

test('restarting a stdio client resumes a blocked duty and delivers its completion to the new client',{timeout:8000},async t=>{
  const {w,join,url,run,snapshot}=await manualValley(t);
  w.visitorsOnly=true;
  const old=await join('Holly',true);
  const work=old.client.callTool({name:'select_duty',arguments:{duty:'harvest'}}).catch(e=>e);
  await until(()=>old.a.order?.clientWaiting);
  run(5);
  await old.client.close();
  await work;
  await until(()=>reconnecting(snapshot));
  run(4);
  const back=await connect(t,url,true),messages=collectNotices(back.client);
  const restored=await back.call('login',{name:'Holly'});
  assert.equal(restored.resumed,true);
  assert.equal(restored.villager.survivedSeconds,.9);
  assert.equal(restored.villager.duty,'harvest');
  assert.equal(restored.assignment.estimateFor,'one basket delivered');
  assert.ok(!('description' in restored.assignment));
  assert.equal(old.a.dutyTicks,9);
  assert.equal(old.a.order.clientWaiting,false);
  assert.equal(w.paused,false);
  assert.ok(!reconnecting(snapshot));
  run(150);
  await until(()=>messages.some(m=>m.logger==='glenmoss.duty'));
  assert.equal(old.a.completedCycles.harvest,1);
  assert.equal((await back.call('get_resources')).villager.lastCompletedDuty,'harvest');
  await back.call('logout');
  assert.ok(w.autoPaused&&w.paused);
});

test('repeated drops restart the grace period without duplicate visitors',async t=>{
  const {w,join,url,snapshot}=await manualValley(t,{disconnectMs:300});
  const old=await join('Ivy'),next=await connect(t,url);
  await old.client.close();
  await until(()=>reconnecting(snapshot));
  assert.equal((await next.call('login',{name:'Ivy'})).resumed,true);
  assert.ok(!reconnecting(snapshot));
  await next.client.close();
  await until(()=>reconnecting(snapshot));
  await until(()=>!w.actors.includes(old.a));
  assert.equal(v.resources(w).visitors,0);
  assert.equal(w.events.filter(e=>e.msg.startsWith('Ivy is joining')).length,1);
  assert.equal(w.events.filter(e=>e.msg==='Ivy left Glenmoss.').length,1);
});

test('reconnecting the same session preserves its visitor and denies a competing login',async t=>{
  const {w,join,url,snapshot}=await manualValley(t,{disconnectMs:350});
  const owner=await join('Aspen'),rival=await connect(t,url);
  await owner.call('select_duty',{duty:'build',wait:false});
  const headers={...auth,Accept:'text/event-stream','Mcp-Session-Id':owner.transport.sessionId};
  await owner.client.close();
  await until(()=>snapshot().actors[0].reconnectSeconds===1);
  const stream=await fetch(url+'/mcp',{headers});
  assert.equal(stream.status,200);
  assert.ok(!reconnecting(snapshot));
  await rival.call('login',{name:'aspen'},true);
  await delay(400);
  assert.ok(w.actors.includes(owner.a));
  assert.equal(owner.a.order?.duty,'build');
  assert.equal(v.resources(w).visitors,1);
  await stream.body.cancel();
  await until(()=>!w.actors.includes(owner.a));
});

for(const stdio of [false,true]){
  const mode=stdio?'stdio':'HTTP';
  test(mode+' continues the same supper one tick before or after it finishes',{timeout:6500},async t=>{
    const {w,join,run}=await manualValley(t);
    const {call,a,client}=await join('Pine',stdio),peer=await join('Vale');
    const notices=completionMessages(client);
    a.x=w.houses[0].x;a.inside=true;
    const food=w.food;
    let previous;
    for(const late of [false,true]){
      a.hunger=60;
      const meal=call('select_duty',{duty:'eat_supper',reason:'Time for supper'});
      await until(()=>a.order?.clientWaiting);
      const original=a.order;
      run(13);
      await peer.call('say',{message:'Good evening'});
      const early=await meal;
      assert.equal(early.outcome,'in_progress');
      const {orderId}=early;
      assert.ok(Number.isSafeInteger(orderId)&&orderId>0);
      assert.notEqual(orderId,previous);
      const status=await call('get_resources');
      assert.equal(status.orderId,orderId);
      assert.equal(status.assignment.id,'eat_supper');
      assert.equal(status.villager.survivedSeconds,w.tick/10);
      if(previous){
        const first=await call('select_duty',{continueOrder:previous});
        assert.equal(first.outcome,'completed');
        assert.equal(first.orderId,previous);
        assert.equal(a.order,original);
        assert.equal(a.task.work,13);
      }
      if(late)run(1);
      const answer=call('select_duty',{continueOrder:orderId});
      if(!late){
        await until(()=>a.order?.clientWaiting);
        assert.equal(a.order,original);
        assert.equal(a.order.reason,'Time for supper');
        run(1);
      }
      const done=await answer;
      assert.equal(done.orderId,orderId);
      assert.equal(done.outcome,'completed');
      assert.equal(done.completedDuty,'eat_supper');
      assertNoOrder(done);
      assert.equal(done.villager.completedCycles.eat_supper,late?2:1);
      const again=await call('select_duty',{continueOrder:orderId});
      assert.equal(again.completedDuty,'eat_supper');
      assert.equal(again.villager.secondsUntilStarvation,300);
      assert.equal(a.order,undefined);
      assert.equal(w.food,food-(late?2:1));
      previous=orderId;
    }
    await until(()=>notices.length>0);
    assert.deepEqual(notices.map(m=>m.data.orderId),[previous]);
  });

  test(mode+' can wait again on full rest while still in bed without ordering more sleep',{timeout:6000},async t=>{
    const {w,join,run}=await manualValley(t);
    const {call,a}=await join('Pine',stdio);
    a.x=w.houses[0].x;
    run(1);
    const reader=await call('get_resources');
    assertNoOrder(reader);
    assert.equal(reader.orderId,undefined);
    assert.equal(reader.villager.sleeping,false);
    a.rest=v.restMax/2;
    const {orderId}=await call('select_duty',{duty:'sleep',wait:false});
    run(1);
    const resting=call('select_duty',{continueOrder:orderId});
    await until(()=>a.order?.clientWaiting);
    run(460);
    const full=await resting;
    assert.equal(full.completedDuty,'sleep');
    assert.equal(full.villager.completedCycles.sleep,1);
    assert.equal(full.villager.secondsUntilExhaustion,480);
    assert.ok(full.villager.sleeping);
    assert.equal(a.order,undefined);
    const asleep=await call('select_duty',{continueOrder:orderId});
    assertNoOrder(asleep);
    assert.equal(asleep.completedDuty,'sleep');
    assert.ok(asleep.villager.sleeping);
    assert.equal((await call('get_resources')).orderId,undefined);
  });
}

test('changing beds near full rest ends a continued sleep order on the first zero-exhaustion tick',{timeout:5000},async t=>{
  const {w,join,run}=await manualValley(t);
  const {a,call}=await join('Pine');
  const [first,second]=w.houses;
  second.build=10;
  a.x=first.x;a.rest=v.restMax/2;
  await call('select_duty',{duty:'sleep',wait:false});
  run(358);
  assert.equal(visitorScore(w,a).exhaustion,1);
  Object.assign(first,{fire:60,fireAge:0,spread:true});
  run(1);
  while(!a.inside&&w.tick<600)run(1);
  assert.ok(a.inside&&Math.abs(a.x-second.x)<=3&&a.rest<v.restMax);
  const {orderId}=await call('get_resources');
  const wait=call('select_duty',{continueOrder:orderId});
  await until(()=>a.order?.clientWaiting);
  while(a.rest<v.restMax&&w.tick<650){
    assert.ok(visitorScore(w,a).exhaustion>0);
    run(1);
  }
  assert.equal(visitorScore(w,a).exhaustion,0);
  assert.equal(a.order,undefined);
  const full=await wait;
  assert.equal(full.clock.tick,w.tick);
  assert.equal(full.villager.completedCycles.sleep,1);
  assert.ok(full.villager.sleeping&&full.villager.idle);
  assert.equal(full.assignment.estimatedSeconds,0);
  assert.equal((await call('select_duty',{continueOrder:orderId})).completedDuty,'sleep');
});

test('foreign and invalid order IDs leave unread messages and active orders alone',async t=>{
  const {w,join,run}=await manualValley(t);
  const {call}=await join('Pine'),peer=await join('Vale');
  await peer.call('say',{message:'We need water.'});
  Object.assign(w.houses[0],{fire:60,fireAge:0,spread:true});
  run(1);
  const {orderId}=await peer.call('select_duty',{duty:'mine',wait:false});
  for(const continueOrder of [orderId,0,999999])await call('select_duty',{continueOrder},true);
  const snapshot=await call('get_resources');
  assertNoOrder(snapshot);
  assert.equal(peer.a.order.duty,'mine');
  assert.ok(snapshot.alerts.some(e=>e.type==='fire'));
  assert.ok(snapshot.recentAlerts.some(e=>e.type==='say'&&e.message==='We need water.'));
  assert.equal((await call('get_resources')).recentAlerts,undefined);
});

test('a visit keeps the last 32 outcomes separately from the active order',async t=>{
  const {w,join}=await manualValley(t);
  const {call,a}=await join('Pine');
  w.houses[0].health=95;
  Object.assign(w.houses[1],{build:10,health:96});
  const ids=[];
  for(let i=0;i<34;i++){
    const {orderId}=await call('select_duty',{duty:'repair',cottage:1+i%2,wait:false});
    ids.push(orderId);
  }
  assert.equal(new Set(ids).size,34);
  await call('select_duty',{continueOrder:ids[0]},true);
  assert.equal((await call('select_duty',{continueOrder:ids[1]})).outcome,'reassigned');
  assert.equal((await call('get_resources')).orderId,ids.at(-1));
  assert.equal(a.order.cottage,2);
});

test('retargeting and failure return separate outcomes for two cottages even while paused',{timeout:5000},async t=>{
  const {w,join,run}=await manualValley(t);
  const {a,call,client}=await join('Pine');
  w.houses[0].health=95;
  Object.assign(w.houses[1],{build:10,health:96});
  const choose=cottage=>call('select_duty',{duty:'repair',wait:false,cottage,reason:'Mend roof '+cottage});
  const first=await choose(1);
  assert.equal((await choose(1)).orderId,first.orderId);
  w.paused=true;
  const wait=call('select_duty',{continueOrder:first.orderId});
  await until(()=>a.order?.clientWaiting);
  const second=await choose(2);
  assert.notEqual(first.orderId,second.orderId);
  assert.equal((await wait).outcome,'reassigned');
  const old=await call('select_duty',{continueOrder:first.orderId});
  assert.equal(old.outcome,'reassigned');
  assert.equal(old.cottage,1);
  assert.equal(old.assignment.cottage,2);
  assert.equal(old.villager.reason,'Mend roof 2');
  w.paused=false;
  w.houses[1].health=100;
  run(1);
  const failure=failedDuty(await client.callTool({name:'select_duty',arguments:{continueOrder:second.orderId}}),'repair');
  assert.equal(failure.cottage,2);
  assert.equal(failure.orderId,second.orderId);
  const status=await call('get_resources');
  assert.equal(status.lastFailure.requestedDuty,'repair');
  assert.equal(status.lastFailure.reason,failure.reason);
  assert.equal(status.lastFailure.cottage,2);
});

test('aborting a continued duty leaves a connected visitor alone, losing the last open wait releases it',async t=>{
  const {w,join,url}=await manualValley(t,{disconnectMs:150});
  const {a,client,transport,call}=await join('Kit');
  const {orderId}=await call('select_duty',{duty:'mine',wait:false});
  const post=async(id,wait)=>fetch(url+'/mcp',{method:'POST',
    headers:{...auth,'Content-Type':'application/json',Accept:'application/json, text/event-stream',
      'Mcp-Session-Id':transport.sessionId},
    body:JSON.stringify({jsonrpc:'2.0',id,method:'tools/call',params:wait?
      {name:'select_duty',arguments:{continueOrder:orderId}}:{name:'get_resources',arguments:{}}})});
  const wait=await post('one',true);
  assert.equal(wait.status,200);
  await wait.body.cancel();
  await delay(230);
  assert.equal((await call('get_resources')).villager.name,'Kit');
  await client.close();
  await delay(20);
  // A client can also use the same HTTP session with just POST requests.
  const reply=await post('two',false);
  assert.match(await reply.text(),/Kit/);
  await delay(230);
  assert.ok(w.actors.includes(a));
  const last=await post('three',true);
  await last.body.cancel();
  await until(()=>!w.actors.includes(a));
});

test('guard stays active from patrol through pursuit and shooting, then resumes patrol',async t=>{
  const {w,join,run}=await manualValley(t);
  const {a,call}=await join('Wren');
  a.x=0;
  await call('select_duty',{duty:'guard',wait:false});
  const check=async()=>{
    const {assignment,villager}=await call('get_resources');
    assert.equal(assignment.id,'guard');
    assert.equal(assignment.state,'active');
    assert.ok(Number.isFinite(assignment.estimatedSeconds)&&assignment.estimatedSeconds>0);
    const guard=(await call('list_duties')).duties.find(d=>d.id==='guard');
    assert.deepEqual(guard,{description:villager.activity,...assignment});
  };
  run(1);
  assert.equal(a.task.job,'patrol');
  await check();
  const foe=monster(w);
  foe.x=180;w.actors.push(foe);run(1);
  assert.equal(a.action,'Running into range');
  assert.equal(a.task,null);
  await check();
  foe.x=120;run(1);
  assert.equal(w.arrows.length,1);
  // Display text is not a source of simulation state.
  a.action='Protecting the cottages';
  await check();
  w.actors=[a];run(1);
  assert.equal(a.task.job,'patrol');
  await check();
  w.paused=true;
  assert.equal((await call('get_resources')).assignment.state,'waiting');
});

test('MCP guard describes both roles and waits through a winter meat delivery',{timeout:8000},async t=>{
  const {w,join,run}=await manualValley(t);
  w.visitorsOnly=true;w.realSeason='Winter';w.food=2;
  const {a,call}=await join('Bramble');
  a.ration=true;
  const prey=creature(w,'Boar',a.x-110);
  prey.wait=prey.cd=90;
  const list=await call('list_duties');
  assertDutyList(list);
  const guard=list.duties.find(d=>d.id==='guard');
  assert.match(guard.description,/kill monsters first and hunt.*monsterId/);
  assert.equal(guard.estimateFor,'hunt and deliver meat');
  const pending=call('select_duty',{duty:'guard'});
  await until(()=>a.order?.clientWaiting);
  for(let i=0;i<200&&!a.cargo;i++)run(1);
  assert.equal(a.load,'meat');
  assert.equal(w.food,2);
  assert.equal((await call('get_resources')).assignment.estimateFor,'deliver meat');
  assert.ok(a.order.clientWaiting);
  for(let i=0;i<200&&a.order;i++)run(1);
  const result=await pending;
  assert.equal(result.completedDuty,'guard');
  assert.equal(result.villager.delivered.food,4);
  assert.equal(w.food,6);
  assertNoOrder(result);
});

test('targeted guard follows the alert ID through retreat until the fatal bolt',{timeout:8000},async t=>{
  const {w,join,run}=await manualValley(t);
  const {a,call}=await join('Wren',true);
  a.x=100;
  const foe=Object.assign(monster(w),{x:440,dir:-1});
  w.actors.push(foe);run(1);
  const {monsterId}=(await call('get_resources')).alerts.find(e=>e.type==='monster');
  assert.equal(monsterId,foe.id);
  const pending=call('select_duty',{duty:'guard',monsterId});
  await until(()=>a.order?.clientWaiting);
  run(1);
  assert.ok(a.x>100);
  assert.equal(a.action,'Running into range');
  const {assignment}=await call('get_resources');
  assert.equal(assignment.state,'active');
  assert.equal(assignment.monsterId,monsterId);
  assert.equal(assignment.x,Math.round(foe.x));
  assert.match(assignment.estimateFor,/dies or escapes/);
  assert.equal(assignment.description,undefined);
  const list=await call('list_duties');
  assert.equal(list.villager.activity,a.action);
  assert.deepEqual(list.duties.find(d=>d.id==='guard'),{...assignment,
    description:'Intercept the selected monster',estimateFor:'until target dies or escapes'});
  for(let i=0;i<450&&!foe.retreat;i++)run(1);
  assert.equal(foe.retreat,1);
  assert.ok(a.order.clientWaiting);
  assert.equal((await call('get_resources')).assignment.monsterId,monsterId);
  for(let i=0;i<100&&a.order;i++)run(1);
  assert.equal(a.order,undefined);
  const result=await pending;
  assert.equal(result.completedDuty,'guard');
  assert.equal(result.monsterId,monsterId);
  assert.equal(result.targetOutcome,'killed');
  assert.equal(result.villager.monstersSlain,1);
  assertNoOrder(result);
});

test('a tornado can kill the selected monster without giving a guard the kill',async t=>{
  const {w,join,run}=await manualValley(t);
  const {a,call}=await join('Kit');
  const foe=Object.assign(monster(w,'Moss blob'),{x:-140});
  w.actors.push(foe);
  a.x=-500;
  Object.assign(w,{tick:105,weather:'Storm',severe:true,tornado:{id:w.next++,dir:1,start:0,duration:216,peak:92}});
  await call('select_duty',{duty:'guard',monsterId:foe.id,wait:false});
  run(5);
  const result=await call('get_resources');
  assert.ok(foe.dead);
  assert.equal(a.story.kills,0);
  assert.equal(result.villager.monstersSlain,undefined);
  assert.equal(result.villager.completedCycles.guard,1);
  assert.equal(a.order,undefined);
  assert.deepEqual(result.recentAlerts.filter(e=>e.type==='monster_killed'),[
    {type:'monster_killed',monsterId:foe.id,monster:foe.kind,x:-140,helper:'tornado',tick:w.tick}
  ]);
});

test('a shared escape completes both waits and background orders without a kill',{timeout:6000},async t=>{
  const {w,join,run}=await manualValley(t);
  const guard=await join('Kit'),second=await join('Fern'),observer=await join('Bay');
  guard.a.x=-150;second.a.x=-280;observer.a.x=-405;
  const messages=completionMessages(second.client);
  const foe=Object.assign(monster(w,'Nightwing'),{x:10,dir:1,life:1,retreat:1,attacker:guard.a.id});
  w.actors.push(foe);
  const args={duty:'guard',monsterId:foe.id};
  const {assignment}=await second.call('select_duty',{...args,wait:false});
  const pending=guard.call('select_duty',args);
  await until(()=>guard.a.order?.clientWaiting);
  for(let i=0;i<200&&foe.x<=v.edge;i++)run(1);
  assert.ok(foe.x>v.edge&&foe.x<v.valleyWidth/2);
  assert.ok(guard.a.order.clientWaiting);
  assert.equal((await second.call('get_resources')).assignment.monsterId,foe.id);
  assert.equal(messages.length,0);
  for(let i=0;i<25&&!foe.escaped;i++)run(1);
  assert.ok(foe.escaped&&!foe.dead);
  assert.ok(w.tick*v.step<=assignment.estimatedSeconds);
  const result=await pending;
  await until(()=>messages.length===1);
  for(const report of [result,messages[0].data]){
    assert.equal(report.completedDuty,'guard');
    assert.equal(report.targetOutcome,'escaped');
    assert.equal(report.monsterId,foe.id);
  }
  for(const p of [guard.a,second.a]){
    assert.equal(p.story.kills,0);
    assert.equal(p.completedCycles.guard,1);
    assert.equal(p.order,undefined);
  }
  const {recentAlerts}=await observer.call('get_resources');
  assert.deepEqual(recentAlerts,[{type:'monster_escaped',monster:foe.kind,monsterId:foe.id,x:v.entry,tick:w.tick}]);
  assert.equal((await observer.call('get_resources')).threats.monsters,0);
  await guard.call('select_duty',args,true);
});

test('an intervening monster receives the first bolt and helper alert while the original guard order and queue stay intact',async t=>{
  const {w,join,run}=await manualValley(t);
  const {a,call}=await join('Maple');
  a.x=0;
  const target=Object.assign(monster(w),{x:410,dir:-1});
  const blocker=Object.assign(monster(w),{x:90,dir:-1});
  w.actors.push(target,blocker);
  const next={duty:'auto'};
  const selected=await call('select_duty',{duty:'guard',monsterId:target.id,next,wait:false});
  run(1);
  assert.equal(w.arrows[0].id,blocker.id);
  const status=await call('get_resources');
  assert.equal(status.assignment.monsterId,target.id);
  assert.equal(status.assignment.x,Math.round(target.x));
  assert.equal(status.alerts.find(e=>e.monsterId===blocker.id).helper,a.kind);
  assert.equal(status.alerts.find(e=>e.monsterId===target.id).helper,undefined);
  while(!blocker.dead&&w.tick<150)run(1);
  assert.ok(blocker.dead&&!target.dead);
  const midway=await call('get_resources');
  assert.equal(midway.orderId,selected.orderId);
  assert.equal(midway.assignment.monsterId,target.id);
  assert.deepEqual(midway.queued,next);
  assert.equal(a.completedCycles.guard,undefined);
  while(!target.dead&&w.tick<300)run(1);
  assert.ok(target.dead);
  const result=await call('select_duty',{continueOrder:selected.orderId});
  assert.equal(result.monsterId,target.id);
  assert.equal(result.targetOutcome,'killed');
  assert.equal(result.villager.monstersSlain,2);
  assert.equal(result.villager.completedCycles.guard,1);
  assert.equal(result.assignment.id,'auto');
  assert.ok(result.nextOrderId);
});

test('a threat behind a targeted guard can wake the wait without diverting the pursuit',{timeout:5000},async t=>{
  const {w,join,run}=await manualValley(t);
  const {a,call}=await join('Brook');
  a.x=0;
  const target=Object.assign(monster(w),{x:405,dir:-1});
  w.actors.push(target);
  const pending=call('select_duty',{duty:'guard',monsterId:target.id});
  await until(()=>a.order?.clientWaiting);
  run(1);
  assert.ok(a.order.clientWaiting);
  const nearer=Object.assign(monster(w),{x:-115});
  w.actors.push(nearer);
  run(1);
  assert.equal(a.order.clientWaiting,false);
  const result=await pending;
  assert.equal(result.outcome,'in_progress');
  assert.match(result.reason,/nearby/);
  assert.equal(result.assignment.monsterId,target.id);
  assert.equal(result.monsterId,target.id);
  assert.ok(result.alerts.some(e=>e.monsterId===nearer.id&&!e.helper));
  run(3);
  assert.equal(a.order.monsterId,target.id);
  assert.equal(a.closingOn,target.id);
  assert.equal(w.arrows.length,0);
});

test('invalid guard targets preserve work and a background pursuit reports the exact kill',{timeout:6000},async t=>{
  const {w,join,run}=await manualValley(t);
  const {a,client,call}=await join('Kit'),peer=await join('Fern');
  const messages=completionMessages(client);
  a.x=0;peer.a.x=-350;
  const foe=Object.assign(monster(w),{x:110,dir:-1,life:2});
  w.actors.push(foe);
  const guard={duty:'guard',monsterId:foe.id,wait:false};
  const {assignment}=await call('select_duty',{...guard,reason:'Watch the eastern road.'});
  assert.equal(assignment.monsterId,foe.id);
  const order=a.order;
  for(const [args,reason] of [
    [{monsterId:a.id},/invalid/],[{monsterId:w.next+99},/no longer present/],
    [{cottage:1},/cottage/],[{duty:'mine'},/Only guard/]
  ]){
    const reply=await client.callTool({name:'select_duty',arguments:{...guard,...args}});
    assert.ok(reply.isError);
    const refused=JSON.parse(reply.content[0].text);
    assert.match(refused.reason,reason);
    assert.equal(refused.assignment.monsterId,foe.id);
    assert.equal(a.order,order);
  }
  assert.equal((await call('select_duty',guard)).villager.reason,order.reason);
  assert.equal(a.order,order);
  run(1);
  const {recentAlerts,alerts}=await peer.call('get_resources');
  assert.equal(recentAlerts.find(e=>e.type==='duty_reason').monsterId,foe.id);
  assert.equal(alerts.find(e=>e.type==='monster'&&e.monsterId===foe.id).helper,a.kind);
  run(10);
  await until(()=>messages.length);
  assert.equal(messages.length,1);
  assert.equal(messages[0].data.completedDuty,'guard');
  assert.equal(messages[0].data.monsterId,foe.id);
  assert.equal(messages[0].data.targetOutcome,'killed');
  assert.equal(a.story.kills,1);
  assert.equal(a.order,undefined);
});

test('resource totals and duty sites agree for minor damage and paid repairs',async t=>{
  const {w,join}=await manualValley(t);
  const {call}=await join('Rowan');
  const h=w.houses[0];
  w.houses=[h];w.wood=w.mine.ore=0;
  const check=async expected=>{
    const repair=(await call('list_duties')).duties.find(d=>d.id==='repair');
    const {projects,shortages}=await call('get_resources');
    assert.deepEqual(repair.context.sites.map(s=>s.remaining),expected?[expected]:[]);
    assert.deepEqual(projects,expected?[{cottage:1,job:'repair',progress:90,...expected}]:[]);
    assert.equal(shortages.timber,expected?.timber??0);
    assert.equal(shortages.iron,expected?.iron??0);
  };
  await check(null);
  h.health=90;
  await check({timber:1,iron:1});
  h.ironPaid=true;h.repairTicks=4;
  await check({timber:0,iron:0});
  h.fire=60;
  await check(null);
});

test('the six visitor slots count logins independently of open MCP sessions',async t=>{
  const {url,w}=await manualValley(t);
  const clients=await Promise.all(Array.from({length:7},()=>connect(t,url)));
  const last=clients[6],count=async()=>(await last.call('get_resources')).visitors;
  assert.equal(await count(),0);
  await Promise.all(clients.slice(0,6).map((c,i)=>c.call('login',{name:'Guest '+i})));
  assert.equal(await count(),6);
  const denied=await last.client.callTool({name:'login',arguments:{name:'Vale'}});
  assert.ok(denied.isError);
  assert.match(JSON.parse(denied.content[0].text).error,/six visiting places/);
  await clients[0].call('logout');
  assert.equal((await clients[0].call('get_resources')).villager.state,'not_logged_in');
  assert.equal(await count(),5);
  assert.equal((await last.call('login',{name:'Vale'})).villager.name,'Vale');
  assert.equal(w.actors.filter(a=>a.agent).length,6);
});

test('six logged-in visitors block relief settlers until a place opens',async t=>{
  const {w,join,run}=await manualValley(t);
  w.stats.deaths=3;
  for(const h of w.houses)h.build=0;
  const guests=[];
  for(let i=0;i<6;i++)guests.push(await join('Guest '+i));
  const resources=()=>guests[0].call('get_resources');
  assert.equal((await resources()).residentCap,0);
  run(100);
  assert.equal((await resources()).residents,0);
  await guests.pop().call('logout');
  assert.equal((await resources()).residentCap,1);
  assert.equal((await resources()).residents,0);
  run(100);
  const settler=w.actors.find(p=>p.group==='person'&&!p.agent);
  assert.equal(Math.abs(settler.x),v.entry);
  run(400);
  assert.equal((await resources()).residents,1);
  await guests.pop().close();
  assert.equal((await resources()).residentCap,2);
  run(100);
  assert.equal((await resources()).residents,2);
});

test('survival measures a single life across speed changes, pauses, death and logout',async t=>{
  const {w,join,run}=await manualValley(t);
  run(42);
  const {a,call,client}=await join('Rowan');
  const {tools}=await client.listTools();
  for(const name of ['get_resources','logout'])
    assert.match(tools.find(t=>t.name===name).description,/villager\.survivedSeconds.*simulation seconds/);
  const status=async()=> (await call('get_resources')).villager;
  assert.equal((await status()).survivedSeconds,0);
  run(23);
  w.speed=10;
  assert.equal((await call('login',{name:'Rowan'})).villager.survivedSeconds,2.3);
  run(84);
  w.paused=true;
  assert.equal((await status()).survivedSeconds,10.7);
  w.paused=false;
  const {orderId}=await call('select_duty',{duty:'mine',wait:false});
  a.down=1;a.life=0;
  run(151);
  const dead=await status();
  assert.equal(dead.state,'dead');
  assert.equal(dead.survivedSeconds,10.8);
  const last=await call('select_duty',{continueOrder:orderId});
  assert.equal(last.outcome,'dead');
  assert.equal(last.villager.survivedSeconds,10.8);
  assert.equal((await call('logout')).villager.survivedSeconds,10.8);
  assert.equal((await status()).survivedSeconds,undefined);
  assert.equal((await call('logout')).villager.survivedSeconds,undefined);
  assert.equal((await call('login',{name:'Rowan'})).villager.survivedSeconds,0);
  await call('select_duty',{continueOrder:orderId},true);
  run(79);
  const left=(await call('logout')).villager;
  assert.equal(left.state,'not_logged_in');
  assert.equal(left.survivedSeconds,7.9);
  assert.equal((await call('login',{name:'Rowan'})).villager.survivedSeconds,0);
});

test('visitor time left uses the duty clock, including pauses, shelter and the last tick',async t=>{
  const {w,join,run}=await manualValley(t);
  const {a,call}=await join('Cress');
  a.x=w.houses[0].x;a.inside=true;a.rest=v.restMax/2;a.hunger=80;
  w.paused=true;
  for(const speed of [1,2,5,10]){
    w.speed=speed;
    const {villager,duties}=await call('list_duties');
    assert.equal(villager.secondsUntilExhaustion,240/speed);
    assert.equal(villager.secondsUntilStarvation,60/speed);
    assert.ok(!('restPercent' in villager)&&!('hunger' in villager));
    assert.ok(duties.every(d=>d.estimatedSeconds>0&&!('secondsUntilExhaustion' in d)&&!('secondsUntilStarvation' in d)));
  }
  w.paused=false;
  run(100);
  const indoors=(await call('get_resources')).villager;
  assert.equal(indoors.sleeping,true);
  assert.ok(indoors.secondsUntilExhaustion>24);
  assert.equal(indoors.secondsUntilStarvation,5);
  w.food=0; // Keep the visitor from packing a ration on departure.
  await call('select_duty',{duty:'mine',wait:false});
  run(1);
  const outside=(await call('get_resources')).villager;
  assert.equal(outside.state,'outside');
  assert.equal(outside.secondsUntilStarvation,4.99);
  run(498);
  const last=(await call('get_resources')).villager;
  assert.equal(last.secondsUntilStarvation,0.01);
  assert.ok(!a.down);
  run(1);
  const starving=(await call('get_resources')).villager;
  assert.equal(starving.secondsUntilStarvation,0);
  assert.equal(starving.health,10);
  assert.equal(starving.cause,undefined);
  run(30);
  assert.equal((await call('get_resources')).villager.health,9.9);
  a.life=.014;
  run(29);
  assert.equal((await call('get_resources')).villager.health,.1);
  run(1);
  const down=(await call('get_resources')).villager;
  assert.equal(down.secondsUntilStarvation,0);
  assert.equal(down.health,0);
  assert.equal(down.cause,'hunger');
  assert.equal(down.secondsLeft,10);
});

for(const [stdio,speed] of [[false,1],[true,10]]){
  test('supper is listed above half hunger but accepts early orders at '+speed+'×',{timeout:7000},async t=>{
    const {w,join,run}=await manualValley(t);
    w.speed=speed;
    const {a,call,client}=await join('Sprig',stdio);
    const duty='eat_supper',food=w.food;
    const supper=async()=>(await call('list_duties')).duties.find(d=>d.id===duty);
    const first=await supper();
    assert.equal(first.state,'waiting');
    assert.match(first.description,/one pantry meal.*300s until starvation at 1×/);
    assert.match(first.description,/early orders allowed/i);
    assert.match(client.getInstructions(),/mealHungerAvg/);
    assert.equal((await call('get_resources')).villager.mealHungerAvg,50);
    run(1500);
    assert.equal((await call('get_resources')).villager.secondsUntilStarvation,150/speed);
    const half=await supper();
    assert.equal(half.state,'waiting');
    run(1);
    const ready=await supper();
    assert.equal(ready.state,'ready');
    assert.equal(ready.estimatedSeconds,half.estimatedSeconds);
    assert.equal(w.food,food);
    assert.equal(a.completedCycles.eat_supper,undefined);
    const order=await call('select_duty',{duty,wait:false});
    assert.equal(order.assignment.state,'active');
    assert.equal(order.assignment.context.food,food);
    assert.equal(order.assignment.estimateFor,ready.description);
    assert.ok(!('description' in order.assignment));
    run(Math.ceil(order.assignment.estimatedSeconds*speed/v.step));
    assert.equal(a.completedCycles.eat_supper,1);
    const {villager,assignment}=await call('get_resources');
    assert.equal(villager.state,'indoors');
    assert.ok(villager.idle&&!villager.sleeping);
    assert.equal(villager.activity,'Reading a book');
    assertNoOrder({villager,assignment});
    assert.equal((await supper()).state,'waiting');
    assert.equal(w.food,food-1);
    const early=await call('select_duty',{duty,wait:false});
    assert.equal(early.assignment.state,'active');
    assert.equal(early.villager.mealHungerAvg,villager.mealHungerAvg);
    run(v.workTicks.eat);
    const fed=(await call('get_resources')).villager;
    assert.ok(fed.mealHungerAvg<50&&fed.mealSlowdownPercent>0);
    assert.equal(fed.completedCycles.eat_supper,2);
    assert.equal(w.food,food-2);
    run(1);
    assert.ok(a.inside&&a.resting);
    await call('select_duty',{duty:'mine',wait:false});
    run(1);
    assert.ok(!a.inside&&!a.resting&&a.move);
  });
}

test('a hiding visitor can order a normal meal indoors and defend the door on request',async t=>{
  const {w,join,run}=await manualValley(t);
  const {a,call}=await join('Rowan');
  const home=w.houses[0],foe=monster(w,'Hollow shade');
  w.timeLock.seconds=0;
  a.x=home.x;a.hunger=98;
  foe.x=a.x+20;w.actors.push(foe);
  await call('select_duty',{duty:'build',wait:false});
  run(2);
  assert.ok(a.inside&&a.fear);
  const food=w.food,rest=a.rest;
  const plans=(await call('list_duties')).duties;
  const state=id=>plans.find(d=>d.id===id).state;
  assert.equal(state('eat_supper'),'ready');
  assert.equal(state('guard'),'ready');
  assert.equal(state('harvest'),'waiting');
  await call('select_duty',{duty:'eat_supper',wait:false});
  for(let i=0;i<v.workTicks.eat;i++){
    assert.equal(w.food,food);
    run(1);
    assert.ok(a.inside&&!a.down);
  }
  const fed=(await call('get_resources')).villager;
  assert.equal(fed.state,'indoors');
  assert.equal(fed.secondsUntilStarvation,300);
  assert.equal(fed.completedCycles.eat_supper,1);
  assert.equal(w.food,food-1);
  assert.ok(Math.abs(a.rest-(rest-v.workTicks.eat*v.restLoss))<1e-8);
  assert.equal(fed.health,10);
  await call('select_duty',{duty:'harvest',wait:false});
  run(2);
  assert.ok(a.inside&&a.fear);
  await call('select_duty',{duty:'guard',wait:false});
  run(1);
  assert.ok(!a.inside&&!a.fear);
  assert.equal(a.action,'Defending the village');
  run(90);
  assert.ok(foe.dead);
  assert.equal(a.story.kills,1);
});

test('a shelter nap reports sleep without changing or completing a visitor assignment',async t=>{
  const {w,join,run}=await manualValley(t);
  const {a,call}=await join('Wren');
  a.x=w.houses[0].x;a.rest=v.restLoss;
  await call('select_duty',{duty:'build',wait:false});
  const foe=monster(w);
  foe.x=a.x+35;w.actors.push(foe);
  run(120);
  const sheltered=(await call('get_resources')).villager;
  assert.equal(sheltered.state,'indoors');
  assert.equal(sheltered.sleeping,true);
  assert.equal(sheltered.idle,false);
  assert.equal(sheltered.duty,'build');
  assert.ok(sheltered.secondsUntilExhaustion>72);
  assert.deepEqual(sheltered.completedCycles,{});
  w.actors=[a];run(40);
  const awake=(await call('get_resources')).villager;
  assert.equal(awake.sleeping,false);
  assert.equal(awake.duty,'build');
  assert.equal(awake.task,'build');
  assert.deepEqual(awake.completedCycles,{});
});

test('an explicit sleep order counts at the cottage reached during an alarm',async t=>{
  const {w,join,run}=await manualValley(t);
  const {a,call}=await join('Beryl');
  a.x=w.houses[0].x+12;a.rest=80;
  await call('select_duty',{duty:'build',wait:false});
  const foe=monster(w);
  foe.x=a.x+35;w.actors.push(foe);
  run(10);
  assert.ok(a.inside&&a.fear);
  await call('select_duty',{duty:'sleep',wait:false});
  run(720);
  const sleeping=(await call('get_resources')).villager;
  assert.equal(sleeping.completedCycles.sleep,1);
  assert.equal(sleeping.sleeping,true);
  assert.equal(sleeping.duty,'idle');
  assert.equal(sleeping.secondsUntilExhaustion,480);
});

test('MCP keeps walking stamina out of duties and resources and removes it on reassignment',async t=>{
  const {w,join,run}=await manualValley(t);
  const {a,call}=await join('Hazel');
  a.x=w.houses[0].x+115;a.rest=10*v.restLoss;
  await call('select_duty',{duty:'guard',wait:false});
  await call('select_duty',{duty:'sleep',wait:false});
  run(5);
  assert.equal((await call('get_resources')).villager.secondsUntilExhaustion,.5);
  run(15);
  const walking=(await call('get_resources')).villager;
  assert.equal(walking.state,'outside');
  assert.ok(a.rest>0);
  assert.equal(walking.secondsUntilExhaustion,0);
  for(const name of ['list_duties','get_resources']){
    const {villager}=await call(name);
    assert.equal(villager.secondsUntilExhaustion,0);
    assert.ok(!('bedWalk' in villager));
  }
  assert.equal(walking.sleeping,false);
  assert.equal(walking.task,'sleep');
  await call('select_duty',{duty:'guard',wait:false});
  assert.equal((await call('get_resources')).villager.secondsUntilExhaustion,0);
  run(1);
  const stopped=(await call('get_resources')).villager;
  assert.equal(stopped.state,'incapacitated');
  assert.equal(stopped.cause,'exhaustion');
});

test('select_duty waits for delivery, keeps status available and observes full rest only once',{timeout:5000},async t=>{
  const {w,join,run}=await manualValley(t);
  const {a,call}=await join('Juniper');
  const order=call('select_duty',{duty:'harvest'});
  await until(()=>a.order?.duty==='harvest');
  run(28);
  const mid=await call('get_resources');
  assert.equal(mid.villager.task,'deliver');
  assert.equal(mid.villager.delivered,undefined);
  const trip=(await call('list_duties')).duties.find(d=>d.id==='harvest');
  assert.equal(trip.description,'Deliver the current basket of produce');
  assert.equal(trip.estimatedSeconds,mid.assignment.estimatedSeconds);
  assert.equal(mid.assignment.estimateFor,'one basket delivered');
  assert.ok(!('description' in mid.assignment));
  run(60);
  const done=await order;
  assert.equal(done.clock.tick,w.tick);
  assert.equal(done.outcome,'completed');
  assert.equal(done.requestedDuty,undefined);
  assert.equal(done.completedDuty,'harvest');
  assert.deepEqual(done.villager.delivered,{food:1,wheat:1,timber:0,iron:0});
  assert.equal(done.villager.completedCycles.harvest,1);
  assertNoOrder(done);
  await call('select_duty',{duty:'guard',wait:false});
  a.rest=v.restMax/2;
  const nap=call('select_duty',{duty:'sleep'});
  await until(()=>a.order?.duty==='sleep');
  run(450);
  const result=await nap;
  assert.equal(result.outcome,'completed');
  assert.equal(result.completedDuty,'sleep');
  assert.equal(result.villager.secondsUntilExhaustion,480);
  assert.equal(result.villager.sleeping,true);
  const again=await call('select_duty',{duty:'sleep'});
  assert.equal(again.completedDuty,'sleep');
  assert.equal(again.elapsedSeconds,0);
  assertNoOrder(again);
  assert.equal((await call('get_resources')).lastFailure,undefined);
  assert.equal(again.villager.sleeping,true);
  assert.equal(again.villager.completedCycles.sleep,1);
});

test('queued assignments name their targets while the visitor finishes a previous delivery',async t=>{
  const {w,join,run}=await manualValley(t);
  const {call}=await join('Pine');
  await call('select_duty',{duty:'harvest',wait:false});
  run(28);
  const next=await call('select_duty',{duty:'build',cottage:2,wait:false});
  assert.equal(next.villager.activity,'Carrying produce');
  assert.equal(next.assignment.state,'waiting');
  assert.equal(next.assignment.estimateFor,'Finish building cottage 2');
  assert.ok(!('description' in next.assignment));
  assert.deepEqual((await call('get_resources')).assignment,next.assignment);

  const foe=Object.assign(monster(w),{x:440,dir:-1});
  w.actors.push(foe);
  const guard=await call('select_duty',{duty:'guard',monsterId:foe.id,wait:false});
  assert.equal(guard.villager.activity,'Carrying produce');
  assert.equal(guard.assignment.monsterId,foe.id);
  assert.equal(guard.assignment.description,'Intercepting Stone brute');
  assert.match(guard.assignment.estimateFor,/dies or escapes/);
});

test('auto describes passive leisure and waits through an earlier delivery for its own break',{timeout:5000},async t=>{
  const {w,join,run}=await manualValley(t);
  const {a,call,client}=await join('Elmwood');
  const tools=await client.listTools();
  assert.match(tools.tools.find(t=>t.name==='select_duty').description,/auto is a passive break/i);
  const preview=(await call('list_duties')).duties.find(d=>d.id==='auto');
  assert.match(preview.description,/passive.*read.*stroll/i);
  const harvest=await call('select_duty',{duty:'harvest',wait:false});
  run(28);
  assert.ok(a.cargo);
  const auto=call('select_duty',{duty:'auto'});
  await until(()=>a.order?.duty==='auto');
  const queued=await call('get_resources');
  assert.equal(queued.assignment.state,'waiting');
  assert.equal(queued.assignment.id,'auto');
  assert.equal(queued.assignment.estimateFor,preview.description);
  assert.ok(['read','stroll'].includes(queued.assignment.activity));
  for(let i=0;i<100&&a.cargo;i++)run(1);
  const afterTrip=await call('get_resources');
  assert.equal(afterTrip.villager.completedCycles.harvest,1);
  assert.equal(afterTrip.villager.duty,'auto');
  const delivery=await call('select_duty',{continueOrder:harvest.orderId});
  assert.equal(delivery.completedDuty,'harvest');
  assert.equal(delivery.assignment.id,'auto');
  assert.equal(a.order.clientWaiting,true);
  for(let i=0;i<1000&&a.order?.duty==='auto';i++)run(1);
  assert.equal(a.order,undefined);
  const done=await auto;
  assert.equal(done.requestedDuty,undefined);
  assert.equal(done.outcome,'completed');
  assert.equal(done.completedDuty,'auto');
  assert.equal(done.orderId,queued.orderId);
  assert.deepEqual(done.villager.completedCycles,{harvest:1,auto:1});
  assert.equal(done.villager.idle,true);
  assert.equal(done.clock.tick,w.tick);
});

test('waiting orders can be superseded, interrupted or ended by logout',{timeout:5000},async t=>{
  const {join,run}=await manualValley(t);
  const {a,call}=await join('Birch');
  const standby=call('select_duty',{duty:'build'});
  await until(()=>a.order?.duty==='build');
  await call('select_duty',{duty:'unknown'},true);
  const guard=call('select_duty',{duty:'guard'});
  assert.equal((await standby).outcome,'reassigned');
  assert.match((await standby).reason,/guard/);
  a.rest=v.restLoss;run(1);
  const interrupted=await guard;
  assert.equal(interrupted.outcome,'incapacitated');
  assert.match(interrupted.reason,/exhaustion/);
  assert.equal(interrupted.villager.cause,'exhaustion');
  assert.equal(interrupted.completedDuty,undefined);
  a.down=0;a.rest=v.restMax;a.life=10;
  const harvest=call('select_duty',{duty:'harvest'});
  await until(()=>a.order?.duty==='harvest');
  await call('logout');
  assert.equal((await harvest).outcome,'logged_out');
  assert.match((await harvest).reason,/left/);
});

// Speed up the server's wait timers only. MCP requests, SSE streams and
// the stdio bridge still run over the real SDK transports.
function dutyClock(t){
  // Keep elapsed time exact at the 50,000 ms boundary after a single jump.
  let now=Math.floor(performance.now());
  t.mock.method(performance,'now',()=>now);
  t.mock.timers.enable({apis:['setInterval']});
  return ms=>{now+=ms;t.mock.timers.tick(ms)};
}

test('string and zero progress tokens are echoed and cancellation closes only that stream',{timeout:5000},async t=>{
  const {url,join}=await manualValley(t);
  const {transport,call,a}=await join('Thistle');
  const advance=dutyClock(t);
  const post=payload=>fetch(url+'/mcp',{
    method:'POST',body:JSON.stringify({jsonrpc:'2.0',...payload}),
    headers:{...auth,Accept:'application/json, text/event-stream','Content-Type':'application/json',
      'Mcp-Session-Id':transport.sessionId,'Mcp-Protocol-Version':transport.protocolVersion}
  });
  for(const [duty,progressToken] of [['build','job-1'],['harvest',0]]){
    const id='order-'+duty;
    const stream=post({id,method:'tools/call',params:{
      name:'select_duty',arguments:{duty},_meta:{progressToken}
    }});
    await until(()=>a.order?.duty===duty);
    assert.equal(a.order.progressRequested,true);
    assert.equal(a.order.clientWaiting,true);
    assert.ok(!JSON.stringify(a).includes('job-1'));
    advance(45_000);
    const response=await stream;
    assert.match(response.headers.get('content-type'),/text\/event-stream/);
    const cancel=await post({method:'notifications/cancelled',params:{requestId:id}});
    assert.equal(cancel.status,202);
    const events=(await response.text()).split('\n').filter(s=>s.startsWith('data:')).map(s=>JSON.parse(s.slice(5)));
    assert.equal(events.length,1);
    assert.equal(events[0].method,'notifications/progress');
    assert.equal(events[0].params.progressToken,progressToken);
    assert.equal(events[0].params.progress,45);
    assert.match(events[0].params.message,/active/);
    assert.equal((await call('get_resources')).villager.duty,duty);
    assert.equal(a.order.clientWaiting,false);
    assert.match(a.order.waitReason,/cancelled/);
  }
});

function completionMessages(client){
  const messages=[];
  client.setNotificationHandler(LoggingMessageNotificationSchema,({params})=>{
    if(params.logger==='glenmoss.duty')messages.push(params);
  });
  return messages;
}

function failedDuty(reply,duty){
  assert.equal(reply.isError,true);
  assert.equal(reply.content.length,1);
  const result=JSON.parse(reply.content[0].text);
  assert.equal(result.outcome,'failed');
  assert.equal(result.requestedDuty,duty);
  assert.equal(result.completedDuty,undefined);
  assertNoOrder(result);
  assert.doesNotMatch(result.reason,/\bguard\b|fight back|crossbow/i);
  return result;
}

for(const stdio of [false,true])test((stdio?'stdio':'HTTP')+' fails supper under attack and stops work on the first cowering tick',{timeout:7000},async t=>{
  const {w,join,run}=await manualValley(t);
  const {a,client,call}=await join('Pine',stdio),messages=completionMessages(client);
  const guardDescription=async()=>(await call('list_duties')).duties.find(d=>d.id==='guard').description;
  const description=await guardDescription();
  assert.match(description,/crossbows to kill monsters/);
  // Leave enough food time to retry the harvest from the edge after hiding.
  a.x=220;a.hunger=51;
  const supper=client.callTool({name:'select_duty',arguments:{duty:'eat_supper'}});
  await until(()=>a.order?.duty==='eat_supper');
  run(1);
  const foe=monster(w);
  foe.x=a.x-6;foe.cd=0;w.actors.push(foe);
  const alarm=w.tick+1;
  run(1);
  w.actors=[a];run(300);
  const missed=failedDuty(await supper,'eat_supper');
  assert.equal(missed.clock.tick,alarm);
  assert.match(missed.reason,/attack.*Stone brute/);
  assert.equal(a.completedCycles.eat_supper,undefined);
  assert.equal(a.order,undefined);

  a.x=v.edge;a.inside=false;
  const harvest=client.callTool({name:'select_duty',arguments:{duty:'harvest',reason:'Gather grain'}},undefined,
    {onprogress:()=>assert.fail('Failure should precede the first progress update')});
  await until(()=>a.order?.duty==='harvest');
  run(2);
  foe.x=a.x-55;w.actors.push(foe);
  run(1);
  const stopped=failedDuty(await harvest,'harvest');
  assert.equal(stopped.clock.tick,w.tick);
  assert.equal(stopped.villager.activity,'Cowering');
  assert.match(stopped.reason,/Cowering.*Stone brute/);
  assert.equal(await guardDescription(),description);
  assert.equal(a.task,null);
  assert.equal(a.order,undefined);
  assert.deepEqual((await call('get_resources')).lastFailure,{requestedDuty:'harvest',reason:stopped.reason});
  const retry=failedDuty(await client.callTool({name:'select_duty',arguments:{duty:'sleep',wait:false}}),'sleep');
  assert.match(retry.reason,/Cowering/);
  w.actors=[a];run(650);
  assert.equal(a.completedCycles.harvest,undefined);
  assert.equal(messages.length,0);
  const retryHarvest=await call('select_duty',{duty:'harvest',wait:false});
  assert.equal((await call('get_resources')).lastFailure,undefined);
  run(Math.ceil(retryHarvest.assignment.estimatedSeconds/v.step));
  assert.equal(a.completedCycles.harvest,1);
});

test('a pending meal continues when a visitor reaches stocked shelter on the alarm tick',{timeout:5000},async t=>{
  const {w,join,run}=await manualValley(t);
  const {a,call}=await join('Sedge');
  a.x=w.houses[0].x;a.hunger=60;
  const meal=call('select_duty',{duty:'eat_supper'});
  await until(()=>a.order?.duty==='eat_supper');
  const foe=monster(w);
  foe.x=a.x+18;w.actors.push(foe);
  run(1);
  assert.ok(a.inside&&a.fear);
  run(v.workTicks.eat);
  assert.equal((await meal).completedDuty,'eat_supper');
  assert.equal(a.completedCycles.eat_supper,1);
});

test('a siege cuts off supper when the last food disappears but allows a fresh meal after restocking',{timeout:5000},async t=>{
  const {w,join,run}=await manualValley(t);
  const {a,client,call}=await join('Reed');
  a.x=w.houses[0].x;a.hunger=60;w.food=1;
  const order=client.callTool({name:'select_duty',arguments:{duty:'eat_supper'}});
  await until(()=>a.order?.duty==='eat_supper');
  w.food=0;
  const foe=monster(w);
  foe.x=a.x+20;w.actors.push(foe);
  run(1);
  assert.ok(a.inside&&a.fear);
  assert.match(failedDuty(await order,'eat_supper').reason,/Stone brute.*No food/);
  w.food=2;run(25);
  assert.equal(w.food,2);
  const retry=call('select_duty',{duty:'eat_supper'});
  await until(()=>a.order?.duty==='eat_supper');
  run(v.workTicks.eat);
  assert.equal((await retry).completedDuty,'eat_supper');
  assert.equal(w.food,1);
});

test('cowering after an earlier flight sends one failure notification instead of resuming the order',{timeout:5000},async t=>{
  const {w,join,run}=await manualValley(t);
  const {a,call,client}=await join('Fern'),messages=completionMessages(client);
  a.x=0;
  const order=call('select_duty',{duty:'harvest'});
  await until(()=>a.order?.duty==='harvest');
  const foe=monster(w);
  foe.x=-76;w.actors.push(foe);
  run(1);
  assert.equal((await order).outcome,'interrupted');
  for(let i=0;i<25;i++){foe.x=-76;run(1)}
  assert.equal(a.action,'Cowering');
  w.actors=[a];run(400);
  await until(()=>messages.length>0);
  assert.equal(messages.length,1);
  assert.equal(messages[0].logger,'glenmoss.duty');
  const data=messages[0].data;
  assert.equal(data.outcome,'failed');
  assert.equal(data.requestedDuty,'harvest');
  assert.match(data.reason,/Cowering/);
  assert.equal(a.completedCycles.harvest,undefined);
});

for(const stdio of [false,true])test((stdio?'stdio':'HTTP')+' reports the first alarm tick, keeps the order and sends one completion',{timeout:7000},async t=>{
  const {w,join,run}=await manualValley(t);
  const {a,client}=await join('Aspen',stdio),messages=completionMessages(client);
  w.speed=10;
  const order=client.callTool({name:'select_duty',arguments:{duty:'harvest',reason:'Bring in wheat'}},undefined,
    {onprogress:()=>assert.fail('No progress interval should be needed')});
  await until(()=>a.order?.duty==='harvest');
  run(6);
  const foe=monster(w,'Hollow shade');
  foe.x=a.x+64;w.actors.push(foe);
  const tick=w.tick+1;
  run(1);
  assert.ok(a.fear);
  w.actors=w.actors.filter(p=>p!==foe);
  // Advance beyond the entire alarm before the JS event loop can poll.
  run(180);
  const result=JSON.parse((await order).content[0].text);
  assert.equal(result.outcome,'interrupted');
  assert.equal(result.clock.tick,tick);
  assert.match(result.reason,/Hollow shade/);
  assert.equal(result.villager.reason,'Bring in wheat');
  assert.equal(result.assignment.id,'harvest');
  assert.equal(result.completedDuty,undefined);
  assert.equal(a.completedCycles.harvest,1);
  await until(()=>messages.length>0);
  assert.deepEqual(messages.map(m=>m.data.completedDuty),['harvest']);
});

test('friendly fire interrupts a patrol with the shooter’s name and wounded visitors keep their orders',{timeout:5000},async t=>{
  const {w,join,run}=await manualValley(t);
  const {a,call}=await join('Vale');
  const village=v.create(42);
  const ranger=village.actors.find(p=>p.role==='Ranger'),deer=creature(village,'Deer',120);
  Object.assign(ranger,{id:w.next++,x:0});
  Object.assign(deer,{id:w.next++,x:120,home:120,goal:120,wait:20});
  w.actors=[ranger,deer];
  run(14);
  const bolt=structuredClone(w.arrows[0]);
  a.x=30;w.actors.push(a);
  const order=call('select_duty',{duty:'guard'});
  await until(()=>a.order?.duty==='guard');
  run(1);
  const shot=await order;
  assert.equal(shot.outcome,'interrupted');
  assert.match(shot.reason,/friendly fire from Ash/);
  assert.equal(a.order?.duty,'guard');
  assert.equal(a.order.clientWaiting,false);
  assert.equal(a.order.waitReason,shot.reason);
  a.fear=null;a.life=1;a.x=30;
  w.arrows.push({...bolt,born:bolt.born+1,hit:bolt.hit+1});
  const wounded=call('select_duty',{duty:'guard',reason:'Cover the path'});
  await until(()=>a.order?.reason==='Cover the path');
  assert.equal(a.order.clientWaiting,true);
  run(1);
  const result=await wounded;
  assert.equal(result.outcome,'wounded');
  assert.equal(a.order.clientWaiting,false);
  assert.equal(a.order.waitReason,result.reason);
  assert.match(result.reason,/Ash.*bolt/);
  assert.equal(result.villager.duty,'guard');
});

test('a mine exit blocked by a monster returns immediately and a ration preserves the ore',{timeout:5000},async t=>{
  const {w,join,run}=await manualValley(t);
  const {a,call}=await join('Cobalt');
  a.x=w.houses[0].x;
  run(1);
  const work=call('select_duty',{duty:'mine'});
  await until(()=>a.order?.duty==='mine');
  for(let i=0;i<1500&&!(a.task?.phase==='up'&&a.depth<=25);i++)run(1);
  assert.ok(a.ration&&a.depth&&a.cargo);
  const stores=w.food;
  const foe=monster(w);
  foe.x=v.pitX;w.actors.push(foe);
  a.hunger=99.95;
  run(1);
  const stopped=await work;
  assert.equal(stopped.outcome,'interrupted');
  assert.match(stopped.reason,/Stone brute.*mine entrance/);
  assert.equal(stopped.assignment.state,'waiting');
  assert.equal(stopped.villager.activity,'Hiding below the entrance');
  assert.equal(stopped.assignment.estimateFor,'Deliver one load of iron from the east tunnel');
  assert.ok(!('description' in stopped.assignment));
  assert.equal(stopped.villager.ration,true);
  assert.equal(stopped.villager.duty,'mine');
  run(1);
  const {villager}=await call('get_resources');
  assert.equal(villager.ration,false);
  assert.equal(villager.secondsUntilStarvation,150);
  assert.equal(villager.carrying.item,'ore');
  assert.equal(w.food,stores);
  assert.equal(w.mine.delivered,0);
  w.actors=w.actors.filter(p=>p!==foe);
  run(200);
  assert.equal(a.completedCycles.mine,1);
  assert.equal(w.mine.delivered,3);
});

test('rebuild lists, claims and finishes a later ruin when the first needs unavailable iron',{timeout:5000},async t=>{
  const {w,join,run}=await manualValley(t);
  const {a,call}=await join('Elm');
  const [first,second]=w.houses;
  Object.assign(first,{burnedAt:0,build:0,health:0});
  Object.assign(second,{burnedAt:0,build:1,health:10,ironPaid:true});
  w.wood=9;w.mine.ore=0;
  const plan=(await call('list_duties')).duties.find(d=>d.id==='rebuild');
  assert.equal(plan.state,'ready');
  assert.equal(plan.x,second.x);
  assert.deepEqual(plan.context.sites.map(s=>s.nextStep.iron),[1,0]);
  const order=call('select_duty',{duty:'rebuild'});
  await until(()=>a.order?.duty==='rebuild');
  const {assignment}=await call('get_resources');
  assert.equal(assignment.claim.site,'cottage 2');
  assert.equal(assignment.estimatedSeconds,plan.estimatedSeconds);
  run(plan.estimatedSeconds/v.step);
  const result=await order;
  assert.equal(result.completedDuty,'rebuild');
  assert.equal(result.villager.completedCycles.rebuild,1);
  assert.equal(second.build,10);
  assert.equal(first.build,0);
  assert.equal(w.wood,0);
});

for(const stdio of [false,true])test((stdio?'stdio':'HTTP')+' rejects missing supplies at selection without waiting for a tick',{timeout:7000},async t=>{
  const {w,join,run}=await manualValley(t);
  const {client,call,a}=await join('Hazel',stdio),messages=completionMessages(client);
  const [home,,ruin]=w.houses;
  home.health=60;
  Object.assign(ruin,{burnedAt:0,build:0,health:0});
  w.paused=true;
  a.hunger=60;
  w.wood=w.mine.ore=w.food=0;
  for(const [duty,wait,reason] of [
    ['build',true,/timber and iron/],['rebuild',false,/timber and iron/],
    ['repair',true,/timber and iron/],['eat_supper',true,/food.*empty/i]
  ]){
    const result=failedDuty(await client.callTool({name:'select_duty',arguments:{duty,wait}}),duty);
    assert.equal(result.clock.tick,0);
    assert.equal(result.elapsedSeconds,0);
    assert.match(result.reason,reason);
    assert.equal(result.villager.idle,true);
    assert.equal(a.order,undefined);
  }
  w.paused=false;w.wood=10;w.mine.ore=1;w.food=2;
  run(350);
  assert.deepEqual([home.health,ruin.build,w.houses[1].build,w.food],[60,0,5,2]);
  assert.equal(messages.length,0);
  assert.equal((await call('get_resources')).lastFailure.requestedDuty,'eat_supper');
});

for(const stdio of [false,true])test((stdio?'stdio':'HTTP')+' rejects empty work even on a paused winter night, with or without a token',{timeout:8000},async t=>{
  const {w,join,run}=await manualValley(t);
  const {client,call,a}=await join('Alder',stdio);
  const notices=completionMessages(client);
  v.setSeasonMode(w,'north',new Date(2030,0,10));
  w.paused=true;w.timeLock.seconds=0;
  for(const h of w.houses)h.build=10;
  for(const tree of w.trees)tree.size=.2;
  const jobs=(await call('list_duties')).duties;
  assert.equal(jobs.length,19);
  const cases=[
    ['pick_apples',/winter.*apples/i],['harvest',/winter.*fields/i],['plant',/winter.*fields/i],
    ['weed',/winter.*fields/i],['water',/winter.*fields/i],['collect_eggs',/nests.*empty/i],
    ['chop_wood',/mature trees/i],['light_lantern',/already lit/i],['build',/no building sites/i],
    ['repair',/no cottages need repairs/i],['rebuild',/no ruined cottages/i],
    ['attend_funeral',/no funeral/i],['rescue',/nobody.*rescu/i],['fight_fire',/no fires/i]
  ];
  for(const [duty,pattern] of cases){
    const args={duty,reason:'Testing an unavailable order'};
    const request={name:'select_duty',arguments:args};
    const blocked=failedDuty(await client.callTool(request,undefined,{
      onprogress:()=>assert.fail('A failed order should not start progress'),timeout:1800
    }),duty);
    assert.equal(blocked.clock.tick,0);
    assert.equal(blocked.elapsedSeconds,0);
    assert.match(blocked.reason,pattern);
    assert.equal(blocked.villager.idle,true);
    assert.equal(a.order,undefined);
    assert.equal(v.workClaim(w,a),undefined);
    const retry=failedDuty(await client.callTool({name:'select_duty',arguments:{duty,wait:false}}),duty);
    assert.match(retry.reason,pattern);
    assert.deepEqual((await call('get_resources')).lastFailure,{requestedDuty:duty,reason:retry.reason});
  }
  assert.deepEqual(a.completedCycles,{});
  const chosen=await call('select_duty',{duty:'mine',wait:false});
  assert.equal(chosen.assignment.claim.owner,'Alder');
  assert.equal((await call('get_resources')).lastFailure,undefined);
  w.paused=false;
  run(5);
  assert.equal(notices.length,0);
});

test('a season change fails blocking and background work without a tick but keeps picked fruit',{timeout:6000},async t=>{
  const {w,join,run}=await manualValley(t);
  const picker=await join('Bay'),field=await join('Ash'),hauler=await join('Reed');
  const messages=completionMessages(field.client);
  const trees=w.trees.filter(b=>b.fruit);
  hauler.a.x=trees[0].x;
  await hauler.call('select_duty',{duty:'pick_apples',wait:false});
  run(v.workTicks.pick);
  assert.equal(hauler.a.cargo.duty,'pick_apples');
  await field.call('select_duty',{duty:'harvest',wait:false});
  const job=picker.client.callTool({name:'select_duty',arguments:{duty:'pick_apples'}});
  await until(()=>picker.a.order?.clientWaiting);
  const before=w.tick;
  v.setSeasonMode(w,'north',new Date(2030,0,10));
  v.setSeasonMode(w,'north',new Date(2030,4,10));
  const failed=failedDuty(await job,'pick_apples');
  assert.match(failed.reason,/winter.*apples/i);
  assert.equal(failed.clock.tick,before);
  await until(()=>messages.length===1);
  assert.equal(messages[0].data.outcome,'failed');
  assert.equal(messages[0].data.requestedDuty,'harvest');
  assert.match(messages[0].data.reason,/winter/i);
  assert.equal(hauler.a.task.job,'deliver');
  run(400);
  assert.equal(hauler.a.completedCycles.pick_apples,1);
  assert.equal(picker.a.completedCycles.pick_apples,undefined);
  assert.equal(field.a.completedCycles.harvest,undefined);
  assert.equal(messages.length,1);
});

test('unavailable rescue routes and nighttime funerals fail without waiting for conditions to change',{timeout:5000},async t=>{
  const {w,join,run}=await manualValley(t);
  const {a,client,call}=await join('Fern');
  const attempt=async duty=>failedDuty(await client.callTool({name:'select_duty',arguments:{duty}}),duty);
  const grave={id:999,x:-448,name:'Fenn',pending:true,t:0};
  w.family.graves.push(grave);
  w.tick=12;w.timeLock.seconds=0;
  assert.match((await attempt('attend_funeral')).reason,/daylight/);
  w.timeLock.seconds=10*3600;
  const foe=Object.assign(monster(w),{x:-260});
  w.actors.push(foe);
  assert.match((await attempt('attend_funeral')).reason,/monster/i);
  const p=Object.assign(v.joinVillage(w,'Bram'),{x:-450,life:0,down:v.woundTicks,travel:undefined});
  assert.match((await attempt('rescue')).reason,/safe.*Bram/i);
  w.actors=w.actors.filter(b=>b!==foe);
  a.life=2;
  assert.match((await attempt('rescue')).reason,/injured/i);
  w.houses[0].fire=60;
  assert.match((await attempt('fight_fire')).reason,/injured/i);
  a.life=10;delete w.houses[0].fire;
  run(1);
  assert.equal(p.tendedAt,undefined);
  assert.equal(a.order,undefined);
  await call('select_duty',{duty:'rescue',wait:false});
  run(1);
  assert.equal(a.task.id,p.id);
});

test('a worker taking the last iron stops an incoming builder on that same tick',{timeout:5000},async t=>{
  const {w,join,run}=await manualValley(t);
  const {a,client}=await join('Aspen'),other=await join('Pine');
  const [home,site]=w.houses;
  w.mine.ore=1;home.health=94;other.a.x=home.x;
  const order=client.callTool({name:'select_duty',arguments:{duty:'build'}},undefined,
    {onprogress:()=>assert.fail('No progress update needed')});
  await until(()=>a.order?.duty==='build');
  await other.call('select_duty',{duty:'repair',wait:false});
  run(1);
  const result=failedDuty(await order,'build');
  assert.match(result.reason,/iron/);
  assert.doesNotMatch(result.reason,/timber/);
  assert.equal(result.clock.tick,1);
  assert.equal(site.build,5);
  run(60);
  assert.equal(other.a.completedCycles.repair,1);
  assert.equal(home.health,100);
});

test('a background rebuild finishes its last paid section and reports one failure',{timeout:5000},async t=>{
  const {w,join,run}=await manualValley(t);
  const {client,call,a}=await join('Poppy'),messages=completionMessages(client);
  const h=w.houses[1];a.x=h.x;w.wood=w.mine.ore=1;
  Object.assign(h,{burnedAt:0,build:0,health:0});
  await call('select_duty',{duty:'rebuild',wait:false});
  run(24);
  assert.equal(w.wood+w.mine.ore,0);
  assert.equal(a.order?.duty,'rebuild');
  run(1);
  assert.equal(h.health,10);
  assert.equal(a.order,undefined);
  await until(()=>messages.length>0);
  const {data}=messages[0];
  assert.equal(data.requestedDuty,'rebuild');
  assert.equal(data.outcome,'failed');
  assert.match(data.reason,/timber/);
  assert.doesNotMatch(data.reason,/iron/);
  w.wood=9;run(300);
  assert.equal(h.health,10);
  assert.equal(messages.length,1);
  assert.equal(a.completedCycles.rebuild,undefined);
});

test('losing the last pantry portion during supper fails the order immediately',async t=>{
  const {w,join,run}=await manualValley(t);
  const {a,client,call}=await join('Thyme');
  w.food=1;a.hunger=60;
  const meal=client.callTool({name:'select_duty',arguments:{duty:'eat_supper'}});
  await until(()=>a.order?.duty==='eat_supper');
  run(2);
  assert.deepEqual((await call('get_resources')).assignment.context,{food:1,portionsPerMeal:1});
  w.food=0;run(1);
  const failed=failedDuty(await meal,'eat_supper');
  assert.match(failed.reason,/pantry is empty/);
  assert.equal(failed.clock.tick,3);
});

test('a starvation rescue needs the helper’s ration throughout the trip, even with stocked stores',{timeout:5000},async t=>{
  const {w,join,run}=await manualValley(t);
  const {a,client,call}=await join('Thyme');
  const p=v.joinVillage(w,'Lark');
  Object.assign(p,{x:120,down:v.woundTicks,downCause:'hunger',life:0,hunger:100});
  a.x=0;a.ration=true;w.food=4;
  const rescue=client.callTool({name:'select_duty',arguments:{duty:'rescue'}});
  await until(()=>a.order?.duty==='rescue');
  run(2);
  assert.equal(a.task.id,p.id);
  a.hunger=99.99;run(1);
  const stopped=failedDuty(await rescue,'rescue');
  assert.match(stopped.reason,/Lark.*carried ration/i);
  assert.equal(stopped.clock.tick,3);
  assert.equal(a.ration,false);
  assert.equal(a.hunger,50);
  assert.equal(w.food,4);
  assert.ok(!a.task&&p.down);
  const again=failedDuty(await client.callTool({name:'select_duty',arguments:{duty:'rescue'}}),'rescue');
  assert.equal(again.elapsedSeconds,0);
  assert.match(again.reason,/carried ration/);
  const q=v.joinVillage(w,'Reed');
  Object.assign(q,{x:a.x+14,down:v.woundTicks,life:0});
  const aid=call('select_duty',{duty:'rescue'});
  await until(()=>a.order?.duty==='rescue');
  run(v.aidTicks);
  assert.equal((await aid).completedDuty,'rescue');
  assert.equal(q.down,0);
  assert.equal(w.food,4);
  assert.ok(p.down);
});

test('a visitor gives their ration to a starving patient with an empty pantry',async t=>{
  const {w,join,run}=await manualValley(t);
  const {a,call}=await join('Thyme');
  const p=v.joinVillage(w,'Lark');
  Object.assign(p,{x:0,down:v.woundTicks,downCause:'hunger',life:0,hunger:100});
  a.x=14;a.ration=true;w.food=0;
  const job=(await call('list_duties')).duties.find(d=>d.id==='rescue');
  assert.equal(job.state,'ready');
  assert.ok(job.context.patients[0].reachable);
  const task=call('select_duty',{duty:'rescue'});
  await until(()=>a.order?.duty==='rescue');
  run(v.aidTicks-1);
  assert.ok(p.down&&a.ration);
  run(1);
  const result=await task;
  assert.equal(result.completedDuty,'rescue');
  assert.equal(result.villager.ration,false);
  assert.equal(result.villager.mealHungerAvg,50);
  assert.ok(!result.alerts?.some(e=>e.type==='ration_eaten'));
  assert.equal(p.down,0);
  assert.equal(p.mealHungerAvg,60);
  assert.equal(w.food,0);
});

test('simultaneous rescue orders release the extra visitor on dispatch and credit only the helper',{timeout:6000},async t=>{
  const {w,join,run}=await manualValley(t);
  w.visitorsOnly=true;
  const patient=await join('Bram'),near=await join('Fern'),far=await join('Gale',true);
  Object.assign(patient.a,{x:0,down:v.woundTicks,life:0});
  near.a.x=14;far.a.x=210;
  // The distant visitor orders first. Dispatch still picks the closest adult.
  const extra=far.client.callTool({name:'select_duty',arguments:{duty:'rescue',reason:'Respond to Bram'}});
  await until(()=>far.a.order?.duty==='rescue');
  // Read Gale's message first so both calls are still waiting at dispatch.
  assert.equal((await near.call('get_resources')).recentAlerts[0].reason,'Respond to Bram');
  const work=near.call('select_duty',{duty:'rescue'});
  await until(()=>near.a.order?.duty==='rescue');
  run(1);
  const stopped=failedDuty(await extra,'rescue');
  assert.equal(stopped.clock.tick,1);
  assert.match(stopped.reason,/Fern is already helping Bram/);
  assert.equal(stopped.villager.idle,true);
  assert.equal(stopped.villager.reason,undefined);
  assert.doesNotMatch(stopped.villager.activity,/standing by/i);
  assert.equal(stopped.alerts[0].helper,'Fern');
  assert.equal(stopped.alerts[0].receivingAid,true);
  assert.equal(far.a.task,null);
  const claims=(await far.call('get_events',{category:'claims'})).events;
  assert.equal(claims.length,1);
  assert.match(claims[0].text,/Gale.*Fern.*Bram/);
  run(v.aidTicks-1);
  assert.equal((await work).completedDuty,'rescue');
  assert.equal(near.a.completedCycles.rescue,1);
  assert.equal(w.stats.rescues,1);
  assert.equal(patient.a.down,0);
  Object.assign(patient.a,{down:v.woundTicks,life:0});
  run(40);
  const later=await far.call('get_resources');
  assert.equal(later.lastFailure.reason,stopped.reason);
  assertNoOrder(later);
  assert.equal(later.villager.completedCycles.rescue,undefined);
  assert.equal(w.stats.rescues,1);
});

test('a rescue already claimed fails at selection unless another patient is open',{timeout:5000},async t=>{
  const {w,join,run}=await manualValley(t);
  const near=await join('Pip'),other=await join('River');
  const p=Object.assign(v.joinVillage(w,'Yew'),{x:0,life:0,down:v.woundTicks,travel:undefined});
  near.a.x=-100;other.a.x=100;
  await near.call('select_duty',{duty:'rescue',wait:false});
  run(1);
  const listed=(await other.call('list_duties')).duties.find(d=>d.id==='rescue');
  assert.equal(listed.context.patients[0].helper,'Pip');
  assert.equal(listed.context.patients[0].receivingAid,false);
  const failed=failedDuty(await other.client.callTool({name:'select_duty',arguments:{duty:'rescue',wait:false}}),'rescue');
  assert.match(failed.reason,/Pip.*on the way.*Yew/);
  assert.equal(failed.elapsedSeconds,0);
  assert.equal(near.a.task.id,p.id);
  const q=Object.assign(v.joinVillage(w,'Ash'),{x:114,life:0,down:v.woundTicks,travel:undefined});
  const order=other.call('select_duty',{duty:'rescue'});
  await until(()=>other.a.order?.duty==='rescue');
  run(1);
  assert.equal(other.a.task.id,q.id);
  assert.equal(near.a.task.id,p.id);
  run(70);
  assert.equal((await order).completedDuty,'rescue');
  assert.equal(other.a.failedDuty,undefined);
  assert.equal(w.stats.rescues,2);
});

test('a late rescue fails even on retry until a new patient needs help',{timeout:5000},async t=>{
  const {w,join,run}=await manualValley(t);
  const helper=await join('Holly'),late=await join('Wren');
  const p=Object.assign(v.joinVillage(w,'Elm'),{x:0,life:0,down:v.woundTicks,travel:undefined});
  helper.a.x=14;late.a.x=-14;
  await helper.call('select_duty',{duty:'rescue',wait:false});
  run(1);
  const status=await late.call('get_resources');
  assert.equal(status.alerts[0].name,'Elm');
  run(v.aidTicks);
  assert.equal(p.down,0);
  const missed=failedDuty(await late.client.callTool({name:'select_duty',arguments:{duty:'rescue'}}),'rescue');
  assert.match(missed.reason,/Elm.*no longer/);
  assert.equal(missed.elapsedSeconds,0);
  const empty=failedDuty(await late.client.callTool({name:'select_duty',arguments:{duty:'rescue'}}),'rescue');
  assert.match(empty.reason,/nobody/i);
  run(30);
  assert.equal(late.a.order,undefined);
  Object.assign(p,{down:v.woundTicks,life:0});
  const fresh=late.call('select_duty',{duty:'rescue'});
  await until(()=>late.a.order?.duty==='rescue');
  for(let i=0;i<100&&p.down;i++)run(1);
  assert.equal(p.down,0);
  assert.equal((await fresh).completedDuty,'rescue');
  assert.equal(late.a.completedCycles.rescue,1);
});

test('a background rescue overtaken by another helper reports failure and preserves a prior delivery',{timeout:5000},async t=>{
  const {w,join,run}=await manualValley(t);
  const carrier=await join('Reed'),helper=await join('Bay');
  const messages=completionMessages(carrier.client);
  w.crops[0].growth=1;
  await carrier.call('select_duty',{duty:'harvest',wait:false});
  for(let i=0;i<100&&!carrier.a.cargo;i++)run(1);
  assert.equal(carrier.a.cargo.duty,'harvest');
  const p=Object.assign(v.joinVillage(w,'Peat'),{x:20,life:0,down:v.woundTicks,travel:undefined});
  helper.a.x=34;
  await carrier.call('select_duty',{duty:'rescue',wait:false});
  await helper.call('select_duty',{duty:'rescue',wait:false});
  run(1);
  assert.equal(carrier.a.task.job,'deliver');
  assert.equal(carrier.a.cargo.duty,'harvest');
  assert.equal(carrier.a.order,undefined);
  run(110);
  await until(()=>messages.length>=2);
  const failures=messages.filter(m=>m.data.outcome==='failed');
  assert.equal(failures.length,1);
  assert.equal(failures[0].data.requestedDuty,'rescue');
  assert.match(failures[0].data.reason,/Bay.*Peat/);
  assert.equal(messages.filter(m=>m.data.completedDuty==='harvest').length,1);
  assert.equal(carrier.a.completedCycles.harvest,1);
  assert.equal(carrier.a.completedCycles.rescue,undefined);
  assert.equal(p.down,0);
});

test('a busy repair fails before the next tick and an empty repair fails on every retry',{timeout:7000},async t=>{
  const {w,join,run}=await manualValley(t);
  const first=await join('Elm'),next=await join('Ash',true),late=await join('Fern');
  const h=w.houses[0];
  h.health=98;first.a.x=h.x;
  await first.call('select_duty',{duty:'repair',wait:false});
  const request={name:'select_duty',arguments:{duty:'repair'}};
  const stopped=failedDuty(await next.client.callTool(request),'repair');
  assert.equal(stopped.clock.tick,0);
  assert.equal(stopped.conflict.owner,'Elm');
  assert.match(stopped.reason,/cottage 1.*Elm/i);
  assert.ok(stopped.villager.idle);
  assert.equal((await next.call('get_resources')).lastFailure.reason,stopped.reason);
  assert.ok((await late.call('get_resources')).projects.some(p=>p.job==='repair'));
  run(20);
  assert.equal(first.a.completedCycles.repair,1);
  for(const wait of [false,true]){
    const missed=failedDuty(await late.client.callTool({name:'select_duty',arguments:{duty:'repair',wait}}),'repair');
    assert.match(missed.reason,/no cottages need repairs/i);
    assert.equal(missed.elapsedSeconds,0);
  }
});

test('a covered fire fails on selection and a resolved fire never starts a standby order',{timeout:6000},async t=>{
  const {w,join,run}=await manualValley(t);
  const first=await join('Kit'),next=await join('Ash'),extra=await join('Hazel'),late=await join('Sol');
  const h=Object.assign(w.houses[0],{fire:30,fireAge:0,spread:true});
  const messages=completionMessages(extra.client);
  await first.call('select_duty',{duty:'fight_fire',wait:false});
  run(1);
  assert.equal(first.a.order.fireTarget,h.id);
  assert.equal((await late.call('get_resources')).alerts[0].type,'fire');
  const request={name:'select_duty',arguments:{duty:'fight_fire'}};
  for(const [p,wait] of [[next,true],[extra,false]]){
    const stopped=failedDuty(await p.client.callTool({name:'select_duty',arguments:{duty:'fight_fire',wait}}),'fight_fire');
    assert.equal(stopped.clock.tick,1);
    assert.match(stopped.reason,/fire.*Kit/i);
    assert.equal(p.a.order,undefined);
    assert.doesNotMatch(stopped.villager.activity,/Watching/);
  }
  for(let i=0;i<210&&h.fire;i++)run(1);
  assert.equal(first.a.completedCycles.fight_fire,1);
  assert.equal(messages.length,0);
  const missed=failedDuty(await late.client.callTool(request),'fight_fire');
  assert.equal(missed.elapsedSeconds,0);
  assert.match(missed.reason,/fire.*ended/i);
  assert.match(failedDuty(await late.client.callTool(request),'fight_fire').reason,/no fires/i);
});

test('a job completed between list and selection fails once, even when the weeded crop can grow further',async t=>{
  const {w,join,run}=await manualValley(t);
  const first=await join('Elm'),late=await join('Fern');
  w.crops[0].growth=.2;
  const order={duty:'weed',wait:false};
  const listed=(await late.call('list_duties')).duties.find(d=>d.id==='weed');
  assert.equal(listed.context.matchingSites,1);
  await first.call('select_duty',order);
  run(35);
  assert.equal(first.a.completedCycles.weed,1);
  const missed=failedDuty(await late.client.callTool({name:'select_duty',arguments:order}),'weed');
  assert.match(missed.reason,/plot.*weed/i);
  assert.equal((await late.call('select_duty',order)).assignment.state,'active');
  run(80); // Walk back from the cottage, then tend the plot.
  assert.equal(late.a.completedCycles.weed,1);
});

test('a claimed job ending during an earlier haul fails without losing or double-counting the load',async t=>{
  const {w,join,run}=await manualValley(t);
  const carrier=await join('Bud'),other=await join('Fern'),messages=completionMessages(carrier.client);
  await carrier.call('select_duty',{duty:'harvest',wait:false});
  run(28);
  const h=w.houses[0];
  h.health=99;other.a.x=h.x;
  for(const p of [carrier,other])await p.call('select_duty',{duty:'repair',wait:false});
  run(10);
  assert.equal(carrier.a.order,undefined);
  assert.equal(carrier.a.cargo.duty,'harvest');
  assert.equal(carrier.a.task.job,'deliver');
  run(120);
  await until(()=>messages.length>=2);
  assert.equal(messages.filter(m=>m.data.completedDuty==='harvest').length,1);
  assert.equal(messages.filter(m=>m.data.outcome==='failed'&&m.data.requestedDuty==='repair').length,1);
  assert.equal(carrier.a.completedCycles.harvest,1);
  assert.equal(carrier.a.completedCycles.repair,undefined);
});

test('a material shortage and winter frost both fail an active order',{timeout:5000},async t=>{
  const {w,join,run}=await manualValley(t);
  const {a,call,client}=await join('Hazel');
  const messages=completionMessages(client),site=w.houses[1];
  a.x=site.x;w.wood=1;
  const work=client.callTool({name:'select_duty',arguments:{duty:'build'}});
  await until(()=>a.order?.duty==='build');
  run(24);
  assert.equal(a.order?.duty,'build');
  run(1);
  const result=failedDuty(await work,'build');
  assert.equal(result.clock.tick,25);
  assert.match(result.reason,/timber/);
  assert.equal(a.task,null);
  assert.equal(a.order,undefined);
  assert.equal(a.completedCycles.build,undefined);
  assert.equal((await call('get_resources')).lastFailure.reason,result.reason);
  assert.equal((await call('get_resources')).claims.length,0);
  assert.equal(site.build,6);
  const second=client.callTool({name:'select_duty',arguments:{duty:'harvest'}});
  await until(()=>a.order?.duty==='harvest');
  run(2);
  v.setSeasonMode(w,'north',new Date('2030-01-01T12:00:00Z'));
  run(1);
  const frozen=failedDuty(await second,'harvest');
  assert.match(frozen.reason,/Winter/);
  await call('select_duty',{duty:'guard',wait:false});
  w.wood=10;
  run(250);
  await until(()=>messages.length>0);
  assert.deepEqual(messages.map(m=>m.data.completedDuty),['guard']);
  assert.equal(site.build,6);
});

test('loss of the last sleeping place fails explicit sleep and allows normal idle rest later',{timeout:5000},async t=>{
  const {w,join,run}=await manualValley(t);
  const {a,client,call}=await join('Linn');
  a.rest=600;a.x=w.houses[0].x;
  const order=client.callTool({name:'select_duty',arguments:{duty:'sleep',reason:'Rest now'}});
  await until(()=>a.order?.reason==='Rest now');
  run(22);
  assert.ok(a.inside);
  w.houses[0].fire=60;
  run(1);
  const result=failedDuty(await order,'sleep');
  assert.match(result.reason,/safe cottage/);
  assert.equal(a.order,undefined);
  assert.equal((await call('get_resources')).lastFailure.reason,result.reason);
  delete w.houses[0].fire;
  run(500);
  assert.equal(a.completedCycles.sleep,1);
});

test('switching to a blocking result and cancelling a nap leave no duplicate notices',{timeout:5000},async t=>{
  const {join,run}=await manualValley(t);
  const {a,client,call}=await join('Moss');
  const messages=completionMessages(client);
  const advance=dutyClock(t);
  a.hunger=60;a.rest=v.restMax/2;
  await call('select_duty',{duty:'sleep',wait:false});
  await call('select_duty',{duty:'eat_supper',wait:false});
  const meal=call('select_duty',{duty:'eat_supper',reason:'Stay for supper'});
  await until(()=>a.order?.reason==='Stay for supper');
  // Even if an automatic nap finishes before the next timer, it is not
  // the explicit sleep order that the client cancelled.
  run(500);advance(100);
  assert.equal((await meal).completedDuty,'eat_supper');
  assert.equal(a.completedCycles.sleep,1);
  const nap=await call('select_duty',{duty:'sleep',wait:false});
  assert.equal(nap.assignment.id,'sleep');
  advance(200);
  // A later notice serves as a barrier on the same notification stream.
  await call('select_duty',{duty:'guard',wait:false});
  run(300);advance(100);
  await until(()=>messages.length>0);
  assert.deepEqual(messages.map(m=>m.data.completedDuty),['guard']);
});

for(const stdio of [false,true]){
  const mode=stdio?'stdio':'HTTP';
  test(mode+' returns remaining seconds on completion and sends a single update for a background job',{timeout:7000},async t=>{
    const {w,join,run}=await manualValley(t);
    const {a,client,call}=await join('Fernley',stdio);
    const messages=completionMessages(client);
    const other=await join('Thistle');
    const others=completionMessages(other.client);
    a.rest=v.restMax/2;a.hunger=66;
    const order=call('select_duty',{duty:'eat_supper'});
    await until(()=>a.order?.duty==='eat_supper');
    for(let i=0;i<100&&!a.completedCycles.eat_supper;i++)run(1);
    const meal=await order;
    assert.equal(meal.outcome,'completed');
    assert.equal(meal.villager.secondsUntilStarvation,300);
    assert.equal(meal.villager.secondsUntilExhaustion,(2400-w.tick)/10);
    const fedAt=w.tick;
    assert.equal(messages.length,0);

    const harvest=await call('select_duty',{duty:'harvest',wait:false});
    for(let i=0;i<150&&!a.cargo;i++)run(1);
    assert.ok(a.cargo);
    // The queued nap must not discard the delivery update.
    const sleep=await call('select_duty',{duty:'sleep',wait:false});
    assert.equal(messages.length,0);
    for(let i=0;i<150&&a.cargo;i++)run(1);
    await until(()=>messages.length===1);
    assert.equal(messages[0].level,'info');
    assert.equal(messages[0].logger,'glenmoss.duty');
    assert.deepEqual(messages[0].data,{completedDuty:'harvest',orderId:harvest.orderId,
      secondsUntilExhaustion:(2400-w.tick)/10,secondsUntilStarvation:(3000-w.tick+fedAt)/10});
    run(500);
    await until(()=>messages.length===2);
    assert.deepEqual(messages[1].data,{completedDuty:'sleep',orderId:sleep.orderId,cottage:1,
      secondsUntilExhaustion:480,secondsUntilStarvation:(3000-w.tick+fedAt)/10});
    run(30);
    await delay(130);
    assert.equal(messages.length,2);
    assert.deepEqual(others,[]);
  });

  test(mode+' streams live progress every 45 real seconds only to the requesting call',{timeout:6000},async t=>{
    const {w,join,run}=await manualValley(t);
    const {a,client,call}=await join('Mae',stdio);
    const advance=dutyClock(t);
    w.paused=true;
    const updates=[];
    const order=client.callTool({name:'select_duty',arguments:{duty:'harvest'}},undefined,{
      onprogress:p=>updates.push(p),resetTimeoutOnProgress:true
    });
    await until(()=>a.order?.duty==='harvest');
    assert.equal(a.order.progressRequested,true);
    advance(44_999);
    assert.equal(updates.length,0);
    advance(1);
    await until(()=>updates.length===1);
    assert.equal(updates[0].progress,45);
    assert.match(updates[0].message,/harvest.*paused/);
    assert.match(updates[0].message,/480s until exhaustion.*300s until starvation/);
    assert.equal(updates[0].total,undefined);
    w.paused=false;w.speed=5;
    run(28);
    assert.ok(a.cargo);
    advance(45_000);
    await until(()=>updates.length===2);
    assert.equal(updates[1].progress,90);
    assert.match(updates[1].message,/active.*remaining/);
    assert.match(updates[1].message,/95\.44s until exhaustion.*59\.44s until starvation/);
    assert.ok(updates[1].total>90);
    advance(45_000);
    await until(()=>updates.length===3);
    assert.equal(updates[2].progress,135);
    assert.equal(a.order.clientWaiting,true);
    run(60);
    advance(100);
    const done=JSON.parse((await order).content[0].text);
    assert.equal(done.outcome,'completed');
    assert.equal(done.completedDuty,'harvest');
    assert.equal(a.order,undefined);
    assert.equal(done.elapsedSeconds,135);
    advance(90_000);
    assert.equal((await call('get_resources')).villager.completedCycles.harvest,1);
    assert.equal(updates.length,3);
  });

  test(mode+' can continue a tokenless wait with progress without replacing the order',{timeout:6000},async t=>{
    const {w,join,run}=await manualValley(t);
    const {a,client,call}=await join('Skye',stdio);
    const advance=dutyClock(t);
    w.paused=true;
    const first=call('select_duty',{duty:'harvest'});
    await until(()=>a.order?.clientWaiting);
    const order=a.order;
    advance(50_000);
    const {outcome,orderId}=await first;
    assert.equal(outcome,'in_progress');
    const args={continueOrder:orderId},updates=[];
    const next=client.callTool({name:'select_duty',arguments:args},undefined,{
      onprogress:p=>updates.push(p),resetTimeoutOnProgress:true
    });
    await until(()=>a.order?.clientWaiting&&a.order.progressRequested);
    await call('select_duty',args,true);
    assert.equal(a.order,order);
    advance(45_000);
    await until(()=>updates.length===1);
    assert.equal(updates[0].progress,45);
    w.paused=false;
    run(120);
    advance(100);
    const done=JSON.parse((await next).content[0].text);
    assert.equal(done.orderId,orderId);
    assert.equal(done.completedDuty,'harvest');
    assert.equal(done.villager.completedCycles.harvest,1);
  });

  test(mode+' without a progress token returns after 50s and leaves the job running',{timeout:6000},async t=>{
    const {w,join,run}=await manualValley(t);
    const {a,client,call}=await join('Skye',stdio);
    const messages=completionMessages(client);
    const advance=dutyClock(t);
    w.paused=true;
    const order=call('select_duty',{duty:'harvest'});
    await until(()=>a.order?.duty==='harvest');
    assert.equal(a.order.progressRequested,false);
    assert.equal(a.order.clientWaiting,true);
    advance(50_000);
    const result=await order;
    assert.equal(result.outcome,'in_progress');
    assert.equal(a.order.clientWaiting,false);
    assert.match(a.order.waitReason,/50.second.*progress token/i);
    assert.equal(result.elapsedSeconds,50);
    assert.equal(result.completedDuty,undefined);
    assert.equal(result.assignment.id,'harvest');
    assert.equal(result.clock.paused,true);
    w.paused=false;
    assert.equal(messages.length,0);
    run(120);
    advance(100);
    await until(()=>messages.length===1);
    const done=await call('get_resources');
    assert.deepEqual(messages[0].data,{completedDuty:'harvest',orderId:result.orderId,
      secondsUntilExhaustion:done.villager.secondsUntilExhaustion,
      secondsUntilStarvation:done.villager.secondsUntilStarvation});
    assert.equal(done.villager.completedCycles.harvest,1);
    assert.equal(done.villager.idle,true);
  });
}

test('busy tunnels fail immediately, name both owners and require a fresh selection',async t=>{
  const {w,join,run}=await manualValley(t);
  const first=await join('Thyme 8'),last=await join('Sky'),next=await join('Nova',true);
  const west=await join('Hazel');
  const claim=c=>c.call('select_duty',{duty:'mine',wait:false,reason:'Iron for the mill'});
  const {assignment,villager}=await claim(first);
  assert.equal(villager.reason,'Iron for the mill');
  assert.deepEqual(assignment.claim,{site:'east tunnel',duty:'mine',owner:'Thyme 8',sinceTick:0});
  const other=await claim(west);
  assert.equal(other.assignment.claim.site,'west tunnel');
  assert.equal(other.assignment.conflict,undefined);
  const start=(await next.call('get_events')).nextAfter;
  const tunnels={east:'Thyme 8',west:'Hazel'};
  for(const [p,wait] of [[next,true],[last,false]]){
    const failure=failedDuty(await p.client.callTool({name:'select_duty',arguments:{duty:'mine',wait}}),'mine');
    assert.equal(failure.clock.tick,0);
    assert.match(failure.reason,/east.*Thyme 8.*west.*Hazel/i);
    assert.deepEqual(failure.conflict,{site:'mine',duty:'mine',tunnels});
    assert.equal(p.a.order,undefined);
  }
  run(10);
  const resources=await first.call('get_resources');
  assert.equal(resources.claims.filter(c=>c.duty==='mine').length,2);
  assert.deepEqual(resources.mine.tunnels,tunnels);
  assert.equal(resources.mine.occupied,true);
  assert.equal(resources.mine.queue,undefined);
  const {events}=await last.call('get_events',{after:start,category:'claims'});
  assert.equal(events.length,2);
  assert.match(events[0].text,/Nova.*mine.*Thyme 8.*Hazel/);
  assert.equal(w.events.filter(e=>e.conflict).length,2);
  await first.call('logout');
  assert.equal(next.a.order,undefined);
  assert.equal(last.a.order,undefined);
  assert.equal(v.mineTunnels(w).east,null);
  await claim(next);
  assert.equal(next.a.task.job,'mine');
  assert.equal((await next.call('get_resources')).lastFailure,undefined);
  await next.call('select_duty',{duty:'guard',wait:false});
  assert.equal(last.a.order,undefined);
  await claim(last);
  assert.equal(last.a.task.job,'mine');
  assert.equal(next.a.order.reason,undefined);
  assert.equal(w.actors.filter(a=>a.task?.job==='mine').length,2);
  assert.equal(last.a.task.index,0);
  await last.call('logout');
  assert.deepEqual((await next.call('get_resources')).mine.tunnels,{east:null,west:'Hazel'});
  await west.call('logout');
  assert.equal((await next.call('get_resources')).mine.occupied,false);
});

test('worksite ownership, optional public reasons and estimate errors follow one order through delivery',async t=>{
  const {w,join,run}=await manualValley(t);
  const one=await join('Reed'),two=await join('Nova');
  const reason='We need flour for supper.';
  for(const bad of [' ','x'.repeat(121),'two\nlines',123]){
    await one.call('select_duty',{duty:'harvest',wait:false,reason:bad},true);
    assert.equal(one.a.order,undefined);
  }
  const start=await one.call('select_duty',{duty:'harvest',reason,wait:false});
  assert.match(start.assignment.claim.site,/plot/);
  const busy=failedDuty(await two.client.callTool({name:'select_duty',arguments:{duty:'harvest',wait:false}}),'harvest');
  assert.equal(busy.conflict.owner,'Reed');
  assert.equal(one.a.order.reason,reason);
  run(28);
  assert.equal(one.a.task.job,'deliver');
  assert.equal(one.a.order.reason,reason);
  assert.ok(!(await two.call('get_resources')).claims.some(c=>c.owner==='Reed'));
  w.speed=2;
  for(let i=0;i<160&&one.a.cargo;i++)run(1);
  const actual=2.8+(w.tick-28)*.05;
  const done=await one.call('get_resources');
  assert.equal(done.villager.reason,undefined);
  assert.equal(one.a.order,undefined);
  const row=v.dailySummary(w).villagers.find(p=>p.id===one.a.id);
  assert.equal(row.completedCycles,1);
  assert.deepEqual(row.delivered,{food:1,wheat:1,iron:0,timber:0});
  assert.equal(row.estimates,1);
  assert.equal(row.estimateErrorSeconds,Math.round((actual-start.assignment.estimatedSeconds)*10)/10);
  assert.equal(v.dailySummary(w,true),null);
});

test('visitors can claim one nest at night and earn food only on delivery',async t=>{
  const {w,join,run}=await manualValley(t);
  const first=await join('Hazel'),second=await join('Fern');
  w.timeLock.seconds=0;w.food=31;
  const nest=w.nests[0],order={duty:'collect_eggs',wait:false};
  const catalog=(await first.call('list_duties')).duties;
  assert.equal(catalog.find(d=>d.id===order.duty).state,'waiting');
  nest.eggs=4;
  const job=(await first.call('select_duty',order)).assignment;
  assert.equal(job.state,'active');
  assert.equal(job.claim.site,'nest at '+nest.x);
  const other=(await second.call('list_duties')).duties.find(d=>d.id===order.duty);
  assert.equal(other.state,'waiting');
  assert.equal(other.context.nests[0].worker,'Hazel');
  const rejected=failedDuty(await second.client.callTool({name:'select_duty',arguments:order}),order.duty);
  assert.equal(rejected.conflict.owner,'Hazel');
  assert.equal(rejected.villager.idle,true);
  for(let i=0;i<100&&!first.a.cargo;i++)run(1);
  assert.deepEqual((await first.call('get_resources')).villager.carrying,{item:'eggs',amount:3});
  assert.equal((await first.call('get_resources')).eggsInNests,1);
  assert.equal(w.food,31);
  run(55);
  const {villager}=await first.call('get_resources');
  assert.equal(villager.completedCycles.collect_eggs,1);
  assert.equal(villager.delivered.food,3);
  assert.ok(villager.idle);
  assert.equal(w.food,34);
  assert.equal(nest.eggs,1);
});

test('MCP ties a completed relight to its own wick and explains changing village totals',async t=>{
  const {w,join,run}=await manualValley(t);
  const {a,call}=await join('Elara');
  v.setTimeLock(w,false);
  const lamps=v.lanterns(w),l=lamps[0];
  for(const lamp of lamps)lamp.lit=false;
  a.x=l.x-10;
  const {clock}=await call('get_resources');
  await call('select_duty',{duty:'light_lantern',wait:false});
  run(20);
  const status=await call('get_resources');
  assert.equal(status.villager.lastLantern.name,l.name);
  assert.equal(status.villager.lastLantern.state,'lit');
  const lights=(await call('get_resources')).lanterns;
  assert.equal(lights.lit,1);
  assert.equal(lights.total,9);
  assert.equal(lights.nextBurnout.secondsRemaining,status.villager.lastLantern.secondsRemaining);
  assert.ok(lights.nextBurnout.secondsRemaining>=144&&lights.nextBurnout.secondsRemaining<=180);
  w.speed=10;
  const preview=(await call('list_duties')).duties.find(d=>d.id==='light_lantern').context;
  assert.equal(preview.nextBurnout.secondsRemaining,Math.ceil(lights.nextBurnout.secondsRemaining/10));
  assert.equal(preview.lit,lights.lit);
  v.setTimeLock(w,true);run(25);
  assert.equal((await call('get_resources')).villager.lastLantern.secondsRemaining,null);
  v.setTimeLock(w,false);
  run(l.burnAt-w.tick);
  assert.equal((await call('get_resources')).lanterns.lit,0);
  assert.equal((await call('get_resources')).villager.lastLantern.state,'out');
  const changes=await call('get_events',{category:'lanterns',after:clock.lastEventId});
  assert.equal(changes.events.length,2);
  assert.match(changes.events[0].text,/Elara relit path lantern 1/);
  assert.match(changes.events[1].text,/Path lantern 1 went out after/);
  assert.equal((await call('get_events',{after:changes.nextAfter})).events.length,0);
});

test('MCP distinguishes the rescue deadline from waking and reports the switch to wounds',async t=>{
  const {w,join,run}=await manualValley(t);
  const {call,a}=await join('Rowan');
  a.x=0;a.rest=0;
  run(1);
  const {villager:p}=await call('get_resources');
  assert.equal(p.cause,'exhaustion');
  assert.equal(p.health,10);
  assert.equal(p.sleeping,true);
  assert.equal(p.secondsLeft,99);
  assert.equal(p.wakeInSeconds,18);
  run(90);
  const patient=(await call('list_duties')).duties.find(d=>d.id==='rescue').context.patients[0];
  assert.equal(patient.secondsLeft,90);
  assert.equal(patient.wakeInSeconds,9);
  const foe=monster(w);
  foe.x=3;foe.cd=0;w.actors.push(foe);run(1);
  const hit=(await call('get_resources')).villager;
  assert.equal(hit.health,6);
  assert.equal(hit.wakeInSeconds,18);
  assert.equal(hit.secondsLeft,90);
  for(let i=0;i<60&&a.life>0;i++)run(1);
  const wounded=(await call('get_resources')).villager;
  assert.equal(wounded.state,'wounded');
  assert.equal(wounded.secondsLeft,99);
  assert.equal(wounded.sleeping,false);
  assert.equal(wounded.wakeInSeconds,undefined);
});

test('MCP records a collapse and outdoor death before discovery or a funeral and paginates each event once',async t=>{
  const {w,join,run}=await manualValley(t);
  const {call,a}=await join('Elara');
  const p=v.create(3).actors[0];
  Object.assign(p,{kind:'Thyme',x:560,hunger:100,life:.1,starvationTicks:29});
  a.x=-100;w.actors.push(p);
  const before=await call('get_resources');
  assert.equal(before.residents,1);
  run(1);assert.equal(p.downCause,'hunger');
  p.down=1;run(1);
  const after=await call('get_resources');
  assert.equal(after.residents,0);
  assert.equal(after.undiscoveredBodies,1);
  assert.equal(after.funeral,null);
  assert.ok(after.recentEvents.some(e=>e.text.includes('Thyme died of hunger')));
  const first=await call('get_events',{category:'people',after:before.clock.lastEventId,limit:1});
  assert.match(first.events[0].text,/Thyme collapsed from hunger/);
  const second=await call('get_events',{category:'people',after:first.nextAfter,limit:1});
  assert.match(second.events[0].text,/Thyme died of hunger/);
  assert.ok(second.nextAfter>first.nextAfter);
  const row=v.dailySummary(w).villagers.find(r=>r.id===p.id);
  assert.equal(row.healthLost,.1);
  assert.equal(row.outcome,'died');
});

test('both days in the journal retain the visitor’s normalized login name',async t=>{
  const {w,url}=await manualValley(t);
  const visitor=await connect(t,url,true);
  const name='  Rene\u0301   Moss  ';
  const login=await visitor.call('login',{name});
  assert.equal(login.villager.name,'René Moss');
  v.setTimeLock(w,false);
  v.setClockMode(w,'local',new Date('2026-03-01T23:59:59Z'),'UTC');
  v.refreshClock(w,new Date('2026-03-02T00:00:00Z'));
  for(const previous of [false,true]){
    const {villagers}=v.dailySummary(w,previous);
    assert.deepEqual(villagers.map(p=>p.name),['René Moss']);
  }
});

test('midnight closes the daily report, keeps departed visitors and resets work without losing survival counts',async t=>{
  const {w,join,run}=await manualValley(t);
  await join('Mica');
  const guest=await join('Thorn');
  const p=v.create(9).actors[1];
  w.actors.push(p);
  p.x=w.houses[0].x;p.load='ore';p.cargo={amount:2,grain:0};
  p.task={job:'deliver',x:p.x,label:'Delivering ore',work:v.workTicks.deliver-1};
  run(1);
  await guest.call('logout');
  const today=v.dailySummary(w);
  const row=today.villagers.find(r=>r.id===p.id);
  assert.equal(row.delivered.iron,2);
  assert.equal(row.completedCycles,1);
  assert.equal(row.estimateErrorSeconds,null);
  assert.equal(today.villagers.find(r=>r.name==='Thorn').outcome,'left');
  v.setTimeLock(w,false);
  v.setClockMode(w,'local',new Date('2026-03-01T23:59:59Z'),'UTC');
  const midnight=new Date('2026-03-02T00:00:00Z');
  v.refreshClock(w,midnight);
  const yesterday=v.dailySummary(w,true);
  const restored=v.restore(JSON.parse(JSON.stringify(w)),midnight);
  assert.deepEqual(v.dailySummary(restored,true),yesterday);
  assert.equal(yesterday.day,1);
  assert.equal(yesterday.villagers.find(r=>r.id===p.id).delivered.iron,2);
  assert.equal(yesterday.villagers.find(r=>r.name==='Thorn').midnightsSurvived,0);
  assert.equal(yesterday.villagers.find(r=>r.name==='Mica').midnightsSurvived,1);
  const fresh=v.dailySummary(w);
  assert.equal(fresh.day,2);
  assert.ok(fresh.villagers.every(r=>r.completedCycles===0&&r.midnightsSurvived===1&&r.delivered.iron===0));
  assert.equal(fresh.villagers.length,2);
});

test('accelerated days roll up once while a locked sky holds the same report open',()=>{
  const w=v.create(42);
  w.tick=16*v.hour/v.step-1;
  v.tick(w);
  assert.equal(v.dailySummary(w,true).day,1);
  assert.equal(v.dailySummary(w).day,2);
  v.setTimeLock(w,true);
  for(let i=0;i<24*v.hour/v.step;i++)v.tick(w);
  assert.equal(v.dailySummary(w,true).day,1);
  assert.equal(v.dailySummary(w).day,2);
});

test('a delayed MCP reader can detect journal rollover without replaying entries',async t=>{
  const {w,join}=await manualValley(t);
  const {call}=await join('Moss');
  const old=(await call('get_events')).nextAfter;
  for(let i=0;i<50;i++)v.leaveVillage(w,v.joinVillage(w,'Guest '+i));
  const latest=await call('get_events',{category:'all',limit:20});
  assert.equal(latest.events.length,20);
  assert.deepEqual((await call('get_events')).events,latest.events.slice(-6));
  const {events,truncated,nextAfter}=await call('get_events',{after:old,limit:3});
  assert.ok(truncated);
  assert.equal(events.length,3);
  assert.equal(nextAfter,old+13);
  const second=await call('get_events',{after:nextAfter});
  assert.equal(second.events[0].id,nextAfter+1);
  assert.equal(second.truncated,undefined);
});

test('MCP reports birthdays, ends the pending order on natural death and allows a fresh visit',{timeout:5000},async t=>{
  const {w,join,run}=await manualValley(t);
  const {a,call}=await join('Birch');
  assert.equal((await call('get_resources')).villager.age,25);
  run(yearTicks);
  assert.equal((await call('get_resources')).villager.age,26);
  const waiting=call('select_duty',{duty:'mine'});
  await until(()=>a.order?.duty==='mine');
  a.age=a.lifespan-1;a.birthday=w.tick+10-a.lifespan*yearTicks;
  run(10);
  const result=await waiting;
  assert.equal(result.outcome,'dead');
  assert.equal(result.completedDuty,undefined);
  assert.equal(result.villager.age,a.lifespan);
  assert.equal(result.villager.cause,'old age');
  assert.equal((await call('get_resources')).villager.state,'dead');
  assert.ok((await call('get_events',{category:'people'})).events.some(e=>/Birch died of old age/.test(e.text)));
  const again=await call('login',{name:'Birch'});
  assert.equal(again.villager.age,25);
  assert.equal(again.villager.duty,'idle');
  assert.deepEqual(again.villager.completedCycles,{});
  assert.ok(w.actors.some(p=>p.agent&&p.id!==a.id));
});

for(const stdio of [false,true])test((stdio?'stdio':'HTTP')+' selects a numbered cottage and can change targets on the same duty',{timeout:7000},async t=>{
  const {w,join,run}=await manualValley(t);
  const {a,client,call}=await join('Wren',stdio);
  const [near,far]=w.houses;
  Object.assign(near,{health:4});
  Object.assign(far,{build:10,health:96});
  a.x=near.x;
  const {tools}=await client.listTools();
  assert.equal(tools.find(t=>t.name==='select_duty').inputSchema.properties.cottage.type,'integer');
  const order=call('select_duty',{duty:'repair',cottage:1});
  await until(()=>a.task?.id===near.id);
  const changed=await call('select_duty',{duty:'repair',cottage:2,wait:false,reason:'Fix the east roof'});
  assert.equal((await order).outcome,'reassigned');
  assert.equal(changed.assignment.cottage,2);
  assert.equal(changed.assignment.x,far.x);
  assert.equal(changed.assignment.claim.site,'cottage 2');
  assert.equal(a.task.id,far.id);
  const eta=changed.assignment.estimatedSeconds;
  const repeat=call('select_duty',{duty:'repair',cottage:2,reason:'Finish the east roof'});
  await until(()=>a.order?.reason==='Finish the east roof');
  const plan=(await call('list_duties')).duties.find(d=>d.id==='repair');
  assert.equal(plan.cottage,2);
  assert.equal(plan.estimatedSeconds,eta);
  assert.equal(plan.context.sites[0].worker,undefined);
  assert.equal(plan.context.sites[1].worker,'Wren');
  run(eta/v.step);
  const done=await repeat;
  assert.equal(done.cottage,2);
  assert.equal(done.completedDuty,'repair');
  assert.equal(done.assignment.cottage,undefined);
  assert.equal(far.health,100);
  assert.equal(near.health,4);
  assert.equal(a.completedCycles.repair,1);
  assert.equal((await call('select_duty',{duty:'repair',wait:false})).assignment.x,near.x);
});

for(const stdio of [false,true])test((stdio?'stdio':'HTTP')+' honors a preferred cottage for supper and sleep and reports the actual destination',{timeout:7000},async t=>{
  const {w,join,run}=await manualValley(t);
  const {a,call,client}=await join('Rowan',stdio);
  const [west,east]=w.houses;
  Object.assign(east,{build:10,health:76});
  a.x=west.x;
  const select=(await client.listTools()).tools.find(t=>t.name==='select_duty');
  assert.match(select.inputSchema.properties.cottage.description,/sleep and eat_supper/);
  const list=async id=>(await call('list_duties')).duties.find(d=>d.id===id);
  assert.deepEqual((await list('sleep')).context.sites,[{cottage:1,x:west.x},{cottage:2,x:east.x}]);
  for(const [duty,cottage,home] of [['eat_supper',2,east],['sleep',1,west]]){
    const auto=await list(duty);
    const {orderId,assignment}=await call('select_duty',{duty,cottage,wait:false});
    assert.equal(assignment.cottage,cottage);
    assert.equal(assignment.x,home.x);
    assert.ok(assignment.estimatedSeconds>auto.estimatedSeconds);
    const plan=await list(duty);
    assert.equal(plan.x,home.x);
    assert.equal(plan.estimatedSeconds,assignment.estimatedSeconds);
    const resumed=call('select_duty',{continueOrder:orderId});
    await until(()=>a.order?.clientWaiting);
    for(let i=0;i<plan.estimatedSeconds/v.step&&a.order;i++)run(1);
    assert.ok(!a.order&&a.inside&&Math.abs(a.x-home.x)<=3);
    const done=await resumed;
    assert.equal(done.completedDuty,duty);
    assert.equal(done.cottage,cottage);
  }
  for(const duty of ['eat_supper','sleep']){
    const {assignment}=await call('select_duty',{duty,cottage:3,wait:false});
    assert.equal(assignment.x,west.x);
    assert.equal(assignment.cottage,1);
  }
});

for(const stdio of [false,true])test((stdio?'stdio':'HTTP')+' starts one queued duty at the handoff, announces its reason and reports both cottages',{timeout:7000},async t=>{
  const {w,join,run,snapshot}=await manualValley(t);
  const {a,client,call}=await join('Misty',stdio),peer=await join('Pine');
  const messages=completionMessages(client);
  const [first,second]=w.houses;
  Object.assign(a,{x:first.x,hunger:64,rest:1100});
  const next={duty:'sleep',cottage:2,reason:'Rest near the mine'};
  const initial=await call('select_duty',{duty:'eat_supper',cottage:2,next,wait:false});
  assert.equal(initial.villager.cottage,undefined);
  assert.equal(initial.assignment.cottage,1);
  assert.deepEqual(initial.queued,next);
  await call('select_duty',{duty:'eat_supper',cottage:2,next:{duty:'auto'},wait:false},true);
  assert.deepEqual((await call('get_resources')).queued,next);
  run(1);
  assert.equal((await call('get_resources')).villager.cottage,1);
  assert.ok(!JSON.stringify(snapshot()).includes(next.reason));
  assert.equal((await peer.call('get_resources')).recentAlerts,undefined);
  second.build=10; // The preference becomes usable before the second order starts.
  const pending=call('select_duty',{continueOrder:initial.orderId});
  await until(()=>a.order?.clientWaiting);
  run(v.workTicks.eat-1);
  const meal=await pending;
  assert.equal(meal.completedDuty,'eat_supper');
  assert.equal(meal.cottage,1);
  assert.equal(meal.villager.cottage,1);
  assert.equal(meal.assignment.id,'sleep');
  assert.equal(meal.assignment.cottage,2);
  assert.ok(meal.nextOrderId>initial.orderId);
  assert.equal(meal.queued,undefined);
  assert.equal(a.order.reason,next.reason);
  assert.equal(a.order.estimate,meal.assignment.estimatedSeconds);
  assert.equal(a.order.elapsedMs,0);
  const status=await call('get_resources');
  assert.equal(status.orderId,meal.nextOrderId);
  assert.deepEqual((await peer.call('get_resources')).recentAlerts,[
    {type:'duty_reason',name:a.kind,...next,tick:w.tick}
  ]);
  run(1);
  assert.ok(a.move&&a.x>first.x&&!a.inside);
  assert.equal((await call('get_resources')).villager.cottage,undefined);
  assert.equal(a.dutyTicks,w.tick);
  while(a.order&&w.tick<900)run(1);
  const bed=await call('select_duty',{continueOrder:meal.nextOrderId});
  assert.equal(bed.completedDuty,'sleep');
  assert.equal(bed.cottage,2);
  assert.equal(bed.villager.cottage,2);
  assert.deepEqual(bed.villager.completedCycles,{eat_supper:1,sleep:1});
  const old=await call('select_duty',{continueOrder:meal.orderId,next});
  assert.equal(old.cottage,1);
  assert.equal(old.villager.cottage,2);
  assert.equal(old.nextOrderId,meal.nextOrderId);
  assert.ok(old.nextSkipped);
  assertNoOrder(old);
  await until(()=>messages.length===1);
  assert.equal(messages[0].data.orderId,meal.nextOrderId);
  assert.equal(messages[0].data.cottage,2);
});

test('continueOrder can add a follow-up after a message and keeps it across an interruption',async t=>{
  const {w,join,run}=await manualValley(t);
  const {a,call}=await join('Fen'),peer=await join('Flint');
  const [first,second]=w.houses;
  second.build=10;a.x=first.x;a.rest=1000;
  const wait=call('select_duty',{duty:'sleep',cottage:2});
  await until(()=>a.order?.clientWaiting);
  run(12);
  await peer.call('say',{message:'Eat when you get back.'});
  const early=await wait;
  assert.equal(early.outcome,'in_progress');
  const next={duty:'eat_supper',cottage:2};
  const waiting=call('select_duty',{continueOrder:early.orderId,next});
  await until(()=>a.order?.clientWaiting);
  second.health=5;
  run(1);
  const changed=await waiting;
  assert.equal(changed.outcome,'interrupted');
  assert.equal(changed.assignment.cottage,1);
  assert.equal(changed.assignment.x,first.x);
  assert.deepEqual(changed.queued,next);
  const resumed=call('select_duty',{continueOrder:early.orderId,next});
  await until(()=>a.order?.clientWaiting);
  for(let i=0;i<600&&a.order?.duty==='sleep';i++)run(1);
  const done=await resumed;
  assert.equal(done.cottage,1);
  assert.equal(done.assignment.cottage,1);
  assert.equal(done.assignment.id,'eat_supper');
  assert.ok(!a.stayAsleep);
  run(v.workTicks.eat);
  const meal=await call('select_duty',{continueOrder:done.nextOrderId});
  assert.equal(meal.cottage,1);
  assert.equal(meal.villager.cottage,1);
  assert.deepEqual(a.completedCycles,{sleep:1,eat_supper:1});
});

test('enqueue preserves the pending wait, rejects overflow and runs identical cycles once each in one batch',async t=>{
  const {w,join,run}=await manualValley(t);
  const {a,call,client}=await join('Broom');
  const messages=completionMessages(client);
  a.x=w.houses[0].x;
  const food=w.food,job={duty:'eat_supper'};
  await call('select_duty',{...job,enqueue:true},true);
  const waiting=call('select_duty',job);
  await until(()=>a.order?.clientWaiting);
  const first=a.order;
  run(1);
  const queued=await call('select_duty',{...job,enqueue:true});
  assert.deepEqual(queued.queued,job);
  assert.deepEqual((await call('select_duty',{...job,enqueue:true,wait:false})).queued,job);
  for(const args of [{duty:'sleep',enqueue:true},{...job,next:{duty:'sleep'}},{...job,enqueue:true,next:job}])
    await call('select_duty',args,true);
  assert.equal(a.order,first);
  assert.ok(first.clientWaiting);
  run(v.workTicks.eat*2-1);
  assert.equal(a.order,undefined);
  const done=await waiting;
  assert.equal(done.clock.tick,v.workTicks.eat);
  assert.equal(done.orderId,queued.orderId);
  assert.equal(done.assignment.id,job.duty);
  assert.ok(done.nextOrderId>done.orderId);
  const second=await call('select_duty',{continueOrder:done.nextOrderId});
  assert.equal(second.completedDuty,job.duty);
  assert.equal(w.food,food-2);
  assert.equal(a.dutyTicks,v.workTicks.eat*2);
  await until(()=>messages.length===1);
  assert.equal(messages[0].data.orderId,done.nextOrderId);
});

test('fully rested sleep can precede or follow a cycle without earning duplicate credit',async t=>{
  const {w,join,run}=await manualValley(t);
  const {a,call}=await join('Beryl');
  a.x=w.houses[0].x;a.rest=v.restMax-100;
  const nap={duty:'sleep',cottage:1};
  const first=await call('select_duty',{...nap,next:nap,wait:false});
  run(60);
  const result=await call('select_duty',{continueOrder:first.orderId});
  assert.equal(result.completedDuty,'sleep');
  const repeated=await call('select_duty',{continueOrder:result.nextOrderId});
  assert.equal(repeated.completedDuty,'sleep');
  assert.equal(repeated.cottage,1);
  assertNoOrder(repeated);
  assert.equal(a.completedCycles.sleep,1);
  const fresh=await call('select_duty',{...nap,next:{duty:'eat_supper'}});
  assert.equal(fresh.completedDuty,'sleep');
  assert.equal(fresh.cottage,1);
  assert.equal(fresh.assignment.id,'eat_supper');
  assert.equal(fresh.nextOrderId,(await call('get_resources')).orderId);
  run(v.workTicks.eat);
  assert.deepEqual(a.completedCycles,{sleep:1,eat_supper:1});
});

test('a queued interception checks the monster when it starts and never falls back to a patrol',async t=>{
  const {w,join,run}=await manualValley(t);
  const {a,call,client}=await join('Reed');
  a.x=w.houses[0].x;
  const next={duty:'guard',monsterId:999};
  const first=await call('select_duty',{duty:'eat_supper',next,wait:false});
  assert.deepEqual(first.queued,next);
  run(v.workTicks.eat);
  const meal=await call('select_duty',{continueOrder:first.orderId});
  assert.equal(meal.completedDuty,'eat_supper');
  assert.match(meal.nextFailure,/Monster 999/);
  const loss=failedDuty(await client.callTool({name:'select_duty',arguments:{continueOrder:meal.nextOrderId}}),'guard');
  assert.equal(loss.reason,meal.nextFailure);
  assert.equal(loss.monsterId,999);
  assertNoOrder(loss);
});

test('an unavailable queued job fails with its own ID and never reserves a site in advance',async t=>{
  const {w,join,run}=await manualValley(t);
  const {a,call,client}=await join('Beechnut'),peer=await join('Ash');
  const messages=completionMessages(client);
  a.x=w.houses[0].x;
  const next={duty:'build',cottage:2};
  const first=await call('select_duty',{duty:'eat_supper',next,wait:false});
  assert.deepEqual((await call('get_resources')).claims,[]);
  await peer.call('select_duty',{...next,wait:false});
  run(v.workTicks.eat);
  const meal=await call('select_duty',{continueOrder:first.orderId});
  assert.equal(meal.completedDuty,'eat_supper');
  assert.match(meal.nextFailure,/claimed by Ash/);
  assertNoOrder(meal);
  const loss=failedDuty(await client.callTool({name:'select_duty',arguments:{continueOrder:meal.nextOrderId}}),'build');
  assert.equal(loss.reason,meal.nextFailure);
  assert.equal(loss.cottage,2);
  assert.equal(loss.conflict.owner,'Ash');
  assert.equal((await call('get_resources')).lastFailure.reason,loss.reason);
  await until(()=>messages.length===2);
  assert.deepEqual(messages.map(m=>m.data.orderId),[meal.orderId,meal.nextOrderId]);
  assert.equal(messages[0].data.nextOrderId,meal.nextOrderId);
  assert.equal(messages[1].data.outcome,'failed');
  assert.equal(messages[1].data.reason,loss.reason);
});

test('a queued duty survives reconnect and starts after a delivery without an idle tick',async t=>{
  const {w,join,run,url,snapshot}=await manualValley(t);
  const first=await join('Wolf');
  const next={duty:'mine',reason:'Fetch iron'};
  const order=await first.call('select_duty',{duty:'harvest',next,wait:false});
  run(28);
  assert.ok(first.a.cargo);
  await first.client.close();
  await until(()=>reconnecting(snapshot));
  const back=await connect(t,url);
  const resumed=await back.call('login',{name:'Wolf'});
  assert.equal(resumed.orderId,order.orderId);
  assert.deepEqual(resumed.queued,next);
  while(first.a.cargo&&w.tick<300)run(1);
  assert.equal(first.a.order.duty,'mine');
  assert.equal(first.a.order.reason,next.reason);
  assert.equal(first.a.delivered.food,1);
  const delivered=await back.call('select_duty',{continueOrder:order.orderId});
  assert.equal(delivered.completedDuty,'harvest');
  assert.equal(delivered.nextOrderId,(await back.call('get_resources')).orderId);
  assert.ok(!delivered.queued);
});

test('invalid queued choices leave work intact and failures or reassignment discard the follow-up',async t=>{
  const {w,join,run}=await manualValley(t);
  const {a,call,client}=await join('Holly');
  a.x=w.houses[0].x;
  const job={duty:'eat_supper',wait:false},next={duty:'sleep'};
  const first=await call('select_duty',{...job,next});
  const current=a.order;
  for(const invalid of [{},{duty:'bogus'},{...next,enqueue:true},{...next,wait:false},{...next,next},
    {...next,monsterId:8},{...next,cottage:0},{...next,reason:' '},{duty:'mine',cottage:1},{duty:'guard',monsterId:1,cottage:1}]){
    await call('select_duty',{duty:'mine',next:invalid,wait:false},true);
    await call('select_duty',{continueOrder:first.orderId,next:invalid},true);
  }
  assert.equal(a.order,current);
  assert.deepEqual((await call('get_resources')).queued,next);
  w.food=0;
  run(1);
  const failed=failedDuty(await client.callTool({name:'select_duty',arguments:{continueOrder:first.orderId}}),'eat_supper');
  assert.match(failed.reason,/empty/);
  assert.equal(failed.queued,undefined);
  w.food=10;
  const second=await call('select_duty',{...job,next});
  const replacement=await call('select_duty',{duty:'auto',wait:false});
  assert.equal(replacement.queued,undefined);
  const prior=await call('select_duty',{continueOrder:second.orderId,next});
  assert.equal(prior.outcome,'reassigned');
  assert.ok(prior.nextSkipped);
  run(300);
  assert.deepEqual(a.completedCycles,{auto:1});
});

test('incompatible cottage requests leave the pending job intact',async t=>{
  const {w,join}=await manualValley(t);
  const {a,client,call}=await join('Briar');
  const order=call('select_duty',{duty:'build',cottage:3});
  await until(()=>a.order?.duty==='build');
  const task=a.task;
  assert.equal(task.id,w.houses[2].id);
  for(const [duty,cottage,reason] of [
    ['mine',1,/does not accept/],['repair',1,/no repairs/],['fight_fire',1,/not on fire/],
    ['repair',2,/under construction/],['build',1,/already standing/],
    ['rebuild',99,/no cottage 99/]
  ]){
    const reply=await client.callTool({name:'select_duty',arguments:{duty,cottage}});
    assert.ok(reply.isError);
    const data=JSON.parse(reply.content[0].text);
    assert.match(data.reason,reason);
    assert.equal(data.assignment.cottage,3);
    assert.equal(a.task,task);
  }
  for(const cottage of ['1',0,1.5])await call('select_duty',{duty:'build',cottage},true);
  assert.equal(a.task,task);
  const automatic=await call('select_duty',{duty:'build',wait:false});
  assert.equal(automatic.assignment.claim.site,'cottage 2');
  assert.equal((await order).outcome,'reassigned');
});

for(const pinned of [false,true])test('a '+(pinned?'numbered':'default')+' repair reports a fire at its site before other cottages’ shortages',async t=>{
  const {w,join,run}=await manualValley(t);
  const {a,client,call}=await join('Wren');
  const [site,other]=w.houses;
  site.health=75;other.build=10;w.mine.ore=1;a.x=site.x;
  const request={duty:'repair',...(pinned?{cottage:1}:{})};
  const order=client.callTool({name:'select_duty',arguments:request});
  await until(()=>a.task?.id===site.id);
  run(2);
  assert.ok(site.ironPaid);
  assert.equal(w.mine.ore,0);
  other.health=88;
  Object.assign(site,{fire:60,fireAge:0,spread:true});
  run(1);
  const result=failedDuty(await order,'repair');
  assert.equal(result.reason,'Cottage 1 caught fire.');
  assert.equal(result.clock.tick,3);
  run(5);
  assert.equal(a.failedDuty.reason,result.reason);
  assert.equal(a.order,undefined);
  delete site.fire;
  await call('select_duty',{...request,wait:false});
  run(305);
  assert.equal(site.health,100);
  assert.equal(other.health,88);
  assert.equal(a.completedCycles.repair,1);
});

test('numbered rebuilds check only their own costs and carry the number into a background result',async t=>{
  const {w,join,run}=await manualValley(t);
  const {a,client,call}=await join('Elder');
  const [first,second]=w.houses;
  Object.assign(first,{build:9,burnedAt:0,health:90,ironPaid:true});
  Object.assign(second,{build:9,burnedAt:0,health:90});
  w.wood=1;w.mine.ore=0;a.x=second.x;
  const stopped=failedDuty(await client.callTool({name:'select_duty',arguments:{duty:'rebuild',cottage:2}}),'rebuild');
  assert.equal(stopped.cottage,2);
  assert.match(stopped.reason,/cottage 2.*iron/);
  assert.equal((await call('get_resources')).lastFailure.cottage,2);
  const messages=completionMessages(client);
  w.mine.ore=1;
  await call('select_duty',{duty:'rebuild',cottage:2,wait:false});
  run(26);
  await until(()=>messages.length);
  assert.equal(messages[0].data.cottage,2);
  assert.equal(messages[0].data.completedDuty,'rebuild');
  assert.equal(first.build,9);
  assert.equal(second.build,10);
});

test('two visitors cannot double-book a specific repair or switch to an unrequested site',async t=>{
  const {w,join,run}=await manualValley(t);
  const first=await join('Sable'),second=await join('Kit');
  const [home,other]=w.houses;
  home.health=98;Object.assign(other,{build:10,health:20});
  first.a.x=home.x;
  await first.call('select_duty',{duty:'repair',cottage:1,wait:false});
  const stopped=failedDuty(await second.client.callTool({name:'select_duty',arguments:{duty:'repair',cottage:1}}),'repair');
  assert.equal(stopped.cottage,1);
  assert.equal(stopped.clock.tick,0);
  assert.equal(stopped.conflict.owner,'Sable');
  assert.equal(stopped.conflict.site,'cottage 1');
  assert.match(stopped.reason,/cottage 1.*Sable/i);
  assert.equal(second.a.order,undefined);
  run(21);
  assert.equal(second.a.completedCycles.repair,undefined);
  assert.equal(other.health,20);
});

test('a numbered firefighting order stays at the chosen cottage for both buckets',async t=>{
  const {w,join,run}=await manualValley(t);
  const {a,call}=await join('Linn');
  const [first,second]=w.houses;
  a.x=first.x;
  for(const h of [first,second])Object.assign(h,{build:10,health:100,fire:60,fireAge:0,spread:true});
  const fires=(await call('list_duties')).duties.find(d=>d.id==='fight_fire').context.fires;
  assert.deepEqual(fires.map(f=>f.cottage),[1,2]);
  const order=call('select_duty',{duty:'fight_fire',cottage:2});
  await until(()=>a.order?.duty==='fight_fire');
  run(1);
  assert.equal(a.order.fireTarget,second.id);
  assert.equal((await call('get_resources')).assignment.cottage,2);
  for(let i=0;i<245&&second.fire;i++)run(1);
  assert.equal((await order).completedDuty,'fight_fire');
  assert.ok(!second.fire);
  assert.equal(first.fire,60);
});

function collectNotices(client){
  const notices=[];
  client.setNotificationHandler(LoggingMessageNotificationSchema,({params})=>notices.push(params));
  return notices;
}
const notices=(messages,level)=>messages.filter(m=>m.logger==='glenmoss.alert'&&m.level===level).flatMap(m=>m.data.alerts);
const warnings=messages=>notices(messages,'warning');

test('a lightning fire in the canopy reports the tree and its bucket count to visitors',{timeout:5000},async t=>{
  const {w,join,run}=await manualValley(t);
  const {client,call}=await join('Bracken');
  const messages=collectNotices(client);
  w.tick=9;w.weather='Storm';w.seed=1978;
  run(1);
  const tree=w.trees.find(tree=>tree.fire);
  assert.ok(tree);
  const alarm={type:'fire',tree:tree.type,x:tree.x,bucketsRemaining:1,tick:10};
  assert.deepEqual((await call('get_resources')).alerts,[alarm]);
  await until(()=>warnings(messages).length>0);
  assert.deepEqual(warnings(messages),[alarm]);
});

test('a warning interrupts outdoor work ten seconds early and even a late visitor sees the funnel form',{timeout:5000},async t=>{
  const {w,join,run}=await manualValley(t);
  const {client,call,a}=await join('Mallow');
  const messages=collectNotices(client);
  const pending=call('select_duty',{duty:'guard'});
  await until(()=>a.order?.clientWaiting);
  w.tick=9;w.forecast=10;w.nextRoofStrike=w.nextFire=1000;w.seed=weatherSeeds.eastbound;
  run(1);
  const result=await pending;
  assert.equal(result.outcome,'interrupted');
  assert.equal(result.assignment.id,'guard');
  assert.equal(result.clock.weather,'Hailstorm');
  assert.deepEqual(result.alerts,[{type:'tornado_warning',direction:'east',tick:10,secondsUntilTornado:10}]);
  assert.ok(a.sprinting);
  assert.ok(a.rest>v.restMax*.75);
  const sleep=(await call('list_duties')).duties.find(d=>d.id==='sleep');
  assert.equal(sleep.state,'ready');
  const shelter=call('select_duty',{duty:'sleep'});
  await until(()=>a.order?.duty==='sleep');
  run(1);
  assert.ok(a.sprinting&&a.order.clientWaiting);
  run(39);
  const done=await shelter;
  assert.equal(done.completedDuty,'sleep');
  assert.equal(done.villager.sleeping,true);
  assert.ok(a.inside&&!w.tornado);
  assert.equal((await call('get_resources')).alerts[0].secondsUntilTornado,6);
  w.speed=2;
  assert.equal((await call('get_resources')).alerts[0].secondsUntilTornado,3);
  const late=await join('Flint');
  const lateMessages=collectNotices(late.client);
  const reading=await late.call('get_resources');
  assert.equal(reading.alerts[0].type,'tornado_warning');
  assert.equal(reading.alerts[0].secondsUntilTornado,3);
  run(59);
  assert.ok(!w.tornado);
  run(1);
  const active={type:'tornado',x:-v.entry,direction:'east',tick:110};
  await until(()=>warnings(messages).length>=2&&warnings(lateMessages).length>0);
  assert.deepEqual(warnings(messages),[...result.alerts,active]);
  assert.deepEqual(warnings(lateMessages),[active]);
  const formed=await call('get_resources');
  assert.deepEqual(formed.alerts,[active]);
  assert.equal(formed.recentAlerts,undefined);
  assert.equal(formed.clock.weather,'Tornado');
});

test('an underground visitor gets advance notice and an all-clear if the warning is cancelled',{timeout:5000},async t=>{
  const {w,join,run}=await manualValley(t);
  const {a,call,client}=await join('Reed');
  const messages=collectNotices(client);
  a.x=v.pitX;
  const digging=call('select_duty',{duty:'mine'});
  await until(()=>a.order?.clientWaiting);
  run(9);
  assert.ok(a.depth>0);
  w.forecast=10;w.seed=weatherSeeds.westbound;
  run(1);
  const warned=await digging;
  assert.equal(warned.outcome,'in_progress');
  assert.match(warned.reason,/Tornado warning.*west.*10s/);
  v.setSeasonMode(w,'north',new Date(2026,0,1));
  run(1);
  const ended=await call('get_resources');
  assert.deepEqual(ended.recentAlerts,[{type:'tornado_warning_cancelled',tick:11}]);
  assert.equal(ended.alerts,undefined);
  await until(()=>notices(messages,'info').some(e=>e.type==='tornado_warning_cancelled'));
});

test('a tornado interrupts a surface patrol, then the same order resumes once the funnel passes',{timeout:5000},async t=>{
  const {w,join,run}=await manualValley(t);
  const {call,a}=await join('Robin');
  const pending=call('select_duty',{duty:'guard',reason:'Watch the bridge'});
  await until(()=>a.order?.clientWaiting);
  const assignment=a.order;
  w.weather='Storm';w.severe=true;w.nextRoofStrike=1000;
  w.tornado={id:w.next++,start:w.tick,dir:1,duration:216,peak:82};
  run(1);
  const alert=await pending;
  assert.equal(alert.outcome,'interrupted');
  assert.match(alert.reason,/cover.*tornado/);
  assert.equal(alert.assignment.id,'guard');
  assert.ok(alert.alerts.some(b=>b.type==='tornado'));
  assert.ok(a.sprinting);
  run(107);
  assert.ok(a.inside&&a.fear&&a.life===10);
  assert.equal(a.dutyTicks,0);
  assert.equal((await call('list_duties')).duties.find(d=>d.id==='guard').state,'waiting');
  run(12);
  assert.ok(!a.inside&&!a.fear&&a.dutyTicks>0);
  assert.equal(a.order,assignment);
  assert.equal(a.order.reason,'Watch the bridge');
  run(230);
  assert.equal(a.completedCycles.guard,1);
});

test('a moving tornado warns an underground visitor, reports a lost cottage and wakes a wait when it lifts',{timeout:5000},async t=>{
  const {w,join,run}=await manualValley(t);
  const {client,call,a}=await join('Linden');
  const messages=collectNotices(client);
  a.x=v.pitX;
  const order=call('select_duty',{duty:'mine'});
  await until(()=>a.order?.clientWaiting);
  run(2);
  assert.ok(a.depth>0);
  const start=w.tick;
  w.weather='Storm';w.severe=true;w.nextRoofStrike=1000;
  w.tornado={id:w.next++,start:w.tick,dir:1,duration:216,peak:110};
  run(1);
  const warned=await order;
  assert.equal(warned.outcome,'in_progress');
  assert.equal(warned.assignment.id,'mine');
  assert.equal(warned.clock.weather,'Tornado');
  assert.match(warned.reason,/tornado.*east/);
  assert.deepEqual(warned.alerts,[{type:'tornado',tick:start+1,x:-675,direction:'east'}]);
  run(107);
  const impact=await call('get_resources');
  assert.ok(impact.alerts.some(alert=>alert.type==='cottage_destroyed'&&alert.cottage===1));
  assert.equal(impact.alerts.find(alert=>alert.type==='tornado').x,-140);
  run(100);
  await call('get_resources');
  run(8);
  const clear=await call('get_resources');
  assert.equal(clear.clock.weather,'Hailstorm');
  assert.deepEqual(clear.recentAlerts,[{type:'tornado_lifted',tick:start+216}]);
  assert.equal((await call('get_resources')).recentAlerts,undefined);
  await until(()=>notices(messages,'info').some(e=>e.type==='tornado_lifted'));
  assert.deepEqual(warnings(messages).filter(e=>e.type==='tornado').map(e=>e.tick-start),[1,101,201]);
});

test('say requires a living visitor and accepts only a public line from its own session',async t=>{
  const {w,url,run}=await manualValley(t);
  const {call}=await connect(t,url);
  await call('say',{message:'Before login'},true);
  await call('login',{name:'Kit'});
  const a=w.actors[0];
  for(const message of [undefined,42,' ','x'.repeat(121),'two\nlines','a\u202eb','a\u0000b'])
    await call('say',{message},true);
  await call('say',{message:'Hello',name:'Another visitor'},true);
  assert.equal(a.speech,undefined);
  const message='x'.repeat(120);
  assert.deepEqual(await call('say',{message}),{sent:true,recipients:0,tick:0});
  assert.equal(a.speech,message);
  assert.equal(a.order,undefined);
  Object.assign(a,{travel:undefined,down:1,life:0});
  run(1);
  assert.ok(a.dead);
  await call('say',{message:'After death'},true);
});

test('say reaches peers across transports while paused, with no replay or self echo',{timeout:6000},async t=>{
  const {w,join}=await manualValley(t);
  const sender=await join('Kit'),listener=await join('Vale',true),quiet=await join('Fern');
  const own=collectNotices(sender.client),messages=collectNotices(listener.client);
  await listener.call('select_duty',{duty:'mine',wait:false});
  w.paused=true;
  const {orderId}=await listener.call('get_resources');
  const waiting=listener.call('select_duty',{continueOrder:orderId});
  await until(()=>listener.a.order?.clientWaiting);
  const message='Is anyone near cottage 2?';
  const sent=await sender.call('say',{message:'  '+message+'  '});
  assert.deepEqual(sent,{sent:true,recipients:2,tick:0});
  const first={type:'say',name:'Kit',message,tick:0};
  const reply=await waiting;
  assert.deepEqual(reply.recentAlerts,[first]);
  assert.equal(reply.alerts,undefined);
  assert.ok(reply.clock.paused);
  assert.equal((await listener.call('get_resources')).recentAlerts,undefined);
  assert.equal((await sender.call('get_resources')).recentAlerts,undefined);
  const answer={type:'say',name:'Vale',message:'I am!',tick:0};
  await listener.call('say',{message:answer.message});
  await until(()=>notices(own,'info').length&&notices(messages,'info').length);
  assert.deepEqual(notices(own,'info'),[answer]);
  assert.deepEqual(notices(messages,'info'),[first]);
  assert.deepEqual(warnings(messages),[]);
  assert.deepEqual((await quiet.call('get_resources')).recentAlerts,[first,answer]);
  assert.equal((await quiet.call('list_duties')).recentAlerts,undefined);
  const late=await join('Olive');
  assert.equal((await late.call('get_resources')).recentAlerts,undefined);
  await sender.call('logout');
  assert.equal(sender.a.speech,undefined);
  await sender.call('say',{message:'After logout'},true);
});

test('say returns the listener’s duty call early and preserves both jobs and claims',{timeout:6000},async t=>{
  const {w,join,run}=await manualValley(t);
  const sender=await join('Kit'),peer=await join('Fern',true);
  const messages=collectNotices(peer.client);
  w.houses[0].health=98;
  const reason='Fix the roof before dark.';
  const repair=sender.call('select_duty',{duty:'repair',cottage:1,reason});
  await until(()=>sender.a.order?.reason===reason);
  assert.equal((await peer.call('get_resources')).recentAlerts[0].reason,reason);
  const work=peer.call('select_duty',{duty:'harvest'});
  await until(()=>peer.a.order?.duty==='harvest');
  run(5);
  const {order,task}=sender.a,claim=v.workClaim(w,sender.a);
  const crop=peer.a.task,harvest=peer.a.order,plot=v.workClaim(w,peer.a);
  const message='How much wheat did we get?';
  await sender.call('say',{message});
  const result=await work;
  assert.equal(result.outcome,'in_progress');
  assert.equal(result.requestedDuty,'harvest');
  assert.equal(result.clock.tick,5);
  assert.match(result.reason,/Kit.*message/);
  assert.deepEqual(result.recentAlerts,[{type:'say',name:'Kit',message,tick:5}]);
  assert.equal(peer.a.order,harvest);
  assert.equal(peer.a.task,crop);
  assert.deepEqual(v.workClaim(w,peer.a),plot);
  assert.equal(sender.a.order,order);
  assert.equal(sender.a.task,task);
  assert.deepEqual(v.workClaim(w,sender.a),claim);
  assert.equal(order.reason,reason);
  assert.equal(sender.a.speech,message);
  run(200);
  assert.equal((await repair).completedDuty,'repair');
  await until(()=>messages.some(m=>m.logger==='glenmoss.duty'));
  assert.deepEqual(messages.filter(m=>m.logger==='glenmoss.duty').map(m=>m.data.completedDuty),['harvest']);
  assert.equal(peer.a.completedCycles.harvest,1);
  assert.equal((await peer.call('get_resources')).recentAlerts,undefined);
  assert.equal(sender.a.speech,message);
  assert.equal(sender.a.order,undefined);
});

test('each chat line gets 30 real seconds while paused and preserves the duty reason',async t=>{
  const {w,join}=await manualValley(t);
  const {a,call}=await join('Kit');
  const peer=await join('Fern'),messages=collectNotices(peer.client);
  w.paused=true;w.speed=10;
  await call('select_duty',{duty:'mine',reason:'Need iron',wait:false});
  t.mock.timers.enable({apis:['setTimeout']});
  await call('say',{message:'Heading down.'});
  t.mock.timers.tick(7000);
  assert.equal(a.speech,'Heading down.');
  await call('say',{message:'Meet me by the bridge.'});
  t.mock.timers.tick(29999);
  assert.equal(a.speech,'Meet me by the bridge.');
  t.mock.timers.tick(1);
  assert.equal(a.speech,undefined);
  assert.equal(a.order.reason,'Need iron');
  assert.equal(w.tick,0);
  t.mock.timers.reset();
  const expected=[
    {type:'duty_reason',name:'Kit',duty:'mine',reason:'Need iron',tick:0},
    {type:'say',name:'Kit',message:'Heading down.',tick:0},
    {type:'say',name:'Kit',message:'Meet me by the bridge.',tick:0}
  ];
  await until(()=>notices(messages,'info').length===expected.length);
  assert.deepEqual(notices(messages,'info'),expected);
  assert.deepEqual((await peer.call('get_resources')).recentAlerts,expected);
  assert.equal((await peer.call('get_resources')).recentAlerts,undefined);
});

test('a public duty reason wakes another visitor immediately while paused and lets work continue',{timeout:6500},async t=>{
  const {w,join,run}=await manualValley(t);
  const sender=await join('Kit'),listener=await join('Fern',true),busy=await join('Vale');
  const own=collectNotices(sender.client),messages=collectNotices(listener.client);
  await listener.call('select_duty',{duty:'mine',wait:false});
  w.paused=true;w.houses[0].health=99;
  const work=busy.client.callTool({name:'select_duty',arguments:{duty:'harvest'}},undefined,{onprogress:()=>{}});
  await until(()=>busy.a.order?.duty==='harvest');
  const {orderId}=await listener.call('get_resources');
  const waiting=listener.call('select_duty',{continueOrder:orderId});
  await until(()=>listener.a.order?.clientWaiting);
  const reason='The west roof needs a patch.';
  const repair=sender.call('select_duty',{duty:'repair',cottage:1,reason});
  await until(()=>sender.a.order?.reason===reason);
  const notice={type:'duty_reason',name:'Kit',duty:'repair',cottage:1,reason,tick:w.tick};
  const update=await waiting;
  assert.ok(update.clock.paused);
  assert.deepEqual(update.recentAlerts,[notice]);
  assert.equal(update.alerts,undefined);
  assert.equal((await listener.call('list_duties')).recentAlerts,undefined);
  assert.equal((await sender.call('get_resources')).villager.reason,reason);
  const early=JSON.parse((await work).content[0].text);
  assert.equal(early.outcome,'in_progress');
  assert.match(early.reason,/Kit.*duty reason/);
  assert.equal(early.clock.paused,true);
  assert.deepEqual(early.recentAlerts,[notice]);
  assert.equal(early.villager.duty,'harvest');
  assert.equal(busy.a.order.progressRequested,true);
  assert.equal(busy.a.order.clientWaiting,false);
  assert.equal(busy.a.order.waitReason,early.reason);
  w.paused=false;
  run(200);
  assert.equal(busy.a.completedCycles.harvest,1);
  assert.equal((await busy.call('get_resources')).recentAlerts,undefined);
  assert.equal((await repair).completedDuty,'repair');
  await until(()=>notices(messages,'info').length>0);
  assert.deepEqual(notices(messages,'info'),[notice]);
  assert.deepEqual(warnings(messages),[]);
  assert.deepEqual(notices(own,'info'),[]);
});

test('the viewer tracks progress requests on the same order through early replies and retries',{timeout:5000},async t=>{
  const {join,run}=await manualValley(t);
  const sender=await join('Fern'),peer=await join('Kit');
  const select=wait=>peer.client.callTool({name:'select_duty',arguments:{duty:'harvest',wait}},
    undefined,{onprogress:()=>{}});
  await select(false);
  const {order}=peer.a;
  assert.equal(order.progressRequested,false);
  assert.equal(order.clientWaiting,false);
  assert.match(order.waitReason,/wait:false/);
  const progress=select(true);
  await until(()=>order.progressRequested);
  assert.equal(order.clientWaiting,true);
  assert.equal(order.waitReason,undefined);
  await sender.call('say',{message:'How is the harvest?'});
  assert.equal(JSON.parse((await progress).content[0].text).outcome,'in_progress');
  assert.equal(order.progressRequested,true);
  assert.equal(order.clientWaiting,false);
  assert.equal(order.waitReason,'Fern sent a message.');
  run(4);
  assert.equal(peer.a.dutyTicks,4);
  // A later notice cannot change why the original call returned.
  await sender.call('select_duty',{duty:'mine',reason:'Collect iron',wait:false});
  await peer.call('get_resources');
  assert.equal(order.waitReason,'Fern sent a message.');
  const retry=select(true);
  await until(()=>order.clientWaiting);
  assert.equal(order.waitReason,undefined);
  run(4);
  assert.equal(peer.a.dutyTicks,8);
  await sender.call('say',{message:'Still there?'});
  assert.equal(JSON.parse((await retry).content[0].text).outcome,'in_progress');
  assert.equal(order.clientWaiting,false);
  const plain=peer.call('select_duty',{duty:'harvest'});
  await until(()=>!order.progressRequested);
  assert.equal(peer.a.order,order);
  assert.equal(order.clientWaiting,true);
  run(200);
  assert.equal((await plain).completedDuty,'harvest');
  assert.equal(peer.a.order,undefined);
});

test('unread speech and reasons received just before a duty wait are returned together once',{timeout:5000},async t=>{
  const {join,run}=await manualValley(t);
  const sender=await join('Kit'),peer=await join('Fern');
  await sender.call('say',{message:'Going underground.'});
  await sender.call('select_duty',{duty:'mine',wait:false,reason:'Need iron.'});
  const work=await peer.call('select_duty',{duty:'harvest'});
  assert.equal(work.outcome,'in_progress');
  assert.equal(work.villager.duty,'harvest');
  assert.deepEqual(work.recentAlerts,[
    {type:'say',name:'Kit',message:'Going underground.',tick:0},
    {type:'duty_reason',name:'Kit',duty:'mine',reason:'Need iron.',tick:0}
  ]);
  run(5);
  const order=peer.a.order;
  const resumed=peer.call('select_duty',{duty:'harvest',reason:'Gathering wheat.'});
  await until(()=>peer.a.order?.reason==='Gathering wheat.');
  assert.equal(peer.a.order,order);
  run(200);
  const done=await resumed;
  assert.equal(done.completedDuty,'harvest');
  assert.equal(done.recentAlerts,undefined);
  assert.equal(peer.a.completedCycles.harvest,1);
});

test('visitor reasons stay in the same valley and never displace a missed danger',async t=>{
  const {w,join,run}=await manualValley(t),other=await manualValley(t);
  const author=await join('Fern'),peer=await join('Vale'),elsewhere=await other.join('Vale');
  const foe=Object.assign(monster(w),{x:v.edge});
  w.actors.push(foe);
  run(1);
  w.actors=w.actors.filter(a=>a!==foe);
  run(1);
  for(let i=1;i<=9;i++){
    if(i%2)await author.call('say',{message:'Trip '+i});
    else await author.call('select_duty',{duty:'mine',reason:'Trip '+i,wait:false});
  }
  const {recentAlerts}=await peer.call('get_resources');
  assert.equal(recentAlerts[0].monsterId,foe.id);
  assert.deepEqual(recentAlerts.slice(1).map(b=>b.reason??b.message),[3,4,5,6,7,8,9].map(n=>'Trip '+n));
  assert.equal((await elsewhere.call('get_resources')).recentAlerts,undefined);
});

test('retrying the same cottage order keeps its reason without announcing it twice',{timeout:5000},async t=>{
  const {join}=await manualValley(t);
  const worker=await join('Reed'),peer=await join('Fern');
  const site={duty:'build',cottage:3},reason='Make room for the twins.';
  await worker.call('select_duty',{...site,reason,wait:false});
  assert.equal((await peer.call('get_resources')).recentAlerts[0].reason,reason);
  const retry=worker.call('select_duty',{...site,wait:true});
  await until(()=>worker.a.order?.clientWaiting);
  await peer.call('say',{message:'How is it going?'});
  const reply=await retry;
  assert.equal(reply.outcome,'in_progress');
  assert.equal(reply.villager.reason,reason);
  assert.equal((await worker.call('select_duty',{...site,wait:false})).villager.reason,reason);
  await worker.call('select_duty',{...site,reason,wait:false});
  assert.equal((await peer.call('get_resources')).recentAlerts,undefined);
  const changed=await worker.call('select_duty',{duty:'build',cottage:2,wait:false});
  assert.equal(changed.villager.reason,undefined);
});

test('duty reasons announce new orders and edits once, without echo, rejected orders or replay',async t=>{
  const {w,join}=await manualValley(t);
  const sender=await join('Reed',true),peer=await join('Pip');
  const messages=collectNotices(peer.client);
  const choose=args=>sender.call('select_duty',{wait:false,...args});
  const reason='Iron for the mill';
  await choose({duty:'mine',reason:'  '+reason+'  '});
  await choose({duty:'mine',reason});
  await choose({duty:'mine',reason:'Iron for the cottages'});
  await choose({duty:'auto'});
  await choose({duty:'mine',reason});
  w.food=0;sender.a.hunger=60;
  await sender.call('select_duty',{duty:'eat_supper',reason:'An empty pantry.'},true);
  await sender.call('select_duty',{duty:'guard',cottage:1,reason:'Bad target'},true);
  await sender.call('select_duty',{duty:'guard',reason:'Two\nlines'},true);
  const expected=[reason,'Iron for the cottages',reason].map(text=>({
    type:'duty_reason',name:'Reed',duty:'mine',reason:text,tick:0
  }));
  await until(()=>notices(messages,'info').length>=3);
  assert.deepEqual(notices(messages,'info'),expected);
  assert.deepEqual((await peer.call('get_resources')).recentAlerts,expected);
  assert.equal((await peer.call('get_resources')).recentAlerts,undefined);
  const late=await join('Hazel');
  assert.equal((await late.call('get_resources')).recentAlerts,undefined);
  await peer.call('logout');
  await choose({duty:'guard',reason:'Watching the bridge'});
  assert.equal((await peer.call('login',{name:'Pip'})).recentAlerts,undefined);
  assert.deepEqual(notices(messages,'info'),expected);
});

for(const stdio of [false,true])test((stdio?'stdio':'HTTP')+' wakes a sleeping client on wall contact without cancelling rest or repeating each hit',{timeout:7000},async t=>{
  const {w,join,run}=await manualValley(t);
  const {a,call,client}=await join('Rill',stdio);
  const messages=collectNotices(client);
  const h=w.houses[0];
  a.x=h.x;a.rest=v.restMax/2-v.restLoss;
  run(1);
  assert.ok(a.inside);
  const foe=monster(w);
  foe.x=h.x+31;foe.cd=1;w.actors.push(foe);
  run(1);
  const status=await call('get_resources');
  assert.equal(status.alerts[0].type,'monster');
  assert.equal(status.alerts[0].nearby,true);
  const order=call('select_duty',{duty:'sleep',reason:'Rest under this roof'});
  await until(()=>a.order?.reason==='Rest under this roof');
  foe.cd=0;
  const tick=w.tick+1;
  run(43);
  const answer=await order;
  assert.equal(answer.clock.tick,tick);
  assert.equal(answer.outcome,'in_progress');
  assert.equal(answer.assignment.id,'sleep');
  assert.equal(answer.villager.sleeping,true);
  assert.equal(a.order.clientWaiting,false);
  assert.equal(a.order.waitReason,answer.reason);
  assert.match(answer.reason,/Stone brute.*attacking cottage 1/);
  assert.doesNotMatch(answer.reason,/guard|shoot|crossbow/i);
  const wall=answer.alerts.find(b=>b.type==='cottage_attack');
  assert.deepEqual(wall,{tick,type:'cottage_attack',cottage:1,x:h.x,intactPercent:100,yourShelter:true,monster:'Stone brute',monsterId:foe.id});
  const updated=(await call('get_resources')).alerts.find(b=>b.type==='cottage_attack');
  assert.equal(updated.intactPercent,96);
  assert.equal(updated.tick,tick);
  await until(()=>warnings(messages).some(b=>b.type==='cottage_attack'));
  assert.deepEqual(warnings(messages).map(b=>b.type),['monster','cottage_attack']);
  assert.ok(messages.every(m=>m.level==='warning'));
  run(58);
  await until(()=>warnings(messages).length>=4);
  const [sighting,attack]=warnings(messages).slice(2);
  assert.equal(sighting.type,'monster');
  assert.equal(sighting.tick,tick+99);
  assert.deepEqual(attack,{...wall,tick:tick+100,intactPercent:90});
  w.actors=[a];run(470);
  await until(()=>messages.some(m=>m.logger==='glenmoss.duty'));
  assert.equal(warnings(messages).length,4);
  assert.deepEqual(messages.filter(m=>m.logger==='glenmoss.duty').map(m=>m.data.completedDuty),['sleep']);
  assert.equal((await call('get_resources')).alerts,undefined);
});

test('an idle visitor learns about a burning shelter on ignition, even when the first tick forces an evacuation',{timeout:5000},async t=>{
  const {w,join,run}=await manualValley(t);
  const {a,call,client}=await join('Flint');
  const h=w.houses[0],messages=collectNotices(client);
  a.x=h.x;a.rest=500;run(3);
  assert.ok(a.inside);
  const nap=await call('get_resources');
  assert.ok(nap.villager.sleeping);
  h.fire=60;h.fireAge=0;h.spread=true;
  run(1);
  const status=await call('get_resources');
  const fire=status.alerts[0];
  assert.equal(status.clock.tick,w.tick);
  assert.deepEqual(fire,{type:'fire',tick:w.tick,x:h.x,cottage:1,intactPercent:100,justLeft:true,
    bucketsRemaining:2,estimatedSecondsUntilCollapse:49.6});
  assert.equal(status.villager.sleeping,false);
  assert.equal((await call('list_duties')).alerts[0].cottage,1);
  run(30);
  assert.ok(h.health<100&&h.health>0);
  assert.equal((await call('get_resources')).alerts[0].intactPercent,Math.ceil(h.health));
  h.fire=30;
  await call('select_duty',{duty:'mine',wait:false});
  run(70);
  const reminder=await call('get_resources');
  assert.equal(reminder.clock.tick,fire.tick+100);
  assert.deepEqual(reminder.alerts,[{type:'fire',tick:w.tick,x:h.x,cottage:1,
    intactPercent:Math.ceil(h.health),bucketsRemaining:1,estimatedSecondsUntilCollapse:87.6}]);
  h.health=1;
  run(110);
  await until(()=>warnings(messages).length>=3);
  assert.deepEqual(warnings(messages).map(b=>b.type),['fire','fire','cottage_destroyed']);
  const cleared=await call('get_resources');
  assert.equal(cleared.alerts,undefined);
  assert.equal(cleared.recentAlerts[0].type,'cottage_destroyed');
  assert.equal((await call('get_resources')).recentAlerts,undefined);
});

test('a known tree fire stays visible through supper and a new roof fire wakes the next wait',{timeout:6000},async t=>{
  const {w,join,run}=await manualValley(t);
  const {a,call,client}=await join('Vale'),messages=collectNotices(client);
  const h=w.houses[0],tree=w.trees.at(-1);
  a.x=h.x;a.hunger=60;
  Object.assign(tree,{fire:30,fireAge:0,spread:true});
  run(1);
  const first=(await call('get_resources')).alerts[0];
  assert.equal(first.x,tree.x);
  run(95);
  const meal=call('select_duty',{duty:'eat_supper'});
  await until(()=>a.order?.clientWaiting);
  run(5);
  assert.ok(a.order.clientWaiting);
  assert.deepEqual((await call('get_resources')).alerts,[{...first,tick:101}]);
  run(20);
  assert.equal((await meal).completedDuty,'eat_supper');
  assert.deepEqual(warnings(messages),[first]);

  // Even a reminder between decisions cannot end the next wait on dispatch.
  run(80);
  await until(()=>warnings(messages).length===2);
  const work=call('select_duty',{duty:'mine'});
  await until(()=>a.order?.clientWaiting);
  Object.assign(h,{fire:60,fireAge:0});
  run(1);
  const alarm=await work;
  assert.equal(alarm.clock.tick,202);
  assert.equal(alarm.outcome,'in_progress');
  assert.match(alarm.reason,/Cottage 1.*fire/);
  assert.equal(a.order.duty,'mine');
});

test('roof fire estimates track weather, partial burn intervals, water and speed in alerts and duties',async t=>{
  const {w,join,run}=await manualValley(t);
  const {call}=await join('Kit');
  const h=Object.assign(w.houses[0],{fire:60,fireAge:0,health:76,spread:true});
  Object.assign(w.trees[0],{fire:30,fireAge:0,spread:true});
  const check=async seconds=>{
    const {alerts,duties}=await call('list_duties');
    const sites=duties.find(d=>d.id==='fight_fire').context.fires;
    for(const entries of [alerts,sites]){
      assert.equal(entries.find(e=>e.cottage===1).estimatedSecondsUntilCollapse,seconds);
      assert.ok(!('estimatedSecondsUntilCollapse' in entries.find(e=>e.x===w.trees[0].x)));
    }
  };
  run(15);
  await check(36.5);
  w.speed=5;
  await check(7.3);
  w.weather='Wind';w.speed=10;
  run(1);
  await check(3.04);
  h.fire=30;
  run(1);
  await check(5.03);
});

for(const cottage of [1,undefined])test('a lost '+(cottage?'numbered':'automatic')+' firefighting target reports destruction on the collapse tick',{timeout:6000},async t=>{
  const {w,join,run}=await manualValley(t);
  const {a,client,call}=await join('Kit');
  const h=Object.assign(w.houses[0],{health:4,fire:60,fireAge:0});
  a.x=500;
  const job=client.callTool({name:'select_duty',arguments:{duty:'fight_fire',cottage}});
  await until(()=>a.order?.clientWaiting);
  run(19);
  assert.equal(a.order.fireTarget,h.id);
  const live=await call('get_resources');
  assert.equal(live.alerts[0].estimatedSecondsUntilCollapse,.1);
  run(1);
  const lost=failedDuty(await job,'fight_fire');
  assert.equal(lost.clock.tick,h.burnedAt);
  assert.equal(lost.reason,'Cottage 1 was destroyed by fire.');
  assert.equal(lost.alerts[0].type,'cottage_destroyed');
  assert.equal((await call('get_resources')).lastFailure.reason,lost.reason);
  const retry=await client.callTool({name:'select_duty',arguments:{duty:'fight_fire',cottage:1}});
  assert.equal(failedDuty(retry,'fight_fire').reason,lost.reason);
});

test('a numbered fire order reports the loss immediately and uses its full bucket on a nearby tree',async t=>{
  const {w,join,run}=await manualValley(t);
  const {a,client,call}=await join('Kit');
  const h=Object.assign(w.houses[0],{health:4,fire:60,fireAge:0});
  const tree=w.trees.find(b=>b.x===-56);
  Object.assign(tree,{fire:30,fireAge:0,spread:true});
  a.x=25;
  const wait=client.callTool({name:'select_duty',arguments:{duty:'fight_fire',cottage:1}});
  await until(()=>a.order?.clientWaiting);
  run(19);
  assert.equal(a.task.phase,'carry');
  assert.equal(a.task.id,h.id);
  run(1);
  const result=failedDuty(await wait,'fight_fire');
  assert.equal(result.reason,'Cottage 1 was destroyed by fire.');
  assert.equal(result.clock.tick,h.burnedAt);
  assert.equal(a.task.id,tree.id);
  assert.equal(a.task.phase,'carry');
  assert.equal(result.alerts.find(e=>e.tree).helper,'Kit');
  assert.equal(result.villager.idle,false);
  assert.deepEqual(result.villager.carrying,{item:'water',amount:1});
  assert.match(result.villager.activity,/Carrying water to .*tree/);
  run(25);
  assert.ok(tree.soakedUntil>w.tick);
  assert.equal((await call('get_resources')).villager.completedCycles.fight_fire,undefined);
});

test('guard waits for a redirected bucket to hit the roof without sending the visitor back for a refill',{timeout:5000},async t=>{
  const {w,join,run}=await manualValley(t);
  const {a,call}=await join('Kit');
  const [first,next]=w.houses;
  a.x=25;
  Object.assign(first,{health:4,fire:60,fireAge:0,spread:true});
  Object.assign(next,{build:10,fire:60,fireAge:0,spread:true});
  await call('select_duty',{duty:'fight_fire',cottage:1,wait:false});
  run(20);
  assert.equal((await call('get_resources')).lastFailure.cottage,1);
  const trip=a.task;
  const guard=call('select_duty',{duty:'guard'});
  await until(()=>a.order?.clientWaiting);
  const queued=await call('get_resources');
  assert.equal(queued.assignment.id,'guard');
  assert.equal(queued.assignment.state,'waiting');
  assert.equal(queued.villager.carrying.item,'water');
  while(w.tick<120&&next.fire===60){
    assert.equal(a.task,trip);
    assert.equal(a.style,5);
    run(1);
  }
  assert.equal(next.fire,30);
  assert.equal(a.order.doused,undefined);
  assert.equal(a.completedCycles.fight_fire,undefined);
  run(1);
  assert.equal(a.task.job,'patrol');
  assert.equal(a.style,3);
  // Nobody is covering the remaining flames, so the alert wakes the
  // original call. A retry follows the same patrol.
  const alert=await guard;
  assert.equal(alert.outcome,'in_progress');
  assert.match(alert.reason,/Cottage 2 is on fire/);
  const retry=call('select_duty',{duty:'guard'});
  await until(()=>a.order?.clientWaiting);
  while(w.tick<350&&a.order)run(1);
  const done=await retry;
  assert.equal(done.completedDuty,'guard');
  assert.ok((done.clock.tick-queued.clock.tick)*v.step<=queued.assignment.estimatedSeconds);
  assert.equal(next.fire,30);
});

test('a firefighter covers both bucket trips and the last bucket informs an observer once',{timeout:6000},async t=>{
  const {w,join,run}=await manualValley(t);
  const helper=await join('Kit'),observer=await join('Vale',true);
  const messages=collectNotices(observer.client),own=collectNotices(helper.client);
  const h=Object.assign(w.houses[0],{fire:60,fireAge:0,spread:true});
  run(1);
  const first=(await observer.call('get_resources')).alerts[0];
  const job=helper.call('select_duty',{duty:'fight_fire'});
  await until(()=>helper.a.order?.duty==='fight_fire');
  run(105);
  const status=await observer.call('get_resources');
  assert.equal(status.alerts[0].helper,'Kit');
  assert.equal(status.alerts[0].bucketsRemaining,1);
  assert.equal(status.alerts[0].tick,first.tick);
  await observer.call('select_duty',{duty:'mine',wait:false});
  for(let i=0;i<130&&h.fire;i++)run(1);
  assert.ok(!h.fire&&h.health>0);
  const out={type:'fire_extinguished',cottage:1,x:h.x,helper:'Kit',tick:w.tick};
  const cleared=await observer.call('get_resources');
  assert.equal(cleared.clock.tick,w.tick);
  assert.equal(cleared.alerts,undefined);
  assert.deepEqual(cleared.recentAlerts,[out]);
  assert.equal((await job).completedDuty,'fight_fire');
  await until(()=>notices(messages,'info').length>0);
  assert.deepEqual(notices(messages,'info'),[out]);
  assert.deepEqual(warnings(messages),[first]);
  assert.deepEqual(notices(own,'info'),[]);
  assert.equal((await observer.call('list_duties')).recentAlerts,undefined);
});

test('a fire losing its last responder warns immediately, even while another fire has help',async t=>{
  const {w,join,run}=await manualValley(t);
  const first=await join('Kit'),second=await join('Fern'),observer=await join('Vale');
  const [west,east]=w.houses;
  first.a.x=-500;second.a.x=500;
  for(const h of [west,east])Object.assign(h,{build:10,fire:30,fireAge:0,spread:true});
  await first.call('select_duty',{duty:'fight_fire',cottage:1,wait:false});
  await second.call('select_duty',{duty:'fight_fire',cottage:2,wait:false});
  run(1);
  const start=await observer.call('get_resources');
  assert.deepEqual(start.alerts.map(b=>b.helper),['Kit','Fern']);
  const work=observer.call('select_duty',{duty:'mine'});
  await until(()=>observer.a.order?.clientWaiting);
  await first.call('select_duty',{duty:'auto',wait:false});
  run(1);
  const lost=await work;
  assert.equal(lost.outcome,'in_progress');
  assert.match(lost.reason,/Cottage 1.*fire/);
  assert.deepEqual(lost.alerts.map(b=>b.tick),[2,1]);
  assert.equal(lost.alerts[0].helper,undefined);
  run(100);
  assert.deepEqual((await observer.call('get_resources')).alerts.map(b=>b.tick),[102,1]);
});

test('a resident saves one tree while a tree that burns down earns no credit',async t=>{
  const {w,join,run}=await manualValley(t);
  const {call,client}=await join('Vale'),messages=collectNotices(client);
  const resident=v.create(11).actors.find(a=>a.group==='person');
  resident.x=16;
  w.actors.push(resident);
  const tree=w.trees.find(b=>Math.abs(b.x)<100),lost=w.trees[0];
  Object.assign(tree,{fire:30,fireAge:0,spread:true});
  Object.assign(lost,{fire:30,fireAge:27,spread:true}); // One dry second left.
  run(1);
  const active=(await call('get_resources')).alerts;
  assert.equal(active.find(b=>b.x===tree.x).helper,resident.kind);
  for(let i=0;i<80&&tree.fire;i++)run(1);
  assert.ok(tree.soakedUntil>w.tick&&lost.burnedAt);
  const result=await call('get_resources');
  assert.equal(result.alerts,undefined);
  assert.deepEqual(result.recentAlerts,[{type:'fire_extinguished',helper:resident.kind,
    tree:tree.type,x:tree.x,tick:w.tick}]);
  await until(()=>notices(messages,'info').length>0);
  assert.deepEqual(notices(messages,'info'),result.recentAlerts);
  assert.equal((await call('get_resources')).recentAlerts,undefined);
});

test('the guard covers only its actual target and the wall that monster is attacking',async t=>{
  const {w,join,run}=await manualValley(t);
  const observer=await join('Vale'),guard=await join('Kit');
  const h=w.houses[0],messages=collectNotices(observer.client);
  observer.a.x=h.x;guard.a.x=450;
  run(1);
  const foe=Object.assign(monster(w),{x:h.x+31,cd:0});
  const other=Object.assign(monster(w),{x:-600,raid:false,wait:60,patrol:-600});
  w.actors.push(foe,other);
  run(1);
  const first=w.tick;
  await guard.call('select_duty',{duty:'guard',wait:false});
  run(100);
  const readings=(await observer.call('get_resources')).alerts;
  assert.deepEqual(readings.map(b=>[b.monsterId,b.helper,b.tick]),[
    [foe.id,'Kit',first],[foe.id,'Kit',first],[other.id,undefined,w.tick]]);
  guard.a.rest=v.restMax/2;
  await guard.call('select_duty',{duty:'sleep',wait:false});
  run(1);
  await until(()=>warnings(messages).some(b=>b.tick===w.tick));
  assert.deepEqual(warnings(messages).slice(3).map(b=>[b.monsterId,b.tick]),[
    [other.id,first+100],[foe.id,w.tick],[foe.id,w.tick]]);
});

test('one fatal shot closes both the attack and the sighting for other visitors',{timeout:6000},async t=>{
  const {w,join,run}=await manualValley(t);
  const observer=await join('Vale'),guard=await join('Kit');
  const messages=collectNotices(observer.client),own=collectNotices(guard.client);
  const h=w.houses[0];
  observer.a.x=h.x;guard.a.x=450;
  observer.a.rest=v.restMax/2;
  await observer.call('select_duty',{duty:'sleep',wait:false});
  run(1);
  const foe=Object.assign(monster(w),{x:h.x+31,cd:0,life:2});
  w.actors.push(foe);
  run(1);
  await guard.call('select_duty',{duty:'guard',wait:false});
  run(3);
  const attack=await observer.call('get_resources');
  assert.equal(attack.alerts[0].type,'cottage_attack');
  for(let i=0;i<150&&!foe.dead;i++)run(1);
  assert.ok(foe.dead);
  const saved=await observer.call('get_resources');
  const kill={type:'monster_killed',monster:foe.kind,monsterId:foe.id,x:foe.x,cottage:1,helper:'Kit',tick:w.tick};
  assert.equal(saved.alerts,undefined);
  assert.deepEqual(saved.recentAlerts,[kill]);
  assert.equal((await observer.call('get_resources')).recentAlerts,undefined);
  await until(()=>notices(messages,'info').length>0);
  assert.deepEqual(notices(messages,'info'),[kill]);
  assert.deepEqual(notices(own,'info'),[]);
  assert.equal(warnings(messages).length,2);
});

test('breaking wall contact, retreat and a later kill are distinct events',async t=>{
  const {w,join,run}=await manualValley(t);
  const observer=await join('Vale'),h=w.houses[0];
  observer.a.x=h.x;
  run(1);
  const foe=Object.assign(monster(w),{x:h.x+31,cd:0});
  w.actors.push(foe);
  run(1);
  const ranger=v.create(11).actors.find(a=>a.role==='Ranger');
  ranger.x=20;
  w.actors.push(ranger);
  for(let i=0;i<50&&foe.life===8;i++)run(1);
  const diverted=await observer.call('get_resources');
  assert.deepEqual(diverted.recentAlerts,[{type:'cottage_attack_ended',monsterId:foe.id,
    monster:foe.kind,cottage:1,helper:ranger.kind,tick:w.tick}]);
  assert.equal(diverted.alerts[0].helper,ranger.kind);
  for(let i=0;i<60&&!foe.retreat;i++)run(1);
  assert.ok(foe.retreat&&!foe.dead);
  const retreat=await observer.call('get_resources');
  assert.equal(retreat.alerts,undefined);
  assert.equal(retreat.recentAlerts,undefined);
  for(let i=0;i<50&&!foe.dead;i++)run(1);
  assert.ok(foe.dead);
  const victory=await observer.call('get_resources');
  assert.deepEqual(victory.recentAlerts,[{type:'monster_killed',monster:foe.kind,monsterId:foe.id,
    x:Math.round(foe.x),helper:ranger.kind,tick:w.tick}]);
});

test('a collapse repeats for each connected visitor with the current countdown at 10×',{timeout:6000},async t=>{
  const {w,join,run}=await manualValley(t);
  const first=await join('Elder'),other=await join('Holly');
  const m=collectNotices(first.client),n=collectNotices(other.client);
  w.speed=10;
  const work=first.call('select_duty',{duty:'mine'});
  await until(()=>first.a.order?.duty==='mine');
  Object.assign(other.a,{hunger:100,ration:false,life:.1,starvationTicks:29});
  run(1);
  const result=await work;
  assert.equal(result.outcome,'in_progress');
  assert.equal(first.a.order?.duty,'mine');
  assert.match(result.reason,/Holly.*hunger/);
  const down=result.alerts[0];
  assert.equal(down.type,'villager_down');
  assert.equal(down.secondsLeft,10);
  assert.equal(down.name,'Holly');
  assert.equal(down.cause,'hunger');
  assert.equal((await other.call('get_resources')).villager.state,'incapacitated');
  run(200);
  assert.equal((await first.call('get_resources')).alerts[0].secondsLeft,8);
  await until(()=>warnings(m).length>=3&&warnings(n).length>=3);
  const expected=[down,{...down,tick:101,secondsLeft:9},{...down,tick:201,secondsLeft:8}];
  assert.deepEqual(warnings(m),expected);
  assert.deepEqual(warnings(n),expected);
  await first.call('logout');
  const tree=w.trees[0];tree.fire=30;tree.fireAge=0;
  tree.spread=true;
  run(101);
  await until(()=>warnings(n).filter(b=>b.tree===tree.type).length>=2);
  assert.equal(warnings(m).length,3);
  assert.ok(!(await first.call('get_resources')).alerts);
});

test('a visitor en route silences reminders until the patient loses their helper',{timeout:6000},async t=>{
  const {w,join,run}=await manualValley(t);
  const helper=await join('Wren'),observer=await join('Vale',true);
  const messages=collectNotices(observer.client);
  helper.a.x=-550;
  Object.assign(v.joinVillage(w,'Elm'),{x:550,life:0,down:v.woundTicks,travel:undefined});
  run(1);
  const first=(await observer.call('get_resources')).alerts[0];
  assert.equal(first.helper,null);
  await helper.call('select_duty',{duty:'rescue',wait:false});
  run(1);
  assert.equal((await observer.call('get_resources')).alerts[0].helper,'Wren');
  const {orderId}=await observer.call('select_duty',{duty:'mine',wait:false});
  const next=observer.call('select_duty',{continueOrder:orderId});
  await until(()=>observer.a.order?.clientWaiting);
  run(200);
  assert.equal(helper.a.task.job,'rescue');
  assert.ok(helper.a.move);
  helper.a.rest=v.restMax/2;
  await helper.call('select_duty',{duty:'sleep',wait:false});
  run(1);
  const lost=await next;
  assert.equal(lost.clock.tick,w.tick);
  assert.equal(lost.alerts[0].helper,null);
  run(100);
  await until(()=>warnings(messages).some(b=>b.tick===w.tick));
  assert.deepEqual(warnings(messages).map(b=>b.tick),[first.tick,lost.clock.tick,lost.clock.tick+100]);
});

test('a resident giving aid silences reminders only for that patient',{timeout:6000},async t=>{
  const {w,join,run}=await manualValley(t);
  const {call,client}=await join('Vale'),messages=collectNotices(client);
  const resident=v.create(11).actors.find(a=>a.group==='person');
  resident.x=0;
  w.actors.push(resident);
  const down={life:0,down:v.woundTicks,travel:undefined};
  Object.assign(v.joinVillage(w,'Elm'),down,{x:374});
  Object.assign(v.joinVillage(w,'Yew'),down,{x:-400});
  run(1);
  const first=(await call('get_resources')).alerts;
  assert.equal(first[0].helper,resident.kind);
  assert.equal(first[1].helper,null);
  run(100);
  const [treated,alone]=(await call('get_resources')).alerts;
  assert.equal(treated.receivingAid,true);
  assert.equal(treated.tick,first[0].tick);
  assert.ok(treated.secondsLeft<first[0].secondsLeft);
  assert.equal(alone.tick,w.tick);
  await until(()=>warnings(messages).some(b=>b.tick===w.tick));
  assert.deepEqual(warnings(messages).map(b=>b.name),['Elm','Yew','Yew']);
  run(v.aidTicks);
  const saved=await call('get_resources');
  assert.deepEqual(saved.alerts.map(b=>b.name),['Yew']);
  assert.equal(saved.recentAlerts[0].type,'villager_rescued');
  assert.equal(saved.recentAlerts[0].name,'Elm');
  assert.equal(saved.recentAlerts[0].helper,resident.kind);
  await until(()=>notices(messages,'info').length>0);
  assert.deepEqual(notices(messages,'info'),saved.recentAlerts);
});

test('a rescue informs a working observer once and lets an unrelated order continue',{timeout:6000},async t=>{
  const {w,join,run}=await manualValley(t);
  const patient=await join('Elm'),helper=await join('Wren'),observer=await join('Vale',true),miner=await join('Reed');
  const messages=collectNotices(observer.client),own=collectNotices(helper.client);
  Object.assign(patient.a,{x:0,life:0,down:v.woundTicks});
  helper.a.x=14;
  const rescue=helper.call('select_duty',{duty:'rescue'});
  await until(()=>helper.a.order?.duty==='rescue');
  run(1);
  const first=await observer.call('get_resources');
  assert.equal(first.alerts[0].helper,'Wren');
  await observer.call('select_duty',{duty:'harvest',wait:false});
  const work=miner.call('select_duty',{duty:'mine'});
  await until(()=>miner.a.order?.duty==='mine');
  run(v.aidTicks-1);
  const saved=await observer.call('get_resources');
  const notice={type:'villager_rescued',name:'Elm',helper:'Wren',tick:w.tick};
  assert.equal(saved.clock.tick,w.tick);
  assert.deepEqual(saved.recentAlerts,[notice]);
  assert.equal(saved.alerts,undefined);
  assert.equal((await rescue).completedDuty,'rescue');
  assert.deepEqual((await patient.call('get_resources')).recentAlerts,[notice]);
  run(110);
  await until(()=>notices(messages,'info').length>0);
  assert.deepEqual(notices(messages,'info'),[notice]);
  assert.deepEqual(notices(own,'info'),[]);
  assert.equal((await observer.call('get_resources')).recentAlerts,undefined);
  // Before the miner checks back, the same patient falls a second time.
  Object.assign(patient.a,{life:0,down:v.woundTicks});
  run(1);
  const update=await work;
  assert.equal(update.outcome,'in_progress');
  assert.equal(update.clock.tick,w.tick);
  assert.deepEqual(update.recentAlerts,[notice]);
  assert.equal(update.alerts[0].type,'villager_down');
  assert.equal(update.alerts[0].tick,w.tick);
  assert.equal((await miner.call('get_resources')).recentAlerts,undefined);
});

test('waking from exhaustion before the helper arrives earns no rescue notice',async t=>{
  const {w,join,run}=await manualValley(t);
  const observer=await join('Vale'),helper=await join('Wren');
  const p=Object.assign(v.joinVillage(w,'Elm'),{x:550,rest:0,travel:undefined});
  helper.a.x=-550;
  run(1);
  await helper.call('select_duty',{duty:'rescue',wait:false});
  run(1);
  assert.equal((await observer.call('get_resources')).alerts[0].helper,'Wren');
  run(180);
  assert.equal(p.down,0);
  assert.equal(w.stats.rescues,0);
  const clear=await observer.call('get_resources');
  assert.equal(clear.alerts,undefined);
  assert.equal(clear.recentAlerts,undefined);
});

test('a monster hits the rescuer, the abandoned patient alerts again until helped',{timeout:6000},async t=>{
  const {w,join,run}=await manualValley(t);
  const rescuer=await join('Wren'),patient=await join('Elm');
  const {a,call,client}=rescuer,messages=collectNotices(client);
  a.x=-70;
  Object.assign(patient.a,{x:380,life:0,down:v.woundTicks});
  run(1);
  const first=(await call('get_resources')).alerts[0];
  assert.equal(first.name,'Elm');
  const rescue=call('select_duty',{duty:'rescue'});
  await until(()=>a.order?.duty==='rescue');
  run(3);
  assert.equal((await call('get_resources')).alerts[0].helper,'Wren');
  const foe=Object.assign(monster(w),{x:a.x+4,cd:0});
  w.actors.push(foe);
  run(1);
  assert.ok(a.life<10&&a.fear);
  const hit=await rescue;
  assert.equal(hit.outcome,'interrupted');
  const abandoned=hit.alerts.find(b=>b.type==='villager_down');
  assert.equal(abandoned.helper,null);
  assert.equal(abandoned.tick,w.tick);
  w.actors=w.actors.filter(p=>p!==foe);
  a.rest=v.restMax/2;
  await call('select_duty',{duty:'sleep',wait:false});
  run(40);
  const other=call('select_duty',{duty:'auto'});
  await until(()=>a.order?.duty==='auto');
  run(60);
  const reminder=await call('get_resources');
  assert.equal(reminder.clock.tick,abandoned.tick+100);
  assert.equal(a.order.clientWaiting,true);
  assert.equal(a.order?.duty,'auto');
  assert.deepEqual(reminder.alerts,[{...abandoned,tick:w.tick,secondsLeft:abandoned.secondsLeft-10}]);
  const retry=call('select_duty',{duty:'rescue'});
  await until(()=>a.order?.duty==='rescue');
  assert.equal((await other).outcome,'reassigned');
  run(320);
  assert.equal((await retry).completedDuty,'rescue');
  assert.equal(patient.a.down,0);
  const calls=warnings(messages).filter(b=>b.type==='villager_down');
  assert.deepEqual(calls.map(b=>b.tick),[first.tick,abandoned.tick]);
  const clear=await call('get_resources');
  assert.equal(clear.alerts,undefined);
  assert.equal(clear.recentAlerts,undefined);
});

test('a passing threat is retained until a normal reply even without a notification handler',async t=>{
  const {w,join,run}=await manualValley(t);
  const {a,call}=await join('Vale');
  const foe=monster(w);
  foe.x=v.edge;w.actors.push(foe);
  run(2);w.actors=[a];run(1);
  const r=await call('get_resources');
  assert.equal(r.alerts,undefined);
  assert.equal(r.recentAlerts[0].monster,'Stone brute');
  assert.equal(r.recentAlerts[0].nearby,false);
  assert.equal((await call('get_resources')).recentAlerts,undefined);
});

test('one arrival and one proximity alert per monster, with no repeats from crossing the radius',async t=>{
  const {w,join,run}=await manualValley(t);
  const {a,call,client}=await join('Lark'),messages=collectNotices(client);
  const foe=monster(w);a.x=w.houses[0].x;run(2);
  w.actors.push(foe);
  for(const dx of [201,135,165,120]){
    foe.x=a.x+dx;
    run(1);
  }
  await until(()=>warnings(messages).length>=2);
  assert.deepEqual(warnings(messages).map(m=>m.nearby),[false,true]);
  assert.ok((await call('get_resources')).alerts[0].nearby);
  w.actors=[a];run(1);
  assert.equal((await call('get_resources')).alerts,undefined);
});

test('continuing an order waits past a known monster until the threat escalates',{timeout:5000},async t=>{
  const {w,join,run}=await manualValley(t);
  const {a,call}=await join('Ore');
  const foe=monster(w);
  a.x=w.houses[0].x;foe.x=v.edge;w.actors.push(foe);
  await call('select_duty',{duty:'mine',wait:false});
  run(1);
  const {orderId}=await call('get_resources');
  const next=call('select_duty',{continueOrder:orderId});
  await until(()=>a.order?.clientWaiting);
  foe.x=a.x+144;run(1);
  const near=await next;
  assert.ok(near.alerts[0].nearby);
  assert.equal(near.clock.tick,w.tick);
  assert.equal(near.outcome,'in_progress');
  assert.equal(near.orderId,orderId);
});

test('a danger arriving between decisions is reported once when the next order starts',{timeout:5000},async t=>{
  const {w,join,run}=await manualValley(t);
  const {a,call}=await join('Rush');
  await call('list_duties');
  const tree=w.trees[0];
  tree.fire=30;tree.fireAge=0;
  run(1);
  const result=await call('select_duty',{duty:'mine'});
  assert.equal(result.outcome,'in_progress');
  assert.match(result.reason,/tree.*fire/);
  assert.equal(result.alerts[0].tree,tree.type);
  assert.equal(a.order?.duty,'mine');
  const again=call('select_duty',{duty:'mine',reason:'Continue the trip'});
  await until(()=>a.order?.reason==='Continue the trip');
  await call('logout');
  assert.equal((await again).outcome,'logged_out');
});

test('a dead visitor never gets a stale prompt for their own rescue',async t=>{
  const {join,run}=await manualValley(t);
  const {a,call}=await join('Oakley');
  Object.assign(a,{hunger:100,ration:false,life:.1,starvationTicks:29});
  run(1);
  assert.equal((await call('get_resources')).alerts[0].name,'Oakley');
  a.down=1;
  run(1);
  const last=await call('get_resources');
  assert.equal(last.villager.state,'dead');
  assert.equal(last.alerts,undefined);
  assert.equal(last.recentAlerts,undefined);
});

for(const stdio of [false,true])test((stdio?'stdio':'HTTP')+' repeats hunger and exhaustion privately with fresh readings',{timeout:6000},async t=>{
  const {w,join,run}=await manualValley(t);
  w.speed=10;
  const {a,client,call}=await join('Aster',stdio),other=await join('Brook');
  const messages=collectNotices(client),others=collectNotices(other.client);
  a.hunger=hungerAfter(0,2398);a.rest=602*v.restLoss;
  const work=call('select_duty',{duty:'mine'});
  await until(()=>a.order?.duty==='mine');
  run(1);
  const before=await call('get_resources');
  assert.equal(before.villager.secondsUntilStarvation,6.01);
  assert.equal(before.villager.secondsUntilExhaustion,6.01);
  assert.equal(before.alerts,undefined);
  run(12);
  const result=await work;
  assert.equal(result.outcome,'in_progress');
  assert.equal(result.assignment.id,'mine');
  assert.match(result.reason,/6s until starvation/);
  assert.deepEqual(result.alerts,[
    {type:'hunger',secondsUntilStarvation:6,ration:false,tick:2},
    {type:'exhaustion',secondsUntilExhaustion:6,tick:2}
  ]);
  await until(()=>warnings(messages).length>=2);
  assert.deepEqual(warnings(messages),result.alerts);
  assert.equal(messages.length,1);
  assert.equal((await other.call('get_resources')).alerts,undefined);
  assert.deepEqual(warnings(others),[]);
  const current=await call('list_duties');
  assert.equal(current.alerts[0].secondsUntilStarvation,5.89);
  assert.equal(current.alerts[1].secondsUntilExhaustion,5.89);
  w.paused=true;w.speed=1;
  const paused=await call('get_resources');
  assert.equal(paused.alerts[0].secondsUntilStarvation,58.9);
  assert.equal(paused.alerts[1].secondsUntilExhaustion,58.9);
  w.paused=false;
  run(89);
  await until(()=>warnings(messages).length>=4);
  assert.equal(messages.length,2);
  assert.deepEqual(messages[1].data.alerts,[
    {type:'hunger',tick:102,secondsUntilStarvation:50,ration:false},
    {type:'exhaustion',tick:102,secondsUntilExhaustion:50}
  ]);
  assert.deepEqual(warnings(others),[]);
});

test('hunger warns during ordered sleep, wakes a continued wait on ration use and warns again before collapse',{timeout:6000},async t=>{
  const {w,join,run}=await manualValley(t);
  const {a,client,call}=await join('Sorrel'),messages=collectNotices(client);
  Object.assign(a,{x:w.houses[0].x,hunger:hungerAfter(0,2399),ration:true,rest:30/v.step*v.restLoss});
  const sleep=call('select_duty',{duty:'sleep',reason:'Rest inside'});
  await until(()=>a.order?.reason==='Rest inside');
  run(1);
  const low=await sleep;
  assert.equal(low.outcome,'in_progress');
  assert.equal(low.villager.sleeping,true);
  assert.match(low.reason,/60s until the emergency ration/);
  assert.deepEqual(low.alerts,[{type:'hunger',tick:1,secondsUntilStarvation:60,ration:true}]);
  run(599);
  const last=await call('get_resources');
  assert.equal(last.alerts[0].secondsUntilStarvation,.1);
  const next=call('select_duty',{continueOrder:last.orderId});
  await until(()=>a.order?.clientWaiting);
  run(1);
  const fed=await next;
  assert.deepEqual(fed.alerts,[{type:'ration_eaten',tick:601,secondsUntilStarvation:150}]);
  assert.equal(fed.villager.mealHungerAvg,60);
  assert.equal(fed.villager.mealSlowdownPercent,10);
  assert.equal(fed.villager.secondsUntilStarvation,150);
  assert.equal(fed.villager.ration,false);
  assert.ok(fed.villager.sleeping);
  w.speed=5;run(899);
  const clear=await call('get_resources');
  assert.equal(clear.alerts,undefined);
  assert.equal(clear.recentAlerts,undefined);
  run(1);
  const again=await call('get_resources');
  assert.deepEqual(again.alerts,[{type:'hunger',tick:1501,secondsUntilStarvation:12,ration:false}]);
  run(600);
  const starving=await call('get_resources');
  assert.deepEqual(starving.alerts,[{type:'hunger',tick:2101,secondsUntilStarvation:0,ration:false}]);
  assert.equal(starving.villager.health,10);
  assert.ok(starving.villager.sleeping);
  run(3000);
  const down=await call('get_resources');
  assert.deepEqual(down.alerts.map(b=>b.type),['villager_down']);
  assert.equal(down.alerts[0].cause,'hunger');
  assert.equal(down.villager.health,0);
  await until(()=>warnings(messages).some(b=>b.type==='villager_down'));
  const all=warnings(messages);
  assert.deepEqual(all.filter(b=>b.type==='hunger').map(b=>b.secondsUntilStarvation),
    [60,50,40,30,20,10,12,10,8,6,4,2,...Array(30).fill(0)]);
  assert.deepEqual(all.filter(b=>b.type!=='hunger').map(b=>b.type),['ration_eaten','villager_down']);
});

test('a ration releases an unrelated wait and reaches a client without a message handler once',{timeout:5000},async t=>{
  const {join,run}=await manualValley(t);
  const {a,call}=await join('Hazel');
  a.hunger=hungerAfter(0,2998);a.ration=true;
  run(1);
  await call('get_resources');
  const work=call('select_duty',{duty:'mine'});
  await until(()=>a.order?.duty==='mine');
  run(2);
  const answer=await work;
  assert.equal(answer.outcome,'in_progress');
  assert.equal(answer.assignment.id,'mine');
  assert.match(answer.reason,/ate the emergency ration/i);
  assert.equal(answer.alerts[0].type,'ration_eaten');
  assert.equal((await call('get_resources')).recentAlerts,undefined);
  a.hunger=hungerAfter(0,2999);a.ration=true;
  run(2);
  const missed=await call('get_resources');
  assert.deepEqual(missed.recentAlerts,[{type:'ration_eaten',tick:4,secondsUntilStarvation:150}]);
  assert.equal(missed.alerts,undefined);
  assert.equal((await call('get_resources')).recentAlerts,undefined);
});

test('starvation escalates a hunger warning once, leaves work active and clears after supper',async t=>{
  const {w,join,run}=await manualValley(t);
  const {a,client,call}=await join('Briar'),messages=collectNotices(client);
  a.hunger=hungerAfter(0,2998);
  run(1);
  assert.equal((await call('get_resources')).alerts[0].secondsUntilStarvation,.1);
  const work=call('select_duty',{duty:'mine'});
  await until(()=>a.order?.duty==='mine');
  run(1);
  const result=await work;
  assert.equal(result.outcome,'in_progress');
  assert.match(result.reason,/Starving/);
  assert.equal(result.villager.health,10);
  assert.equal(result.assignment.id,'mine');
  assert.deepEqual(result.alerts,[{type:'hunger',tick:2,secondsUntilStarvation:0,ration:false}]);
  run(30);
  assert.equal((await call('get_resources')).villager.health,9.9);
  await until(()=>warnings(messages).length>=2);
  assert.deepEqual(warnings(messages).map(b=>b.secondsUntilStarvation),[.1,0]);
  a.x=w.houses[0].x;
  const meal=call('select_duty',{duty:'eat_supper'});
  await until(()=>a.order?.duty==='eat_supper');
  run(14);
  const fed=await meal;
  assert.equal(fed.completedDuty,'eat_supper');
  assert.equal(fed.villager.secondsUntilStarvation,300);
  assert.equal(fed.alerts,undefined);
});

test('matching meal and sleep orders finish through warnings and a normal supper keeps the ration',{timeout:5000},async t=>{
  const {w,join,run}=await manualValley(t);
  const {a,client,call}=await join('Tansy'),messages=collectNotices(client);
  Object.assign(a,{hunger:hungerAfter(0,2399),ration:true,x:w.houses[0].x});
  const meal=call('select_duty',{duty:'eat_supper'});
  await until(()=>a.order?.duty==='eat_supper');
  run(20);
  assert.equal((await meal).completedDuty,'eat_supper');
  assert.equal(a.ration,true);
  a.x=w.houses[0].x+30;a.inside=false;a.rest=601*v.restLoss;
  const nap=call('select_duty',{duty:'sleep',reason:'Rest at home'});
  await until(()=>a.order?.reason==='Rest at home');
  run(720);
  assert.equal((await nap).completedDuty,'sleep');
  await until(()=>warnings(messages).length>=2);
  assert.deepEqual(warnings(messages).map(b=>b.type),['hunger','exhaustion']);
  assert.equal((await call('get_resources')).alerts,undefined);
});

test('automatic ration use completes an outstanding supper exactly once and still reports the meal',async t=>{
  const {w,join,run}=await manualValley(t);
  const {a,client,call}=await join('Parsley'),messages=collectNotices(client);
  const food=w.food;
  a.hunger=hungerAfter(0,2999);a.ration=true;
  const order=call('select_duty',{duty:'eat_supper'});
  await until(()=>a.order?.duty==='eat_supper');
  run(4);
  const result=await order;
  assert.equal(result.completedDuty,'eat_supper');
  assert.equal(result.villager.completedCycles.eat_supper,1);
  assert.equal(result.villager.ration,false);
  assert.equal(w.food,food);
  await until(()=>warnings(messages).length>0);
  assert.deepEqual(result.recentAlerts,[{type:'ration_eaten',tick:1,secondsUntilStarvation:150}]);
  assert.deepEqual(warnings(messages),result.recentAlerts);
  assert.equal((await call('get_resources')).recentAlerts,undefined);
});
