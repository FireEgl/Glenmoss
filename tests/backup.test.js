'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const sim=require('../src/world');
const backup=require('../src/backup');
const bundle=require('../bundle');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

test('the offline scripts load in order and resume the same seeded world as Node',()=>{
  const browser=vm.createContext({});
  // Run the actual script tags in independent script scopes, with neither
  // CommonJS nor a DOM, stopping before the viewer code.
  for(const [,script] of bundle().matchAll(/<script>([\s\S]*?)<\/script>/g)){
    vm.runInContext(script,browser);
    if(vm.runInContext("typeof Glenmoss!=='undefined'",browser))break;
  }
  const offline=vm.runInContext('Glenmoss',browser);
  const w=sim.create(723);
  for(let n=0;n<1000;n++)sim.tick(w);
  const copy=offline.restore(JSON.parse(JSON.stringify(w)));
  sim.restore(w);
  for(let n=0;n<200;n++){
    offline.tick(copy);
    sim.tick(w);
  }
  assert.deepEqual(JSON.parse(JSON.stringify(copy)),JSON.parse(JSON.stringify(w)));
});

test('standalone Glenmoss includes the same viewer and backup controls as the source',()=>{
  const offline=bundle();
  assert.equal(fs.readFileSync(path.resolve(__dirname,'../Glenmoss.html'),'utf8'),offline);
  assert.match(offline,/<title>Glenmoss · Living World<\/title>/);
  assert.match(offline,/<h1>Glenmoss<\/h1>/);
  assert.match(offline,/id="exportWorld"/);
  assert.match(offline,/id="importWorld"/);
  assert.doesNotMatch(offline,/<script src=|<body data-connected/);
  assert.match(bundle(true),/<body data-connected="yes">/);
});

test('Settings ends with the package version in all three editions',()=>{
  const version=require('../package.json').version;
  const index=fs.readFileSync(path.resolve(__dirname,'../index.html'),'utf8');
  for(const page of [index,bundle(),bundle(true)]){
    const settings=page.split('id="options"')[1].split('</section>')[0];
    assert.ok(settings.trimEnd().endsWith('<footer id="version">Glenmoss v'+version+'</footer>'));
  }
});

test('a portable backup restores the exact paused tick, world and viewing preferences',()=>{
  const world=sim.create(847);
  for(let i=0;i<7500;i++)sim.tick(world);
  sim.setTimeZone(world,'America/Denver');
  world.speed=5;world.paused=true;
  const settings={sound:false,buffered:true,master:.32,volume:0,waterfall:.4,footsteps:0,effects:.6,
    zoom:1.75,labels:true,roam:false,flash:false};
  const file=backup.write(world,settings);
  const restored=backup.read(file,sim);
  assert.deepEqual(restored.settings,settings);
  // JSON serialization drops undefined properties from the live simulation.
  assert.deepEqual(restored.world,JSON.parse(JSON.stringify(world)));
  for(let i=0;i<40;i++){sim.tick(world);sim.tick(restored.world)}
  assert.equal(JSON.stringify(restored.world),JSON.stringify(world));
});

test('Fit, all manual zoom stops and a silent master volume survive export',()=>{
  const w=sim.create(7);
  for(let zoom=0;zoom<=2.25;zoom+=.25){
    const prefs={zoom,master:0,wildlife:.37};
    assert.deepEqual(backup.read(backup.write(w,prefs),sim).settings,prefs);
  }
  for(const zoom of [-1,1.1,2.5,'1',null]){
    assert.deepEqual(backup.read(backup.write(w,{zoom}),sim).settings,{});
  }
});

test('backups keep exact camera coordinates and the active viewing mode',()=>{
  const w=sim.create(9);
  for(const camera of [
    {x:119.375,pan:77.25},
    {x:-42,pan:122.1,mineZoom:1.25},
    {x:0,pan:0,following:w.actors[0].id,kind:w.actors[0].kind},
    {x:-118.619,pan:0,target:-210,index:1,clock:5.87}
  ]){
    const prefs={zoom:1.5,camera};
    assert.deepEqual(backup.read(backup.write(w,prefs),sim).settings,prefs);
  }
  assert.equal(backup.camera({x:Infinity,pan:0}),null);
  assert.equal(backup.camera({x:42,pan:-5}),null);
  assert.deepEqual(backup.camera({x:42,pan:12,mineZoom:42,following:'a',extra:true}),{x:42,pan:12});
});

test('incomplete, unrelated and unsafe files are refused before an import',()=>{
  const file=backup.write(sim.create(7),{flash:false,extra:'unrelated',volume:100,footsteps:-1,master:2});
  assert.deepEqual(backup.read(file,sim).settings,{flash:false});
  for(const bad of ['{}','null','not JSON',file.slice(0,-50),file.replace('"version":1','"version":3'),
    file.replace('"speed":1','"speed":-1'),file.replace('"speed":1','"speed":1e400'),
    file.replace('"size":1','"size":1,"grewFrom":-1'),file.replace('"actors":[{','"actors":[{"morningDelay":1e400,'),
    file.replace('"actors":','"missing":'),file.replace(/"depth":\d+/,'"depth":10000000')]){
    assert.throws(()=>backup.read(bad,sim));
  }
});
