const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const Glenmoss=require('../src/world');
const {extractionTicks,mine}=require('../src/work');
const sound=['../assets/reactions','../src/sound'].map(file=>fs.readFileSync(require.resolve(file),'utf8')).join('\n');

// Capture Web Audio scheduling requests without requiring an output device.
function recorder(overrides={}){
  const times=[],sources=[],curves=[],panners=[];
  const param=()=>({
    targets:[],setValueAtTime(){},linearRampToValueAtTime(){},exponentialRampToValueAtTime(){},
    setTargetAtTime(value){this.targets.push(value)},
    setValueCurveAtTime(data,at,len){curves.push({data,at,len})}
  });
  const node=()=>({
    connect(dest){this.output=dest;return dest},disconnect(){this.output=null},start(at){times.push(at);this.started=true},stop(){this.stopped=true},
    gain:param(),frequency:param(),playbackRate:param(),pan:{},Q:{}
  });
  const ctx={
    currentTime:0,baseLatency:.023,state:'running',sampleRate:100,
    createBuffer(channels,size,rate){
      const data=Array.from({length:channels},()=>new Float32Array(size));
      return {numberOfChannels:channels,sampleRate:rate,duration:size/rate,getChannelData:i=>data[i]};
    },
    createGain:node,createOscillator:node,
    createStereoPanner(){const p=node();panners.push(p);return p},
    createBufferSource(){const source=node();sources.push(source);return source},
    createBiquadFilter:node,
    createDynamicsCompressor:()=>({...node(),threshold:{},knee:{},ratio:{},attack:{},release:{}})
  };
  const audio=vm.runInNewContext(sound+'\ncreateGlenmossAudio()',{
    Glenmoss,atob,AudioContext:function(){return ctx},...overrides
  });
  audio.setVolumes(.54,.62,.54);
  audio.active(true);
  times.length=0;
  return {ctx,audio,times,sources,curves,panners};
}

test('a suspended mixer can be retried even with a resume pending from an earlier gesture',async()=>{
  const {audio,ctx,sources}=recorder();
  const loops=sources.slice();
  ctx.state='suspended';
  let release;
  ctx.resume=()=>new Promise(resolve=>{release=resolve});
  const pending=audio.resume();
  assert.equal(audio.needsResume(),true);
  ctx.resume=async()=>{ctx.state='running'};
  await audio.resume();
  assert.equal(audio.needsResume(),false);
  release();await pending;
  ctx.state='interrupted';
  assert.equal(audio.needsResume(),true);
  await audio.resume();
  assert.equal(audio.needsResume(),false);
  assert.deepEqual(sources,loops);
  assert.ok(loops.every(source=>!source.stopped));
});

test('master gain scales the complete output without restarting sources or changing channel levels',()=>{
  const {audio,sources,panners}=recorder();
  const water=sources[0].output,mix=water.output;
  audio.step({tick:5,speed:1,actors:[],fx:[{t:5,x:0,sound:'Frog'},{t:5,x:8,type:'hit'}]},0,548);
  assert.equal(panners.length,2);
  const channels=[water,...panners.map(p=>p.output)];
  for(const bus of channels.slice(1))assert.equal(bus.output.output,mix);
  const levels=channels.map(c=>c.gain.targets.slice());
  const count=sources.length;
  audio.active(true,.25);
  audio.active(true,.25);
  audio.active(false,.25);
  audio.active(true,.25);
  audio.active(true,0);
  assert.deepEqual(mix.gain.targets,[.78,.195,0,.195,0]);
  assert.deepEqual(channels.map(c=>c.gain.targets),levels);
  assert.equal(sources.length,count);
  assert.ok(sources.slice(0,4).every(s=>s.started&&!s.stopped));
});

test('ambient layers stay running independently across changes of weather and camera',()=>{
  const {ctx,audio,sources}=recorder();
  assert.equal(sources.length,4);
  assert.equal(new Set(sources.map(s=>s.buffer)).size,4);
  assert.equal(new Set(sources.map(s=>s.loopEnd)).size,4);
  for(const s of sources.filter(s=>s.buffer.numberOfChannels===1)){
    assert.ok(s.loop&&s.loopEnd>10&&s.loopEnd<s.buffer.duration);
    const data=s.buffer.getChannelData(0);
    assert.equal(data[0],data[Math.round(s.loopEnd*ctx.sampleRate)]);
    assert.ok(data.every(Number.isFinite));
  }
  for(const weather of ['Rain','Wind','Storm','Clear','Snow']){
    ctx.currentTime+=7;
    audio.scene({weather,tick:1200},Math.sin(ctx.currentTime)*350,548);
  }
  assert.equal(sources.filter(s=>s.loop).length,4);
  assert.ok(sources.filter(s=>s.loop).every(s=>s.started&&!s.stopped));
});

test('the waterfall plays steady stereo through weather, camera movement and loud effects',()=>{
  const {ctx,audio,sources}=recorder();
  const flow=sources.find(s=>s.buffer.numberOfChannels===2);
  assert.ok(flow.loop&&flow.started);
  const gain=flow.output.gain;
  audio.setVolumes(.54,.62,.55);
  for(let tick=1;tick<50;tick++){
    ctx.currentTime=tick;
    const w={weather:tick%2?'Storm':'Clear',tick,speed:1,lightning:tick,actors:[],fx:[]};
    audio.scene(w,tick%2?-500:500,300);
    audio.step(w,0,548);
  }
  assert.ok(!flow.stopped);
  assert.deepEqual(gain.targets,[.54,.55]);
  audio.setVolumes(.54,.62,0);
  assert.deepEqual(gain.targets,[.54,.55,0]);
  assert.notDeepEqual(flow.buffer.getChannelData(0),flow.buffer.getChannelData(1));
});

function checkCall(source){
  const {buffer,playbackRate}=source;
  assert.equal(buffer.sampleRate,12000);
  assert.ok(playbackRate.value>=.93&&playbackRate.value<=1.07);
  const data=buffer.getChannelData(0);
  assert.ok(data.some(x=>Math.abs(x)>.15));
  assert.equal(data[0],0);
  assert.equal(data.at(-1),0);
}
test('distant wildlife calls fade smoothly from and to silence',()=>{
  for(const tick of [1,1200]){
    const {audio,sources,times}=recorder();
    audio.scene({weather:'Clear',tick},15,548);
    assert.ok(times.at(-1)>0);
    checkCall(sources.at(-1));
  }
});

test('ore strikes stay evenly spaced for the entire shift despite uneven frame times',()=>{
  for(const speed of [1,2,5,10]){
    const {ctx,audio,times}=recorder();
    const w=Glenmoss.create(12345);
    // Arrival travel times affect when the first miner reaches the ore.
    while(w.tick<2000&&!w.actors.some(a=>a.task?.phase==='extract'))Glenmoss.tick(w);
    const miner=w.actors.find(a=>a.task?.phase==='extract');
    assert.ok(miner);
    w.speed=speed;
    for(let i=0;i<extractionTicks;i++){
      ctx.currentTime=i*Glenmoss.step/speed+(i%3)*.007;
      Glenmoss.tick(w);
      audio.step({tick:w.tick,speed,actors:[miner],fx:[]},-98,548);
    }
    const strikes=[...new Set(times)];
    assert.equal(strikes.length,mine.extractionStrikes);
    for(let i=1;i<strikes.length;i++){
      assert.ok(Math.abs(strikes[i]-strikes[i-1]-.6/speed)<.001);
    }
  }
});

test('two villagers can swing the same tool together, and replaying a tick stays silent',()=>{
  const {audio,times}=recorder();
  const worker=x=>({group:'person',x,swing:11,task:{job:'build'}});
  const w={speed:1,tick:11,actors:[worker(-50),worker(50)],fx:[]};
  audio.step(w,0,548);
  assert.equal(times.length,8); // Two hammer blows, four layers apiece.
  audio.step(w,0,548);
  assert.equal(times.length,8);
  audio.active(false);
  w.tick++;w.actors[0].swing=w.tick;
  audio.step(w,0,548);
  assert.equal(times.length,8);
});

test('the last axe blow still sounds when the worker starts hauling wood on that tick',()=>{
  const {audio,times}=recorder();
  const w=Glenmoss.create(123),p=w.actors.find(a=>a.role==='Carpenter');
  const tree=w.trees.find(b=>!b.protected);
  w.actors=[p];p.x=tree.x;
  p.task={job:'fell',id:tree.id,x:tree.x,work:39};
  Glenmoss.tick(w);
  assert.equal(p.load,'wood');
  audio.step(w,p.x,548);
  assert.ok(times.length>0);
});

test('hunger and tiredness follow the nearby sign on Action sounds, including visiting miners',()=>{
  const {audio,ctx,sources,panners}=recorder();
  const w=Glenmoss.create(18),a=w.actors[0],guest=Glenmoss.joinVillage(w,'Mallow');
  w.actors=[a,guest];w.speed=10;
  Object.assign(a,{x:-52,hunger:60,move:true});
  Object.assign(guest,{x:22,depth:55,rest:Glenmoss.restMax/4});
  const before=structuredClone(w);
  audio.setVolumes(0,.62,0,0,0);
  const hear=t=>{ctx.currentTime=t;audio.scene(w,0,200)};
  hear(1);
  const yawn=sources.at(-1);
  assert.equal(panners.length,1);
  assert.equal(panners[0].pan.value,.22);
  assert.equal(panners[0].output.gain.targets.at(-1),.62);
  hear(2);hear(4);
  assert.equal(panners.length,1,'no pileup, even at 10×');
  hear(8);
  const stomach=sources.at(-1);
  assert.equal(panners.length,2);
  assert.equal(panners[1].pan.value,-.52);
  assert.notEqual(stomach.buffer,yawn.buffer);
  for(const sample of [stomach,yawn]){
    assert.ok(sample.started&&!sample.loop);
    assert.ok(sample.buffer.duration>1&&sample.buffer.duration<2);
    assert.ok(sample.buffer.getChannelData(0).some(x=>Math.abs(x)>.1));
    assert.ok(sample.output.gain.value>0&&sample.output.gain.value<.06);
  }
  hear(15);
  assert.equal(panners.length,2,'each sound has its own longer cooldown');
  hear(33);
  assert.equal(sources.at(-1).buffer,yawn.buffer);
  assert.deepEqual(w,before);
});

test('need sounds respect recovery, sleep, shelter, the camera and both mutes',()=>{
  const {audio,ctx,panners}=recorder();
  const w=Glenmoss.create(18),a=w.actors[0];
  w.actors=[a];a.x=0;a.hunger=60;
  audio.setVolumes(0,0,0,0,0);
  const hear=()=>{ctx.currentTime+=30;audio.scene(w,0,200)};
  hear();
  audio.setVolumes(0,.7,0,0,0);audio.active(true,0);hear();
  audio.active(true);
  for(const field of ['down','inside','camping','hidden','dead']){
    a[field]=true;hear();delete a[field];
  }
  a.x=120;hear();
  a.x=0;a.hunger=59;hear();
  assert.equal(panners.length,0);
  a.rest=1;hear();
  assert.equal(panners.length,1);
  a.rest=Glenmoss.restMax;hear();
  assert.equal(panners.length,1);
});

test('a fresh hit grunts once and a pulsing heart never repeats the sound',()=>{
  const {audio,ctx,sources,panners}=recorder();
  audio.setVolumes(0,.6,0,0,0);
  const w=Glenmoss.create(21),a=w.actors[0];
  w.actors=[a];w.tick=5;
  Object.assign(a,{life:7,hurt:w.tick,x:-16,hunger:85});
  w.fx=[{sound:'hurt',type:'hit',x:a.x,t:w.tick}];
  const grunts=()=>sources.filter(s=>s.buffer.sampleRate===12000);
  audio.step(w,0,200);audio.step(w,0,200);audio.scene(w,0,200);
  assert.equal(grunts().length,1);
  assert.equal(panners[0].pan.value,-.16);
  assert.ok(grunts()[0].buffer.duration<.65);
  w.tick++;ctx.currentTime+=.5;
  audio.step(w,0,200);audio.scene(w,0,200);
  assert.equal(grunts().length,1);
  a.hunger=0;
  w.tick+=200;ctx.currentTime+=20;audio.scene(w,0,200);
  assert.equal(grunts().length,1);
  w.fx[0].t=++w.tick;audio.step(w,0,200);
  assert.equal(grunts().length,2);
  assert.equal(grunts()[0].buffer,grunts()[1].buffer);
});

test('muting weather stops all three noise sources and reuses their samples on return',()=>{
  const {audio,sources}=recorder();
  const [water,...weather]=sources;
  audio.setVolumes(0,0,.54);
  assert.ok(weather.every(s=>s.stopped));
  assert.ok(!water.stopped);
  audio.setVolumes(.54,.62,.54);
  assert.equal(sources.length,7);
  weather.forEach((s,i)=>assert.equal(s.buffer,sources[4+i].buffer));
});

test('buffered playback preserves the waterfall sample rate, length and stereo order',async()=>{
  const encode=vm.runInNewContext(sound+'\nstereoWav',{Blob});
  const channels=[[.5,-.5,0],[-.25,.25,0]];
  const blob=encode({sampleRate:48000,getChannelData:i=>channels[i]});
  const wav=Buffer.from(await blob.arrayBuffer());
  assert.equal(wav.toString('ascii',0,4),'RIFF');
  assert.equal(wav.toString('ascii',8,16),'WAVEfmt ');
  assert.equal(wav.readUInt16LE(22),2);
  assert.equal(wav.readUInt32LE(24),48000);
  assert.equal(wav.readUInt32LE(40),12);
  assert.equal(wav.length,56);
  for(let i=0;i<3;i++)for(let ch=0;ch<2;ch++){
    assert.equal(wav.readInt16LE(44+i*4+ch*2),Math.round(channels[ch][i]*32767));
  }
});

test('the wildlife and weather sliders mute independently',()=>{
  const {audio,ctx,sources,times}=recorder();
  const calls=()=>sources.filter(s=>s.buffer?.sampleRate===12000);
  audio.setVolumes(0,0,0,.4);
  audio.scene({tick:1,weather:'Clear'});
  assert.equal(calls().length,1);
  assert.ok(sources.slice(1).filter(s=>s.loop).every(s=>s.stopped));
  ctx.currentTime=12;
  audio.setVolumes(.6,0,0,0);
  audio.scene({tick:1200,weather:'Wind'});
  assert.equal(calls().length,1);
  assert.ok(sources.slice(-3).every(s=>s.started&&!s.stopped));
  times.length=0;
  audio.step({tick:1201,lightning:1201,actors:[],fx:[],speed:1},0,548);
  assert.equal(times.length,3);
});

test('tornado wind rises nearby and recedes on the existing weather loops',()=>{
  const {audio,ctx,sources}=recorder();
  const wind=sources[1].output.output.gain.targets;
  const w={weather:'Storm',severe:true,tornado:{dir:1,start:0,duration:245,peak:92}};
  for(const tick of [1,136,240]){
    ctx.currentTime+=2;
    audio.scene({...w,tick},0,548);
  }
  assert.ok(wind[1]>wind[0]&&wind[2]===wind[0]);
  assert.equal(sources.length,4);
  assert.ok(sources.every(s=>s.started&&!s.stopped));
});

test('rain sound follows both sides of the visual crossfade on one loop',()=>{
  const {changeWeather}=require('../src/weather');
  const {audio,ctx,sources}=recorder();
  const rain=sources[2].output.output.gain.targets;
  const w=Glenmoss.create(1);
  w.actors=[];
  audio.setVolumes(.6,0,0,0);
  for(const weather of ['Rain','Clear']){
    changeWeather(w,weather,400);
    for(let i=0;i<2;i++){
      w.tick+=35;ctx.currentTime+=3.5;
      audio.scene(w,0,548);
    }
  }
  assert.deepEqual(rain,[.0655,.131,.0655,0]);
  assert.equal(sources.length,4);
});

test('steady weather never schedules repeating gain changes',()=>{
  const {audio,ctx,sources}=recorder();
  const targets=sources.slice(1).map(s=>s.output.output.gain.targets);
  for(let i=0;i<120;i++){
    ctx.currentTime+=.2;
    audio.scene({weather:'Rain',tick:i});
  }
  assert.deepEqual(targets,[[.125],[.131],[.022]]);
  ctx.currentTime+=1;
  audio.scene({weather:'Storm',tick:121});
  assert.deepEqual(targets,[[.125,.32],[.131,.205],[.022]]);
});

test('mono weather loops are encoded in both stereo channels without a silent tail',async()=>{
  const encode=vm.runInNewContext(sound+'\nstereoWav',{Blob});
  const values=Float32Array.of(.1,-.5,.15,.62);
  const blob=encode({sampleRate:44100,numberOfChannels:1,getChannelData(ch){
    assert.equal(ch,0);return values;
  }});
  const wav=Buffer.from(await blob.arrayBuffer());
  assert.equal(wav.readUInt32LE(24),44100);
  assert.equal(wav.length,44+values.length*4);
  for(let i=0;i<values.length;i++){
    const v=Math.round(values[i]*32767);
    assert.equal(wav.readInt16LE(44+i*4),v);
    assert.equal(wav.readInt16LE(46+i*4),v);
  }
});

test('buffered weather and frog calls play independently while Web Audio sleeps',async()=>{
  const tracks=[],urls=new Set();
  class Audio{
    constructor(){this.paused=true;tracks.push(this)}
    async play(){this.paused=false}
    pause(){this.paused=true}
    removeAttribute(){}
    load(){}
  }
  class OfflineAudioContext{
    constructor(channels,size,rate){
      this.buffer=ctx.createBuffer(channels,size,rate);
      this.destination={context:this};
      this.createBufferSource=ctx.createBufferSource;
      this.createBiquadFilter=ctx.createBiquadFilter;
      this.createStereoPanner=ctx.createStereoPanner;
      this.createGain=ctx.createGain;
      this.createOscillator=ctx.createOscillator;
    }
    async startRendering(){return this.buffer}
  }
  let clock=0;
  const {ctx,audio,sources}=recorder({
    Blob,Audio,OfflineAudioContext,document:{hidden:false},
    performance:{now:()=>clock},clearInterval(){},
    setInterval(fn){clock+=2000;fn()},
    URL:{createObjectURL(blob){urls.add(blob);return blob},revokeObjectURL(blob){urls.delete(blob)}}
  });
  ctx.suspend=()=>{ctx.state='suspended'};
  audio.setBuffered(true);
  audio.setVolumes(.55,0,0,0);
  await audio.resume();
  assert.equal(ctx.state,'suspended');
  assert.equal(audio.needsResume(),false,'buffered weather can play while the mixer sleeps');
  audio.scene({weather:'Rain',tick:30});
  await new Promise(resolve=>setImmediate(resolve));
  const playing=()=>tracks.filter(t=>!t.paused);
  assert.equal(playing().length,3);
  audio.setVolumes(.55,0,.7,0);
  const before=tracks.map(t=>t.volume);
  assert.equal(playing().length,4);
  audio.active(true,.25);
  tracks.forEach((track,i)=>assert.ok(Math.abs(track.volume-before[i]*.25)<1e-10));
  audio.active(true,0);
  assert.equal(playing().length,0);
  audio.active(true);
  tracks.forEach((track,i)=>assert.ok(Math.abs(track.volume-before[i])<1e-10));
  audio.setVolumes(.55,0,0,0);
  audio.scene({weather:'Clear',tick:50});
  assert.equal(playing().length,2);
  audio.active(false);
  assert.equal(playing().length,0);
  audio.active(true);
  assert.equal(playing().length,2);
  assert.equal(tracks.length,4);
  audio.setVolumes(0,0,0,.6);
  assert.equal(playing().length,0);
  const w={tick:1200,speed:1,actors:[{id:22,x:0,kind:'Frog',group:'animal',croak:1200}],fx:[]};
  audio.step(w,0,548);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(ctx.state,'suspended');
  assert.equal(playing().length,1);
  const frog=playing()[0];
  assert.ok(!frog.loop&&frog.volume>0);
  const frogLevel=frog.volume;
  audio.active(true,.5);
  assert.equal(frog.volume,frogLevel*.5);
  frog.onended();
  assert.equal(playing().length,0);
  assert.ok(!urls.has(frog.src));
  ctx.resume=()=>{ctx.state='running'};
  audio.setVolumes(0,0,0,0,.15);
  assert.equal(audio.needsResume(),true,'footsteps need the mixer');
  audio.setVolumes(0,.6,0,0,.15);
  const hungry={tick:1,speed:1,weather:'Clear',actors:[
    {group:'person',id:5,x:0,hunger:70,life:10,rest:Glenmoss.restMax}
  ]};
  const calls=()=>sources.filter(s=>s.buffer?.sampleRate===12000).length;
  const beforeWake=calls();
  clock+=300;audio.scene(hungry,0,200);
  assert.equal(calls(),beforeWake);
  await audio.resume();
  assert.equal(ctx.state,'running');
  clock+=300;audio.scene(hungry,0,200);
  assert.equal(calls(),beforeWake+1,'first growl waits until Web Audio is running');
  audio.setVolumes(0,0,0,.6,0);
  await audio.resume();
  assert.equal(ctx.state,'suspended');
  audio.setBuffered(false);
  assert.equal(audio.needsResume(),true,'standard wildlife needs the mixer');
  assert.equal(playing().length,0);
  assert.equal(urls.size,0);
});

test('a firework launches and bursts once on the action channel',()=>{
  const w={tick:20,speed:1,actors:[],fx:[],festival:{shots:[{launch:20,burst:35,x:10,cx:26}]}};
  const {audio,times}=recorder();
  audio.step(w,0,548);
  const launch=times.length;
  assert.ok(launch>0);
  audio.step(w,0,548);
  w.tick=32;audio.step(w,0,548);
  assert.equal(times.length,launch);
  w.tick=35;audio.step(w,0,548);
  assert.ok(times.length>launch);
  const muted=recorder();
  muted.audio.setVolumes(.54,0,.54);
  for(const tick of [20,35])muted.audio.step({...w,tick},0,548);
  assert.equal(muted.times.length,0);
});

test('a night frog calls once from its bank on the wildlife slider, even when action sounds are off',()=>{
  const {audio,ctx,sources,times,panners}=recorder();
  audio.setVolumes(0,0,0,.7);
  const w=Glenmoss.create(18),frog=w.actors.find(a=>a.kind==='Frog');
  w.tick=1000;w.actors=[frog];frog.wait=0;
  Glenmoss.tick(w);
  assert.equal(frog.croak,w.tick);
  const before=structuredClone(w);
  audio.step(w,0,200);
  assert.deepEqual(w,before);
  assert.equal(panners.length,1);
  assert.equal(panners[0].pan.value,frog.x/100);
  const croak=sources.at(-1).buffer;
  assert.equal(croak.sampleRate,12000);
  assert.ok(croak.duration>.7&&croak.duration<1&&times.length===1);
  assert.ok(croak.getChannelData(0).some(sample=>Math.abs(sample)>.25));
  audio.step(w,0,200);
  assert.equal(panners.length,1);
  ctx.currentTime+=8;
  frog.croak=++w.tick;
  audio.step(w,400,200);
  assert.equal(panners.length,1);
  ctx.currentTime+=8;
  frog.croak=++w.tick;
  audio.setVolumes(0,.8,0,0);
  audio.step(w,0,200);
  assert.equal(panners.length,1);
});

test('each animal has its own cached audio clip with quiet endpoints',()=>{
  const {audio,sources}=recorder(),clips=new Map();
  audio.setVolumes(0,0,0,.7);
  let tick=0;
  for(const kind of [...Glenmoss.animals,...Glenmoss.animals]){
    tick++;
    audio.step({tick,actors:[],fx:[{t:tick,x:0,sound:kind}],speed:1},0,548);
    const source=sources.at(-1);
    checkCall(source);
    if(clips.has(kind))assert.equal(source.buffer,clips.get(kind));
    clips.set(kind,source.buffer);
  }
  assert.equal(new Set(clips.values()).size,Glenmoss.animals.length);
});

test('all animal and monster species produce an audible response on their own channel',()=>{
  for(const [group,kinds] of [['animal',Glenmoss.animals],['monster',Glenmoss.monsters]]){
    const {audio,times}=recorder();
    const wild=group==='animal';
    audio.setVolumes(0,wild?0:.7,0,wild?.7:0);
    const w={tick:1,actors:[],fx:[],speed:1};
    for(const kind of kinds){
      times.length=0;
      w.tick++;
      w.fx=wild?[{x:0,sound:kind,t:w.tick}]:[];
      w.actors=wild?[]:[{group,kind,x:0,swing:w.tick}];
      audio.step(w,0,548);
      assert.ok(times.length>0&&times.every(Number.isFinite),kind);
    }
  }
});

test('wildlife rests silently and calls come from an awake animal in view',()=>{
  const {audio,ctx,times,panners}=recorder();
  const hen={group:'animal',kind:'Hen',x:32,resting:true};
  const w={tick:1,speed:1,weather:'Rain',actors:[hen]};
  const listen=()=>{ctx.currentTime+=10;audio.scene(w,0,200)};
  listen();listen();
  assert.equal(times.length,0);
  hen.resting=false;
  listen();listen();
  assert.ok(times.length>0);
  assert.equal(panners[0].pan.value,.32);
  times.length=0;
  hen.x=180;
  listen();listen();listen();
  assert.equal(times.length,0);
});

test('footsteps, ladder rungs, ore and doors follow movement without replaying gaps',()=>{
  const {audio,ctx,panners}=recorder();
  audio.setVolumes(0,.6,0,0);
  const a={id:42,group:'person',move:true,x:0};
  const w={tick:0,speed:1,fx:[],actors:[a]};
  function advance(fields,steps=1){
    ctx.currentTime+=steps*.1;w.tick+=steps;Object.assign(a,fields);
    audio.step(w,0,200);
  }
  advance({});advance({x:3});advance({x:6});
  assert.equal(panners.length,0);
  advance({x:8});
  assert.equal(panners.length,1);
  assert.equal(panners[0].pan.value,.08);
  advance({x:Glenmoss.pitX,load:'ore'},12);
  assert.equal(panners.length,1);
  advance({depth:3});advance({depth:6});
  assert.equal(panners.length,3);
  advance({depth:6});advance({move:false,depth:0,x:55},20);
  assert.equal(panners.length,3);
  advance({inside:true,load:''});
  assert.equal(panners.length,5);
  advance({});
  assert.equal(panners.length,5);
});

test('footfalls follow the same fractional steps as the sprite across pace changes and pauses',()=>{
  const {audio,ctx,panners}=recorder();
  audio.setVolumes(0,.6,0,0);
  const a={id:5,group:'person',move:true,x:0,steps:.9};
  const w={tick:0,speed:1,fx:[],actors:[a]};
  function advance(x,steps,move=true){
    ctx.currentTime+=.2;w.tick++;
    Object.assign(a,{x,steps,move});
    audio.step(w,0,200);
  }
  advance(0,.9);
  advance(1,1.05);
  assert.equal(panners.length,1);
  advance(5,1.55);
  advance(5,1.55,false);
  advance(8,1.98);
  assert.equal(panners.length,1);
  advance(9,2.14);
  assert.equal(panners.length,2);
});

test('steps on different surfaces use soft noise while wall strikes keep their impact',()=>{
  const {audio,ctx,sources,times}=recorder();
  const a={id:1,group:'person',move:true,x:0};
  const w={tick:0,speed:1,actors:[a],fx:[]};
  for(const [x,depth,weather] of [[0,0,'Clear'],[80,0,'Clear'],[80,0,'Rain'],[80,0,'Snow'],
      [70,22,'Clear'],[Glenmoss.pitX,10,'Clear']]){
    a.x=x;a.depth=depth;w.weather=weather;w.snow=weather==='Snow'?1:0;
    const start=sources.length;
    times.length=0;
    w.tick+=3;
    for(let i=0;i<3;i++){
      if(i){if(x===Glenmoss.pitX)a.depth+=4;else a.x+=4}
      ctx.currentTime+=.2;w.tick++;
      audio.step(w,0,548);
    }
    assert.ok(times.length>0);
    assert.equal(sources.length-start,times.length,'no pitched oscillators on footsteps');
    assert.ok(sources.slice(start).every(s=>s.output.type==='bandpass'));
  }
  const before=sources.length;
  times.length=0;
  w.fx=[{t:++w.tick,x:0,sound:'plank'}];audio.step(w,0,548);
  assert.ok(times.length>sources.length-before);
});

test('the footsteps slider controls ground movement separately from actions and wildlife',()=>{
  const {audio,ctx,panners}=recorder();
  const actors=[
    {id:1,group:'person',x:0},
    {id:2,group:'animal',kind:'Deer',x:30},
    {id:3,group:'monster',kind:'Dire wolf',x:60}
  ];
  const w={tick:0,speed:1,fx:[],actors};
  function advance(){
    ctx.currentTime+=.1;w.tick++;
    for(const a of actors){a.x+=4;a.move=true}
    audio.step(w,0,200);
  }
  audio.setVolumes(0,0,0,0,.15);
  advance();advance();advance();
  const feet=panners[0].output;
  assert.equal(feet.gain.targets.at(-1),.15);
  // The person and the deer stepped together. Leave room for the wolf's stride.
  actors.splice(0,2);
  advance();advance();
  assert.equal(panners.length,3);
  assert.ok(panners.every(p=>p.output===feet));
  audio.setVolumes(0,.8,0,.6,0);
  assert.equal(feet.gain.targets.at(-1),0);
  advance();advance();
  assert.equal(panners.length,3);
  // A wall hit uses the same wooden sound as the bridge. A frog call still
  // belongs to Wildlife even though its hops belong to Footsteps.
  w.fx=[{t:w.tick+1,x:0,sound:'plank'},{t:w.tick+1,x:0,sound:'Frog'}];
  advance();
  const actions=panners[3].output,wildlife=panners[4].output;
  assert.equal(actions.gain.targets.at(-1),.8);
  assert.equal(wildlife.gain.targets.at(-1),.6);
  audio.setVolumes(0,.8,0,.6,.35);
  advance();
  assert.equal(panners.at(-1).output,feet);
  assert.equal(feet.gain.targets.at(-1),.35);
  assert.equal(actions.gain.targets.at(-1),.8);
  assert.equal(wildlife.gain.targets.at(-1),.6);
});

test('the action channel carries nearby fire, lantern, rescue and life events without wildlife',()=>{
  const {audio,ctx,panners}=recorder();
  const w={tick:5,speed:1,weather:'Clear',trees:[{x:-70,fire:30}],actors:[],fx:[]};
  audio.setVolumes(0,.62,0,0);
  audio.scene(w,200,200);
  assert.equal(panners.length,0);
  ctx.currentTime+=1;
  audio.scene(w,0,200);
  assert.equal(panners[0].pan.value,-.7);
  ctx.currentTime+=1;
  w.trees[0].fire=0;audio.scene(w,0,200);
  assert.equal(panners.length,1);
  for(const event of [{type:'smoke'},{type:'spark'},{type:'bucket'},{type:'drop',sound:'hiss'},
    {type:'shingles'},{sound:'baby'},{sound:'timber'},{sound:'hurt'},{sound:'aid'},{sound:'grain'}]){
    const before=panners.length;
    w.fx=[{...event,x:25,t:++w.tick}];
    audio.step(w,0,200);
    assert.ok(panners.length>before,event.sound||event.type);
    assert.equal(panners.at(-1).pan.value,.25);
    const after=panners.length;
    w.tick++;audio.step(w,0,200);
    assert.equal(panners.length,after);
  }
  const before=panners.length;
  w.funeral={quiet:1,x:2};w.tick++;audio.step(w,0,200);
  w.funeral=null;w.court={wed:++w.tick,x:12};audio.step(w,0,200);
  assert.equal(panners.length,before+2);
  audio.setVolumes(0,0,0,.7);
  w.fx=[{t:++w.tick,type:'spark',x:25}];audio.step(w,0,200);
  assert.equal(panners.length,before+2);
});
