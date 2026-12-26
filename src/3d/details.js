/* Small-scale craft, light and weather. Nothing here consumes world RNG. */
const GlenDetails=(()=>{
  const {sin:S,cos:C,PI}=Math;
  const {random,tint,surface:K,TAU}=GlenMesh;
  const {house,facing,shaft,land,floor,postZ,rock}=GlenLand;
  const timber=0x775030,band=0x3e3430;
  function barrel(m,x,z,s=1){
    m.push(x,land(x,z),z,x,0,0,s);
    for(const [a,b,r,q] of [[0,.24,.32,.37],[.24,.69,.37,.38],[.69,.93,.38,.32]]){
      m.tube([0,a,0],[0,b,0],r,q,timber,12,K.wood);
    }
    for(const y of [.126,.32,.655,.844]){
      const r=y<.2||y>.7?.37:.394;
      m.tube([0,y,0],[0,y+.054,0],r,r,band,12,0,false);
    }
    m.tube([0,.94,0],[0,.965,0],.289,.289,0x9c794d,10,K.wood);m.pop();
  }
  function cart(m,x,z,angle){
    m.push(x,land(x,z),z,angle);
    const rng=random(8976);
    for(let j=0;j<5;j++)m.box(-.55+j*.274,.58,0,.264,.13,2.1,timber,K.wood);
    for(const s of [-1,1]){
      m.box(s*.57,.482,1.1,.105,.124,4.26,timber,K.wood);
      for(let j=0;j<3;j++){
        m.box(.68*s,.695+j*.22,0,.079,.178,2.11,0x8e633c,K.wood);
        m.box(0,.695+j*.22,s,1.44,.186,.079,timber,K.wood);
      }
      for(const j of [-1,1])m.box(.744*s,.97,j*.8,.096,.76,.104,band);
      const v=i=>[.91*s,.642+.656*S(i*TAU/18),.656*C(i*TAU/18)];
      for(let i=0;i<18;i++){
        m.tube(v(i),v(i+1),.068,.068,band,5);
        if(i%2)m.tube([.91*s,.642,0],v(i),.028,.029,timber,5);
      }
      m.tube([0,.642,0],[s*1.06,.642,0],.088,.088,timber,7);
    }
    for(let j=0;j<16;j++){
      const x=rng()-.5,y=.768+rng()*.42;
      m.tube([x,y,-1.28],[x,y,1.16],.125,.145,0x4f3929,7,K.wood);
      m.tube([x,y,1.16],[x,y,1.18],.133,.133,0xaa8255,7,K.wood);
    }
    m.pop();
  }
  function wall(m,rng,x,z,dx,dz,n){
    for(let j=0;j<n;j++){
      const u=x+dx*j,v=z+dz*j,y=land(u,v);
      for(let h=0;h<3;h++){
        const r=h%2*.26;
        m.orb(u+dx*r,y+h*.218+.062,v+dz*r,.415-h*.045,.204,.36-h*.026,
          tint(0x8c8272,.83+rng()*.44),6,K.stone,.193);
      }
    }
  }
  function props(m,w){
    const rng=random(591);
    cart(m,-10.21,-2.57,1.41);
    cart(m,14.2,-3.36,-1.83);
    wall(m,rng,-20,1.95,.568,.057,9);
    wall(m,rng,-18,-2.19,-.61,-.044,14);
    wall(m,rng,6.15,3.51,.197,.55,11);
    wall(m,rng,7.29,-2.55,.572,-.161,5);
    wall(m,rng,-10.48,10.04,.594,.117,9);
    wall(m,rng,19.21,2.04,.64,.08,14);
    for(const h of w.houses){
      if(h.build<3)continue;
      const [u,,v]=house(h);
      for(let i=0;i<3;i++)barrel(m,u+3.17+.43*i,v+1.42-.722*i,.8+.3*rng());
    }
    for(const [x,z] of [[-3.14,-3.1],[-3.04,-2.33],[-11.84,1.44],[6.42,-2.28],[17.1,-3.91],[16.78,-3.17]])barrel(m,x,z,.83);
    for(const side of [-1,1])for(let i=0;i<79;i++){
      const z=rng()*26-13,x=GlenLand.river(z)+side*(2.43+rng()*.47);
      if(Math.abs(z)<1.61)continue;
      for(let j=0;j<6;j++){
        const y=Math.max(land(x,z),-.48),k=rng()*.22;
        m.tri([x-.026+k,y,z],[x+.031+k,y,z+.04],[x+.63*(rng()-.5),y+.2+rng()*.66,z+.113],0x6f8239,K.grass,[0,1,0]);
      }
    }
    // Approach timbers at the four corners of the public garden.
    for(const z of [1.5,9.37])for(const x of [-11.32,-3.59]){
      const y=land(x,z);
      m.box(x,y+.56,z,.146,1.32,.146,timber,K.wood);
      m.box(x,y+1.14,z,.205,.087,.205,band);
    }
  }
  function lamps(w){
    const items=[];
    for(const l of w.lighting.posts){
      const x=l.x/10,z=postZ(l);
      items.push([x,floor(x,z)+2.21,z,l.lit]);
    }
    items.push([18.835,land(18.9,-6.3)+1.982,-3.643,true]);
    items.push([shaft[0]+1.35,land(...shaft)+2.01,shaft[1]+.31,true]);
    for(const h of w.houses){
      if(h.build<5)continue;
      const [x,y,z]=house(h),a=facing(h);
      const porch=h.style===0?3.65:2.65;
      items.push([x+1.24*C(a)+porch*S(a),y+2.11,z+porch*C(a)-1.24*S(a),h.lantern?.lit!==false]);
    }
    return items;
  }
  function fixtures(m,items){
    for(const [x,y,z,on] of items){
      m.push(x,y,z);
      m.tube([0,.18,0],[0,.61,0],.022,.019,band,5);
      m.box(0,0,0,.306,.464,.306,on?0xffb447:0x574934,on?K.light:0);
      for(const s of [-1,1])for(const j of [-1,1])m.box(.15*s,0,.15*j,.032,.49,.032,band);
      m.box(0,-.254,0,.399,.07,.396,band);
      m.tube([0,.227,0],[0,.376,0],.309,.084,band,8);
      m.pop();
    }
  }
  function glow(m,cam,x,y,z,r,c,k=K.halo){
    m.disc(x+.038*cam.eye[0],y+.038*cam.eye[1],z+.038*cam.eye[2],r,r,c,k,cam.right,cam.up);
  }
  function atmosphere(m,items,w,cam,t,day,lights,season){
    for(const [x,y,z,on] of items){
      if(!on)continue;
      const r=1+.042*S(5*t+z)+.081*C(t*3.8+x);
      lights.push([x,y-.45,z,(17.2-day*12.9)]);
      glow(m,cam,x,y,z,r*(1.6-day*.77),0xf17c1b);
      glow(m,cam,x,y,z,r*.434,0xffdf72);
    }
    for(const h of w.houses){
      if(h.build<7)continue;
      const [x,y,z]=house(h),a=facing(h);
      const sx=x+1.38*C(a)-.62*S(a),sz=z-.62*C(a)-1.38*S(a);
      for(let i=0;i<8;i++){
        const p=((t*.24+i/8+h.id*.341)%1);
        glow(m,cam,sx+p*p*2.92+.15*S(p*7+t),y+GlenVillage.peak(h)+1+p*3.21,sz+.21*C(4*p+t),.256+p*.97,day>.33?0xb6b2a9:0x6d7182,K.mist);
      }
      for(const s of [-1,1]){
        const u=x+1.69*s*C(a)+2.56*S(a),v=z+2.56*C(a)-1.69*s*S(a);
        lights.push([u,y+1.5,v,8.1-day*7.44]);
        glow(m,cam,u,y+1.65,v,1.22-.73*day,0xf6841b);
      }
    }
    if(day<.15&&season!=='Winter')for(let i=0;i<27;i++){
      const x=-2.5+5.7*S(i*87)+.43*S(1.51*t+i),z=3.2+7.78*C(i*43)+.46*S(.747*t+i);
      const y=floor(x,z)+1.36+.47*S(t+i*5);
      const r=.016*(1.2+S(2.13*t+i));
      glow(m,cam,x,y,z,r*6.2,0xc4ee6e,K.mist);
      glow(m,cam,x,y,z,r,0xffebb4);
    }
    if(season==='Winter')for(let i=0;i<309;i++){
      const f=i*18.52+.073*t;
      const x=25.7*C(i*35.89)+1.31*S(f),z=19.61*S(i*53.2)+.56*C(f*2.4);
      const y=12-13*((i*.78761+t*.053)%1);
      glow(m,cam,x,y,z,.024+.012*C(i),0xe6f7ff,K.mist);
    }
    for(let i=0;i<16;i++){
      const u=(i*71.7+t*.35)%1;
      glow(m,cam,1.36+2.32*C(i*37.4),-.31+u*1.047,-11+u*.84,.36+u*.91,0xb4dbeb,K.mist);
    }
  }
  return {props,lamps,fixtures,atmosphere};
})();
