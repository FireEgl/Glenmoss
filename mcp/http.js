'use strict';
const {randomUUID,timingSafeEqual}=require('node:crypto');
const {StreamableHTTPServerTransport}=require('@modelcontextprotocol/sdk/server/streamableHttp.js');
const {isInitializeRequest}=require('@modelcontextprotocol/sdk/types.js');
const {villageSession}=require('./tools');
const {viewerActor}=require('./visitor');
const {onTick}=require('../src/world');
const {access}=require('../src/access');
const {perPeer}=require('../src/limits');
const reconnectMs=300_000;
const maxBody=64*1024;
const maxMessages=100,messagesPerSecond=20;
// Leave room for all six clients to initialize, log in and reconnect,
// or for one client to try the full duty list with reasons.
const maxActions=24,actionsPerSecond=2;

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
  const allowRequest=perPeer(messagesPerSecond,maxMessages);
  const allowJoin=perPeer(actionsPerSecond,maxActions),allowPublicText=perPeer(actionsPerSecond,maxActions);

  // Charge every message before dispatching any part of a batch. The
  // first message has already been counted before reading the body.
  function checkMessages(socket,body){
    const messages=Array.isArray(body)?body:[body];
    if(messages.length>maxMessages)return [413,'Too many MCP messages in one request'];
    if(messages.length>1&&!allowRequest(socket,messages.length-1))
      return [429,'Too many MCP requests',Math.ceil(messages.length/messagesPerSecond)];
    let joins=0,publicText=0;
    for(const message of messages){
      if(message?.method==='initialize')joins++;
      if(message?.method!=='tools/call')continue;
      const params=message.params;
      if(params?.name==='login')joins++;
      if(params?.name==='say'||(params?.name==='select_duty'&&params.arguments?.reason!==undefined))publicText++;
    }
    if(joins>maxActions||publicText>maxActions)return [413,'Too many logins or public messages in one request'];
    if(joins&&!allowJoin(socket,joins))return [429,'Too many connections or logins',Math.ceil(joins/actionsPerSecond)];
    if(publicText&&!allowPublicText(socket,publicText))
      return [429,'Too many messages or duty reasons',Math.ceil(publicText/actionsPerSecond)];
  }
  function open(peer){
    const id=randomUUID();
    const visit=villageSession(getWorld,departures);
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
      sessions.delete(id);
      const previous=visit.detach();
      server.close().catch(err=>console.error('MCP session close failed:',err.message));
      return previous;
    }
    const session={peer,server,transport,track(res,body){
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
      sessions.delete(id);
      leave();
      endGrace();
    };
    // Reserve a place before the first await. Parallel initializations
    // count toward both limits, including while the SDK checks the request.
    sessions.set(id,session);
    return session;
  }

  async function handle(req,res){
    function reject(status,message,seconds=1){
      if(!req.complete)res.setHeader('Connection','close');
      if(status===429)res.setHeader('Retry-After',String(seconds));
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
    // Denied clients do not spend a proxy's authenticated allowance.
    // Keep deletion available to sessions which hit a limit.
    if(!(session&&req.method==='DELETE')&&!allowRequest(req.socket))return reject(429,'Too many MCP requests');
    if(id!==undefined&&!session)return reject(404,'Session expired. Initialize a new connection.');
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
        const issue=checkMessages(req.socket,body);
        if(issue)return reject(...issue);
      }
      if(!session){
        if(!body||!isInitializeRequest(body))return reject(400,'Initialize MCP before calling tools');
        if(sessions.size>=32)return reject(503,'Too many sessions');
        const peer=req.socket.remoteAddress;
        if([...sessions.values()].filter(s=>s.peer===peer).length>=12)
          return reject(429,'At most 12 sessions per address. Close an unused session first.');
        session=open(peer);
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
