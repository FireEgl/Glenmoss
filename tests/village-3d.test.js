const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const vm=require('node:vm');
const sim=require('../src/world');
const build=require('../bundle3d');
const read=name=>readFileSync(join(__dirname,'..',name),'utf8');
const context=vm.createContext({Glenmoss:sim});
for(const file of ['mesh','plants','falls','layout','land','village','details']){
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

test('plant models have closed, outward-facing volumes at both levels of detail',()=>{
  const plants=vm.runInContext('GlenPlants',context);
  for(const name of plants.species){
    let previous=0;
    for(const fine of [false,true]){
      const m=plants.model(name,fine),edges=new Map();
      let volume=0;
      assert.ok(m.length>previous,name);
      previous=m.length;
      assert.equal(m.length%24,0);
      assert.ok(m.data.subarray(0,m.length).every(Number.isFinite));
      const point=i=>m.data.slice(i,i+3);
      const key=p=>Array.from(p,v=>Math.round(v*1e6)).join();
      for(let i=0;i<m.length;i+=24){
        const a=point(i),b=point(i+8),c=point(i+16);
        const n=mesh.cross(b,c);
        volume+=a[0]*n[0]+a[1]*n[1]+a[2]*n[2];
        for(const [p,q] of [[a,b],[b,c],[c,a]]){
          const u=key(p),v=key(q);
          const k=u<v?u+' '+v:v+' '+u;
          edges.set(k,(edges.get(k)||0)+(u<v?1:-1));
        }
      }
      assert.ok(volume>0,name);
      // Each edge must also run the other way on its neighbor.
      for(const balance of edges.values())assert.equal(balance,0,name);
    }
  }
});

test('a planted stem retains its width and orientation through local transforms',()=>{
  const m=new mesh.Mesh();
  m.push(4,1,5,.8,.04,0,2);
  const from=[1,2,3],to=[3,4,2];
  m.plant('fir',from,to,.227,0x7f5544,.3);
  const row=m.instances.get('fir');
  assert.equal(row.length,11);
  assert.deepEqual(row.slice(0,3),m.point(...from));
  const axis=row.slice(3,6),across=row.slice(6,9);
  assert.deepEqual(axis,mesh.minus(m.point(...to),m.point(...from)));
  assert.ok(Math.abs(Math.hypot(...across)-.227)<1e-7);
  assert.ok(Math.abs(across.reduce((sum,v,i)=>sum+axis[i]*v,0))<1e-7);
  m.reset();
  assert.equal(m.instances.size,0);
});

test('the falls feed their lower cascades and spray starts at the landing points',()=>{
  const falls=vm.runInContext('GlenFalls',context),pool=land.waterLevel(0);
  const landings=falls.channels.map(falls.impact);
  assert.ok(landings.some(([,y])=>y>pool));
  assert.ok(landings.some(([,y])=>y===pool));
  for(const [i,[x,y,z,w,vx,vz,level]] of falls.channels.entries()){
    const [u,h,v]=landings[i],t=(v-z)/vz;
    assert.ok(t>0&&w>0);
    assert.equal(h,level);
    assert.ok(Math.abs(y-4.905*t*t-h)<1e-6);
    assert.ok(Math.abs(x+vx*t-u)<1e-6);
    if(h>pool)assert.ok(falls.channels.some(([a,b,c,r])=>
      b===h&&Math.abs(a-u)<w+r&&c>=v&&c-v<.7));
  }
  const mist=new mesh.Atmosphere();
  falls.mist(mist,0);
  for(const [x,y,z,w] of landings){
    assert.ok(mist.small.some((v,i,a)=>i%6===0&&Math.abs(v-x)<=w+.1&&
      Math.abs(a[i+1]-y)<.2&&Math.abs(a[i+2]-z)<.41));
  }
  const m=new mesh.Mesh();
  land.stream(m);
  let before=false,after=false;
  for(let i=0;i<m.length;i+=8)if(m.data[i+7]===mesh.surface.falls){
    before||=m.data[i+6]<0;
    after||=m.data[i+6]>1;
    assert.ok(Math.abs(Math.hypot(...m.data.subarray(i+3,i+6))-1)<1e-5);
  }
  assert.ok(before&&after);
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
  const m=new mesh.Mesh();
  village.fixtures(m,w);
  for(const h of w.houses)village.cottage(m,h);
  village.beds(m,w);
  details.props(m,w);
  land.stream(m);
  const lamps=details.lamps(w),lights=[];
  details.fixtures(m,lamps);
  const mist=new mesh.Atmosphere();
  details.atmosphere(mist,lamps,w,.9,.42,lights,'Autumn');
  for(const batch of [mist.small,mist.large]){
    assert.ok(batch.length>0&&batch.length%6===0);
    assert.ok(batch.every(Number.isFinite));
  }
  mist.reset();
  assert.equal(mist.small.length+mist.large.length,0);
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
