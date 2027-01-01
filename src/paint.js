/* Low-resolution painter. Scenery is cached at world resolution and composited in layers. */
const Paint=(()=>{
  let ctx,seed=1;
  const {floor:F,round:R,sin:S,cos:C,PI}=Math, {clamp,ground:G}=Glenmoss;
  const nextSeed=s=>(Math.imul(1664525,s)+1013904223)>>>0;
  function rand(){seed=nextSeed(seed);return seed/4294967296}
  const int=(a,b)=>a+F(rand()*(b-a+1)), one=a=>a[F(rand()*a.length)];
  function buffer(w,h,fn){
    let paper=document.createElement('canvas'); paper.width=w;paper.height=h;
    const old=ctx;ctx=paper.getContext('2d');ctx.imageSmoothingEnabled=false;
    fn(ctx);ctx=old;return paper;
  }
  function rect(x,y,w,h,c){if(!c)return;ctx.fillStyle=c;ctx.fillRect(R(x),R(y),R(w),R(h))}
  function dot(x,y,c,s=1){rect(x,y,s,s,c)}
  function line(x,y,u,v,c,s=1){
    const n=Math.max(1,Math.ceil(Math.max(Math.abs(x-u),Math.abs(y-v))));
    ctx.fillStyle=c;
    for(let i=0;i<=n;i++)ctx.fillRect(R(x+(u-x)*i/n),R(y+(v-y)*i/n),s,s);
  }
  // Crop stems and raindrops are one pixel wide and nearly vertical.
  // Join consecutive pixels in each column without snapping the slope.
  function streak(x,y,u,v,c){
    const dy=v-y,n=Math.abs(dy);
    if(!Number.isInteger(n)||n<Math.abs(u-x)||n===0)return line(x,y,u,v,c);
    ctx.fillStyle=c;
    const step=Math.sign(dy),top=R(y);
    let column=R(x),start=0;
    for(let i=1;i<=n;i++){
      const next=R(x+(u-x)*i/n);
      if(next===column)continue;
      ctx.fillRect(column,top+(step>0?start:1-i),1,i-start);
      column=next;start=i;
    }
    ctx.fillRect(column,top+(step>0?start:-n),1,n+1-start);
  }
  function oval(x,y,w,h,c){
    ctx.fillStyle=c;
    for(let j=-F(h);j<=h;j++){
      let a=R(w*Math.sqrt(1-j*j/((h+.38)*(h+.38))));
      ctx.fillRect(R(x)-a,R(y)+j,1+2*a,1);
    }
  }
  function glow(x,y,r,c){
    // A missing lamp position or malformed particle must not abort the frame.
    if(!Number.isFinite(x)||!Number.isFinite(y)||!Number.isFinite(r)||r<=0)return;
    const g=ctx.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0,c);g.addColorStop(1,c.slice(0,7)+'00');
    rect(x-r,y-r,r*2,r*2,g);
  }
  function poly(points,c){
    let top=Math.min(...points.map(p=>p[1])),bottom=Math.max(...points.map(p=>p[1]));
    for(let y=F(top);y<=bottom;y++){
      let cut=[];
      for(let i=0;i<points.length;i++){
        const [x1,y1]=points[i],[x2,y2]=points[(i+1)%points.length];
        if((y1<=y&&y2>y)||(y2<=y&&y1>y))cut.push(x1+(x2-x1)*(y-y1)/(y2-y1));
      }
      cut.sort((a,b)=>a-b);
      for(let i=0;i<cut.length;i+=2)rect(R(cut[i]),y,R(cut[i+1])-R(cut[i])+1,1,c);
    }
  }
  function blit(img,x,y){ctx.drawImage(img,R(x),R(y))}
  function grad(y,h,colors,x=-1000,w=2000){
    const g=ctx.createLinearGradient(0,y,0,y+h);colors.forEach((c,i)=>g.addColorStop(i/(colors.length-1),c));rect(x,y,w,h,g);
  }
  function sprite(rows,colors,x=0,y=0){
    rows.forEach((row,j)=>{for(let i=0;i<row.length;i++)if(colors[row[i]])dot(x+i,y+j,colors[row[i]])});
  }
  function mix(a,b,t){
    const val=x=>parseInt(x.slice(1),16),u=val(a),v=val(b);
    return '#'+[16,8,0].map(n=>R((u>>n&255)*(1-t)+(v>>n&255)*t).toString(16).padStart(2,'0')).join('');
  }
  const cache={};
  function get(key,w,h,fn){
    if(!cache[key]){const save=seed; cache[key]=buffer(w,h,fn);seed=save}
    return cache[key];
  }
  // Keep one reusable canvas rather than a separate one for every snow depth.
  function latest(w,h,draw){
    let paper,previous;
    return value=>{
      if(!paper||value!==previous){
        paper??=buffer(w,h,()=>{});
        const scene=ctx;
        ctx=paper.getContext('2d');ctx.clearRect(0,0,w,h);ctx.save();
        draw(value);
        ctx.restore();ctx=scene;
        previous=value;
      }
      return paper;
    };
  }
  function stamp(key,rows,colors,x=0,y=0){
    const image=cache[key]||get(key,Math.max(...rows.map(r=>r.length)),rows.length,()=>sprite(rows,colors));
    blit(image,x,y);
  }
  function cloud(k){
    return get('cloud'+k,164,70,()=>{
      seed=1234+k*788;
      const balls=[],x=int(56,107),h=int(13,26);
      for(let j=0;j<10;j++){
        const a=int(26,140);
        balls.push([a,56-int(2,6),int(11,22),int(6,12)]);
      }
      balls.push([x-24,43,23,h*.7],[x+21,41,20,h*.78],[x,55-h,1.18*h,h]);
      for(let j=0;j<16;j++){
        const a=one(balls.slice(10,13));let dx=int(-16,16);
        balls.push([a[0]+dx,a[1]+int(-9,12),int(7,16),int(6,13)]);
      }
      const shade=['#8297aa','#a8bdc2','#d7d9d2','#e4e5d5'];
      for(let c=0;c<4;c++)for(let [a,b,r,s] of balls)oval(a-c*1.8,b-c*1.8,r-c*1.3,s*.93-c*.8,shade[c]);
      for(let j=0;j<16;j++){
        const a=int(20,140), b=int(50,58);
        oval(a,b,int(7,20),int(2,6),one(shade.slice(1)));
      }
      for(let i=0;i<22;i++)rect(int(4,125),int(58,68),int(4,33),1,one(shade));
    });
  }
  function clouds(cam,t,W,H,light){
    ctx.save();ctx.globalAlpha=.16+.81*light;
    for(let i=0;i<6;i++){
      const span=942;
      const x=(i*157+span*2+t*.76%span-cam*.22+85)%span-475-(i===1?26:0);
      const scale=[.83,.68,.45,1.03,.46,.81][i];
      const y=[.16,.014,.105,.013,.26,.12][i];
      // Repeat beyond the camera edges so the wrap is invisible at Fit.
      for(let u=W*.5+x-span;u<W;u+=span)if(u>-170)
        ctx.drawImage(cloud(i),u,R(H*y),R(164*scale),R(70*scale));
    }
    seed=7782;ctx.fillStyle='#ffffff75';
    for(let i=0;i<46;i++){
      const x=(int(0,999)+t*.46%1000-cam*.19+2000)%1000-500+W*.5;
      ctx.fillRect(x,int(R(H*.33),R(H*.56)),int(4,32),1);
    }
    ctx.restore();
  }
  // A broken ridge with sunward faces and branching snowfields.
  function peak(x,y,r,h,p,snow=true){
    const [base,lit,blue,deep,ice,shadow]=p;
    const slopes=[];
    let jitter=0;
    for(let i=-r;i<=r;i++){
      jitter=clamp(jitter+int(-1,1),-4,4);
      const k=i/r;
      // Round the summit into broad shoulders, keeping the broken rock
      // and snowfields along each flank.
      const u=Math.abs(k),rise=u<.48?u*u/.96:u-.24;
      const detail=jitter+S(k*22)*2.5+S(k*36)*1.8+S(k*7)*5;
      slopes.push([x+i,y+R(6+rise*(h-6)/.76+u*8*S(k*16)+detail*(.24+.76*u))]);
    }
    for(let [a,b] of slopes)rect(a,b,1,Math.max(1,y+h+20-b),a<x?lit:blue);
    let ridge=x;
    for(let i=0;i<h;i++){
      let a=x+R(i*(.18+.17*S(i/19)));
      ridge+=int(-1,1);ridge=R(ridge*.7+a*.3);
      const l=slopes.find(q=>q[1]<=y+i);
      if(l)rect(l[0],y+i,Math.max(0,ridge-l[0]),1,lit);
    }
    for(let j=0;j<70;j++){
      let i=int(1,2*r-1),[a,b]=slopes[i],s=a<x?-1:1;
      let len=int(9,45),d=s*len*rand();
      poly([[a,b],[a-s*int(1,8),b+int(3,10)],[a+d,b+len],[a+d*.7,b+len*.5]],s<0?one([base,lit,lit,blue]):one([base,deep,deep,blue]));
    }
    if(!snow)return;
    const midpoint=slopes[r][1];
    for(let i=0;i<slopes.length;i++){
      const [a,b]=slopes[i],k=a-x;
      let len=R(h*.275-Math.abs(k)*.58+S(k*.29)*3+S(k*.67)*2+int(-2,2));
      if(len<=0)continue;
      const sign=k>0?1:-1;
      for(let j=0;j<len;j++){
        const off=R(j*.56*sign+j*.18*S(k*.11));
        rect(a+off,b+j,2,1,(k+off>(b+j-midpoint)*.18||S(k*.35+j*.04)>.72&&j>3)?shadow:ice);
      }
      if(rand()>.5)line(a+R(len*.6*sign),b+len+2,a+R(len*.86*sign),b+len+int(3,8),shadow);
    }
  }
  function pine(x,y,h,c,light){
    const w=h*.22;
    rect(x,y-h,1,h,c);
    for(let j=1;j<h*.91;j++){
      let r=R((.6+.4*((j%(h*.21))/(h*.21)))*(w*j/h)+rand()*.95);
      rect(x-r,y-h+j,2*r+1,1,c);
      if(light)rect(x-r,y-h+j,R(.8*r),1,light);
    }
  }
  function mountains(){
    return get('summits',1540,290,()=>{
      seed=27298;ctx.translate(770,252);
      const far=['#7593ae','#b2c5ce','#9ab4c2','#7592a9','#e6e7df','#a1b5c6'];
      const near=['#486480','#789396','#516b87','#415873','#efe6d9','#98b1c9'];
      for(let x=-800;x<820;x+=62)peak(x,int(-146,-108),int(70,115),122,far);
      for(let [x,y,r] of [[-410,-164,154],[-252,-160,144],[-174,-129,108],[-55,-140,124],[-81,-156,132],[6,-110,81],[144,-146,132],[118,-131,96],[303,-171,145],[423,-137,127]])peak(x,y,r,134,near);
      grad(-118,90,['#f0cca600','#f6d1a177','#ffeccc']);
    });
  }
  function forest(){
    return get('forest',1540,245,()=>{
      seed=713;ctx.translate(770,215);
      const palettes=[['#66869d','#7598a2'],['#426279','#567682'],['#294a5a','#3f6572'],['#1e3d48','#345c5a']];
    for(let j=0;j<4;j++){
        const [d,l]=palettes[j];
        function hill(x){return R(-60+j*13+13*S(.019*x+j*1.6)+8*C(x*.038+j*2)+S(x*.073)*1.8-Math.min(32,Math.abs(x-12)*.17))}
        for(let x=-770;x<770;x++) rect(x,hill(x),1,164,d);
        for(let x=-770;x<770;x+=int(2,5+j))pine(x,hill(x)+6,int(7,18+j*5),d,l);
        grad(-85+j*12,64,['#f2e1ce00','#fff5c858']);
      }
      // Basalt cliffs around a gap overlooking the falls.
      for(const s of [-1,1]){
        for(let i=0;i<175;i++){
          const off=int(5,395),x=18+s*off;
          const y=-Math.min(71,45+off*.22+S(x/20)*6)+int(-4,7);
          const w=int(4,16);
          rect(x,y,w,100,one(['#436271','#486875','#537681','#456a74']));
          rect(x,y,w,int(3,9),'#486f5c');
          rect(x,y,w,2,'#76b99a');
          if(rand()<.24)pine(x+3,y,int(11,35),'#367787','#40918d');
        }
      }
      grad(-68,60,['#93b0ba00','#6eaeb873','#8cbcbf']);
    });
  }
  // The glints move independently, but their starting points and hues
  // are fixed. Retain the same seeded order where glints overlap.
  function lakeGlints(){
    const saved=seed;
    seed=124;
    const colors=['#d1f9f5','#9eeced','#55bace','#75d3d7'];
    const glints=Array.from({length:330},(_,i)=>({x:int(-380,380),y:int(-19,4),
      width:int(1,12),color:one(colors),phase:i}));
    seed=saved;
    return glints;
  }
  const glints=lakeGlints();
  function lake(t,left,right){
    const x=11,y=-53;
    rect(x-1,y,15,38,'#64bfd6');rect(x+1,y,9,38,'#a2e7f2');
    for(let i=0;i<17;i++){
      let a=x+(i*11)%14;
      rect(a,y+(t*(18+i%6)+i*3)%28,1,4+i%5,'#ebffffaf');
    }
    for(let i=0;i<19;i++)oval(x-3+i,y-1+S(t*1.8+i)*.7,2,1,'#c4f7f3');
    for(let i=0;i<27;i++)oval(x-8+i,-20+S(t*3+i)*1.6,4,2,'#c5f7f3');
    grad(-19,27,['#85e4e8','#53c4d2','#389eb8']);
    for(const g of glints)if(g.x>left-16&&g.x<right+4){
      rect(g.x+3*S(g.phase+t*.7),g.y,g.width,1,g.color);
    }
  }
  function disk(moon,sunX,sunY){
    const sun=moon?'#d6eeff':'#fff89c';
    glow(sunX,sunY,63,sun+'72');
    for(let [r,a] of [[25,'22'],[19,'44'],[16,'55']])oval(sunX,sunY,r,r,sun+a);
    oval(sunX,sunY,13,13,moon?'#d5efff':'#fff399');oval(sunX,sunY-1,12,12,moon?'#fffcea':'#fffedf');
    if(moon){oval(sunX+4,sunY-5,3,3,'#cde3f3');oval(sunX-3,sunY+5,2,2,'#cde3f3')}
  }
  // A low ceiling of ragged clouds, in two banks moving at different speeds.
  function stormCloud(){
    return get('stormCloud',330,92,()=>{
      seed=752;
      for(let j=0;j<2;j++){
        const clumps=[];
        for(let i=0;i<44;i++){
          const x=int(37,293),d=1-Math.abs(x-165)/145;
          clumps.push([x,int(22,39)+d*21-j*14,int(18,34),int(7,17)]);
        }
        const shades=j?['#485574','#394666','#293455','#202945']:['#8797ac','#6a7a97','#536481','#3a4967'];
        shades.forEach((c,k)=>{
          for(const [x,y,r,b] of clumps)oval(x+2*k,y-k*3,r,b,c);
        });
        for(let i=0;i<42;i++)rect(int(17,270),int(51,76)-j*22,int(4,43),1,one(shades)+'a0');
      }
    });
  }
  function overcast(t,W,H,cam,amount){
    ctx.save();
    ctx.globalAlpha=amount;
    grad(0,H*.63,['#131d38','#3f4d6a','#89909e','#96a3b600'],0,W);
    for(let j=0;j<2;j++){
      const shift=t*(9+7*j)+cam*.22;
      ctx.globalAlpha=amount*(j?1:.69);
      for(let x=-460-shift%226;x<W;x+=226){
        const y=H*(j?.01:.098)+7*S((x+shift)*.02+j);
        ctx.drawImage(stormCloud(),x+j*60,y-22);
      }
    }
    ctx.restore();
  }
  function ease(value){
    const u=clamp(value,0,1);
    return u*u*(3-2*u);
  }
  // Pick a course once per crossing, independent of simulation rolls and frame rate.
  function meteor(w,t,W,H){
    const pass=(t+6)/29,age=(pass-F(pass))*29;
    if(age>=1.2)return;
    seed=nextSeed(w.skySeed+Math.imul(F(pass),2654435761));
    const dir=rand()<.5?-1:1,slope=.23+.39*rand();
    const start=.08+.84*rand(),speed=55+20*rand();
    const x=(dir>0?start:1-start)*Math.max(0,W-92)+(dir>0?0:92)+dir*speed*age;
    const y=H*(.045+.19*rand())+speed*age*slope;
    const fade=ease(age*7)*ease((1.2-age)*4);
    for(let j=18;j>0;j--){
      ctx.globalAlpha=fade*(1-j/19);
      dot(x-dir*j,y-j*slope,'#bddafa');
    }
    ctx.globalAlpha=fade;dot(x,y,'#fff9df',2);ctx.globalAlpha=1;
  }
  function flock(w,t,cam,W,Y,light){
    if(light<=.5)return;
    const pass=(t+32)/86;
    seed=nextSeed(w.skySeed+Math.imul(F(pass),2246822519));
    const dir=rand()<.5?-1:1;
    // Allow for parallax and the trailing birds before choosing a new flight.
    const x0=cam*.87+dir*(pass-F(pass)-.5)*(W+252);
    const y0=-Y*(.60+.23*rand()),spread=10+6*rand(),tilt=rand()<.5?-1:1;
    ctx.globalAlpha=ease((light-.5)*3);
    for(let i=0;i<3;i++){
      const x=x0-i*spread*dir,y=y0+S(i*.35+t*.6)*5+i*4*tilt;
      const wing=R(S(i+t*6)*2);
      line(x-3,y-wing,x,y,'#345a7c');line(x,y,x+3,y-wing,'#345a7c');
    }
    ctx.globalAlpha=1;
  }
  function sky(w,t,cam,W,H,Y,daylight,dusk,h,air){
    const day=landscape[Glenmoss.season(w)].day,night=['#03071b','#0b1340','#1b285f','#524776'],eve=['#524b9e','#cf78a7','#ffa879','#ffe391'];
    grad(0,H*.65,day.map((c,i)=>mix(mix(night[i],c,daylight),eve[i],dusk)),0,W);
    if(daylight<.88){
      seed=8417;
      for(let i=0;i<225;i++){
        const x=(int(0,1023)-cam*.05+1024)%1024-512+W/2,y=int(0,R(H*.59));
        if(x<-3||x>W+3)continue;
        ctx.globalAlpha=(1-daylight/.88)*(.66+.32*S(i+t*2));
        dot(x,y,'#fffce2');if(i%17===0){rect(x-1,y,3,1,'#fffcd5');rect(x,y-1,1,3,'#fffcd5')}
      }
      ctx.globalAlpha=1;
    }
    const moon=h<6||h>=18.5,p=moon?((h+5.5)%24)/11.5:(h-6)/12.5;
    const sunX=(.13+p*.74)*W-cam*.025,sunY=H*(.47-.309*Math.pow(Math.max(0,S(PI*p)),.49));
    const transform=ctx.getTransform();
    // Allow fractional motion only on the distant, softly lit sky layers.
    ctx.save();ctx.imageSmoothingEnabled=true;
    ctx.globalAlpha=ease(Math.min(p,1-p)*15);
    ctx.drawImage(get(moon?'moon':'sun',128,128,()=>disk(moon,64,64)),sunX-64,sunY-64);
    if(moon)glow(sunX,sunY,34,'#bedaed7b');
    ctx.globalAlpha=1;
    if(moon&&daylight<.45)meteor(w,t,W,H);
    const drift=w.windTravel+(t-w.tick*Glenmoss.step)*air.wind;
    clouds(cam,drift/.32,W,H,daylight);
    if(air.severe)overcast(-drift,W,H,cam,air.severe*(.46+.54*daylight));
    ctx.restore();
    // Snow clouds shade the sky only. Leave the village and its lamps clear.
    if(air.snow&&daylight){
      ctx.globalAlpha=daylight*air.snow;
      grad(0,H*.68,['#162b50b0','#35578795','#49638a46'],0,W);
      ctx.globalAlpha=1;
    }
    const scale=transform.a;
    ctx.save();ctx.translate(R((W/2-cam*.22)*scale)/scale,Y);ctx.scale(1,clamp(H/325,.66,1.46));blit(mountains(),-770,-252);ctx.restore();
    const offset=R((W/2-cam*.42)*scale)/scale;
    ctx.save();ctx.translate(offset,Y);blit(forest(),-770,-215);lake(t,-offset,W-offset);ctx.restore();
    if(daylight<1){
      ctx.globalAlpha=(1-daylight)*.81;
      grad(0,H*.76,['#060c2400','#07103322','#081336e8','#07132b'],0,W);
      ctx.globalAlpha=1;
    }
    if(dusk>0)rect(0,0,W,H,'#fa7764'+R(dusk*63).toString(16).padStart(2,'0'));
  }

  // The same cool mountain light underlies each season. Keep the firs green
  // when the deciduous canopy changes and the bracken starts to turn.
  const pineLight=['#152730','#1b383b','#28534b','#43715a','#73924b','#95ab55','#dfc678'];
  const pineShade=['#202c34','#213f3f','#2d5a4f','#437547','#71904a','#9fba60','#e1d977'];
  const frost=['#233550','#2d5068','#446883','#668aa6','#a0c6d3','#e0f4f7','#fffefa'];
  const landscape={
    Spring:{
      day:['#38638d','#719cae','#b7c8c5','#ffd59e'],
      sunlit:pineLight,shade:pineShade,
      birch:['#263638','#3d5945','#59713c','#809240','#a8b549','#c7cb66','#f8e997'],
      grass:['#70913e','#44704a','#b8c762','#789540'],
      flowers:['#ffefdc','#ec8b91','#e4b65c','#baa2dc']
    },
    Summer:{
      day:['#346492','#699db2','#b6d4cf','#ffe1af'],
      sunlit:['#152931','#183e3a','#265446','#387951','#599540','#8ab14d','#cfd766'],
      shade:['#112832','#1a3938','#205246','#367043','#538e44','#76a746','#c2ce63'],
      birch:['#293537','#355243','#476e40','#628838','#90ab42','#b2c756','#e3dc86'],
      grass:['#5e9136','#3a6941','#a6c855','#75a246'],
      flowers:['#fff6de','#e97879','#f6c455','#b898ec']
    },
    Autumn:{
      day:['#456282','#849fa9','#c5c4b1','#efc194'],
      sunlit:['#2e2933','#473139','#6e4240','#905540','#b47043','#ce9352','#e4b971'],
      shade:['#242835','#3d383d','#56463c','#7c563a','#9a6b3a','#b18743','#d7ac64'],
      birch:['#333035','#49433e','#63573b','#856d38','#a08a42','#c19c4e','#e3c978'],
      grass:['#898449','#555d3f','#c1ac63','#90894b'],
      flowers:['#e6d0a3','#b75750','#d19443','#b48299']
    },
    Winter:{
      day:['#435e80','#819eb6','#c3d1db','#f1daca'],
      sunlit:frost,shade:['#202d3d','#324556','#425f73','#617e95','#9bafb9','#d9e8ef','#f7faf5'],
      birch:frost,grass:['#668285','#37575d','#c8dce0','#809d98'],
      flowers:['#d5ebec','#ce6b60','#e3deb5','#b2cdd8']
    }
  };
  const ink='#2c1e30';
  function spray(x,y,r,pal,tone=0){
    const p=n=>pal[clamp(n+tone,0,6)];
    oval(x,y,r*.91,r*.65,p(0));
    for(let i=0;i<14;i++){
      const a=i*.449,u=x+C(a)*r*.76,v=y+S(a)*r*.51;
      oval(u,v,r*.29,r*.24,p(0));
      if(i<7&&rand()<.5)for(let j=0;j<r*.34;j+=2)rect(u+S(j*.9),v+j*.86+r*.16,2,2,p(j%4?0:1));
    }
    for(let i=0;i<5;i++){
      const s=r*(.92-i*.095),b=y+r*(.23-i*.15),l=x-i*r*.038;
      oval(l,b,s*.94,r*.25,p(i+1));
      for(let j=0;j<10;j++){
        const n=rand()-.5,u=l+s*n*1.92,v=b+r*(n*n*.52+rand()*.22-.1);
        const d=int(1,Math.ceil(r*.18));
        oval(u,v,d+1,d,p(i+1));rect(u-2,v-1,d,2,p(i+1));dot(u+d,v+d,p(i+1));
        if(j%2)rect(u-1,v-1,2,1,p(i+2));
      }
    }
    for(let j=0;j<r*1.65;j++){
      const dx=int(-r,r),dy=int(-R(r*.64),R(r*.55));
      if(dx*dx+dy*dy*1.5>r*r*.9)continue;
      const q=R(2.5-dy/r*3.5-dx/r)+int(-1,1);
      rect(x+dx,y+dy,int(1,4),1,p(q));rect(x+dx-1,y+dy-1,2,1,p(q));
      dot(x+dx+3,y+dy-1,p(q+1));if(j%5===1)dot(x+dx+2,y+dy+1,p(q-2));
    }
  }
  function branch(x,y,u,v,d,c){
    line(x,y,u,v,c,d);line(x,y,u,v,'#905137',Math.max(1,d*.6));line(x,y,u,v,'#ce8340',1);
  }
  const {treeHeight}=Glenmoss;
  function treeArt(tree,season){
    const {x,type}=tree;
    const id='tree'+x+season,colors=landscape[season];
    if(cache[id])return cache[id];
    // Fit the existing artwork to its crown. Leave a transparent border for
    // filtering and three pixels below the root, including at full size.
    const h=treeHeight(tree),pine=type==='Pine';
    const radius=pine?28:Math.min(84,Math.ceil(h*.75)+5);
    const top=pine?h+6:Math.ceil(h*1.2)+4;
    return get(id,radius*2,top+3,()=>{
      seed=x*x+1;
      ctx.translate(radius,top);
      if(pine){
        rect(-3,-h,7,h,ink);rect(-2,-h,3,h,'#9b6841');
        for(let j=10;j>=0;j--){
          const y=-h+j*h*.073,r=R((j+3)*2);
          for(let i=-r;i<=r;i++){
            const dy=R(Math.abs(i)/r*16+S(i*.66)*1.7)+int(-2,2);
            const p=season==='Winter'?frost:i>0?pineShade:pineLight;
            rect(i,y+dy,1,int(8,14),p[0]);rect(i,y+dy-1,1,int(5,10),p[i>0?1:2]);
            rect(i,y+dy-2,1,int(2,6),p[i>0?2:4]);
          }
        }
        return;
      }
      const s=h/94,p=type==='Birch'?colors.birch:(x<0&&x!==-56||x===269)?colors.sunlit:colors.shade;
      let nodes=[];
      for(let j=0;j<8;j++){
        const side=j%2?-1:1;
        const xx=side*int(22,40)*s,yy=-h*(.51+j*.046)+int(-4,4);
        let rad=R(int(15,24)*s);
        nodes.push([xx,yy,rad]);
        spray(xx,yy,rad,p,-2);
      }
      for(let [xx,yy] of nodes){
        const dx=xx*.48,dy=yy*.74;
        branch(-3,yy*.54,dx,dy,5,ink);branch(dx,dy,xx,yy,3,ink);
        branch(dx,dy,xx*.62,yy-8,2,ink);
      }
      const width=R(5*s)+1;
      for(let i=0;i<h*.96;i++){
        const r=R(width*(1-.62*i/h)+Math.max(0,6-i*.63)),a=R(S(i*.087)*2);
        rect(a-r,-i,r*2+1,1,ink);
        rect(a-r+1,-i,r*2-2,1,type==='Birch'?'#f3d9a0':'#663439');
        rect(a-r+1,-i,r,1,type==='Birch'?'#fff7db':'#aa6039');
        if(i%13<10)dot(a-r+1,-i,'#ecaa50');
        if(i%16<8)rect(a+R(S(i*.3)),-i,2,1,'#422b32');
        if(rand()<.35)rect(a-r+2,-i,int(1,r),1,'#5b3731');
      }
      for(let i=0;i<6;i++)line(0,-int(3,8),int(-14,14),-1,one(['#744333','#4b2c31','#bd713d']),2);
      for(let j=0;j<nodes.length;j++){
        const [xx,yy,r]=nodes[j];
        spray(xx,yy-5,r-2,p,xx<0?0:-1);
        if(j%2===0)spray(xx*.55,yy+1,R(r*.69),p,-1);
      }
      for(let j=0;j<4;j++)spray(int(-15,13)*s,-h*.81+int(-7,7),R(int(17,23)*s),p,0);
      spray(-4,-h*.98,R(21*s),p,1);
      for(let j=0;j<7;j++)spray(int(-34,31)*s,-h*.75+int(-7,10),R(int(6,10)*s),p,0);
      for(let j=0;j<6;j++) {
        let dx=int(-34,34)*s,y=-h*rand()*.22-h*.38;
        line(dx,y,dx,y+int(3,11),p[1]);
        for(let k=0;k<4;k++)rect(dx+int(-1,1),y+int(1,12),2,2,one(p.slice(1,5)));
      }
      if(season==='Spring'&&type==='Apple'){
        for(const [x,y,r] of nodes){
          for(let i=0;i<4;i++){
            const u=x+int(-r,r)*.65,v=y+int(-r,r)*.32-4;
            rect(u,v,2,1,'#ffbaa1');dot(u,v-1,'#fff1d9');
            if(!i){rect(u+2,v-1,3,2,'#bc6470');dot(u+3,v-2,'#ffc5c7',2);dot(u+3,v-2,'#fff3c5')}
          }
        }
      }
    });
  }
  const appleHeights=[.52,.64,.85,.49,.72,.74];
  function apple(tree,index,elapsed=0){
    const u=Glenmoss.appleX(tree,index);
    let v=G(tree.x)-appleHeights[index]*treeHeight(tree)*tree.size;
    if(elapsed>0){
      const ground=G(u)-3;
      const fall=Math.min(1,elapsed/.7),bounce=clamp((elapsed-.7)/.25,0,1);
      v+=(ground-v)*fall*fall-12*bounce*(1-bounce);
    }
    drawApple(u,v);
  }
  function drawApple(u,v){
    oval(u,v,2.3,2.3,'#842337');oval(u-.4,v-.5,1.7,1.7,'#ff4831');
    dot(u-1,v-1,'#ffdf7c');rect(u,v-4,1,2,'#59302a');rect(u+1,v-4,2,1,'#caf250');
  }
  function trees(w,t,left,right,season){
    const progress=clamp(t-F(w.tick*Glenmoss.step),0,1);
    for(const tree of w.trees){
      const {x,fruit,grewFrom}=tree;
      if(x<left-100||x>right+100)continue;
      const y=G(x);
      if(tree.burnedAt!==undefined){
        oval(x,y-1,11,2,'#423338');
        for(let i=-4;i<=4;i++){
          const height=7+(i*i+tree.id)%5;
          rect(x+i,y-height,1,height,i%3?'#28202b':'#523938');
          dot(x+i,y-height,'#8c7570');
        }
        line(x-2,y-5,x-9,y-11,ink,2);line(x+2,y-4,x+7,y-9,'#40272a',2);
        continue;
      }
      // Only interpolate increases. Felling a tree must reveal the stump immediately.
      const size=grewFrom<tree.size?grewFrom+(tree.size-grewFrom)*progress:tree.size;
      if(size<.3){
        const canopy=ease((size-.27)/.03);
        ctx.globalAlpha=1-canopy;
        rect(x-4,y-5,9,6,'#4a2a2c');rect(x-3,y-5,6,4,'#905237');rect(x-4,y-6,9,2,'#ffbd65');
        line(x+3,y-5,x+5,y-6-size*38,'#6e9037',1);
        oval(x+7,y-7-size*38,2,1,'#b4e242');
        if(!canopy)continue;
        ctx.globalAlpha=canopy;
      }
      const art=treeArt(tree,season),rootX=art.width/2,rootY=art.height-3;
      if(size===1)blit(art,x-rootX,y-rootY);
      else{
        // Scale around the root in the cached image. Rounding the four edges
        // independently made the trunk wander and the leaves jump back and forth.
        ctx.imageSmoothingEnabled=true;
        ctx.drawImage(art,x-rootX*size,y-rootY*size,art.width*size,art.height*size);
        ctx.imageSmoothingEnabled=false;
        ctx.globalAlpha=1;
      }
      if(Glenmoss.soundTree(tree)){
        const b=y-Glenmoss.roostHeight(tree);
        blit(get('perch'+season,40,12,()=>{
          ctx.translate(19,3);
          for(const side of [-1,1]){
            line(side*3,5,side*9,0,'#382538',3);
            line(side*9,0,side*16,0,'#382538',2);
            line(side*5,3,side*9,0,'#af693d');
            line(side*9,0,side*15,0,'#d38c4c');
            rect(side*16-1,-2,3,2,landscape[season].grass[2]);
          }
        }),x-19,b-3);
      }
      for(let i=0;i<fruit;i++)apple(tree,i);
    }
  }
  function grass(x,y,col){
    line(x,y,x+int(-3,3),y-int(2,5),col);
    line(x,y,x+int(-3,3),y-int(1,3),col);
  }
  function flower(x,y,k,colors,h=int(3,8)){
    rect(x,y-h,1,h,colors.grass[1]);rect(x-1,y-2,3,1,colors.grass[2]);
    const c=colors.flowers[k];
    rect(x-1,y-h,3,1,c);rect(x,y-h-1,1,3,c);dot(x,y-h,k===2?'#944023':'#ffca27');
  }
  function fungi(x,y,c='#ef3c3a'){
    rect(x-1,y-4,3,5,'#b87a52');rect(x,y-4,2,4,'#f8d575');
    oval(x,y-5,4,2,ink);oval(x,y-6,3,2,c);rect(x-4,y-5,9,1,c);
    dot(x-2,y-6,'#fffed2');dot(x+1,y-7,'#fffed2');dot(x+2,y-5,'#fffed2');
  }
  function stone(x,y,w,h,c){
    oval(x,y,w,h,c[0]);oval(x,y-1,w-1,h-1,c[1]);
    rect(x-w*.6,y-h,R(w*1.15),1,c[2]);rect(x-w+1,y-h*.45,2,2,c[2]);
  }
  function soil(season){
    const turf=landscape[season].grass;
    return get('soil'+season,1400,325,()=>{
      seed=88387;ctx.translate(700,70);
      grad(-32,243,['#a96138','#563130','#281c2d','#161729','#171727']);
      // Irregular strata and pockets of pebbles
      for(let i=0;i<6100;i++){
        const x=int(-699,699),d=int(0,170),y=G(x)+d;
        const colors=d<23?['#8e4a32','#74382e','#b66337','#633131']:d<46?['#4e292b','#703633','#44252d','#663330']:['#291c2a','#1d1a2b','#341e29','#40232d'];
        const c=one(colors);
        rect(x,y,int(2,7),int(1,5),c);rect(x+int(-3,3),y+2,int(2,7),int(1,4),c);
      }
      for(let j=0;j<300;j++){
        const x=int(-690,690),y=int(14,137)+G(x);
        const rocks=one([['#281e2c','#48303a','#714047'],['#2a202b','#44353d','#6b4f4b'],['#411f2a','#693536','#91503b']]);
        for(let i=0;i<int(2,7);i++)stone(x+int(-7,7),y+int(-4,4),int(2,6),int(2,4),rocks);
      }
      for(let i=-680;i<680;i++){
        let y=G(i);
        ctx.clearRect(i,-70,1,70+y);
        const d=R(2*S(i*.21)+S(i*1.6)+rand()*2);
        rect(i,y,1,9+d,'#512c2a');
        rect(i,y,1,7+d,'#34462f');rect(i,y,1,5+d,turf[1]);
        rect(i,y-1,1,5+F(d*.5),turf[0]);rect(i,y-1,1,2+int(0,1),turf[2]);
        if(rand()>.25)grass(i,y,one(turf));
        if(rand()<.12) {
          const n=int(3,18);
          for(let j=0;j<n;j++){
            const x=i+S(j*.6)*1.3;
            dot(x,y+5+j,'#35492a');
            if(rand()<.6)rect(x+(j%2?1:-1),y+5+j,2,2,one(['#4d7e2a','#6c9629','#345726']));
          }
        }
      }
      grad(18,170,['#18142b00','#19152755','#151426bf','#171727']);
      // Keep the streambed stones and reeds independent of the soil artwork.
      seed=2134237777;
      for(let i=-16;i<=48;i++){
        const bottom=R(9+31*Math.pow(Math.max(0,1-((i-16)/32)**2),.46)+S(i*.55)*2);
        ctx.clearRect(i,-18,1,18+bottom);
        rect(i,bottom,1,3,'#402b37');
        grad(9,bottom-6,['#84f1ee','#29c0d0','#1484ac','#13567d','#1c3651'],i,1);
        rect(i,bottom-2,1,6,'#353042');
      }
      for(let i=0;i<53;i++){
        const x=int(-15,47),y=R(9+31*Math.pow(Math.max(0,1-((x-16)/32)**2),.46)+S(x*.55)*2);
        stone(x,y,3,2,['#262239','#3b4352','#547180']);
      }
      for(let i=0;i<25;i++){
        const a=int(-8,38),y=R(9+28*Math.pow(Math.max(0,1-((a-16)/32)**2),.46));
        for(let j=0;j<int(3,10);j++)dot(a+S(j),y-j,'#218474');
      }
    });
  }
  function spruce(x,y,h,snow){
    const p=snow?['#243b4d','#355263','#517385','#6f8895','#a2b8bf']:['#1e3744','#2a4853','#355963','#4b706d','#5b8078'];
    rect(x,y-h,2,h,p[0]);
    for(let k=12;k>=1;k--){
      const ht=k*h*.065,w=ht*.21;
      const dy=y-h+ht-7;
      for(const dir of [-1,1]){
        const width=R((w+1)*(.85+rand()*.35));
        for(let j=0;j<width;j++){
          const u=x+j*dir,v=dy+j*.57+S(j*.6)*.9+int(-1,1);
          const len=R(4+(1-j/width)*9+rand()*3);
          rect(u,v,1,len,p[dir<0?1:0]);
          rect(u,v-1,1,R(len*.5),p[dir<0?2:1]);
          if(dir<0)rect(u,v-2,1,int(1,3),p[4]);
        }
      }
    }
    for(let j=0;j<10;j++)rect(x-R(j*.22),y-h+j,1+R(j*.22)*2,1,p[2]);
  }
  function ridges(season){
    const snow=season==='Winter';
    return get('copse'+snow,1400,181,()=>{
      seed=4498;ctx.translate(700,148);
      const places=[-262,-206,-184,-125,-81,-54,-37,78,90,143,168,211,248,
        -587,-538,-490,-423,-374,-317,303,353,367,437,452,501,553,612];
      for(const x of places){
        for(let k=0;k<2;k++){
          const u=x+int(-11,11),h=int(56,113);
          spruce(u,G(u)+2,h,snow);
        }
      }
    });
  }
  function fence(a,b){
    for(let x=a;x<b;x+=16){
      const y=G(x),u=Math.min(b,x+17),v=G(u),tilt=int(-1,1);
      for(let h of [6,11]){
        line(x,y-h,u,v-h+tilt,wood[0],3);line(x,y-h,u,v-h+tilt,wood[2],2);
        line(x,y-h,u,v-h+tilt,wood[4]);
      }
      if(x%3===0)line(x,y-4,u,v-12,wood[1],2);
      const h=int(12,16);
      line(x,y-3,x+tilt,y-h,wood[0],4);line(x+1,y-3,x+tilt+1,y-h,wood[2],2);
      rect(x+tilt+1,y-h-1,2,2,wood[5]);dot(x+1,y-9,wood[0]);dot(x+1,y-5,wood[0]);
    }
  }
  function garden(season){
    const {sunlit,shade}=landscape[season];
    return get('hedge'+season,1400,130,()=>{
      ctx.translate(700,107);seed=362;
      for(let i=-655;i<=655;i+=int(5,11)){
        if(i<-30||i>60)spray(i,G(i)-2,int(6,19),one([sunlit,shade]),-1);
      }
      for(let [a,b] of [[-362,-256],[-210,-157],[-112,-48],[62,133],[143,199],[220,302],[406,470],[-530,-453]])fence(a,b);
      for(let x of [-254,-237,-195,-188,-107,-52,-39,61,149,170,191,250,262,387,-402]){
        for(let i=0;i<3;i++)spray(x+int(-6,6),G(x)-3,int(5,10),one([sunlit,shade]),0);
      }
    });
  }
  function border(season){
    const colors=landscape[season];
    return get('border'+season,1400,110,()=>{
      ctx.translate(700,83);seed=34532;
      for(let x=-650;x<650;x+=int(3,10)){
        if(x>-18&&x<50)continue;
        grass(x,G(x)+1,one(colors.grass));
        if(rand()<.5&&season!=='Winter'){
          const c=int(0,3);for(let j=0;j<int(1,4);j++)flower(x+int(-2,2),G(x),c,colors);
        }
      }
      for(let x of [-582,-357,-241,-188,-49,58,159,254,377,481,568]){
        fungi(x,G(x));fungi(x+6,G(x+6)+2,'#ff7243');
      }
      for(const x of Glenmoss.wildflowers){
        flower(x,G(x),Math.abs(x)%4,colors,9);
        line(x,G(x)-3,x-3,G(x)-5,colors.grass[3]);
        line(x,G(x)-4,x+3,G(x)-6,colors.grass[0]);
      }
      for(let x of [-19,52]){
        for(let j=0;j<7;j++){
          const h=int(5,16);
          line(x,4,x+S(j)*5,5-h,colors.grass[1]);
          if(h>12)rect(x+S(j)*5,1-h,2,5,'#9a4b28');
        }
      }
    });
  }
  function wheel(x,y){
    oval(x,y,10,10,wood[0]);oval(x,y,9,9,wood[3]);oval(x,y,8,8,wood[1]);
    for(let j=0;j<8;j++){
      const a=PI*j*.25;line(x,y,x+R(8*C(a)),y+R(8*S(a)),wood[3]);
    }
    oval(x,y,3,3,wood[0]);oval(x,y,2,2,wood[4]);dot(x,y,wood[1]);dot(x-1,y-1,wood[5]);
  }
  function flowersAt(x,y,colors,shade){
    const bloom=colors.flowers[shade?1:2];
    for(let j=0;j<8;j++){
      const u=x+int(-6,6),v=y+int(-1,2);
      rect(u,v,3,2,one(colors.shade.slice(1,4)));
      if(j%3){rect(u+1,v-1,2,2,bloom);dot(u+1,v-1,colors.flowers[0]);dot(u+2,v+1,'#743d57')}
    }
  }
  function yard(season){
    const colors=landscape[season];
    return get('plots'+season,1400,109,()=>{
      ctx.translate(700,88);seed=235;
      wheel(-195,G(-195)-10);
      for(const x of [-583,-438,-371,-284,-221,-208,-99,78,173,185,210,301,417,490,585]){
        const y=G(x);
        rect(x,y-7,9,6,paletteStone[0]);rect(x+1,y-7,7,4,paletteStone[2]);
        rect(x+2,y-8,6,2,paletteStone[3]);rect(x+3,y-8,4,1,colors.shade[4]);
        for(let j=0;j<3;j++){
          const u=x+int(-6,3);
          if(season==='Winter'){
            rect(u,y-6,1,5,'#635451');dot(u,y-6,'#bbe0ef');
          }else{
            const h=season==='Summer'?18:13;
            rect(u,y-h,1,h,colors.shade[2]);rect(u,y-h-3,3,6,season==='Autumn'?'#855139':'#854f84');
            rect(u,y-h-4,2,4,colors.flowers[season==='Autumn'?2:3]);
          }
        }
      }
      if(season==='Winter')return;
      for(const x of [-580,-525,-408,-351,-274,-246,-205,-178,-111,-32,57,149,170,189,235,261,317,373,435,482,575]){
        flowersAt(x,G(x)-3,colors,x%2);
      }
    });
  }
  function windowFlowers(season,style){
    return get('flowers'+season+style,20,10,()=>{
      seed=912+style;flowersAt(9,5,landscape[season],style%2===0);
    });
  }
  // Petals and leaves start at mature, living trees, even after felling or regrowth.
  function driftingLeaves(w,t,left,right,season,wind){
    const petals=season==='Spring';
    if(!petals&&season!=='Autumn')return;
    const windy=w.weather==='Storm'||w.weather==='Wind';
    for(const tree of w.trees){
      const {x,size,type,id}=tree;
      if(x<left-60||x>right+60||type==='Pine'||size<.65||tree.fire||tree.burnedAt!==undefined)continue;
      if(petals&&type!=='Apple')continue;
      const height=treeHeight(tree)*size;
      for(let j=0;j<(petals?3:5);j++){
        const phase=id*1.31+j*7.43;
        const age=(t*(windy ? .23 : .119)+phase)%1;
        const u=x+S(phase)*height*.24+S(phase+t*1.8)*4+age*36*wind;
        const y=G(u)-(1-age)*height*(.63+.1*C(phase))+S(t*2+j);
        const c=petals?(j%2?'#ffc7c1':'#ffe8d4'):(j%2?'#c08852':'#dfae60');
        rect(u,y,1+(C(t*5+j)>0),1,c);
        if(S(t*5+j)>.3)dot(u-1,y-1,c);
      }
    }
  }

  function roots(){
    return get('rootlets',1400,105,()=>{
      ctx.translate(700,0);seed=2701;
      for(let x of [-249,-229,-202,-56,175,269]){
        const r=G(x)+3;
        for(let i=0;i<7;i++){
          let u=x+int(-7,7),v=r+1,way=i%2?1:-1;
          for(let j=0;j<5;j++){
            const xx=u+way*int(1,6),yy=v+int(1,6);
            if((xx>-47&&xx<-35)||xx>-19&&xx<51)break;
            line(u,v,xx,yy,'#482731',j<2?3:2);
            line(u,v,xx,yy,j<2?'#ad6035':'#814433',j<2?2:1);
            if(rand()<.65)line(xx,yy,xx+int(-5,5),yy+int(2,6),'#83412a');
            u=xx;v=yy;
          }
        }
      }
    });
  }

  function bridgeArt(){
    seed=8246;
    for(const x of [-16,41]){
      rect(x,0,8,11,roofInk);fieldstone(x+1,1,6,10);
      const u=x+3,s=x<0?1:-1;
      oak(u,6,u+s*14,-4,3);
      rect(u-4,7,10,2,'#27484a');
    }
    for(let i=-18;i<=50;i++){
      const y=G(i),j=(i+18)%6;
      rect(i,y-1,1,5,wood[0]);rect(i,y-1,1,3,j===0?wood[1]:wood[2]);
      rect(i,y-1,1,1,j===0?wood[3]:wood[5]);if(j===1)dot(i,y,wood[3]);
      const r=(i+14+32)%16;
      const v=y-11+R(2*S(PI*r/16));
      rect(i,v,1,2,wood[0]);dot(i,v,i%3?wood[4]:wood[3]);
    }
    for(let x=-16;x<=48;x+=16){
      const y=G(x);
      rect(x-2,y-14,5,14,wood[0]);rect(x-1,y-14,3,13,wood[2]);rect(x-1,y-14,1,10,wood[3]);rect(x-1,y-15,3,2,wood[5]);
      for(let j of [-11,-9])rect(x-2,y+j,5,1,wood[4]);
      rect(x-2,y-5,5,2,wood[1]);dot(x-1,y-5,'#be9778');
    }
    for(const x of [-15,45]){
      for(let i=0;i<5;i++){rect(x+i*2,2,2,1+i%3,pineLight[2]);rect(x+i*2,1,2,1,pineLight[4])}
    }
  }
  function bridge(t){
    blit(get('bridge',80,40,()=>{ctx.translate(24,24);bridgeArt()}),-24,-24);
    for(let j=0;j<10;j++)rect(15+S(j*42+t*.65)*26,10+j%4,5,1,j%2?'#72d9dc':'#e0ffff');
  }

  const wood=['#2a1922','#45262a','#754435','#97613f','#c98141','#f4bb64'];
  const roofInk='#341f29';
  const paletteStone=['#392e39','#514852','#73646a','#978378','#c7b092'];
  function beam(x,y,u,v,d=3){
    line(x-1,y-1,u-1,v-1,wood[0],d+2);line(x,y,u,v,wood[1],d);
    line(x,y,u,v,wood[3],1);
  }
  function roof(x,y,w,h,p,hip=false){
    const e=hip?R(w*.48):R(h*.42);
    for(let j=0;j<h;j++)rect(x+R((1-j/h)*e)-2,y+j-2,w-R((1-j/h)*e)*2+4,6,p[0]);
    for(let j=0;j<h;j++){
      const dx=R((1-j/h)*e),l=x+dx,r=x+w-dx;
      const row=F(j/4);
      for(let i=l;i<r;i++){
        const a=(i+row*4+4096)%7;
        const k=(j%4===3?1:j%4===0?4:3)+(a===0?-1:a===1?1:0)+(rand()<.06?1:0);
        dot(i,y+j,p[clamp(k,0,5)]);
      }
      rect(l,y+j,2,1,p[5]);rect(r-1,y+j,2,1,p[1]);
    }
    rect(x+e-1,y-2,w-e*2+3,2,p[5]);
    rect(x-2,y+h,w+5,2,p[1]);rect(x-2,y+h,w+5,1,p[4]);
    for(let j=x;j<x+w;j+=6)rect(j,y+h+1,3,2,p[1]);
  }
  function fieldstone(x,y,w,h){
    rect(x,y,w,h,paletteStone[0]);
    for(let j=0;j<h;j+=4){
      let u=0;
      while(u<w){
        const l=Math.min(w-u,int(5,10)),n=int(1,3);
        rect(x+u,y+j,l-1,Math.min(h-j,3),paletteStone[n]);
        rect(x+u+1,y+j,Math.max(1,l-3),1,paletteStone[n+1]);
        u+=l;
      }
    }
  }
  function oak(x,y,u,v,r=3){
    line(x,y,u,v,wood[0],r);line(x,y,u,v,wood[2],r-1);
    line(x,y,u,v,wood[3]);dot(x+1,y+1,wood[0]);dot(u+1,v+1,wood[0]);
  }
  function panes(x,y,w,h,lit){
    rect(x,y,w,h,lit?'#ff9137':'#22404b');
    if(lit){
      rect(x+1,y+1,w-2,h-2,'#ffc852');rect(x+1,y+2,w-2,h-4,'#ffe295');
      for(let n=0;n<w-2;n+=4)rect(x+n+1,y+1,1,h-3,'#fff6be');
    }
    for(let i=0;i<w;i++)for(let j=0;j<h;j++){
      if((j+i)%6===0||(j-i)%6===0)dot(x+i,y+j,lit?'#915039':'#69868a');
    }
  }
  function glass(x,y,w,h,lit){
    rect(x-2,y-2,w+4,h+4,wood[0]);rect(x-1,y-1,w+2,h+2,wood[3]);
    panes(x,y,w,h,lit);
    rect(x-3,y+h+1,w+6,2,wood[0]);rect(x-2,y+h+1,w+4,1,wood[4]);
  }
  function ivy(x,y,length){
    for(let i=0;i<length;i++){
      const u=x+R(2*S(i*.42)),v=y+i;
      rect(u,v,2,2,'#314025');
      if(i%2===0){
        const k=u+int(-3,1);rect(k,v,3,2,one(['#4d712e','#304831','#558139']));rect(k+1,v-1,2,1,'#8eac42');
      }
    }
  }
  function barrel(x,y){
    rect(x-5,y-11,11,12,wood[0]);rect(x-6,y-9,13,7,wood[0]);
    for(let j=-4;j<5;j++){rect(x+j,y-10,1,10,wood[j%3===0?1:j<0?3:2])}
    for(let j of [-9,-4]){rect(x-5,y+j,11,2,'#46323b');rect(x-4,y+j,6,1,'#8d8280');dot(x-3,y+j,'#e9cb93')}
    rect(x-4,y-11,9,1,wood[4]);rect(x-3,y-10,7,1,wood[1]);
  }
  function logs(x,y){
    for(let j=0;j<3;j++)for(let k=0;k<4-j;k++){
      const a=x+k*6+j*3,b=y-j*5;
      oval(a-2,b-2,5,3,wood[0]);oval(a,b-2,3,2,wood[2]);oval(a,b-2,2,2,wood[4]);dot(a,b-2,wood[2]);dot(a-1,b-3,wood[5]);
    }
  }
  function door(){
    // Plank door with a round head, black iron braces and brass latch.
    oval(7,-19,8,8,wood[0]);rect(-1,-19,17,17,wood[0]);
    for(let x=-6;x<=6;x++){
      const y=-19-R(Math.sqrt(40-x*x));
      rect(7+x,y,1,-2-y,x%3===0?wood[1]:wood[3]);dot(7+x,y,wood[4]);
      if(x%3===2)rect(7+x,y+1,1,6,wood[2]);
    }
    for(let y of [-18,-8]){rect(1,y,8,2,'#392534');dot(3,y,'#cca069');dot(8,y,'#ca9d6b')}
    rect(10,-15,3,4,wood[0]);dot(11,-14,'#ffbc43',2);dot(11,-14,'#fff69f');
    rect(-4,-3,23,4,wood[0]);rect(-3,-2,21,2,'#aa7c58');rect(-1,-3,18,1,'#e5b789');
  }
  // Keep the stone arch and sill in the cached cottage. Only the planks
  // swing inward, revealing a little warm light across the floorboards.
  function openDoor(x,y,amount){
    const stage=R(amount*11);
    if(!stage)return;
    const image=get('openDoor'+stage,13,22,()=>{
      for(let i=-6;i<=6;i++){
        const top=6-R(Math.sqrt(40-i*i));
        rect(i+6,top,1,22-top,'#271928');
        rect(i+6,top+3,1,19-top,i%4?'#492832':'#362031');
      }
      rect(0,14,13,4,'#713739');rect(0,18,13,4,'#aa5632');
      rect(0,19,13,1,'#d08841');rect(0,21,13,1,'#f6bc65');
      rect(9,7,1,5,'#b36639');dot(9,7,'#ffe789');rect(8,11,5,2,'#271928');
      const width=13-stage;
      for(let i=0;i<width;i++){
        const u=R(12*i/(width-1)),inset=R(i*stage/(width*4));
        const top=6-R(Math.sqrt(40-(u-6)**2))+inset;
        rect(i,top,1,22-top-inset,u%3?wood[2]:wood[1]);
        for(const j of [7,17])dot(i,j-inset,ink);
      }
      rect(width-1,5,1,17-R(stage/4),wood[0]);dot(width-2,11,'#ffcc70');
    });
    blit(image,x+1,y-25);
    ctx.save();ctx.globalAlpha=amount;
    oval(x+8,y,8,1,'#ffc36c66');ctx.restore();
  }
  function lamp(x,y,lit){
    if(!lit){
      rect(x-3,y-4,7,9,ink);rect(x-4,y-3,9,2,ink);
      rect(x-2,y-2,5,5,'#404355');rect(x-2,y-2,1,4,'#84929e');
      dot(x-1,y-2,'#c7d0cf');rect(x-1,y-5,3,1,ink);
      rect(x-2,y+4,5,1,'#765041');dot(x,y+1,ink);
      return;
    }
    rect(x-3,y-4,7,9,ink);rect(x-4,y-3,9,2,ink);rect(x-2,y-2,5,5,'#ff9b28');
    rect(x-1,y-2,3,4,'#fff596');rect(x-1,y-5,3,1,ink);rect(x-2,y+4,5,1,'#bb5a23');
    glow(x,y,10,'#ffba3e55');
  }
  // Construction, roof damage, snow and night lighting share these positions.
  // Style comes from the building site and never from the calendar.
  const roofline={peak:-63,ridge:-56,top:-75,radius:22};
  const cottages=[
    {...roofline,gable:-14,chimney:12,stone:false},
    {...roofline,gable:7,chimney:14,stone:true}
  ];
  const profile=h=>cottages[h.style%2]||cottages[0];
  const downstairs={x:-22,y:-24,height:11};
  for(const p of cottages)p.loft={x:p.gable-5,y:-50,height:10};
  // The cached walls always have dark glass. Reuse the same two lit
  // panes by day and for the brighter overlay after night shading.
  function windowLight(x,y,pane,halo=false){
    const {height}=pane;
    const u=x+pane.x,v=y+pane.y;
    if(halo){glow(u+5,v+5,27,'#ff9e326b');glow(u+5,v+5,11,'#ffc239c0')}
    blit(get('pane'+height,11,height,()=>panes(0,0,11,height,true)),u,v);
  }
  const shakes=[
    ['#231c2a','#382936','#50393d','#745349','#966655','#c9905f'],
    ['#242132','#393342','#474046','#5e5553','#907461','#c49a6b'],
    ['#271e27','#432b31','#5f4140','#825344','#a57551','#d79b65']
  ];
  function gableOffset(p,drop){
    const height=-34-p.peak;
    // The rafters flare out over the last five pixels of the eaves.
    return R(p.radius*drop/height+Math.max(0,drop-height+5)*.6);
  }
  function cottageWalls(p,b){
    if(b<=3){
      for(const x of [-31,-6,28])beam(x,-34,x,-5,3);
      beam(-31,-34,29,-34,3);beam(-30,-5,-6,-32);beam(-6,-32,28,-5);
    }
    if(b<3)return;
    const top=b===3?-18:-34;
    rect(-32,top,65,-top,wood[0]);
    if(p.stone)fieldstone(-31,top,63,-top);
    else for(let y=-34;y<0;y+=5){
      if(y<top)continue;
      rect(-33,y,67,4,wood[2]);rect(-33,y,66,1,wood[3]);
      for(let j=0;j<6;j++)rect(int(-29,24),y+int(1,3),int(1,5),1,one([wood[3],wood[1]]));
      for(const x of [-32,31]){oval(x,y+2,2,2,wood[1]);dot(x-1,y+1,wood[3],2)}
    }
    oak(-6,top,-6,-3,4);oak(25,top,25,-2,4);
  }
  function shakeRoof(p,colors){
    for(let y=p.ridge;y<=-32;y++){
      const k=y-p.ridge,n=R(k*.45),l=-27-n,r=25+n;
      rect(l-1,y,r-l+3,1,colors[0]);
      for(let x=l;x<=r;x++){
        const knot=(x+88+F(k/5)%2*3+F(k/4))%7;
        let i=k%5===4||knot===0?1:k%5===0?4:knot===1?2:3;
        if(rand()<.14)i+=rand()<.5?1:-1;
        dot(x,y,colors[clamp(i,1,5)]);
      }
    }
    rect(-37,-33,75,3,wood[0]);rect(-37,-33,75,1,colors[4]);
    for(let i=-33;i<36;i+=8)rect(i,-31,3,3,wood[0]);
    rect(-27,p.ridge-2,54,3,colors[1]);rect(-27,p.ridge-2,54,1,colors[5]);
  }
  function gable(p,colors,b){
    const {gable:x,peak,radius}=p,height=-34-peak;
    if(b<8){
      beam(x,peak,x,-34,2);
      for(const side of [-1,1])beam(x,peak,x+side*radius,-34,2);
      return;
    }
    for(let i=0;i<=height;i++){
      const a=R(radius*i/height);
      rect(x-a,peak+i,2*a+1,1,i%4===0?wood[1]:wood[2]);
    }
    oak(x-1,peak+4,x-1,-34,3);
    for(const side of [-1,1]){
      oak(x+side*17,-36,x+side*3,-53,2);
      for(let i=0;i<=height;i++){
        const y=peak+i,u=x+side*gableOffset(p,i);
        rect(u-3,y,7,3,colors[0]);rect(u-2,y-1,5,3,colors[2]);rect(u-1,y-1,3,2,colors[4]);
        if(i%4===1)dot(u-1,y-1,colors[5]);
      }
      line(x-1,peak,x+side*5,peak-6,wood[0],3);line(x,peak,x+side*5,peak-5,wood[4]);
      line(x+side*19,-36,x+side*27,-36,wood[1],3);
    }
    oak(x-19,-35,x+19,-35,3);
    glass(p.loft.x,p.loft.y,11,p.loft.height,false);
  }
  function moss(p){
    const {gable:x,peak,radius}=p;
    for(let j=0;j<64;j++){
      const u=int(-34,34);
      if(u<x-radius-1||Math.abs(u-x)<6)continue;
      const y=Math.min(-36,peak+R(Math.abs(u-x)*(-34-peak)/radius))-1;
      const n=int(2,7);
      rect(u,y,3,n,'#26322b');rect(u,y-1,3,n-2,'#486332');rect(u,y-2,3,2,'#839533');
      dot(u,y-3,rand()<.1?'#ffce77':'#b1b143');
    }
    for(let j=0;j<24;j++)rect(int(-24,-15),p.ridge+int(1,12),int(2,4),2,one(['#57583a','#798038','#424532']));
    ivy(-32,-34,14);ivy(28,-34,11);
  }
  function scaffold(){
    for(let i=-34;i<=32;i+=33)beam(i,-46,i,-2,2);
    beam(-38,-31,36,-31,2);beam(-34,-12,-1,-30,1);
    for(let i=0;i<=2;i++)rect(-33,-6-i*4,16-i*3,4,wood[1]);
    for(let i=0;i<=2;i++)oval(-18-i*3,-4-i*4,2,2,wood[4]);
    for(let i=0;i<10;i++)rect(17+i*.68,-39+i*4,9,2,wood[4]);
    for(let i=0;i<=8;i+=8)beam(16+i,-40,23+i,-1,1);
  }
  function cottage(h){
    const {style=0,build:b}=h,p=profile(h),colors=shakes[F(style/2)]||shakes[0];
    return get('house'+style+'-'+b,124,106,()=>{
      ctx.translate(60,104);seed=3004+style*73;
      cottageWalls(p,b);
      // Reuse the same foundation and stonework as each course goes up.
      seed=733+style;
      fieldstone(-32,-6,65,8);
      if(b===1)return;
      if(b>=4){
        glass(downstairs.x,downstairs.y,11,downstairs.height,false);
        rect(-25,-11,17,4,wood[0]);rect(-24,-10,15,2,wood[3]);
        door();
      }
      if(b>=5&&b<7){
        beam(-36,-34,35,-34);beam(-36,-34,-25,p.ridge);
        beam(-25,p.ridge,24,p.ridge);beam(24,p.ridge,35,-34);
        for(let i=-20;i<=20;i+=10)beam(i-5,-34,i,p.ridge,2);
      }
      if(b>=6){
        const {chimney:x,top:y}=p;
        rect(x-1,y,12,40,roofInk);fieldstone(x,y,10,38);
        rect(x-2,y-3,14,5,roofInk);rect(x-1,y-2,12,2,colors[3]);rect(x-1,y-3,12,1,colors[5]);
      }
      if(b>=7)shakeRoof(p,colors);
      if(b>=5)gable(p,colors,b);
      if(b>=8){rect(-3,-28,21,3,wood[0]);rect(-2,-28,19,1,colors[4])}
      if(b<10){scaffold();return}
      moss(p);
      rect(18,-28,5,2,wood[1]);rect(20,-27,1,4,ink);
      logs(30,-2);
      if(p.stone)barrel(-38,-2);else logs(-48,-2);
    });
  }
  function snowyRoof(h){
    const p=profile(h),front=h.build>=8;
    return get('snow'+p.gable+front,124,106,()=>{
      ctx.translate(60,104);
      const {peak,gable:x,ridge,chimney,top}=p;
      const cut=front?gableOffset(p,ridge-peak)+3:0;
      for(let u=-27;u<=26;u++){
        if((front&&Math.abs(u-x)<=cut)||(u>=chimney-1&&u<=chimney+10))continue;
        rect(u,ridge-4,1,4,'#a4bdca');rect(u,ridge-4,1,u%7===0?3:2,'#edf8f9');
      }
      rect(chimney-2,top-5,14,2,'#eef9ff');
      if(front)for(const side of [-1,1]){
        for(let i=0;i<=-34-peak;i++){
          const u=x+side*gableOffset(p,i);
          rect(u-2,peak+i-4,5,4,'#a1bed1');rect(u-1,peak+i-5,3,3,'#f0faff');
        }
      }
      rect(-25,-14,17,3,'#e5f4fa');rect(-2,-29,19,2,'#ecf9fb');
    });
  }
  function millingHouse(){
    // Shingle roof, sailcloth and a railed gallery.
    const trim=['#362939','#543941','#76514a','#976553','#c8855c','#f6c083'];
    for(let j=0;j<=62;j++){
      let r=R(22-j*.12);
      rect(-r,-j,r*2+1,1,roofInk);
      rect(1-r,-j,r*2-2,1,'#55454a');
      rect(1-r,-j,r*1.42,1,'#886e61');
      rect(2-r,-j,r*.5,1,'#aa907a');
      if(j%4===1)for(let i=0;i<5;i++)rect(int(-r+2,r-6),-j,int(2,5),2,'#665554');
    }
    fieldstone(-21,-8,42,10);
    for(const s of [-1,1]){
      oak(s*20-1,-7,s*13-1,-58,3);
      oak(s*17,-15,s*6,-29,3);
      oak(s*14,-23,s*26,-31,3);
      oak(s*13,-55,s*6,-42,2);
    }
    oval(0,-15,7,7,wood[0]);rect(-7,-16,15,15,wood[0]);
    for(let k=-5;k<=5;k++){
      const start=-15-R(Math.sqrt(26-k*k));
      rect(k,start,1,-1-start,wood[k%3?2:1]);dot(k,start,wood[4])
    }
    for(let y of [-14,-7])rect(-5,y,6,1,wood[0]);
    dot(3,-10,wood[5],2);
    glass(-3,-48,7,10,true);
    oak(-26,-32,24,-32,4);
    for(let i=-24;i<=24;i+=4)rect(i,-39,2,8,wood[1]);
    rect(-26,-40,52,2,wood[1]);rect(-26,-40,52,1,wood[4]);
    for(let j=-24;j<21;j+=7)if(j%2)ivy(j,-33,int(5,16));
    roof(-22,-84,44,25,trim,true);
    rect(-23,-61,46,3,wood[1]);rect(-22,-61,44,1,trim[4]);
    rect(0,-98,1,16,wood[1]);dot(-1,-99,'#ffc078',3);
  }
  // Keep the mast fixed. The pennant slackens as the wind changes sides.
  function pennant(t,wind){
    const pull=clamp(wind*3,-1,1),phase=t*7+S(t*2);
    for(let i=1;i<=17;i++){
      const x=R(i*pull),wave=S(phase-i*.48);
      const y=-95+R(i/17*(6-5*Math.abs(pull)+(1+Math.abs(wind))*wave));
      const h=Math.min(3,Math.ceil((18-i)/2));
      const shade=wave<-.3?'#964542':'#bd5240';
      rect(x,y,1,h,shade);rect(x,y+6-h,1,h,shade);
      dot(x,y,'#e88454');
      if(i===5||i===6)rect(x,y+2,1,2,'#fff0a5');
    }
  }
  function rotor(){
    ctx.translate(45,104);
    for(let j=0;j<4;j++){
      const r=j*PI/2;
      const pt=(u,v)=>[R(C(r)*u-S(r)*v),R(-59+S(r)*u+C(r)*v)];
      poly([pt(10,0),pt(39,0),pt(39,8),pt(10,5)],'#fff1b9');
      for(let i=10;i<40;i+=5)line(...pt(i,0),...pt(i,5+(i-10)/10),'#bf8151');
      for(const d of [12,35]){
        line(...pt(d,0),...pt(d,d===12?5:7),'#a54934',2);
        line(...pt(d+2,0),...pt(d+2,d===12?5:7),'#c2814d');
      }
      line(...pt(10,2),...pt(39,3),'#deb574');
      line(...pt(10,5),...pt(39,8),'#9d5232');line(...pt(0,0),...pt(41,0),wood[0],3);line(...pt(0,0),...pt(41,0),wood[3],1);
    }
  }
  function windmill(angle,snow,t,wind){
    ctx.save();ctx.translate(220,-16);
    blit(get('mill',88,124,()=>{
      ctx.translate(44,123);seed=139;millingHouse();
    }),-44,-123);
    pennant(t,wind);
    if(snow){
      ctx.globalAlpha=snow;
      for(const side of [-1,1])line(0,-88,side*22,-63,'#e7f4f8',3);
      rect(-26,-42,52,2,'#eff7f9');ctx.globalAlpha=1;
    }
    // Rotate one cached set of sails around the axle at display rate.
    ctx.translate(0,-59);
    ctx.save();ctx.rotate(angle+.36);ctx.imageSmoothingEnabled=true;
    blit(get('sails',90,90,rotor),-45,-45);
    ctx.restore();
    oval(0,0,5,5,wood[0]);oval(0,0,3,3,wood[3]);dot(-1,-1,'#f8dd95',2);
    ctx.restore();
  }
  // The same shell highlights follow the eggs from straw to basket.
  const shell={d:'#493044',s:'#baa2a0',c:'#ffe2ba',w:'#fffef2'};
  function egg(x,y){
    sprite(['..d..','.dwd.','dwwwd','dwwcd','dwccd','dccsd','.ddd.'],shell,x-2,y-3);
  }
  function nest(n){
    // Only five eggs are visible. Extra eggs change the count in the tooltip.
    blit(get('nest'+Math.min(n.eggs,5),20,18,()=>{
      ctx.translate(10,15);nestArt(n.eggs);
    }),n.x-10,G(n.x)-15);
  }
  function nestArt(eggs){
    const x=0,y=0,straw={d:'#3c2330',b:'#824027',o:'#ca7328',y:'#f6b639',w:'#fff09a'};
    oval(x,y,9,1,'#29152880');
    sprite(['..y....o.....w..o..','o..oyywowyyoy.oy..w','.yobbbobbbbbbooyyo.','..obdddbdddbdddbo..','..dbbbbbbbbbbbbbd..'],
      straw,x-9,y-8);
    // Draw a second row behind the front clutch. The tooltip gives the exact total.
    if(eggs>3)egg(x-2,y-11);
    if(eggs>4)egg(x+2,y-11);
    if(eggs>1){egg(x-(eggs>2?5:3),y-8);egg(x+(eggs>2?5:3),y-8)}
    if(eggs===1||eggs>2)egg(x,y-8);
    sprite(['w..y............o.w','.yoywyo..ywyoywyoy.','..booyywwyoyyooob..','.odyboobboyoobybdo.','...dbbyoobybyobd...','.....ddddddddd.....'],
      straw,x-9,y-6);
  }
  function crops(w,t,left,right){
    seed=651;
    for(let c of w.crops){
      const {x,type,growth}=c;
      if(x<left-9||x>right+9){
        // Each growing stalk consumes a height and a colour. Keep later
        // plants identical as the camera pans past their neighbours.
        if(growth)for(let i=0;i<8;i++)seed=nextSeed(seed);
        continue;
      }
      const y=G(x),sway=S(t*2+x)*1.4;
      rect(x-3,y-2,7,5,'#5d3827');rect(x-3,y-1,7,2,c.water>.28?'#85452c':'#ba6937');
      if(!growth)continue;
      for(let j=-3;j<=3;j+=2){
        const h=R((type==='Wheat'?19:11)*growth*rand()*.5+(type==='Wheat'?13:9)*growth+2);
        const u=x+j+sway,b=y-h;
        streak(x+j,y-2,u,b,type==='Wheat'?'#d5801d':'#517826');
        streak(x+j,y-2,u+2,b+3,one(['#7bac26','#85b12a','#9cc42a']));
        if(growth>.37){
          if(type==='Wheat'){
            rect(u-1,b,2,5,'#f09f26');rect(u,b-1,1,5,'#ffe14c');dot(u+1,b+2,'#fff19f');
          }else{
            oval(u,b,2,2,'#78b921');
            dot(u,b-2,'#cae64b');if(type==='Tomato'&&growth>.6)oval(u,b+3,2,2,'#ef4132');
          }
        }
      }
      if(type==='Pumpkin'&&growth>.35){oval(x,y-4,5,4,'#c05319');oval(x-1,y-5,3,3,'#ff931a');rect(x-1,y-8,1,5,'#ffd338');rect(x,y-10,2,3,'#538623')}
      if(type==='Carrot'&&growth>.43){oval(x,y-2,2,2,'#ff8627');dot(x-1,y-3,'#ffdf66')}
    }
  }

  // The entire mine is fixed. Only the light, winch and surface stock change.
  const looseIron=['#666379','#aaa5a5','#ffd394','#fff8db','#d78546'];
  const buriedIron=['#413645','#66535a','#887369','#a18a75','#714737'];
  function oreRock(x,y,size,colors=looseIron){
    oval(x,y,size,size*.7,'#1d1829');
    oval(x,y-1,size-1,Math.max(1,size*.7-1),colors[0]);
    rect(x-size+2,y-2,size,2,colors[1]);
    rect(x-1,y-2,size,1,colors[2]);
    dot(x-2,y-3,colors[3]);
    dot(x+1,y,colors[4]);
  }
  function post(x,y,k){
    rect(x,y,4,k,wood[0]);rect(x+1,y,2,k-1,wood[2]);
    rect(x+1,y,1,k-3,wood[3]);
    for(const offset of [1,k-4]){
      rect(x,y+offset,4,2,'#423442');dot(x+1,y+offset,'#afb3a1');
    }
  }
  function mineArt(m){
    const x=Glenmoss.pitX;
    for(const d of m.drives){
      const side=Math.sign(d.offset),y=d.level,vein=x+d.offset+side*14;
      const length=d.dug+10;
      const left=side===1?x:x-length;
      rect(left,y-28,length,32,'#1b1625');
      for(let i=1;i<=length;i++){
        const u=x+i*side;
        const top=y-26+R(1.2*S(i*.45)+1.4*C(i*.8));
        rect(u,top-3,1,4,'#3c2831');
        rect(u,top,1,y-top,'#181625');
        if(i%9<4)rect(u,y-11+R(S(i*.9)*3),1,4,'#221c2e');
        if(i%13<6)rect(u,y-21+R(C(i*.66)),1,3,'#211c2d');
        rect(u,y-1,1,4,i%6?wood[1]:wood[0]);
        rect(u,y-1,1,1,i%6?wood[3]:wood[1]);
        if(i%7===1)dot(u,y-2,'#817271');
      }
      // A timber frame every few strides.
      for(let i=24;i<length-4;i+=31){
        const u=x+side*i;
        post(u-2,y-25,25);
        for(let s of [-1,1])line(u,y-17,u+6*s,y-24,wood[2],2);
        rect(u-9,y-26,19,3,wood[1]);rect(u-9,y-26,19,1,wood[3]);
      }
      // Recess the ore in the rock. Keep loose iron bright on the cart and at the hoist.
      for(let i=0;i<9;i++){
        const u=vein+side*(R(3*S(i*2.31))+F(i*.8));
        oreRock(u,y-4-i*2,i%3+3,buriedIron);
      }
      rect(left,y-29,length,33,'#05061895');
    }
    const bottom=m.depth;
    rect(x-9,0,19,bottom+2,'#100e1b');
    for(const s of [-1,1]){
      for(let y=3;y<=bottom-25;y++)rect(x+s*9-1,y,3,1,y%7?'#372334':'#5c3839');
      rect(x+s*5-1,-4,3,bottom+4,wood[1]);rect(x+s*5,-4,1,bottom+3,wood[4]);
    }
    for(let y=0;y<bottom;y+=5){
      rect(x-5,y,11,2,wood[1]);rect(x-5,y,11,1,wood[3]);
      dot(x-5,y,'#e4c687');dot(x+5,y,'#e4c687');
    }
    grad(0,bottom,['#08061800','#08061888','#080618b0'],x-10,21);
    // Surface hoist and pithead.
    for(const s of [-1,1]){
      post(x+8*s-2,-19,21);
      line(x+s*8,-11,x+s*2,-18,wood[2],2);
      rect(x+s*9-3,0,7,3,'#766470');
    }
    rect(x-12,-21,25,4,ink);rect(x-11,-20,23,2,wood[3]);
    oval(x,-19,4,4,ink);oval(x,-19,3,3,'#72646c');oval(x,-19,2,2,ink);
    rect(x+3,-17,1,17,'#c79752');
  }
  function mine(m,t,viewLeft,viewRight){
    const x=Glenmoss.pitX,left=x-m.drives[1].dug-34,right=x+m.drives[0].dug+34;
    if(viewLeft>=right||viewRight<=left)return;
    blit(get('mine',right-left,m.depth+32,()=>{
      ctx.translate(-left,26);mineArt(m);
    }),left,-26);
    const angle=t*1.9;
    line(x-2*C(angle),-19-2*S(angle),x+2*C(angle),-19+2*S(angle),'#e5b26b');
    for(let j=0;j<Math.min(4,m.ore);j++)oreRock(x+10+j%2*4,-2-F(j/2)*4,3);
  }
  function miner(a,t,steps){
    const task=a.task,work=task.phase==='extract';
    const climb=a.move&&(task.phase==='down'||task.phase==='up');
    // Helmet with an amber lamp.
    rect(-6,-22,12,5,ink);rect(-4,-23,8,1,ink);
    rect(-5,-21,10,3,'#d47b29');rect(-4,-22,8,2,'#ffc04b');
    rect(-7,-18,15,2,ink);rect(-6,-18,13,1,'#ffcc53');
    rect(3,-22,4,5,'#453147');rect(4,-21,3,3,'#fff7ac');
    glow(6,-20,9,'#ffd03aa0');
    if(climb){
      const reach=R(C(steps*PI)*3);
      for(const s of [-1,1]){
        const y=-9+reach*s;
        line(s*4,-9,s*5,y,ink,2);rect(s*5,y,2,2,'#ffc987');
      }
    }else if(work&&!a.move){
      const phase=((task.work||0)%6)/6;
      const angle=-1.86+2.42*(.5-.5*C(PI*phase*1.52));
      const u=5+R(9*C(angle)),v=-9+R(10*S(angle));
      line(3,-8,u,v,ink,3);line(4,-8,u,v,wood[4],1);
      for(let i=-5;i<=5;i++){
        const bend=i*i*.1;
        const x=u+i*S(angle)-bend*C(angle),y=v-i*C(angle)-bend*S(angle);
        dot(x-1,y-1,ink,3);
      }
      for(let i=-5;i<=5;i++){
        const bend=i*i*.1;
        dot(u+i*S(angle)-bend*C(angle),v-i*C(angle)-bend*S(angle),i<0?'#f2fafe':'#a9b9cd',i%5?2:1);
      }
    }
  }


  // Hair and highlights follow a resident through job changes. The remaining
  // colors belong to the uniform (shirt, trim, deep shade and hat).
  const outfits=[
    ['#b94a29','#ef8834','#ec5231','#fcb64c'],
    ['#71362c','#b05a2f','#278590','#99d7b3','#1e4f59','#c78037'],
    ['#533338','#8b4733','#397450','#9cb760'],
    ['#322637','#554056','#528848','#c8d164','#283d36','#85a247'],
    ['#ac4223','#fc7d2c','#87486d','#da91a2'],
    ['#714432','#e4943e','#be6a35','#f7c763'],
    ['#684031','#a25734','#b64446','#ec8b73','#522e34','#c78037'],
    ['#472533','#713a40','#316967','#8dc4a5']
  ];
  // Visitors keep a crystal and a split travelling cloak. Their colors and
  // silhouette depend only on the login name, even on a different server.
  const cloaks=[
    ['#7943a7','#ce91e3','#472863','#9853b6'],['#227a80','#86ded3','#174458','#3ca8a6'],
    ['#ad3847','#ff9981','#61243c','#d85755'],['#3063ae','#98cbff','#203b77','#5587ca'],
    ['#58823b','#cbdf79','#2a4936','#80aa49'],['#b56124','#ffce76','#70362c','#e18b39'],
    ['#a23c78','#ffa2ce','#622859','#cf5d9b'],['#54657b','#c2d9e7','#2d334d','#7e94a9'],
    ['#29795b','#92e5a6','#153f3d','#42aa79'],['#6754ae','#b3a6ff','#392e68','#8778de']
  ];
  const headwear=[
    ['....######....','...#lAAatt#...','..#AAAttaat#..','.#Atttaccggo#.',
     '.#tvaacovvvv#.','#taavo#.....#.','#aavc#.......','#avvc#.......',
     '#avvc#.......','.#vvc#.......','.#vvc#.......','..###........'],
    ['.#lcc#..###...','..#cc##AAt#...','...#cAAtatt#..',
     '..#aaataaat#..','.##vcccccgg##.','#taaaaaaaaatt#','.############.'],
    ['..####........','.#tAaa####....','.#av#tAaat#...','#av#tAaaatt#..',
     '#v##aaavvvv#..','.##cccccccgo#.','..##########..'],
    ['.....#lcc#....','....##ccv#....','...#tAatt##...',
     '..#AAtatata#..','..#taaavvaa#..','.#cAccccccgc#.','..##########..'],
    ['....#######...','...#AtAAtaa#..','..#Ataaataaa#.','..#aatavvvvv#.',
     '..#ccccccggo#.','.#av########..','#aa#..........','#vc#..........','.##...........']
  ];
  const visitorLooks=new Map();
  function visitorLook(name){
    if(typeof name!=='string')return null;
    if(visitorLooks.has(name))return visitorLooks.get(name);
    let state=2166136261;
    for(const ch of name.normalize('NFC').trim().replace(/ +/g,' ').toLowerCase()){
      state=Math.imul(state^ch.codePointAt(0),16777619);
    }
    function pick(list){
      state=nextSeed(state);
      return list[F(state*list.length/4294967296)];
    }
    const [a,A,v,t]=pick(cloaks);
    const [s,S]=pick([['#ae5136','#eb9753'],['#d57949','#ffc37e'],['#88442f','#c77949'],['#d38061','#ffcf97']]);
    const c=pick(['#ffbc50','#a2ffe5','#fff4b5','#ffa7c0','#80cfff','#d4f483']);
    const look={colors:{a,A,v,t,s,S,c},hair:pick(outfits),hat:pick(headwear)};
    if(visitorLooks.size>=12)visitorLooks.delete(visitorLooks.keys().next().value);
    visitorLooks.set(name,look);
    return look;
  }
  const outfit=i=>Number.isInteger(i)&&outfits[i]||outfits[0];
  function youngster(a,t,steps){
    const [hair,shine]=outfit(a.look);
    const baby=a.age<2;
    const bob=a.move?R(Math.abs(S(steps*PI))):0;
    const pal={'#':ink,H:shine,h:hair,s:'#d57949',S:'#ffc37e',w:'#fff1c9',a:a.style===6?'#aa485c':'#278590',A:a.style===6?'#f79786':'#99d7b3'};
    if(baby){
      sprite(['...####...','..#wwww#..','.#whhhhw#.','#whSSSSSw#','#wSs#SS#w#','#wSSssSSw#',
        '.#wwSSww#.','.#AawwAa#.','.#aAwaaA#.','..#aaAa#..','...####...'],pal,-5,-11-bob);
      return;
    }
    const stride=a.move?R(C(steps*PI)*2):0;
    for(const side of [-1,1]){
      const x=side*(2+stride)-1;
      rect(x,-4,3,4,ink);dot(x+1,-2,'#ba7543');
    }
    sprite(['..#####...','.#HHhhh#..','#HHhhHHh#.','#hhhSSSh#.','#hhSSS#SS#','#hsSSS#Ss#',
      '.#hsSSss#.','..##ss##..','..#aAAa#..','.#AaaAaA#.','.#saaaaS#.','..#aAAa#..','..######..'],pal,-5,-16-bob);
    if(a.vigil){
      line(2,-6,6,-10,'#7fab47');dot(5,-11,'#fff9c4',3);dot(6,-10,'#ffc269');
    }else if(a.activityCode==='wildflowers'){
      line(4,-5,7,-10,'#629632');rect(6,-12,3,3,'#fffbc3');dot(7,-11,'#ffab44');
    }
  }
  function grave(g){
    const x=g.x,y=G(x);
    rect(x-6,y-3,13,4,ink);rect(x-5,y-3,11,2,'#71677b');
    sprite(['..#####..','.#lllll#.','#llsssss#','#lsddsss#','#lssssss#','#lsdddds#','#lssssss#','#lsddsss#','#sssssss#','#ddddddd#'],
      {'#':ink,l:'#e4dbd1',s:'#9f99a0',d:'#71687a'},x-4,y-13);
    if(g.pending)return;
    if(g.flowers){
      line(x-5,y-1,x+4,y-2,'#8abd55',2);
      for(let i=-1;i<=1;i++){
        dot(x+i*3-1,y-4+Math.abs(i),i?'#fff4ce':'#f4a6cf',3);
        dot(x+i*3,y-3+Math.abs(i),'#ffc059');
      }
    }
    for(const side of [-1,1]){
      line(x+side*5,y-1,x+side*6,y-5,'#60943f');
      dot(x+side*6-1,y-6,side===1?'#ff8490':'#fff4b3',3);
      dot(x+side*6,y-5,'#ec9429');
    }
  }
  function vigil(f,t){
    const x=f.x,y=G(x);
    for(const side of [-1,1]){
      const u=x+7*side,base=G(u);
      rect(u-1,base-5,3,5,ink);rect(u,base-4,1,3,'#ffeac6');
      glow(u,base-6,10+S(t*7+side),'#ffaf4f9f');
      rect(u-1,base-7,3,2,'#ff9731');rect(u,base-8+R(S(t*9+side)),1,3,'#fffab4');
    }
    // A few light petals drift up from the headstone during the silence.
    if(!f.quiet)return;
    for(let i=0;i<7;i++){
      const k=(t*.25+i/7)%1;
      ctx.globalAlpha=S(k*PI);
      dot(x+R(S(7*k+i)*6+k*6),y-14-R(24*k),i%2?'#fff8ce':'#ffd5df',i%3?1:2);
    }
    ctx.globalAlpha=1;
  }
  function wedding(c,t){
    const age=t-c.wed*.1;
    for(let j=0;j<24;j++){
      const f=(age*.62+j*.19)%1;
      const x=c.x+S(j*25)*24+S(f*6+j)*4,y=G(c.x)-44+f*39;
      dot(x,y,['#fff7d6','#ff8197','#fdb74c'][j%3],j%3===1?2:1);
    }
    const y=G(c.x)-36+S(t*4);
    sprite(['..rr...rr..','.rwwr.rwwr.','rwppprppppr','rwppppppppr','rpppppppppr','.rpppppppr.','..rpppppr..','...rpppr...','....rpr....','.....r.....'],{r:'#872548',w:'#fffbdc',p:'#ff5a79'},c.x-5,y);
  }
  // Local origin at the tip, so a loaded bolt leaves the rail without a jump.
  function bolt(){
    const art=get('bolt',13,3,()=>{
      ctx.translate(12,1);
      rect(-12,-1,11,3,ink);rect(-11,0,10,1,'#ffdb88');
      rect(-12,-1,3,1,'#ff673e');rect(-12,1,3,1,'#f45132');
      rect(-3,-1,3,3,'#83afc7');rect(-3,-1,2,1,'#f8ffff');dot(0,0,'#fffde5');
    });
    ctx.drawImage(art,-12,-1);
  }
  function crossbow(a,t,pal){
    const age=a.shot===undefined?20:Math.max(0,t*10-a.shot);
    const kick=Math.max(0,1-age/1.8),draw=R(8*clamp((age-3)/6,0,1))/8;
    const lever=Math.sin(draw*PI),loaded=age>=11;
    const tilt=(a.move||a.task?.job==='watch') ? .31 : (a.pitch||0)-kick*.12+lever*.4;
    ctx.save();
    ctx.translate(6-R(2*kick),10);ctx.rotate(tilt);
    // Rotate a finished sprite so the individual pixels stay sharp.
    const art=get('crossbow'+draw+loaded+pal.S,24,17,()=>{
      ctx.translate(4,8);
      // Wooden shoulder stock, brass trigger guard, iron rail and steel limbs.
      rect(-4,0,20,4,ink);rect(-4,2,5,3,ink);
      rect(-3,1,17,2,'#9b4825');rect(-3,3,3,1,'#c06b33');
      rect(-3,1,8,1,'#f5a848');rect(5,1,10,1,'#b9dbea');
      rect(3,3,3,2,ink);dot(4,3,'#ffcd52');
      rect(13,0,2,4,'#e68a35');dot(13,1,'#fff393');
      for(const side of [-1,1]){
        const tip=12-R(2*draw),y=side*7;
        line(15,1,14,side*4,ink,3);line(14,side*4,tip,y,ink,2);
        line(16,1,15,side*4,'#96c9e3',1);line(15,side*4,tip,y,'#d7f2ff');
        line(tip,y,R(13-8*draw),0,'#ffebbb');
        dot(tip,y,'#ffb446',2);
      }
      if(loaded){ctx.save();ctx.translate(19,0);bolt();ctx.restore()}
      const grip=R(10-5*lever);
      rect(0,3,4,3,ink);rect(1,3,2,2,pal.S);
      rect(grip-1,3,4,3,ink);rect(grip,3,2,2,pal.S);
    });
    ctx.drawImage(art,-4,-8);
    ctx.restore();
  }
  const taperReach=task=>clamp((task.work-1)/9,0,1);
  const taperTip=task=>R(10+taperReach(task)*(11-(task.lift??11)));
  const {aiming}=Glenmoss;
  const running=a=>a.move&&a.sprinting;
  // The wandering crystal stays visible above tools and the mining helmet.
  function visitorCrystal(a,t){
    const y=-34+R(1.5*S(3*t+a.id));
    glow(0,y+4,12,'#57fff4a0');
    sprite(['...#...','..#w#..','.#wcc#.','#wcccb#','.#cbb#.','..#b#..','...#...'],
      {'#':'#22194b',w:'#ffffff',c:'#69fff3',b:'#288ed9'},-3,y);
    if(S(t*4+a.id)>.5)dot(5,y+1,'#f5fffc');
  }
  const nameHeight=a=>a.down&&!a.downCause?39:Glenmoss.villagerSignal(a)?48:a.fear?45:a.agent?39:28;
  const painColors={'#':ink,w:'#fff6dc',p:'#ff99a0',r:'#ff4359',d:'#b82449'};
  function crackedHeart(x,y,clock,hitAge){
    // Separate the jagged halves on impact and on the pulse.
    const split=hitAge<.24?1:0,beat=split||S(clock*5)>.75?1:0;
    stamp('hurtLeft',[
      '..###...',
      '.#ppp#..',
      '#pwwpr#.',
      '#pwrp#..',
      '#prr#...',
      '#rrr###.',
      '.#rrrrr#',
      '..#rrr#.',
      '...#d#..',
      '....#...'
    ],painColors,x-6-split,y-12-beat);
    stamp('hurtRight',[
      '....###..',
      '...#prr#.',
      '..#prrrd#',
      '.#rrrrrd#',
      '#rrrrrrd#',
      '..#rrrdd#',
      '...#rdd#.',
      '..#rdd#..',
      '.#rdd#...',
      '.#dd#....',
      '.#d#.....',
      '..#......'
    ],painColors,x-2+beat,y-12);
    if(hitAge<.55){
      for(const side of [-1,1]){
        const d=R(8+hitAge*11);
        dot(x+side*d,y-6-R(hitAge*9),'#ff5965',hitAge<.32?2:1);
        dot(x+side*(d-3),y-12-R(hitAge*10),'#ffe6ac');
      }
    }
  }
  const soupColors={'#':ink,w:'#fff9cc',y:'#ffdb63',g:'#f69935',r:'#cb5625',b:'#813043'};
  function supperBowl(x,y,clock){
    stamp('supperBowl',[
      '...#######...',
      '.##wyygygg##.',
      '#wwyyyyyyygg#',
      '.#grrrrrrrb#.',
      '.#rygggrrbb#.',
      '..#rrrbbbb#..',
      '...##ggg##...',
      '....#####....'
    ],soupColors,x-6,y-8);
    for(const side of [-1,1]){
      const phase=clock*4+side;
      const top=3+R(S(phase));
      for(let i=0;i<top;i++){
        const u=x+side*2+R(S(phase-i*1.3));
        dot(u+1,y-9-i,'#693846');
        dot(u,y-9-i,i===top-1?'#ffdb8a':'#fff9da');
      }
    }
  }
  const tiredColors={'#':'#30204b',w:'#fcffff',c:'#a4edff',b:'#729aff'};
  function sleepy(x,y,clock){
    const rise=clock*.66%1,alpha=ctx.globalAlpha;
    stamp('tiredZ',['########','#wwwwww#','.###wc#.','..#wc#..','.#cc#...','.#cb###.','#bbbccc#','########'],
      tiredColors,x-7,y-8);
    ctx.globalAlpha=alpha*Math.min(1,5*rise,5*(1-rise));
    stamp('tiredSmallZ',['######','#wwww#','..#c#.','.#c#..','#bbcc#','######'],
      tiredColors,x+1+R(3*rise),y-9-R(7*rise));
    ctx.globalAlpha=alpha;
  }
  function warningSign(a,t,x,y,speed){
    const sign=Glenmoss.villagerSignal(a,t,speed);
    if(!sign)return;
    const {kind,clock,hitAge}=sign;
    if(a.down&&kind==='hurt')return crackedHeart(x,y-15,clock,hitAge);
    if(!a.down&&(a.fear||a.agent&&!a.vigil))x+=12;
    y-=(a.down?26:a.camping||a.age<13?21:29)+R(S(clock*3));
    if(kind==='hurt')crackedHeart(x,y,clock,hitAge);
    else if(kind==='hunger')supperBowl(x,y,clock);
    else sleepy(x,y,clock);
  }
  function person(a,t,steps=0){
    if(a.age<13)return youngster(a,t,steps);
    if(a.age<18)ctx.scale(.88,.88);
    const visitor=a.agent?visitorLook(a.kind??a.name):null;
    const k=visitor?7:a.style%8, [,,shirt,trim,shadow='#362640',hat=trim]=outfit(k);
    const [hair,light]=a.age>=60?['#998387','#ffe1be']:visitor?.hair??outfit(a.look??k);
    const scared=!!a.fear&&!a.inside,run=running(a);
    // A guard can step backwards while keeping the crossbow on the foe.
    // Reverse the footfalls and lean with travel so the planted boot stays put.
    const stride=a.vx*a.dir<0?-1:1,lean=run?2*stride:0;
    const pace=steps*PI*stride,bob=a.move?R(Math.abs(S(pace))*(run?2:1)):0;
    const tan=[0,5,6].includes(a.look??k);
    const effort=!a.move&&a.task?.work&&['reap','tend','sow','fell','build','repair','collect','gather','water'].includes(a.task.job);
    // The repair hammer lands on the same tick as the chips, sound and health gain.
    const swing=effort&&a.task.job==='repair'?
      (1+C(2*PI*Glenmoss.step*(a.task.work+(t/Glenmoss.step)%1)))*.5:(1-C(t*7))*.5;
    if(effort){
      const bend=2*swing;
      ctx.translate(R(bend*.9),R(bend*1.1));
    }
    const pal={'#':ink,a:shirt,A:trim,v:shadow,t:hat,h:hair,H:light,d:'#473149',
      b:'#68342b',e:'#a45731',f:'#d58144',g:'#ffcf73',l:'#ffedc0',i:'#cb9a72',
      w:'#fff7d7',J:'#381e2b',o:'#e18e36',y:'#ffe184',
      p:'#e88658',s:tan?'#ae5136':'#d57949',S:tan?'#eb9753':'#ffc37e'
    };
    if(visitor)Object.assign(pal,visitor.colors);
    // The planted boot travels backwards relative to the body by exactly
    // the distance walked. The other boot lifts until the next footfall.
    const ladder=a.move&&a.depth&&!a.vx;
    const reach=a.move?(1-2*Math.abs(steps%2-1))*Glenmoss.footLength(a,ladder)/2:0;
    for(const j of [-1,1]){
      const x=j*(ladder?2:a.move?R(reach):2)-2;
      const lift=ladder?R(3+j*reach):a.move?R(Math.max(0,j*S(pace))*(run?3:2)):0;
      const y=-4-lift;
      // Keep the trouser legs connected as the coat rises over the boots.
      if(a.move){
        const hip=lean+j;
        line(hip-1,-6-bob,x+1,y,ink,2);
        line(hip,-6-bob,x+2,y,pal.b);
      }
      rect(x,y,4,4,ink);rect(x+1,y+1,2,2,'#85412d');dot(x+1,y+1,'#b16a3c');dot(x+2,y+2,'#9d5438');dot(x+3,y+3,ink);
    }
    const helping=a.task?.job==='rescue'&&!a.move;
    ctx.save();ctx.translate(-6+(run?lean:helping?2:scared?R(S(t*23)):0),-21-bob+(helping?4:scared&&!run?3:0));
    // Shift the head down by whole pixels to keep the bowed pose crisp.
    const reading=a.agent&&a.resting;
    const bow=a.vigil?2+R(S(t*2+a.id)*.65):reading?1:0;
    if(a.agent){
      // Keep the hem visible as the two tails swing past the boots.
      const sway=a.move?R(1.5*S(pace)):0;
      sprite(['.....#####','....#Ataa#','....#taav#','...#Aaaav#','...#aavvv#',
        '..#tavvaa#','..#aavva#.', '.#cooccc#.','#vav##va#.','###...##..'],pal,-4+sway,9);
    }
    stamp('coat'+k+pal.s+pal.a,[
      '...#Abgaa#..',
      '..#lAbAla#..',
      '..#i#abAa#..',
      '..#a#vaabv#.',
      '..#s#abgoe#.',
      '..###aaAav#.',
      '...#######..'
    ],pal,0,10);
    if(bow)ctx.translate(reading?1:2,bow);
    stamp('face'+hair+pal.S,[
      '...######...',
      '..#HhhHHh#..',
      '.#HHhHhhhJ#.',
      '.#HhhhJhJJ#.',
      '.#hhJsssJs#.',
      '.#hhssS#SS##',
      '.#hJsSS#SlS#',
      '.#JhsppSSSS#',
      '..#JsSSSSs#.',
      '...##sss##..'
    ],pal);
    if((k===1||k===6)&&a.task?.job!=='mine'){
      sprite(['....######....','...#lygyot#...','...#bebbbb#...','.##gglyyggg##.','#tgogotttotgo#','.############.'],pal,-1,-3);
    }
    if(k===3||k===2){
      sprite(['.....####...','..###Atat#..','.#AtaaAtta#.','#av#vabbbe#.','###v#######A'],pal,-1,-2);
    }
    if(k===4){rect(0,7,3,6,ink);rect(1,7,2,5,hair);dot(0,4,'#fffdd9',2);dot(1,5,'#f5579a')}
    if(k===0)rect(2,3,8,1,'#942d23');
    if(a.age>=50){rect(2,4,2,3,'#c1bcca');dot(3,4,'#fff2db')}
    if(a.age>=60){line(4,5,8,5,'#eee0c4');dot(7,6,ink);dot(6,7,'#c4745c')}
    if(k===5)sprite(['....####....','..##oooo##..','.#oyyyyyo#..','.#ooooooo##.','############'],pal,0,-2);
    if(visitor){
      if(a.task?.job!=='mine')sprite(visitor.hat,pal,-1,-3);
      rect(2,10,8,2,ink);rect(3,10,6,1,pal.c);dot(7,10,pal.o,2);dot(7,10,'#8effef');dot(5,10,pal.a);
    }
    if(a.cause){
      rect(7,5,2,1,pal.S);rect(7,6,3,1,ink);
    }
    if(bow){
      rect(7,5,2,1,pal.S);rect(7,6,3,1,ink);
      if(reading){dot(7,6,pal.S);dot(9,7,ink)}
      else if(bow>1)dot(8,7,'#a7e4ff');
      ctx.translate(reading?-1:-2,-bow);
    }
    const task=a.task,job=task?.job,working=!!task?.work&&!a.move&&!aiming(a);
    const armed=a.style===3&&!scared&&(aiming(a)||job==='hunt'||job==='watch');
    const free=a.move&&!a.load&&!armed&&!ladder&&!scared&&job!=='rescue'&&job!=='douse'&&job!=='relight';
    const hand=free?9+R(C(pace)*2):9;
    if(free)line(9,11,hand,13,ink,3);
    rect(hand,12,3,4,ink);rect(hand+1,13,2,2,pal.S);dot(hand+1,14,pal.s);dot(hand+1,12,pal.i);
    if(a.vigil){
      // Fold both hands around a white flower.
      line(10,13,14,11,ink,4);line(10,13,14,11,pal.S,2);
      line(12,14,15,7,'#669b48',2);rect(15,9,3,2,'#99c662');
      rect(13,7,5,2,'#fff7d2');rect(14,5,2,6,'#fffcf0');rect(14,7,2,2,'#ffa845');
    }else if(reading){
      // In profile the pages face the reader, with the leather cover
      // tilted up from the supporting hand. The whole pose mirrors together.
      sprite([
        '.....###....',
        '....#www##..',
        '....#wppww#.',
        '...#wwrrpp##',
        '...#wpbrrro#',
        '..#wwbrorv#.',
        '..#wpbroov#.',
        '.#wwbrorv#..',
        '.#wprrrrv#..',
        '.#pbboov#...',
        '..######....'
      ],{'#':ink,w:'#fff9da',p:'#eac688',b:'#75333c',r:'#b4473d',v:'#562238',o:'#ffcc55'},10,5);
      const turn=(t+a.id)%5;
      if(turn<.65){
        const f=PI*turn/.65;
        line(13,12,16+R(3*C(f)),7-R(4*S(f)),pal.w);
      }
      line(9,13,13,14,ink,3);line(10,13,13,14,pal.S,2);
      rect(13,13,2,2,pal.S);dot(15,14,pal.s);
    }else if(armed){
      crossbow(a,t,pal);
    }else if(job==='rescue'){
      if(helping){
        // Kneel, reach forward and wrap a bandage.
        const y=11+R(S(t*9)*2);
        line(7,11,14,y,ink,4);line(7,11,14,y,pal.S,2);
        rect(13,y-1,6,4,ink);rect(14,y,4,2,'#fff6cf');dot(16,y,'#bba897');
      }else{
        sprite(['..####..','..#..#..','########','#aaawaa#','#aawwwa#','#aaawaa#','########'],
          {'#':ink,a:'#478477',w:'#fff8c9'},9,10);
      }
    }else if(job==='relight'){
      // Lift a burning taper from the hand to the lantern wick.
      const tip=taperTip(task),grip=14-R(taperReach(task)*3);
      line(9,13,12,grip,ink,3);line(9,13,12,grip,pal.S,2);
      line(12,grip+2,16,tip,ink,2);line(12,grip+1,16,tip,'#f5c782');
      rect(11,grip,3,2,pal.S);
      glow(16,tip-1,9,'#ff992277');
      rect(15,tip-2,3,3,'#ff7727');rect(16,tip-3-R(S(18*t)),1,4,'#fff087');
      dot(16,tip-1,'#fffce5');
    }else if(job==='douse'){
      const full=task.phase==='carry',pour=full&&task.work>=3;
      const lift=pour?8:full?2:0;
      line(10,13,15,12-lift,pal.S,2);
      ctx.save();ctx.translate(15,15-lift);
      if(pour)ctx.rotate(1.95);
      line(-4,0,0,-6,ink);line(0,-6,4,0,ink);
      sprite(['###########','#ggggggggg#','.bwooobob#.','.bbbbbbbb#.','..#wooob#..','..#######..'],
        {'#':ink,g:full&&!pour?'#71efff':'#5a3a3a',w:'#ffce70',o:'#bf732d',b:'#563030'},-5,-2);
      ctx.restore();
    }else if(a.load==='ore'){
      rect(-10,10,9,9,ink);rect(-9,10,7,7,wood[2]);rect(-9,13,7,2,wood[4]);
      oreRock(-8,10,3);oreRock(-4,9,3);
    }else if(a.load==='wood'){
      for(let j=0;j<3;j++){
        rect(8,7+j*4,12,5,wood[0]);rect(9,8+j*4,10,3,wood[3]);
        rect(16,8+j*4,3,3,wood[5]);dot(17,9,wood[2]);
      }
    }else if(a.load==='eggs'){
      const count=a.cargo.amount;
      if(count>1){egg(10,11);egg(17,11)}
      if(count!==2)egg(14,count===3?10:11);
      sprite(['.###########.','#yyyyyyyyyyy#','.boobobobobb.','..byoyoyoyb..','...bbbbbbb...','....#####....'],
        {'#':ink,b:'#783c2f',o:'#db7935',y:'#ffcb66'},7,13);
    }else if(a.load==='food'){
      sprite(['...#gg#....','..oggyyrg..','.rogyrroo#.','##rrrryy###','#bbbbbbbbb#','.booooooob.','.babababab.','..#######..'],{'#':ink,g:'#6cb42c',r:'#ed4934',y:'#ffdf55',o:'#ffa734',b:'#713628',a:'#de833e'},8,10);
    }else if(a.load==='meat'||a.load==='fish'){
      if(a.load==='meat')haunch(8,9);
      else sprite(critters.Trout,{'#':ink,g:'#3f8d98',w:'#fff2ae',c:'#76e6ea'},8,11);
    }else if(working&&job==='fish'){
      line(10,14,23,2,'#47282e');line(11,14,24,2,'#ffb858');
      line(24,2,24,36,'#ffffffaa');dot(24,35,'#e4442c',2);
    }else if(working&&(job==='reap'||job==='tend')){
      const x=R(19-swing*8),y=R(8+swing*9);
      line(9,13,x,y,ink,2);line(10,13,x,y,'#f3ab58');
      sprite(['..####.','.iwwwi#','.....wi','.....wi','....iw#','..iiw#.','..##...'],{'#':ink,w:'#ffffec',i:'#87bdd1'},x-2,y-6);
      if(swing>.5)line(x+4,y-2,x+7,y-6,'#ffffeeb8');
    }else if(working&&job==='water'){
      sprite(['..####......','.#....#.....','.#######..ii','#cbbbbbb.ii.','#cbbbbbbii..','#cbbbbbb#...','.#######....'],{'#':ink,b:'#4272a4',c:'#6fc3ec',i:'#c1f0ff'},9,9);
      for(let j=0;j<6;j++)dot(19+j%3,13+(j*3+t*13)%7,'#8deaff');
    }else if(working&&job==='gather'){
      const y=R(12+4*swing);
      line(9,12,15,y,ink,3);line(10,12,15,y,pal.S,2);
      if(a.task.work>6)egg(16,y-2);
    }else if(working&&(job==='sow'||job==='pick'||job==='eat'||job==='collect')){
      const y=R((job==='pick'?-3:job==='eat'?6:16)+4*swing);
      line(9,12,13,y,ink,3);line(10,12,13,y,pal.S,2);
      if(task.cones){
        oval(14,y,2,3,'#83452c');dot(13,y-1,'#efc481');dot(14,y+1,'#dea25e');
      }else if(job==='pick'||job==='eat')oval(14,y,2,2,'#ff5736');
      if(job==='sow')for(let j=0;j<3;j++)dot(14+j*2,y-1,'#ffcd61');
    }else if(working&&['build','repair','fell'].includes(job)){
      const x=R(8+11*swing),y=R(1+11*swing);
      line(10,14,x,y,ink,3);line(11,14,x+1,y,'#df9248');
      if(job==='fell'){
        sprite(['..###...','...#ii#.','...#iww#','####iww#','...#iww#','..#iiw#.','..###...'],{'#':ink,i:'#6593ad',w:'#c5f2f0'},x-2,y-3);
      }else{
        rect(x-2,y-3,9,6,ink);rect(x-1,y-2,7,4,'#7592a6');rect(x,y-2,6,1,'#e7fbff');rect(x+4,y-2,2,4,'#c4e4ec');
      }
    }

    if(k===3){rect(1,11,6,6,ink);rect(2,12,4,4,'#76402a');rect(2,12,4,1,'#bf7740');dot(4,13,pal.g);dot(2,15,'#512d2e')}
    if(scared){
      // Wide eyes, open mouth and a raised arm. Droplets trail the sprint.
      rect(6,5,3,3,'#fffde2');rect(8,5,1,2,ink);rect(8,8,2,2,'#7a2f3a');
      if(!a.load){
        const reach=run?R(S(pace)*3):1;
        line(9,13,13,10+reach,ink,3);line(10,13,13,10+reach,pal.S);
        dot(13,9+reach,pal.S,2);
      }
      for(let j=0;j<2;j++){
        const f=(t*2+j*.5)%1;
        dot(-2-R(f*6),R(5+8*f*f),'#78d8ff',2);dot(-2-R(f*6),R(5+8*f*f),'#f5ffff');
      }
    }
    ctx.restore();
  }
  const critters={
    Rabbit:['...##.##...','...#w##w#..','...#p##p#..','...#p##w#..','..##wwwww#.','.#wwwiw#w#.','#i#wwwwwis#','.##wssss##.','..##.###...'],
    Deer:[
      '.............i....s....i..',
      '.............s.s..s.i..s..',
      '.............sss..h.s.ss..',
      '..............bh..h.ssh...',
      '...............bb.hbb.....',
      '............##..#b#b.##...',
      '............#sh######s#...',
      '.............#bhasash#....',
      '..............#bhhh#hh#...',
      '..............#bhhs##sh##.',
      '.............#bhhhswiww##.',
      '............#bhhhhwi###...',
      '.#..########bhhhhsi#......',
      '.w##sssasaahhhbhsi#.......',
      '.#ihhhhahhhhhhbhsi#.......',
      '..#shahhhsahhhhbs#........',
      '..#shhhbhhhhhhhbb#........',
      '..#bhhbbbhbbbhhbb#........',
      '...#hhbissiiibbhb#........',
      '...#bb#########bb#........'
    ],
    Hen:['.....rrr..','....#wrw#.','w#..#ww#w#','#ww##wwwoy','.wwsiswwr.','.#wwwww#..','..#sss#...','...o.o....'],
    Fox:['............#..#','..##.......#o##o','.#ww#.....#aooo#','.wooo######oo#o#','..aooaooooooiws#','...#rrrrooiww##.','.....#o#..#o#...','.....##...##....'],
    Sheep:['...wwwww.....','..wiwwwiw....','.wwsswwwwww##','wssiwwiww#kk#','.wwwwwsww#b#w','.swwsswws#bb#','..sssssss##..','..#b#..#b#...','..##...##....'],
    Squirrel:['.####.....','.#oo#..#..','#or##.#o#.','#o##.#oo##','#ro##oo#o#','.#rooows#.','..#ooww#..','...####...'],
    Boar:['....####..#..','..##hhhh##hh.','.#bbrbbbbbbb#','#bbrrrbbb#bb#','.#bbbbbbbwwpp','..#b#####bw..','..##....##...'],
    Frog:['.##.##.','.g#gg#.', '#ggggg#','g#gyyg#','##.##..'],
    Bluebird:['....#cc#..','...#Lc#c#y','cc#ddcccy.','.#cccww#..','..####....'],
    Trout:['g....###...', 'gg##gggg##.', '.gggccccc#c','gg##wwwww#.','g....###...'],
  };
  const pal={'#':'#251c31',r:'#983628',o:'#e5732d',b:'#8e4b2f',s:'#d6a370',w:'#fff1ca',g:'#96ad38',t:'#37653a',c:'#4fb8c5',d:'#3c5171',v:'#9555c8',p:'#eb9082',y:'#ffca42',a:'#edb456',i:'#ffdc9b',k:'#442e33',h:'#a6633f',L:'#c8eff1'};
  // The osprey releases the fish over the water and continues to the
  // opposite edge. Draw it in the fish's coordinates until they separate.
  function osprey(t,id){
    const beat=S(t*7+id),wrist=-6+R(beat*7),tip=-6+R(beat*14);
    line(1,-1,-5,wrist-2,'#41394a',4);
    line(-5,wrist-2,-13,tip-3,'#41394a',3);
    sprite([
      '................#####..',
      '...............#wwwww#.',
      '.......#########dddyb##',
      '##...##bbbbbbbb#wwwwyyy',
      '#bb##bboooooobbbwww#...',
      '.##bbbboobbbwwwwww#....',
      '#bb####wwwwwwwww##.....',
      '##.....##wwwww##.......',
      '.........#y#y#.........',
      '..........y..y.........'
    ],{'#':ink,b:'#754939',o:'#b67848',d:'#412f36',w:'#fff4da',y:'#ffc146'},-12,-13);
    line(-2,-8,-9,wrist-2,ink,5);line(-9,wrist-2,-17,tip,ink,4);
    line(-2,-8,-9,wrist-2,'#915338',4);line(-9,wrist-2,-17,tip,'#593843',3);
    line(-3,-8,-9,wrist-2,'#dfab70',1);
    for(let i=0;i<3;i++)line(-14,tip+i,-19+i,tip+i*2,'#33263b');
  }
  // Bedtime silhouettes keep ears tucked, legs folded and wings closed.
  const asleep={
    Rabbit:['.#####......','.#pwww####..','..###wwwww#.','.#wwwwww##w#','wwwwwwsswws#','.##ssssss##.','...######...'],
    Deer:[
      '................s..s.s..',
      '..............s.s..s.s..',
      '...............sbb.bbb..',
      '..............#..b.b....',
      '.............#sh######..',
      '....#########b#hhahhs#..',
      '..##ssaasashhbhhhs##sh#.',
      '.#ihhhhhhhhhbbhhhswiww##',
      '#ishahhshahhhbbhhww###..',
      '#wbhhhhhhhhhhhbhsi#.....',
      '.#bhhhbbbhbbbhbbsi#.....',
      '.#bhhbsibbssibbb##......',
      '..#bbbbbb##bbbbbbb##....',
      '...#################....'
    ],
    Hen:['..#####.....','.#wwwww#rr..','wwwwwwwwww#.','#wwwwww##woy','.wwwwsswwr..','..#sssss#...','...#####....'],
    Fox:['........#..#..','...######oo#..','..#roooooooo#.','.#ooooooo##ow#','#oooorrrwwww#.','#rooowww###...','.##rrrooooo#..','...########...'],
    Sheep:['...wwwwww....','..wwwwwwww...','.wwsswwww####','wsswwwww#bbb#','wwwwwwwwb##bw','.wsswwwssbb#.','..#######....'],
    Squirrel:['..####....','.#rooo#...','#ro#####..','#oo#oo##o#','#oo#owww#.','.#roooo#..','..#####...'],
    Boar:['...#####..#..','..#rbbbb##b#.','.#rrbbbbbbb##','#bbbbbbb##bpp','.bbbbbbswww##','..########...'],
    Frog:['.######.','gg#gg#g#','#gggygg#','.######.'],
    Bluebird:['....####..','..##cccc#.','.#dcc##ccy','ccddccww#.','.#ddcww#..','..#####...','...y.y....'],
    Butterfly:['.#..#..','#p##p#.','#pppp#.','.#pop#.','..#po##','...###.'],
    Bee:['..ww...','.wwww..','.#y#y#.','#yy#yy#','.####..']
  };
  const muzzle={Rabbit:[5,-3],Boar:[6,-3],Deer:[11,-18],Fox:[7,-4],Hen:[5,-5],Sheep:[6,-4],Squirrel:[4,-3]};
  const eggBite=['..i..','.iwi.','.wwi.','.iis.','..b..'];
  const greens=['.g..g','tgggt','.tgt.','..y..','..t..'];
  function nibble(a,t){
    const {item,start}=a.feeding,nose=muzzle[a.kind];
    if(!nose||!Number.isFinite(start))return;
    const bite=((t-start*Glenmoss.step)*2.5)%1;
    const lift=R(.5+.5*C(bite*2*PI)),[x,y]=nose;
    if(item==='apple')drawApple(x+2-lift,y-lift);
    else if(item==='egg')stamp('snackegg',eggBite,pal,x-lift,y-2-lift);
    else if(item==='crop'||item==='browse')stamp('snackcrop',greens,pal,x-lift,y-2-lift);
    if(bite>.1&&bite<.65)dot(x+4*bite,y+1+6*bite,pal.i);
  }
  function animal(a,t,steps=0){
    const k=a.kind;
    if(k==='Hen'&&a.nesting?.work){
      stamp('nestingHen',['.......rrr..','......#wrw#.','w#....#ww#w#','#ww###wwwwoy','.wwwwwwwwr..','.#wwwwwss#..','..#sssss#...','...#####....'],
        pal,-6,-11+R(S(t*5)*.6));
      return;
    }
    if(a.resting&&asleep[k]){
      const pose=asleep[k],colors=k==='Butterfly'&&a.id%2===0?{...pal,p:'#ffb430',o:'#ffef89'}:pal;
      stamp('sleep'+k+colors.p,pose,colors,-F(pose[0].length/2),-pose.length);
      return;
    }
    if(k==='Trout'&&a.travel!==undefined&&!a.fall)osprey(t,a.id);
    if(k==='Butterfly'||k==='Bee'){
      const c=k==='Bee'?'#fabd41':a.id%2?'#ec7b5c':'#eda136';
      rect(-2,-1,4,2,ink);dot(-1,-1,c,2);
      for(let i of [-1,1])oval(i*1.6,-2,1,1.3+S(t*22)*.94,k==='Bee'?'#ffffd5':c);
      return;
    }
    const s=critters[k];
    if(!Array.isArray(s))return;
    const x=-F(s[0].length/2),y=-s.length;
    if(k==='Deer'){
      // Opposite diagonal pairs support the body as each hoof lifts.
      for(const far of [1,0])for(const end of [-1,1]){
        const phase=steps*PI+(far?PI:0)+(end<0?PI:0);
        const hip=(end<0?-9:3)+far*2;
        const foot=hip+(a.move?R(3*C(phase)):far?1:-1);
        const lift=a.move?R(Math.max(0,S(phase))*3):0;
        const knee=R((hip+foot)/2)+end;
        const shade=far?pal.k:pal.b;
        line(hip,-9,knee,-5-lift/2,shade,2);
        line(knee,-5-lift/2,foot,-2-lift,shade,2);
        if(!far)line(hip,-9,knee,-5-lift/2,pal.h);
        rect(foot,-1-lift,3,1,ink);
      }
      stamp('animalDeer',s,pal,x,y-7);
      return;
    }
    stamp('animal'+k,s,pal,x,y);
    if(k==='Frog'&&!a.move&&a.croak!==undefined){
      const age=t-a.croak*Glenmoss.step;
      if(age>=0&&age<.8){
        const r=1+Math.abs(S(age*2.5*PI));
        oval(2,-1.5,r,r,'#779445');oval(2,-1.5,r-.6,r-.6,'#e0da87');
      }
    }
    if(k==='Bluebird')rect(-3,-4,4,R(4*S(t*15)),'#2d6985');
    if(a.move&&['Sheep','Hen','Rabbit','Boar','Fox'].includes(k)){
      const u=k==='Hen'?'#e79235':ink;
      line(x+2,-2,x+2+R(C(steps*PI)*1.8),0,u);line(2,-2,2-R(C(steps*PI)*1.8),0,u);
    }
  }
  const pose=Glenmoss.actorY;
  function haunch(x,y){
    stamp('haunch',['..####......','.#pprr#.....','#pprrrr#.#w#','#prrrbr##ww#','#rrrbbwww##.','.#brbb##ww#.','..####..##..'],{'#':ink,p:'#ffb275',r:'#e34834',b:'#9c2b35',w:'#fff2c1'},x,y);
  }
  function missiles(w,t){
    for(const s of w.arrows){
      const p=Glenmoss.boltFrame(w,s,t*10);
      if(!p)continue;
      ctx.save();ctx.translate(R(p.x),R(p.y));ctx.rotate(p.angle);bolt();ctx.restore();
    }
    for(const drop of w.meat??[])haunch(drop.x-5,G(drop.x)-7);
  }
  const monsters=drawMonsters({sprite,rect,dot,line,glow,oval});
  function monster(a,t,portrait=false,steps=0){
    const strike=portrait?0:clamp(1-(t*10-a.swing)/5,0,1)||0;
    ctx.save();ctx.translate(R(strike*5),0);
    monsters.paint(a,t,strike,steps);
    ctx.restore();
    if(strike>0){
      const x=15+R(4*strike),y=-R(18*strike)-1;
      for(let j=0;j<2;j++){
        line(x-5,y+j*4-3,x+2,y+j*4,'#ff714a',2);
        line(x+2,y+j*4,x+4,y+j*4+3,'#fff4b0',1);
      }
    }
  }

  // Share a narrow ladder. Keep each miner in reach of the rungs and
  // blend the offset away at the surface and in the tunnels.
  function actorX(a,position){
    const x=position?.x??a.x;
    if(position?.door)return x+(position.door.x+7-x)*(1-position.door.opacity);
    if(!a.depth||a.task?.job!=='mine')return x;
    const distance=Math.abs(x-Glenmoss.pitX);
    const offset=Math.min(2.5,position?.depth??a.depth,Math.max(0,2.5-distance/4));
    return x+(a.task.index===0?offset:-offset);
  }
  let crossing;
  function actor(a,t,position,torch,speed){
    const opacity=position?.door?.opacity??(a.inside?0:1);
    if(!opacity||a.hidden)return;
    const x=actorX(a,position);
    const steps=position?.steps??a.steps??0,y=pose(a,t,position);
    // Fade the entire sprite as one layer, including its tools and clothing.
    const scene=ctx;
    if(opacity<1){
      crossing??=buffer(80,76,()=>{});
      ctx=crossing.getContext('2d');ctx.clearRect(0,0,80,76);
    }
    ctx.save();
    if(opacity<1)ctx.translate(40,52);
    else ctx.translate(R(x),y);
    ctx.scale(a.dir,1);
    if(!a.alt&&!a.depth)oval(0,G(x)-y,a.group==='monster'?13:a.kind==='Deer'?10:6,1,'#35193873');
    if(t*10-a.hurt<4)ctx.translate(-3,0);
    if(a.group==='person'){
      if(a.task?.job==='mine'){
        // The pool of light follows the helmet, even in the daytime.
        blit(get('headlamp',72,72,()=>{
          glow(36,36,36,'#ffac4654');glow(32,36,20,'#ffdd9185');
        }),-21,-53);
      }
      if(a.camping){
        const y=-16-R(S(t*2+a.id)*2);
        sprite(['wwwww','...w.','..w..','.w...','wwwww'],{w:'#ddfaff'},6,y);
        ctx.translate(-8,-5);ctx.rotate(PI/2);
      }else if(a.down){
        const treated=a.tendedAt!==undefined;
        const y=-23-R(S(t*(treated?4:7)));
        const color=treated?'#6ae7ad':'#ff5867';
        if(treated||a.downCause)sprite(['.###.###.','#rww#rrr#','#rwrrrrr#','#rrrrrrr#','.#rrrrr#.','..#rrr#..','...#r#...','....#....'],
          {'#':ink,r:color,w:'#fff6dc'},-4,y);
        rect(-8,-13,16,3,ink);rect(-7,-12,Math.ceil(14*a.down/Glenmoss.woundTicks),1,color);
        ctx.translate(-8,-5);ctx.rotate(Math.PI/2);
      }
      person(a,t,steps);
      if(torch)drawTorch(a,t,torch);
      if(a.task?.job==='mine')miner(a,t,steps);
      if(a.agent&&!a.down&&!a.fear&&!a.vigil)visitorCrystal(a,t);
      if(a.fear&&(a.move||t*10-a.fear.since<20)){
        const lift=R(2*Math.abs(S(t*7)));
        sprite(['.####.','#wwwy#','#wyyy#','#yyyo#','#yyyo#','.yyo#.','.####.','......','.####.','.yyo#.','.yyo#.','.####.'],
          {'#':'#542333',w:'#fff6cb',y:'#ffdd47',o:'#ff7637'},-3,-40-lift);
      }
    }else{
      const foe=a.group==='monster';
      if(a.tumble){
        const height=foe?monsters.heights[a.kind]+6:a.kind==='Deer'?20:13;
        for(let i=0;i<3;i++){
          const phase=t*4+a.id+i*2*PI/3;
          const x=6*C(phase),y=-height+2*S(phase);
          if(S(phase)>0)stamp('dazed',['..#..','.#y#.','#ywy#','.#y#.','..#..'],pal,x-2,y-2);
          else dot(x,y,'#ffe080',2);
        }
      }else if(t*10-a.startled<10){
        const height=foe?monsters.heights[a.kind]:a.kind==='Deer'?27:critters[a.kind]?.length||5;
        const y=-height-10-R(2*Math.abs(S(t*8)));
        sprite(['###','#y#','#y#','#y#','.#.','...','###','#w#','###'],{'#':ink,y:'#ffad31',w:'#fff3a9'},-1,y);
      }
      if(foe)monster(a,t,false,steps);
      else{
        if(a.born)ctx.scale(.72,.72);
        animal(a,t,steps);
        if(a.feeding)nibble(a,t);
      }
    }
    ctx.restore();
    if(opacity<1){
      ctx=scene;ctx.save();ctx.globalAlpha*=opacity;
      blit(crossing,x-40,y-52-R((1-opacity)*3));ctx.restore();
      return;
    }
    // Draw upright regardless of direction, age scaling or a prone pose.
    if(a.group==='person')warningSign(a,t,R(x),y,speed);
  }
  function effects(w,t){
    for(const f of w.fx){
      const dt=t-f.t*.1;
      if(dt<0||dt>=1.8)continue;
      ctx.globalAlpha=clamp((1.8-dt)*1.5,0,1);
      if(f.type==='impact'){
        if(dt<.32){
          const size=2+dt*24;
          for(let i=0;i<6;i++){
            const x=C(i*PI/3+.3),y=S(i*PI/3+.3);
            line(f.x+x*size,f.y+y*size,f.x+x*(size+3),f.y+y*(size+3),'#ffdf80');
          }
          dot(f.x,f.y,'#fff7e5',2);
        }
      }else if(f.type==='smoke'){
        for(let i=0;i<5;i++){
          const age=dt-i*.16;
          if(age<0||age>1)continue;
          ctx.globalAlpha=.76*(1-age);
          oval(f.x+2*S(7*age+i),f.y-4-age*13,1+2*age,1+2*age,'#c4bdac');
        }
      }else if(f.type==='spark'){
        if(dt<.7){
          glow(f.x,f.y,26-dt*21,'#ffd563a8');
          for(let j=0;j<7;j++)dot(f.x+S(j*11)*dt*19,f.y-dt*(7+3*j),'#fff6ab',dt<.28?2:1);
        }
      }else if(f.type==='ember'){
        // A shower of sparks traces the path to the next canopy or roof.
        for(let j=0;j<14;j++){
          const u=dt-j*.025;
          if(u<0||u>1)continue;
          const x=f.x+(f.end-f.x)*u+S(u*13+j)*3;
          const y=f.y+(f.top-f.y)*u-u*(1-u)*(115+j*4)+C(j*5)*3;
          if(j%5===0)glow(x,y,9,'#ff690eb2');
          dot(x,y,j%3?'#ff8b24':'#ffef7f',j%4?2:3);
        }
      }else if(f.type==='bucket'){
        for(let j=0;j<18;j++){
          const u=(dt-j*.012)/.55;
          if(u<0||u>1)continue;
          const x=f.x+(f.end-f.x)*u+S(j*53)*u*6;
          const y=f.y+(f.top-f.y)*u-u*(1-u)*(78+j%3*11);
          dot(x,y,j%3?'#69dcff':'#dfffff',j%4?2:3);
        }
      }else if(f.type==='shingles'){
        for(let j=0;j<9;j++){
          const x=f.x+S(j*31)*8+(f.dir??-1)*dt*(23+7*j),y=f.y-dt*(29+j*5)+dt*dt*60;
          if(y>G(x))continue;
          const d=R(C(dt*13+j)*4);
          line(x,y,x+d,y+2,ink,3);
          line(x,y,x+d,y+2,f.blue?'#98705c':'#bd8459',2);
        }
      }else if(f.type==='farewell'){
        const x=f.x+S(dt*3)*4,y=f.y-dt*14;
        glow(x,y,11,'#ffe8a484');
        line(x-3,y,x+3,y,'#ffe89b');line(x,y-4,x,y+4,'#ffffe2');
      }else if(f.type==='heart')sprite(['.rr.rr.','rwwrrrr','rrrrrrr','.rrrrr.','..rrr..','...r...'],{'r':'#ff5262','w':'#fffde3'},f.x-3,f.y-dt*10);
      else if(dt<1.1)for(let j=0;j<7;j++){
        const x=f.x+dt*14*S(j*12),y=f.y-dt*(10+j*3)+dt*dt*29;
        dot(x,y,({poof:'#e895ff',chips:'#ffc75b',straw:'#ffcc67',pollen:'#ffee53',drop:'#63e5fa',hit:'#ff5252',leaf:'#a5d83f'})[f.type],j%2+1);
      }
      ctx.globalAlpha=1;
    }
  }

  // Layered pixel flames curl toward the same side as the wind and rain.
  function flame(x,y,t,height,lean){
    const h=R(height*(.87+.1*S(t*10)+.07*S(t*17)));
    for(let j=0;j<h;j++){
      const u=j/h,mid=x-lean*u*u+S(t*8-u*6)*u*3;
      const r=Math.max(0,R(height*.27*(1-u)**.82));
      rect(mid-r,y-j,r*2+1,1,'#de3920');
      if(r>0)rect(mid-r+1,y-j,r*2-1,1,u>.58?'#ff7a13':'#ffb51c');
      if(u<.54&&r>1)rect(mid-r/2,y-j,r,1,u>.28?'#ffe343':'#fffbd0');
    }
  }
  // Each tuft sits on a branch. Offsets are fractions of the crown's
  // half-width and the tree's height, followed by flame height in pixels.
  const leafyFire=[[-.9,.54,13],[.71,.51,16],[-.45,.64,21],[.93,.69,13],
    [.36,.7,19],[-.76,.81,15],[-.22,.77,12],[.13,.95,18]];
  const pineFire=[[-.87,.26,14],[.62,.35,18],[-.46,.47,16],[.68,.56,11],
    [-.48,.69,18],[.24,.77,12],[0,.93,16]];
  function treeFire(tree,t,wind){
    const {x,size}=tree,y=G(x),pine=tree.type==='Pine';
    const matureHeight=treeHeight(tree),height=matureHeight*size;
    // Keep the outer flames on the tree, clear of neighboring roofs.
    const span=(pine?17:Math.min(32,matureHeight*.41))*size*(x%2?-1:1);
    const scale=clamp(matureHeight/74,.76,1.22)*size;
    const char='#491f29',lean=-6*wind*size;
    glow(x,y-height*.23,32*size,'#ff690aa3');
    line(x-2,y-2,x,y-height*.39,char,4*size);
    line(x,y-height*.39,x-2,y-height*.76,char,3*size);
    for(let i=0;i<3;i++){
      const side=i%2?-1:1;
      flame(x+side*4*size,y-3-i*height*.13,t*1.22+i*4,14*scale,lean*.5);
    }
    for(const [dx,rise,h] of pine?pineFire:leafyFire){
      const tipX=x+dx*span,tipY=y-rise*height,side=Math.sign(dx*span)||1;
      const bendX=x+dx*span*.48,bendY=tipY+height*.09;
      const phase=t+dx*7+rise*3,spark=(phase-F(phase))*8*size;
      line(x,bendY+height*.15,bendX,bendY,char,2*size);
      flame(tipX-side*2*scale,tipY+scale,phase,h*scale,lean);
      flame(tipX+side*3*scale,tipY-scale,phase+3,h*.66*scale,lean*.7);
      line(bendX,bendY,tipX+side*5*scale,tipY-1,char,2*size);
      line((bendX+tipX)/2,(bendY+tipY)/2-1,tipX+side*2*scale,tipY,'#ff651d');
      dot(bendX+spark*wind*.5,bendY-1-spark,'#ffb51c');
    }
  }
  function fire(h,t,wind){
    const {x,y}=Glenmoss.firePoint(h),tree=h.size!==undefined;
    const size=tree?h.size:.45+.55*h.fire/60,drift=-33*wind;
    if(tree)t+=Math.abs(x)*.13;
    ctx.save();
    for(let j=0;j<15;j++){
      const u=(t*.27+j/15)%1;
      ctx.globalAlpha=.66*(1-u);
      oval(x-u*drift+S(j*3+u*4)*u*11,y-7-u*85,5+13*u,5+9*u,j%2?'#403342':'#655565');
    }
    ctx.globalAlpha=1;
    glow(x,y-7,66*size,tree?'#ff631cad':'#ff731dd9');
    glow(x,y+17,53*size,tree?'#ff411255':'#ff421581');
    if(tree)treeFire(h,t,wind);
    else{
      for(let i=-3;i<=3;i++){
        const k=Math.abs(i);
        flame(x+i*5*size,y+k*6*size,t+i*2.4,(30-k*4)*size,-8*wind);
      }
      if(h.health<50)for(const j of [-1,1])flame(h.x+j*22,G(h.x)-14,t+j*3,21*size,-5*wind);
    }
    for(let i=0;i<14;i++){
      const u=(i*.37+t*.65)%1;
      dot(x+S(i*5+u*3)*11-u*drift,y-6-u*48,i%2?'#fff29b':'#ff7f25',u>.6?1:2);
    }
    ctx.restore();
  }
  function ruins(h,t){
    const x=h.x,y=G(x),age=Math.max(0,t-h.burnedAt*.1);
    const char=h.collapsed?'#482a27':'#241c28',ash=h.collapsed?'#956b50':'#786263';
    oval(x,y-1,36,4,'#302330');
    for(let i=-3;i<=3;i++){
      rect(x+i*9-4,y-5,8,4,ash);rect(x+i*9-4,y-5,8,1,'#a68978');
    }
    // The chimney and splintered sill remain while the rafters fall in.
    for(let i=0;i<6;i++){
      rect(x+13+i%2,y-9-i*4,10-i,4,char);
      rect(x+14+i%2,y-8-i*4,8-i,2,i%2?'#694445':'#885147');
    }
    for(let j=0;j<11;j++){
      const u=x-29+j*5,v=y-6-(j*7)%5;
      const d=clamp((age-j*.025)*1.5,0,1);
      const tip=v-4-(1-d*d)*(32+j%4*5)-(j%3)*3;
      const end=u+(j%2?1:-1)*(j%4+1)*4*d;
      line(u,v,end,tip,char,4);line(u+1,v,end+1,tip,h.collapsed?'#a87046':'#553837',2);
      dot(end,tip,ash,2);
      if(!h.collapsed&&age<5)dot(u,v-2,j%2?'#ff8337':'#bd421c',2);
    }
    if(h.collapsed){
      // Crumbling masonry throws a short cloud of dust, without flame or smoke.
      if(age<2.4)for(let i=0;i<16;i++){
        const d=clamp((age-.1*(i%5))/2,0,1);
        ctx.globalAlpha=.72*(1-d);
        oval(x+S(i*14)*(18+26*d),y-4-(12+i%4*5)*d,3+d*6,3+d*4,i%2?'#b59f8d':'#efc58f');
      }
      ctx.globalAlpha=1;
    }else if(age<15){
      ctx.save();
      for(let i=0;i<18;i++){
        const r=(i/18+age*.25)%1;
        ctx.globalAlpha=.68*(1-r)*(1-age/15);
        oval(x+S(i*14)*26-r*16,y-10-r*60,7+r*7,6+r*9,i%2?'#504454':'#756671');
      }
      ctx.restore();
    }
  }
  // Diagonal streaks wrap around a shaded cylinder. Scroll the texture
  // upward and bend each scanline to make one continuous twisting funnel.
  function vortex(){
    return get('vortex',96,192,()=>{
      seed=61;
      const colors=['#1c213b','#262f4c','#34405b','#43526e','#586986',
        '#70839c','#8d9eb0','#a9b8c5','#d5dce0'];
      for(let i=0;i<96;i++){
        const u=(i-48)/48,a=Math.asin(u);
        for(let j=0;j<192;j++){
          const p=j*PI/96;
          const swirl=p*7+3.8*a+1.2*S(3*p+a)+.42*S(5*p+7*a);
          const light=3.2-2.1*S(a+.56)+1.55*C(swirl)+.86*C(2*swirl+.44)+
            .6*S(4*swirl+a)+.67*S(p*17+9*a)+1.6*Math.abs(u)**6;
          dot(i,j,colors[clamp(F(light+rand()*.86),0,8)]);
        }
      }
    });
  }
  function tornado(storm,t,left,right,Y,light){
    const {x,power,reach}=Glenmoss.tornadoAt(storm,t/Glenmoss.step);
    if(x<left-205||x>right+205||Y<0||reach<=0)return;
    const top=clamp(R(Y*.8),157,375),base=R(top*(1-reach));
    const lean=u=>-u*27+S(u*6-t*1.8)*S(u*PI)*14+S(t*3.2+u*11)*3;
    const radius=u=>(4+power*.061+u*17+u**4*48)*(1+.064*S(t*4+u*21));
    ctx.save();
    ctx.translate(R(x),G(x));ctx.scale(storm.dir,1);
    ctx.globalAlpha=reach;
    oval(0,-1,39,5,'#1719327d');
    const stripes=vortex();
    ctx.globalAlpha=(.77+.18*light)*Math.min(1,reach*2);
    for(let j=base;j<=top;j++){
      const u=j/top,r=R(radius(u)*Math.min(1,(j-base+3)/11+reach*.67));
      const y=F(2*top-j+t*42+4*S(u*7+t*2))%192;
      const mid=R(lean(u));
      ctx.drawImage(stripes,0,y,96,1,mid-r,-j,r*2,1);
      if(j%5===0)rect(mid-r-2,-j,r*.33,1,'#b7c7d385');
    }
    ctx.globalAlpha=clamp(reach*2,0,1)*(.76+.21*light);
    blit(stormCloud(),lean(1)-165,-top-57);
    // Wrapping wisps, dirt and splinters move faster at the narrow foot.
    for(let i=0;i<49;i++){
      const u=(i*.618+t*.23)%1;
      if(u<1-reach)continue;
      const angle=t*5+i*3.7,r=radius(u)+4+i%12;
      const a=lean(u)+r*C(angle),b=-u*top+S(angle)*r*.13;
      if(i%3===0)line(a,b,lean(u)+r*C(angle+.56),b-3,'#c2d6e692');
      else if(S(angle)>-.55)line(a,b,a+3*C(t*12+i),b+2*S(t*12+i),i%2?'#34253b':'#d59d5f',i%3);
    }
    if(reach>=.75){
      ctx.globalAlpha=(reach-.75)*4;
      for(let i=0;i<28;i++){
        const age=(t*1.1+i*.382)%1,r=3+age*8;
        const dx=C(i*47+age*3)*(12+age*22);
        oval(dx,-3-age*(9+i%20),r*1.35,r,i%2?'#756050be':'#b79876ab');
        rect(dx-r,-3-age*(9+i%20),r,1,'#ecce987c');
      }
    }
    ctx.restore();
  }
  function hail(t,W,Y,origin,dir){
    // Anchor the bounce to the ground in world space, even while panning.
    for(let i=0;i<148;i++){
      const phase=(t*.92+i*.618)%1,age=phase-.78;
      const x=((i*317+F(t*.92+i*.618)*127)%1400-700)+dir*age*134;
      const u=origin+x;
      if(u<-4||u>W+4)continue;
      const y=Y+G(x)+(age<0?age*352:-age*(.22-age)*760);
      if(age<0)streak(u-dir,y-3,u,y,'#cde3ff70');
      dot(u,y,'#e1f6ffc9',i%3?1:2);
    }
  }
  function fogBanks(t,W,Y,dir,light,alpha){
    // Stretch one feathered patch into low, overlapping banks. Leave enough
    // room on both sides for an entire bank to drift out before it wraps.
    const bank=get('mistBank',128,32,()=>{
      ctx.scale(1,.25);
      glow(64,64,64,'#e1f6ff');
    });
    ctx.save();ctx.imageSmoothingEnabled=true;
    for(let j=0;j<15;j++){
      const span=W+420,speed=dir*(4+j%6);
      const x=(int(0,span)+t*speed%span+span)%span-210;
      const y=int(Y-84,Y-8)+2*S(j+t*.26),r=int(80,197),height=int(10,30);
      ctx.globalAlpha=alpha*(.067+.17*light)*(.83+.17*S(t*.45+j));
      ctx.drawImage(bank,x-r,y-height,r*2,height*2);
    }
    ctx.restore();
  }
  function precipitation(front,t,W,H,Y,origin,h,light,alpha){
    if(!alpha||(!Glenmoss.wet(front)&&front.weather!=='Mist'))return;
    seed=98112;
    const {weather,severe,windDir:dir}=front,storm=weather==='Storm';
    if(weather==='Mist')alpha*=1-.8*ease(Math.min(h-4.5,12.5-h));
    if(weather!=='Snow'){
      ctx.globalAlpha=alpha*(1-light);
      if(light<1)grad(0,Y,['#050b2466','#101c3933','#10213b00'],0,W);
      ctx.globalAlpha=alpha*light;
      if(light)grad(0,Y,['#2029516a','#49658c66','#acc7dd33','#aac5ff00'],0,W);
    }
    ctx.globalAlpha=alpha;
    if(severe)grad(0,Y,['#16213b66','#24304762','#36425935'],0,W);
    if(weather==='Mist'){
      fogBanks(t,W,Y,dir,light,alpha);
      ctx.globalAlpha=1;
      return;
    }
    // Repeat one field of particles across the valley. The camera only
    // selects the visible copy, with enough margin to wrap off screen.
    const margin=7,span=W+2*margin,height=R(H*.741);
    function dropX(drift){
      const x=int(0,span-1)-F(span/2)+drift;
      return x-span*F((x+origin+margin)/span);
    }
    // Use the same snapped origin as the terrain. Lowering the camera
    // towards the mine crops the sky without changing the fall distance.
    ctx.save();ctx.translate(origin,Y-height);
    if(weather==='Snow'){
      for(let i=0;i<475;i++){
        const drift=dir*(severe?t*(83+i%45)+17*S(t*2+i%5):t*5);
        const x=dropX(S(t*1.5+i)*6+drift);
        const y=(int(0,height)+t*((severe?34:12)+i%19))%Math.max(1,height-int(-6,7));
        if(severe&&i%2===0)rect(x,y,3+i%4,1,'#dfecfd8c');
        else dot(x,y,i%3?'#dae9ffb0':'#f6fbfff2',i%6?1:2);
      }
    }else{
      const drift=t*(severe?122:storm?68:39)*dir;
      for(let j=0;j<(storm?530:345);j++){
        const x=dropX(drift);
        const y=(int(0,height)+t*(202+j%35))%Math.max(1,height+int(-4,15));
        streak(x,y,x+dir*(severe?3:storm?2:1),y+int(3,8),'#caeefb42');
      }
    }
    ctx.restore();
    if(severe&&storm)hail(t,W,Y,origin,dir);
    ctx.globalAlpha=1;
  }
  function weather(w,t,W,H,Y,origin,flash,air,light,h){
    if(Y<=0)return;
    precipitation(air.old,t,W,H,Y,origin,h,light,1-air.mix);
    precipitation(w,t,W,H,Y,origin,h,light,air.mix);
    if(w.weather==='Storm'&&w.lightning&&w.tick-w.lightning<4){
      // The same bolt touches the same point at every zoom level.
      const x0=origin+(w.strikeX??0),y0=Y+(w.strikeY??-56);
      seed=w.lightning;
      let x=x0;
      for(let y=y0;y>0;y-=10){
        const u=x+int(-11,12);
        line(x-1,y,u-1,y-10,'#a1ccff94',4);
        line(x,y,u,y-10,'#f8ffff',2);
        if(rand()<.17)line(x,y,x+int(-22,21),y+19,'#dbfaff');
        x=u;
      }
      glow(x0,y0,38,'#ecfbffeb');
      if(flash)rect(0,0,W,H,'#e6ffff'+['80','55','30','15'][w.tick-w.lightning]);
    }
    if(Glenmoss.dark(w)&&air.wet<1&&Glenmoss.season(w)!=='Winter'){
      // Local swarms trace overlapping, non-repeating arcs above the water and hedges.
      // Anchor them to the landscape so panning never pushes them across the screen.
      const fade=clamp(Math.min((Glenmoss.time(w)+5.4)%24,11-(Glenmoss.time(w)+5.4)%24)*2,0,1);
      for(const anchor of [-568,-388,-237,-85,-18,55,175,287,421,537]){
        const base=origin+anchor;
        if(base<-45||base>W+45)continue;
        for(let j=0;j<4;j++){
          const p=anchor*1.711+j*2.31,f=.78+.28*C(p);
          const x=base+17*S(t*f*.48+p)+10*C(t*.92+p*4)+4*S(t*1.42+p*.36);
          const y=Y+G(anchor)-28+12*C(t*f*.73+p*2)+9*S(t*.35+p)+4*C(t*1.36+p*7);
          const pulse=clamp(.4+.51*S(t*f*1.89+p)+.26*C(p*2+t*.68),0,1);
          ctx.globalAlpha=pulse*fade*(1-air.wet);
          glow(x,y,5+pulse*2,'#cefa607c');dot(x,y,'#f9ff96');
        }
      }
      ctx.globalAlpha=1;
    }
  }

  // Add light to the night shading before it multiplies the scenery. This
  // brings out the original wood grain, leaves and grass without fogging blacks.
  let shade;
  function spill(x,y,rx,ry,color,strength){
    const spot=get('spill'+color,120,120,()=>{
      const g=ctx.createRadialGradient(60,60,0,60,60,60);
      g.addColorStop(0,color);g.addColorStop(.35,color+'b8');
      g.addColorStop(.72,color+'34');g.addColorStop(1,color+'00');
      rect(0,0,120,120,g);
    });
    ctx.globalAlpha=strength;
    ctx.drawImage(spot,R(x)-rx,R(y)-ry,rx*2,ry*2);
  }
  const warmLight='#ff962a',wispLight='#34f4ff';
  function nightShade(w,t,positions,left,Y,W,H,night,homes,flash){
    const torches=new Map();
    // The smallest pool of light is 18 pixels tall. Half resolution keeps
    // its falloff smooth while cutting the shading work in the overview.
    const width=Math.ceil(W/2),height=Math.ceil(H/2);
    if(!shade||shade.width!==width||shade.height!==height)shade=buffer(width,height,()=>{});
    const scene=ctx;
    ctx=shade.getContext('2d');
    ctx.save();ctx.scale(.5,.5);ctx.imageSmoothingEnabled=true;
    const surface=Math.max(2,2*R(Y/2));
    rect(0,0,W+1,H+1,'#fff');
    grad(0,surface,['#7081ff00','#677eee12','#485dac98','#485293ed','#464f8cf0'],0,width*2);
    grad(surface,Math.max(2,height*2-surface),['#464f8cf0','#575f99ab','#656fa088'],0,width*2);
    ctx.translate(R(-left),Y);
    ctx.globalCompositeOperation='lighter';
    const visible=x=>x>left-85&&x<left+W+85;
    if(w.funeral)spill(w.funeral.x,G(w.funeral.x)-6,53,30,warmLight,.64);
    for(const {h,lower,upper} of homes){
      const x=h.x,y=G(x),warm=.91+.035*S(t*2.1+x)+.025*S(t*4.3-x);
      if(lower){
        spill(x-17,y-15,37,28,warmLight,.34*warm);
        spill(x-18,y,39,10,warmLight,.34*warm);
      }
      if(upper)spill(x+profile(h).gable,y-46,26,23,warmLight,.22*warm);
      if(h.lantern?.lit){
        spill(x+20,y-16,39,30,warmLight,.31*warm);
        spill(x+22,y,44,11,warmLight,.39*warm);
      }
    }
    for(const l of w.lighting.posts)if(l.lit&&visible(l.x)){
      spill(l.x,l.y+8,29,24,warmLight,.23);
      spill(l.x,l.y+20,31,9,warmLight,.22);
    }
    if(flash&&Array.isArray(w.festival?.shots))for(const s of w.festival.shots){
      if(!Glenmoss.validFirework(s))continue;
      const age=t-s.burst*Glenmoss.step;
      if(age<0||age>1.6)continue;
      const power=Math.min(1,age*9)*(1-age/1.6)**2;
      spill(s.cx,-65,141,125,sparkColors[s.color][0],power*.63);
      spill(s.cx,G(s.cx),110,20,sparkColors[s.color][0],power*.31);
    }
    for(const a of w.actors){
      if(a.hidden||a.inside||a.down)continue;
      const pos=positions?.get(a.id),x=R(actorX(a,pos));
      if(!visible(x))continue;
      if(a.kind==='Marsh wisp'){
        const y=pose(a,t,pos)-9,pulse=.91+.08*S(t*3.3+a.id);
        const strength=clamp(1-(G(x)-y)/68,0,1);
        spill(x,y,54,46,wispLight,.61*pulse);
        spill(x,G(x),44,12,wispLight,.68*strength*pulse);
      }else if(a.group==='person'){
        if(a.agent&&!a.fear&&!a.vigil)spill(x,pose(a,t,pos)-27,22,21,wispLight,.55);
        if(a.task?.job==='mine'){
          const y=pose(a,t,pos);
          spill(x+a.dir*10,y-17,30,25,warmLight,.34);
        }else if(a.task?.job==='relight'){
          // Follow the smaller flame as the villager lifts it to the wick.
          const u=x+a.dir*10,y=pose(a,t,pos)-22+taperTip(a.task);
          spill(u,y,27,23,warmLight,.42+.03*S(18*t));
          spill(u,G(u),22,7,warmLight,.23);
        }else if(a.age>=18&&!a.vigil&&!a.depth&&!a.camping&&a.task?.job!=='douse'&&night>.55){
          const torch=heldTorch(a,t,night,pos?.steps??a.steps??0);
          torches.set(a.id,torch);
          const u=x+a.dir*torch.x,y=pose(a,t,pos)+torch.y;
          spill(u,y,43,36,warmLight,.54*torch.power);
          spill(u,G(u),36,11,warmLight,.48*torch.power);
        }
      }
    }
    ctx.restore();
    ctx=scene;
    ctx.save();ctx.globalCompositeOperation='multiply';ctx.globalAlpha=night;
    ctx.imageSmoothingEnabled=true;
    ctx.drawImage(shade,0,0,width*2,height*2);
    ctx.restore();
    return torches;
  }

  function heldTorch(a,t,night,steps){
    // Carry it in the other hand when a tool, basket or crossbow is in front.
    const busy=a.resting||a.load||aiming(a)||a.task?.job==='rescue'||a.style===3&&['hunt','watch'].includes(a.task?.job)||a.task?.work&&a.task.job!=='watch';
    const side=busy?-1:1,phase=t*10+a.id;
    const bob=a.move?R(Math.abs(S(steps*PI))*(running(a)?2:1)):0;
    const power=clamp((night-.55)/.36,0,1)*(.92+.045*S(phase)+.03*S(phase*1.77));
    if(a.task?.job==='fireworks'&&!a.move&&a.task.igniteAt!==undefined){
      const reach=clamp(1-Math.abs(t-a.task.igniteAt*Glenmoss.step)*2,0,1);
      return {side:1,x:10,y:-21+R(reach*12),power,phase};
    }
    return {side,x:side*11,y:-21-bob,power,phase};
  }
  function drawTorch(a,t,torch){
    const {x,y,side,power,phase}=torch;
    ctx.save();ctx.globalAlpha=power;
    const hand=x-side*3,grip=y+10;
    line(side*3,y+12,hand,grip,ink,3);
    line(side*3,y+12,hand,grip,'#d78549',2);
    line(x-1,y+3,hand-side-1,grip+3,ink,3);
    line(x,y+3,hand-side,grip+3,'#ce8042');
    rect(hand-1,grip,3,2,'#ffcf83');
    rect(x-2,y+2,5,4,ink);rect(x-1,y+3,3,1,'#ff9725');
    const drift=(a.move?-1:0)+R(S(phase)*.85);
    glow(x,y-1,14,'#ff972ba6');
    rect(x-2,y-2,5,5,'#e65219');rect(x-1,y-3,3,5,'#ff9824');
    line(x,y-2,x+drift,y-5-R(S(phase*1.36)),'#ffb52e',2);
    rect(x-1,y,3,2,'#fff199');line(x,y,x+R(drift*.5),y-2,'#fffce0');
    const age=(t*1.65+a.id*.17)%1;
    if(age<.75)dot(x+drift-R(age*2),y-6-R(age*6),'#ffd570');
    ctx.restore();
  }

  const sparkColors=[
    ['#ff3865','#ffac90'],['#19dfff','#abfffb'],['#ffab33','#ffef97'],
    ['#ac6aff','#ffacf6'],['#22f1ac','#fff591'],['#ff8536','#ffe886']
  ];
  function fireworkBurst(s,age,flash){
    const [color,tip]=sparkColors[s.color],ring=s.pattern===1,willow=s.pattern===2;
    const life=willow?2.78:2.25;
    if(age>life)return;
    const fade=clamp((life-age)*1.15,0,1);
    ctx.save();ctx.translate(s.cx,s.cy);
    if(flash){
      ctx.globalAlpha=.48*fade/(1+age*2);
      glow(0,0,82,color);
      ctx.globalAlpha=Math.max(0,1-age*4);
      glow(0,0,25,'#fff9cd');
    }
    // Sample each spark's earlier positions along the same path. Drag slows
    // the expansion while gravity pulls the long gold trails into a willow.
    const count=ring?32:46,gravity=willow?9:6;
    for(let i=0;i<count;i++){
      const phase=s.seed+i*2.37,inner=!ring&&i%3===0;
      const angle=i*PI*2/count+s.seed+(ring?0:.04*C(phase));
      const radius=(ring?45:48+8*S(phase))*(inner?.61:1);
      const vx=C(angle)*radius,vy=S(angle)*radius*(willow?.82:1);
      const span=willow?13:ring?6:9;
      const alpha=fade*(.89+.11*C(phase+age*14));
      let px,py;
      for(let j=span;j>=0;j--){
        const u=age-j*(willow?.063:ring?.04:.062);
        if(u<0)continue;
        const r=1-Math.exp(-2.35*u);
        const dx=vx*r+u*2,dy=vy*r+gravity*u*u;
        ctx.globalAlpha=alpha*(1-j/(span+1));
        if(px!==undefined)line(px,py,dx,dy,j<2?tip:color);
        px=dx;py=dy;
        if(j===0){
          glow(dx,dy,7,color);
          dot(dx,dy,'#fffddb',age<1.4||i%2?2:1);
          if(ring)dot(dx*.53,dy*.53+gravity*u*u*.47,tip,2);
          // Smaller stars split from the tips as the first bloom begins to fall.
          const split=age-.64-.15*S(phase);
          if(i%4===0&&split>0&&split<.86){
            ctx.globalAlpha=alpha*(1-split/.86);
            for(let k=0;k<6;k++){
              const a=phase+k*PI/3;
              dot(dx+split*19*C(a),dy+split*19*S(a)+split*split*8,tip,k%2+1);
            }
          }
        }
      }
    }
    ctx.restore();
  }
  function fireworks(show,t,flash){
    if(!Array.isArray(show.sites)||!Array.isArray(show.shots))return;
    ctx.save();
    for(const site of show.sites){
      if(!Number.isFinite(site?.x))continue;
      const x=site.x,y=G(x),next=show.shots.find(s=>s?.x===x&&s.launch*Glenmoss.step>t);
      rect(x-6,y-5,13,6,ink);rect(x-5,y-4,11,4,wood[2]);
      rect(x-5,y-4,11,1,wood[4]);
      if(!next)continue;
      rect(x-2,y-12,5,9,ink);rect(x-1,y-11,3,7,'#e03f39');
      rect(x-1,y-8,3,2,'#ffebab');dot(x,y-13,'#ffd079');
      if(next.launch*Glenmoss.step-t<.55){
        glow(x,y-7,15,'#ff9a287f');
        for(let i=0;i<6;i++)dot(x+4*C(i*7+t*21),y-8+4*S(i*11+t*26),'#ffec76');
      }
    }
    for(const s of show.shots){
      if(!Glenmoss.validFirework(s))continue;
      const age=t-s.launch*Glenmoss.step,duration=(s.burst-s.launch)*Glenmoss.step;
      if(age<0||age>duration+2.8)continue;
      const base=G(s.x)-10;
      if(age<.7){
        ctx.globalAlpha=1-age/.7;
        glow(s.x,base,22,'#ffa32aaf');
        for(let i=0;i<7;i++)oval(s.x+13*age*C(i*2),base-age*(9+i),2+5*age,2+3*age,'#e5d7cc59');
        ctx.globalAlpha=1;
      }
      for(let j=22;j>=0;j--){
        const u=(age-j*.026)/duration;
        if(u<0||u>1)continue;
        const x=s.x+(s.cx-s.x)*u+j*.078*S(j*8+s.seed);
        const y=base+(s.cy-base)*u*(1.76-.76*u);
        ctx.globalAlpha=1-j/23;
        dot(x,y,j<4?'#fffacc':j%2?'#ffab46':'#fff07b',j<4?2:1);
        if(!j)glow(x,y,10,'#ffb74af5');
      }
      ctx.globalAlpha=1;
      if(age>=duration)fireworkBurst(s,age-duration,flash);
    }
    ctx.restore();
  }

  // Keep shadow and snow separate so partial cover blends both layers.
  // The surface changes only when snow settles or melts. Falling flakes
  // still use the continuously interpolated weather clock.
  const snowCover=latest(1400,88,depth=>{
    for(let x=-700;x<700;x++){
      const d=1+R(depth*(2+S(x*.16)+C(x*.59)));
      const y=G(x)-d+36;
      rect(x+700,y,1,d+2,'#98badd');rect(x+700,y+44,1,d,'#f0faff');
    }
  });

  function chimneySmoke(h,y,t,wind){
    const {chimney,top}=profile(h),phase=h.style*2.39;
    const count=10+h.style%4,rise=43+10*S(phase)-9*Math.abs(wind);
    const flow=t*(.155+.025*C(phase))+h.style*.38;
    // Young smoke rises vertically. The older wisps widen and bend in the breeze.
    ctx.save();ctx.imageSmoothingEnabled=true;
    for(let j=0;j<count;j++){
      const age=(flow+j/count)%1,swirl=phase+t*1.57-age*9;
      const drift=wind*age*age*(43+6*S(t*.83+phase));
      const x=h.x+chimney+5+drift+age*(5*S(swirl)+2*C(1.8*swirl));
      const v=y+top-3-rise*age+age*2*C(swirl);
      const size=4+age*(12+3*S(j*4+phase)+4*Math.abs(wind));
      const puff=get('smoke'+j%3,20,16,()=>{
        oval(10,9,8,5,'#c3c4cf9c');
        oval(7+j%3*3,6,5,5,'#f5eadbc0');
        oval(7,9,5,4,'#fffce58c');
      });
      ctx.globalAlpha=(.49+.1*S(phase+j))*ease(age*16)*(1-ease(age));
      ctx.drawImage(puff,x-size*.6,v-size/2,size*1.2,size);
    }
    ctx.restore();
  }

  function render(canvas,w,t,cam,positions,flash=true,baseline=canvas.height*.741,scale=1){
    ctx=canvas.getContext('2d');ctx.imageSmoothingEnabled=false;
    // Extra horizontal samples let the camera pan a screen pixel at a time
    // without blurring the sprites or changing their size in the valley.
    ctx.setTransform(scale,0,0,1,0,0);
    const W=canvas.width/scale,H=canvas.height,Y=R(baseline),left=cam-W/2,right=cam+W/2;
    const origin=R(-left*scale)/scale;
    const elapsed=w.paused?0:Math.max(0,t-w.tick*Glenmoss.step);
    const h=(Glenmoss.time(w)+(w.timeLock||w.localClock?0:elapsed/Glenmoss.hour))%24;
    const light=ease((7.6-Math.abs(h-12.1))/4);
    const dusk=ease(1-Math.abs(Math.abs(h-12.25)-5.9)/2.2);
    const air=Glenmoss.weatherBlend(w,t);
    // Keep the horizon above the treetops in the overview. The foreground stays at
    // one canvas pixel per landscape pixel, including in tall, narrow windows.
    const skyHeight=Math.max(130,Y/.741);
    const backdrop=Math.max(1,skyHeight/455);
    ctx.save();ctx.scale(backdrop,backdrop);
    sky(w,t,cam/backdrop,W/backdrop,skyHeight/backdrop,Y/backdrop,light,dusk,h,air);
    ctx.restore();
    rect(0,Y+180,W,Math.max(0,H-Y-180),'#171727');
    ctx.save();ctx.translate(origin,Y);
    const season=Glenmoss.season(w);
    const snow=clamp((w.snow||0)*2,season==='Winter' ? .45 : 0,1);
    blit(garden(season),-700,-107);
    blit(ridges(season),-700,-148);
    trees(w,t,left,right,season);
    if(left<265&&right>175)windmill(w.blades+elapsed*Glenmoss.bladeRate(w),snow,t,air.wind);
    blit(soil(season),-700,-70);
    blit(roots(),-700,0);
    if(left<56&&right>-24)bridge(t);
    const homes=[];
    for(const h of w.houses){
      if(!Number.isFinite(h.x)||h.x<left-85||h.x>right+85)continue;
      if(!h.build){
        if(h.burnedAt!==undefined){
          ruins(h,t);
          // Lay the new foundation over the rubble during the first ten strikes.
          if(h.health>0){
            const width=R(65*h.health/10);
            ctx.drawImage(cottage({...h,build:1}),28,98,width,8,h.x-32,G(h.x)-6,width,8);
          }
        }
        continue;
      }
      const y=G(h.x),safe=Glenmoss.safeHome(h);
      blit(cottage(h),h.x-60,y-104);
      if(positions&&h.build===10){
        let open=0;
        for(const a of w.actors)if(a.group==='person'){
          const door=positions.get(a.id)?.door;
          if(door?.x===h.x)open=Math.max(open,door.open);
        }
        if(open)openDoor(h.x,y,open);
      }
      if(safe){
        const occupants=Glenmoss.cottageOccupants(w,h);
        const lower=occupants.length>0;
        const upper=lower&&!occupants.some(a=>Glenmoss.sleeping(w,a));
        if(lower)windowLight(h.x,y,downstairs);
        if(upper)windowLight(h.x,y,profile(h).loft);
        if(light<1)homes.push({h,lower,upper});
      }
      if(h.build===10&&season!=='Winter')blit(windowFlowers(season,h.style),h.x-26,y-18);
      if(snow&&h.build>=7&&!h.fire){
        ctx.globalAlpha=snow;blit(snowyRoof(h),h.x-60,y-104);ctx.globalAlpha=1;
      }
      if(h.lantern)lamp(h.lantern.x,h.lantern.y,h.lantern.lit&&safe);
      if(h.armor){
        for(const side of [-1,1]){
          const u=h.x+(side===1?26:-29);
          rect(u,y-30,3,26,'#354156');
          rect(u+1,y-30,1,26,'#9aa8b1');
          for(const off of [7,24])rect(u,y-off,3,2,'#ceae80');
        }
      }
      if(h.tiles){
        const u=h.x+(h.style%2?-17:18);
        for(let i=0;i<4;i++){
          rect(u-6+(i%2)*3,y-56+i*4,12-i,4,wood[0]);
          rect(u-5+(i%2)*3,y-55+i*4,9-i,2,wood[2]);
        }
      }
      if(h.scorch){
        const {gable,peak}=profile(h),u=h.x+gable;
        for(let i=-4;i<=4;i++){
          const v=y+peak+Math.abs(i)*5;
          rect(u+i*3-1,v,4,7+i%3,'#35232ac9');
          dot(u+i*3,v+3,'#74616a',2);
        }
      }
      if(h.build===10&&h.health<100){
        for(let j=0;j<Math.ceil((100-h.health)/27);j++){
          let x=h.x+[-26,23,11,-7][j],v=y-[31,26,45,20][j];
          for(let k=0;k<5;k++){
            const u=x+((k+j)%2?3:-4);
            line(x,v,u,v+4,'#321f2e',2);x=u;v+=4;
          }
        }
        if(h.health<=5){
          rect(h.x,-24+y,15,24,'#211729');
          for(let j=0;j<6;j++)rect(h.x-7+j*4,y-4-j%2*2,6,5,wood[1+j%3]);
        }
      }
      if(safe)chimneySmoke(h,y,t,air.wind);
    }
    crops(w,t,left,right);
    for(const l of w.lighting.posts){
      if(l.x<left-12||l.x>right+12)continue;
      blit(get(l.lit?'postOn':'postOff',24,34,()=>{
        beam(6,4,6,31,1);beam(5,4,14,4,1);line(12,4,12,11,ink);
        lamp(12,12,l.lit);
      }),l.x-12,l.y-12);
    }
    blit(yard(season),-700,-88);
    blit(border(season),-700,-83);
    if(snow){
      ctx.save();ctx.globalAlpha=snow;
      const cover=snowCover(w.snow||0);
      for(const y of [0,44])ctx.drawImage(cover,0,y,1400,44,-700,-36,1400,44);
      ctx.restore();
    }

    // Windfalls land on top of the grass, behind the passing villagers.
    if(season==='Autumn')for(const tree of w.trees){
      const f=tree.windfall;
      if(f&&tree.x>=left-60&&tree.x<=right+60)apple(tree,f.slot,t-f.tick*Glenmoss.step);
    }
    driftingLeaves(w,t,left,right,season,air.wind);
    for(const n of w.nests)if(n.x>=left-10&&n.x<=right+10)nest(n);
    for(const g of w.family.graves)grave(g);
    mine(w.mine,t,left,right);
    for(let j=0;j<17;j++)rect(-14+(j*13+t*9)%57,11+j%3,2,1,'#dfffffb8');
    flock(w,t,cam,W,Y,light);
    ctx.restore();
    const torches=light<1?nightShade(w,t,positions,left,Y,W,H,1-light,homes,flash):null;
    // Keep sunrise color in the sky without washing out the foreground.
    if(dusk)rect(0,0,W,H,'#ff6936'+R((h<12?9:44)*dusk).toString(16).padStart(2,'0'));
    ctx.save();ctx.translate(origin,Y);
    if(light<.96){
      ctx.globalAlpha=1-light;
      for(const l of w.lighting.posts)if(l.lit&&l.x>left-24&&l.x<right+24){lamp(l.x,l.y,true);glow(l.x,l.y,23,'#ff993172')}
      for(const {h,lower,upper} of homes){
        const x=h.x,y=G(x);
        if(lower)windowLight(x,y,downstairs,true);
        if(upper)windowLight(x,y,profile(h).loft,true);
        if(h.lantern?.lit){
          const {x:u,y:v}=h.lantern;
          glow(u,v,27,'#ff9e326b');glow(u,v,11,'#ffc239c0');lamp(u,v,true);
        }
        if(lower)glow(x+8,y-14,14,'#ffb52d9a');
      }
      for(const a of w.actors){
        if(a.group!=='monster'||a.hidden||a.inside)continue;
        const pos=positions?.get(a.id),x=pos?.x??a.x;
        if(a.kind==='Marsh wisp'){
          glow(x,pose(a,t,pos)-9,29+S(t*3.3+a.id)*2,'#43ffef66');
        }else glow(x,pose(a,t,pos)-6,13,'#b159ef75');
      }
      ctx.globalAlpha=1;
    }
    for(const group of [w.trees,w.houses]){
      for(const h of group)if(h.fire&&h.x>left-85&&h.x<right+85)fire(h,t,air.wind);
    }
    for(const p of w.actors){
      if(p.group!=='person'||p.age>=2||!p.inside)continue;
      // A bundled infant peeks out from the nursery window.
      ctx.save();ctx.translate(R(p.x)-17,G(p.x)-14);youngster(p,t);ctx.restore();
    }
    if(w.funeral)vigil(w.funeral,t);
    if(w.festival)fireworks(w.festival,t,flash);
    for(const body of w.family.bodies){
      if(body.x<left-16||body.x>right+16)continue;
      ctx.save();ctx.translate(R(body.x),G(body.x));ctx.scale(body.dir,1);
      oval(0,0,11,2,'#23183380');
      ctx.globalAlpha=.82;
      ctx.translate(body.age<13?-6:-8,-5);ctx.rotate(PI/2);
      person(body,0);
      ctx.restore();
    }
    for(const group of ['animal','person','monster']){
      for(const a of w.actors){
        if(a.group!==group||a.x<left-32||a.x>right+32)continue;
        ctx.globalAlpha=.83+.17*light;
        actor(a,t,positions?.get(a.id),torches?.get(a.id),w.speed);
      }
    }
    ctx.globalAlpha=1;
    if(w.court?.wed)wedding(w.court,t);
    for(const b of w.ospreys||[]){
      const age=t-b.t*.1,x=b.x+b.dir*36*age;
      if(x<left-24||x>right+24)continue;
      ctx.save();
      ctx.translate(R(x),R(-72-28*(1-Math.exp(-age*.55))-2*S(t*2+b.id)));
      ctx.scale(b.dir,1);osprey(t,b.id);ctx.restore();
    }
    if(w.tornado)tornado(w.tornado,t,left,right,Y,light);
    missiles(w,t);
    effects(w,t);
    ctx.restore();
    weather(w,t,W,H,Y,origin,flash,air,light,h);
  }
  function portrait(canvas,a){
    ctx=canvas.getContext('2d');ctx.clearRect(0,0,32,32);
    ctx.save();
    if(a.group==='tornado')ctx.scale(canvas.width/32,canvas.height/32);
    ctx.translate(16,29);
    if(a.group==='tornado'){
      for(let i=0;i<7;i++){
        const r=13-i*1.7,x=R(3*S(i)),y=-26+i*4;
        rect(x-r,y,2*r,3,'#7d92b0');rect(x-r,y,1.54*r,2,'#d2e5ef');
        rect(x-r,y,r*.7,1,'#fff7de');
      }
      rect(-8,1,16,2,'#c09560');
    }else if(a.group==='grave'){
      ctx.translate(0,-4);grave({x:0});
    }else if(a.group==='fire'){
      flame(1,-2,.5,26,4);flame(-5,-1,1,16,2);flame(6,-1,0,17,2);
    }else if(a.group==='person')person({...a,move:false,task:null,resting:false},0);
    else if(a.group==='monster'){
      ctx.translate(0,R((monsters.heights[a.kind]-26)/2));
      monster({...a,move:false,id:0},0,true);
    }else animal(a,0);
    ctx.restore();
  }
  return {render,pose,actorX,nameHeight,portrait,monsterHeights:monsters.heights};
})();
