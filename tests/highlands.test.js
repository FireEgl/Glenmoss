'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const Glenmoss=require('../src/world');

// Observe the real painter's layers without adding a canvas dependency to Node.
function canvas(){
  const layers=[],colors=new Set(),tops={roof:Infinity,chimney:Infinity};
  const gradient=()=>({addColorStop(){}});
  const ctx={
    save(){},restore(){},scale(){},rotate(){},translate(){},setTransform(){},clearRect(){},
    getTransform:()=>({a:1}),createLinearGradient:gradient,createRadialGradient:gradient,
    fills:0,
    fillRect(x,y){
      this.fills++;
      if(typeof this.fillStyle==='string')colors.add(this.fillStyle);
      // This context omits translation. Both chimney caps start at x >= 10
      // in cottage coordinates, and both gables have a finial to the left.
      const side=x<10?'roof':'chimney';
      if(y<tops[side])tops[side]=y;
    },
    drawImage(image,...args){layers.push({image,args})}
  };
  return {width:528,height:237,colors,layers,tops,getContext:()=>ctx};
}
const source=['monsters','paint'].map(name=>fs.readFileSync(require.resolve('../src/'+name),'utf8')).join('\n');
const paint=vm.compileFunction(source+'\nreturn Paint;',['Glenmoss','document'])(Glenmoss,{createElement:canvas});
function render(w,t=1){
  const screen=canvas();
  paint.render(screen,w,t,0);
  // Each cottage and its snow overlay share a canvas size and an origin.
  const houses=screen.layers.filter(({image})=>image.width===124&&image.height===106);
  const trees=screen.layers.filter(({image})=>image.width===168&&image.height===178);
  return {houses,trees,layers:screen.layers};
}

test('the four seasons repaint foliage while the same cottages stay put',()=>{
  const w=Glenmoss.create(234);
  w.houses[1].build=10;
  const before=JSON.stringify(w);
  const spring=render(w);
  assert.equal(JSON.stringify(w),before);
  assert.equal(spring.houses.length,2);
  assert.notEqual(spring.houses[0].image,spring.houses[1].image);
  const apple=layers=>layers.trees.find(({args})=>args[0]===-56-84).image;
  const palettes=new Set([JSON.stringify([...apple(spring).colors])]);
  for(const month of [5,8,11]){
    Glenmoss.setSeasonMode(w,'north',new Date(2026,month,15));
    const scene=render(w);
    palettes.add(JSON.stringify([...apple(scene).colors]));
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
    const {roof,chimney}=render(w).houses[0].image.tops;
    assert.ok(chimney<roof&&roof<0);
    peaks.add(roof);
  }
  assert.equal(peaks.size,1);
});

test('the mine and bridge reuse the same artwork across loads, seasons and saves',()=>{
  const w=Glenmoss.create(12);
  const cached=scene=>{
    const layer=(x,y)=>scene.layers.find(({args})=>args[0]===x&&args[1]===y).image;
    const mine=layer(Glenmoss.pitX-175-34,-26),bridge=layer(-24,-24);
    assert.ok(mine.colors.has('#ffd394')&&mine.colors.has('#181625'));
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
    assert.equal(paint.actorX(a),x+side*6);
    assert.equal(paint.actorX(a,{x,depth:2}),x+side*2);
    a.x=x+side*100;
    assert.equal(paint.actorX(a),a.x);
  }
});

test('the rotor and snow reuse their canvases and redraw only when their inputs change',()=>{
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
  w.blades+=.02;
  assert.equal(layers(1.1)[0],rotor);
  assert.ok(fills(rotor)>first[0]);
  assert.equal(fills(snow),first[1]);
  const angle=fills(rotor);
  w.snow=.75;
  assert.equal(layers(1.2)[1],snow);
  assert.ok(fills(snow)>first[1]);
  assert.equal(fills(rotor),angle);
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
