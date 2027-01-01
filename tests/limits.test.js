'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {perPeer,capacity,limitConnections}=require('../src/limits');
const {limitPeer}=require('../src/access');
const {requestLimits}=require('../mcp/limits');

test('addresses have separate bursts, with fractional refill and no debt for rejected work',()=>{
  let now=0;
  const allowed=perPeer(2,3,()=>now);
  const first='192.0.2.1',second='192.0.2.2';
  assert.ok(allowed(first,3));
  assert.ok(!allowed(first));
  assert.ok(allowed(second));
  now=499;
  assert.ok(!allowed(first));
  now=500;
  assert.ok(!allowed(first,2));
  assert.ok(allowed(first));
  now=3000;
  assert.ok(!allowed(first,4));
  assert.ok(allowed(first,3));
  assert.ok(!allowed(first));
});

test('connection slots are per address, released on close and bounded server-wide',()=>{
  const server=new EventEmitter();
  limitConnections(server);
  const connect=remoteAddress=>{
    const socket=Object.assign(new EventEmitter(),{remoteAddress,destroy(){this.destroyed=true}});
    server.emit('connection',socket);
    return socket;
  };
  const first=Array.from({length:3},()=>connect('192.0.2.1'));
  assert.ok(first.every(s=>!s.destroyed));
  assert.ok(connect('192.0.2.1').destroyed);
  assert.ok(!connect('192.0.2.2').destroyed);
  first[0].emit('close');
  assert.ok(!connect('192.0.2.1').destroyed);
  for(let i=0;i<508;i++)assert.ok(!connect('2001:db8::'+(i+1)).destroyed);
  assert.ok(connect('192.0.2.3').destroyed);
  for(const peer of ['::1','127.0.0.1','::ffff:127.0.0.1']){
    for(let i=0;i<8;i++)assert.ok(!connect(peer).destroyed);
  }
  first[1].emit('close');
  assert.ok(!connect('192.0.2.3').destroyed);
});

test('direct localhost bypasses quotas and local proxies meter the normalized original client',()=>{
  const ip=(remoteAddress,chain)=>limitPeer({remoteAddress},{'x-forwarded-for':chain});
  for(const remoteAddress of ['127.0.0.1','::1','::ffff:7f00:1']){
    assert.equal(limitPeer({remoteAddress}),null);
    assert.equal(ip(remoteAddress,'::ffff:192.0.2.10, 127.0.0.1'),'192.0.2.10');
    assert.equal(ip(remoteAddress,'2001:0DB8::000a'),'2001:db8::a');
    assert.equal(ip(remoteAddress,'127.0.0.1'),'127.0.0.1');
    assert.notEqual(ip(remoteAddress,''),null);
  }
  assert.equal(ip('192.0.2.7','127.0.0.1'),'192.0.2.7');
  assert.equal(ip('::ffff:192.0.2.7','192.0.2.9'),'192.0.2.7');
});

test('local sessions consume no per-address or server-wide places',()=>{
  const slots=capacity(2,256);
  for(let i=0;i<256;i++)assert.equal(slots.claim(i,'peer'+Math.floor(i/2)),undefined);
  assert.equal(slots.claim(256,'extra'),503);
  for(let i=0;i<300;i++)assert.equal(slots.claim('local'+i,null),undefined);
  slots.release(5);
  slots.release(5);
  assert.equal(slots.claim(256,'peer0'),429);
  assert.equal(slots.claim(256,'extra'),undefined);
  assert.equal(slots.claim(257,'extra'),503);
});

test('three requests fit a rolling second and a rejected batch spends no login or chat allowance',()=>{
  let now=900;
  const check=requestLimits(()=>now),peer='192.0.2.1';
  const read={method:'tools/list'},say={method:'tools/call',params:{name:'say'}};
  const login={method:'tools/call',params:{name:'login'}};
  assert.equal(check(peer,[read,read]),undefined);
  now=1000;
  assert.equal(check(peer,read),undefined);
  assert.equal(check(peer,[login,say])[0],429);
  assert.equal(check('192.0.2.2',[login,say,read]),undefined);
  now=1899;
  assert.equal(check(peer,read)[0],429);
  now=1900;
  assert.equal(check(peer,[login,say]),undefined);
  assert.equal(check(peer,[read,read,read,read])[0],413);
  assert.equal(check(peer,[login,login])[0],413);
  assert.equal(check(peer,[say,say])[0],413);
});

test('only say uses the 15-second chat cooldown and only login uses the minute cooldown',()=>{
  let now=0;
  const check=requestLimits(()=>now),peer='192.0.2.1';
  const tool=name=>({method:'tools/call',params:{name,arguments:{reason:'Protect the mine'}}});
  const attempt=name=>check(peer,tool(name));
  assert.equal(check(peer,{method:'initialize'}),undefined);
  assert.equal(attempt('login'),undefined);
  assert.equal(attempt('say'),undefined);
  now=1000;
  assert.equal(attempt('select_duty'),undefined);
  assert.equal(attempt('say')[2],14);
  assert.equal(attempt('login')[2],59);
  now=14999;
  assert.equal(attempt('say')[2],1);
  now=15000;
  assert.equal(attempt('say'),undefined);
  now=59999;
  assert.equal(attempt('login')[2],1);
  now=60000;
  assert.equal(attempt('login'),undefined);
  for(let i=0;i<100;i++)assert.equal(check(null,[tool('login'),tool('say')]),undefined);
});
