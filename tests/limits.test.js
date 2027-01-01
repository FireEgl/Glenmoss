'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {perPeer,limitConnections}=require('../src/limits');

test('addresses have separate bursts, with fractional refill and no debt for rejected work',()=>{
  let now=0;
  const allowed=perPeer(2,3,()=>now);
  const first={remoteAddress:'192.0.2.1'},second={remoteAddress:'192.0.2.2'};
  assert.ok(allowed(first,3));
  assert.ok(!allowed({...first}));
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
  assert.equal(server.maxConnections,256);
  const connect=remoteAddress=>{
    const socket=Object.assign(new EventEmitter(),{remoteAddress,destroy(){this.destroyed=true}});
    server.emit('connection',socket);
    return socket;
  };
  const first=Array.from({length:64},()=>connect('192.0.2.1'));
  assert.ok(first.every(s=>!s.destroyed));
  assert.ok(connect('192.0.2.1').destroyed);
  assert.ok(!connect('192.0.2.2').destroyed);
  first[0].emit('close');
  assert.ok(!connect('192.0.2.1').destroyed);
});
