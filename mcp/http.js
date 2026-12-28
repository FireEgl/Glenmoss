'use strict';
const {randomUUID,timingSafeEqual}=require('node:crypto');
const {StreamableHTTPServerTransport}=require('@modelcontextprotocol/sdk/server/streamableHttp.js');
const {isInitializeRequest}=require('@modelcontextprotocol/sdk/types.js');
const {villageSession}=require('./tools');

function authorized(token,header){
  if(!token)return true;
  const expected=Buffer.from('Bearer '+token),actual=Buffer.from(header||'');
  return expected.length===actual.length&&timingSafeEqual(expected,actual);
}

// The MCP route is opt-in and loopback only. Each initialize gets a fresh
// protocol server, transport and villager. SSE reconnects keep the same visit.
function endpoint(getWorld,{token=process.env.GLENMOSS_MCP_TOKEN,idleMs=30*60*1000}={}){
  const sessions=new Map();
  function open(){
    const {server,leave,disconnect}=villageSession(getWorld);
    // Use the SDK's SSE mode to stream progress and the result on one POST.
    const transport=new StreamableHTTPServerTransport({
      sessionIdGenerator:randomUUID,
      enableJsonResponse:false,
      onsessioninitialized:id=>sessions.set(id,session)
    });
    let timer;
    const session={server,transport,disconnect,touch(){
      clearTimeout(timer);
      timer=setTimeout(()=>server.close(),idleMs);
      timer.unref();
    }};
    transport.onclose=()=>{
      clearTimeout(timer);
      sessions.delete(transport.sessionId);
      leave();
    };
    return session;
  }

  return async function handle(req,res){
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
      session.touch();
      if(body?.method==='tools/call'&&['select_duty','get_status'].includes(body.params?.name)){
        res.once('close',()=>{
          if(!res.writableFinished)session.disconnect(body.id);
        });
      }
      await session.transport.handleRequest(req,res,body);
      if(!session.transport.sessionId)await session.server.close();
    }catch(err){
      if(session&&!session.transport.sessionId)await session.server.close();
      if(!res.headersSent)reject(500,'MCP request failed');
      else res.end();
      console.error('Glenmoss MCP request failed:',err.message);
    }
  };
}
module.exports={endpoint};
