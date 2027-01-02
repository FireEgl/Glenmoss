'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const Glenmoss=require('../src/world');

// Observe the real painter's layers without adding a canvas dependency to Node.
function canvas(){
  const layers=[],colors=new Set(),rotations=[],tops={roof:Infinity,chimney:Infinity};
  const gradient=()=>({addColorStop(){}});
  const stack=[];
  const ctx={
    globalAlpha:1,imageSmoothingEnabled:true,tx:0,ty:0,
    save(){stack.push([this.globalAlpha,this.imageSmoothingEnabled,this.tx,this.ty])},
    restore(){[this.globalAlpha,this.imageSmoothingEnabled,this.tx,this.ty]=stack.pop()},
    translate(x,y){this.tx+=x;this.ty+=y},
    scale(){},rotate(angle){rotations.push(angle)},setTransform(){},clearRect(){},
    getTransform:()=>({a:1}),createLinearGradient:gradient,
    createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
    putImageData({data}){this.pixels=data},
    createRadialGradient(...args){
      // Browsers throw on non-finite coordinates or negative radii.
      assert.ok(args.every(Number.isFinite)&&args[2]>=0&&args[5]>=0);
      return gradient();
    },
    fills:0,
    fillRect(x,y){
      this.fills++;
      if(typeof this.fillStyle==='string')colors.add(this.fillStyle);
      // This context omits translation. Both chimney caps start at x >= 10
      // in cottage coordinates, and both gables have a finial to the left.
      const side=x<10?'roof':'chimney';
      if(y<tops[side])tops[side]=y;
    },
    drawImage(image,...args){layers.push({image,args,left:this.tx+args[0],smooth:this.imageSmoothingEnabled,alpha:this.globalAlpha})}
  };
  return {width:528,height:237,colors,layers,tops,rotations,getContext:()=>ctx};
}
const source=['monsters','highlands','waterfall','clouds','sun-moon','paint'].map(name=>fs.readFileSync(require.resolve('../src/'+name),'utf8')).join('\n');
const paint=vm.compileFunction(source+'\nreturn Paint;',['Glenmoss','document'])(Glenmoss,{createElement:canvas});
function render(w,t=1){
  const screen=canvas();
  paint.render(screen,w,t,0);
  // Each cottage and its snow overlay share a canvas size and an origin.
  const houses=screen.layers.filter(({image})=>image.width===124&&image.height===106);
  return {houses,layers:screen.layers};
}
// The mock keeps a history of draws. The last two are the morning and
// afternoon sources of the current blend.
const faces=image=>image.layers.slice(-2).map(layer=>layer.image);

// Recognize the cached signs by their highlight colors. Count just the
// left half of the heart and the large Z, once per person.
function signs(w,t){
  const result={};
  for(const layer of render(w,t).layers){
    const {colors,width}=layer.image;
    if(width===8&&colors.has('#ff4359'))result.hurt=layer;
    if(colors.has('#f69935'))result.hunger=layer;
    if(colors.has('#729aff'))result.exhaustion=layer;
  }
  return result;
}

test('each ground pickup draws a cached haunch without a hunter in view',()=>{
  const w=Glenmoss.create(2);
  w.actors=[];
  w.meat=[-102,45,86].map(x=>({id:w.next++,x,amount:1,t:0}));
  const haunches=()=>render(w).layers.filter(l=>l.image.colors.has('#e34834'));
  const visible=haunches();
  assert.deepEqual(visible.map(l=>l.args[0]),[-107,40,81]);
  assert.ok(visible.every(l=>l.image===visible[0].image));
  w.meat=[];
  assert.equal(haunches().length,0);
});

test('injury, meal and rest signs follow the visible meters of residents and visitors',()=>{
  const w=Glenmoss.create(123);
  for(const a of [w.actors[0],Glenmoss.joinVillage(w,'Juniper')]){
    w.actors=[a];
    Object.assign(a,{x:0,hunger:59,rest:Glenmoss.restMax/4+1});
    const normal=paint.nameHeight(a);
    assert.deepEqual(signs(w),{});
    a.hunger=60;
    assert.deepEqual(Object.keys(signs(w)),['hunger']);
    assert.ok(paint.nameHeight(a)>normal);
    a.hunger=0;a.rest=Glenmoss.restMax/4;
    assert.deepEqual(Object.keys(signs(w)),['exhaustion']);
    a.rest=Glenmoss.restMax;a.bedWalk={unassisted:0};
    assert.ok(signs(w).exhaustion);
    delete a.bedWalk;
    a.life=9;
    assert.deepEqual(Object.keys(signs(w)),['hurt']);
    a.inside=true;
    assert.deepEqual(signs(w),{});
    a.inside=false;a.life=10;
    assert.deepEqual(signs(w),{});
    assert.equal(paint.nameHeight(a),normal);
  }
});

test('new hits lead, then warnings rotate one at a time without changing the world',()=>{
  const w=Glenmoss.create(123),a=w.actors[0];
  w.actors=[a];
  Object.assign(a,{x:0,life:5,hurt:100,hunger:95,rest:12});
  w.speed=10;
  const saved=JSON.stringify(w);
  const impact=signs(w,10).hurt,beat=signs(w,20).hurt;
  assert.equal(impact.image,beat.image);
  assert.notDeepEqual(impact.args,beat.args);
  const rotation=[30,50,70].map(t=>{
    const icons=Object.keys(signs(w,t));
    assert.equal(icons.length,1);
    return icons[0];
  });
  assert.deepEqual(rotation.sort(),['exhaustion','hunger','hurt']);
  assert.equal(JSON.stringify(w),saved);
});

test('collapse shows its cause, treatment replaces the broken heart and naps keep their own Z',()=>{
  const w=Glenmoss.create(123),a=w.actors[0];
  w.actors=[a];
  Object.assign(a,{x:0,life:0,hunger:100,rest:0,down:200});
  assert.deepEqual(Object.keys(signs(w)),['hurt']);
  a.tendedAt=0;
  assert.deepEqual(signs(w),{});
  for(const cause of ['exhaustion','hunger']){
    a.downCause=cause;
    assert.deepEqual(Object.keys(signs(w)),[cause]);
  }
  Object.assign(a,{down:0,life:10,hunger:0,camping:true});
  assert.deepEqual(signs(w),{});
  a.hunger=75;
  assert.ok(signs(w).hunger);
});

test('each cottage counts residents and visitors inside, including sleepers, but nobody on the doorstep',()=>{
  const w=Glenmoss.create(9),[first,second]=w.houses;
  second.build=10;
  const [resident,neighbor,outside]=w.actors,guest=Glenmoss.joinVillage(w,'Birch');
  Object.assign(resident,{inside:true,x:first.x-3,napping:true});
  Object.assign(guest,{inside:true,x:first.x+3,resting:true,action:'Reading a book'});
  Object.assign(neighbor,{inside:true,x:second.x,home:first.id});
  outside.x=first.x;
  assert.deepEqual(Glenmoss.cottageOccupants(w,first),[resident,guest]);
  assert.deepEqual(Glenmoss.cottageOccupants(w,second),[neighbor]);
  assert.ok(Glenmoss.sleeping(w,resident)&&!Glenmoss.sleeping(w,guest));
  guest.inside=false;
  assert.deepEqual(Glenmoss.cottageOccupants(w,first),[resident]);
});

test('cottage glass, night glow and daylight all follow the current occupants without redrawing the walls',()=>{
  const w=Glenmoss.create(9),h=w.houses[0],resident=w.actors[0];
  const reader=Glenmoss.joinVillage(w,'Birch');
  Object.assign(reader,{inside:true,x:h.x,resting:true,action:'Reading a book'});
  Object.assign(resident,{inside:true,x:h.x,napping:true});
  w.houses=[h];
  Glenmoss.setTimeLock(w,true);
  const walls=render(w).houses[0].image;
  for(const {colors} of faces(walls))assert.ok(colors.has('#22404b')&&!colors.has('#ff9137'));
  for(const hour of [12,0]){
    w.timeLock.seconds=hour*3600;
    function windows(actors){
      w.actors=actors;
      const {houses,layers}=render(w);
      assert.equal(houses[0].image,walls);
      // The daylight panes are drawn before the night shading. At night
      // the same panes also receive a warm overlay above the shading.
      return layers.filter(({image})=>image.width===11&&image.colors.has('#ff9137'))
        .map(({image})=>image.height);
    }
    const both=hour?[11,10]:[11,10,11,10],lower=hour?[11]:[11,11];
    h.lantern.lit=true;
    assert.deepEqual(windows([]),[]);
    assert.deepEqual(windows([reader]),both);
    assert.deepEqual(windows([reader,resident]),lower);
    h.lantern.lit=false;
    assert.deepEqual(windows([resident]),lower);
    assert.deepEqual(windows([reader]),both);
    assert.deepEqual(windows([]),[]);
  }
});

// Recognize a cached tree at any scale by the root at its ground coordinate.
function treeAt(scene,root){
  return scene.layers.find(({args:[x,y,width,height],image})=>{
    const scale=(width??image.width)/image.width;
    return Math.abs(x+(width??image.width)/2-root)<1e-9&&
      Math.abs(y+(height??image.height)-3*scale-Glenmoss.ground(root))<1e-9;
  });
}

test('Highland hills, woods and riverside trees pan at different speeds and reuse seasonal art',()=>{
  const w=Glenmoss.create(234);
  function backdrop(cam){
    const screen=canvas();
    paint.render(screen,w,1,cam);
    return [-180,-143,-128].map(y=>screen.layers.find(l=>l.image.width>=Glenmoss.valleyWidth&&l.args[1]===y));
  }
  const spring=backdrop(0),counts=spring.map(l=>l.image.layers.length);
  const panned=backdrop(100);
  assert.deepEqual(panned.map((l,i)=>spring[i].left-l.left),[22,42,100]);
  for(const [i,layer] of panned.entries()){
    assert.equal(layer.image,spring[i].image);
    assert.equal(layer.image.layers.length,counts[i]);
    assert.equal(layer.smooth,false);
  }
  const season=month=>{
    Glenmoss.setSeasonMode(w,'north',new Date(2026,month,15));
    return backdrop(0).map(l=>l.image);
  };
  const summer=season(5),autumn=season(8),winter=season(11),again=season(2);
  assert.equal(summer[0],spring[0].image);
  const colors=image=>[...faces(image)[0].colors];
  assert.ok(colors(spring[0].image).includes('#a5b863'));
  assert.ok(colors(autumn[0]).includes('#cca071'));
  assert.ok(colors(winter[0]).includes('#ebede2'));
  for(let i=0;i<3;i++){
    assert.equal(again[i],spring[i].image);
    assert.notDeepEqual(colors(summer[i]),colors(autumn[i]));
    assert.notDeepEqual(colors(autumn[i]),colors(winter[i]));
  }
});

test('winter ridges follow the sun, soften under cloud and reuse the blend at a fixed hour',()=>{
  const w=Glenmoss.create(234);
  Glenmoss.setSeasonMode(w,'north',new Date(2026,11,15));
  w.weather='Clear';
  function hills(hour,t=0){
    w.timeLock={seconds:hour*3600};
    return render(w,t).layers.find(l=>l.args[1]===-180).image.layers;
  }
  const layers=hills(8.5),morning=layers.at(-1).alpha,count=layers.length;
  assert.equal(hills(8.5,1).length,count);
  assert.equal(hills(12.25).at(-1).alpha,.5);
  const afternoon=hills(16).at(-1).alpha;
  assert.ok(morning<.2&&afternoon>.8);
  assert.equal(morning+afternoon,1);
  assert.equal(hills(23).at(-1).alpha,.5);
  w.previousWeather={weather:'Clear',windDir:1};w.changed=0;
  for(const weather of ['Snow','Rain','Storm','Mist']){
    w.weather=weather;
    assert.equal(hills(16).at(-1).alpha,afternoon);
    const halfway=hills(16,3.5).at(-1).alpha,cloudy=hills(16,7).at(-1).alpha;
    assert.ok(afternoon>halfway&&halfway>cloudy&&cloudy>=.5&&cloudy<.7);
  }
  assert.equal(new Set(layers.slice(count-2).map(l=>l.image)).size,2);
});

test('all four tree species, both cottages and roof snow follow the same sun without redrawing at rest',()=>{
  const w=Glenmoss.create(11);
  Glenmoss.setSeasonMode(w,'north',new Date(2026,11,15));
  w.weather='Clear';w.houses[1].build=10;
  const roots=[-249,-202,-56,-377];
  function scene(hour,t=0){
    w.timeLock={seconds:hour*3600};
    const screen=canvas();screen.width=Glenmoss.valleyWidth;
    paint.render(screen,w,t,0);
    const buildings=screen.layers.filter(l=>l.image.width===124&&l.image.height===106);
    assert.equal(buildings.length,4);
    return [...roots.map(x=>treeAt(screen,x)),...buildings].map(l=>l.image);
  }
  const art=scene(8.5),counts=art.map(a=>a.layers.length);
  assert.deepEqual(scene(8.5,1).map(a=>a.layers.length),counts);
  const afternoon=image=>image.layers.at(-1).alpha;
  assert.ok(art.every(image=>afternoon(image)<.2));
  const sources=art.map(faces);
  assert.ok(scene(16).every(image=>afternoon(image)>.8));
  w.previousWeather={weather:'Clear',windDir:1};w.weather='Snow';w.changed=0;
  assert.ok(scene(16,3.5).every(image=>afternoon(image)>.6&&afternoon(image)<.8));
  assert.ok(scene(16,7).every(image=>afternoon(image)>=.5&&afternoon(image)<.6));
  for(const [i,image] of scene(0,8).entries()){
    assert.equal(afternoon(image),.5);
    assert.equal(image,art[i]);
    faces(image).forEach((face,j)=>assert.equal(face,sources[i][j]));
  }
});

test('Twin falls animate both streams over cached rock and pan with the wooded bank',()=>{
  const w=Glenmoss.create(234);
  const currents=new Set(['#456c804c','#e0efea72','#f6f7e495']);
  function scene(t,cam=0,width=528){
    const screen=canvas(),ctx=screen.getContext(),foam=[];
    screen.width=width;
    const fill=ctx.fillRect.bind(ctx);
    ctx.fillRect=(x,y,...size)=>{
      if(currents.has(ctx.fillStyle))foam.push([x+ctx.tx,y+ctx.ty]);
      fill(x,y,...size);
    };
    paint.render(screen,w,t,cam);
    const bank=screen.layers.find(l=>l.args[1]===-143);
    const cliff=screen.layers.find(l=>l.image.colors.has('#578590'));
    return {cliff,bank,foam};
  }
  const start=scene(1),later=scene(1.05),panned=scene(1,100);
  const lip=528/2+18;
  assert.ok(start.foam.some(([x])=>x<lip-4)&&start.foam.some(([x])=>x>lip+4));
  assert.notDeepEqual(later.foam,start.foam);
  assert.equal(later.cliff.image,start.cliff.image);
  const shift=panned.bank.left-start.bank.left;
  assert.equal(panned.cliff.left-start.cliff.left,shift);
  assert.deepEqual(panned.foam,start.foam.map(([x,y])=>[x+shift,y]));
  Glenmoss.setSeasonMode(w,'north',new Date(2026,5,15));
  assert.equal(scene(1).cliff.image,start.cliff.image);
  Glenmoss.setSeasonMode(w,'north',new Date(2026,11,15));
  const winter=scene(1);
  assert.notEqual(winter.cliff.image,start.cliff.image);
  assert.ok(winter.cliff.image.colors.has('#bfd8cf'),'the stream still feeds the falls');
  assert.deepEqual(winter.foam,start.foam);
  const distant=scene(1,490,168);
  assert.equal(distant.cliff,undefined);
  assert.equal(distant.foam.length,0);
});

test('the four seasons repaint foliage while the same cottages stay put',()=>{
  const w=Glenmoss.create(234);
  w.houses[1].build=10;
  const before=JSON.stringify(w);
  const spring=render(w);
  assert.equal(JSON.stringify(w),before);
  assert.equal(spring.houses.length,2);
  assert.notEqual(spring.houses[0].image,spring.houses[1].image);
  const apple=scene=>treeAt(scene,-56).image;
  const palette=scene=>JSON.stringify([...faces(apple(scene))[0].colors]);
  const palettes=new Set([palette(spring)]);
  for(const month of [5,8,11]){
    Glenmoss.setSeasonMode(w,'north',new Date(2026,month,15));
    const scene=render(w);
    palettes.add(palette(scene));
    for(const house of spring.houses){
      const layers=scene.houses.filter(({args})=>args[0]===house.args[0]);
      assert.equal(layers[0].image,house.image);
      assert.deepEqual(layers[0].args,house.args);
      assert.equal(layers.length,month===11?2:1);
      if(month===11)assert.deepEqual(layers[1].args,house.args);
    }
  }
  assert.equal(palettes.size,4);
  Glenmoss.setSeasonMode(w,'cycle');
  assert.equal(apple(render(w)),apple(spring));
});

test('growth moves continuously around a fixed root and reuses a single tree image',()=>{
  const w=Glenmoss.create(3),tree=w.trees.find(t=>t.x===-56);
  w.trees=[tree];w.actors=[];tree.size=.827;tree.fruit=0;
  w.tick=9;w.weather='Rain';w.forecast=2000;
  const treeLayer=(t,world=w)=>treeAt(render(world,t),tree.x);
  const art=treeLayer(.99).image;
  Glenmoss.tick(w);
  const snapshot=JSON.stringify(w);
  let previous=0;
  for(const t of [1,1.02,1.1,1.55,1.99]){
    const {image,smooth,args:[x,y,width,height]}=treeLayer(t);
    const scale=width/image.width;
    assert.equal(image,art);
    assert.equal(smooth,true);
    assert.ok(scale>previous&&Math.abs(scale-(.827+.0015*(t-1)))<1e-9);
    assert.ok(Math.abs(x+width/2-tree.x)<1e-9);
    assert.ok(Math.abs(y+height-3*scale-Glenmoss.ground(tree.x))<1e-9);
    previous=scale;
  }
  assert.equal(JSON.stringify(w),snapshot);
  assert.deepEqual(treeLayer(1.55,Glenmoss.restore(JSON.parse(snapshot))).args,treeLayer(1.55).args);
  w.tick=19;w.weather='Clear';Glenmoss.tick(w);
  assert.equal(treeLayer(2).args[2],art.width*(.827+.0015));
  tree.size=0;
  assert.equal(treeLayer(2.01),undefined,'felling must never interpolate backwards');
});

test('the canopy fades in over a sprout and a full-grown tree stays pixel sharp',()=>{
  const w=Glenmoss.create(4),tree=w.trees.find(t=>t.x===-56);
  w.trees=[tree];w.actors=[];tree.fruit=0;
  const at=size=>{
    tree.size=size;
    return treeAt(render(w),tree.x);
  };
  assert.equal(at(.25),undefined);
  const sapling=at(.285);
  assert.ok(Math.abs(sapling.alpha-.5)<1e-9);
  assert.equal(at(.30).alpha,1);
  const full=at(1);
  assert.equal(full.image,sapling.image);
  assert.equal(full.smooth,false);
  assert.equal(full.args.length,2);
});

test('snow follows construction and disappears from burning or destroyed roofs',()=>{
  const w=Glenmoss.create(234);
  Glenmoss.setSeasonMode(w,'north',new Date(2026,0,15));
  const h=w.houses[0];
  w.houses=[h];
  for(const style of [0,1,2,3,4,5]){
    h.style=style;
    const stages=new Set();
    for(let b=1;b<=10;b++){
      h.build=b;
      const {houses}=render(w);
      assert.equal(houses.length,b<7?1:2);
      stages.add(houses[0].image);
    }
    assert.equal(stages.size,10);
  }
  h.fire=30;
  assert.equal(render(w).houses.length,1);
  delete h.fire;
  Object.assign(h,{burnedAt:0,build:0,health:0});
  assert.equal(render(w).houses.length,0);
  h.health=5;
  const [foundation]=render(w).houses;
  assert.equal(foundation.args.length,8);
  const [,,width,height,,,drawWidth,drawHeight]=foundation.args;
  assert.deepEqual([drawWidth,drawHeight],[width,height]);
  assert.ok(width>0&&width<65&&height===8);
});

test('all six cottages have equally low gables with clearance for the chimney cap',()=>{
  const w=Glenmoss.create(9);
  const h=w.houses[0];
  w.houses=[h];
  const peaks=new Set();
  for(let i=0;i<6;i++){
    h.style=i;
    for(const {tops:{roof,chimney}} of faces(render(w).houses[0].image)){
      assert.ok(chimney<roof&&roof<0);
      peaks.add(roof);
    }
  }
  assert.equal(peaks.size,1);
});

test('underground rock contains no decorative crystal pockets in any season',()=>{
  const w=Glenmoss.create(12);
  for(const month of [2,5,8,11]){
    Glenmoss.setSeasonMode(w,'north',new Date(2026,month,15));
    const {image}=render(w).layers.find(({args})=>args[0]===-700&&args[1]===-70);
    assert.ok(image.colors.has('#48303a'),'rock remains');
    for(const color of ['#191529','#ad78ff','#31bbc7'])assert.ok(!image.colors.has(color),color);
  }
});

test('the mine and bridge reuse the same artwork across loads, seasons and saves',()=>{
  const w=Glenmoss.create(12);
  const cached=scene=>{
    const layer=(x,y)=>scene.layers.find(({args})=>args[0]===x&&args[1]===y).image;
    const mine=layer(Glenmoss.pitX-175-34,-26),bridge=layer(-24,-24);
    assert.ok(mine.colors.has('#887369')&&mine.colors.has('#181625'));
    assert.ok(!mine.colors.has('#ffd394'),'buried iron lacks the highlights of loose metal');
    assert.ok(!mine.colors.has('#fe9123')&&!mine.colors.has('#fff890'),'no fixed mine lanterns');
    assert.ok(mine.colors.has('#05061895'),'the tunnel itself is shaded');
    assert.ok(bridge.colors.has('#27484a'));
    return {mine,bridge};
  };
  const original=cached(render(w));
  w.mine.ore+=3;w.mine.drives[1].loads++;
  Glenmoss.setSeasonMode(w,'north',new Date(2026,0,15));
  const later=cached(render(Glenmoss.restore(structuredClone(w)),9));
  assert.equal(original.mine,later.mine);
  assert.equal(original.bridge,later.bridge);
});

test('simultaneous miners are separately visible on the ladder and stay aligned with the ore',()=>{
  const x=Glenmoss.pitX;
  for(const [index,side] of [[0,1],[1,-1]]){
    const a={x,depth:55,task:{job:'mine',index}};
    assert.equal(paint.actorX(a),x+side*2.5);
    assert.equal(paint.actorX(a,{x,depth:2}),x+side*2);
    a.x=x+side*100;
    assert.equal(paint.actorX(a),a.x);
  }
});

test('the windmill turns a single cached rotor and snow redraws only when its depth changes',()=>{
  const w=Glenmoss.create(7);
  w.blades=.5;w.snow=.4;
  const layers=t=>{
    const {layers}=render(w,t);
    const image=(width,height)=>layers.find(l=>l.image.width===width&&l.image.height===height).image;
    return [image(90,90),image(1400,88)];
  };
  const [rotor,snow]=layers(1);
  const fills=paper=>paper.getContext('2d').fills;
  const first=[fills(rotor),fills(snow)];
  assert.ok(first.every(n=>n>0));
  layers(1.03);
  assert.deepEqual([fills(rotor),fills(snow)],first);
  w.blades-=.02;
  assert.equal(layers(1.1)[0],rotor);
  assert.equal(fills(rotor),first[0]);
  assert.equal(fills(snow),first[1]);
  const angle=fills(rotor);
  w.snow=.75;
  assert.equal(layers(1.2)[1],snow);
  assert.ok(fills(snow)>first[1]);
  assert.equal(fills(rotor),angle);
});

// Clouds scale to the sky height. The sun and moon draw at native size.
const cloudLayers=screen=>screen.layers.filter(l=>l.args.length===4&&l.image.getContext().pixels);
const discLayers=screen=>screen.layers.filter(l=>l.args.length===2&&l.image.getContext().pixels);

test('Highland light warms both discs near the hills and keeps their artwork behind clouds',()=>{
  const w=Glenmoss.create(13);
  Glenmoss.setTimeLock(w,true);
  function at(hour){
    w.timeLock.seconds=hour*3600;
    const screen=render(w),discs=discLayers(screen);
    assert.ok(discs.every(l=>l.smooth&&screen.layers.indexOf(l)<screen.layers.indexOf(cloudLayers(screen)[0])));
    return discs;
  }
  const day=at(12),night=at(0);
  assert.equal(day.length,1);
  assert.equal(night.length,1);
  assert.notEqual(day[0].image,night[0].image);
  for(const [high,rise,set] of [[day,at(8),at(16.5)],[night,at(20.5),at(4)]]){
    const [normal,warm]=rise;
    assert.equal(normal.image,high[0].image);
    assert.equal(warm.image,set[1].image);
    assert.notEqual(warm.image,normal.image);
    assert.deepEqual(warm.args,normal.args);
    assert.ok(warm.alpha>0&&warm.alpha<1);
    assert.ok(Math.abs(warm.alpha-set[1].alpha)<1e-10);
    const centerBlue=image=>image.getContext().pixels[4*(image.width*image.height/2+image.width/2)+2];
    assert.ok(centerBlue(warm.image)<centerBlue(normal.image));
  }
});

test('clouds follow the forecast blend and reuse one bank across wet weather',()=>{
  const w=Glenmoss.create(13);
  Glenmoss.setTimeLock(w,true);w.timeLock.seconds=12*3600;
  function sky(weather,from=weather,elapsed=70){
    Object.assign(w,{weather,previousWeather:{weather:from,windDir:1},changed:100,tick:100+elapsed});
    return cloudLayers(render(w,w.tick*Glenmoss.step));
  }
  const clear=sky('Clear'),wind=sky('Wind'),mist=sky('Mist'),rain=sky('Rain');
  // At midday the wet bank has a second, darker tint over the same shapes.
  assert.ok(clear.length&&wind.length&&mist.length);
  assert.equal(rain.length,2*mist.length);
  for(const [i,l] of mist.entries())assert.equal(rain[i*2].image,l.image);
  const images=new Set([...clear,...wind,...mist].map(l=>l.image));
  assert.equal(images.size,clear.length+wind.length+mist.length);
  for(const image of images)assert.ok(image.getContext().pixels.some((v,i)=>i%4===3&&v>0));
  function same(layers,expected,weight=1){
    assert.equal(layers.length,expected.length);
    for(const [i,l] of layers.entries()){
      assert.equal(l.image,expected[i].image);
      assert.equal(l.alpha,expected[i].alpha*weight);
      assert.equal(l.left,expected[i].left);
    }
  }
  same(sky('Wind','Clear',0),clear);
  same(sky('Wind','Clear',35),[...clear,...wind],.5);
  same(sky('Wind','Clear',70),wind);
  same(sky('Snow','Rain',35),rain);
  same(sky('Storm'),rain);
  same(sky('Clear','Storm',70),clear);
});

test('clouds, solar position and blades change between ticks and the sky lock holds the sun',()=>{
  const w=Glenmoss.create(13);
  w.tick=10;w.actors=[];
  function sample(t){
    const screen=canvas();
    paint.render(screen,w,t,0);
    return {sun:discLayers(screen)[0].left,cloud:cloudLayers(screen)[0].left,angle:screen.rotations[0]};
  }
  const start=sample(1),next=sample(1.016);
  for(const key of ['sun','cloud']){
    assert.ok(next[key]>start[key]&&next[key]-start[key]<.1,key);
  }
  assert.ok(next.angle<start.angle&&start.angle-next.angle<.1);
  Glenmoss.setTimeLock(w,true);
  assert.equal(sample(1.05).sun,start.sun);
  assert.ok(sample(1.05).cloud>next.cloud);
  w.windDir=-1;
  assert.ok(sample(1.05).cloud<start.cloud);
  assert.ok(sample(1.05).angle<next.angle);
});

test('Fit scales a single moving cloud strip and reuses the color fades through snowfall',()=>{
  const w=Glenmoss.create(11);
  Object.assign(w,{timeLock:{seconds:16*3600},tick:35,weather:'Snow',windDir:1,
    previousWeather:{weather:'Clear',windDir:1},changed:0});
  function frame(t){
    const screen=canvas();
    screen.width=Glenmoss.valleyWidth;screen.height=722;
    paint.render(screen,w,t,0);
    const bands=screen.layers.filter(l=>l.args.length===4&&l.image.layers.some(c=>cloudLayers(c.image).length));
    assert.equal(bands.length,1);
    assert.ok(bands[0].smooth);
    const [sky,snow]=screen.layers.filter(l=>l.image.width===1);
    return {strip:bands[0].image,sky:sky.image,snow};
  }
  const a=frame(3.5),cloud=a.strip.layers.at(-1),fills=a.sky.getContext().fills;
  const tint=cloudLayers(cloud.image).at(-1);
  const b=frame(3.516),moved=b.strip.layers.at(-1);
  assert.equal(a.strip,b.strip);
  assert.equal(cloud.image,moved.image);
  assert.notEqual(cloudLayers(moved.image).at(-1).alpha,tint.alpha);
  assert.ok(moved.left>cloud.left&&moved.left-cloud.left<1);
  assert.equal(a.snow.image,b.snow.image);
  assert.ok(b.snow.alpha>a.snow.alpha);
  assert.equal(b.sky.getContext().fills,fills);
  w.timeLock.seconds=18*3600;
  const later=frame(4);
  assert.equal(a.sky,later.sky);
  assert.equal(later.sky.getContext().fills,fills+1);
  const steady=frame(7).strip.layers.at(-1),count=steady.image.layers.length;
  const next=frame(7.016).strip.layers.at(-1);
  assert.equal(steady.image,next.image);
  assert.equal(next.image.layers.length,count,'steady light reuses the blended cloud');
  assert.ok(next.left>steady.left);
});

test('night lighting reuses a world-sized layer and follows zoom and mine panning',()=>{
  const w=Glenmoss.create(11);
  w.timeLock={seconds:0};
  function lightMap(width,height,scale,y){
    const screen=canvas();
    screen.width=width*scale;screen.height=height;
    paint.render(screen,w,1,0,null,true,y,scale);
    const layer=screen.layers.find(l=>l.image.width===width&&l.image.height===height);
    assert.deepEqual(layer.args,[0,0]);
    return layer.image;
  }
  const fit=lightMap(1284,722,1,505);
  assert.equal(lightMap(1284,722,1,504),fit);
  const mine=lightMap(535,265,3,-7);
  assert.notEqual(mine,fit);
  assert.deepEqual(mine.layers.filter(l=>l.image.width===1).map(l=>l.args),[[0,0,535,265]]);
});

test('windmill sails turn anticlockwise through zero at each speed',()=>{
  for(const [weather,grain,speed] of [['Clear',0,.18],['Clear',1,.32],['Wind',0,.52],['Storm',0,.77]]){
    const w=Glenmoss.create(13);
    Object.assign(w,{weather,grain,blades:0});
    Glenmoss.tick(w);
    assert.ok(Math.abs(w.blades-(2*Math.PI-speed*Glenmoss.step))<1e-10);
    Glenmoss.tick(w);
    assert.ok(Math.abs(w.blades-(2*Math.PI-2*speed*Glenmoss.step))<1e-10);
  }
});

test('changing eggs, lanterns and resting animals choose the matching sprite',()=>{
  const w=Glenmoss.create(9);
  const hen=w.actors.find(a=>a.kind==='Hen');
  w.actors=[hen];
  const n=w.nests.find(n=>Math.abs(n.x)<200),l=w.lighting.posts.find(l=>Math.abs(l.x)<200);
  function sprites(){
    const {layers}=render(w);
    const at=(x,width)=>layers.find(s=>s.args[0]===x&&s.image.width===width).image;
    const animal=layers.find(s=>s.args[0]<0&&s.args[0]>-9&&s.args[1]===-s.image.height).image;
    return [at(n.x-10,20),at(l.x-12,24),animal];
  }
  n.eggs=0;l.lit=false;hen.resting=false;
  const first=sprites();
  n.eggs=5;l.lit=true;hen.resting=true;
  const changed=sprites();
  n.eggs=90;
  const full=sprites();
  n.eggs=0;l.lit=false;hen.resting=false;
  const again=sprites();
  for(let i=0;i<3;i++){
    assert.notEqual(changed[i],first[i]);
    assert.equal(changed[i],full[i]);
    assert.equal(first[i],again[i]);
  }
});

test('visitor portraits follow normalized login names independently of valley and login order',()=>{
  function portrait(name,seed){
    const w=Glenmoss.create(seed),screen=canvas();
    w.next+=seed;
    const a=Glenmoss.joinVillage(w,name),saved=JSON.stringify(a);
    paint.portrait(screen,a);
    assert.equal(JSON.stringify(a),saved);
    return JSON.stringify([[...screen.colors],screen.layers.map(l=>[...l.image.colors])]);
  }
  const original=portrait('Renée Moss',1);
  const names=['Aurora','Finch','Moss','Thistle','Birch','Larkspur','Ada','Oak','Thyme','Gale','Pip','Ember','Ivy'];
  assert.equal(new Set(names.map(portrait)).size,names.length);
  assert.equal(portrait('RENE\u0301E   MOSS',34),original);
});

test('an undiscovered visitor keeps their appearance after reload and other characters still render',()=>{
  const w=Glenmoss.create(12,{visitorsOnly:true}),guest=Glenmoss.joinVillage(w,'Gale');
  const portrait=canvas();
  paint.portrait(portrait,guest);
  Object.assign(guest,{x:0,life:0,down:1});
  Glenmoss.tick(w);

  const saved=Glenmoss.restore(JSON.parse(JSON.stringify(w))),screen=canvas();
  assert.equal(saved.family.bodies[0].name,guest.kind);
  paint.render(screen,saved,1,0);
  for(const color of portrait.colors)assert.ok(screen.colors.has(color));

  const next=Glenmoss.joinVillage(saved,'Finch');
  Object.assign(next,{x:100,life:9});
  assert.ok(signs(saved,1).hurt);
});

test('a bad sprite, door or glow cannot interrupt a live frame or portrait',()=>{
  const w=Glenmoss.create(14);
  w.clockOffset=15*3600;
  const [adult,child,healthy,rabbit]=w.actors;
  delete adult.style;
  child.age=9;child.look=99;
  healthy.life=9;
  rabbit.kind='Nightwing';
  const badMonster={...rabbit,kind:'Rabbit',group:'monster',id:w.next++};
  w.actors.push(badMonster);
  w.family.bodies.push({agent:true,x:0,age:25,style:5,dir:1});
  delete w.houses[0].x;
  delete w.lighting.posts[2].y;
  w.fx=[{type:'spark',t:0,x:0}];
  for(const a of [adult,child,rabbit,badMonster])paint.portrait(canvas(),a);
  paint.render(canvas(),w,.1,0,new Map());
  assert.ok(signs(w,.1).hurt);
});

test('disabling flashes keeps the lightning bolt through the strike without brightening the screen',()=>{
  const w=Glenmoss.create(15);
  Object.assign(w,{weather:'Storm',lightning:20,strikeX:70,strikeY:-56});
  for(const flash of [false,true])for(let age=0;age<=4;age++){
    const screen=canvas();
    w.tick=w.lightning+age;
    paint.render(screen,w,w.tick*Glenmoss.step,0,undefined,flash);
    assert.equal(screen.colors.has('#a1ccff94'),age<4);
    assert.equal([...screen.colors].some(c=>c.startsWith('#e6ffff')),flash&&age<4);
  }
});

test('a bad rocket cannot hide the people beneath the fireworks, with flashes on or off',()=>{
  const w=Glenmoss.create(15);
  w.clockOffset=(99*24-8)*3600-40;
  Glenmoss.tick(w);
  w.actors[0].life=9;
  const first=w.festival.shots[0],t=first.burst*Glenmoss.step+.1;
  for(const key of ['color','launch','seed']){
    w.festival.shots[0]={...first,[key]:undefined};
    paint.render(canvas(),w,t,0,undefined,false);
    assert.ok(signs(w,t).hurt);
  }
  delete w.festival.shots;
  assert.ok(signs(w,t).hurt);
});

test('tree fires reach from the trunk into the crown, with a narrower spread on pines',()=>{
  const w=Glenmoss.create(11);
  w.actors=[];
  function flames(site,t=1){
    const screen=canvas(),ctx=screen.getContext(),points=[];
    site.fire=site.type?30:60;
    ctx.fillRect=(x,y,width)=>{
      if(ctx.fillStyle==='#de3920')points.push([x+width/2-site.x,Glenmoss.ground(site.x)-y]);
    };
    paint.render(screen,w,t,site.x);
    delete site.fire;
    return points;
  }
  const spread=points=>Math.max(...points.map(([x])=>Math.abs(x)));
  const tree=x=>w.trees.find(b=>b.x===x);
  assert.ok(flames(w.houses[0]).every(([,height])=>height>40));
  for(const size of [1,.55]){
    const oak=tree(-274),pine=tree(389);
    oak.size=pine.size=size;
    const broad=flames(oak),narrow=flames(pine);
    assert.ok(spread(broad)>spread(narrow));
    for(const [site,points] of [[oak,broad],[pine,narrow]]){
      const height=Glenmoss.treeHeight(site)*size;
      assert.ok(points.some(([,y])=>y<6));
      assert.ok(points.some(([,y])=>y>height*.9));
      const target=Glenmoss.ground(site.x)-Glenmoss.firePoint(site).y;
      assert.ok(target>height*.6&&target<height*.8);
      assert.notDeepEqual(points,flames(site,1.25));
    }
  }
});

test('the pennant ripples from a fixed mast and turns with the same breeze as chimney smoke',()=>{
  const w=Glenmoss.create(15);
  w.actors=[];w.weather='Wind';w.windDir=1;
  const flag=t=>{
    const screen=canvas(),ctx=screen.getContext(),edge=[];
    ctx.fillRect=(x,y)=>{if(ctx.fillStyle==='#e88454')edge.push([x,y])};
    paint.render(screen,w,t,220);
    return edge;
  };
  const east=flag(1),later=flag(1.25);
  assert.ok(east.length>10&&east.every(([x])=>x>0));
  assert.deepEqual(east[0],later[0]);
  assert.notDeepEqual(east,later);
  w.previousWeather={weather:'Wind',windDir:1};w.windDir=-1;w.changed=10;
  assert.deepEqual(flag(1),east);
  assert.ok(flag(4.5).every(([x])=>x===0));
  assert.ok(flag(8).every(([x])=>x<0));
});

test('the same chimney drifts downwind, with a different rhythm for each cottage',()=>{
  const w=Glenmoss.create(15);
  w.actors=[];w.weather='Wind';
  const puffs=()=>render(w,8).layers.filter(l=>l.image.width===20&&l.image.height===16).map(l=>l.args);
  w.windDir=-1;
  const left=puffs();
  w.windDir=1;
  const right=puffs();
  assert.ok(left.length>=8);
  assert.ok(right.every(([x,y],i)=>x>=left[i][0]&&y===left[i][1]));
  assert.ok(right.some(([x],i)=>x-left[i][0]>25));
  const [first,second]=w.houses;
  first.build=0;second.build=10;
  assert.notDeepEqual(puffs().map(p=>p[2]),right.map(p=>p[2]));
});

test('falling snow and rain stay over the same ground when panning or following a miner',()=>{
  const w=Glenmoss.create(22);
  w.actors=[];w.paused=true;w.timeLock={seconds:14*3600};
  const colors=new Set(['#dae9ffb0','#f6fbfff2','#dfecfd8c','#caeefb42']);
  function drops(cam,baseline,scale,t=173.5){
    const screen=canvas(),ctx=screen.getContext(),points=[];
    const origin=Math.round((screen.width/2-cam)*scale)/scale;
    screen.width*=scale;
    ctx.fillRect=(x,y,width,height)=>{
      if(!colors.has(ctx.fillStyle))return;
      // Compare only the ground shared by all three views, in world pixels.
      x+=ctx.tx-origin;y+=ctx.ty-baseline;
      if(Math.abs(x)<165&&y>=-110&&y<0)points.push([x,y,width,height]);
    };
    paint.render(screen,w,t,cam,undefined,true,baseline,scale);
    return points;
  }
  for(const [weather,severe,windDir] of [['Snow',false,1],['Snow',true,-1],
      ['Rain',false,-1],['Storm',false,1],['Storm',true,-1]]){
    Object.assign(w,{weather,severe,windDir});
    const fixed=drops(0,176,1);
    assert.ok(fixed.length>50);
    assert.deepEqual(drops(75,176,1),fixed);
    assert.deepEqual(drops(-82.25,117,4),fixed);
    assert.notDeepEqual(drops(0,176,1,174),fixed);
  }
});

test('rain, flakes and low mist fade at both ends, including fractional frames',()=>{
  const {changeWeather}=require('../src/weather');
  for(const [weather,color] of [['Rain','#caeefb42'],['Snow','#dae9ffb0'],['Mist',null]]){
    const w=Glenmoss.create(22);
    w.actors=[];w.timeLock={seconds:14*3600};
    function opacity(dt){
      const screen=canvas(),ctx=screen.getContext();
      let opacity=0;
      ctx.fillRect=()=>{if(color&&ctx.fillStyle===color)opacity=Math.max(opacity,ctx.globalAlpha)};
      ctx.drawImage=image=>{
        if(!color&&image.width===128&&image.height===32)opacity=Math.max(opacity,ctx.globalAlpha);
      };
      paint.render(screen,w,w.changed*Glenmoss.step+dt,0);
      return opacity;
    }
    changeWeather(w,weather,300);
    assert.equal(opacity(0),0);
    assert.ok(opacity(1)<opacity(3.5)&&opacity(3.5)<opacity(3.55)&&opacity(3.55)<opacity(7));
    w.tick=100;
    changeWeather(w,'Clear',300);
    assert.ok(opacity(0)>opacity(3.5)&&opacity(3.5)>opacity(6)&&opacity(6)>0);
    assert.equal(opacity(7),0);
  }
});

test('a meteor and a flock hold their course on repaint and take new paths on later crossings',()=>{
  for(const [hour,color,t,period] of [[0,'#bddafa',23.6,29],[13,'#345a7c',11,86]]){
    const w=Glenmoss.create(101);
    w.timeLock={seconds:hour*3600};w.actors=[];
    function path(time){
      const screen=canvas(),ctx=screen.getContext(),points=[];
      ctx.fillRect=(x,y)=>{if(ctx.fillStyle===color)points.push([x,y])};
      paint.render(screen,w,time,0);
      return points;
    }
    const course=path(t);
    assert.ok(course.length>0);
    assert.notDeepEqual(path(t+period),course);
    w.seed+=3245;
    assert.deepEqual(path(t),course);
  }
});
