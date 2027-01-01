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

test('invalid lists and ambiguous settings fail before a server can listen',()=>{
  for(const value of ['',',','localhost','*','127.1','::','0.0.0.0','::ffff:0.0.0.0','192.0.2.1,',
    '::1,not-an-ip','10.0.0.0/8','[::1]','fe80::1%eth0','192.0.2.7:8000']){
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
