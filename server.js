// The server owns the simulation clock and the disk save. Clients animate between snapshots.
const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const {performance}=require('node:perf_hooks');
const Glenmoss=require('./src/world');
const {version}=require('./package.json');
const bundle=require('./bundle');
const {serverOptions,urlHost,limitPeer}=require('./src/access');
const {perPeer,limitConnections}=require('./src/limits');
const port=Number(process.env.PORT||3000);
let options;
try{options=serverOptions(process.argv.slice(2),process.env)}
catch(err){console.error(err.message);process.exit(1)}
const {host,canControl,canUseMcp,standalone,visitorsOnly,enableMcp}=options;
if(enableMcp){
  try{require.resolve('@modelcontextprotocol/sdk/server/mcp.js');require.resolve('zod')}
  catch{
    console.error('Install the optional MCP tools with npm ci, then repeat this command.');
    process.exit(1);
  }
}
// Keep the default server and standalone viewer dependency-free.
const mcp=enableMcp&&require('./mcp/http').endpoint(()=>{startWorld();advance();return w},{canControl:canUseMcp});
const page=bundle(!standalone,visitorsOnly);
const filename=visitorsOnly?'valley-visitors.json':'valley.json';
const save=path.resolve(process.env.GLENMOSS_SAVE||process.env.MOSSVALE_SAVE||path.join(__dirname,filename));
// Check the mode before advertising the endpoint or writing anything.
// The first viewer request or MCP tool call loads the world.
let saved,lastSave;
if(!standalone&&fs.existsSync(save)){
  try{
    lastSave=fs.readFileSync(save,'utf8');
    saved=JSON.parse(lastSave);
  }catch{
    console.error('Could not read the Glenmoss save at',save);
    process.exit(1);
  }
  if(!Array.isArray(saved?.actors)||!!saved.visitorsOnly!==visitorsOnly||
      (visitorsOnly&&saved.actors.some(a=>a.group==='person'))){
    console.error('Save does not match the requested village mode. Use a separate GLENMOSS_SAVE or the default save for this mode.');
    process.exit(1);
  }
  try{Glenmoss.validateSave(saved)}catch(err){
    console.error('Could not load',save,'·',err.message);
    process.exit(1);
  }
}
let w, timer, last, fraction=0;
function persist(){
  if(!w)return;
  try{
    // A session can end without notice. Persist its work, never a visitor
    // that no client will be able to control after a restart.
    const snapshot={...w,actors:w.actors.filter(a=>!a.agent)};
    // Return each departing visitor's unused portion in the save only.
    for(const a of w.actors)if(a.agent&&a.ration)snapshot.food++;
    if(snapshot.visitorsOnly)Glenmoss.setPaused(snapshot);
    const data=JSON.stringify(snapshot);
    if(data===lastSave)return;
    fs.writeFileSync(save+'.new',data,{mode:0o600});
    fs.renameSync(save+'.new',save);
    lastSave=data;
  } catch(err){console.error('Unable to save',err.message)}
}
function advance(){
  const now=performance.now();
  if(w.localClock)Glenmoss.refreshClock(w);
  Glenmoss.refreshSeason(w);
  if(!w.paused) fraction+=Math.min(3000,now-last)*w.speed;
  last=now;
  // The last visitor can die partway through a batch at high speed.
  while(fraction>=100&&!w.paused){Glenmoss.tick(w);fraction-=100}
  if(w.autoPaused)fraction=0;
}
function startWorld(){
  if(w)return;
  if(saved){
    if(saved.version===1&&!fs.existsSync(save+'.v1'))fs.copyFileSync(save,save+'.v1');
    w=Glenmoss.restore(saved);
    saved=null;
  }else w=Glenmoss.create(undefined,{visitorsOnly});
  last=performance.now();
  timer=setInterval(advance,50);
  // Only a new world, the fixed checkpoint and shutdown can write to disk.
  // Requests never reschedule a checkpoint, even if settings keep changing.
  if(lastSave===undefined)persist();
  setInterval(persist,10000).unref();
}
// One viewer follows active visitors at up to 20 snapshots per second.
// Reading, changing settings and MCP have independent allowances.
const pageAllowed=perPeer(2,8),snapshotAllowed=perPeer(150,180),changeAllowed=perPeer(2,10);
// Bound incoming requests, without timing out long MCP replies or event streams.
const server=http.createServer({
  maxHeaderSize:16*1024,headersTimeout:10000,requestTimeout:20000,connectionsCheckingInterval:1000
},(req,res)=>{
  const send=(code,type,data)=>{
    res.writeHead(code,{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
    res.end(data);
  };
  const slowDown=()=>{
    res.setHeader('Retry-After','1');
    send(429,'text/plain','Too many requests. Try again shortly.');
  };
  const peer=limitPeer(req.socket,req.headers);
  let url;
  try{url=new URL(req.url,'http://localhost')}catch{return send(400,'text/plain','Bad request')}
  // Only MCP POSTs accept a body. World controls use the query string.
  if((req.headers['transfer-encoding']||Number(req.headers['content-length'])>0)&&
     !(mcp&&url.pathname==='/mcp'&&req.method==='POST')){
    res.setHeader('Connection','close');
    return send(413,'text/plain','Unexpected request body');
  }
  if(req.method==='GET'&&['/','/index.html'].includes(url.pathname))
    return pageAllowed(peer)?send(200,'text/html',page):slowDown();
  if(req.method==='GET'&&url.pathname==='/favicon.ico')return send(204,'image/png','');
  if(mcp&&url.pathname==='/mcp')return mcp(req,res,peer);
  if(!standalone&&url.pathname==='/world'&&['GET','POST'].includes(req.method)){
    if(req.method==='GET'&&!snapshotAllowed(peer))return slowDown();
    res.setHeader('Cross-Origin-Resource-Policy','same-origin');
    res.setHeader('X-Glenmoss-Version',version);
    if(enableMcp)res.setHeader('X-Glenmoss-MCP','1');
    const control=canControl(req);
    res.setHeader('X-Glenmoss-Access',control?'control':'read-only');
    if(req.method==='POST'){
      if(!control||req.headers['x-glenmoss']!=='watch')return send(403,'text/plain','Forbidden');
      if(!changeAllowed(peer))return slowDown();
    }
    try{
      startWorld();advance();
      if(req.method==='POST'){
        const seasonMode=url.searchParams.get('seasonMode'),clockMode=url.searchParams.get('clockMode');
        const timeLock=url.searchParams.get('timeLock');
        const speed=url.searchParams.get('speed'),paused=url.searchParams.get('paused');
        if(speed!==null&&!['1','2','5','10'].includes(speed))
          return send(400,'text/plain','Invalid speed');
        if(paused!==null&&!['true','false'].includes(paused))
          return send(400,'text/plain','Invalid pause state');
        if(timeLock!==null&&!['true','false'].includes(timeLock))
          return send(400,'text/plain','Invalid time lock');
        if(seasonMode!==null&&!['cycle','north','south'].includes(seasonMode))
          return send(400,'text/plain','Invalid season mode');
        const zone=url.searchParams.get('timeZone');
        try{
          if(clockMode!==null){
            if(clockMode==='local'&&!zone&&!w.timeZone)return send(400,'text/plain','Missing time zone');
            Glenmoss.setClockMode(w,clockMode,new Date(),w.timeZone??zone);
          }else if(zone==='auto'){
            const device=url.searchParams.get('deviceZone');
            if(!device)return send(400,'text/plain','Missing device time zone');
            Glenmoss.setTimeZone(w,null,new Date(),device);
          }else if(zone!==null)Glenmoss.setTimeZone(w,zone);
        }catch(err){
          if(err instanceof RangeError)return send(400,'text/plain','Invalid clock mode or time zone');
          throw err;
        }
        if(seasonMode!==null)Glenmoss.setSeasonMode(w,seasonMode);
        if(timeLock!==null)Glenmoss.setTimeLock(w,timeLock==='true');
        if(speed!==null)w.speed=Number(speed);
        if(paused!==null)Glenmoss.setPaused(w,paused==='true');
      }
      return send(200,'application/json',JSON.stringify(mcp?mcp.snapshot(w):w));
    }catch(err){console.error(err.message);return send(500,'text/plain','Could not load the world. Check the server terminal.')}
  }
  send(404,'text/plain','Not found');
});
// Enforce the byte limit above instead of silently dropping late headers
// (including Origin or X-Forwarded-For) at Node's header count limit.
server.maxHeadersCount=0;
limitConnections(server);
server.listen(port,host,()=>{
  const local=!host||host==='0.0.0.0'?'127.0.0.1':host==='::'?'::1':host;
  const base='http://'+urlHost(local)+':'+server.address().port;
  console.log('Glenmoss is ready at '+base);
  if(!host||host==='0.0.0.0'||host==='::')
    console.log('Listening on all interfaces. Anyone who can reach this port can view the world and visitor chat.');
  if(visitorsOnly)console.log('MCP visitors only · '+save);
  if(mcp)console.log('MCP · '+base+'/mcp');
});
for (const signal of ['SIGINT','SIGTERM']){
  process.on(signal,()=>{clearInterval(timer);persist();server.close();process.exit(0)});
}
