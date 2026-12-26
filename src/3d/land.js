/* Coordinates in metres, with +z downstream. The original valley's
   east-west distances still drive the shared clock, travel and project IDs. */
const GlenLand=(()=>{
  const {sin:S,cos:C,abs:A,max,min,PI}=Math;
  const {tint,random,TAU,surface:K}=GlenMesh;
  const sat=x=>min(1,max(0,x));
  const ease=x=>sat(x)**2*(3-2*sat(x));
  const river=z=>1.6+S(z*.22)*1.15*ease(A(z)*.15)+S(z*.09)*ease(A(z)*.06);
  const bank=(x,z)=>A(x-river(z))-2.43-.46*S(z*.64)-.33*C(x*.88+z*.74);
  const road=x=>S(x*.21)*min(1,A(x)/19)*.94+S(x*.55)*.15;
  const waterLevel=z=>-.465+5.25*ease((-z-11.33)/1.796);
  function land(x,z){
    const d=bank(x,z);
    const hill=ease((A(z)-9.5)/11),cliff=ease((-z-13)/3);
    const ridge=.51*S(x*.25+z*.06)+.28*C(x*.41-z*.32)+.16*C(z*.95);
    const low=.14*S(x*.3)+.09*C(z*.6+x*.06)+.045*S(.88*x+.61*z);
    const y=low+hill*(ridge*1.6+2)+cliff*(4+ridge)+ease((A(x)-23)/34)*(1.55+ridge);
    // Cut through the two ridges as well as the meadow. The upstream
    // rim meets the cliff, so the river never ends at a flat hillside.
    const bed=waterLevel(z)-.944;
    const rim=y+max(0,waterLevel(z)+.34-y)*ease((-z-11.45)/1.68);
    return rim+(bed-rim)*(1-ease((d+1.19)/1.93));
  }
  const bridge=x=>.28+.24*S(PI*sat((x+2.52)/8.24));
  const floor=(x,z)=>A(x-1.6)<4.12&&A(z)<1.68?bridge(x):land(x,z);
  const house=h=>{
    const x=h.x/10,i=h.style,z=h.z??([-5.85,5.55,6,-6.2,-6,5.6][i]??-6)+road(x);
    return [x,land(x,z),z];
  };
  const garden=c=>[c.x/10,2.62+c.row*1.9];
  const facing=h=>h.angle??(house(h)[2]>0?PI+.09:-.08);
  const shaft=[Glenmoss.pitX/10,-4.45];
  const orchard={'-398':-5,'-229':3.1,'-56':-2.4,'-78':-2.0,'175':3.85,'451':4.2};
  function treeZ(t){
    const z=orchard[t.x]??(t.id%2?-1:1)*(4.1+t.id*1.7%5.4);
    return z+road(t.x/10);
  }
  const postZ=l=>Math.abs(l.x-16)<55?-1.38:road(l.x/10)+(l.x%3?1.54:-1.56);
  const nestZ=n=>road(n.x/10)+(n.x<0?2.45:-2.25);
  const graveZ=g=>road(g.x/10)-2.3;
  const seasons={
    Spring:[0x758744,0x5e8735,0x375d26,0xe6ded0],
    Summer:[0x71813c,0x688437,0x466831,0xf4c858],
    Autumn:[0x948043,0xd38430,0x9e4721,0xf8bd44],
    Winter:[0x737854,0x6a593f,0x594533,0xd4e2fc]
  };
  function spur(x,z){
    const t=Math.max(0,Math.min(1,-z/7.5));
    return Math.min(
      Math.hypot((x+13.2+.9*S(z))*.89,z+2.95)-1.24,
      Math.hypot((x+4.3)*1.04,z+2.14)-1.1,
      Math.hypot(x+7.7,z-1.5)-1.05,
      Math.hypot(x+15.4+.03*z,z-3.16)-1.3,
      Math.hypot(x-9.8-z*.58,z-3)-1.58,
      Math.hypot(x-14.05,z-2.57)-1.25,
      Math.hypot((x-10.2-1.49*t)*.95,z+7.5*t)-.99,
      Math.hypot((x-15.3+z*.32)*.83,z+6.5*t)-1.23,
      Math.hypot((x-19.5)*.82,z+2.3)-1.25);
  }
  function track(x,z){
    return Math.abs(road(x)-z)<1.2+S(1.82*x)*.08||spur(x,z)<.13;
  }
  function ground(m,p,rng){
    const c=()=>rng()-.5;
    // Fine triangulation at water and paths, coarser beyond the treeline.
    const xs=[],zs=[];
    for(let x=-210;x<=210;x+=A(x)<68?.56:A(x)<85?2:10)xs.push(x);
    for(let z=-210;z<=210;z+=A(z)<24?.48:A(z)<60?.88:4)zs.push(z);
    let prev;
    for(const z of zs){
      const row=xs.map(x=>{
        const u=x+c()*.31,v=z+c()*.31;
        return [u,land(u,v)+c()*.044,v];
      });
      if(prev)for(let i=1;i<row.length;i++){
        // The field shader reads lane coverage from the red channel.
        const color=0x009070;
        const a=prev[i-1],b=row[i-1],d=prev[i],e=row[i];
        const normal=GlenMesh.unit(GlenMesh.cross([b[0]-a[0],b[1]-a[1],b[2]-a[2]],[d[0]-a[0],d[1]-a[1],d[2]-a[2]]));
        for(const pt of [a,b,e,a,e,d]){
          const [x,,z]=pt;
          const path=sat(.5-spur(x,z)*.58);
          m.vertex(pt,normal,color|(Math.round(path*255)<<16),K.soil);
        }
      }
      prev=row;
    }
    for(let i=0;i<930;i++){
      const x=c()*125,z=road(x)+c()*3.6;
      if(A(x-1.6)<4)continue;
      m.orb(x,land(x,z)+.005,z,.036+rng()*.11,.016+rng()*.036,.044+rng()*.07,
        tint(0xaca296,.84+rng()*.35),4,K.stone);
    }
  }
  function rock(m,rng,x,y,z,r,h=r,w=r){
    m.push(x,y,z,rng()*6);
    m.orb(0,0,0,r,h,w,tint(0x797970,.77+rng()*.5),r>.65?12:6,K.stone,.115);
    if(r>.44&&rng()<.64){
      for(let j=0;j<8;j++){
        const a=j*2.4;
        m.spray([.03,h*.79,0],[.52*r*S(a),h*1.27,.5*r*C(a)],.18*r,0x5f772d,K.fern,j%3,rng()*3);
      }
    }
    m.pop();
  }
  function stream(m,rng=random(18)){
    const edge=(f,z)=>[river(z)+f*(z< -11?3.16:3.58),waterLevel(z)+.015*S(z*3.2+f*1.8),z];
    for(let z=-90;z<90;z+=.25){
      if(z>=-14&&z< -11.25)continue;
      m.quad(edge(-1,z),edge(-1,z+.25),edge(1,z+.25),edge(1,z),0x174857,K.water);
    }
    // A continuous curved lip, then irregular narrow veils over exposed
    // rocks. Each ribbon runs well below the pool to avoid floating edges.
    const lip=(f,t)=>{
      const p=edge(f,-14),q=edge(f,-11.25);
      const u=ease(t*4),wobble=.32*S(7*f)+.254*S(17*f);
      const drop=min(1,max(0,(t-.17)/.83));
      return [p[0]+(q[0]-p[0])*u+u*.11*S(12*f+t),4.785-5.64*drop*drop+.032*S(11*f+t),
        -14+1.29*u+1.43*t+u*wobble];
    };
    for(let j=3;j<69;j++){
      const f=j/36-1,s=(j+1)/36-1;
      for(let i=0;i<16;i++){
        const p=i/16,q=p+1/16;
        m.quad(lip(f,p),lip(f,q),lip(s,q),lip(s,p),0xb2d3d6,i>=3?K.falls:K.water);
      }
      const [x,,z]=lip(f,1);
      if(Math.abs(f)>.72)continue;
      const r=.22+rng()*.46;
      m.orb(x,-.424,z,r,.093+rng()*.236,r*.77,0x9bdfea,7,K.foam,.31);
    }
  }
  function banks(m,rng){
    const cascade=random(201);
    for(const [x,z,r] of [[.74,-12.61,.49],[-1.53,-12.83,.88],[2.89,-12.84,.89],
        [2.61,-14.19,.62],[-.65,-14.67,.46],[.12,-15.83,.28],[1.83,-13.45,.24]]){
      rock(m,cascade,x,4.337,z,r,r*1.009,r*1.43);
    }
    for(const side of [-1,1]){
      for(let i=0;i<220;i++){
        const z=rng()*44-22,x=river(z)+side*(2.04+.48*S(z*.64)+rng()*.88);
        const r=.12+rng()**2*.77;
        // Leave room for both the deck and the bridge approaches.
        const y=A(z)<2.6?-1.38:max(-.61,land(x,z)-.13);
        rock(m,rng,x,y,z,r,r*(.56+rng()*.65),r*1.32);
      }
      for(let i=0;i<26;i++){
        const x=river(-12)+side*(2.5+rng()*8),z=-13-rng()*2;
        rock(m,rng,x,1.22+rng()*2.6,z,1.3+rng()*1.2,1.52+rng()*2.6,1.7);
      }
    }
    for(let i=0;i<27;i++){
      const z=rng()*25-9,x=river(z)+(rng()-.5)*3.9,r=.09+rng()*.36;
      rock(m,rng,x,-.59,z,r,r*.86,r);
      for(let j=0;j<4;j++){
        const q=j*1.47;
        m.orb(x+.82*r*S(q),-.473,z+r*.43+r*C(q),r*.626,.022,r*.597,0x7e989b,6,K.stone,.29);
      }
    }
  }
  function pine(m,rng,x,y,z,h,fine){
    const bark=tint(0x503929,.72+rng()*.65);
    m.tube([x,y-.55,z],[x,y+h,z],.043*h,.009*h,bark,6,K.wood,false);
    const color=tint(rng()<.5?0x355543:0x415631,.69+rng()*.55);
    const count=fine?14:8;
    for(let j=0;j<count;j++){
      const level=j/count,t=y+h*(.12+.825*level);
      const n=fine?12:8;
      for(let i=0;i<n;i++){
        const a=i*TAU/n+j*2+.17*rng(),radius=h*(.286-.236*level)*(.72+rng()*.37);
        const d=h*(.07+rng()*.086)*(1.-.61*level);
        const base=[x,t+d*.41,z],tip=[x+C(a)*radius,t-d*.61+level*h*.017,z+S(a)*radius];
        const col=tint(color,.73+.51*level+rng()*.28);
        m.spray(base,tip,.46*radius,col,K.fir,i%3,1.39+.6*rng());
        m.spray(base,tip,.35*radius,col,K.fir,(i+1)%3,.21*rng());
        if(fine&&i%2){
          m.tube(base,tip,h*.007,.001,bark,3,K.wood,false);
          const b=[(x+tip[0])*.5,t,(z+tip[2])*.5];
          for(let j of [-1,1]){
            m.spray(b,[tip[0]+j*S(a)*d*.6,tip[1]-.44*d,tip[2]-j*C(a)*d*.6],.26*radius,col,K.fir,0,.75*j);
          }
        }
      }
    }
    for(let j=0;j<4;j++)m.spray([x,y+h*.81,z],[x,y+h*1.019,z],.062*h,color,K.fir,0,j);
  }
  function woods(m,w,p,season){
    for(const t of w.trees){
      const x=t.x/10,z=treeZ(t),y=land(x,z),rng=random(t.id*2891);
      if(t.burnedAt!==undefined||t.size<.25){
        m.tube([x,y-.1,z],[x,y+.48,z],.39,.32,t.burnedAt?0x362829:0x76452a,8,K.wood);continue;
      }
      const h=(t.type==='Apple'?3.69:Math.min(9.5,Glenmoss.treeHeight(t)*.096))*t.size;
      if(t.type==='Pine'){pine(m,rng,x,y,z,h,true);continue}
      const birch=t.type==='Birch',trunk=birch?0xc4ba9e:0x544031;
      m.tube([x,y-.25,z],[x+.12,y+h*.74,z],h*.062,h*.019,trunk,8,K.wood);
      for(let i=0;i<10;i++){
        const a=i*2.4,r=h*(.145+rng()*.21),u=x+r*C(a),v=z+r*S(a);
        const b=y+h*(.54+rng()*.32),q=[(x+u)/2,b-h*.16,(z+v)/2];
        m.tube([x,y+h*.29,z],q,.04*h,.021*h,trunk,5,K.wood);
        m.tube(q,[u,b,v],.026*h,.009*h,trunk,4,K.wood);
        m.tube(q,[u-.38,b+.24,v+.46],.014*h,.006*h,trunk,4,K.wood);
        if(season==='Winter'){
          m.tube([u,b,v],[u+.2,b+h*.14,v-.31],.052,.012,trunk,4,K.wood);
          // Fine branching twigs catch smaller patches of snow than a conifer.
          for(let j=0;j<6;j++){
            const f=[u+.56*S(j+a),b+rng()*.61+.27,v+.67*C(j+a)];
            m.tube([u,b,v],f,.031,.008,trunk,4,K.wood,false);
            m.tube(f,[f[0]+.16*C(j),f[1]+.29,f[2]+.24*S(j)],.016,.004,0x998a71,3,K.wood,false);
          }
          continue;
        }
        const col=tint(p[i%3?1:2],.78+rng()*.45);
        for(let j=0;j<46;j++){
          const a=TAU*j/46,r=h*(.117+rng()*.16);
          const tip=[u+C(a)*r,b+(rng()-.41)*h*.39,v+S(a)*r];
          const end=[tip[0],tip[1]+.24,tip[2]];
          const leafColor=tint(col,.72+rng()*.54);
          const twist=TAU*rng();
          m.spray([u,b,v],end,.47*r,leafColor,K.leaves,0,twist);
          for(const s of [-1,1]){
            const base=[u+.56*(end[0]-u),b+.56*(end[1]-b),v+.56*(end[2]-v)];
            m.spray(base,[end[0]-.41*s*S(a),end[1]-.26,end[2]+.41*s*C(a)],r*.27,leafColor,K.leaves,0,twist+s);
          }
        }
        if(season==='Spring'&&t.type==='Apple')for(let j=0;j<5;j++)
          m.orb(u+(rng()-.5)*2,b+.43*rng(),v+(rng()-.5)*2,.093,.075,.1,0xffe4db,4);
      }
    }
  }
  function landscape(m,w,season){
    const p=seasons[season],rng=random(6892),c=()=>rng()-.5;
    ground(m,p,rng);banks(m,rng);
    for(let i=0;i<520;i++){
      const x=c()*168,z=c()*83;
      if(A(z)<11||A(x-river(z))<3||z>10&&z<17&&A(x)<19)continue;
      pine(m,rng,x,land(x,z),z,3+rng()*8,A(z)<17&&A(x)<32);
    }
    for(let i=0;i<680;i++){
      const x=c()*144,z=c()*40;
      if(track(x,z)||A(z)<2||A(z)<14&&A(x)<22||bank(x,z)<.2)continue;
      rock(m,rng,x,land(x,z)-.11,z,.3+rng()**2*(A(z)>10?2.3:.92));
    }
    // Ferns, clustered boulders and saplings fill the rocky margin,
    // leaving a clear strip of meadow between them and the cottages.
    for(const [x,z] of [[-20,-4],[-20.6,9.4],[-11,-12],[-7,-10],[7,-8],[9,-13],[19,-11],
        [14,-12],[22,-6],[23,1],[22,8],[18.6,9],[-14.6,10.3],[-13,11.5],[-3.65,12.9],[6.25,11.9]]){
      pine(m,rng,x,land(x,z),z,5+rng()*4.1,true);
      for(let j=0;j<6;j++){
        const u=x+c()*3,v=z+c()*3;
        rock(m,rng,u,land(u,v),v,.24+rng()*.52);
      }
    }
    for(let i=0;i<1640;i++){
      const x=c()*89,z=c()*32;
      if(track(x,z)||bank(x,z)<.4||x<-3&&x>-12&&z>1.3&&z<10)continue;
      const y=land(x,z),h=.38+rng()*.49;
      for(let j=0;j<12;j++){
        const a=j*2.4;
        m.spray([x,y-.08,z],[x+.64*h*S(a),y+h*(.28+rng()*.51),z+.64*h*C(a)],.156*h,
          season==='Autumn'?0xa06523:0x617832,K.fern,j%3,1.08+rng());
      }
    }
    // The gallery and stream edge are left damp. Bellflowers grow in
    // small clusters here, including between the stones of the garden wall.
    if(season!=='Winter'){
      const flowers=random(654);
      for(const [u,v] of [[-11.78,4.81],[-3.06,2.4],[-3.21,8.26],[-8.19,9.9],[-16,-2],
          [-14.9,-1.89],[-6.2,-2.72],[6.23,3.63],[9,9.46],[7.88,-3.15],[15.83,-2.02]]){
        for(let j=0;j<39;j++){
          const x=u+(flowers()-.5)*1.31,z=v+flowers()-.5,y=land(x,z),h=.18+flowers()*.451;
          const color=j%3?0xa28aa8:0xfed7bd;
          m.spray([x,y-.09,z],[x+.15*S(j),y+h,z+.22*C(j)],.081,0x668231,K.fern,0,j);
          for(let n=0;n<3;n++)m.orb(x+.089*S(j+n),y+h-.083*n,z+.051*C(j+n),.044,.058,.054,color,4,K.grass);
        }
      }
    }
    for(let i=0;i<13700;i++){
      const x=c()*137,z=c()*30;
      if(bank(x,z)<.25||track(x,z)||x< -3&&x> -12&&z>1.52&&z<9.5)continue;
      const y=land(x,z),h=.085+rng()*.34,color=tint(p[1],.68+rng()*.76);
      for(let j=-1;j<=1;j++){
        const u=x+c()*.22,v=z+c()*.22;
        m.tri([u-.04,y-.045,v],[u+.04,y-.045,v+.04],[u+.17*j,y+h*(.58+rng()*.51),v-.04],color,K.grass,[0,1,0]);
      }
      if(i%18===0&&season!=='Winter'){
        m.orb(x,y+h,z,.065,.064,.075,i%3?p[3]:0xc093c5,4,K.grass);
      }
    }
  }
  return {land,road,floor,bridge,river,waterLevel,bank,treeZ,house,facing,postZ,nestZ,graveZ,garden,shaft,rock,landscape,
    stream,trees:(m,w,s)=>woods(m,w,seasons[s],s)};
})();
