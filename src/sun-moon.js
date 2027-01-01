/* Highland light. Cache the two elevations of each disc with its glow.
   All coordinates on a disc are relative to its radius. */
function drawSunAndMoon({buffer,ease}){
  const {clamp}=Glenmoss,{floor,round}=Math;
  const size=192,center=size/2;
  const rgb=color=>[color>>16,color>>8&255,color&255];
  const sunlight=[0xffaf46,0xffcb64,0xffde87,0xfff1ad,0xfff5c5,0xfffbdc,0xffffe7,0xfffff4].map(rgb);
  const moonlight=[0x476696,0x6d8aaf,0x889fbe,0x9cb3cf,0xb1c4d5,0xc4dae5,0xd8e5ed,0xe2eced,0xecf4ee,0xfffdef].map(rgb);

  // Dark lunar seas and smaller impacts with bright rims. Sample the same
  // relief at both elevations so the details stay fixed during the fade.
  const seas=[
    [-.52,-.05,.31,.47],[-.29,-.34,.27,.25],[-.12,-.45,.21,.19],
    [-.24,-.04,.17,.17],[-.64,.28,.12,.17],[-.39,.36,.18,.14],
    [.12,-.20,.18,.14],[.33,-.08,.20,.20],[.55,.08,.15,.15],
    [.64,-.24,.115,.11],[.16,.25,.10,.09],[.48,.24,.13,.1]
  ];
  const craters=[
    [-.24,.59,.089],[.44,-.45,.085],[-.33,.01,.097],[-.51,-.37,.058],
    [.69,.3,.074],[.01,.07,.061],[-.47,.30,.064],[.03,-.66,.062]
  ];
  function lunarSurface(u,v,z,i,j){
    function grain(n){
      const value=Math.sin(i*127.1+j*311.7+29.8*n)*43758.5453;
      return (value-floor(value))*2-1;
    }
    const a=u+.075*grain(7),b=v+.065*grain(21);
    let basin=3;
    for(const [x,y,w,h] of seas)basin=Math.min(basin,((a-x)/w)**2+((b-y)/h)**2);
    let tone=.97-.29*(1-z)-v*.048+grain(4)*.095+grain(97)*.055;
    tone-=clamp((1.43-basin+grain(45)*.36)*.91,0,1)*.39;
    for(const [x,y,r] of craters){
      const d=Math.hypot(u-x,v-y)/r;
      if(d<.65)tone-=.17;else if(d<1.22)tone+=.15;
      if(d<3&&Math.min(Math.abs(u-x),Math.abs(v-y))<.018)tone+=.075*(3-d);
    }
    return moonlight[round(clamp(tone,0,1)*(moonlight.length-1))];
  }
  function solarSurface(v,z){
    const shade=clamp(1.56*z-.13*v+.08,0,1)*(sunlight.length-1);
    const a=sunlight[floor(shade)],b=sunlight[Math.ceil(shade)];
    return a.map((c,n)=>c+(b[n]-c)*(shade-floor(shade)));
  }

  function disk(moon,low){
    const radius=moon?13.2:11.45,spread=moon?26:35;
    const halo=rgb(moon?0x98c1fb:low?0xff8e3f:0xffda75);
    const rim=rgb(moon?0xdeefff:low?0xffbd69:0xfff6b3);
    const warmth=rgb(moon?0xffb370:0xff8738);
    return buffer(size,size,ctx=>{
      const image=ctx.createImageData(size,size),pixels=image.data;
      for(let j=0;j<size;j++)for(let i=0;i<size;i++){
        const x=i-center+.5,y=j-center+.5,d=Math.sqrt(x*x+y*y);
        if(d>=center-1)continue;
        // A narrow bright fringe dissolves into a broad atmospheric glow.
        const h=Math.max(0,d-radius),near=Math.exp(-h/(moon?3.1:6.3));
        const glow=(moon?.24:.77)*(.63*near+.68*Math.exp(-((h/spread)**1.48)));
        const outer=clamp(glow*Math.min(1,(center-1-d)/13),0,1);
        const cover=clamp((radius-d)*1.16+.48,0,1),alpha=cover+outer*(1-cover);
        const k=(j*size+i)*4;
        for(let c=0;c<3;c++)pixels[k+c]=round(halo[c]*(1-near)+rim[c]*near);
        pixels[k+3]=round(255*alpha);
        if(!cover)continue;
        const u=x/radius,v=y/radius,z=Math.sqrt(Math.max(0,1-u*u-v*v));
        const face=moon?lunarSurface(u,v,z,i,j):solarSurface(v,z);
        const tint=low?(moon?.29:clamp(.28+.34*v,0,.84)):0;
        const weight=cover/alpha;
        for(let c=0;c<3;c++){
          const color=face[c]+(warmth[c]-face[c])*tint;
          pixels[k+c]=round(pixels[k+c]*(1-weight)+color*weight);
        }
      }
      ctx.putImageData(image,0,0);
    });
  }
  const sun={high:disk(false,false),low:disk(false,true)};
  const moon={high:disk(true,false),low:disk(true,true)};
  return function paintDisc(ctx,isMoon,x,y,progress){
    const art=isMoon?moon:sun,altitude=Math.min(progress,1-progress);
    const warm=ease((.29-altitude)/.23);
    ctx.globalAlpha=ease(altitude*15);
    ctx.drawImage(art.high,x-center,y-center);
    if(warm){
      ctx.globalAlpha*=warm;
      ctx.drawImage(art.low,x-center,y-center);
    }
    ctx.globalAlpha=1;
  };
}
