'use strict';
// Node only. Use the socket peer for resource accounting, even when a
// trusted client supplies X-Forwarded-For. A proxy shares one allowance.

// Token bucket per address. Keep a short burst available for opening tabs
// or connecting several agents at once. Discard fully replenished buckets.
function perPeer(perSecond,burst,now=()=>performance.now()){
  const buckets=new Map();
  return (socket,count=1)=>{
    const ip=socket.remoteAddress;
    if(!ip||count>burst)return false;
    const time=now();
    let bucket=buckets.get(ip);
    if(!bucket){
      if(buckets.size>=1024)return false;
      const expiry=setTimeout(()=>buckets.delete(ip),Math.ceil(1000*burst/perSecond));
      bucket={time,tokens:burst,expiry:expiry.unref()};
      buckets.set(ip,bucket);
    }
    const tokens=Math.min(burst,bucket.tokens+(time-bucket.time)*perSecond/1000);
    if(tokens<count)return false;
    bucket.tokens=tokens-count;
    bucket.time=time;
    bucket.expiry.refresh();
    return true;
  };
}

function limitConnections(server){
  const connections=new Map();
  server.maxConnections=256;
  server.on('connection',socket=>{
    const ip=socket.remoteAddress,count=connections.get(ip)||0;
    if(!ip||count>=64)return socket.destroy();
    connections.set(ip,count+1);
    socket.once('close',()=>{
      const left=connections.get(ip)-1;
      if(left)connections.set(ip,left);
      else connections.delete(ip);
    });
  });
}

module.exports={perPeer,limitConnections};
