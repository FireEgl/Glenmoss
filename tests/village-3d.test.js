const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const vm=require('node:vm');
const sim=require('../src/world');
const build=require('../bundle3d');
const read=name=>readFileSync(join(__dirname,'..',name),'utf8');
const context=vm.createContext({Glenmoss:sim});
for(const file of ['mesh','layout','land','village','details']){
  vm.runInContext(read('src/3d/'+file+'.js'),context);
}
const {GlenLayout:layout,GlenLand:land,GlenVillage:village,GlenMesh:mesh,GlenDetails:details}=
  vm.runInContext('({GlenLayout,GlenLand,GlenVillage,GlenMesh,GlenDetails})',context);

test('garden has 16 separate raised beds and 12 workers can reserve distinct harvests',()=>{
  const w=layout.village('Summer');
  assert.equal(w.crops.length,16);
  const centers=w.crops.map(land.garden);
  for(const [i,[x,z]] of centers.entries()){
    assert.ok(x-.8>-11.3&&x+.8< -3.58&&z-.83>1.56&&z+.83<9.34);
    for(const [u,v] of centers.slice(i+1))assert.ok(Math.abs(x-u)>1.58||Math.abs(z-v)>1.66);
  }
  assert.ok(layout.village('Winter').crops.every(c=>c.growth===0));
  for(const c of w.crops)c.growth=1;
  const workers=w.actors.filter(a=>a.group==='person');
  while(workers.length<12)workers.push(sim.joinVillage(w,'Worker '+workers.length));
  for(const [i,p] of workers.entries()){
    if(i<6)delete p.agent;
    // Both populations claim a plot by task ID. Probe the common site
    // selector without advancing the review scene or assuming a work order.
    p.task=sim.dutyTasks(w,{...p,agent:true},true).harvest;
    assert.equal(p.task.job,'reap');
  }
  assert.equal(new Set(workers.map(p=>p.task.id)).size,12);
});

test('the riverbed stays below the surface on both sides of the falls',()=>{
  for(let z=-42;z<=42;z+=.2)assert.ok(land.land(land.river(z),z)<land.waterLevel(z));
});

test('every preset has an orthonormal camera through a full orbit and a portrait resize',()=>{
  const dot=(a,b)=>a.reduce((sum,x,i)=>sum+x*b[i],0);
  for(const pose of Object.values(layout.views))for(const aspect of [16/9,.5]){
    for(let yaw=0;yaw<=2*Math.PI;yaw+=.1){
      const {span,height,right,up,eye}=layout.camera({...pose,yaw},aspect);
      assert.ok(Math.abs(span/height-aspect)<1e-8);
      for(const v of [right,up,eye])assert.ok(Math.abs(dot(v,v)-1)<1e-8);
      for(const d of [dot(right,up),dot(eye,up),dot(right,eye)])assert.ok(Math.abs(d)<1e-8);
    }
  }
});

test('building, garden, stream and animated geometry balance transforms and leave world state alone',()=>{
  const w=layout.village('Autumn'),state=JSON.stringify(w);
  const m=new mesh.Mesh(),cam=layout.camera(layout.views.village,16/9);
  village.fixtures(m,w);
  for(const h of w.houses)village.cottage(m,h);
  village.beds(m,w);
  details.props(m,w);
  land.stream(m);
  const lamps=details.lamps(w),lights=[];
  details.fixtures(m,lamps);
  details.atmosphere(m,lamps,w,cam,.9,.42,lights,'Autumn');
  assert.ok(lights.length<=32);
  assert.equal(m.stack.length,0);
  assert.ok(m.length>0);
  assert.equal(m.length%24,0);
  assert.ok(m.data.subarray(0,m.length).every(Number.isFinite));
  assert.equal(JSON.stringify(w),state);
  m.reset();village.sails(m,0);
  const start=m.data.slice(0,m.length);
  m.reset();village.sails(m,.2);
  assert.notDeepEqual(start,m.data.subarray(0,m.length));
});

test('the offline study contains the runtime, textures and licenses and leaves the 2D viewer separate',()=>{
  const html=build();
  assert.equal(html,read('Glenmoss-3D.html'));
  assert.doesNotMatch(html,/<script src=|<link rel="stylesheet"|<img[^>]+src="assets/);
  assert.match(html,/data:image\/webp;base64,/);
  assert.match(html,/three\.js authors/);
  assert.match(html,/polyhaven\.com\/license/);
  assert.doesNotMatch(read('index.html'),/three\.min\.js|src\/3d\//);
  assert.doesNotMatch(read('src/3d/preview.js'),/localStorage|sessionStorage|fetch\(|WebSocket|Glenmoss\.tick/);
  for(const [,code] of html.matchAll(/<script>([\s\S]+?)<\/script>/g))new vm.Script(code);
});
