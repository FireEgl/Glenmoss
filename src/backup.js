// Browser backups travel between origins as files. Nothing is sent to a server.
const GlenmossBackup=(()=>{
  const maxBytes=2*1024*1024;
  // Zero is Fit. Manual zoom levels are quarter steps up to 225%.
  const validZoom=n=>Number.isFinite(n)&&n>=0&&n<=2.25&&Number.isInteger(n*4);
  function preferences(settings){
    const result={};
    if(validZoom(settings?.zoom))result.zoom=settings.zoom;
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
        w.family.history,w.family.graves,w.family.archive,w.family.chronicle]){
      if(!Array.isArray(list)||list.length>1024||list.some(o=>!o||typeof o!=='object'))invalid();
    }
    const bounded=(n,min,max)=>Number.isFinite(n)&&n>=min&&n<=max;
    if(!bounded(w.mine.depth,0,512)||w.mine.drives.some(d=>!bounded(d.dug,0,512))||
       w.houses.length!==6||w.houses.some(h=>!bounded(h.build,0,10)||!bounded(h.health,0,100))||
       w.trees.some(t=>!bounded(t.size,0,2)))invalid();
    for(const a of w.actors){
      if(!bounded(a.x,-2048,2048)||typeof a.kind!=='string'||!['person','animal','monster'].includes(a.group))invalid();
      if(a.group!=='person'&&!Object.hasOwn(simulation.species,a.kind))invalid();
    }
    const world=simulation.restore(w);
    // Check that the restored village can advance without consuming a tick of the save.
    simulation.tick(JSON.parse(JSON.stringify(world)));
    return {world,settings:preferences(data.settings)};
  }
  return {maxBytes,validZoom,write,read};
})();
if(typeof module!=='undefined')module.exports=GlenmossBackup;
