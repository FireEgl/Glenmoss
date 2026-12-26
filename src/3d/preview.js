/* Standalone environment review. No save, simulation tick or network connection. */
(async()=>{
  const $=id=>document.getElementById(id),canvas=$('valley'),status=$('status');
  const {views,camera,seasons,village}=GlenLayout;
  const dialog=document.querySelector('dialog'),points=new Map(),keys=new Set();
  const presets=document.querySelectorAll('[data-view]');
  const lighting={Day:[1,.05],Dusk:[.53,.83],Moonlight:[.037,.0]};
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const pose={...views.village};
  let paused=matchMedia('(prefers-reduced-motion: reduce)').matches;
  let w,items,season,gpu,dirty=true,orbit=false,lost=false,t=1,prev=0;
  let recentMotion=0,lag=0,width=0,height=0,frames=0,interval=0;
  const page=new URLSearchParams(location.search);
  if(seasons.includes(page.get('season')))$('season').value=page.get('season');
  if(Object.hasOwn(lighting,page.get('light')))$('light').value=page.get('light');
  if(page.has('still'))paused=true;
  try{
    await $('materials').decode();
    gpu=GlenGPU.create(canvas,$('materials'));
  }catch(error){
    console.error(error);
    status.textContent='The valley needs WebGL 2. Enable hardware acceleration and reload in a recent browser.';
    return;
  }
  const sails=new GlenMesh.Mesh(12000),mist=new GlenMesh.Atmosphere();
  function rebuild(){
    season=$('season').value;
    w=village(season);
    items=GlenDetails.lamps(w);
    gpu.reset();
    const m=new GlenMesh.Mesh(1250000);
    GlenLand.landscape(m,w,season);
    gpu.tiles('land',m);m.reset();
    GlenLand.trees(m,w,season);
    gpu.tiles('trees',m);m.reset();
    GlenVillage.fixtures(m,w);
    for(const house of w.houses)GlenVillage.cottage(m,house);
    GlenVillage.beds(m,w);
    GlenDetails.props(m,w);
    GlenDetails.fixtures(m,items);
    gpu.tiles('village',m);
    const water=new GlenMesh.Mesh();
    GlenLand.stream(water);
    gpu.upload('water',water,true,false);
    dirty=true;
  }
  let reduced=false;
  function draw(){
    const cam=camera(pose,innerWidth/innerHeight);
    const lights=[],[day,dusk]=lighting[$('light').value];
    sails.reset();
    GlenVillage.sails(sails,t*.19);
    gpu.upload('sails',sails,true,false);
    mist.reset();
    GlenDetails.atmosphere(mist,items,w,t,day,lights,season);
    gpu.atmosphere(mist);
    gpu.render(cam,{day,dusk,season:seasons.indexOf(season),snow:season==='Winter'?1:0,
      flash:0,wet:0,time:t,overcast:0},lights,reduced);
    status.hidden=true;
    dirty=false;
  }
  function toggleOrbit(on){
    orbit=on;
    $('orbit').setAttribute('aria-pressed',on);
  }
  function choose(view){
    toggleOrbit(false);
    Object.assign(pose,views[view]);
    for(const b of presets)b.setAttribute('aria-pressed',b.dataset.view===view);
    dirty=true;recentMotion=0;
  }
  function move(dx=0,dy=0,turn=0,tilt=0,scale=1){
    const cam=camera(pose,innerWidth/innerHeight);
    const r=cam.span/innerWidth,v=dy/Math.sin(pose.pitch);
    pose.x=clamp(pose.x-r*(dx*cam.right[0]+v*Math.sin(pose.yaw)),-34,32);
    pose.z=clamp(pose.z-r*(dx*cam.right[2]+v*Math.cos(pose.yaw)),-11,11);
    pose.pitch=clamp(pose.pitch+tilt,.39,1.36);
    pose.yaw+=turn;
    pose.span=clamp(pose.span*scale,11,84);
    dirty=true;recentMotion=performance.now();
    for(const b of presets)if(b.getAttribute('aria-pressed')==='true')b.setAttribute('aria-pressed',false);
  }
  function frame(now){
    const delta=prev?now-prev:16;
    prev=now;
    const dt=Math.min(.12,delta/1000);
    if(!lost&&!document.hidden){
      if(!paused)t+=Math.min(delta/1000,.35);
      const axis=(a,b)=>Number(keys.has(a))-Number(keys.has(b));
      if(keys.size||orbit)move(axis('arrowleft','arrowright')*dt*390,axis('arrowup','arrowdown')*dt*390,
        dt*(axis('e','q')*1.2+(orbit?.088:0)),0,Math.exp(dt*axis('-','+')));
      if(season!==$('season').value)rebuild();
      // Limit the pixel budget while moving on slower devices. A stationary
      // camera always returns to full detail, including when time is paused.
      const moving=recentMotion&&now-recentMotion<240;
      lag=.89*lag+.11*clamp(delta-19,0,90);
      const limitDetail=!!moving&&lag>(reduced?3:12);
      if(limitDetail!==reduced){reduced=limitDetail;dirty=true}
      const pixelBudget=moving&&lag>32?372000:moving&&lag>6?1050000:3100000;
      const scale=Math.min(2,Math.max(1.25,devicePixelRatio),Math.sqrt(pixelBudget/(innerWidth*innerHeight)));
      const nextW=Math.max(2,Math.round(innerWidth*scale)),nextH=Math.max(2,Math.round(innerHeight*scale));
      if(width!==nextW||height!==nextH){
        width=nextW;height=nextH;
        gpu.resize(width,height);dirty=true;
      }
      const render=!paused||dirty;
      if(render)draw();
      if(!$('fps').hidden){
        if(render)frames++;
        if(now-interval>=1000){
          $('fps').textContent=frames?Math.round(1000*frames/(now-interval))+' FPS':'Paused';
          frames=0;interval=now;
        }
      }
    }
    requestAnimationFrame(frame);
  }
  function setPause(value){
    paused=value;
    const label=(paused?'Resume':'Pause')+' animation';
    $('motion').querySelector('use').setAttribute('href',paused?'#play':'#pause');
    $('motion').title=label+' (Space)';
    $('motion').setAttribute('aria-label',label);
  }
  function hide(on){
    document.body.classList.toggle('clean',on);
    $('show').hidden=!on;
    canvas.focus({preventScroll:true});
  }
  for(const b of presets)b.onclick=()=>choose(b.dataset.view);
  $('home').onclick=()=>choose('village');
  $('orbit').onclick=()=>toggleOrbit(!orbit);
  $('out').onclick=()=>move(0,0,0,0,1.235);
  $('in').onclick=()=>move(0,0,0,0,1/1.235);
  $('hide').onclick=()=>hide(true);
  $('show').onclick=()=>hide(false);
  $('motion').onclick=()=>setPause(!paused);
  $('how').onclick=()=>dialog.showModal();
  $('close').onclick=()=>dialog.close();
  $('expand').hidden=!document.fullscreenEnabled;
  $('expand').onclick=()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen();
  $('light').onchange=()=>{dirty=true};
  $('season').onchange=()=>{status.textContent='Changing seasons…';status.hidden=false;dirty=true};
  canvas.oncontextmenu=e=>e.preventDefault();
  canvas.onwheel=e=>{
    e.preventDefault();
    move(0,0,0,0,Math.exp(clamp(e.deltaY*(e.deltaMode ? .044 : .0014),-.4,.4)));
  };
  const pair=()=>{
    const [a,b]=points.values(),dx=a.x-b.x,dy=a.y-b.y;
    return {angle:Math.atan2(dy,dx),r:Math.hypot(dx,dy)||1,y:(a.y+b.y)/2};
  };
  canvas.onpointerdown=e=>{
    if(points.size>=2)return;
    canvas.setPointerCapture(e.pointerId);
    points.set(e.pointerId,{x:e.clientX,y:e.clientY,distance:0});
    toggleOrbit(false);
  };
  canvas.onpointermove=e=>{
    const p=points.get(e.pointerId);
    if(!p)return;
    const pinch=points.size===2?pair():null;
    const dx=e.clientX-p.x,dy=e.clientY-p.y;
    p.x=e.clientX;p.y=e.clientY;p.distance+=Math.hypot(dx,dy);
    if(pinch){
      const next=pair();
      move(0,0,next.angle-pinch.angle,(next.y-pinch.y)*.004,pinch.r/next.r);
    }else if(e.shiftKey||e.buttons&2)move(0,0,-dx*.006,dy*.004);
    else move(dx,dy);
  };
  canvas.onpointerup=e=>{
    const point=points.get(e.pointerId);
    if(points.size===1&&point?.distance<4&&!$('show').hidden)hide(false);
    points.delete(e.pointerId);
  };
  canvas.onlostpointercapture=canvas.onpointercancel=e=>points.delete(e.pointerId);
  const key=e=>e.key==='='?'+':e.key.toLowerCase();
  window.onkeydown=e=>{
    if(dialog.open||e.ctrlKey||e.altKey||e.metaKey)return;
    const k=key(e);
    if(e.target.matches('select')&&!['h','p'].includes(k))return;
    if(['q','e','+','-','arrowup','arrowdown','arrowleft','arrowright'].includes(k)){
      keys.add(k);e.preventDefault();
    }else if(!e.repeat){
      if(k==='h')hide($('show').hidden);
      if(k==='p'){
        $('fps').hidden=!$('fps').hidden;
        $('fps').textContent='Measuring…';
        frames=0;interval=performance.now();
      }
      if(k==='o')toggleOrbit(!orbit);
      if(k==='f'&&document.fullscreenEnabled)$('expand').click();
      if(k==='?')dialog.showModal();
      if(k==='home')choose('village');
      if(k===' '&&!e.target.matches('button')){e.preventDefault();setPause(!paused)}
    }
  };
  window.onkeyup=e=>keys.delete(key(e));
  document.onvisibilitychange=()=>{prev=0;frames=0;interval=performance.now()};
  window.onblur=()=>{keys.clear();points.clear()};
  canvas.addEventListener('webglcontextlost',e=>{
    e.preventDefault();lost=true;status.hidden=false;status.textContent='Restoring the valley…';
  });
  canvas.addEventListener('webglcontextrestored',()=>{season=null;lost=false});
  choose(Object.hasOwn(views,page.get('view'))?page.get('view'):'village');
  setPause(paused);
  hide(page.has('clean'));
  requestAnimationFrame(frame);
})();
