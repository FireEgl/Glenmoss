'use strict';

const requestsPerSecond=3,loginMs=60_000,sayMs=15_000;

// Address limits survive session deletion and reconnects. Check the
// whole batch before allowing any tool to change the world.
function requestLimits(now=()=>performance.now()){
  const peers=new Map();
  return (peer,body,canResume)=>{
    if(peer===null)return;
    const messages=Array.isArray(body)?body:[body];
    if(messages.length>requestsPerSecond)return [413,'Send at most three MCP requests per batch.'];
    let login,say=false;
    for(const msg of messages){
      if(msg?.method!=='tools/call')continue;
      if(msg.params?.name==='login'){
        if(login)return [413,'Send only one login per batch.'];
        login=msg;
      }
      if(msg.params?.name==='say'){
        if(say)return [413,'Send only one say per batch.'];
        say=true;
      }
    }
    const time=now();
    let usage=peers.get(peer);
    if(!usage){
      if(peers.size>=1024)return [503,'Too many clients. Try again shortly.'];
      const expiry=setTimeout(()=>peers.delete(peer),loginMs);
      usage={requests:[],login:0,say:0,expiry:expiry.unref()};
      peers.set(peer,usage);
    }
    // A rolling second avoids a double burst at a clock boundary.
    usage.requests=usage.requests.filter(t=>time-t<1000);
    // Report the longest applicable delay so a retry need not hit a
    // second cooldown, even when login and say arrive together.
    const chargeLogin=login&&!canResume?.(login.params.arguments?.name,time);
    const joinDelay=chargeLogin?usage.login-time:0,sayDelay=say?usage.say-time:0;
    if(joinDelay>0&&joinDelay>=sayDelay)return [429,'One login per minute per IP.',Math.ceil(joinDelay/1000)];
    if(sayDelay>0)return [429,'One say every 15 seconds per IP.',Math.ceil(sayDelay/1000)];
    if(usage.requests.length+messages.length>requestsPerSecond)
      return [429,'At most three MCP requests per second per IP.',1];
    usage.requests.push(...messages.map(()=>time));
    usage.expiry.refresh();
    if(chargeLogin)usage.login=time+loginMs;
    if(say)usage.say=time+sayMs;
  };
}

module.exports={requestLimits,requestsPerSecond};
