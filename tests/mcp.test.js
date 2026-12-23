'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const os=require('node:os');
const fs=require('node:fs');
const http=require('node:http');
const {spawn}=require('node:child_process');
const {once}=require('node:events');
const {setTimeout:delay}=require('node:timers/promises');
const {Client}=require('@modelcontextprotocol/sdk/client/index.js');
const {StreamableHTTPClientTransport}=require('@modelcontextprotocol/sdk/client/streamableHttp.js');
const {StdioClientTransport}=require('@modelcontextprotocol/sdk/client/stdio.js');
const {endpoint}=require('../mcp/http');
const v=require('../src/world');
const token='temporary-test-world';
const auth={Authorization:'Bearer '+token};

async function valley(t,enabled=true){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'glenmoss-test-'));
  const save=path.join(dir,'valley.json'),w=v.create(1);
  w.paused=true;
  fs.writeFileSync(save,JSON.stringify(w));
  const child=spawn(process.execPath,[require.resolve('../server'),...(enabled?['--mcp']:[])],{
    env:{...process.env,GLENMOSS_SAVE:save,GLENMOSS_MCP_TOKEN:token,PORT:'0',HOST:'127.0.0.1'},
    stdio:['ignore','pipe','inherit']
  });
  t.after(async()=>{
    if(child.exitCode===null&&child.signalCode===null){child.kill();await once(child,'exit')}
    fs.rmSync(dir,{recursive:true,force:true});
  });
  const line=await Promise.race([once(child.stdout,'data'),once(child,'exit').then(()=>{throw Error('Server stopped')})]);
  const url=String(line[0]).split('\n')[0].split(' ').at(-1);
  return {url,save,snapshot:async()=>await (await fetch(url+'/world')).json()};
}
async function connect(t,url,stdio=false){
  const transport=stdio?new StdioClientTransport({
    command:process.execPath,args:[require.resolve('../mcp/stdio')],
    env:{PORT:new URL(url).port,GLENMOSS_MCP_TOKEN:token,HOST:'127.0.0.1'}
  }):new StreamableHTTPClientTransport(new URL(url+'/mcp'),{requestInit:{headers:auth}});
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
    if(!error)assert.deepEqual(r.structuredContent,JSON.parse(r.content[0].text));
    return r.structuredContent;
  };
  return {call,client,transport,close};
}

test('MCP is opt-in, checks origin and optional bearer token, and rejects unknown sessions',async t=>{
  const normal=await valley(t,false);
  assert.equal((await fetch(normal.url+'/mcp')).status,404);
  const ordinary=await fetch(normal.url+'/world');
  assert.equal(ordinary.headers.get('x-glenmoss-version'),require('../package.json').version);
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

test('HTTP and stdio visitors share one valley, never one identity or job reservation',async t=>{
  const {url,snapshot,save}=await valley(t);
  const a=await connect(t,url),b=await connect(t,url,true);
  const expected=['get_resources','get_status','list_duties','login','logout','select_duty'];
  for(const {client} of [a,b]){
    assert.deepEqual((await client.listTools()).tools.map(o=>o.name).sort(),expected);
  }
  await a.call('select_duty',{duty:'guard'},true);
  const guestList=await a.call('list_duties');
  assert.equal(guestList.duties.length,18);
  assert.ok(guestList.duties.every(d=>d.state==='waiting'&&d.estimatedSeconds>0));
  for(const name of ['',' <name> ','Pip','Frog','A'.repeat(21)])await a.call('login',{name},true);
  const login=await a.call('login',{name:'Nova'});
  assert.equal(login.villager.state,'arriving');
  assert.equal(login.villager.idle,true);
  assert.equal(login.villager.duty,'sleep');
  assert.equal(login.clock.paused,true);
  await a.call('login',{name:'Nova'});
  await a.call('login',{name:'Imposter'},true);
  await b.call('login',{name:'nova'},true);
  await b.call('login',{name:'Étoile'});
  const res=await b.call('get_resources');
  assert.equal(res.visitors,2);
  assert.equal(res.residents,3);
  assert.deepEqual(res.stores,{food:10,wheat:0,timber:5,iron:2});
  const available=await b.call('list_duties');
  assert.deepEqual(available.duties.map(d=>d.id),Object.keys(v.dutyJobs));
  for(const d of available.duties){
    assert.ok(Number.isInteger(d.estimatedSeconds)&&d.estimatedSeconds>0&&d.estimateFor);
  }
  const building=await a.call('select_duty',{wait:false,duty:'build'});
  assert.equal(building.assignment.estimatedSeconds,(await a.call('get_status')).assignment.estimatedSeconds);
  const second=await b.call('select_duty',{wait:false,duty:'build'});
  assert.equal(second.assignment.state,'waiting');
  assert.equal(second.villager.duty,'build');
  assert.equal(second.assignment.context.sites[0].worker,'Nova');
  assert.deepEqual(second.assignment.context.stores,{timber:5,iron:2});
  assert.deepEqual(second.assignment.context.sites[0].remaining,{timber:5,iron:1});
  assert.equal(second.assignment.waitingFor,undefined);
  assert.deepEqual((await b.call('get_status')).assignment,second.assignment);
  await b.call('select_duty',{duty:'constructor'},true);
  const nap=await b.call('select_duty',{wait:false,duty:'sleep'});
  assert.equal(nap.villager.resumeDuty,undefined);
  assert.equal(nap.villager.restPercent,100);
  assert.ok(!('sleepRecommended' in nap.villager));
  await b.call('select_duty',{duty:'guard',id:1},true);
  await b.call('select_duty',{wait:false,duty:'guard'});
  assert.equal((await a.call('get_status')).villager.duty,'build');
  assert.equal((await b.call('get_status')).villager.duty,'guard');
  const w=await snapshot();
  assert.equal(w.actors.filter(p=>p.agent).length,2);
  assert.equal(w.actors.filter(p=>p.task?.id===w.houses[1].id).length,1);
  assert.ok(!JSON.stringify(w).includes(a.transport.sessionId));
  // A save preserves the village work, without reviving disconnected agents.
  await fetch(url+'/world?paused=true',{method:'POST',headers:{'X-Glenmoss':'watch'}});
  const loaded=v.restore(JSON.parse(fs.readFileSync(save,'utf8')));
  assert.ok(!loaded.actors.some(p=>p.agent));
  assert.equal(loaded.next,w.next);
  await b.call('logout');
  assert.equal((await b.call('get_status')).villager.state,'not_logged_in');
  await a.close();
  assert.ok(!(await snapshot()).actors.some(p=>p.agent));
  await b.call('login',{name:'Nova'});
  await b.close();
  assert.ok(!(await snapshot()).actors.some(p=>p.agent));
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
  const status=await call('get_status');
  assert.ok(!('sleepRecommended' in status.villager));
  assert.equal(status.clock.dark,true);
  await call('select_duty',{wait:false,duty:'harvest'});
  const nap=await call('select_duty',{wait:false,duty:'sleep'});
  assert.equal(nap.villager.resumeDuty,undefined);
  for(let i=0;i<200;i++)v.tick(w);
  const part=await call('get_status');
  assert.equal(part.villager.state,'indoors');
  assert.ok(part.villager.restPercent>0);
  assert.ok(part.assignment.estimatedSeconds<nap.assignment.estimatedSeconds);
  assert.equal((await call('list_duties')).duties.length,18);
  for(let i=0;i<600&&!p.completedCycles.sleep;i++)v.tick(w);
  assert.ok(w.tick*v.step<=nap.assignment.estimatedSeconds);
  for(let i=0;i<210;i++)v.tick(w);
  const asleep=await call('get_status');
  assert.equal(asleep.villager.duty,'sleep');
  assert.equal(asleep.villager.sleeping,true);
  assert.equal(asleep.villager.idle,true);
  assert.equal(asleep.villager.restPercent,100);
  assert.deepEqual(asleep.villager.completedCycles,{sleep:1});
  assert.equal(asleep.assignment.state,'active');
  assert.equal(asleep.villager.delivered.food,0);
  const awake=await call('select_duty',{wait:false,duty:'harvest'});
  for(let i=0;i<awake.assignment.estimatedSeconds/v.step&&!p.cargo;i++)v.tick(w);
  assert.equal(p.task.job,'deliver');
  const list=await call('list_duties');
  assert.equal(list.duties.length,18);
  assert.equal(list.duties.find(d=>d.id==='harvest').state,'active');
  assert.equal(list.duties.find(d=>d.id==='guard').state,'waiting');
  const queued=await call('select_duty',{wait:false,duty:'guard'});
  assert.equal(queued.assignment.state,'waiting');
  for(let i=0;i<100&&p.cargo;i++)v.tick(w);
  const delivered=await call('get_status');
  assert.equal(delivered.villager.duty,'guard');
  assert.equal(delivered.villager.idle,false);
  assert.equal(delivered.villager.completedCycles.harvest,1);
  assert.ok(delivered.villager.delivered.food>0);
});

test('MCP explains the rest scale, serves supper, lights one lantern and reports collapse',async t=>{
  const w=v.create(3),home=w.houses[0];
  w.actors=[];w.forecast=w.nextAttack=1e6;
  v.setTimeLock(w,true);w.timeLock.seconds=0;
  const server=http.createServer(endpoint(()=>w,{token}));
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.close();server.closeAllConnections()});
  const {client,call}=await connect(t,'http://127.0.0.1:'+server.address().port);
  const tool=(await client.listTools()).tools.find(t=>t.name==='get_status');
  assert.match(tool.description,/restPercent.*100.*fully rested.*0.*exhausted/);
  await call('login',{name:'Juniper'});
  const a=w.actors[0];
  delete a.travel;a.x=home.x;a.rest=v.restMax/2;a.hunger=80;
  home.lantern.lit=false;
  const status=await call('get_status');
  assert.equal(status.villager.restPercent,50);
  assert.ok(!('sleepRecommended' in status.villager));
  for(const duty of ['eat_supper','light_lantern']){
    const {assignment}=await call('select_duty',{wait:false,duty});
    assert.equal(assignment.state,'active');
    for(let i=0;i<assignment.estimatedSeconds/v.step;i++)v.tick(w);
    const done=await call('get_status');
    assert.equal(done.villager.completedCycles[duty],1);
    assert.equal(done.villager.duty,'sleep');
  }
  assert.ok(home.lantern.lit&&a.hunger<10);
  assert.equal(w.food,9);
  assert.equal((await call('get_resources')).lanterns.monsterSpawnReductionPercent,45);
  await call('select_duty',{wait:false,duty:'guard'});
  a.rest=1;w.speed=5;v.tick(w);
  const {villager}=await call('get_status');
  assert.equal(villager.state,'incapacitated');
  assert.equal(villager.cause,'exhaustion');
  assert.equal(villager.restPercent,0);
  assert.equal(villager.secondsLeft,9);
});

test('a sleep order without shelter reports the outdoor activity even while paused',async t=>{
  const w=v.create(12),home=w.houses[0];
  w.actors=[];w.forecast=w.nextAttack=1e6;w.paused=true;home.build=9;
  const server=http.createServer(endpoint(()=>w,{token}));
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.close();server.closeAllConnections()});
  const {call}=await connect(t,'http://127.0.0.1:'+server.address().port);
  await call('login',{name:'Nim'});
  const a=w.actors[0];
  a.x=home.x;delete a.travel;
  await call('select_duty',{wait:false,duty:'guard'});
  const order=await call('select_duty',{wait:false,duty:'sleep'});
  assert.equal(order.villager.activity,'Looking for a reading spot');
  assert.equal(order.assignment.description,order.villager.activity);
  w.paused=false;
  for(let i=0;i<90;i++)v.tick(w);
  const reading=await call('get_status');
  assert.equal(reading.villager.activity,'Reading under a tree');
  assert.ok(reading.villager.idle&&!reading.villager.sleeping);
  assert.equal(reading.assignment.description,reading.villager.activity);
  assert.equal(reading.assignment.context.safeCottages,0);
  assert.equal(reading.villager.task,null);
  home.build=10;
  for(let i=0;i<90;i++)v.tick(w);
  const indoors=await call('get_status');
  assert.equal(indoors.villager.state,'indoors');
  assert.ok(indoors.villager.idle&&indoors.villager.sleeping);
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
  a.x=w.houses[0].x;delete a.travel;
  await call('select_duty',{wait:false,duty:'sleep'});
  const run=n=>{for(let i=0;i<n;i++)v.tick(w)};
  run(110);
  const p=v.joinVillage(w,'Sol');
  Object.assign(p,{x:a.x-14,travel:undefined,duty:'sleep',life:0,down:v.woundTicks});
  const tree=w.trees.find(t=>t.x===-56);
  Object.assign(tree,{fire:30,fireAge:0,spread:true});
  run(8);
  const jobs=(await call('list_duties')).duties;
  assert.equal(jobs.find(d=>d.id==='rescue').context.patients[0].name,'Sol');
  assert.equal(jobs.find(d=>d.id==='fight_fire').context.fires[0].bucketsRemaining,1);
  assert.equal((await call('get_status')).villager.sleeping,true);
  assert.equal(p.tendedAt,undefined);
  await call('select_duty',{wait:false,duty:'rescue'});
  run(1);
  const aid=await call('get_status');
  assert.equal(aid.assignment.state,'active');
  assert.equal(aid.assignment.context.patients[0].helper,'Aster');
  run(25);
  assert.equal(p.down,0);
  assert.equal(a.completedCycles.rescue,1);
  assert.equal(tree.fire,30);
  await call('select_duty',{wait:false,duty:'fight_fire'});
  run(1);
  const fire=await call('get_status');
  assert.equal(fire.assignment.state,'active');
  assert.deepEqual(fire.assignment.context.fires[0].responders,['Aster']);
  run(100);
  const out=await call('get_status');
  assert.equal(out.villager.completedCycles.fight_fire,1);
  assert.equal(out.villager.lastCompletedDuty,'fight_fire');
  assert.equal(out.villager.idle,true);
  assert.equal(out.assignment.id,'sleep');
  assert.deepEqual((await call('list_duties')).duties.find(d=>d.id==='fight_fire').context.fires,[]);
  assert.ok(tree.soakedUntil>w.tick);
});

test('a dead visitor can rejoin and abandoned HTTP sessions release their workers',async t=>{
  const w=v.create(121);
  const server=http.createServer(endpoint(()=>w,{token,idleMs:600}));
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.close();server.closeAllConnections()});
  const a=await connect(t,'http://127.0.0.1:'+server.address().port);
  await a.call('login',{name:'Quill'});
  const p=w.actors.find(a=>a.agent);
  p.down=1;p.life=0;
  v.tick(w);
  assert.equal((await a.call('get_status')).villager.state,'dead');
  assert.equal((await a.call('list_duties')).duties.length,18);
  await a.call('select_duty',{duty:'sleep'},true);
  await a.call('login',{name:'Quill'});
  assert.ok(w.actors.some(b=>b.agent&&b.id!==p.id));
  for(let i=0;i<40&&w.actors.some(a=>a.agent);i++)await delay(50);
  assert.ok(!w.actors.some(a=>a.agent));
});

async function manualValley(t){
  const w=v.create(11);
  v.setTimeLock(w,true);
  w.forecast=w.nextAttack=1e6;w.actors=[];w.crops=[w.crops[0]];
  const server=http.createServer(endpoint(()=>w,{token}));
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
  return {w,url,join,run:n=>{for(let i=0;i<n;i++)v.tick(w)}};
}
async function until(condition){
  for(let i=0;i<200&&!condition();i++)await delay(10);
  assert.ok(condition(),'MCP request did not reach expected state');
}

test('select_duty waits for delivery, keeps status available and observes full rest only once',{timeout:5000},async t=>{
  const {w,join,run}=await manualValley(t);
  const {a,call}=await join('Juniper');
  const order=call('select_duty',{duty:'harvest'});
  await until(()=>a.duty==='harvest');
  run(28);
  const mid=await call('get_status');
  assert.equal(mid.villager.task,'deliver');
  assert.equal(mid.villager.delivered.food,0);
  run(60);
  const done=await order;
  assert.equal(done.clock.tick,w.tick);
  assert.equal(done.outcome,'completed');
  assert.equal(done.requestedDuty,'harvest');
  assert.equal(done.completedDuty,'harvest');
  assert.equal(done.villager.delivered.food,1);
  assert.equal(done.villager.completedCycles.harvest,1);
  assert.equal(done.assignment.id,'sleep');
  await call('select_duty',{duty:'guard',wait:false});
  a.rest=v.restMax/2;
  const nap=call('select_duty',{duty:'sleep'});
  await until(()=>a.duty==='sleep');
  run(450);
  for(const result of [await nap,await call('select_duty',{duty:'sleep'})]){
    assert.equal(result.outcome,'completed');
    assert.equal(result.completedDuty,'sleep');
    assert.equal(result.villager.restPercent,100);
    assert.equal(result.villager.sleeping,true);
    assert.equal(result.villager.completedCycles.sleep,1);
  }
});

test('auto waits through a queued delivery and credits only its own job',{timeout:5000},async t=>{
  const {w,join,run}=await manualValley(t);
  const {a,call}=await join('Elmwood');
  await call('select_duty',{duty:'harvest',wait:false});
  run(28);
  assert.ok(a.cargo);
  const auto=call('select_duty',{duty:'auto'});
  await until(()=>a.autoAfterTrip);
  for(let i=0;i<100&&a.cargo;i++)run(1);
  const afterTrip=await call('get_status');
  assert.equal(afterTrip.villager.completedCycles.harvest,1);
  assert.equal(afterTrip.villager.duty,'auto');
  for(let i=0;i<1000&&a.duty==='auto';i++)run(1);
  assert.equal(a.duty,'sleep');
  const done=await auto;
  assert.equal(done.requestedDuty,'auto');
  assert.equal(done.outcome,'completed');
  assert.equal(done.completedDuty,a.lastCompletedDuty);
  assert.equal(done.clock.tick,w.tick);
});

test('waiting orders can be superseded, interrupted or ended by logout',{timeout:5000},async t=>{
  const {join,run}=await manualValley(t);
  const {a,call}=await join('Birch');
  const standby=call('select_duty',{duty:'fight_fire'});
  await until(()=>a.duty==='fight_fire');
  await call('select_duty',{duty:'unknown'},true);
  const guard=call('select_duty',{duty:'guard'});
  assert.equal((await standby).outcome,'reassigned');
  a.rest=1;run(1);
  const interrupted=await guard;
  assert.equal(interrupted.outcome,'incapacitated');
  assert.equal(interrupted.villager.cause,'exhaustion');
  assert.equal(interrupted.completedDuty,undefined);
  a.down=0;a.rest=v.restMax;a.life=10;
  const rescue=call('select_duty',{duty:'rescue'});
  await until(()=>a.duty==='rescue');
  await call('logout');
  assert.equal((await rescue).outcome,'logged_out');
});

// Speed up the server's wait timers only. MCP requests, SSE streams and
// the stdio bridge still run over the real SDK transports.
function dutyClock(t){
  let now=performance.now();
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
  for(const [duty,progressToken] of [['fight_fire','job-1'],['rescue',0]]){
    const id='order-'+duty;
    const stream=post({id,method:'tools/call',params:{
      name:'select_duty',arguments:{duty},_meta:{progressToken}
    }});
    await until(()=>a.duty===duty);
    advance(20_000);
    const response=await stream;
    assert.match(response.headers.get('content-type'),/text\/event-stream/);
    const cancel=await post({method:'notifications/cancelled',params:{requestId:id}});
    assert.equal(cancel.status,202);
    const events=(await response.text()).split('\n').filter(s=>s.startsWith('data:')).map(s=>JSON.parse(s.slice(5)));
    assert.equal(events.length,1);
    assert.equal(events[0].method,'notifications/progress');
    assert.equal(events[0].params.progressToken,progressToken);
    assert.match(events[0].params.message,/waiting/);
    assert.equal((await call('get_status')).villager.duty,duty);
  }
});

for(const stdio of [false,true]){
  const mode=stdio?'stdio':'HTTP';
  test(mode+' streams live progress every 20 real seconds only to the requesting call',{timeout:6000},async t=>{
    const {w,join,run}=await manualValley(t);
    const {a,client,call}=await join('Mae',stdio);
    const advance=dutyClock(t);
    w.paused=true;
    const updates=[];
    const order=client.callTool({name:'select_duty',arguments:{duty:'harvest'}},undefined,{
      onprogress:p=>updates.push(p),resetTimeoutOnProgress:true
    });
    await until(()=>a.duty==='harvest');
    advance(19_999);
    assert.equal(updates.length,0);
    advance(1);
    await until(()=>updates.length===1);
    assert.equal(updates[0].progress,20);
    assert.match(updates[0].message,/harvest.*paused/);
    assert.equal(updates[0].total,undefined);
    w.paused=false;w.speed=5;
    run(28);
    assert.ok(a.cargo);
    advance(20_000);
    await until(()=>updates.length===2);
    assert.equal(updates[1].progress,40);
    assert.match(updates[1].message,/active.*remaining/);
    assert.ok(updates[1].total>40);
    advance(20_000);
    await until(()=>updates.length===3);
    assert.equal(updates[2].progress,60);
    run(60);
    advance(100);
    const done=(await order).structuredContent;
    assert.equal(done.outcome,'completed');
    assert.equal(done.completedDuty,'harvest');
    assert.equal(done.elapsedSeconds,60);
    advance(40_000);
    assert.equal((await call('get_status')).villager.completedCycles.harvest,1);
    assert.equal(updates.length,3);
  });

  test(mode+' without a progress token returns after 50s and leaves the job running',{timeout:6000},async t=>{
    const {w,join,run}=await manualValley(t);
    const {a,call}=await join('Skye',stdio);
    const advance=dutyClock(t);
    w.paused=true;
    const order=call('select_duty',{duty:'harvest'});
    await until(()=>a.duty==='harvest');
    advance(50_000);
    const result=await order;
    assert.equal(result.outcome,'in_progress');
    assert.equal(result.elapsedSeconds,50);
    assert.equal(result.completedDuty,undefined);
    assert.equal(result.assignment.id,'harvest');
    assert.equal(result.clock.paused,true);
    w.paused=false;
    run(120);
    const done=await call('get_status');
    assert.equal(done.villager.completedCycles.harvest,1);
    assert.equal(done.villager.idle,true);
  });
}
