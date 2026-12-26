/* Each species shares a small set of closed, solid meshes. Local +Y runs
   along the stem and +Z is its upper side. Even the coarse meshes have a
   keel, a back and a pointed tip. No leaf masks or camera-facing geometry. */
const GlenPlants=(()=>{
  const {Mesh,unit,cross,minus,tint,surface:K}=GlenMesh;
  const {cos,sin}=Math;
  const tone=l=>tint(0xb3b3b3,l);
  const mix=(a,b,f)=>a.map((v,i)=>v+(b[i]-v)*f);

  function leaf(m,a,b,width,depth,col,kind,bend=0){
    const axis=unit(minus(b,a)),side=unit(cross(axis,[0,0,1])),up=cross(side,axis);
    let prev;
    for(const f of bend?[.28,.69]:[.43]){
      const mid=mix(a,b,f);
      const at=(w,h)=>mid.map((v,i)=>v+w*width*side[i]+(h*depth+bend*4*f*(1-f))*up[i]);
      const ring=[at(1,0),at(0,1),at(-1,0),at(0,-.65)];
      for(let i=0;i<4;i++){
        const j=(i+1)%4;
        if(prev)m.quad(prev[j],prev[i],ring[i],ring[j],col,kind);
        else m.tri(a,ring[i],ring[j],tint(col,.8),kind);
      }
      prev=ring;
    }
    for(let i=0;i<4;i++)m.tri(b,prev[(i+1)%4],prev[i],col,kind);
  }

  function fir(m,fine){
    // Drooping branch with a raised tip, fine lateral shoots and lighter
    // new growth on top. The shared stem stays visible from underneath.
    const start=[0,0,0],joint=[0,.62,-.31],end=[0,1,.035];
    m.tube(start,joint,.061,.036,0x543b2c,5,K.wood);
    m.tube(joint,end,.036,0,0x65513c,4,K.wood);
    leaf(m,[0,.07,-.04],end,.32,.3,tone(.87),K.fir,-.29);
    const n=fine?7:4;
    for(let i=0;i<n;i++)for(const s of [-1,1]){
      const q=.09+.78*(i+(s+1)*.18)/n;
      const a=q<.62?mix(start,joint,q/.62):mix(joint,end,(q-.62)/.38);
      const r=1-.68*q;
      const b=[s*r*(.83+.22*cos(i*4+s)),q+.34*r,a[2]+r*(.24*sin(4*i+s)-.23)];
      leaf(m,a,b,(fine?.133:.19)*r,.274*r,tone(1.04+.25*q+.1*sin(i)),K.fir);
      if(fine){
        for(let j=0;j<3;j++){
          const base=mix(a,b,.18+.22*j);
          leaf(m,base,[base[0]+s*r*(.21+.08*j),base[1]+.166*r,base[2]+r*(j===1?.33:-.31)],
            .069*r,.104*r,tone(1.16+.17*q+.12*j),K.fir);
        }
      }
    }
  }
  function twig(m,fine){
    m.tube([0,0,0],[0,.894,0],.039,.016,0x5f4631,4,K.wood);
    const n=fine?5:3;
    for(let i=0;i<n;i++)for(const s of [-1,1]){
      const q=.075+.692*(i+(s+1)*.18)/n,h=sin(3*i+1.1*s);
      const a=[0,q,0],b=[s*(.81-.44*q+.1*h),q+.24,.39*h-.13];
      leaf(m,a,b,.136,.052,tone(1.08+.26*q+.12*h),K.leaves,fine?.12:0);
    }
    leaf(m,[0,.67,0],[0,1,.15],.23,.076,tone(1.47),K.leaves,.054);
  }
  function fern(m,fine){
    const n=fine?7:3;
    const stem=q=>[0,q,.62*4*q*(1-q)];
    if(fine){
      for(let j=0;j<5;j++)m.tube(stem(j/5),stem((j+1)/5),.032,.029,0xd8dfb0,3,K.fern);
    }else leaf(m,stem(0),stem(1),.32,.136,tone(.9),K.fern,.58);
    for(let j=0;j<n;j++)for(const s of [-1,1]){
      const f=.13+.77*j/n,a=stem(f),h=sin(f*2.8+.33);
      leaf(m,a,[h*s,f+.16,a[2]+.59*(.55-f)],fine?.068:.15,.074,
        tone(.94+.59*f+.1*s),K.fern);
    }
  }
  function wheat(m,fine){
    m.tube([0,0,0],[0,.93,0],.203,.116,0xb4ae87,4,K.grass);
    leaf(m,[0,.69,0],[.44,1,0],.56,.52,0xf6f0db,K.grass);
    if(fine)for(let j=0;j<7;j++){
      const f=j/7;
      leaf(m,[.38*f,.72+.21*f,0],[(j%2?1:-1)*.78+.38*f,.818+.19*f,.36*sin(4*j)],
        .047,.264,0xfffbee,K.grass);
    }
  }
  const models={fir,twig,fern,wheat,
    blade:(m,fine)=>leaf(m,[0,0,0],[0,1,0],1,.277,0xffffff,K.grass,fine?.96:0),
    ivy:(m,fine)=>leaf(m,[0,0,0],[0,1,.16],1,.29,0xffffff,K.leaves,fine?.26:0)
  };
  const cache=new Map();
  function model(id,fine){
    const key=id+fine;
    if(!cache.has(key)){
      const mesh=new Mesh(2400);
      models[id](mesh,fine);
      cache.set(key,mesh);
    }
    return cache.get(key);
  }
  return {model,species:Object.keys(models)};
})();
