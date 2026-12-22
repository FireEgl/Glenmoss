/* Local Web Audio synthesis. The audio clock is independent of simulation speed. */
// Render the falls once. The player loops plain stereo samples at the device
// rate, with no per-frame envelopes, resampling, or scheduled restarts.
function waterfallBuffer(ctx){
  const rate=ctx.sampleRate, length=Math.round(rate*24), overlap=Math.round(rate*.6);
  const buffer=ctx.createBuffer(2,length,rate);
  const pole=hz=>1-Math.exp(-2*Math.PI*hz/rate);
  const a=pole(85),b=pole(520),c=pole(2400),d=pole(7800);
  for(let ch=0;ch<2;ch++){
    const samples=buffer.getChannelData(ch);
    let low=0,body=0,rush=0,spray=0;
    for(let i=0;i<length+overlap;i++){
      const x=2*Math.random()-1;
      low+=a*(x-low);body+=b*(x-body);rush+=c*(x-rush);spray+=d*(x-spray);
      const y=(body-low)+.48*(rush-body)+.17*(spray-rush);
      if(i<length)samples[i]=y;
      else{
        // Carry the tail across the wrap at full level, then blend into the head.
        const j=i-length,angle=Math.PI*.5*j/overlap;
        samples[j]=y*Math.cos(angle)+samples[j]*Math.sin(angle);
      }
    }
    let sum=0;
    for(let i=0;i<length;i++)sum+=samples[i]*samples[i];
    const scale=.027/Math.sqrt(sum/length);
    for(let i=0;i<length;i++)samples[i]*=scale;
  }
  const left=buffer.getChannelData(0),right=buffer.getChannelData(1);
  for(let i=0;i<length;i++)right[i]=.84*right[i]+.54*left[i];
  return buffer;
}

// Firefox on Linux can use a much deeper output buffer for ordinary media
// than for Web Audio. Encode the same seamless loop locally for that player.
function stereoWav(buffer){
  const left=buffer.getChannelData(0),right=buffer.numberOfChannels===1?left:buffer.getChannelData(1);
  const bytes=left.length*4, data=new DataView(new ArrayBuffer(44+bytes));
  function tag(at,text){
    for(let i=0;i<text.length;i++)data.setUint8(at+i,text.charCodeAt(i));
  }
  tag(0,'RIFF');data.setUint32(4,36+bytes,true);tag(8,'WAVEfmt ');
  data.setUint32(16,16,true);data.setUint16(20,1,true);data.setUint16(22,2,true);
  data.setUint32(24,buffer.sampleRate,true);data.setUint32(28,buffer.sampleRate*4,true);
  data.setUint16(32,4,true);data.setUint16(34,16,true);
  tag(36,'data');data.setUint32(40,bytes,true);
  const pcm=x=>Math.round(Math.max(-1,Math.min(1,x))*32767);
  for(let i=0;i<left.length;i++){
    data.setInt16(44+i*4,pcm(left[i]),true);
    data.setInt16(46+i*4,pcm(right[i]),true);
  }
  return new Blob([data.buffer],{type:'audio/wav'});
}

function bufferedTrack(buffer,failed,ended){
  const audio=new Audio();
  const url=URL.createObjectURL(stereoWav(buffer));
  let timer,closed=false,target=0;
  audio.loop=!ended;audio.volume=0;audio.onerror=failed;audio.onended=ended||null;audio.src=url;
  return {
    volume(value,fade=90){
      if(closed||value===target)return;
      const from=audio.volume,start=performance.now();
      target=value;clearInterval(timer);
      if(value&&audio.paused)audio.play().catch(()=>{if(!closed&&target)failed()});
      if(!fade||(!value&&document.hidden)){
        audio.volume=value;if(!value)audio.pause();return;
      }
      // Change volume only during a short fade. Steady playback needs no JS.
      timer=setInterval(()=>{
        const t=Math.min(1,(performance.now()-start)/fade);
        audio.volume=from+(value-from)*t;
        if(t===1){clearInterval(timer);if(!value)audio.pause()}
      },15);
    },
    close(){
      closed=true;clearInterval(timer);audio.onerror=audio.onended=null;audio.pause();
      audio.removeAttribute('src');audio.load();URL.revokeObjectURL(url);
    }
  };
}

function createGlenmossAudio(onFallback=()=>{}){
  // Ask the browser for a larger output buffer. Schedule ahead on the audio
  // clock as well, since the browser may choose a different hardware latency.
  const ctx=new AudioContext({latencyHint:.04}), now=()=>ctx.currentTime;
  const lead=Glenmoss.clamp((ctx.baseLatency||0)+.025,.05,.1);
  const mix=ctx.createGain(), ambience=ctx.createGain(), effects=ctx.createGain();
  const wildlife=ctx.createGain(),limiter=ctx.createDynamicsCompressor();
  limiter.threshold.value=-13;limiter.knee.value=8;limiter.ratio.value=5;
  limiter.attack.value=.004;limiter.release.value=.23;
  // Keep the falls outside the compressor so loud events cannot duck them.
  const waterfall=ctx.createGain(),water=waterfallBuffer(ctx);
  mix.gain.value=waterfall.gain.value=ambience.gain.value=effects.gain.value=0;
  wildlife.gain.value=0;wildlife.connect(limiter);ambience.connect(limiter);effects.connect(limiter);limiter.connect(mix);
  waterfall.connect(mix);mix.connect(ctx.destination);
  let flow,player,buffered,media;
  function setBuffered(useMedia){
    if(buffered===useMedia)return;
    buffered=useMedia;
    lastAmbience=-1;nextChirp=0;
    if(player){player.close();player=null}
    if(media){media.close();media=null}
    if(flow){flow.stop();flow.disconnect();flow=null}
    for(const layer of [wind,rain,leaves])layer.enable(!useMedia&&weatherVolume>0);
    if(useMedia){
      const fallback=()=>{
        if(!buffered)return;
        setBuffered(false);ctx.resume().catch(()=>{});onFallback();
      };
      try{
        player=bufferedTrack(water,fallback);
        player.volume(enabled?waterVolume*.78:0);
        media=bufferedAmbience(fallback);
      }catch{fallback()}
    }else{
      flow=ctx.createBufferSource();flow.buffer=water;flow.loop=true;
      flow.connect(waterfall);flow.start();
    }
  }
  function blendSeam(data,length,fade){
    for(let i=0;i<fade;i++){
      const angle=Math.PI*.5*i/fade;
      data[i]=data[length+i]*Math.cos(angle)+data[i]*Math.sin(angle);
    }
  }
  function noiseBuffer(seconds,overlap=0){
    const rate=Math.min(48000,ctx.sampleRate);
    const length=Math.round(rate*seconds),fade=Math.round(rate*overlap);
    const buffer=ctx.createBuffer(1,length+fade,rate),data=buffer.getChannelData(0);
    for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;
    // The loop starts with the continuation of its tail. An equal-power
    // crossfade keeps the noise energy steady as it blends into the head.
    blendSeam(data,length,fade);
    return buffer;
  }
  const noise=noiseBuffer(5);
  const vary=()=>.93+Math.random()*.14;
  function texture(frequency,kind='lowpass',q=.6,buffer=noise,engine=ctx){
    const source=engine.createBufferSource(),filter=engine.createBiquadFilter();
    source.buffer=buffer;source.loop=true;filter.type=kind;
    filter.frequency.value=frequency;filter.Q.value=q;source.connect(filter);
    return [source,filter];
  }
  function level(node,amount,seconds=.04){
    node.gain.setTargetAtTime(amount,now(),seconds);
  }
  // Long, independent noise loops need no live pitch modulators. When
  // weather is muted, stop the sources and keep only their sample data.
  function layer(freq,kind,q,seconds,gusts=false){
    // Slow rises and falls are part of the samples in both playback modes.
    function shape(data,length){
      if(!gusts)return;
      for(let i=0;i<length;i++){
        const angle=2*Math.PI*i/length;
        data[i]*=1+.15*Math.sin(angle*2)+.08*Math.sin(angle*3);
      }
    }
    let buffer,source,gain,target;
    function levelTo(amount,fade){
      if(!source||target===amount)return;
      target=amount;level(gain,amount,fade);
    }
    levelTo.enable=on=>{
      if(on===!!source)return;
      if(!on){
        level(gain,0,.025);source.stop(now()+.18);source=null;
        return;
      }
      if(!buffer){
        buffer=noiseBuffer(seconds,.4);
        shape(buffer.getChannelData(0),Math.round(seconds*buffer.sampleRate));
      }
      const [src,filter]=texture(freq,kind,q,buffer);
      source=src;gain=ctx.createGain();target=gain.gain.value=0;
      filter.connect(gain).connect(ambience);
      source.loopEnd=seconds;source.start(0,Math.random()*seconds);
    };
    // Filter once before encoding. Overlap the filtered tail with the head
    // so both the noise and the filter state are continuous at the seam.
    levelTo.render=async()=>{
      const rate=Math.min(48000,ctx.sampleRate),length=Math.round(rate*seconds);
      const fade=Math.round(rate*.4),offline=new OfflineAudioContext(1,length+fade,rate);
      const [src,filter]=texture(freq,kind,q,noiseBuffer(seconds+.4),offline);
      filter.connect(offline.destination);src.start();
      const samples=(await offline.startRendering()).getChannelData(0);
      const loop=ctx.createBuffer(1,length,rate),data=loop.getChannelData(0);
      blendSeam(samples,length,fade);
      data.set(samples.subarray(0,length));
      shape(data,length);
      return loop;
    };
    return levelTo;
  }
  const wind=layer(520,'lowpass',.55,19.73,true);
  const rain=layer(4100,'lowpass',.44,23.21);
  const leaves=layer(3200,'bandpass',.9,13.67,true);
  function play(node,source,bus,at,length,peak,attack){
    const env=(bus.context||ctx).createGain();
    env.gain.value=0;
    env.gain.setValueAtTime(0,at);
    env.gain.linearRampToValueAtTime(peak,at+attack);
    env.gain.exponentialRampToValueAtTime(.00001,at+length);
    node.connect(env).connect(bus);
    if(source.buffer)source.start(at,Math.random()*3);
    else source.start(at);
    source.stop(at+length+.015);
  }
  // The layers of a sound share one stereo position and start time.
  function voices(bus,pan,amount=1,t=now()+lead){
    const engine=bus.context||ctx;
    const panner=engine.createStereoPanner();
    panner.pan.value=Glenmoss.clamp(pan,-.88,.88);
    panner.connect(bus);
    return {
      // A continuous pitch glide with a soft attack and release. A trill
      // undulates within a single note instead of repeatedly cutting it off.
      call(from,mid,to,len,volume,delay=0,pulses=0){
        const at=t+delay,tone=engine.createOscillator(),env=engine.createGain();
        const curve=new Float32Array(129);
        for(let i=1;i<curve.length-1;i++){
          const phase=Math.PI*i/(curve.length-1);
          const tremolo=pulses?.71-.29*Math.cos(phase*2*pulses):1;
          curve[i]=volume*amount*Math.sin(phase)**2*tremolo;
        }
        tone.frequency.setValueAtTime(from,at);
        tone.frequency.exponentialRampToValueAtTime(mid,at+len*.48);
        tone.frequency.exponentialRampToValueAtTime(to,at+len);
        env.gain.value=0;env.gain.setValueCurveAtTime(curve,at,len);
        tone.connect(env).connect(panner);
        tone.start(at);tone.stop(at+len+.015);
      },
      note(from,to,len,g,delay=0,wave='sine',attack=.005){
        const at=t+delay,o=engine.createOscillator();
        o.type=wave;o.frequency.setValueAtTime(from,at);
        o.frequency.exponentialRampToValueAtTime(to,at+len*.73);
        play(o,o,panner,at,len,g*amount,attack);
      },
      rush(from,to,len,g,delay=0,kind='bandpass',attack=.004,q=.8){
        const at=t+delay,[src,f]=texture(from,kind,q,noise,engine);
        f.frequency.setValueAtTime(from,at);
        f.frequency.exponentialRampToValueAtTime(to,at+len*.88);
        play(f,src,panner,at,len,g*amount,attack);
      }
    };
  }

  // All background sound uses native media in buffered mode. The real-time
  // audio context can sleep when the action slider is down, even in a storm.
  function bufferedAmbience(fallback){
    const loops=new Map(),shots=new Set();
    let closed=false;
    const volume=bus=>enabled?(bus===wildlife?wildlifeVolume:weatherVolume)*.78:0;
    const failed=()=>{if(!closed)fallback()};
    function weather(layer,amount){
      if(!loops.has(layer)){
        if(!amount||!volume(ambience))return;
        const entry={amount};
        loops.set(layer,entry);
        layer.render().then(buffer=>{
          if(closed)return;
          entry.track=bufferedTrack(buffer,failed);
          entry.track.volume(entry.amount*volume(ambience),450);
        }).catch(failed);
      }
      const entry=loops.get(layer);
      if(entry.amount===amount)return;
      entry.amount=amount;
      entry.track?.volume(amount*volume(ambience),1600);
    }
    function release(shot){
      shots.delete(shot);shot.track?.close();
    }
    async function phrase(bus,pan,seconds,compose){
      // At 10× speed many flashes can arrive during one rumble. Let
      // overlapping rolls finish without opening a player for every flash.
      if(bus===ambience&&[...shots].filter(s=>s.bus===ambience).length>=3)return;
      const shot={bus};
      shots.add(shot);
      try{
        const rate=Math.min(48000,ctx.sampleRate);
        const offline=new OfflineAudioContext(2,Math.ceil(rate*seconds),rate);
        compose(voices(offline.destination,pan,1,0));
        const buffer=await offline.startRendering();
        if(!shots.has(shot))return;
        shot.track=bufferedTrack(buffer,failed,()=>release(shot));
        shot.track.volume(volume(bus),0);
      }catch{if(shots.has(shot))failed()}
    }
    function update(){
      for(const {amount,track} of loops.values())track?.volume(amount*volume(ambience));
      for(const shot of shots){
        if(volume(shot.bus))shot.track?.volume(volume(shot.bus));
        else release(shot);
      }
    }
    function close(){
      closed=true;
      for(const {track} of loops.values())track?.close();
      for(const shot of shots)release(shot);
    }
    return {weather,phrase,update,close};
  }

  function thunder({rush,note}){
    rush(1300,85,.81,.5,.18,'lowpass');
    rush(205,75,3.4,1.7,.32,'lowpass',.19,1.7);
    note(69,38,2,.14,.5,'sine',.22);
  }
  let lastTick=-1,lastAt=0,lastSpeed=0;
  let nextChirp=0,lastAmbience=-1;
  // Keep consecutive ticks evenly spaced through frame jitter. If a frame
  // really stalls, compress the overdue interval without stacking all the hits.
  function tickTime(tick,speed,lag){
    const clock=now(),period=Glenmoss.step/speed;
    let at=clock+Math.max(.012,lead-lag);
    if(tick===lastTick+1&&speed===lastSpeed){
      const due=lastAt+period;
      if(due>=clock+.01&&Math.abs(due-at)<.035)at=due;
      else at=Math.max(at,lastAt+period*.4);
    }
    lastAt=at;lastTick=tick;lastSpeed=speed;
    return at;
  }
  function cue(key,x,cam,width,speed,at){
    const pan=2*(x-cam)/width,d=Math.abs(pan);
    if(d>1.32)return;
    const weight=Math.max(0,1-.54*d)/Math.max(1,Math.sqrt(speed*.67));
    const {note,rush}=voices(effects,pan,weight,at),v=vary();
    switch(key){
      case 'alarm':
        for(const delay of [0,.23]){
          note(714,712,1.15,.104,delay);
          note(1064,1061,.71,.048,delay);
          note(1895,1893,.55,.027,delay);
        }
        break;
      case 'build':case 'repair':
        rush(2300,450,.09,.32);
        note(310*v,186*v,.16,.18);
        note(670*v,615*v,.105,.07);
        note(1420*v,1310*v,.13,.032,.01);
        break;
      case 'fell':
        rush(420,3200,.17,.21,0,'bandpass',.085);
        rush(3900,400,.18,.32,.094);
        note(193*v,74,.28,.26,.094,'triangle');
        break;
      case 'reap':case 'tend':case 'sow':case 'pick':
        rush(700,4800,.27,.20,0,'bandpass',.07);
        rush(3100,850,.22,.16,.075);
        if(key==='reap')note(1850*v,1510*v,.155,.03,.054);
        break;
      case 'splash':
        rush(2100,520,.38,.18);
        for(let i=0;i<4;i++)note(370*v+i*55,770+i*132,.088,.06,.045*i);
        break;
      case 'crossbow':
        // Short latch click, woody stock knock and the bolt cutting through air.
        rush(5200,1300,.048,.32);
        note(1460*v,870,.066,.066,0,'triangle',.002);
        note(271*v,112,.14,.17,.007,'triangle');
        rush(4100,750,.2,.21,.016,'bandpass',.012);
        break;
      case 'impact':
        rush(2200,430,.18,.29);
        note(185*v,61,.21,.24);
        break;
      case 'monster':
        rush(540,90,.46,.47,0,'lowpass',.045,2.1);
        note(108*v,51,.53,.23,0,'triangle',.055);
        note(166*v,84,.35,.11,.043,'triangle',.05);
        break;
      case 'brute':
        rush(440,160,.63,.54,0,'lowpass',.024,2.8);
        note(109*v,43,.6,.34);
        rush(1800,400,.19,.24,.1);
        rush(1100,280,.32,.2,.16);
        break;
      case 'fade':
        for(let j=0;j<3;j++)note(850-j*80,240-j*40,.51,.055,j*.065,'sine',.015);
        break;
      case 'rocket':{
        const flight=1.2/speed;
        rush(3300,680,.26,.21);
        note(141,55,.23,.18);
        rush(900,4500,flight,.12,.03,'bandpass',flight*.27);
        note(530*v,1740*v,flight,.037,.02,'sine',flight*.35);
        break;
      }
      case 'firework':
        rush(4300,370,.23,.32);
        rush(695,100,.96,.58,0,'lowpass',.012,1.5);
        note(140*v,40,.72,.32);
        note(89*v,37,.94,.14,.08);
        for(const delay of [.18,.33,.42,.61,.73,.79]){
          rush(4900*v,1060,.07,.084,delay*v);
        }
        break;
      case 'collapse':
        rush(2600,440,.23,.31);
        note(195*v,61,.29,.18,0,'triangle');
        rush(760,80,1.45,.66,.06,'lowpass',.16,1.8);
        for(const delay of [.15,.36,.49,.78]){
          note(113*v,39,.43,.24,delay);
          rush(2400,310,.27,.23,delay);
        }
        break;
      case 'mine':
        rush(3800,1200,.115,.21);
        note(320,132,.21,.21);
        for(const f of [1130,1740,2980])note(f*v,f*v*.99,.46,.055);
        break;
    }
  }
  function step(w,cam,width,lag=0){
    // Deduplicate a resynced tick, never two different swings of the same tool.
    if(!enabled||w.tick<=lastTick)return;
    if(media&&weatherVolume&&w.tick===w.lightning)media.phrase(ambience,.28,3.8,thunder);
    if(ctx.state!=='running'){
      if(media)lastTick=w.tick;
      return;
    }
    const at=tickTime(w.tick,w.speed,lag);
    const emit=(k,x)=>{if(actionVolume!==0)cue(k,x,cam,width,w.speed,at)};
    if(w.festival)for(const s of w.festival.shots){
      if(w.tick===s.launch)emit('rocket',s.x);
      if(w.tick===s.burst)emit('firework',s.cx);
    }
    for(const a of w.actors){
      if(a.alarm===w.tick)emit('alarm',a.x);
      if(a.task?.fallTick===w.tick)emit('collapse',a.x);
      if(a.swing!==w.tick)continue;
      if(a.group==='person'){
        if(a.style===3)emit('crossbow',a.x);
        else {
          const job=a.swingJob||a.task?.job;
          // Watering already emits a drop effect below.
          if(job&&job!=='water'&&job!=='eat')emit(job,a.x);
        }
      }else if(a.group==='monster')emit(a.kind==='Stone brute'?'brute':'monster',a.x);
    }
    for(const f of w.fx){
      if(f.t!==w.tick)continue;
      if(f.type==='drop')emit('splash',f.x);
      if(f.type==='hit')emit('impact',f.x);
      if(f.type==='poof')emit('fade',f.x);
    }
    if(!media&&weatherVolume&&w.tick===w.lightning)thunder(voices(ambience,.28,1,at));
  }
  function scene(w){
    const t=media?performance.now()/1000:now();
    if(!enabled||(!weatherVolume&&!wildlifeVolume)||t<lastAmbience+.18||(!media&&ctx.state!=='running'))return;
    lastAmbience=t;
    const storm=w.weather==='Storm',wet=storm||w.weather==='Rain',breezy=w.weather==='Wind';
    const night=Glenmoss.dark(w);
    const breeze=breezy?.36:storm?.32:.125,rustle=breezy?.058:night?.009:.022;
    const rainfall=storm?.205:wet?.131:0;
    if(media){
      media.weather(wind,breeze);media.weather(leaves,rustle);media.weather(rain,rainfall);
    }else{
      wind(breeze,1.35);leaves(rustle,1.1);rain(rainfall,1.05);
    }
    if(!wildlifeVolume||wet||t+(media?0:.5)<nextChirp)return;
    const at=media?t:Math.max(t+lead,nextChirp),pan=Math.random()*1.55-.77;
    nextChirp=at+2.8+Math.random()*5;
    if(media)media.phrase(wildlife,pan,1.35,v=>birdsong(v,night));
    else birdsong(voices(wildlife,pan,1,at),night);
  }
  function birdsong({call},night){
    if(night){
      if(Math.random()<.26){
        call(338,379,285,.78,.032);
        call(325,349,306,.62,.02,.64);
      }else{
        const f=3300+Math.random()*500;
        call(f*.96,f,f*1.035,.72+Math.random()*.35,.009,0,8+Math.random()*4);
      }
    }else{
      const f=1480+Math.random()*740;
      call(f,f*1.31,f*1.4,.26,.021);
      call(f*1.32,f*1.18,f*1.06,.21,.017,.19);
      if(Math.random()>.38)call(f*.95,f*1.32,f*1.26,.27,.015,.38);
    }
  }
  let weatherVolume,actionVolume,waterVolume,wildlifeVolume,enabled;
  return {
    resume:()=>buffered&&!actionVolume?ctx.suspend():ctx.resume(),
    setBuffered,
    setVolumes(a,b,water=a,wild=a){
      if(buffered===undefined)setBuffered(false);
      const changed=a!==weatherVolume||wild!==wildlifeVolume;
      if(wild!==wildlifeVolume){level(wildlife,wild);wildlifeVolume=wild}
      if(a!==weatherVolume){
        for(const layer of [wind,rain,leaves])layer.enable(!buffered&&a>0);
        level(ambience,a);weatherVolume=a;
      }
      if(changed)media?.update();
      if(b!==actionVolume){level(effects,b);actionVolume=b}
      if(water!==waterVolume){
        level(waterfall,water,.08);waterVolume=water;
        player?.volume(enabled?water*.78:0);
      }
    },
    active(on){
      if(enabled===on)return;
      enabled=on;lastSpeed=0;level(mix,on?.78:0,.03);
      player?.volume(on?waterVolume*.78:0);media?.update();
    },
    step,scene
  };
}
