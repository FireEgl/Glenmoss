'use strict';
// Node only. The shared viewer and every MCP transport request use the
// same direct peer, destination and browser-origin checks.
const {isIP,SocketAddress}=require('node:net');
const {parseArgs}=require('node:util');

function address(ip){
  const family=isIP(ip);
  if(!family||ip.includes('%'))return;
  if(family===4)return ip;
  // Dual-stack listeners report IPv4 clients as IPv4-mapped IPv6.
  const canonical=new SocketAddress({address:ip,family:'ipv6'}).address;
  return canonical.startsWith('::ffff:')&&canonical.includes('.')?canonical.slice(7):canonical;
}
const loopback=ip=>ip==='::1'||ip.startsWith('127.');
const urlHost=ip=>isIP(ip)===6?'['+ip+']':ip;

// Check the actual socket destination. Even when the server listens on
// all interfaces, an arbitrary DNS name must not be able to control it.
function localHost(socket,authority,bind){
  const local=address(socket.localAddress),port=socket.localPort;
  if(!local)return false;
  const matches=name=>authority===name+':'+port||port===80&&authority===name;
  return matches(urlHost(local))||loopback(local)&&matches('localhost')||
    !!bind&&!isIP(bind)&&matches(bind);
}

function access(ips=[],bind,origin){
  const trusted=new Set(['127.0.0.1','::1']);
  for(const item of ips){
    const ip=address(item.trim());
    if(!ip||ip==='0.0.0.0'||ip==='::')
      throw Error('Use --trusted-ips with a comma-separated list of exact IPv4 or IPv6 client addresses.');
    trusted.add(ip);
  }
  // Leaving the host unspecified asks Node to listen on all interfaces
  // with IPv4 fallback on systems without IPv6.
  const remote=[...trusted].some(ip=>!loopback(ip));
  const host=bind||(remote?undefined:'127.0.0.1');
  // HTTPS termination or a different public hostname needs an explicit
  // origin. Never derive it from a client-supplied forwarded host.
  const external=origin&&new URL(origin);
  if(external&&(!['http:','https:'].includes(external.protocol)||
      external.href!==external.origin+'/'))throw Error('GLENMOSS_ORIGIN must be an HTTP or HTTPS origin.');
  function canControl({socket,headers}){
    if(!trusted.has(address(socket.remoteAddress)))return false;
    const chain=headers['x-forwarded-for'],authority=headers.host;
    if(!authority||headers['sec-fetch-site']==='cross-site')return false;
    if(chain!==undefined){
      // Clients and proxies share one list. A single unknown or malformed
      // hop makes the whole chain read-only, even with a forged prefix.
      if(!chain.split(',').every(ip=>trusted.has(address(ip.trim()))))return false;
      if(external)return authority===external.host&&
        (headers.origin===undefined||headers.origin===external.origin);
    }else if(Object.keys(headers).some(h=>h==='forwarded'||h==='x-real-ip'||h.startsWith('x-forwarded-')))return false;
    return localHost(socket,authority,host)&&
      (headers.origin===undefined||headers.origin==='http://'+authority);
  }
  return {host,canControl};
}

function serverOptions(args,{HOST,GLENMOSS_ORIGIN}){
  const {values}=parseArgs({args,options:{
    standalone:{type:'boolean'},mcp:{type:'boolean'},'visitors-only':{type:'boolean'},
    'trusted-ips':{type:'string',multiple:true}
  }});
  const standalone=!!values.standalone,visitorsOnly=!!values['visitors-only'];
  const enableMcp=visitorsOnly||!!values.mcp;
  const lists=values['trusted-ips'];
  if(standalone&&(enableMcp||lists))throw Error('MCP and --trusted-ips require the shared Node.js server.');
  const {host,canControl}=access(lists?.flatMap(list=>list.split(',')),HOST,GLENMOSS_ORIGIN);
  if(enableMcp&&!lists&&!['127.0.0.1','localhost','::1'].includes(host))
    throw Error('MCP requires a loopback HOST or an explicit --trusted-ips list.');
  return {host,canControl,standalone,visitorsOnly,enableMcp};
}

module.exports={access,serverOptions,urlHost};
