/* Weather above the Highland hills. Build the relief of each cloud once,
   before the first frame. Wind and daylight only move and tint cached art. */
function drawClouds(nextSeed){
  const {floor:F,round:R,sin:S,cos:C,PI}=Math,{clamp}=Glenmoss;
  function canvas(w,h){
    const paper=document.createElement('canvas');
    paper.width=w;paper.height=h;
    return paper;
  }
  // A private noise table keeps the silhouettes independent of the world seed.
  const skyRandom=s=>()=>((s=nextSeed(s))/4294967296);
  const noise=(()=>{
    const r=skyRandom(363318);
    const bank=Float32Array.from({length:65536},()=>r()*2-1);
    return (x,y)=>{
      const u=F(x),v=F(y),dx=x-u,dy=y-v,i=u&255,j=(u+1)&255;
      const a=(v&255)<<8,b=((v+1)&255)<<8;
      return (bank[a+i]*(1-dx)+bank[a+j]*dx)*(1-dy)+(bank[b+i]*(1-dx)+bank[b+j]*dx)*dy;
    };
  })();
  // Moonlight, daylight, dusk and rain use the same nine shade indices.
  const palettes=[
    ['#111938','#172145','#1c2a51','#24325b','#2d4069','#3d517a','#546788','#70869e','#99acb4'],
    ['#6885a2','#7e98b1','#93abbf','#aabdc7','#bdccc9','#d1d8cf','#e6e5d3','#f5efd9','#fff6dc'],
    ['#575179','#736389','#916d91','#aa7a91','#c38b89','#e79b80','#f9b980','#ffda96','#fff0bb'],
    ['#222c49','#2a3653','#354360','#405470','#52657e','#657790','#788a9e','#8f9dac','#a5b0ba']
  ].map(p=>p.map(c=>parseInt(c.slice(1),16)));
  function cloud([cx,baseY,span,rise,speed,opacity,kind],key){
    const rand=skyRandom(58363+key*32914);
    const w=span+36,h=rise+40,base=h-19;
    const tones=new Uint8Array(w*h),alpha=new Uint8Array(w*h);
    const px=rand()*251,py=rand()*251;
    let left=w,top=h,right=0,bottom=0;
    function paint(x,y,shade,opacity){
      const i=y*w+x;
      tones[i]=clamp(F(shade),0,8);
      const fade=Math.min(1,x/9,(w-1-x)/9,y/6,(h-1-y)/6);
      alpha[i]=R(255*clamp(opacity,0,1)*fade);
      if(alpha[i]){
        left=Math.min(left,x-1);right=Math.max(right,x+1);
        top=Math.min(top,y-1);bottom=Math.max(bottom,y+1);
      }
    }
    // Round tops and low banks share a depth map. Warp the outline and
    // sample the slope towards the light to pick out bright edges.
    function billows(){
      const z=new Float32Array(w*h);
      function puff(x,y,a,b,d){
        for(let v=Math.max(0,F(y-b));v<Math.min(h,y+b);v++){
          const c=1-((v-y)/b)**2;
          if(c<=0)continue;
          for(let u=Math.max(0,F(x-a));u<Math.min(w,x+a);u++){
            const r=c-((u-x)/a)**2;
            if(r<=0)continue;
            const i=v*w+u;
            z[i]=Math.max(z[i],Math.sqrt(r)*d);
          }
        }
      }
      const ridge=kind==='bank',main=rand()*.34+.3,lumps=ridge?9:6;
      for(let i=0;i<lumps;i++){
        const f=(i+.28+rand()*.5)/lumps,x=18+span*f;
        const mound=1-Math.abs(f-main)/(ridge?.82:.51);
        const size=(.12+.8*Math.max(0,mound))*(.75+.42*rand());
        const a=span/lumps*((ridge?.76:.48)+rand()*.62),b=Math.max(1.8,size*rise*.6);
        const y=base-b*.75-2*rand();
        puff(x,y,a,b,b);
        // The rising cores carry smaller, irregular turrets on their leading edges.
        for(let j=0;j<13;j++){
          const theta=(.05+rand()*.93)*PI,r=.16+rand()*.38;
          const u=x+a*C(theta)*.85,v=y-b*S(theta)*(.65+rand()*.35);
          puff(u,v,Math.max(1.5,a*r),b*r*(.73+rand()*.5),b*(.44+r));
        }
        for(let j=0;j<6;j++){
          const u=x+(rand()-.5)*a*1.8,v=base-rand()*b*.8;
          puff(u,v,a*(.3+rand()*.5),b*(.22+.37*rand()),b*(.82+rand()*.68));
        }
      }
      puff(w/2,base-3,span*.43,5,6);
      for(let i=0;i<24;i++){
        const x=18+rand()*span,a=2+rand()*span*.087;
        puff(x,base-3+rand()*10,a,.5+rand()*3,2+rand()*4);
      }
      const depth=(x,y)=>z[clamp(R(x),0,w-1)+clamp(R(y),0,h-1)*w];
      for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        const a=px+x,b=py+y;
        const n=noise(a*.073,b*.093),m=noise(a*.18,b*.22),f=noise(a*.36,b*.54);
        const u=x+3.6*n+1.7*m+.85*f;
        const edge=ridge?clamp((Math.min(u,w-u)-5)/(span*.18),0,1):1;
        const v=base+(y-base)/(.17+.83*edge)+noise(a/(ridge?53:21),b/9)*3
          +noise(a/(ridge?15:6),b/4)*(ridge?1.25:1.9)+noise(a*.4,b*.69);
        const z0=depth(u,v);
        if(!z0)continue;
        const above=depth(u-1,v-2);
        const billow=clamp((depth(u+1,v+2)-above)*.19,-1.2,1.3);
        const high=clamp((base-v)/rise,0,1);
        const light=1.85+4.7*Math.sqrt(high)+billow*1.4+n*.43+m*.54+f*.32;
        const rim=!above&&high>.19?1.9:0;
        const density=clamp((base-y+7+n*2+m)/9,0,1);
        const shade=ridge?light*.81+rim*1.32+.6*noise(a/26,b*.52)-1.08:light+rim;
        paint(x,y,shade,Math.min(1,z0*.33)*(.31+density*.69)*Math.min(1,edge*2));
      }
    }
    // Cirrus has a faint curved spine with fine streamers running along it.
    function wisps(){
      const reverse=rand()>=.5,bend=rand()*2-1;
      for(let y=0;y<h;y++)for(let x=19;x<18+span;x++){
        const t=(x-18)/span,u=reverse?1-t:t;
        const a=px+x,arc=(u-.5)*rise*.8+bend*S(PI*u)*rise*.37;
        const b=y-base+rise*.51-arc;
        if(Math.abs(b)>rise*.8)continue;
        const v=py+b;
        const wind=noise(a/74,v/12)*6+noise(a/28,v/8)*2.1;
        const n=noise(a/40,(v+wind)/5),m=noise(a/13,(v+wind)/1.9),f=noise(a/4,v);
        const feather=noise((a+b*4)/7,u*2.5+py);
        const edge=Math.abs(b+wind)/rise;
        const plume=(1.5+noise(a*.012,py)*.95)*Math.pow(S(PI*u),.7);
        const value=plume-4.4*edge+.75*n+.48*m+.24*f+.38*feather-.49;
        if(value<=0)continue;
        paint(x,y,4+value*2+n-.38*b/rise,value*.64);
      }
    }
    if(kind==='wisp')wisps();else billows();
    // Trim empty space once. A transparent pixel around the edge keeps
    // fractional movement smooth. Only cache colors that come into view.
    const width=right-left+1,height=bottom-top+1,layers=[];
    function image(palette){
      if(layers[palette])return layers[palette];
      const art=canvas(width,height);
      const g=art.getContext('2d'),img=g.createImageData(width,height),p=img.data;
      const colors=palettes[palette];
      for(let y=0;y<height;y++)for(let x=0;x<width;x++){
        const i=(top+y)*w+left+x;
        if(!alpha[i])continue;
        const c=colors[tones[i]],k=(y*width+x)*4;
        p[k]=c>>16;p[k+1]=c>>8&255;p[k+2]=c&255;p[k+3]=alpha[i];
      }
      g.putImageData(img,0,0);
      return layers[palette]=art;
    }
    return {x:cx-w/2+left,y:baseY-base+top,w:width,h:height,speed,opacity,image};
  }

  // Center, base, span and rise at a sky height of 308, then wind speed,
  // opacity and shape. Include room for soft edges on all four sides.
  function field(seed,layout){
    return layout.map((spec,i)=>cloud(spec,seed+i*177));
  }
  const sunlit=field(1583,[
    [-430,89,182,46,.78,.81],[-247,29,155,19,.31,.4,'wisp'],
    [-220,65,156,42,.88,1],[-102,92,88,15,.49,.62],
    [4,88,89,21,.58,.81],[110,30,201,24,.37,.49,'wisp'],
    [169,67,184,58,1,1],[278,99,94,22,.7,.67],
    [435,55,126,31,.84,.97],[453,99,197,37,.63,.68]
  ]);
  const high=field(3154,[
    [-460,68,184,31,.62,.74,'wisp'],[-204,56,270,55,.47,.92,'wisp'],
    [-230,83,166,26,.74,.75,'wisp'],[-105,98,156,22,.86,.79,'wisp'],
    [21,41,279,51,.36,.82,'wisp'],[47,82,210,34,.66,.69,'wisp'],
    [175,66,301,55,.57,.93,'wisp'],[242,98,205,25,.83,.85,'wisp'],
    [451,47,233,51,.41,1,'wisp'],[447,100,247,37,.7,.85,'wisp']
  ]);
  const banks=field(4725,[
    [-419,63,254,31,.81,.94,'bank'],[-160,114,347,39,.41,.72,'bank'],
    [-252,64,301,31,1.05,.98,'bank'],[-128,26,227,29,.43,.67,'wisp'],
    [-26,81,157,11,.78,.7,'bank'],[203,116,399,59,.51,.89,'bank'],
    [82,95,224,16,.87,.81,'bank'],[194,50,302,26,.98,.96,'bank'],
    [463,102,258,44,.47,.87,'bank'],[391,43,255,39,.58,.86,'wisp'],
    [127,24,258,25,.36,.49,'wisp'],[-195,81,292,12,.97,.84,'bank'],
  ]);
  function skyFor(weather){
    if(weather==='Clear')return sunlit;
    if(weather==='Wind')return high;
    return banks;
  }

  // At Fit and during high-resolution pans, draw the moving clouds at
  // their native size and enlarge the combined strip just once.
  const bottom=Math.max(...[...sunlit,...high,...banks].map(c=>c.y+c.h));
  let strip;
  return function clouds(scene,weather,air,cam,travel,W,H,light,dusk){
    const previous=skyFor(air.old.weather),current=skyFor(weather);
    let ctx=scene,scale=H/308;
    if(scale>1||scene.getTransform().a>1){
      if(!strip||strip.width<W){
        strip=canvas(Math.max(Glenmoss.valleyWidth,Math.ceil(W)),bottom);
      }
      ctx=strip.getContext('2d');
      ctx.clearRect(0,0,strip.width,bottom);
      scale=1;
    }
    const period=1104;
    const storm=air.wet*.48+air.severe*.3;
    const tint=[(1-light)*(1-dusk)*.73,light*(1-.88*dusk)*(1-storm),dusk*(1-storm),storm*(.3+.7*light)];
    // Blend at native size before moving the strip's clouds. Wind and
    // panning change only their positions. Keep one current tint per cloud.
    const blend=ctx!==scene&&tint.filter(a=>a>=.002).length>1;
    function drift(field,weight){
      if(!weight)return;
      const key=blend&&tint.join(',')+'/'+weight;
      function layers(g,c,x,y,height){
        for(let i=0;i<tint.length;i++)if(tint[i]>=.002){
          g.globalAlpha=tint[i]*c.opacity*weight;
          g.drawImage(c.image(i),x,y,c.w,height);
        }
      }
      for(const c of field){
        const left=W/2+c.x+travel*c.speed-cam*(.085+.13*c.speed);
        // Start with the first copy whose right edge reaches the viewport.
        const start=left-F((left+c.w)/period)*period;
        if(start>=W)continue;
        if(blend&&c.tintKey!==key){
          c.blend??=canvas(c.w,c.h);
          const g=c.blend.getContext('2d');
          g.clearRect(0,0,c.w,c.h);
          layers(g,c,0,0,c.h);
          c.tintKey=key;
        }
        for(let x=start;x<W;x+=period){
          if(blend)ctx.drawImage(c.blend,x,c.y);
          else layers(ctx,c,x,c.y*scale,c.h*scale);
        }
      }
    }
    // Rain, mist and snow share a bank. Never fade it against itself.
    if(previous===current)drift(current,1);
    else{
      drift(previous,1-air.mix);
      drift(current,air.mix);
    }
    ctx.globalAlpha=1;
    if(ctx!==scene)scene.drawImage(strip,0,0,strip.width,bottom*H/308);
  };
}
