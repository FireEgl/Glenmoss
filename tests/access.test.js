'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {serverOptions}=require('../src/access');

function request(remoteAddress,headers={},localAddress='::ffff:192.0.2.1',localPort=3000){
  return {socket:{remoteAddress,localAddress,localPort},headers:{host:'192.0.2.1:3000',...headers}};
}

test('only the two default client IPs control a new server, including on dual-stack sockets',()=>{
  const {canControl,host,enableMcp}=serverOptions([],{});
  assert.equal(host,'127.0.0.1');
  assert.equal(enableMcp,false);
  for(const ip of ['127.0.0.1','::1','::ffff:127.0.0.1','::FFFF:7F00:1'])
    assert.ok(canControl(request(ip)),ip);
  for(const ip of ['127.0.0.2','192.0.2.10','::2','::127.0.0.1',undefined])
    assert.equal(canControl(request(ip)),false);
  assert.ok(canControl(request('::1',{host:'[::1]:3000'},'::1')));
  assert.ok(canControl(request('127.0.0.1',{host:'localhost'},'127.0.0.1',80)));
});

test('exact remote entries add to loopback and open the listener unless HOST is set',()=>{
  const args=['--trusted-ips','192.0.2.7, 2001:db8::2','--trusted-ips=::ffff:192.0.2.15'];
  const {host,canControl,enableMcp}=serverOptions(args,{});
  assert.equal(host,undefined);
  assert.equal(enableMcp,false);
  for(const ip of ['127.0.0.1','::1','::ffff:192.0.2.7','192.0.2.15','2001:0DB8:0::2'])
    assert.ok(canControl(request(ip)),ip);
  assert.ok(!canControl(request('192.0.2.70')));
  const visitors=serverOptions([...args,'--visitors-only'],{HOST:'192.0.2.1'});
  assert.ok(visitors.enableMcp&&visitors.visitorsOnly);
  assert.equal(visitors.host,'192.0.2.1');
  assert.equal(serverOptions(['--trusted-ips','127.0.0.1,::1'],{}).host,'127.0.0.1');
  assert.equal(serverOptions(args,{HOST:'127.0.0.1'}).host,'127.0.0.1');
});

test('local controls keep MCP network access but never delegate settings to a proxy',()=>{
  const args=['--visitors-only','--trusted-ips=192.0.2.0/24','--local-controls'];
  const {canControl,canUseMcp}=serverOptions(args,{});
  for(const ip of ['::ffff:127.0.0.1','127.0.0.1','::1']){
    assert.ok(canControl(request(ip)));
    assert.ok(!canControl(request(ip,{'x-forwarded-for':'127.0.0.1'})));
    assert.ok(!canControl(request(ip,{origin:'https://other.example'})));
  }
  for(const r of [request('192.0.2.16'),request('::1',{'x-forwarded-for':'192.0.2.16'})]){
    assert.ok(!canControl(r));
    assert.ok(canUseMcp(r));
  }
  assert.ok(!canUseMcp(request('192.0.3.16')));
  assert.throws(()=>serverOptions(['--local-controls','--standalone'],{}),/shared Node/);
});

test('a LAN range works alongside exact addresses, including on dual-stack sockets',()=>{
  const args=['--trusted-ips','192.168.1.0/24, 192.0.2.11','--trusted-ips=10.0.0.128/25'];
  const {canControl,host}=serverOptions(args,{});
  assert.equal(host,undefined);
  assert.equal(serverOptions(args,{HOST:'127.0.0.1'}).host,'127.0.0.1');
  for(const ip of ['127.0.0.1','::1','192.168.1.0','192.168.1.255','::ffff:192.168.1.42',
    '::ffff:c0a8:101','192.0.2.11','10.0.0.128','10.0.0.255'])assert.ok(canControl(request(ip)),ip);
  for(const ip of ['192.168.0.255','192.168.2.0','192.168.10.1','::ffff:192.168.2.42',
    '::192.168.1.42','192.0.2.12','10.0.0.127','10.0.1.0'])assert.ok(!canControl(request(ip)),ip);
});

test('IPv6 and IPv4-mapped ranges check the socket and every forwarded hop',()=>{
  const args=['--trusted-ips=2001:db8:abcd:8000::/49,::ffff:192.0.2.0/120'];
  const {canControl}=serverOptions(args,{});
  const forwarded=chain=>canControl(request('192.0.2.34',{'x-forwarded-for':chain}));
  assert.ok(forwarded('2001:0DB8:abcd:8000::, ::ffff:192.0.2.7'));
  assert.ok(forwarded('2001:db8:abcd:ffff:ffff:ffff:ffff:ffff'));
  assert.ok(!forwarded('2001:db8:abcd:7fff::1'));
  assert.ok(!forwarded('192.0.2.7, 192.0.3.9'));
  assert.ok(!forwarded('192.0.2.0/24'));
  assert.ok(!canControl(request('192.0.3.1',{'x-forwarded-for':'192.0.2.1'})));
});

test('loopback ranges stay local and single-address prefixes keep their exact scope',()=>{
  const list=ips=>serverOptions(['--trusted-ips='+ips],{});
  assert.equal(list('127.0.0.0/8,::1/128').host,'127.0.0.1');
  assert.equal(list('126.0.0.0/7').host,undefined);
  const {canControl}=list('192.0.2.3/32,2001:db8::7/128');
  assert.ok(canControl(request('192.0.2.3'))&&canControl(request('2001:db8::7')));
  assert.ok(!canControl(request('192.0.2.2'))&&!canControl(request('2001:db8::6')));
});

test('explicit zero prefixes only grant access to their own IP family',()=>{
  const ipv6=serverOptions(['--trusted-ips=::/0'],{}).canControl;
  assert.ok(ipv6(request('2001:db8::9')));
  assert.ok(!ipv6(request('::ffff:192.0.2.9'))&&!ipv6(request('192.0.2.9')));
  const ipv4=serverOptions(['--trusted-ips=0.0.0.0/0'],{}).canControl;
  assert.ok(ipv4(request('192.0.2.9'))&&!ipv4(request('2001:db8::9')));
});

test('invalid lists and ambiguous settings fail before a server can listen',()=>{
  for(const value of ['',',','localhost','*','127.1','::','0.0.0.0','::ffff:0.0.0.0','192.0.2.1,',
    '::1,not-an-ip','[::1]','fe80::1%eth0','192.0.2.7:8000','10.0.0.0/','10.0.0.0/33','10.0.0.0/-1',
    '10.0.0.0/08','10.0.0.0/8/9','10.0.0.0/0','10.0.0.0/2e1','10.0.0.0/ 8','10.0.0.0/8,::1/129',
    '2001:db8::/64.0','::ffff:192.0.2.0/24','::ffff:192.0.2.0/129','0.0.0.0/32','::/128']){
    assert.throws(()=>serverOptions(['--trusted-ips='+value],{}),/trusted-ips/);
  }
  assert.throws(()=>serverOptions(['--trusted-ips'],{}),/trusted-ips/);
  assert.throws(()=>serverOptions(['--standalone','--trusted-ips=::1'],{}),/shared Node/);
  assert.throws(()=>serverOptions([],{GLENMOSS_ORIGIN:'https://valley.example/path'}),/ORIGIN/);
});

test('all forwarded hops and the socket peer must be trusted, regardless of header order',()=>{
  const {canControl}=serverOptions(['--trusted-ips=192.0.2.7,2001:db8::2'],{});
  const forwarded=(chain,peer='127.0.0.1')=>canControl(request(peer,{'x-forwarded-for':chain}));
  assert.ok(forwarded('2001:0db8::2, 192.0.2.7'));
  assert.ok(forwarded('::ffff:127.0.0.1','192.0.2.7'));
  assert.ok(!forwarded('127.0.0.1','192.0.2.23'));
  for(const chain of ['','unknown','192.0.2.7,','::1, 192.0.2.23','192.0.2.23, 127.0.0.1','::1,,::1'])
    assert.ok(!forwarded(chain),chain);
  for(const key of ['forwarded','x-forwarded-host','x-real-ip'])
    assert.ok(!canControl(request('127.0.0.1',{[key]:'127.0.0.1'})));
});

test('host, port and browser origin must match the listener or a configured proxy origin',()=>{
  const {canControl}=serverOptions(['--trusted-ips=192.0.2.7'],{GLENMOSS_ORIGIN:'https://valley.example'});
  const allowed=headers=>canControl(request('192.0.2.7',headers));
  assert.ok(allowed({origin:'http://192.0.2.1:3000'}));
  assert.ok(!allowed({host:'other.example:3000'}));
  assert.ok(!allowed({host:'192.0.2.1:3001'}));
  assert.ok(!allowed({origin:'https://other.example'}));
  assert.ok(!allowed({'sec-fetch-site':'cross-site'}));
  const proxy={host:'valley.example',origin:'https://valley.example','x-forwarded-for':'192.0.2.7'};
  assert.ok(allowed(proxy));
  assert.ok(!allowed({...proxy,origin:'http://valley.example'}));
  assert.ok(!allowed({...proxy,host:'other.example'}));
  assert.ok(!allowed({...proxy,'x-forwarded-for':'192.0.2.23'}));
  assert.ok(!allowed({host:proxy.host,origin:proxy.origin}));
});
