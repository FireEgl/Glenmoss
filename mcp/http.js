'use strict';
const {randomUUID,timingSafeEqual}=require('node:crypto');
const {StreamableHTTPServerTransport}=require('@modelcontextprotocol/sdk/server/streamableHttp.js');
const {isInitializeRequest}=require('@modelcontextprotocol/sdk/types.js');
const {villageSession,displayName}=require('./tools');
const {viewerActor}=require('./visitor');
const {onTick}=require('../src/world');
const {access,limitPeer}=require('../src/access');
const {perPeer,capacity}=require('../src/limits');
const {requestLimits,requestsPerSecond}=require('./limits');
const reconnectMs=300_000;
const maxBody=64*1024;

function authorized(token,header){
  if(!token)return true;
  const expected=Buffer.from('Bearer '+token),actual=Buffer.from(header||'');
  return expected.length===actual.length&&timingSafeEqual(expected,actual);
}

// The MCP route is opt-in and defaults to loopback. Each initialize gets a fresh
// protocol server, transport and villager. SSE reconnects keep the same visit.
function endpoint(getWorld,{canControl=access().canControl,token=process.env.GLENMOSS_MCP_TOKEN,
  idleMs=30*60*1000,disconnectMs=reconnectMs}={}){
  const sessions=new Map(),departures=new Map();
  const slots=capacity(2,256),checkMessages=requestLimits();
  // Bound HTTP traffic before parsing. Two sessions can each open an
  // alert stream and send an initialized notification alongside the RPCs.
  const allowHttp=perPeer(requestsPerSecond,requestsPerSecond+4);
  function open(id,peer){
    const visit=villageSession(getWorld,departures,owner=>{
      if(peer===null)return true;
      for(const other of sessions.values()){
        const actor=other.visit.visitor;
        if(other.peer===peer&&actor&&!actor.dead&&actor!==owner)return false;
      }
      return true;
    });
    function release(){
      sessions.delete(id);
      slots.release(id);
    }
    const {server,leave,disconnect}=visit;
    // Use the SDK's SSE mode to stream progress and the result on one POST.
    const transport=new StreamableHTTPServerTransport({
      sessionIdGenerator:()=>id,
      enableJsonResponse:false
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
      release();
      const previous=visit.detach();
      server.close().catch(err=>console.error('MCP session close failed:',err.message));
      return previous;
    }
    const session={peer,visit,server,transport,track(res,body){
      endGrace();
      expireAfter(idleMs);
      openResponses++;
      res.once('close',()=>{
        openResponses--;
        // The SDK keeps a separate GET stream for alerts. Completed POSTs
        // and individual cancelled waits are normal parts of a visit.
        if(res.writableFinished||sessions.get(id)!==session)return;
        for(const call of Array.isArray(body)?body:[body]){
          if(call?.method==='tools/call')disconnect(call.id);
        }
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
          departures.set(owner,{peer,until,take(){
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
      release();
      leave();
      endGrace();
    };
    sessions.set(id,session);
    return session;
  }

  async function handle(req,res,peer=limitPeer(req.socket,req.headers)){
    function reject(status,message,seconds=1){
      if(!req.complete)res.setHeader('Connection','close');
      if(status===429){
        res.setHeader('Retry-After',String(seconds));
        // Some MCP hosts show the JSON error without HTTP headers.
        if(seconds>1)message+=' Retry in '+seconds+' seconds.';
      }
      res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});
      res.end(JSON.stringify({jsonrpc:'2.0',id:null,error:{code:-32000,message}}));
    }
    if(!canControl(req))return reject(403,'MCP requires a trusted direct connection');
    if(!authorized(token,req.headers.authorization)){
      res.setHeader('WWW-Authenticate','Bearer');
      return reject(401,'Bearer token required');
    }
    if(!['GET','POST','DELETE'].includes(req.method))return reject(405,'Unsupported method');
    const id=req.headers['mcp-session-id'];
    let session=sessions.get(id);
    function canResume(name,time){
      if(!session||typeof name!=='string')return false;
      const key=displayName(name).toLowerCase();
      for(const [actor,grace] of departures){
        if(grace.peer!==peer||time>=grace.until||actor.dead||actor.kind.toLowerCase()!==key)continue;
        // Bind the exemption to this handoff via the SDK's server-side
        // request context. A client cannot supply it in tool arguments.
        req.auth={...req.auth,extra:{...req.auth?.extra,reconnect:grace}};
        return true;
      }
      return false;
    }
    // Denied clients do not spend a proxy's authenticated allowance.
    // Keep deletion available to sessions which hit a limit.
    if(!(session?.peer===peer&&req.method==='DELETE')&&!allowHttp(peer))return reject(429,'Too many MCP requests');
    if(id!==undefined&&session?.peer!==peer)return reject(404,'Session expired. Initialize a new connection.');
    try{
      let body;
      if(req.method==='POST'){
        if(Number(req.headers['content-length'])>maxBody)return reject(413,'Request too large');
        const chunks=[];
        let bytes=0;
        for await(const chunk of req){
          bytes+=chunk.length;
          if(bytes>maxBody)return reject(413,'Request too large');
          chunks.push(chunk);
        }
        try{body=JSON.parse(Buffer.concat(chunks).toString('utf8'))}
        catch{return reject(400,'Invalid JSON')}
        // The SDK's initialized notification and GET event stream are
        // transport setup. Only the initialize request spends an RPC slot.
        if(!session||body?.method!=='notifications/initialized'){
          const issue=checkMessages(peer,body,canResume);
          if(issue)return reject(...issue);
        }
      }
      if(!session){
        if(!body||!isInitializeRequest(body))return reject(400,'Initialize MCP before calling tools');
        // Reserve before the first await, including during SDK setup.
        const key=randomUUID(),full=slots.claim(key,peer);
        if(full===429)return reject(429,'At most two sessions per IP. Close an unused session first.');
        if(full===503)return reject(503,'Too many sessions');
        try{session=open(key,peer)}catch(err){slots.release(key);throw err}
        await session.server.connect(session.transport);
      }
      // A handoff may have retired this session while reading a POST.
      if(id!==undefined&&sessions.get(id)!==session)return reject(404,'Session expired. Initialize a new connection.');
      if(req.method!=='DELETE')session.track(res,body);
      await session.transport.handleRequest(req,res,body);
      if(!session.transport.sessionId)await session.server.close();
    }catch(err){
      if(session&&!session.transport.sessionId)await session.server.close();
      if(req.destroyed&&!req.complete)return;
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
