'use strict';
const {limitPeer}=require('./access');

// Token bucket per address. Keep a short burst available for opening tabs
// or connecting several agents at once. Discard fully replenished buckets.
function perPeer(perSecond,burst,now=()=>performance.now()){
  const buckets=new Map();
  return (ip,count=1)=>{
    if(ip===null)return true;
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

// Use the same accounting for sockets and session IDs. Node's built-in
// maxConnections would also count direct localhost connections.
function capacity(perAddress,total){
  const owners=new Map(),counts=new Map();
  function release(key){
    const peer=owners.get(key);
    if(!owners.delete(key))return;
    const left=counts.get(peer)-1;
    if(left)counts.set(peer,left);
    else counts.delete(peer);
  }
  function claim(key,peer){
    if(peer===null||owners.has(key))return;
    const used=counts.get(peer)||0;
    if(used>=perAddress)return 429;
    if(owners.size>=total)return 503;
    owners.set(key,peer);
    counts.set(peer,used+1);
  }
  return {claim,release};
}

function limitConnections(server){
  const sockets=capacity(3,512);
  server.on('connection',socket=>{
    if(sockets.claim(socket,limitPeer(socket)))return socket.destroy();
    socket.once('close',()=>sockets.release(socket));
  });
}

module.exports={perPeer,capacity,limitConnections};
