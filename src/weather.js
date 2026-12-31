/* A storm's path belongs to the world. The renderer, roof impacts and
   visitor warnings can all sample it without making another random roll. */
const GlenmossWeather=(()=>{
  const {step}=typeof module!=='undefined'?require('./work'):GlenmossWork;
  const {entry,clamp,wet,season,ground,pick,rand,standing,safeHome,cottagePercent,exhausted,treeHeight}=typeof module!=='undefined'?require('./core'):GlenmossCore;
  const {log}=typeof module!=='undefined'?require('./chronicle'):GlenmossChronicle;
  const {flammable,ignite,collapse,burn}=typeof module!=='undefined'?require('./construction'):GlenmossConstruction;
  const {damage}=typeof module!=='undefined'?require('./combat'):GlenmossCombat;

  // Keep the underlying rain/snow rules for crops, shelter and embers.
  function weatherName(w){
    if(w.tornado)return 'Tornado';
    if(!w.severe)return w.weather;
    return w.weather==='Snow'?'Blizzard':'Hailstorm';
  }
  const news={
    Snow:'Snow is settling on the rooftops.',Clear:'The skies cleared.',
    Wind:'A strong breeze is scattering leaves.',Mist:'Mist is drifting in from the lake.',
    Storm:'Thunder rolled across the valley.',Rain:'A shower is watering the fields.',
    Hailstorm:'Hail is rattling against the rooftops.',Blizzard:'A blizzard is sweeping across the valley.'
  };
  const warningSeconds=10;
  const fromSide=storm=>storm.dir>0?'west':'east';
  const tornadoCountdown=(w,rate=1)=>w.tornadoWarning?
    Math.ceil((w.tornadoWarning.start-w.tick)*step/rate):0;
  function lift(w){
    const {x}=tornadoAt(w.tornado,w.tick);
    log(w,'The tornado lifted back into the clouds.','sky',{x});
    delete w.tornado;
  }
  // One seven-second crossfade for the sky, wind and sound. Gameplay uses
  // the new forecast immediately, including lightning and tornado warnings.
  function breeze(f){
    const speed=f.severe?1.3:f.weather==='Wind'||f.weather==='Storm'?1:
      f.weather==='Rain'?.68:f.weather==='Mist'?.18:.32;
    return (f.windDir??-1)*speed;
  }
  function transition(w,t){
    const u=w.previousWeather?clamp((t-w.changed*step)/7,0,1):1;
    return u*u*(3-2*u);
  }
  function windAt(w,mix){
    return mix===1?breeze(w):(1-mix)*breeze(w.previousWeather)+mix*breeze(w);
  }
  function weatherBlend(w,t=w.tick*step){
    const mix=transition(w,t),old=mix<1?w.previousWeather:w;
    const blend=(a,b)=>a+(b-a)*mix;
    return {old,mix,wind:windAt(w,mix),severe:blend(+!!old.severe,+!!w.severe),
      wet:blend(+wet(old),+wet(w)),snow:blend(+(old.weather==='Snow'),+(w.weather==='Snow'))};
  }
  function changeWeather(w,weather,duration,severe=false){
    w.previousWeather={weather:w.weather,severe:!!w.severe,windDir:w.windDir};
    // Use a bit of the last roll without consuming another simulation roll.
    w.windDir=w.seed&0x10000?1:-1;
    if(w.tornado)lift(w);
    if(w.tornadoWarning){
      delete w.tornadoWarning;
      log(w,'The tornado warning was cancelled.','sky');
    }
    if(severe)w.severe=true;
    else delete w.severe;
    w.weather=weather;w.changed=w.tick;w.forecast=w.tick+duration;
  }
  function forecast(w){
    const next=pick(w,['Clear','Clear','Rain','Rain','Wind','Mist','Storm']);
    let weather=next===w.weather?(next==='Clear'?'Wind':'Clear'):next;
    const winter=season(w)==='Winter';
    const severe=weather==='Storm'&&(winter||rand(w)<2/3);
    if(winter&&(weather==='Rain'||weather==='Storm'))weather='Snow';
    changeWeather(w,weather,Math.floor(180+rand(w)*370),severe);
    log(w,news[weatherName(w)],'sky');
    if(severe&&!winter&&w.tick>=(w.nextTornado||0)&&rand(w)<2/3){
      const dir=pick(w,[-1,1]),duration=160+Math.floor(rand(w)*113);
      const start=w.tick+warningSeconds/step;
      w.windDir=dir;
      w.tornadoWarning={id:w.next++,start,dir,duration,peak:76+Math.floor(rand(w)*43)};
      w.nextTornado=w.tick+1800;
      w.forecast=Math.max(w.forecast,start+duration+25);
      log(w,'Tornado warning · From the '+fromSide(w.tornadoWarning)+' in '+warningSeconds+' seconds.','sky',{x:-dir*entry});
    }
  }

  const wind={kind:'tornado',group:'weather',stride:5,radius:12}; // pixels per tick and contact radius
  const frontAt=(storm,age)=>storm.dir*(age*wind.stride-entry);
  function tornadoAt(storm,tick){
    const age=clamp(tick-storm.start,0,storm.duration);
    const edge=Math.min(age,storm.duration-age);
    const reach=clamp(edge/20,0,1);
    const power=storm.peak*(.19+.81*(2*edge/storm.duration)**2);
    return {x:frontAt(storm,age),reach,power};
  }
  // The warning travels ahead of the funnel. Let the trailing debris
  // pass before someone steps out of a cottage or climbs out of the mine.
  function approachingTornado(w,x,range=Infinity,behind=32){
    const storm=w.tornado||w.tornadoWarning;
    if(!storm)return;
    // A negative age puts the front beyond the edge for route planning.
    // This gives runners the full warning period to reach a door.
    const {dir}=storm,front=frontAt(storm,w.tick-storm.start);
    const ahead=(x-front)*dir;
    if(ahead>=-behind&&ahead<=range)return {...wind,x:front,dir};
  }
  function strikeActors(w,x,power){
    // People take one hit per pass. Other creatures take smaller hits for as
    // long as the grounded funnel overlaps them, even across a reload.
    const hits=w.tornado.hits??=[],funnel={...wind,x,dir:w.tornado.dir};
    for(const a of w.actors){
      if(a.dead||a.hidden||a.depth||a.down&&!exhausted(a))continue;
      if(Math.abs(a.x-x)>wind.radius||hits.includes(a.id))continue;
      if(a.kind==='Trout'&&a.alt<0)continue;
      if(a.group!=='person'){
        const tumble=a.tumble??={nextHit:w.tick};
        tumble.last=w.tick;
        if(w.tick>=tumble.nextHit){
          damage(w,a,1,funnel);
          tumble.nextHit=w.tick+(power>80?2:power>40?3:4);
        }
        continue;
      }
      // Check doors after the roof impact. A breach can expose people
      // on this very tick, but the walls absorb part of the blow.
      if(a.inside&&w.houses.some(h=>safeHome(h)&&Math.abs(h.x-a.x)<=3))continue;
      hits.push(a.id);
      const hit=Math.ceil(power/(a.inside?40:20));
      damage(w,a,hit,funnel);
      if(a.group==='person'&&a.life>0)log(w,'The tornado hurt '+a.kind+' · lost '+hit+' HP.','sky',a);
    }
  }
  // A minute between direct weather hits on the same roof. Fires and
  // monster attacks continue independently during this grace period.
  const vulnerable=(w,h)=>standing(h)&&w.tick>=(h.nextWeatherHit||0);
  function sweep(w){
    const storm=w.tornado;
    if(w.tick>=storm.start+storm.duration||w.weather!=='Storm')return lift(w);
    const {x,reach,power}=tornadoAt(storm,w.tick);
    if(reach<.75)return;
    for(const h of w.houses){
      // Test the segment travelled this tick, even at 10x or off camera.
      const past=(x-h.x)*storm.dir;
      if(past<0||past>=wind.stride||!vulnerable(w,h))continue;
      const damage=Math.round(power);
      h.health=Math.max(0,h.health-(h.armor?damage/2:damage));
      if(h.armor)h.armor--;
      h.tiles=true;h.nextWeatherHit=w.tick+600;
      w.fx.push({type:'shingles',x:h.x+(h.style%2?-17:18),y:ground(h.x)-51,t:w.tick,blue:h.style%2,dir:storm.dir});
      if(!h.health)collapse(w,h,'A tornado');
      else log(w,'The tornado tore shingles off cottage '+(h.style+1)+' · '+cottagePercent(h)+'% intact.','sky',h);
    }
    if(reach===1)strikeActors(w,x,power);
  }
  function lightningFire(w,target,message){
    ignite(w,target);
    w.nextFire=w.tick+600;
    log(w,message,'fire',target);
  }
  function lightning(w){
    w.lightning=w.tick;
    const canIgnite=w.tick>=(w.nextFire||0);
    const roofs=w.tick>=(w.nextRoofStrike||0)?w.houses.filter(h=>vulnerable(w,h)):[];
    const h=roofs.length&&rand(w)<.69?pick(w,roofs):null;
    if(!h){
      // Some bolts that miss the village strike a live crown. Share the
      // ignition cooldown with roofs even when every cottage is in ruins.
      if(canIgnite&&rand(w)<.4){
        const trees=w.trees.filter(t=>flammable(w,t));
        if(trees.length){
          const tree=pick(w,trees);
          w.strikeX=tree.x;
          w.strikeY=ground(tree.x)-Math.round(treeHeight(tree)*tree.size*.85);
          lightningFire(w,tree,'Lightning set the '+tree.type.toLowerCase()+' tree on fire!');
          return;
        }
      }
      w.strikeX=pick(w,[-570,-407,-250,278,454,590]);
      w.strikeY=ground(w.strikeX)-36;
      return;
    }
    w.nextRoofStrike=w.tick+300;h.nextWeatherHit=w.tick+600;
    w.strikeX=h.x+(h.style%2?7:-14);w.strikeY=ground(h.x)-68;
    h.scorch=true;h.health=Math.max(0,h.health-9);
    if(!h.health)collapse(w,h,'Lightning');
    else if(h.health>5&&flammable(w,h)&&canIgnite&&rand(w)<(h.armor ? .30 : .68)){
      lightningFire(w,h,'Lightning set the roof of cottage '+(h.style+1)+' on fire!');
    }else log(w,'Lightning scorched cottage '+(h.style+1)+'.','sky',h);
  }
  function weatherTick(w){
    // Accumulate distance so clouds turn without jumping to a new position.
    w.windTravel+=step*windAt(w,transition(w,w.tick*step));
    // Promote the saved track without rolling a new direction or strength.
    // Only an active funnel is drawn, heard, followed or allowed to hit.
    if(w.tornadoWarning&&w.tick>=w.tornadoWarning.start){
      w.tornado=w.tornadoWarning;
      delete w.tornadoWarning;
      log(w,'A tornado is sweeping in from the '+fromSide(w.tornado)+'.','sky',{x:-w.tornado.dir*entry});
    }
    if(w.tornado)sweep(w);
    if(w.tick%10)return;
    if(w.tick>=w.forecast)forecast(w);
    // A fresh lightning fire gets the full interval before its first damage.
    burn(w);
    if(w.weather==='Storm'&&rand(w)<(w.severe?.10:.055))lightning(w);
  }
  return {weatherName,weatherBlend,changeWeather,forecast,weatherTick,tornadoAt,tornadoCountdown,approachingTornado};
})();
if(typeof module!=='undefined')module.exports=GlenmossWeather;
