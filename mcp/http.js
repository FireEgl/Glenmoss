'use strict';
const {randomUUID,timingSafeEqual}=require('node:crypto');
const {StreamableHTTPServerTransport}=require('@modelcontextprotocol/sdk/server/streamableHttp.js');
const {isInitializeRequest}=require('@modelcontextprotocol/sdk/types.js');
const {villageSession}=require('./tools');
const {viewerActor}=require('./visitor');
const {onTick}=require('../src/world');
const reconnectMs=300_000;

function authorized(token,header){
  if(!token)return true;
  const expected=Buffer.from('Bearer '+token),actual=Buffer.from(header||'');
  return expected.length===actual.length&&timingSafeEqual(expected,actual);
}

// The MCP route is opt-in and loopback only. Each initialize gets a fresh
// protocol server, transport and villager. SSE reconnects keep the same visit.
function endpoint(getWorld,{token=process.env.GLENMOSS_MCP_TOKEN,idleMs=30*60*1000,disconnectMs=reconnectMs}={}){
  const sessions=new Map(),departures=new Map();
  function open(){
    const visit=villageSession(getWorld,departures);
    const {server,leave,disconnect}=visit;
    // Use the SDK's SSE mode to stream progress and the result on one POST.
    const transport=new StreamableHTTPServerTransport({
      sessionIdGenerator:randomUUID,
      enableJsonResponse:false,
      onsessioninitialized:id=>sessions.set(id,session)
    });
    let timer,finishGrace,openResponses=0;
    function expireAfter(ms){
      clearTimeout(timer);
      timer=setTimeout(()=>server.close(),ms);
      timer.unref();
    }
    function endGrace(){
      finishGrace?.();
      finishGrace=undefined;
    }
    // Make the expired transport unusable before handing off its visit.
    // Its eventual onclose must never log out the new owner.
    function retire(){
      clearTimeout(timer);
      endGrace();
      sessions.delete(transport.sessionId);
      const previous=visit.detach();
      server.close().catch(err=>console.error('MCP session close failed:',err.message));
      return previous;
    }
    const session={server,transport,track(res,body){
      endGrace();
      expireAfter(idleMs);
      openResponses++;
      res.once('close',()=>{
        openResponses--;
        // The SDK keeps a separate GET stream for alerts. Completed POSTs
        // and individual cancelled waits are normal parts of a visit.
        if(res.writableFinished||sessions.get(transport.sessionId)!==session)return;
        if(body?.method==='tools/call')disconnect(body.id);
        if(openResponses)return;
        // An abrupt exit drops the final stream without sending DELETE.
        // The same session may reconnect, or a fresh login can reclaim
        // this visit by name while all of its streams are disconnected.
        const owner=visit.visitor,graceMs=Math.min(idleMs,disconnectMs);
        if(owner){
          const w=getWorld();
          if(owner.dead)return retire().leave(w);
          const stop=onTick(w,()=>{if(owner.dead)retire().leave(w)});
          finishGrace=()=>{stop();departures.delete(owner)};
          const until=performance.now()+graceMs;
          departures.set(owner,{until,take(){
            const previous=retire();
            if(performance.now()<until)return previous;
            previous.leave(w);
          }});
        }
        expireAfter(graceMs);
      });
    }};
    transport.onclose=()=>{
      clearTimeout(timer);
      sessions.delete(transport.sessionId);
      leave();
      endGrace();
    };
    return session;
  }

  async function handle(req,res){
    function reject(status,message){
      res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});
      res.end(JSON.stringify({jsonrpc:'2.0',id:null,error:{code:-32000,message}}));
    }
    const host=req.headers.host,port=req.socket.localPort;
    if(!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress)||
       !['127.0.0.1','localhost','[::1]'].some(ip=>host===ip+':'+port||(port===80&&ip===host))||
       (req.headers.origin!==undefined&&req.headers.origin!=='http://'+host)||
       req.headers['sec-fetch-site']==='cross-site')return reject(403,'Local MCP clients only');
    if(!authorized(token,req.headers.authorization)){
      res.setHeader('WWW-Authenticate','Bearer');
      return reject(401,'Bearer token required');
    }
    if(!['GET','POST','DELETE'].includes(req.method))return reject(405,'Unsupported method');
    const id=req.headers['mcp-session-id'];
    let session=sessions.get(id);
    if(id!==undefined&&!session)return reject(404,'Session expired. Initialize a new connection.');
    try{
      let body;
      if(req.method==='POST'){
        const chunks=[];
        let bytes=0;
        for await(const chunk of req){
          bytes+=chunk.length;
          if(bytes>65536)return reject(413,'Request too large');
          chunks.push(chunk);
        }
        try{body=JSON.parse(Buffer.concat(chunks).toString('utf8'))}
        catch{return reject(400,'Invalid JSON')}
      }
      if(!session){
        if(!body||!isInitializeRequest(body))return reject(400,'Initialize MCP before calling tools');
        if(sessions.size>=32)return reject(503,'Too many sessions');
        session=open();
        await session.server.connect(session.transport);
      }
      // A handoff may have retired this session while reading a POST.
      if(id!==undefined&&sessions.get(id)!==session)return reject(404,'Session expired. Initialize a new connection.');
      if(req.method!=='DELETE')session.track(res,body);
      await session.transport.handleRequest(req,res,body);
      if(!session.transport.sessionId)await session.server.close();
    }catch(err){
      if(session&&!session.transport.sessionId)await session.server.close();
      if(!res.headersSent)reject(500,'MCP request failed');
      else res.end();
      console.error('Glenmoss MCP request failed:',err.message);
    }
  }
  // Keep real-time connection data out of the simulation, saves and MCP
  // replies. The viewer only needs seconds left, even on a paused clock.
  handle.snapshot=w=>{
    if(!w.actors.some(a=>a.agent))return w;
    const now=performance.now();
    return {...w,actors:w.actors.map(a=>{
      if(!a.agent)return a;
      const visitor=viewerActor(a),grace=departures.get(a);
      if(grace)visitor.reconnectSeconds=Math.ceil(Math.max(0,grace.until-now)/1000);
      return visitor;
    })};
  };
  return handle;
}
module.exports={endpoint,reconnectMs};
