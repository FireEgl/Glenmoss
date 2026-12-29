/* Local Web Audio mixing. The audio clock is independent of simulation speed. */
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
  const wildlife=ctx.createGain(),footsteps=ctx.createGain(),limiter=ctx.createDynamicsCompressor();
  limiter.threshold.value=-13;limiter.knee.value=8;limiter.ratio.value=5;
  limiter.attack.value=.004;limiter.release.value=.23;
  // Keep the falls outside the compressor so loud events cannot duck them.
  const waterfall=ctx.createGain(),water=waterfallBuffer(ctx);
  mix.gain.value=waterfall.gain.value=0;
  for(const bus of [ambience,wildlife,effects,footsteps]){
    bus.gain.value=0;bus.connect(limiter);
  }
  limiter.connect(mix);waterfall.connect(mix);mix.connect(ctx.destination);
  let flow,player,buffered,media,output=0;
  function setBuffered(useMedia){
    if(buffered===useMedia)return;
    buffered=useMedia;
    lastAmbience=-1;nextChirp=0;due.clear();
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
        player.volume(output*waterVolume);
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
  // Decode each short mono clip once on first use. G.711 mu-law keeps the
  // quiet tails in one byte per sample and works offline on every browser.
  const reactions=new Map();
  function reactionBuffer(key){
    if(reactions.has(key))return reactions.get(key);
    const bytes=atob(GlenmossReactions[key]);
    const buffer=ctx.createBuffer(1,bytes.length,12000),out=buffer.getChannelData(0);
    for(let i=0;i<bytes.length;i++){
      const u=255-bytes.charCodeAt(i);
      const magnitude=((132+8*(u&15))<<((u>>4)&7))-132;
      out[i]=(u&128?-magnitude:magnitude)/32768;
    }
    reactions.set(key,buffer);
    return buffer;
  }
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
    // Filtering a rich source through a moving resonance gives throats, reeds
    // and creaking wood their own timbre independently of the pitch contour.
    function vocal(from,mid,to,len,volume,delay,pulses,resonance){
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
      if(resonance){
        const throat=engine.createBiquadFilter();
        throat.type='bandpass';throat.Q.value=1.7;
        throat.frequency.setValueAtTime(resonance,at);
        throat.frequency.exponentialRampToValueAtTime(resonance*.7,at+len);
        tone.type='sawtooth';tone.connect(throat).connect(env);
      }else tone.connect(env);
      env.connect(panner);
      tone.start(at);tone.stop(at+len+.015);
    }
    return {
      reaction(key,volume,delay=0){
        const source=engine.createBufferSource(),gain=engine.createGain();
        source.buffer=reactionBuffer(key);
        source.playbackRate.value=vary();
        gain.gain.value=volume*amount;
        source.connect(gain).connect(panner);
        source.start(t+delay);
      },
      // A continuous pitch glide with a soft attack and release. A trill
      // undulates within a single note instead of repeatedly cutting it off.
      call(from,mid,to,len,volume,delay=0,pulses=0){
        vocal(from,mid,to,len,volume,delay,pulses);
      },
      reed(from,mid,to,resonance,len,volume,delay=0,pulses=0){
        vocal(from,mid,to,len,volume,delay,pulses,resonance);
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
  // audio context can sleep when actions and footsteps are muted, even in a storm.
  function bufferedAmbience(fallback){
    const loops=new Map(),shots=new Set();
    let closed=false;
    const volume=bus=>output*(bus===wildlife?wildlifeVolume:weatherVolume);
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
    async function phrase(bus,pan,seconds,compose,amount=1){
      // Limit simultaneous media players at high speed. Short sounds such
      // as paw steps release their slot as soon as the sound finishes.
      if([...shots].filter(s=>s.bus===bus).length>=(bus===ambience?3:4))return;
      const shot={bus};
      shots.add(shot);
      try{
        const rate=Math.min(48000,ctx.sampleRate);
        const offline=new OfflineAudioContext(2,Math.ceil(rate*seconds),rate);
        compose(voices(offline.destination,pan,amount,0));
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
  // A soft transfer of weight followed by a lighter scrape. Both are shaped
  // noise, so even on wood there is no pitched click on each stride.
  function footfall(surface,{rush}){
    const tone=.86+Math.random()*.28,pressure=.8+Math.random()*.32;
    const roll=.036+Math.random()*.026;
    const brush=(hz,end,len,gain,delay=0,q=.85)=>{
      rush(hz*tone,end*tone,len,gain*pressure,delay,'bandpass',len*.13,q);
    };
    switch(surface){
      case 'hooves':
        brush(435,252,.16,.174,0,1.45);
        brush(364,221,.15,.115,roll*2,1.4);
        break;
      case 'scurry':
        brush(1460,870,.14,.055);
        brush(1080,640,.13,.041,roll*1.7);
        break;
      case 'hop':
        brush(470,212,.18,.145);
        brush(970,530,.14,.065,roll);
        break;
      case 'plank':case 'ladder':
        brush(surface==='ladder'?436:298,203,.22,.19,0,1.65);
        brush(860,476,.15,.062,roll);
        break;
      case 'stone':
        brush(375,241,.16,.142);
        brush(1360,644,.17,.067,roll);
        break;
      case 'snow':
        brush(646,304,.27,.097);
        brush(1750,826,.28,.069,roll);
        break;
      case 'mud':
        brush(316,181,.25,.178);
        brush(495,965,.21,.072,roll*1.4);
        break;
      case 'boots':
        brush(320,194,.21,.165);
        brush(1050,532,.2,.071,roll);
        break;
    }
  }
  function compose(key,speed,{note,rush,call,reed,reaction}){
    const v=vary();
    switch(key){
      case 'plank':
        note(176*v,96,.18,.096);
        note(358*v,246,.118,.048);
        rush(2860,511,.092,.064);
        break;
      case 'door':
        reed(269*v,311*v,197*v,1034,.29,.072);
        note(145*v,48,.23,.149,.218);
        rush(1630,211,.113,.18,.22);
        note(910,802,.076,.046,.248);
        break;
      case 'timber':
        rush(552,2100,.35,.19,0,'bandpass',.075);
        for(const d of [0,.064,.153,.211])note(375*v,92,.114,.124,d,'triangle');
        rush(3800,382,.88,.28,.13,'bandpass',.24);
        note(147,45,.53,.211,.42);
        rush(503,107,.71,.38,.41,'lowpass',.03,1.5);
        break;
      case 'unload':
        rush(1040,312,.22,.137);
        note(196*v,68,.175,.118);
        note(346*v,101,.14,.073,.088);
        break;
      case 'gather':
        rush(2300,690,.33,.136,0,'bandpass',.072);
        rush(1280,740,.26,.12,.18);
        note(168*v,83,.162,.08,.31);
        break;
      case 'ore':
        for(const d of [0,.059,.15]){
          rush(3800,930,.12,.153,d);
          note(2090*v-d*6090,980*v,.215,.081,d);
        }
        break;
      case 'crunch':
      case 'eat':
        for(const d of [0,.2]){
          rush(3270,1020,.109,.212,d,'bandpass',.017);
          rush(810,390,.146,.135,d+.04);
        }
        break;
      case 'mill':
        rush(620,93,.75,.142,0,'lowpass',.19,2.2);
        reed(139*v,112*v,168*v,411,.61,.064,0,4);
        note(185*v,90,.19,.065,.34);
        break;
      case 'grain':
        rush(980,2340,.63,.139,0,'bandpass',.08);
        for(const d of [0,.124,.265])note(167*v,74,.17,.087,d);
        break;
      case 'strike':
        rush(6300,980,.16,.195);
        note(1870*v,741,.067,.043);
        rush(480,880,.39,.164,.058,'bandpass',.055);
        break;
      case 'snuff':
        rush(970,3870,.34,.21,0,'bandpass',.035);
        break;
      case 'flames':
        rush(430,180,1.21,.28,0,'lowpass',.34,1.9);
        rush(1920,730,.99,.085,0,'bandpass',.23);
        for(let i=0;i<5;i++){
          const d=Math.random()*.63;
          rush(2600+2700*Math.random(),690,.041+Math.random()*.04,.08+Math.random()*.11,d);
          if(i<2)note((290+i*280)*v,120,.072,.068,d);
        }
        break;
      case 'torch':
        rush(2010,560,.4,.102,0,'bandpass',.114);
        rush(4590,1040,.057,.139,.12);
        break;
      case 'ignite':
        rush(290,1590,.57,.21,0,'lowpass',.064,1.4);
        rush(3460,710,.44,.185,.052);
        break;
      case 'shingles':
        rush(1180,410,.53,.22,0,'bandpass',.081);
        for(const delay of [0,.118,.38,.437,.56]){
          rush(2450,440,.118,.149,delay);
          note(614*v,258,.156,.094,delay);
        }
        break;
      case 'hiss':
        rush(4190,1350,1.14,.183,0,'bandpass',.059);
        rush(1410,416,.6,.12);
        break;
      case 'bucket':
        note(371*v,416*v,.23,.071);
        note(856*v,765*v,.16,.05,.035);
        rush(420,2450,.49,.18,.055,'bandpass',.16);
        break;
      case 'farewell':
        reed(163*v,135*v,86*v,550,.59,.149);
        rush(1180,480,.83,.11,.15,'bandpass',.14);
        break;
      case 'hurt':return reaction(key,.105,.035);
      case 'hunger':return reaction(key,.045);
      case 'exhaustion':return reaction(key,.042);
      case 'aid':
        rush(2780,1210,.29,.162,0,'bandpass',.073);
        reed(194*v,154*v,123*v,659,.38,.171,.13);
        break;
      case 'child':
        call(422*v,619*v,493*v,.182,.042);
        call(501*v,680*v,475*v,.213,.038,.2);
        break;
      case 'baby':
        reed(395*v,553*v,348*v,1680,.56,.189,0,4);
        reed(417*v,531*v,326*v,1540,.44,.143,.56);
        break;
      case 'talk':
        for(const [i,pitch] of [137,179,146].entries()){
          reed(pitch*v,pitch*v*1.19,pitch*v*.94,680+i*115,.18,.159,.17*i);
        }
        break;
      case 'funeral':case 'wedding':{
        const root=key==='funeral'?220:523.25;
        for(const [i,ratio] of (key==='funeral'?[1]:[1,1.25,1.5,2]).entries()){
          const f=root*ratio;
          note(f,f*.998,1.8,.084,i*.19);
          note(f*2.01,f*2,.92,.04,i*.19);
          note(f*2.72,f*2.71,.51,.018,i*.19);
        }
        break;
      }
      case 'reload':
        rush(1250,2920,.19,.136,0,'bandpass',.064);
        note(496*v,318,.106,.115,.09);
        note(1087*v,990,.086,.076,.147);
        break;
      case 'fuse':
        rush(4910,2900,.46,.151,0,'bandpass',.063);
        break;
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
      case 'cast':
        rush(440,3610,.31,.236,0,'bandpass',.096);
        note(580*v,1170,.087,.084,.29);
        rush(2860,910,.18,.152,.294);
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
      // Wildlife. The call, breath and movement of each animal share its position.
      case 'Frog':
        for(const [delay,pitch] of [[0,v],[.39,v*.83]]){
          reed(115*pitch,162*pitch,96*pitch,690,.37,.303,delay,8);
          call(252*pitch,317*pitch,203*pitch,.31,.073,delay+.02,7);
          rush(940,330,.24,.091,delay+.045,'bandpass',.06,2);
        }
        break;
      case 'Hen':
        for(const delay of [0,.14,.4]){
          const f=(delay===.4?570:441)*v;
          reed(f,f*1.21,f*.74,1210,.135,.15,delay);
          rush(1700,590,.14,.069,delay);
        }
        break;
      case 'Sheep':
        reed(161*v,233*v,158*v,1160,.86,.24,0,5.7);
        call(321*v,465*v,316*v,.84,.035,0,5.7);
        rush(1210,600,.35,.041,.52,'bandpass',.09);
        break;
      case 'Boar':
        for(const delay of [0,.28]){
          reed(91*v,119*v,68*v,510,.23,.292,delay,4);
          rush(1150,340,.24,.284,delay,'bandpass',.04,2);
        }
        break;
      case 'Fox':
        reed(418*v,874*v,460*v,1780,.27,.14);
        call(422*v,888*v,455*v,.28,.034);
        rush(2200,930,.19,.074,.09);
        break;
      case 'Deer':
        rush(470,2140,.53,.38,0,'bandpass',.078,1.6);
        rush(830,390,.37,.28,.19);
        reed(163,142,103,640,.27,.179,.2);
        break;
      case 'Squirrel':
        for(const d of [0,.083,.15,.32])note(2040*v,939*v,.089,.137,d,'triangle');
        break;
      case 'Rabbit':
        note(131*v,59,.18,.092);
        rush(2100,512,.16,.092);
        break;
      case 'Bluebird':
        call(1910*v,2930*v,2110*v,.19,.049);
        call(2340*v,1880*v,1590*v,.15,.043,.18);
        call(1690*v,2670*v,2230*v,.24,.047,.29,3);
        break;
      case 'osprey':
        call(1410*v,1910*v,2130*v,.27,.038);
        call(1510*v,2190*v,1630*v,.22,.03,.28);
        break;
      case 'Bee':
        reed(202*v,237*v,189*v,540,.84,.149,0,3.5);
        call(410*v,466*v,394*v,.82,.021,0,3);
        break;
      case 'Butterfly':
      case 'wings':{
        const small=key==='Butterfly';
        for(const d of [0,.13,.26]){
          rush(small?4000:1600,610,.135,small?.094:.216,d,'bandpass',.043);
        }
        break;
      }
      case 'Trout':
      case 'plip':
        note(440*v,948*v,.079,.091);
        rush(3150,1110,.19,.163);
        if(key==='Trout')rush(1420,355,.29,.149,.06,'bandpass',.025);
        break;
      case 'catch':
        rush(2200,530,.063,.187);
        note(943,327,.069,.093,.016);
        break;
      // Monster signatures, also used at a lower level when one is nearby.
      case 'Moss blob':
        for(const d of [0,.075,.16])note(83*v+d*324,351*v,.19,.105,d,'triangle');
        rush(1350,350,.23,.18);
        break;
      case 'Sporeling':
        rush(430,3100,.32,.19,0,'bandpass',.056);
        call(732*v,1210*v,332*v,.28,.072,0,6);
        break;
      case 'Nightwing':
        for(const d of [0,.13,.25])call(3010*v,2120*v,1290*v,.105,.042,d);
        rush(1430,390,.3,.21);
        break;
      case 'Marsh wisp':
        call(639*v,835*v,501*v,.74,.069);
        call(1278*v,1671*v,1003*v,.72,.023,.07,5);
        break;
      case 'Thorn imp':
        reed(260*v,479*v,155*v,1510,.32,.21,0,5);
        rush(3710,805,.27,.176);
        break;
      case 'Dire wolf':
        reed(94*v,152*v,68*v,499,.54,.34,0,10);
        rush(680,194,.4,.34,0,'lowpass',.05,2.4);
        break;
      case 'Hollow shade':
        rush(2100,283,.82,.2,0,'bandpass',.125,2.4);
        call(191*v,142*v,69*v,.74,.103);
        call(292*v,209*v,117*v,.69,.065,.045,6);
        break;
      case 'Stone brute':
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
  // Motion tracking is local to this listener. Looking around, replaying a
  // snapshot or muting a channel must never consume the world's random seed.
  const motion=new Map(),due=new Map();
  const shortClips={plip:.22,Rabbit:.21,wings:.43,
    Butterfly:.43,catch:.13,Trout:.39,crunch:.38,Fox:.32,Bluebird:.58,osprey:.55};
  let millPhase;
  const clock=()=>media?performance.now()/1000:now();
  function ready(key,t,interval){
    if(t<(due.get(key)??-1))return false;
    due.set(key,t+interval);
    return true;
  }
  function cue(key,x,cam,width,speed,at,bus,amount=1){
    const wild=bus===wildlife;
    const volume=wild?wildlifeVolume:bus===footsteps?footVolume:actionVolume;
    if(!volume||(!(wild&&media)&&ctx.state!=='running'))return;
    const pan=2*(x-cam)/width,d=Math.abs(pan);
    if(d>1.32)return;
    const weight=amount*(1-.54*d)/Math.max(1,Math.sqrt(speed*.67));
    if(bus===footsteps)return footfall(key,voices(bus,pan,weight,at));
    if(wild&&media){
      media.phrase(wildlife,pan,shortClips[key]||1,s=>compose(key,speed,s),weight);
    }else compose(key,speed,voices(bus,pan,weight,at));
  }
  function movement(w,a,t,emit,wild,foot,cam,width){
    const prev=motion.get(a.id);
    const person=a.group==='person',animal=a.group==='animal';
    const depth=a.depth||0;
    // A new snapshot supplies a position, not a pile of missed footsteps.
    const distance=prev?Math.hypot(a.x-prev.x,depth-prev.depth):0;
    const moving=a.move&&!a.resting&&!a.inside&&!a.down&&distance>0&&distance<7;
    const ladder=depth&&a.x===Glenmoss.pitX;
    // Use the painter's step counter, including the partial step across a
    // turn or speed change. Older snapshots may only have coordinates.
    const steps=a.steps??(moving?prev.steps+distance/Glenmoss.footLength(a,ladder):0);
    const contact=moving&&Math.floor(steps)>Math.floor(prev.steps);
    motion.set(a.id,{x:a.x,depth,inside:!!a.inside,load:a.load,steps});
    if(person&&prev){
      if(!!a.inside!==prev.inside&&ready('door',t,.24))emit('door',a.x,.82);
      if(prev.load&&!a.load&&!a.down)emit(prev.load==='ore'?'ore':'unload',a.x);
    }
    if(!moving||!a.id||Math.abs(a.x-cam)>width*.6)return;
    if(animal){
      const k=a.kind;
      // Wing beats come in short phrases. Space them on the listener's clock.
      if(k==='Trout'){
        if(a.travel!==undefined&&!a.fall){
          if(ready('osprey',t,7))wild('osprey',a.x);
          if(ready('flight',t,.85))wild('wings',a.x,1.25);
        }
      }else if(k==='Bee'){
        if(ready('buzz',t,2.4+Math.random()*2))wild(k,a.x);
      }else if(k==='Bluebird'||k==='Butterfly'){
        if(ready('flight',t,1.6+Math.random()))wild(k==='Bluebird'?'wings':k,a.x,.7);
      }else if(k==='Frog'||k==='Rabbit'){
        if(contact&&ready('hop',t,.69))
          foot(k==='Frog'?'mud':'hop',a.x,.58);
      }else if(contact&&ready('paws',t,a.flight?.21:.53)){
        foot(['Deer','Sheep','Boar'].includes(k)?'hooves':'scurry',a.x,a.flight?1:.7);
      }
      return;
    }
    if(a.alt>0){
      if(a.kind==='Nightwing'&&ready('nightwing',t,.55))emit('wings',a.x,1.25);
      return;
    }
    if(!contact||!ready('foot',t,.14))return;
    const ground=ladder?'ladder':depth?'stone':a.x>=-18&&a.x<=50?'plank':
      w.snow>.12?'snow':Glenmoss.wet(w)?'mud':'boots';
    const weight=person?(a.age<13?.54:a.fear?1:.76):a.kind==='Stone brute'?1.65:.97;
    foot(a.kind==='Moss blob'?'mud':ground,a.x,weight);
    if(a.load==='ore'&&ready('ore',t,1.5))emit('ore',a.x,.42);
  }
  function step(w,cam,width,lag=0){
    if(!enabled||w.tick<=lastTick)return;
    const t=clock(),running=ctx.state==='running';
    if(!media&&!running)return;
    if(w.tick!==lastTick+1){motion.clear();millPhase=undefined}
    const at=running?tickTime(w.tick,w.speed,lag):0;
    if(!running){lastTick=w.tick;lastSpeed=0}
    const emit=(k,x,level)=>cue(k,x,cam,width,w.speed,at,effects,level);
    const wild=(k,x,level)=>cue(k,x,cam,width,w.speed,at,wildlife,level);
    const foot=(k,x,level)=>cue(k,x,cam,width,w.speed,at,footsteps,level);
    if(weatherVolume&&w.tick===w.lightning){
      const pan=Glenmoss.clamp(2*((w.strikeX??cam)-cam)/width,-.8,.8);
      if(media)media.phrase(ambience,pan,3.8,thunder);
      else thunder(voices(ambience,pan,1,at));
    }
    if(w.festival)for(const s of w.festival.shots){
      if(w.tick===s.launch-5)emit('fuse',s.x);
      if(w.tick===s.launch)emit('rocket',s.x);
      if(w.tick===s.burst)emit('firework',s.cx);
    }
    if(w.court?.wed===w.tick)emit('wedding',w.court.x);
    if(w.funeral?.quiet===1&&ready('funeral',t,8))emit('funeral',w.funeral.x);
    for(const a of w.actors){
      if(a.croak===w.tick&&ready('croak',t,1.35))wild('Frog',a.x);
      if(a.startled===w.tick&&a.hurt!==w.tick&&ready('startle',t,.25))wild(a.kind,a.x);
      if(a.alarm===w.tick)emit('alarm',a.x);
      if(a.leap===w.tick)wild('plip',a.x);
      if(a.shot===w.tick-7&&!a.down&&!a.inside)emit('reload',a.x);
      if(a.task?.job==='fish'&&a.task.work===1)emit('cast',a.x);
      if(a.task?.job==='collect'&&a.task.work===1)emit('gather',a.x);
      if(a.task?.job==='rescue'&&a.task.work===1)emit('aid',a.x,.63);
      if(a.swing===w.tick){
        if(a.group==='person'){
          const job=a.shot===w.tick?'crossbow':a.swingJob||a.task?.job;
          if(job&&job!=='water')emit(job,a.x);
        }else if(a.group==='monster')emit(a.kind,a.x);
      }
      if(a.id!==undefined)movement(w,a,t,emit,wild,foot,cam,width);
    }
    if(motion.size>w.actors.length){
      const live=new Set(w.actors.map(a=>a.id));
      for(const id of motion.keys())if(!live.has(id))motion.delete(id);
    }
    for(const f of w.fx){
      if(f.t!==w.tick)continue;
      if(f.sound){
        if(Glenmoss.animals.includes(f.sound)||f.sound==='catch'||f.sound==='crunch')wild(f.sound,f.x);
        else if(f.sound==='hurt'){
          // Grunt once on the hit, never on later pulses of the heart.
          if(actionVolume&&running&&Math.abs(f.x-cam)<width*.6&&ready('hurt',t,.32)){
            emit('hurt',f.x);
            due.set('needs',Math.max(t+1.6,due.get('needs')||0));
          }
        }else emit(f.sound,f.x);
      }
      if(f.type==='drop'&&f.sound!=='Trout')emit('splash',f.x);
      if(f.type==='hit')emit('impact',f.x,f.sound==='hurt'?.4:1);
      if(f.type==='poof')emit('fade',f.x);
      if(f.type==='spark')emit('strike',f.x);
      if(f.type==='smoke')emit('snuff',f.x);
      if(f.type==='shingles')emit('shingles',f.x);
      if(f.type==='bucket')emit('bucket',f.x);
      if(f.type==='farewell')emit('farewell',f.x);
      if(f.type==='ember')emit('ignite',f.x,.58);
    }
    if(!actionVolume)return;
    if(w.blades!==undefined){
      const phase=Math.floor((w.blades+.36)*2/Math.PI)%4;
      if(millPhase!==undefined&&phase!==millPhase&&ready('mill',t,1.2))emit('mill',220);
      millPhase=phase;
    }
    for(const group of [w.houses,w.trees])for(const b of group||[]){
      if(b.burnedAt===w.tick)emit(b.type?'timber':'collapse',b.x);
      // Lightning fires age immediately. Embers land after that tick's fires were counted.
      if(b.fire&&w.tick%10===0&&(b.fireAge===0||b.fireAge===1&&w.lightning===w.tick))
        emit('ignite',b.x);
    }
  }
  // Listen only to active sources. Continuous sounds overlap gently in real
  // time, so turning up simulation speed never accelerates a call or a fire.
  function surroundings(w,cam,width,t,night){
    const nearby=a=>Math.abs(a.x-cam)<width*.59;
    const play=(key,a,bus,amount)=>cue(key,a.x,cam,width,1,now()+lead,bus,amount);
    // Buffered ambience can start while Web Audio is still waking up.
    // Don't spend a cooldown on a sound that cannot play yet.
    const actions=actionVolume&&ctx.state==='running';
    if(actions){
      let fire;
      for(const group of [w.trees,w.houses])for(const a of group||[]){
        if(a.fire&&nearby(a)&&(!fire||Math.abs(a.x-cam)<Math.abs(fire.x-cam)))fire=a;
      }
      if(fire&&ready('fire',t,.49))play('flames',fire,effects,fire.fire>30?1.15:.89);
    }
    const listen=actions&&t>=(due.get('needs')??0);
    let need,listenerDistance=width/2;
    for(const a of w.actors||[]){
      if(a.dead||a.hidden||a.inside||a.down||!nearby(a))continue;
      // Include readers and miners. Only the closest audible sign gets
      // a turn, with gaps on the listener's clock even in a busy village.
      if(listen&&a.group==='person'&&!a.camping&&Math.abs(a.x-cam)<listenerDistance){
        const key=Glenmoss.villagerSignal(a,w.tick*Glenmoss.step,w.speed)?.kind;
        if(key&&key!=='hurt'&&t>=(due.get(key)??0)){
          need={key,a};
          listenerDistance=Math.abs(a.x-cam);
        }
      }
      if(a.resting||a.depth)continue;
      if(a.group==='animal'){
        if(!wildlifeVolume||a.flight||a.travel!==undefined||
           !['Bluebird','Sheep','Hen','Boar','Fox','Squirrel','Deer'].includes(a.kind))continue;
        // Stagger the residents, leaving room for quieter sounds between calls.
        const key='call:'+a.kind;
        if(!due.has(key))due.set(key,t+.3+Math.random()*7);
        if(t>=due.get(key)&&ready('animal',t,1.4+Math.random()*1.4)){
          due.set(key,t+8+Math.random()*15);
          play(a.kind,a,wildlife,.83);
        }
      }else if(actions&&a.group==='monster'){
        if(!a.retreat&&a.swing!==w.tick&&ready('growl',t,3.1+Math.random()*3.2))
          play(a.kind,a,effects,.58);
      }else if(actions&&a.group==='person'){
        if(night&&a.age>=18&&!a.vigil&&a.task?.job!=='douse'&&ready('torch',t,1.2+Math.random()*2))
          play('torch',a,effects,.7);
        if(a.fear||a.vigil||a.move||a.task?.job==='rescue')continue;
        const partner=w.actors.find(b=>b!==a&&b.group==='person'&&!b.inside&&!b.depth&&
          !b.down&&!b.fear&&Math.abs(a.x-b.x)<28);
        if(partner&&ready('voices',t,4+Math.random()*4))
          play(a.age<13||partner.age<13?'child':'talk',a,effects,.9);
      }
    }
    if(need){
      due.set('needs',t+4+Math.random()*2);
      due.set(need.key,t+18+Math.random()*10);
      play(need.key,need.a,effects,need.a.depth?.66:1);
    }
  }
  function scene(w,cam=0,width=548){
    const t=clock();
    if(!enabled||(!weatherVolume&&!wildlifeVolume&&!actionVolume)||t<lastAmbience+.18||(!media&&ctx.state!=='running'))return;
    lastAmbience=t;
    const storm=w.weather==='Storm',wet=storm||w.weather==='Rain',breezy=w.weather==='Wind';
    const night=Glenmoss.dark(w);
    surroundings(w,cam,width,t,night);
    // Keep the buffered loops running as the funnel approaches and recedes.
    const distance=w.tornado?Math.abs(Glenmoss.tornadoAt(w.tornado,w.tick).x-cam):Infinity;
    const gust=Math.max(0,1-distance/(width*.5+150));
    const breeze=w.severe?.42+.21*gust:breezy?.36:storm?.32:.125;
    const rustle=w.severe?.072+.052*gust:breezy?.058:night?.009:.022;
    const rainfall=storm?(w.severe?.25:.205):wet?.131:0;
    if(media){
      media.weather(wind,breeze);media.weather(leaves,rustle);media.weather(rain,rainfall);
    }else{
      wind(breeze,1.35);leaves(rustle,1.1);rain(rainfall,1.05);
    }
    // Keep distant birds softer than the calls of the nearby flock.
    if(!wildlifeVolume||wet||t+(media?0:.5)<nextChirp)return;
    const at=media?t:Math.max(t+lead,nextChirp),pan=Math.random()*1.55-.77;
    const level=night?1:.5;
    nextChirp=at+2.8+Math.random()*5;
    if(media)media.phrase(wildlife,pan,1.35,v=>birdsong(v,night),level);
    else birdsong(voices(wildlife,pan,level,at),night);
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
  let weatherVolume,actionVolume,waterVolume=0,wildlifeVolume,footVolume,enabled;
  // Buffered ambience alone deliberately leaves the real-time mixer asleep.
  const mediaOnly=()=>buffered&&!actionVolume&&!footVolume;
  return {
    needsResume:()=>!mediaOnly()&&ctx.state!=='running',
    resume:()=>mediaOnly()?ctx.suspend():ctx.resume(),
    setBuffered,
    setVolumes(a,b,water=a,wild=a,feet=Math.min(.15,b)){
      if(buffered===undefined)setBuffered(false);
      const changed=a!==weatherVolume||wild!==wildlifeVolume;
      if(wild!==wildlifeVolume){level(wildlife,wild);wildlifeVolume=wild}
      if(a!==weatherVolume){
        for(const layer of [wind,rain,leaves])layer.enable(!buffered&&a>0);
        level(ambience,a);weatherVolume=a;
      }
      if(changed)media?.update();
      if(b!==actionVolume){level(effects,b);actionVolume=b}
      if(feet!==footVolume){level(footsteps,feet);footVolume=feet}
      if(water!==waterVolume){
        level(waterfall,water,.08);waterVolume=water;
        player?.volume(output*water);
      }
    },
    active(on,master=1){
      // The buffered HTML players bypass Web Audio. Give them the same
      // final gain as the real-time mix without rescheduling any sources.
      on=on&&master>0;
      const gain=on ? .78*master : 0;
      if(enabled===on&&gain===output)return;
      if(enabled!==on){
        enabled=on;lastSpeed=0;
        if(!on){motion.clear();millPhase=undefined}
      }
      output=gain;level(mix,output,.03);
      player?.volume(output*waterVolume);media?.update();
    },
    step,scene
  };
}
