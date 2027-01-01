'use strict';
// Node only. The shared viewer and every MCP transport request use the
// same direct peer, destination and browser-origin checks.
const {BlockList,isIP,SocketAddress}=require('node:net');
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
const localClients=['127.0.0.1','::1'];
const urlHost=ip=>isIP(ip)===6?'['+ip+']':ip;
const forwarding=headers=>Object.keys(headers).some(h=>h==='forwarded'||h==='x-real-ip'||h.startsWith('x-forwarded-'));

// Only direct localhost gets the exemption (null). A local proxy supplies
// the original client at the start of its sanitized chain. Remote peers
// cannot change their allowance by supplying a different forwarded IP.
function limitPeer(socket,headers={}){
  const ip=address(socket.remoteAddress);
  if(!localClients.includes(ip))return ip||'unknown';
  const chain=headers['x-forwarded-for'];
  if(chain!==undefined)return address(chain.split(',',1)[0].trim())||'unknown';
  return forwarding(headers)?'unknown':null;
}

// Check the actual socket destination. Even when the server listens on
// all interfaces, an arbitrary DNS name must not be able to control it.
function localHost(socket,authority,bind){
  const local=address(socket.localAddress),port=socket.localPort;
  if(!local)return false;
  const matches=name=>authority===name+':'+port||port===80&&authority===name;
  return matches(urlHost(local))||loopback(local)&&matches('localhost')||
    !!bind&&!isIP(bind)&&matches(bind);
}

function network(item){
  const [raw,bits,extra]=item.trim().split('/');
  const ip=address(raw);
  const invalid=()=>{throw Error('Invalid --trusted-ips entry '+JSON.stringify(item)+'. Use an IPv4 or IPv6 address or CIDR network.')};
  if(!ip||extra!==undefined)return invalid();
  const ipv4=isIP(ip)===4,width=ipv4?32:128;
  let prefix=width;
  if(bits!==undefined){
    if(!/^(0|[1-9]\d{0,2})$/.test(bits))return invalid();
    // A mapped address such as ::ffff:192.168.1.0/120 becomes IPv4 /24.
    prefix=Number(bits)-(ipv4&&isIP(raw)===6?96:0);
    if(prefix<0||prefix>width)return invalid();
  }
  const unspecified=ip==='0.0.0.0'||ip==='::';
  // Keep bare wildcard addresses invalid. Trusting an entire family
  // requires an explicit 0.0.0.0/0 or ::/0.
  if((unspecified&&prefix===width)||(!unspecified&&prefix===0))return invalid();
  return {ip,prefix,family:ipv4?'ipv4':'ipv6',local:loopback(ip)&&prefix>=(ipv4?8:128)};
}

function access(ips=[],bind,origin){
  // Use Node's subnet matcher as an allowlist. Separate lists keep broad
  // IPv6 prefixes from also matching IPv4 peers on dual-stack listeners.
  const ranges={ipv4:new BlockList(),ipv6:new BlockList()};
  const rules=[...localClients,...ips].map(network);
  for(const {ip,prefix,family} of rules)ranges[family].addSubnet(ip,prefix,family);
  function trusted(raw){
    const ip=address(raw);
    if(!ip)return false;
    const family=isIP(ip)===4?'ipv4':'ipv6';
    return ranges[family].check(ip,family);
  }
  // Leaving the host unspecified asks Node to listen on all interfaces
  // with IPv4 fallback on systems without IPv6.
  const remote=rules.some(rule=>!rule.local);
  const host=bind||(remote?undefined:'127.0.0.1');
  // HTTPS termination or a different public hostname needs an explicit
  // origin. Never derive it from a client-supplied forwarded host.
  const external=origin&&new URL(origin);
  if(external&&(!['http:','https:'].includes(external.protocol)||
      external.href!==external.origin+'/'))throw Error('GLENMOSS_ORIGIN must be an HTTP or HTTPS origin.');
  function canControl({socket,headers}){
    if(!trusted(socket.remoteAddress))return false;
    const chain=headers['x-forwarded-for'],authority=headers.host;
    if(!authority||headers['sec-fetch-site']==='cross-site')return false;
    if(chain!==undefined){
      // Clients and proxies share one list. A single unknown or malformed
      // hop makes the whole chain read-only, even with a forged prefix.
      if(!chain.split(',').every(ip=>trusted(ip.trim())))return false;
      if(external)return authority===external.host&&
        (headers.origin===undefined||headers.origin===external.origin);
    }else if(forwarding(headers))return false;
    return localHost(socket,authority,host)&&
      (headers.origin===undefined||headers.origin==='http://'+authority);
  }
  return {host,canControl};
}

function serverOptions(args,{HOST,GLENMOSS_ORIGIN}){
  const {values}=parseArgs({args,options:{
    standalone:{type:'boolean'},mcp:{type:'boolean'},'visitors-only':{type:'boolean'},
    'trusted-ips':{type:'string',multiple:true},'local-controls':{type:'boolean'}
  }});
  const standalone=!!values.standalone,visitorsOnly=!!values['visitors-only'];
  const enableMcp=visitorsOnly||!!values.mcp;
  const lists=values['trusted-ips'];
  if(standalone&&(enableMcp||lists||values['local-controls']))
    throw Error('MCP, --trusted-ips and --local-controls require the shared Node.js server.');
  const {host,canControl:trusted}=access(lists?.flatMap(list=>list.split(',')),HOST,GLENMOSS_ORIGIN);
  if(enableMcp&&!lists&&!['127.0.0.1','localhost','::1'].includes(host))
    throw Error('MCP requires a loopback HOST or an explicit --trusted-ips list.');
  // A local proxy must not confer its own control privileges on its clients.
  function canControl(req){
    if(values['local-controls']&&(req.headers['x-forwarded-for']!==undefined||
        !localClients.includes(address(req.socket.remoteAddress))))return false;
    return trusted(req);
  }
  return {host,canControl,canUseMcp:trusted,standalone,visitorsOnly,enableMcp};
}

module.exports={access,serverOptions,urlHost,limitPeer};
