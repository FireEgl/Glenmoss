// Browser backups travel between origins as files. Nothing is sent to a server.
const GlenmossBackup=(()=>{
  const frames=typeof module!=='undefined'?require('./frames'):GlenmossFrames;
  const maxBytes=2*1024*1024;
  // Zero is Fit. Manual zoom levels are quarter steps up to 225%.
  const validZoom=n=>Number.isFinite(n)&&n>=0&&n<=2.25&&Number.isInteger(n*4);
  function camera(c){
    if(!Number.isFinite(c?.x)||!Number.isFinite(c.pan)||c.pan<0)return null;
    const frame={x:c.x,pan:c.pan};
    if(validZoom(c.mineZoom)&&c.mineZoom>0)frame.mineZoom=c.mineZoom;
    if(Number.isSafeInteger(c.following)&&c.following>0&&typeof c.kind==='string'){
      frame.following=c.following;frame.kind=c.kind;
    }
    if(Number.isFinite(c.target)&&Number.isFinite(c.clock)&&c.clock>=0&&c.clock<=18&&
       Number.isSafeInteger(c.index)&&c.index>=0){
      frame.target=c.target;frame.clock=c.clock;frame.index=c.index;
      if(Number.isFinite(c.velocity)&&Math.abs(c.velocity)<=700)frame.velocity=c.velocity;
    }
    return frame;
  }
  function preferences(settings){
    const result={};
    const frame=camera(settings?.camera);
    if(frame)result.camera=frame;
    if(validZoom(settings?.zoom))result.zoom=settings.zoom;
    if(frames.rates.includes(settings?.fpsLimit))result.fpsLimit=settings.fpsLimit;
    for(const name of ['master','volume','waterfall','effects','wildlife','footsteps']){
      const n=settings?.[name];
      if(Number.isFinite(n)&&n>=0&&n<=1)result[name]=n;
    }
    for(const name of ['buffered','sound','labels','roam','flash']){
      if(typeof settings?.[name]==='boolean')result[name]=settings[name];
    }
    return result;
  }
  function write(world,settings){
    return JSON.stringify({format:'Glenmoss',version:1,world,settings:preferences(settings)});
  }
  function read(text,simulation){
    const invalid=()=>{throw Error('Invalid Glenmoss backup')};
    if(typeof text!=='string'||text.length>maxBytes)invalid();
    const data=JSON.parse(text,(k,v)=>{
      if(k==='__proto__'||k==='constructor'||k==='prototype'||(typeof v==='number'&&!Number.isFinite(v)))invalid();
      return v;
    });
    const w=data?.world;
    if(data?.format!=='Glenmoss'||data.version!==1||w?.version!==2||
       !Number.isSafeInteger(w.tick)||w.tick<0||!Number.isInteger(w.seed)||
       ![1,2,5,10].includes(w.speed)||typeof w.paused!=='boolean'||!w.stats||!w.family)invalid();
    for(const list of [w.actors,w.houses,w.crops,w.trees,w.events,w.arrows,w.fx,w.mine?.drives,
        w.family.history,w.family.graves,w.family.bodies??[],w.family.archive,w.family.chronicle]){
      if(!Array.isArray(list)||list.length>1024||list.some(o=>!o||typeof o!=='object'))invalid();
    }
    const bounded=(n,min,max)=>Number.isFinite(n)&&n>=min&&n<=max;
    if(w.nests!==undefined&&(!Array.isArray(w.nests)||!w.nests.length||w.nests.length>1024||
       w.nests.some((n,i)=>n?.id!=='nest'+i||!bounded(n.x,-610,610)||!Number.isSafeInteger(n.eggs)||n.eggs<0)))invalid();
    if(w.timeLock!==undefined&&(!Number.isSafeInteger(w.timeLock?.seconds)||w.timeLock.seconds<0||
       !bounded(w.timeLock.wick,0,Number.MAX_SAFE_INTEGER)))invalid();
    if(w.phaseStart!==undefined&&(!Number.isSafeInteger(w.phaseStart)||!bounded(w.phaseStart,0,w.tick)))invalid();
    if(w.autumnStart!==undefined&&(!Number.isSafeInteger(w.autumnStart)||!bounded(w.autumnStart,0,w.tick)))invalid();
    for(const {windfall:f} of w.trees)if(f!==undefined){
      if(!Number.isInteger(f?.slot)||!bounded(f.slot,0,5)||!Number.isSafeInteger(f.tick)||!bounded(f.tick,0,w.tick))invalid();
    }
    for(const b of w.family.bodies??[]){
      if(!bounded(b.x,-2048,2048)||typeof b.name!=='string'||![-1,1].includes(b.dir)||
         !Number.isInteger(b.style)||!bounded(b.style,0,7)||!Number.isInteger(b.look)||!bounded(b.look,0,7))invalid();
    }
    if(!bounded(w.mine.depth,0,512)||w.mine.drives.some(d=>!bounded(d.dug,0,512))||
       w.houses.length!==6||w.houses.some(h=>!bounded(h.build,0,10)||!bounded(h.health,0,100))||
       w.trees.some(t=>!bounded(t.size,0,2)||t.grewFrom!==undefined&&!bounded(t.grewFrom,0,1)))invalid();
    for(const a of w.actors){
      if(a.morningDelay!==undefined&&!bounded(a.morningDelay,0,180))invalid();
      if(!bounded(a.x,-2048,2048)||typeof a.kind!=='string'||!['person','animal','monster'].includes(a.group))invalid();
      if(a.group!=='person'&&!Object.hasOwn(simulation.species,a.kind))invalid();
      if(a.ration!==undefined&&typeof a.ration!=='boolean')invalid();
    }
    const world=simulation.restore(w);
    // Check that the restored village can advance without consuming a tick of the save.
    simulation.tick(JSON.parse(JSON.stringify(world)));
    return {world,settings:preferences(data.settings)};
  }
  return {maxBytes,validZoom,camera,write,read};
})();
if(typeof module!=='undefined')module.exports=GlenmossBackup;
