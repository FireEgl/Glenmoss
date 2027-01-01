(() => {
  'use strict';
  const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
  const world=$('#world'), {clamp}=Glenmoss;
  const icons={
    trend:'<path d="M12 21V3m-8 8 8-8 8 8"/>',
    wifiOff:'<path d="m2 2 20 20M8 5a16 16 0 0 1 15 3M1 8l3-2m8 3a11 11 0 0 1 8 3M4 12q2-2 4-2m-1 6q3-3 7-2"/><circle cx="12" cy="20" r="1" fill="currentColor"/>',
    timer:'<circle cx="12" cy="14" r="8"/><path d="M9 2h6m-3 0v4m6 2 2-2m-8 8 3-4"/>',
    timerOff:'<path d="M9 2h6m-3 0v4m6 2 2-2M9 6.6A8 8 0 0 1 19.4 17M6 8.7A8 8 0 0 0 17.3 20M3 3l18 18"/>',
    speech:'<path d="M6 4h12a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3h-8l-5 4v-4a3 3 0 0 1-2-3V7a3 3 0 0 1 3-3Z"/><path d="M8 11h.1M12 11h.1M16 11h.1" stroke-width="2.8"/>',
    reason:'<rect x="8" y="2" width="8" height="5" rx="1.5"/><path d="M8 5H5a1 1 0 0 0-1 1v15a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1h-3M8 12h8M8 16h5"/>',
    download:'<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',
    upload:'<path d="M12 15V3m-5 5 5-5 5 5M4 16v4h16v-4"/>',
    story:'<path d="M12 6C9 4 6 4 2 5v14c4-1 7-1 10 1 3-2 6-2 10-1V5c-4-1-7-1-10 1v14M5 9l4 .5M5 13l4 .5M15 9.5l4-.5M15 13.5l4-.5"/>',
    fireworks:'<path d="M12 2v4m0 8v8M3 10h5m8 0h5M5 3l4 4m6 0 4-4M5 17l4-4m6 0 4 4M2 6h.1M22 14h.1M7 21h.1M17 20h.1"/>',
    lantern:'<path d="M9 6V4a3 3 0 0 1 6 0v2M7 6h10l3 3H4zM6 9l1 10h10l1-10M5 22h14M12 12q-4 5 0 5t0-5z"/>',
    heart:'<path d="M12 21 3 12C-2 5 7 0 12 7 17 0 26 5 21 12Z"/>',
    memorial:'<path d="M5 19V9a7 7 0 0114 0v10M3 20h18M9 10h6m-5 4h4"/>',
    fire:'<path d="M12 2c2 6-5 7-3 12-2-1-3-3-3-5-6 10 4 16 11 11 6-4 2-11-1-13 0 2 0 4-2 5 2-4 0-8-2-10Z"/>',
    mine:'<path d="M4 20 17 7M9 4q9-1 11 11l-5-6z"/>',
    mute:'<path d="M11 4 5.8 8H3v8h2.8l5.2 4zM16 10l5 5m0-5-5 5"/>',
    sound:'<path d="M11 4 5.8 8H3v8h2.8l5.2 4zM15 9q3 3 0 6m3-9q6 6 0 12"/>',
    settings:'<path d="m9.6 3 .5-1h3.8l.5 2.1 2 .9 2.2-1.1 2.5 2.8-1.2 2.1.7 1.7 1.4.5v3l-1.9.8-.8 1.8.9 2.1-2.5 2.2-2.1-.9-1.6.6-.6 1.4H10l-.7-1.9-1.9-.8-2 .8-2.3-2.6 1-2-.8-1.8-1.3-.6V10l1.8-.7.9-1.8-.8-2L6.5 3l2 1z"/><circle cx="12" cy="12" r="3.4"/>',
    full:'<path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5"/>',
    shrink:'<path d="M9 4v5H4m11-5v5h5M4 15h5v5m6 0v-5h5"/>',
    pause:'<g stroke="none" fill="currentColor"><rect x="5" y="4" width="5" height="16" rx="1.2"/><rect x="14" y="4" width="5" height="16" rx="1.2"/></g>',
    play:'<path fill="currentColor" d="M6 4v16l13-8z"/>',minus:'<path d="M5 12h14"/>',plus:'<path d="M5 12h14m-7-7v14"/>',
    eye:'<path d="M2 12Q12-4 22 12 12 28 2 12Z"/><circle cx="12" cy="12" r="3"/>',
    eyeOff:'<path d="m3 3 18 18M9.5 5.5Q16 3.5 22 12l-2.6 3.3M6 7Q4 8.5 2 12q7 10 15 5M10 10a3 3 0 0 0 4 4"/>',
    close:'<path d="m5 5 14 14M5 19 19 5"/>',
    pop:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M11 11h10v8H11z"/>',
    arrow:'<path d="m9 6 6 6-6 6"/>',home:'<path d="M2 11 12 3l10 8M5 9v12h14V9m-9 12v-8h4v8"/>',
    tree:'<path d="M12 2 5 11h3l-5 7h18l-5-7h3zM12 18v4"/>',
    leaf:'<path d="M20 3C19 7 1 0 5 16c12 7 16-4 15-13ZM3 21l10-10"/>',
    egg:'<path d="M19 14a7 7 0 0 1-14 0C5 9 9 3 12 3s7 6 7 11ZM9 14q0-2 1-4"/>',
    shield:'<path d="M4 5q5 0 8-3 3 3 8 3 2 13-8 17Q3 18 4 5Z"/>',
    sky:'<circle cx="12" cy="12" r="5"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1"/>',
    paw:'<path d="M6 18c-2-2 3-7 6-7s8 5 6 7q-2 2-6 0-4 2-6 0Z"/><circle cx="4" cy="10" r="1.5"/><circle cx="20" cy="10" r="1.5"/><circle cx="9" cy="6" r="1.5"/><circle cx="15" cy="6" r="1.5"/>'
  };
  const icon=k=>'<svg viewBox="0 0 24 24" aria-hidden="true">'+icons[k]+'</svg>';
  $$('[data-icon]').forEach(b=>b.insertAdjacentHTML('afterbegin',icon(b.dataset.icon)));
  function setButton(b,k,text,key){
    if(b.dataset.icon!==k){b.innerHTML=icon(k);b.dataset.icon=k}
    b.setAttribute('aria-label',text);b.title=key?text+' ('+key+')':text;
  }
  function pixels(canvas,rows,colors){
    const c=canvas.getContext('2d');
    c.clearRect(0,0,canvas.width,canvas.height);
    rows.forEach((r,y)=>[...r].forEach((v,x)=>{
      if(colors[v]){c.fillStyle=colors[v];c.fillRect(x,y,1,1)}
    }));
  }
  pixels($('#logo'),[
    '..........yy............','.........yggg...........','........yglgll...y......','.......yglgglll.ygg.....',
    '......ygggggldl.ggl.....','.......gggllld.yggll....','......yggllddd..gll.....','.....ygllgggll.gglld....',
    '....ygggggglllldlllld...','...yglllllllddd..b......','......lldbbdd....b......','..yy.....bb...yyggggg...',
    '.yyggyyggbbgyyggllgggg..','ygggygggggggggggggllllg.','lgllgggllgggggllldllddd.','.lddlddllglllddddbbdbd..',
    '..bbdbbbaaldbaabbabb....','...baaoabbbbaobbbbd.....','....dbbbaobbbbbddd......','......dbbbbddd..........',
    '.......dbdd.............','.........d..............'
  ],{y:'#e0f774',g:'#94d951',l:'#48a955',d:'#25715a',a:'#dc873b',o:'#ffc961',b:'#935236'});
  pixels($('#book'),[
    '....................','.......############.', '....###tttttttttt#s#','..##ttttaaaaaaaasss#','.##ttaabbaaaaaaasss#',
    '.#ataabbbaaayyyaass#','.#ataabbaayyyaaaass#','.#ataabbbaaaaaaaass#','.#ataabbaaaaaaaaass#','.#ataabbbaaaaaaaass#',
    '.#ataabbaaaaaaaaass#','.#ataabbaaaaaaaaass#','.#asaaaasssssssss###','.#asssss########wws#','.#ss####wwwwwwwwwws#',
    '.###wwwwwwwwppwwwws#','.#sswwwwwwwwppsss###','..##ssssssssp####...','....########p.......','....................'
  ],{'#':'#422835',a:'#c37138',b:'#813934',s:'#894131',t:'#ffa645',y:'#ffdf77',w:'#fff2bb',p:'#fb5243'});
  const favicon=document.createElement('link');favicon.rel='icon';favicon.href=$('#logo').toDataURL();document.head.append(favicon);
  let skyKey='';
  function weatherIcon(){
    const night=Glenmoss.dark(w),weather=Glenmoss.weatherName(w),key=weather+night+Glenmoss.season(w);
    if(key===skyKey)return;
    skyKey=key;const c=$('#skyIcon').getContext('2d');
    $('#weather').title=Glenmoss.season(w)+' · '+weather;
    $('#weather').setAttribute('aria-label',$('#weather').title);
    c.clearRect(0,0,20,20);
    const dot=(x,y,col,u=1,v=1)=>{c.fillStyle=col;c.fillRect(Math.round(x),Math.round(y),u,v)};
    const circle=(x,y,r,col)=>{for(let j=-r;j<=r;j++){const dx=Math.round(Math.sqrt((r+.27)**2-j*j));dot(x-dx,y+j,col,dx*2+1)}};
    if(w.tornado){
      Paint.portrait(c.canvas,{group:'tornado'});
      return;
    }
    if(night){
      circle(9,10,7,'#ffdd78');circle(10,8,6,'#fff4bf');
      c.globalCompositeOperation='destination-out';circle(13,6,6,'#000');c.globalCompositeOperation='source-over';
      dot(17,7,'#fff',1,3);dot(16,8,'#fff',3,1);
    }else{
      for(let i=0;i<8;i++)for(let j=7.5;j<=9;j+=.5)dot(9+Math.cos(i*Math.PI/4)*j,9+Math.sin(i*Math.PI/4)*j,'#ffcd46',2,2);
      circle(10,10,5,'#ff9829');circle(9,9,5,'#ffcc34');circle(9,8,4,'#ffea64');dot(6,7,'#fffba5',3,2);
    }
    if(w.weather!=='Clear'){
      circle(8,11,4,'#dceafa');circle(14,10,5,'#eff7ff');dot(4,13,'#9ec3e1',15,3);
      if(Glenmoss.wet(w))for(let i=6;i<19;i+=4)dot(i,17,w.weather==='Snow'?'#ffffff':'#5cc9f8',w.weather==='Snow'?2:1,3);
      if(w.weather==='Wind'||w.weather==='Mist')dot(1,17,'#fff',12,1);
    }
  }
  function saved(k,f){
    try{
      // Leave the old keys untouched as a backup. A newer save always wins.
      const current=localStorage.getItem('glenmoss.'+k);
      if(current!==null)return JSON.parse(current)??f;
      const legacy=JSON.parse(localStorage.getItem('mossvale.'+k));
      if(legacy!==null&&k==='settings')store(k,legacy);
      return legacy??f;
    }catch(err){
      if(k==='world'&&err instanceof SyntaxError)throw err;
      return f;
    }
  }
  function store(k,v){try{localStorage.setItem('glenmoss.'+k,JSON.stringify(v));return true}catch{return false}}
  const connected=!!document.body.dataset.connected;
  let popout=null,reloading=false,recovering=false;
  function localWorld(fallback){
    try{
      const data=saved('world',null);
      if(data===null)return fallback??Glenmoss.create();
      if(data.version===1)store('world.v1',data);
      const loaded=Glenmoss.restore(data);
      store('world',loaded);
      return loaded;
    }catch(err){
      // Leave the unreadable save and the previous backup available for recovery.
      console.error('Could not open the saved world',err);
      recovering=true;
      $('#loadWarning').hidden=$('#options').hidden=false;
      $('#settings').setAttribute('aria-expanded','true');
      $('#exportWorld').disabled=true;
      $('#pop').hidden=true;
      const temporary=fallback??Glenmoss.create();
      temporary.paused=true;
      return temporary;
    }
  }
  // The placeholder before the first server snapshot must also omit founders.
  let w=connected?Glenmoss.create(undefined,{visitorsOnly:document.body.hasAttribute('data-visitors-only')}):localWorld();
  const viewSettings=saved('settings',{});
  let zoom=GlenmossBackup.validZoom(viewSettings.zoom)?viewSettings.zoom:1;
  let cam=0,target=0,roamClock=0,trackingStorm=null,following=null,drag=null,tab='Events',t=0,noticeTimer,dirty=true;
  let pos=new Map(),lastJournal=-100,displayStamp='',requestId=0,fraction=0,ready=!connected,hasError=false;
  let syncTimer,visitorPlayback=false,syncInterval=4000;
  const drawnX=a=>Paint.actorX(a,pos.get(a.id));
  const drawnY=a=>a.depth?Math.round(pos.get(a.id)?.depth??a.depth):Paint.pose(a,t,pos.get(a.id));
  let serverEpoch=0;
  const observe=()=>w.actors.find(a=>a.id===following);
  const people=()=>w.actors.filter(a=>a.group==='person');
  const {valleyWidth}=Glenmoss;
  const bounds=x=>clamp(x,(viewWidth-valleyWidth)/2,(valleyWidth-viewWidth)/2);
  let fitZoom=0,viewWidth=world.width,viewHeight=world.height,renderScale=1,roamVelocity=0;
  const fitted=()=>viewWidth===valleyWidth;
  let baseline=0,verticalPan=0,atMine=false,beforeMine=1;
  let cameraReady=false;
  const sx=x=>((x-cam)/viewWidth+.5)*innerWidth,sy=y=>(baseline+y)*innerHeight/viewHeight;
  function desiredBaseline(){
    const h=viewHeight;
    if(fitted()){
      // Leave space below the deepest tunnel for the viewing controls.
      return Math.min(h*.69,Math.max(h*.37,h-135-(h/innerHeight)*85));
    }
    if(atMine)return Math.min(h*.42,h*.69-w.mine.depth);
    const depth=observe()?.depth||0;
    return Math.min(h*.741-verticalPan,h*.72-depth+(depth?0:h*.03));
  }
  function mineMode(on){
    atMine=on;verticalPan=0;
  }
  function viewMine(toggle=false){
    stopFollowing();closePanels();
    if(atMine&&toggle){zoom=beforeMine;target=0;mineMode(false)}
    else {
      if(!atMine)beforeMine=zoom;
      zoom=1;target=Glenmoss.pitX;mineMode(true);
    }
    resize();
  }
  function saveCamera(){
    if(!cameraReady||popout||reloading||recovering)return;
    // Keep the visible center and depth in world units, independent of the
    // display's pixel density. A temporary mine view has its own magnification.
    const c={x:cam,pan:fitted()?0:Math.max(0,viewHeight*.741-baseline)};
    if(atMine)c.mineZoom=zoom;
    const actor=observe();
    if(actor){c.following=actor.id;c.kind=actor.kind}
    if($('#roam').checked){
      c.target=target;c.clock=Math.max(0,roamClock);c.index=roamIndex;
      c.velocity=roamVelocity;
    }
    // Dragging away from the shaft turns the current scale into a manual
    // view. Keep the old zoom for B only while the mine is still selected.
    const scale=atMine?beforeMine:fitted()?viewSettings.zoom:zoom;
    if(viewSettings.zoom===scale&&JSON.stringify(viewSettings.camera)===JSON.stringify(c))return;
    viewSettings.zoom=scale;
    viewSettings.camera=c;
    store('settings',viewSettings);
  }
  function restoreCamera(){
    // Wait for the first server snapshot before resolving a followed actor.
    if(cameraReady||!ready)return;
    cameraReady=true;
    const c=GlenmossBackup.camera(viewSettings.camera);
    if(!c)return;
    const actor=w.actors.find(a=>a.id===c.following&&a.kind===c.kind);
    if(c.mineZoom){
      beforeMine=zoom;zoom=c.mineZoom;mineMode(true);
    }else if(actor)follow(actor);
    else verticalPan=c.pan;
    resize();
    cam=target=bounds(c.x);
    if($('#roam').checked&&c.target!==undefined){
      target=bounds(c.target);roamClock=c.clock;roamIndex=c.index;
      roamVelocity=c.velocity??0;
    }
  }
  const toWorld=x=>cam+(x/innerWidth-.5)*viewWidth;
  function note(msg,delay=2450){
    if($('#hud').hidden)return;
    $('#notice').replaceChildren(msg);$('#notice').hidden=false;
    clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>$('#notice').hidden=true,delay);
  }
  function persist(){
    if(!connected&&!popout&&!reloading&&!recovering&&!store('world',w)&&!hasError){note('Browser storage unavailable. This session will not be saved.');hasError=true}
  }
  const scoreboard=$('#scoreboard'),scores=$('#scores');
  $('#toggleScores').onclick=e=>{
    const folded=scoreboard.classList.toggle('folded');
    e.currentTarget.setAttribute('aria-expanded',String(!folded));
  };
  function visitorRow({id,kind}){
    const row=scores.insertRow(),name=document.createElement('th'),button=document.createElement('button');
    row.dataset.id=id;name.scope='row';
    button.textContent=kind;button.title='Follow '+kind;
    button.onclick=()=>{
      const visitor=w.actors.find(a=>a.id===id&&a.agent);
      if(visitor)follow(visitor);
    };
    const line=document.createElement('div');
    line.className='visitor';
    line.append(button);name.append(line);row.append(name);
    for(let i=0;i<4;i++)row.insertCell();
    row.insertCell().innerHTML='<span></span>'+icon('trend');
    row.insertCell().innerHTML=icon('wifiOff')+'<span></span>';
    return row;
  }
  function sameProgress(a,b){
    return a?.progressRequested===b?.progressRequested&&a?.clientWaiting===b?.clientWaiting&&a?.waitReason===b?.waitReason;
  }
  function showProgress(line,order){
    if(sameProgress(line.order,order))return;
    line.order=order;
    line.querySelector('.progressToken')?.remove();
    if(order?.progressRequested!==undefined)line.prepend(progressIcon(order,'scoreboard'));
  }
  function showEfficiency(cell,percent,trend){
    const text=percent+'%';
    if(cell.textContent===text&&cell.dataset.trend===trend)return;
    cell.firstElementChild.textContent=text;
    cell.dataset.trend=trend;
    cell.setAttribute('aria-label',trend?text+', '+trend:text);
  }
  function showMealMeter(cell,a){
    if(cell.mealAverage===a.mealHungerAvg&&cell.title)return;
    cell.mealAverage=a.mealHungerAvg;
    const {average,text}=GlenmossFrames.mealMeter(a);
    cell.style.setProperty('--average',average+'%');
    cell.title=text;
  }
  function showVisitTime(cell,minutes,seconds){
    const disconnected=seconds!==undefined;
    const text=disconnected?seconds+'s':minutes+'m';
    const hint=disconnected?'Disconnected · '+minutes+'m since login. The countdown shows real seconds left to reconnect.':'';
    if(cell.textContent===text&&cell.title===hint)return;
    cell.lastElementChild.textContent=text;
    cell.classList.toggle('disconnected',disconnected);
    if(disconnected){
      if(cell.title!==hint)cell.title=hint;
      cell.setAttribute('aria-label','Disconnected. '+seconds+(seconds===1?' second':' seconds')+' left to reconnect.');
    }else{
      cell.removeAttribute('title');
      cell.removeAttribute('aria-label');
    }
  }
  // Update on server snapshots only. Keep the same buttons while values
  // change so a visitor can still be selected with the mouse or keyboard.
  function updateScores(fresh,guests){
    if(!guests.length&&scoreboard.hidden)return;
    if(scores.rows.length!==guests.length||guests.some((a,i)=>+scores.rows[i].dataset.id!==a.id)){
      scores.replaceChildren();
      guests.forEach(visitorRow);
      scoreboard.hidden=!guests.length;
      $('#hud').classList.toggle('visiting',!scoreboard.hidden);
    }
    guests.forEach((a,i)=>{
      const {health,hunger,exhaustion,efficiency,trend,minutes}=GlenmossFrames.visitorScore(fresh,a);
      const cells=scores.rows[i].cells;
      showProgress(cells[0].firstElementChild,a.order);
      const values=[a.age,health,hunger+'%',exhaustion+'%'];
      values.forEach((value,j)=>{
        if(cells[j+1].textContent!==String(value))cells[j+1].textContent=value;
      });
      cells[2].classList.toggle('urgent',health<=3);
      cells[3].classList.toggle('urgent',hunger>=80);
      cells[4].classList.toggle('urgent',exhaustion>=80);
      showMealMeter(cells[3],a);
      showEfficiency(cells[5],efficiency,trend);
      showVisitTime(cells[6],minutes,a.reconnectSeconds);
    });
  }
  // Permissions belong to this connection, never to a save or a device
  // preference. Start connected viewers locked until the first snapshot.
  let readOnly=false;
  function setReadOnly(value){
    if(value===readOnly)return;
    readOnly=value;
    if(value)closeZones();
    $('#watchOnly').hidden=$('#accessHint').hidden=!value;
    for(const control of $$('[data-rate],.calendar input,.calendar button'))control.disabled=value;
    displayStamp=seasonStamp='';
  }
  async function sync(command){
    if(command&&readOnly)return;
    clearTimeout(syncTimer);
    const id=++requestId;
    const started=performance.now();
    try{
      const url='/world'+(command?'?'+new URLSearchParams(command):'');
      const response=await fetch(url,command?{method:'POST',headers:{'X-Glenmoss':'watch'}}:{cache:'no-store'});
      if(id!==requestId)return;
      if(command&&response.status===403){
        // A restart or network change may have revoked control mid-click.
        setReadOnly(true);
        return sync();
      }
      if(command&&response.status===429){
        note('Too many setting changes. Try again shortly.',3500);
        return sync();
      }
      if(response.status===400&&(command?.clockMode||command?.timeZone)){
        clockLock.checked=!!w.localClock;
        note('The server couldn’t use this time zone.',4200);
        return;
      }
      if(!response.ok)throw new Error('Connection error');
      const fresh=await response.json();
      if(id!==requestId)return;
      // A tab may outlive the server process that served its simulation code.
      const version=response.headers.get('X-Glenmoss-Version');
      if(version&&$('#version').textContent!=='Glenmoss v'+version){
        saveCamera();reloading=true;location.reload();return;
      }
      setReadOnly(response.headers.get('X-Glenmoss-Access')!=='control');
      // A server snapshot can cross a strike between frames. Recover only a
      // short gap during normal playback, never a backlog from a hidden tab.
      const gap=fresh.tick-w.tick;
      if(audio&&!muted&&ready&&!document.hidden&&!command&&!w.paused&&!fresh.paused&&
         fresh.speed===w.speed&&gap>0&&gap*Glenmoss.step/w.speed<=.2){
        while(!w.paused&&w.tick+1<fresh.tick){
          Glenmoss.tick(w);
          audio.step(w,cam,viewWidth,(fresh.tick-w.tick)*Glenmoss.step/w.speed);
        }
        audio.step(fresh,cam,viewWidth);
      }
      if(fresh.localClock)serverEpoch=fresh.localClock.utc*1000-performance.now();
      // MCP tools can change visitors while the simulation clock is paused.
      const guests=fresh.actors.filter(a=>a.agent);
      updateScores(fresh,guests);
      // Only Node sees external orders. While visitors are here, animate
      // confirmed states instead of running a second decision loop in the tab.
      visitorPlayback=guests.length>0;
      syncInterval=visitorPlayback?(fresh.paused?250:Math.max(50,100/fresh.speed)):
        response.headers.has('X-Glenmoss-MCP')?500:4000;
      const joined=guests.filter(a=>!w.actors.some(p=>p.agent&&p.id===a.id));
      if(fresh.autoPaused&&(!ready||!w.autoPaused))note('Paused · Waiting for an MCP visitor',4500);
      if(ready&&joined.length){
        const who=joined.length===1?joined[0].kind:joined.length+' AI villagers';
        note(who+' joined · Select a name to follow',4500);
      }
      const conflict=fresh.events.slice(0,Math.max(0,fresh.eventSerial-(w.eventSerial||0))).find(e=>e.conflict);
      if(ready&&conflict)note(conflict.msg,4200);
      if(joined.length||conflict||w.actors.some(p=>p.agent&&!guests.some(a=>a.id===p.id&&a.order?.duty===p.order?.duty&&
        a.action===p.action&&a.order?.reason===p.order?.reason&&a.speech===p.speech&&
        sameProgress(a.order,p.order))))
        lastJournal=-Infinity;
      w=fresh;ready=true;dirty=true;restoreCamera();
      if(command||!displayStamp||visitorPlayback&&gap!==0)fraction=0;
      if(hasError)note('Reconnected to Glenmoss');
      hasError=false;update();
    }catch{
      if(id!==requestId)return;
      if(!hasError)note('Waiting for the Glenmoss server…',4200);
      hasError=true;ready=false;syncInterval=1000;
    }finally{
      // Keep at most one background request outstanding. A control change
      // supersedes an older read, including its next scheduled poll.
      if(id===requestId&&!document.hidden&&!reloading)
        syncTimer=setTimeout(()=>sync(),Math.max(20,syncInterval-(performance.now()-started)));
    }
  }
  function change(settings){
    if(readOnly)return;
    Object.assign(w,settings);
    if('paused' in settings)Glenmoss.setPaused(w,settings.paused);
    update();dirty=true;
    if(connected)sync(settings);else persist();
  }
  const clockLock=$('#clockLock'),timeLock=$('#timeLock');
  for(const canvas of [$('#lockIcon'),$('#heldClock')])pixels(canvas,[
    '.....www.....','....wbbbw....','...wb...wb...','...wb...wb...',
    '...wb...wb...','..yyyyyyyyy..','.ywwwwwwwwwy.','.yyyyybyyyyg.',
    '.yyyybbbyyyg.','.yyyyybyyyyg.','.yyyyybyyyyg.','.yyyyyyyyyyg.','..ggggggggg..'
  ],{w:'#fff6da',b:'#7695b5',y:'#ffda72',g:'#d6923b'});
  timeLock.onchange=()=>{
    if(connected){sync({timeLock:timeLock.checked});return}
    Glenmoss.setTimeLock(w,timeLock.checked);
    dirty=true;update();persist();
  };
  pixels($('#clockIcon'),[
    '....yyyyy....','..yywwwwwyy..','.ywwwwbwwwwy.','.ywwwbwwwwwy.',
    'ywwwwbwwwwwwo','ywwwwwbwwwwwo','ywbwwwbbbbwbo','ywwwwwwwwwwwo',
    'ywwwwwwwwwwwo','.owwwwwwwwwo.','.owwwwbwwwwo.','..oowwwwwoo..','....ooooo....'
  ],{y:'#ffdb79',o:'#e49639',w:'#fff3c9',b:'#283753'});
  clockLock.onchange=()=>{
    const clockMode=clockLock.checked?'local':'cycle';
    if(connected){
      const timeZone=w.timeZone??deviceZone();
      sync(clockLock.checked?{clockMode,timeZone}:{clockMode});
      return;
    }
    Glenmoss.setClockMode(w,clockMode);
    dirty=true;update();persist();
  };
  const zoneButton=$('#timeZone'),zonePicker=$('#zonePicker'),zoneSearch=$('#zoneSearch'),zoneResults=$('#zoneResults');
  const deviceZone=()=>Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC';
  const city=id=>id.split('/').at(-1).replaceAll('_',' ');
  const zoneAliases={
    'America/New_York':'Eastern ET EST EDT','America/Chicago':'Central CT CST CDT',
    'America/Denver':'Mountain MT MST MDT','America/Los_Angeles':'Pacific PT PST PDT',
    'Asia/Calcutta':'Kolkata India IST','Asia/Kolkata':'Calcutta India IST','Asia/Katmandu':'Kathmandu Nepal',
    'Europe/Kiev':'Kyiv','Asia/Rangoon':'Yangon','UTC':'GMT'
  };
  function offsetLabel(id,now){
    const parts=new Intl.DateTimeFormat('en-US',{timeZone:id,timeZoneName:'longOffset'}).formatToParts(now);
    const label=parts.find(p=>p.type==='timeZoneName').value;
    return label==='GMT'?'UTC+00:00':label.replace('GMT','UTC');
  }
  // Format visible offsets on demand so opening the picker doesn't have
  // to construct hundreds of Intl formatters on the animation thread.
  let zoneDirectory=[],zoneTime;
  const offsets=new Map();
  function pickerOffset(id){
    if(!offsets.has(id))offsets.set(id,offsetLabel(id,zoneTime));
    return offsets.get(id);
  }
  const visibleZones=new IntersectionObserver(entries=>{
    for(const {target,isIntersecting} of entries)if(isIntersecting){
      target.textContent=pickerOffset(target.dataset.id);
      visibleZones.unobserve(target);
    }
  },{root:zoneResults,rootMargin:'48px'});
  function zoneEntry(id,zone=id){
    const auto=id==='auto',name=auto?'Device time':city(id);
    const region=auto?zone.replaceAll('_',' '):id==='UTC'?'Coordinated Universal Time':id.split('/').slice(0,-1).join(' / ').replaceAll('_',' ');
    const aliases=(zoneAliases[id]||'').toLowerCase().split(' ');
    const search=auto?'automatic device time':[id,id.replaceAll('_',' '),zoneAliases[id],region].join(' ').toLowerCase();
    return {id,zone,name,region,aliases,search};
  }
  function openZones(){
    const device=deviceZone();
    zoneTime=w.localClock&&!w.timeLock?new Date(w.localClock.utc*1000):new Date();
    offsets.clear();
    const regions=Intl.supportedValuesOf?.('timeZone')||[
      ...Object.keys(zoneAliases),'Europe/London','Europe/Berlin','America/Toronto','America/Phoenix',
      'America/Anchorage','Pacific/Honolulu','Asia/Tokyo','Australia/Sydney','Pacific/Auckland'
    ];
    const ids=[...new Set([device,w.timeZone,...regions])].filter(id=>id&&id!=='UTC');
    ids.sort((a,b)=>city(a).localeCompare(city(b)));
    zoneDirectory=[zoneEntry('auto',device),zoneEntry('UTC'),...ids.map(id=>zoneEntry(id))];
    zoneSearch.value='';
    zonePicker.hidden=false;zoneButton.setAttribute('aria-expanded','true');
    filterZones();zoneSearch.focus();
  }
  function closeZones(){
    zonePicker.hidden=true;zoneButton.setAttribute('aria-expanded','false');
    visibleZones.disconnect();zoneResults.replaceChildren();
  }
  function chooseZone(timeZone){
    closeZones();zoneButton.focus();
    if(connected){
      sync(timeZone==='auto'?{timeZone,deviceZone:deviceZone()}:{timeZone});
      return;
    }
    Glenmoss.setTimeZone(w,timeZone==='auto'?null:timeZone);
    dirty=true;update();persist();
  }
  function filterZones(){
    const query=zoneSearch.value.trim().toLowerCase(),exact=[],matches=[];
    const delta=query.match(/^(?:utc|gmt)?\s*([+−-])(\d{1,2})(?::?(\d{2}))?$/);
    const wanted=delta&&'UTC'+(delta[1]==='+'?'+':'-')+delta[2].padStart(2,'0')+':'+(delta[3]||'00');
    for(const z of zoneDirectory){
      if(wanted){
        if(z.id!=='auto'&&pickerOffset(z.zone)===wanted)matches.push(z);
      }else if(query&&(z.name.toLowerCase()===query||z.aliases.includes(query)))exact.push(z);
      else if(z.search.includes(query))matches.push(z);
    }
    // Older browsers may accept an IANA name without listing it.
    if(!exact.length&&!matches.length&&query.includes('/')){
      try{exact.push(zoneEntry(new Intl.DateTimeFormat('en-US',{timeZone:query}).resolvedOptions().timeZone))}
      catch{ /* Incomplete or unknown region. */ }
    }
    visibleZones.disconnect();zoneResults.replaceChildren();
    for(const z of [...exact,...matches]){
      const b=document.createElement('button'),name=document.createElement('span');
      const region=document.createElement('small'),offset=document.createElement('span');
      name.textContent=z.name;region.textContent=z.region;name.append(region);
      offset.className='offset';offset.dataset.id=z.zone;
      b.append(name,offset);b.dataset.zone=z.id;
      b.setAttribute('aria-pressed',String(z.id===(w.timeZone??'auto')));
      b.tabIndex=zoneResults.childElementCount?-1:0;
      b.onclick=()=>chooseZone(z.id);
      zoneResults.append(b);
      visibleZones.observe(offset);
    }
    if(!zoneResults.childElementCount)zoneResults.textContent='No matches. Try a nearby city.';
    zoneResults.scrollTop=0;
  }
  zoneButton.onclick=()=>zonePicker.hidden?openZones():closeZones();
  zoneSearch.oninput=filterZones;
  zonePicker.onkeydown=e=>{
    const search=e.target===zoneSearch;
    if(e.key==='Escape'){closeZones();zoneButton.focus()}
    else if(e.key==='Enter'&&search)zoneResults.firstElementChild?.click();
    else if(e.key==='ArrowDown')(search?zoneResults.firstElementChild:e.target.nextElementSibling)?.focus();
    else if(e.key==='ArrowUp'&&!search)(e.target.previousElementSibling||zoneSearch).focus();
    else return;
    e.preventDefault();
  };
  const seasonArt={
    Spring:['Mar–May','Sep–Nov',[
      '.....ppp.....','..pp.pwwp.pp.','..pwpwwwwppw.','..ppwywywppp.','...wwyyyww...',
      '..ppwyywwpp..','..pwwpwpwwp..','..ppp.g.ppp..','......g...gg.',
      '.ggg..g.ggg..','..ggggggg....','....ggg......','......g......']],
    Summer:['Jun–Aug','Dec–Feb',[
      '......y......','..y...y...y..','...y.....y...','....oyyyo....','...oywwwyo...',
      '...ywwyyyo...','yy.ywyyyyo.yy','...yyyyyyo...','...oyyyyoo...',
      '....ooooo....','...y.....y...','..y...y...y..','......y......']],
    Autumn:['Sep–Nov','Mar–May',[
      '......y......','.....yyo.....','.....yoo.....','..y.yyooy.y..','..yoyooyoyo..',
      '.yyooorrooo..','..yooorooooy.','yoorooroooor.','.yooooroorr..',
      '...orrorr....','..rr..o.rr...','......o......','......o......']],
    Winter:['Dec–Feb','Jun–Aug',[
      '......b......','....b.w.b....','..b..bwb..b..','...w..w..w...','..b.b.w.b.b..',
      '..b.bwwwb.b..','bwwwwwwwwwwwb','..b.bwwwb.b..','..b.b.w.b.b..',
      '...w..w..w...','..b..bwb..b..','....b.w.b....','......b......']]
  };
  const seasonLock=$('#seasonLock'),hemispheres=$$('[data-hemisphere]');
  let seasonStamp='';
  function seasonControls(){
    const current=Glenmoss.season(w),side=w.hemisphere||'north',locked=!!w.realSeason;
    const key=current+side+locked;
    if(seasonStamp===key)return;
    seasonStamp=key;
    seasonLock.checked=locked;
    $('#hemisphere').hidden=!locked;
    for(const button of hemispheres)button.setAttribute('aria-pressed',String(button.dataset.hemisphere===side));
    const [north,south,art]=seasonArt[current];
    $('#seasonStatus').textContent=current+' · '+(locked?(side==='north'?north:south):'3-day cycle');
    pixels($('#seasonIcon'),art,{b:'#82d3ff',w:'#fffbe6',g:'#95d750',y:'#ffdf62',o:'#ff9236',r:'#e54c24',p:'#ff93c2'});
    if(!$('#diary').hidden)journal();
  }
  function chooseSeasonMode(mode){
    if(connected){sync({seasonMode:mode});return}
    Glenmoss.setSeasonMode(w,mode);
    dirty=true;update();persist();
  }
  seasonLock.onchange=()=>chooseSeasonMode(seasonLock.checked?(w.hemisphere||'north'):'cycle');
  for(const button of hemispheres)button.onclick=()=>chooseSeasonMode(button.dataset.hemisphere);
  function checkCalendar(){
    if(popout||!ready)return;
    // Interpolate shared snapshots from the server's clock. A viewer's own
    // clock or time zone must never move the shared valley between polls.
    const moved=w.localClock&&Glenmoss.refreshClock(w,connected?new Date(serverEpoch+performance.now()):new Date());
    const changed=!connected&&Glenmoss.refreshSeason(w);
    if(moved||changed){dirty=true;update()}
    if(changed)persist();
  }
  if(!connected){
    const file=$('#backupFile'),undo=$('#undoImport');
    $('#transfer').hidden=false;
    undo.hidden=!saved('previous',null);
    $('#exportWorld').onclick=()=>{
      saveCamera();
      const text=GlenmossBackup.write(w,viewSettings);
      const link=document.createElement('a');
      link.href=URL.createObjectURL(new Blob([text],{type:'application/json'}));
      link.download='Glenmoss-Day-'+Glenmoss.day(w)+'.json';
      document.body.append(link);link.click();link.remove();
      setTimeout(()=>URL.revokeObjectURL(link.href),60000);
      note('Day '+Glenmoss.day(w)+' · Check your downloads for the world backup.');
    };
    function restoreBackup(text){
      const backup=GlenmossBackup.read(text,Glenmoss);
      const day=Glenmoss.day(backup.world);
      const message=recovering?'This will replace the unreadable save.':'Your current world will be kept as the previous world.';
      if(!confirm('Load Day '+day+' and its settings in this browser? '+message))return;
      saveCamera();
      try{
        if(!recovering)localStorage.setItem('glenmoss.previous',GlenmossBackup.write(w,viewSettings));
        const original=localStorage.getItem('glenmoss.world');
        localStorage.setItem('glenmoss.world',JSON.stringify(backup.world));
        try{localStorage.setItem('glenmoss.settings',JSON.stringify(backup.settings))}
        catch(err){
          if(original===null)localStorage.removeItem('glenmoss.world');
          else localStorage.setItem('glenmoss.world',original);
          throw err;
        }
      }catch{
        note('Unable to save. Check available browser storage.',5000);
        return;
      }
      // pagehide and visibilitychange must not save the outgoing valley over the import.
      reloading=true;
      location.reload();
    }
    $('#importWorld').onclick=()=>file.click();
    file.onchange=async()=>{
      const selected=file.files[0];file.value='';
      if(!selected)return;
      if(selected.size>GlenmossBackup.maxBytes)return note('That file is too large for a world backup.');
      try{restoreBackup(await selected.text())}
      catch{note('Couldn’t read this backup. Choose a Glenmoss JSON file.',5000)}
    };
    undo.onclick=()=>{
      try{restoreBackup(localStorage.getItem('glenmoss.previous'))}
      catch{note('The previous world is unavailable.')}
    };
  }
  for(let id of ['roam','labels','flash']){
    const b=$('#'+id);
    b.checked=viewSettings[id]??(id==='flash'&&!matchMedia('(prefers-reduced-motion: reduce)').matches);
    b.onchange=()=>{
      viewSettings[id]=b.checked;store('settings',viewSettings);dirty=true;
      if(id==='roam'){
        roamVelocity=0;
        if(b.checked){stopFollowing(false);roamClock=0}
        else target=cam;
        cameraResolution();
      }
    };
  }
  function manual(){
    trackingStorm=null;
    if($('#roam').checked){$('#roam').checked=false;$('#roam').onchange()}
  }
  function cameraResolution(){
    // Sample horizontal motion more finely only while roaming. Hit testing,
    // lighting and sound all use the original width in world units.
    renderScale=$('#roam').checked&&!fitted()?clamp(Math.ceil(innerWidth/viewWidth),1,4):1;
  }
  function resize(){
    invalidateNameSizes();
    // Zero represents automatic fit. Recompute it from the window, not a fixed percentage.
    const base=Math.min(valleyWidth,innerWidth/clamp(innerWidth/548,innerHeight/440,innerHeight/265));
    fitZoom=base/valleyWidth;
    if(zoom<=fitZoom)zoom=0;
    viewWidth=zoom?Math.round(base/zoom):valleyWidth;
    cameraResolution();
    viewHeight=Math.round(viewWidth*innerHeight/innerWidth);
    if(fitted())mineMode(false);
    verticalPan=clamp(verticalPan,0,viewHeight*.47+85);
    baseline=desiredBaseline();
    cam=bounds(cam);target=bounds(target);dirty=true;
    $('#percent').textContent=Math.round((zoom||fitZoom)*100)+'%';
    $('#minus').disabled=fitted();$('#plus').disabled=zoom>=2.25;
    $('#fit').setAttribute('aria-pressed',String(fitted()));
    $('#fit').title=fitted()?'Return to village (V)':'Fit the entire valley (V)';
    $('#fit').setAttribute('aria-label',$('#fit').title.slice(0,-4));
    world.classList.toggle('fitted',fitted());
  }
  function chooseZoom(value){
    zoom=value;
    resize();
    // Save only explicit zoom choices. Window resizing and a temporary trip
    // to the mine should leave the preferred zoom alone.
    viewSettings.zoom=zoom;
    store('settings',viewSettings);
  }
  function magnify(by,x=innerWidth/2){
    if((by<0&&fitted())||(by>0&&zoom>=2.25))return;
    const point=toWorld(x);
    chooseZoom(zoom?zoom+by:(Math.floor(fitZoom*4)+1)/4);
    if(!following)target=cam=bounds(cam+point-toWorld(x));
  }
  function fit(){
    if(fitted()){home();return}
    chooseZoom(0);
  }
  function stopFollowing(stopRoam=true){
    if(stopRoam)manual();
    trackingStorm=null;following=null;target=cam;$('#focus').hidden=true;dirty=true;
  }
  function home(){
    stopFollowing();mineMode(false);chooseZoom(1);target=0;
  }
  function identity(a){
    if(a.group==='monster')return a.kind+' · '+a.life+' HP';
    return a.role?a.kind+' · '+a.role+' · '+a.age:a.kind;
  }
  function familyDetail(p){
    if(p.agent){
      const {food,grain,wood,ore}=p.delivered;
      const loads=[food&&food+' food',grain&&grain+' wheat',wood&&wood+' timber',ore&&ore+' iron'].filter(Boolean);
      return p.action+(loads.length?'\nDelivered '+loads.join(' · '):'');
    }
    const mate=people().find(a=>a.id===p.spouse);
    const pair=w.family.match?.pair;
    const date=pair?.includes(p.id)&&people().find(a=>a.id!==p.id&&pair.includes(a.id));
    const notes=[];
    if(mate)notes.push('Married to '+mate.kind);
    else if(date)notes.push('Courting '+date.kind);
    else if(p.widowed)notes.push('Widowed · '+p.widowed);
    if(p.parents.length)notes.push('Parents · '+p.parents.map(q=>q.name).join(' & '));
    if(p.children.length)notes.push((p.children.length===1?'Child':'Children')+' · '+p.children.map(q=>q.name).join(' & '));
    if(!notes.length)notes.push(p.action);
    return notes.join('\n');
  }
  function follow(a){
    closePanels();manual();mineMode(false);
    following=a.id;target=bounds(drawnX(a));
    Paint.portrait($('#face'),a);
    $('#who').textContent=identity(a);
    $('#life').hidden=a.group!=='person';
    $('#focus').hidden=false;dirty=true;update();
  }
  function pointAt(x){
    stopFollowing();mineMode(false);target=bounds(x);closePanels();dirty=true;
  }
  function condition(h){
    const iron=h.ironPaid?' · Iron supplied':w.mine.ore<1?' · Needs iron':'';
    const percent=Glenmoss.cottagePercent(h)+'%';
    if(h.burnedAt!==undefined){
      if(h.health||h.repairTicks!==undefined)return 'Rebuilding · '+percent+iron;
      return (h.collapsed?'Destroyed':'Burned down')+(iron||' · Needs rebuilding');
    }
    if(h.build<10)return 'Under construction · '+percent+iron;
    const status=h.fire?'On fire':h.health<=5?'Unsafe':h.attackedAt===w.tick?'Under attack':h.scorch?'Scorched roof':h.tiles?'Missing shingles':'';
    return (status?status+' · ':'')+percent+' intact'+(!h.fire&&(h.health<86||h.scorch||h.tiles||h.ironPaid)?iron:'');
  }
  function tending(l){
    return people().find(p=>p.task?.job==='relight'&&p.task.id===l.id);
  }
  function lampStatus(l){
    if(l.lit)return 'Lit for '+Glenmoss.burnDuration(w,l);
    const p=tending(l);
    if(p)return p.kind+(p.task.work?' is relighting it':' is on the way');
    if(!Glenmoss.lampTime(w))return 'Out · Waiting for dusk';
    return Glenmoss.dark(w)?'Out · Waiting for a passerby':'Out · Needs relighting';
  }
  function mineReport(){
    const miners=w.actors.filter(a=>Glenmoss.tunnelIndex(a)!==undefined);
    if(!miners.length)return w.mine.delivered+' iron delivered · '+w.mine.used+' used on cottages';
    return miners.map(a=>(Glenmoss.tunnelIndex(a)===0?'East':'West')+' · '+a.kind+' · '+a.action).join('\n');
  }
  function graveDetail(g){
    const cause=g.cause==='mine collapse'?' · Mine collapse':g.cause&&g.cause!=='old age'?' · Died of '+g.cause:'';
    return 'Age '+g.age+' · Day '+(g.day??Glenmoss.day({tick:g.t}))+cause;
  }
  const eggCount=count=>count+(count===1?' egg':' eggs');
  function inspect(x,y) {
    let best=null,dist=19;
    for(const a of w.actors) {
      if(a.hidden||a.inside)continue;
      const deer=a.kind==='Deer'&&!a.resting&&!a.born;
      const height=a.group==='monster'?Paint.monsterHeights[a.kind]/2:a.group==='person'?(a.down||a.camping?5:11):deer?12:4;
      const d=Math.hypot(sx(drawnX(a))-x,sy(drawnY(a)-height)-y)*viewWidth/innerWidth;
      if(d<dist&&d<(a.group==='monster'?16:a.group==='person'||deer?13:9)){dist=d;best=a}
    }
    const wx=toWorld(x),wy=y/innerHeight*viewHeight-baseline,dy=Glenmoss.ground(wx)-wy;
    for(const l of Glenmoss.lanterns(w)){
      // A nearby animal's selection radius can overlap the glass.
      if(Math.abs(wx-l.x)<=5&&Math.abs(wy-l.y)<=6&&Math.hypot(wx-l.x,wy-l.y)<dist)
        return {title:l.name,text:lampStatus(l)};
    }
    if(best)return {title:identity(best),text:best.action,a:best};
    for(const n of w.nests)if(Math.abs(wx-n.x)<=9&&dy>=0&&dy<12){
      const worker=w.actors.find(p=>p.task?.id===n.id);
      return {title:'Hen nest',text:eggCount(n.eggs)+(worker?' · '+worker.kind+' collecting':' · 1 food per egg')};
    }
    for(const body of w.family.bodies)if(Math.abs(wx-body.x)<14&&dy>=-2&&dy<12)
      return {title:body.name,text:graveDetail(body)+' · Not yet found',grave:body.id};
    if((Math.abs(wx-Glenmoss.pitX)<14&&wy>=-22&&wy<=w.mine.depth+4)||
       w.mine.drives.some(d=>Math.abs(wy-d.level+12)<16&&Math.abs(wx-Glenmoss.pitX)<d.dug+14&&Math.sign(wx-Glenmoss.pitX)===Math.sign(d.offset))){
      return {title:'Iron mine',text:mineReport(),mine:true};
    }
    for(const h of w.houses){
      if((!h.build&&h.burnedAt===undefined)||Math.abs(wx-h.x)>30||dy<0||dy>(h.build?62:25))continue;
      return {title:'Cottage '+(h.style+1),text:condition(h),house:h,occupants:Glenmoss.cottageOccupants(w,h)};
    }
    for(const g of w.family.graves)if(Math.abs(wx-g.x)<7&&dy>=0&&dy<15)
      return {title:'In memory of '+g.name,text:g.role+' · '+graveDetail(g),grave:g.id};
    for(const c of w.crops)if(Math.abs(wx-c.x)<4&&dy>0&&dy<17)return {
      title:c.type+' plot',text:Glenmoss.season(w)==='Winter'?'Frozen until spring':
        Math.round(c.growth*100)+'% grown · '+Math.round(c.water*100)+'% moisture'};
    for(const b of w.trees)if(Math.abs(wx-b.x)<12&&dy>2&&dy<Math.max(8,b.size*75))return {title:b.type+' tree',text:b.fire?'On fire':b.burnedAt!==undefined?'Charred stump':b.size<1?Math.round(b.size*100)+'% grown':b.type==='Apple'?
      b.fruit+(b.fruit===1?' apple':' apples')+(b.windfall?' · 1 fallen':''):'Fully grown'};
    if(Math.abs(wx-220)<21&&dy>0&&dy<78)return {title:'East windmill',text:w.grain?'Grinding grain':'Waiting for wheat'};
    return null;
  }
  function cottageDetails({title,text,occupants}){
    const card=document.createElement('div'),heading=document.createElement('span'),list=document.createElement('dl');
    card.className='cottageDetails';
    heading.textContent=title;
    card.append(heading,' · '+text,list);
    for(const a of occupants){
      const name=document.createElement('dt'),activity=document.createElement('dd');
      name.textContent=a.kind;
      if(a.agent)name.className='visitor';
      activity.textContent=a.action;
      list.append(name,activity);
    }
    return card;
  }
  let hover=null;
  function tooltip(){
    const hint=$('#hint');
    // A reply or a new order can replace the icon under a stationary mouse.
    if(hover?.mark&&!hover.mark.isConnected)hover=null;
    if(!hover||drag||$('#hud').hidden){hint.hidden=true;return}
    const {x,y,mark}=hover;
    const item=mark?{title:'Why select_duty returned',text:mark.dataset.waitReason}:inspect(x,y);
    world.style.cursor=item?.a||item?.mine||item?.grave?'pointer':'';
    if(!item){hint.hidden=true;return}
    hint.classList.toggle('waitReason',!!mark);
    if(item.occupants?.length)hint.replaceChildren(cottageDetails(item));
    else{
      const heading=document.createElement('span');
      heading.textContent=item.title;
      hint.replaceChildren(heading,document.createElement('br'),String(item.text));
    }
    hint.hidden=false;
    const d=hint.offsetWidth/2,h=hint.offsetHeight;
    let center=x,bottom=y-22;
    if(item.house){
      // Keep both windows visible. A long list can sit beside the cottage.
      const door=item.house.x,ground=Glenmoss.ground(door);
      center=sx(door);
      bottom=sy(ground-76)-8;
      if(bottom<h+9){
        const side=center<innerWidth/2?1:-1;
        center=sx(door+side*40)+side*(d+8);
        bottom=sy(ground-32)+h/2;
      }
    }else if(mark&&scoreboard.contains(mark)){
      bottom=scoreboard.getBoundingClientRect().bottom+h+7;
    }else if(bottom<h+9&&y+h+22<=innerHeight-9)bottom=y+h+22;
    hint.style.left=clamp(center,d+9,innerWidth-d-9)+'px';
    hint.style.top=clamp(bottom,h+9,innerHeight-9)+'px';
  }
  const nameLayer=$('#names'),showNames=$('#labels'),tags=new Map();
  function progressIcon({progressRequested,clientWaiting,waitReason},place){
    const mark=document.createElement('i');
    mark.className='progressToken'+(progressRequested?' on':'')+(clientWaiting?' waiting':'');
    mark.innerHTML=icon(progressRequested?'timer':'timerOff');
    const label=(clientWaiting?'Client waiting':'In background')+(progressRequested?' · Progress token':' · No progress token');
    if(place==='journal')mark.append(label);
    if(clientWaiting||!waitReason){mark.title=label;return mark}
    mark.dataset.waitReason=waitReason;
    mark.setAttribute('aria-label',label+'. '+waitReason);
    mark.onpointerenter=e=>{
      hover={x:e.clientX,y:e.clientY,mark};
      tooltip();
    };
    mark.onpointerleave=e=>{
      if(hover?.mark!==mark)return;
      // A walker can leave the pointer in a fraction of a second. Keep a
      // deliberate hover readable until the mouse moves over the world.
      if(hover.hold&&e.relatedTarget===world)return;
      hover=null;tooltip();
    };
    if(place==='bubble'){
      mark.onpointermove=()=>{if(hover?.mark===mark)hover.hold=true};
      mark.onwheel=world.onwheel;mark.onpointerdown=world.onpointerdown;
    }
    return mark;
  }
  function captionLine(kind,text,label){
    const line=document.createElement('span');
    line.className=kind;
    line.innerHTML=icon(kind);
    if(label){
      const heading=document.createElement('strong');
      heading.textContent=label;line.append(heading);
    }
    line.append(text);
    return line;
  }
  function invalidateNameSizes(){
    for(const n of tags.values())n.h=0;
    dirty=true;
  }
  document.fonts?.addEventListener('loadingdone',invalidateNameSizes);
  function drawNames(dt){
    if($('#hud').hidden||!showNames.checked){
      if(tags.size){nameLayer.replaceChildren();tags.clear()}
      return;
    }
    const names=[];
    const blend=1-Math.exp(-dt*21);
    for(const a of w.actors){
      if(a.group!=='person'||a.hidden)continue;
      const caption=GlenmossFrames.visitorCaption(a);
      if(a.inside&&!caption)continue;
      const wx=drawnX(a),x=sx(wx);
      if(x<0||x>innerWidth)continue;
      let n=tags.get(a.id);
      if(!n){
        n={b:nameLayer.appendChild(document.createElement('div'))};
        tags.set(a.id,n);
      }
      const b=n.b,action=caption?caption.activity:a.action;
      if(n.label!==a.kind||n.action!==action||n.caption?.duty!==caption?.duty||n.caption?.speech!==caption?.speech||
         n.caption?.reason!==caption?.reason||!sameProgress(n.caption,caption)){
        n.label=a.kind;n.action=action;n.caption=caption;n.h=0;
        b.className=caption?'name visitor bubble':a.agent?'name visitor':'name';
        if(caption){
          const name=document.createElement('strong');
          name.textContent=a.kind;
          b.replaceChildren(name,' · '+caption.duty);
          if(caption.progressRequested!==undefined)b.append(progressIcon(caption,'bubble'));
          if(action&&action!==caption.duty){
            const activity=document.createElement('small');
            activity.textContent=action;b.append(activity);
          }
          if(caption.reason)b.append(captionLine('reason',caption.reason));
          if(caption.speech)b.append(captionLine('speech',caption.speech));
        }else b.textContent=a.kind+' · '+action;
      }
      // Follow the same interpolated walk and ladder as the sprite. Leave
      // the one-pixel stride bob on the character, out of the text.
      const floor=a.depth?pos.get(a.id).depth:Glenmoss.ground(wx);
      const y=floor-(a.inside?72:Paint.nameHeight(a));
      if(n.anchor===undefined||a.depth||w.paused||Math.abs(y-n.anchor)>30)n.anchor=y;
      else n.anchor=Math.min(y+1,n.anchor+(y-n.anchor)*blend);
      n.x=x;n.y=sy(n.anchor);
      names.push(n);
    }
    if(tags.size!==names.length)for(const [id,n] of tags){
      if(!names.includes(n)){n.b.remove();tags.delete(id)}
    }
    // Measure only when text, fonts or viewport changed. On an ordinary
    // frame the browser only needs to move the existing text layers.
    for(const n of names)if(!n.h){
      n.half=n.b.offsetWidth/2;n.h=n.b.offsetHeight;
    }
    GlenmossFrames.placeNames(names,innerWidth,w.paused?1:dt);
    for(const n of names){
      const {b,x,half,h,left,top}=n;
      if(n.caption)b.style.setProperty('--tail',clamp(x-left,16-half,half-16)+'px');
      b.style.transform='translate3d('+(left-half)+'px,'+(top-h)+'px,0)';
    }
  }
  function clock(hour){
    const minutes=Math.floor(hour*60+.00001),h=Math.floor(minutes/60);
    return (h%12||12)+':'+String(minutes%60).padStart(2,'0')+(h>=12?' PM':' AM');
  }
  function eventTime(e){
    const old={tick:e.t};
    return 'Day '+(e.day??Glenmoss.day(old))+' · '+clock(e.hour??Glenmoss.time(old));
  }
  function updateThreat(){
    const b=$('#threat');
    const fires=[...w.houses,...w.trees].filter(h=>h.fire),fire=fires[0];
    const patient=w.actors.reduce((p,a)=>a.down&&(!p||a.down<p.down)?a:p,null);
    const storm=w.tornadoWarning||w.tornado;
    const target=patient||fire||storm||w.funeral||w.actors.find(a=>a.raid&&!a.dead&&!a.retreat)||w.actors.find(a=>a.group==='monster'&&(a.prey||a.attacker)&&!a.dead&&!a.retreat);
    b.hidden=!target||following!==null||!$('#diary').hidden;
    if(b.hidden)return;
    let face=target,title,label;
    if(target===fire){
      face={group:'fire'};title='Show the fire';
      label=fire.type?fire.type+' tree on fire':'Cottage '+(fire.style+1)+' on fire';
      if(fires.length>1)label+=' · '+fires.length+' fires';
      else if(!fire.type)label+=' · '+Glenmoss.cottagePercent(fire)+'% intact';
    }else if(target===storm){
      face={group:'tornado'};title='Follow the tornado';
      label=w.tornadoWarning?'Tornado from the '+(storm.dir>0?'west':'east')+' in '+Glenmoss.tornadoCountdown(w)+'s':
        'Tornado moving '+(storm.dir>0?'east':'west');
    }else if(target===w.funeral){
      face={group:'grave'};title='Visit the graveside';
      label=(target.quiet?'Mourning ':'Gathering for ')+target.name;
    }else{
      title=patient?'Follow the fallen villager':'Follow the attacking monster';
      label=target.kind+' · '+target.action;
    }
    if(+b.dataset.target!==target.id){
      Paint.portrait($('#raider'),face);
      b.dataset.target=target.id;b.title=title;
    }
    if($('#danger').textContent!==label)$('#danger').textContent=label;
  }
  $('#threat').onclick=()=>{
    const id=+$('#threat').dataset.target;
    const storm=w.tornadoWarning||w.tornado;
    if(storm?.id===id){
      pointAt(Glenmoss.tornadoAt(storm,w.tick).x);
      trackingStorm=id;
      return;
    }
    if(w.funeral?.id===id){pointAt(w.funeral.x);return}
    const h=w.houses.find(h=>h.id===id)||w.trees.find(t=>t.id===id);
    if(h){pointAt(h.x);return}
    const a=w.actors.find(a=>a.id===id);
    if(a)follow(a);
  };
  $('#fireworkView').onclick=()=>{
    if(!w.festival)return;
    closePanels();home();target=bounds(w.festival.x);
  };
  function update(){
    mixAudio();updateThreat();seasonControls();
    $('#fireworkView').hidden=!w.festival||!$('#diary').hidden||!$('#options').hidden;
    if(w.festival){
      const label='Day '+w.festival.number+' fireworks';
      if($('#fireworkDay').textContent!==label)$('#fireworkDay').textContent=label;
    }
    const current=clock(Glenmoss.time(w)),zone=w.localClock?.zone;
    const locked=!!w.timeLock;
    const stamp=current+' '+Glenmoss.day(w)+Glenmoss.weatherName(w)+w.speed+w.paused+!!w.autoPaused+Glenmoss.season(w)+!!w.localClock+zone+w.timeZone+!!w.realSeason+locked+ready;
    if(stamp!==displayStamp){
      displayStamp=stamp;
      $('#day').textContent='Day '+Glenmoss.day(w);$('#time').textContent=current;weatherIcon();
      clockLock.checked=!!w.localClock;
      timeLock.checked=locked;
      $('#heldClock').hidden=!locked;
      $('#time').classList.toggle('locked',locked);
      $('#lockStatus').textContent=locked?'Held at '+current+' · Day '+Glenmoss.day(w):'Life and weather continue';
      $('#zoneControls').hidden=!w.localClock&&!w.realSeason;
      if($('#zoneControls').hidden)closeZones();
      $('#zoneName').textContent=w.timeZone?city(w.timeZone):'Automatic';
      zoneButton.title=w.timeZone||zone||'Device time';
      const source=w.timeZone&&w.localClock?offsetLabel(w.timeZone,new Date(w.localClock.utc*1000)):zone?city(zone):'Device clock';
      $('#clockStatus').textContent=locked?(w.localClock?'On unlock · '+(zone?city(zone):'Device clock'):'On unlock · Valley time'):
        w.localClock?current+' · '+source:'3m 36s per day at 1×';
      $('#time').title=locked?'Time locked':w.localClock?(zone||'Local time'):'Valley time';
      if(w.paused&&!$('#diary').hidden)journal();
      const pause=$('#pause');
      pause.disabled=readOnly||!!w.autoPaused;
      if(readOnly)$('#watchOnly').textContent=ready?'View only · '+(w.paused?'Paused':w.speed+'×'):'Connecting…';
      if(w.autoPaused)setButton(pause,'play','Paused until an MCP visitor logs in');
      else setButton(pause,w.paused?'play':'pause',w.paused?'Resume':'Pause','Space');
      $$('[data-rate]').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.rate===w.speed)));
    }
    if(following){
      const a=observe();
      if(!a){
        const grave=w.family.graves.find(g=>g.id===following);
        const body=w.family.bodies.find(g=>g.id===following);
        stopFollowing();
        if(body){target=bounds(body.x);note(body.name+' died at age '+body.age)}
        else if(grave?.cause==='mine collapse')viewMine();
        else if(grave){target=bounds(grave.x);note(grave.name+' died at age '+grave.age)}
        else note('Out of sight');
      }else{
        if($('#who').textContent!==identity(a)){
          $('#who').textContent=identity(a);Paint.portrait($('#face'),a);
        }
        $('#action').textContent=a.action;
      }
    }
    if(!$('#diary').hidden&&!$('#list').matches(':focus-within')&&Math.abs(w.tick-lastJournal)>=10*w.speed)journal();
  }

  let storyId=null,reportDay=null;
  function reportControl(list,label,value){
    const b=document.createElement('button');
    b.className='reportLink';b.textContent=label;
    b.onclick=()=>{reportDay=value;list.scrollTop=0;journal()};
    list.append(b);
  }
  function reportPage(list,row,title){
    reportControl(list,'Back to village',null);
    if(w.daily?.previous)reportControl(list,reportDay==='today'?'Previous day':'Today',reportDay==='today'?'previous':'today');
    const report=Glenmoss.dailySummary(w,reportDay==='previous')||Glenmoss.dailySummary(w);
    title('Day '+report.day+' · '+(report.day===Glenmoss.day(w)?'So far':'Final totals'));
    for(const r of report.villagers.sort((a,b)=>b.completedCycles-a.completedCycles)){
      const p=people().find(a=>a.id===r.id),goods=Object.entries(r.delivered).filter(([,n])=>n);
      const lines=[goods.length?'Delivered '+goods.map(([k,n])=>n+' '+k).join(' · '):'No deliveries',
        r.healthLost+' HP lost · '+r.midnightsSurvived+' midnight'+(r.midnightsSurvived===1?'':'s')+' survived'];
      const error=r.estimateErrorSeconds;
      if(error!==null)lines.push('Average finish · '+(error===0?'On time':Math.abs(error)+'s '+(error<0?'early':'late')));
      const name=r.name+(r.outcome?' ('+r.outcome+')':'');
      row(name+' · '+r.completedCycles+(r.completedCycles===1?' cycle':' cycles'),lines.join('\n'),
        p||(r.outcome==='died'?'memorial':'home'),p?()=>follow(p):null);
    }
  }
  function showStory(id){
    storyId=id;tab='History';
    for(const b of $$('[data-tab]'))b.setAttribute('aria-pressed',String(b.dataset.tab===tab));
    $('#list').scrollTop=0;
    if($('#diary').hidden)toggle('diary','journal');
    else journal();
  }
  function historyPage(list,row,title){
    const living=people(),graves=[...w.family.bodies,...w.family.graves],dead=[...graves,...w.family.archive];
    const p=living.find(a=>a.id===storyId),g=dead.find(a=>a.id===storyId);
    const subject=p||g;
    if(!subject&&storyId!=='chronicle'){
      row('Valley chronicle',w.family.chronicle[0]?.name||'Major village events','story',()=>showStory('chronicle'));
      title('Life stories');
      for(const a of living)row(identity(a),a.action,a,()=>showStory(a.id));
      if(dead.length){
        title('In memory');
        for(const a of dead)row(a.name+' · '+a.role,graveDetail(a),'memorial',()=>showStory(a.id));
      }
      return;
    }
    const back=document.createElement('button');
    back.className='back';back.textContent='‹  Back to history';back.onclick=()=>showStory(null);
    list.append(back);
    if(storyId==='chronicle'){
      title('Valley chronicle');
      if(!w.family.chronicle.length)row('A new volume','Major events will appear here as they happen.','story');
      for(const e of w.family.chronicle)row(e.name,eventTime(e)+'\n'+e.msg,e.icon,e.icon==='mine'?viewMine:()=>pointAt(e.x));
      return;
    }
    if(p)row(identity(p),familyDetail(p),p,()=>follow(p));
    else row(g.name+' · '+g.role,graveDetail(g),'memorial',graves.includes(g)?()=>pointAt(g.x):null);
    const data=subject.story;
    if(!data){row('Earlier life','This memorial predates the village records.','story');return}
    if(data.kills!==undefined){
      const stats=document.createElement('div');stats.className='totals';
      if(data.since)title('Totals since detailed records began');
      for(const [value,label,single] of [[data.kills,'monsters slain','monster slain'],[data.rescues,'lives saved','life saved'],
          [data.homes,'homes built','home built'],[data.repairs,'repairs','repair'],[data.iron,'iron hauled']]){
        if(!value&&stats.childElementCount>=2)continue;
        const item=document.createElement('span'),num=document.createElement('strong');
        num.textContent=value;item.append(num,value===1&&single?single:label);stats.append(item);
      }
      list.append(stats);
    }
    title('Life story');
    for(const e of data.entries)row(e.msg,eventTime(e),e.icon);
  }
  function journal(){
    lastJournal=w.tick;const list=$('#list'),scroll=list.scrollTop;
    list.replaceChildren();
    const title=s=>{const g=document.createElement('div');g.className='group';g.textContent=s;list.append(g)};
    const row=(name,detail,symbol,fn)=>{
      const b=document.createElement(fn?'button':'div');b.className='row';
      if(symbol?.agent)b.classList.add('visitor');
      if(fn)b.onclick=()=>fn();
      const art=document.createElement('div');art.className='symbol';
      if(typeof symbol==='string')art.innerHTML=icon(symbol);
      else {const c=document.createElement('canvas');c.width=c.height=32;Paint.portrait(c,symbol);art.append(c)}
      b.append(art);
      const body=document.createElement('div');body.textContent=name;
      const small=document.createElement('div');small.className='small';small.append(detail??'');body.append(small);
      b.append(body);
      if(fn){const end=document.createElement('div');end.className='link';end.innerHTML=icon('arrow');b.append(end)}
      list.append(b);
    };
    if(tab==='History'){
      historyPage(list,row,title);
    }else if(tab==='Events'){
      title(Glenmoss.season(w)+' · Day '+Glenmoss.day(w)+' · '+Glenmoss.weatherName(w));
      for(const e of w.events)row(e.msg,eventTime(e),e.icon,e.x===null?null:e.icon==='mine'?viewMine:()=>pointAt(e.x));
    }else if(tab==='Village'&&reportDay){
      reportPage(list,row,title);
    }else if(tab==='Village'){
      reportControl(list,'Daily report','today');
      const homes=w.houses.filter(h=>h.build===10);
      title(homes.length+(homes.length===1?' cottage':' cottages')+' · '+w.food+' food · '+w.wood+' timber · '+w.mine.ore+' iron · '+w.grain+' wheat');
      const guests=people().filter(a=>a.agent);
      if(w.visitorsOnly)title('MCP visitors only · '+guests.length+' of 6');
      if(w.visitorsOnly&&!guests.length)row('Waiting for visitors','Join through MCP with the login tool.','home');
      const activity=p=>{
        const detail=document.createDocumentFragment();
        detail.append(p.action);
        if(p.order?.progressRequested!==undefined)detail.append('\n',progressIcon(p.order,'journal'));
        if(p.order?.reason)detail.append('\n',captionLine('reason',' · '+p.order.reason,'Duty reason'));
        if(p.conflict)detail.append('\n'+Glenmoss.claimText(p.conflict));
        detail.append('\nRest '+GlenmossFrames.restPercent(p)+'% · Hunger '+Math.floor(p.hunger)+'%'+
          (p.ration?' · 1 ration':''));
        if(p.agent)detail.append('\n'+GlenmossFrames.mealMeter(p).text);
        if(p.speech)detail.append('\n',captionLine('speech',' “'+p.speech+'”','Says'));
        return detail;
      };
      if(guests.length){
        for(const p of guests)row(identity(p),activity(p),p,()=>follow(p));
        title('Village');
      }
      const lamps=Glenmoss.lanterns(w),out=lamps.filter(l=>!l.lit);
      row('Nighttime monster arrivals',Math.round(Glenmoss.monsterPressure(w)*100)+'% of the full village rate\nLit lanterns reduce arrivals by '+Glenmoss.lanternReduction(w)+'%','shield');
      row('Iron mine · '+w.mine.ore+' iron in stores',mineReport()+'\n1 iron per build, rebuild or repair','mine',viewMine);
      const fullest=w.nests.reduce((a,b)=>a.eggs>=b.eggs?a:b);
      const visiting=w.actors.find(a=>a.nesting);
      const focus=fullest.eggs?fullest:w.nests.find(n=>visiting?.nesting.id===n.id)||fullest;
      row('Hen nests · '+eggCount(w.nests.reduce((sum,n)=>sum+n.eggs,0)),
        'Each hen lays once a day · 1 food per egg delivered','egg',()=>pointAt(focus.x));
      if(w.funeral)row('Funeral for '+w.funeral.name,'Visit the graveside','memorial',()=>pointAt(w.funeral.x));
      for(const h of w.houses.filter(h=>h.build>0||h.burnedAt!==undefined)){
        const n=Glenmoss.cottageOccupants(w,h).length;
        row('Cottage '+(h.style+1),condition(h)+(h.build===10?' · '+n+' inside':'')+(h.armor?' · Reinforced':''),h.fire?'fire':'home',()=>pointAt(h.x));
      }
      for(const tree of w.trees.filter(t=>t.fire)){
        row(tree.type+' tree','On fire','fire',()=>pointAt(tree.x));
      }
      title('Lanterns · '+(lamps.length-out.length)+' of '+lamps.length+' lit');
      for(const l of out){
        const p=tending(l);
        row(l.name,lampStatus(l),'lantern',()=>p?follow(p):pointAt(l.x));
      }
      const residents=people().filter(p=>!p.agent);
      if(!w.visitorsOnly)title(residents.length+' villagers');
      for(const p of residents)row(identity(p),activity(p),p,()=>follow(p));
    }else if(tab==='Families'){
      const living=people().filter(p=>!p.agent).sort((a,b)=>a.generation-b.generation||b.age-a.age);
      let generation=0;
      for(const p of living){
        if(p.generation!==generation){generation=p.generation;title('Generation '+generation)}
        row(identity(p),familyDetail(p),p,()=>follow(p));
      }
      if(w.family.bodies.length){
        title('Not yet found');
        for(const g of w.family.bodies)
          row(g.name+' · '+g.role,graveDetail(g),'memorial',()=>pointAt(g.x));
      }
      if(w.family.graves.length){
        title('In memory');
        for(const g of w.family.graves)
          row(g.name+' · '+g.role,graveDetail(g),'memorial',()=>pointAt(g.x));
      }
      title('Family history');
      if(!w.family.history.length){
        if(w.visitorsOnly)row('MCP visitors only','Visitors can work here, but only permanent residents start families.','home');
        else row('A new beginning','Courtships, weddings and births will appear here.','heart');
      }
      for(const e of w.family.history)row(e.msg,eventTime(e),e.icon,e.x===null?null:()=>pointAt(e.x));
    }else{
      for(let group of ['monster','animal']){
        const all=w.actors.filter(a=>a.group===group);
        title(all.length+' '+group+(all.length===1?'':'s'));
        if(!all.length)row('All quiet','More creatures may arrive after dark.','sky');
        for(const kind of new Set(all.map(a=>a.kind))){
          const set=all.filter(a=>a.kind===kind).sort((a,b)=>Math.abs(a.x-cam)-Math.abs(b.x-cam));
          const a=set.find(p=>p.raid)||set.find(p=>!p.hidden)||set[0];
          row(kind+'  × '+set.length,a.action,a,()=>follow(a));
        }
      }
    }
    list.scrollTop=scroll;
  }
  function closePanels(){
    closeZones();
    for(const [id,b]of [['diary','journal'],['options','settings']]){
      $('#'+id).hidden=true;$('#'+b).setAttribute('aria-expanded','false');
    }
  }
  function toggle(id,b){
    const show=$('#'+id).hidden;closePanels();
    if(show){$('#'+id).hidden=false;$('#'+b).setAttribute('aria-expanded','true');if(id==='diary')journal()}
  }
  function setUIHidden(hidden){
    closePanels();
    $('#hud').hidden=hidden;
    $('#reveal').hidden=!hidden;
    world.classList.toggle('clean',hidden);
    world.style.cursor='';
    hover=null;tooltip();
    clearTimeout(noticeTimer);$('#notice').hidden=true;
    dirty=true;
  }
  async function screenMode(){
    try{
      if(document.fullscreenElement)await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    }catch{note('Full screen isn’t available in this browser.')}
  }
  document.onfullscreenchange=()=>setButton($('#full'),document.fullscreenElement?'shrink':'full',document.fullscreenElement?'Exit full screen':'Full screen','F');
  $('#journal').onclick=()=>toggle('diary','journal');
  $('#life').onclick=()=>showStory(following);
  $('#settings').onclick=()=>{toggle('options','settings');resetMeter()};
  $('#full').onclick=screenMode;$('#drop').onclick=()=>stopFollowing();
  $('#hideView').onclick=$('#hideUI').onclick=()=>setUIHidden(true);
  $('#reveal').onclick=()=>{setUIHidden(false);$('#hideView').focus()};
  if(window.name==='GlenmossWatch')$('#pop').hidden=true;
  $('#pop').onclick=()=>{
    saveCamera();persist();
    const child=window.open(location.href,'GlenmossWatch','popup,width=920,height=538,resizable=yes');
    if(child){
      child.focus();closePanels();
      if(!connected&&child!==window){
        popout=child;mixAudio();
        document.body.inert=true;
        note('Watching in the small window',86400000);
      }
    }
    else note('Allow pop-ups to open a watch window.');
  };
  $('#pause').onclick=()=>change({paused:!w.paused});
  $('#percent').onclick=home;$('#fit').onclick=fit;
  $('#plus').onclick=()=>magnify(.25);$('#minus').onclick=()=>magnify(-.25);
  $$('[data-close]').forEach(b=>b.onclick=closePanels);
  $$('[data-rate]').forEach(b=>b.onclick=()=>change({speed:+b.dataset.rate,paused:false}));
  $$('[data-tab]').forEach(b=>b.onclick=()=>{
    storyId=null;reportDay=null;tab=b.dataset.tab;$$('[data-tab]').forEach(a=>a.setAttribute('aria-pressed',String(a===b)));
    $('#list').scrollTop=0;journal();
  });
  world.onwheel=e=>{e.preventDefault();magnify(e.deltaY<0?.25:-.25,e.clientX)};
  world.onpointerdown=e=>{
    if(e.button!==0)return;
    drag={start:e.clientX,y:e.clientY,cam,base:baseline,moved:false,open:!$('#diary').hidden||!$('#options').hidden};
    world.setPointerCapture(e.pointerId);closePanels();hover=null;tooltip();
  };
  world.onpointermove=e=>{
    if(!drag){
      if(!$('#hud').hidden)hover={x:e.clientX,y:e.clientY};
      return;
    }
    const dx=e.clientX-drag.start;
    if(!drag.moved&&Math.hypot(dx,e.clientY-drag.y)>4){
      drag.moved=true;
      if(!fitted()){stopFollowing();mineMode(false);world.style.cursor='grabbing'}
    }
    if(fitted())return;
    if(drag.moved){
      target=cam=bounds(drag.cam-dx*viewWidth/innerWidth);
      verticalPan=clamp(viewHeight*.741-drag.base+(drag.y-e.clientY)*viewHeight/innerHeight,0,viewHeight*.47+85);
      baseline=desiredBaseline();dirty=true;
    }
  };
  world.onpointerup=e=>{
    if(drag&&!drag.moved&&!drag.open){
      if($('#hud').hidden)setUIHidden(false);
      else{
        const item=inspect(e.clientX,e.clientY);
        if(item?.a)follow(item.a);
        else if(item?.grave)showStory(item.grave);
        else if(item?.mine)viewMine();
        else if(item&&e.pointerType!=='mouse'){
          if(item.occupants?.length)note(cottageDetails(item),5000);
          else note(item.title+' · '+item.text);
        }
        else if(following)stopFollowing();
      }
    }
    drag=null;world.style.cursor='';
  };
  world.onpointerleave=()=>{hover=null;tooltip()};
  world.onpointercancel=()=>{drag=null};
  addEventListener('resize',resize);
  addEventListener('keydown',e=>{
    if(popout||e.altKey||e.ctrlKey||e.metaKey||zonePicker.contains(e.target))return;
    const k=e.key.toLowerCase();
    if(k==='h'){
      if(!e.repeat)setUIHidden(!$('#hud').hidden);
      return;
    }
    if(e.target.tagName==='INPUT'&&k!=='escape')return;
    if(k===' '&&e.target.tagName==='BUTTON'&&e.target.matches(':focus-visible')&&!e.target.closest('#playback'))return;
    if(k==='escape'){
      if($('#hud').hidden)setUIHidden(false);
      else if(!$('#diary').hidden||!$('#options').hidden)closePanels();
      else stopFollowing();
    }else if(k==='f')screenMode();
    else if(k==='m')toggleSound();
    else if(k==='0')home();
    else if(k==='v')fit();
    else if(k==='b')viewMine(true);
    else if(k==='j'){if($('#hud').hidden)setUIHidden(false);toggle('diary','journal')}
    else if(k===' '){e.preventDefault();if(!e.repeat)$('#pause').click()}
    else if(k==='+'||k==='=')magnify(.25);
    else if(k==='-')magnify(-.25);
    else if(k==='arrowleft'||k==='arrowright'){
      if(following)stopFollowing();manual();
      target=bounds(target+(k==='arrowleft'?-1:1)*viewWidth*.14);dirty=true;
    }
  });
  // Unlock audio from a gesture. A saved opt-in resumes on the next interaction.
  let audio=null,muted=true,soundHint;
  const master=$('#master');
  master.value=(viewSettings.master??1)*100;
  const sliders=[$('#volume'),$('#effects'),$('#waterfall'),$('#wildlife'),$('#footsteps')];
  const volumes=sliders.map(s=>{
    if(viewSettings[s.id]!==undefined)return viewSettings[s.id];
    const initial=Number(s.defaultValue)/100;
    // Older saves shared footsteps with actions. Respect quieter levels and mutes.
    if(s.id==='footsteps')return Math.min(initial,viewSettings.effects??initial);
    if(s.id==='waterfall'||s.id==='wildlife')return viewSettings.volume??initial;
    return initial;
  });
  const buffered=$('#buffered');
  buffered.checked=viewSettings.buffered??(/Firefox\//.test(navigator.userAgent)&&/Linux/.test(navigator.platform));
  buffered.onchange=()=>{
    viewSettings.buffered=buffered.checked;
    store('settings',viewSettings);
    if(audio){audio.setBuffered(buffered.checked);if(!muted)setSound(true)}
  };
  function mixAudio(){
    audio?.setVolumes(...volumes);
    audio?.active(!muted&&!document.hidden&&!popout&&!w.paused&&ready,master.valueAsNumber/100);
  }
  function resumeAudio(){
    // A blocked resume can stay pending indefinitely. Inspect the mixer itself
    // on the next gesture, even if the previous promise hasn't settled.
    audio.resume().catch(()=>{}); // A browser refusal doesn't change the saved opt-in.
    clearTimeout(soundHint);
    if(audio.needsResume())soundHint=setTimeout(()=>{
      if(!muted&&!document.hidden&&!popout&&!w.paused&&audio.needsResume())
        note('Tap the valley to resume sound.');
    },2500);
  }
  function setSound(on){
    if(on){
      try{
        audio??=createGlenmossAudio(()=>{
          buffered.checked=viewSettings.buffered=false;
          store('settings',viewSettings);
          note('Buffered playback unavailable. Using standard sound.');
        });
        audio.setBuffered(buffered.checked);
      }catch{note('Web Audio is unavailable in this browser');return}
      if(!volumes.some(Boolean)){
        // Restore just Action sounds and Wildlife when every slider is at zero.
        for(const i of [1,3])volumes[i]=Number(sliders[i].defaultValue)/100;
        saveVolumes();initSliders();
      }
    }
    muted=!on;viewSettings.sound=on;
    store('settings',viewSettings);mixAudio();
    if(on)resumeAudio();
    else clearTimeout(soundHint);
    setButton($('#sound'),muted?'mute':'sound',muted?'Turn sound on':'Mute','M');
    $('#sound').setAttribute('aria-pressed',String(on));
  }
  function toggleSound(){
    if(muted&&!master.valueAsNumber){note('Raise Master volume in Settings to hear the valley.');return}
    setSound(muted);
  }
  function initSliders(){
    sliders.forEach((s,i)=>s.value=volumes[i]*100);
  }
  function saveVolumes(){
    sliders.forEach((s,i)=>viewSettings[s.id]=volumes[i]);
  }
  initSliders();
  $('#sound').onclick=toggleSound;
  master.oninput=()=>{
    viewSettings.master=master.valueAsNumber/100;
    setSound(viewSettings.master>0&&volumes.some(Boolean));
  };
  sliders.forEach((s,i)=>s.oninput=()=>{
    volumes[i]=Number(s.value)/100;
    saveVolumes();
    setSound(master.valueAsNumber>0&&volumes.some(Boolean));
  });
  function audioGesture(e){
    if(!viewSettings.sound||document.hidden||popout||!master.valueAsNumber)return;
    // Leave the speaker and M to their own toggle handlers.
    if(e.composedPath().includes($('#sound'))||e.key?.toLowerCase()==='m'||e.repeat)return;
    if(muted)setSound(true);
    else if(audio.needsResume())resumeAudio();
  }
  // Touch can grant playback permission only when the finger lifts. A click
  // also covers mouse input and browsers that wait for the completed tap.
  document.addEventListener('touchend',audioGesture,{passive:true});
  document.addEventListener('click',audioGesture,true);
  document.addEventListener('keydown',audioGesture);
  const {rates,pace}=GlenmossFrames;
  const fpsSlider=$('#fpsLimit'),fpsStatus=$('#fpsStatus'),options=$('#options');
  let drawDue,meterStart,draws;
  function resetMeter(){
    meterStart=performance.now();draws=0;
    fpsStatus.textContent=w.paused?'Paused':'';
  }
  function frameLimit(rate){
    drawDue=pace(rate);
    const label=rate?rate+' FPS':'Uncapped';
    fpsSlider.setAttribute('aria-valuetext',label);
    $('#fpsValue').value=label;
    resetMeter();
  }
  fpsSlider.max=rates.length-1;
  fpsSlider.value=rates.indexOf(rates.includes(viewSettings.fpsLimit)?viewSettings.fpsLimit:60);
  frameLimit(rates[fpsSlider.valueAsNumber]);
  fpsSlider.oninput=()=>{
    viewSettings.fpsLimit=rates[fpsSlider.valueAsNumber];
    frameLimit(viewSettings.fpsLimit);
    store('settings',viewSettings);
  };
  let last=performance.now(),lastDraw=last,nextUI=last,roamIndex=0;
  function loop(now){
    requestAnimationFrame(loop);
    if(popout){
      if(!popout.closed)return;
      w=localWorld(w);
      popout=null;document.body.inert=false;
      dirty=true;last=lastDraw=now;$('#notice').hidden=true;update();
    }
    // A low drawing limit must never delay simulation ticks or their sounds.
    const elapsed=clamp((now-last)/1000,0,.3);last=now;
    if(ready&&!w.paused){
      fraction+=elapsed*w.speed;
      if(visitorPlayback)fraction=Math.min(fraction,syncInterval*w.speed/1000);
      else while(fraction>=.1){
        Glenmoss.tick(w);fraction-=.1;
        if(audio&&!muted)audio.step(w,cam,viewWidth,fraction/w.speed);
      }
      dirty=true;
    }
    if(!drawDue(now))return;
    const dt=clamp((now-lastDraw)/1000,0,.3);lastDraw=now;
    t=w.tick*.1+(w.paused?0:fraction);
    if(following&&observe())target=bounds(drawnX(observe()));
    else if(w.tornado&&w.tornado.id===trackingStorm)target=bounds(Glenmoss.tornadoAt(w.tornado,t/Glenmoss.step).x);
    else if(atMine){
      let left=Glenmoss.pitX,right=left;
      for(const a of w.actors)if(a.depth){left=Math.min(left,a.x);right=Math.max(right,a.x)}
      const reach=viewWidth*.38;
      target=bounds(right-left>reach*2?(left+right)/2:clamp(Glenmoss.pitX,right-reach,left+reach));
    }
    else if(ready&&$('#roam').checked&&!w.paused){
      roamClock-=dt;
      const raid=w.actors.find(a=>a.raid||a.retreat),fire=w.houses.find(h=>h.fire)||w.trees.find(t=>t.fire);
      if(w.festival){
        target=bounds(w.festival.x);roamClock=0;
      }else if(w.tornado){
        target=bounds(Glenmoss.tornadoAt(w.tornado,t/Glenmoss.step).x);roamClock=0;
      }else if(fire){
        target=bounds(fire.x);roamClock=0;
      }else if(w.funeral){
        target=bounds(w.funeral.x);roamClock=0;
      }else if(raid){
        target=bounds(raid.x*.75);roamClock=0;
      }else if(roamClock<=0){
        const spots=[-210,-424,-100,110,396,225,0];
        target=bounds(spots[roamIndex++%spots.length]);roamClock=18;
      }
    }
    if($('#roam').checked&&!following&&!atMine){
      if(ready&&!w.paused&&!drag){
        const next=glideCamera(cam,roamVelocity,target,viewWidth,dt,!!(w.festival||w.tornado));
        cam=bounds(next.x);
        roamVelocity=cam===next.x?next.velocity:0;
      }
    }else if(Math.abs(target-cam)>.035&&!drag){
      cam+=(target-cam)*(1-Math.exp(-dt*5.3));dirty=true;
    }
    const delta=desiredBaseline()-baseline;
    if(Math.abs(delta)>.02){
      baseline+=delta*(1-Math.exp(-dt*7));dirty=true;
    }
    if(dirty&&cameraReady){
      const interval=visitorPlayback?syncInterval*w.speed/1000:Glenmoss.step;
      const blend=w.paused?1:Math.min(1,fraction/interval);
      if(pos.size>120)pos.clear();
      for(const a of w.actors){
        const p=pos.get(a.id)??{};
        pos.set(a.id,GlenmossFrames.interpolate(p,a,w.tick,blend,visitorPlayback,w.houses));
      }
      // Resizing clears the canvas. Keep the previous frame intact through
      // skipped refreshes and apply only the last requested size at draw time.
      const width=viewWidth*renderScale;
      if(world.width!==width)world.width=width;
      if(world.height!==viewHeight)world.height=viewHeight;
      Paint.render(world,w,t,cam,pos,$('#flash').checked,baseline,renderScale);
      drawNames(dt);
      dirty=false;
      if(!options.hidden)draws++;
    }
    if(now>=nextUI){
      nextUI=now+80;
      update();tooltip();
      if(!options.hidden&&now-meterStart>=1000){
        fpsStatus.textContent=w.paused?'Paused':'Live '+Math.round(draws*1000/(now-meterStart))+' FPS';
        meterStart=now;draws=0;
      }
    }
    if(audio&&!muted&&ready&&!w.paused)audio.scene(w,cam,viewWidth);
  }
  setReadOnly(connected);
  resize();restoreCamera();update();
  // Save on refresh even when paused. Checkpoint moving views sparingly.
  setInterval(()=>{if(!document.hidden)saveCamera()},1000);
  addEventListener('pagehide',saveCamera);
  setInterval(checkCalendar,1000);
  if(connected)sync();
  else {
    setInterval(persist,5000);addEventListener('pagehide',persist);
  }
  addEventListener('visibilitychange',()=>{
    mixAudio();
    if(document.hidden){clearTimeout(syncTimer);saveCamera();persist()}else if(connected)sync();else checkCalendar();
    last=lastDraw=performance.now();resetMeter();dirty=true;
  });
  requestAnimationFrame(loop);
})();
