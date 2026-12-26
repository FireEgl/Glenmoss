/* A high stream splitting around stone shelves. Heights are in metres.
   Each group has a launch point, half width, exit velocity, landing level
   and strand count. The same gravity model places the foam and spray. */
const GlenFalls=(()=>{
  const {cos:C,sin:S,hypot,sqrt,max,min}=Math;
  const {random,TAU,tint,surface:K}=GlenMesh;
  const g=9.81,head=4.785,pool=-.465;
  const channels=[
    // x, y, z, half-width, east and downstream velocity, landing, lobes
    [.21,head,-13.31,.943,.078,2.29,pool,9],
    [-1.28,head,-13.59,.54,-.29,2.31,2.31,5],
    [-1.52,2.31,-11.59,.659,.301,1.886,pool,6],
    [1.97,head,-13.49,.61,.21,2.22,1.59,5],
    [1.93,1.59,-11.19,.669,-.693,1.812,pool,5],
    [2.797,1.59,-11.43,.193,-.523,1.905,pool,2]
  ];
  const impact=([x,y,z,w,vx,vz,level])=>{
    const t=sqrt(2*(y-level)/g);
    return [x+vx*t,level,z+vz*t,w];
  };
  const splashes=channels.map(impact);

  // Closed sweep along a falling trajectory. The local frame follows
  // velocity through the lip. Flight time is also the shader's flow axis.
  function pour(m,x,y,z,vx,vz,level,width,thickness,seed,fine){
    const duration=sqrt(2*(y-level+.25)/g);
    const core=width>.26;
    const sides=core?36:fine?7:12,steps=core?32:fine?15:20;
    let last;
    for(let j=0;j<=steps;j++){
      const t=(duration+.34)*j/steps-.34,u=max(0,t);
      const speed=hypot(vz,g*u),ny=vz/speed,nz=g*u/speed;
      const f=u/duration,rx=width*(1-(core?.11:.19)*f+(core?.035:.069)*C(u*18+seed));
      const ry=thickness*sqrt(vz/speed)*(1+.127*S(24*u+seed));
      const p=[x+vx*t+.033*S(t*9+seed),y-.5*g*u*u-thickness*.61,z+vz*t];
      const row=[];
      for(let i=0;i<sides;i++){
        const a=i*TAU/sides,c=C(a),s=S(a);
        const d=ry*s*(1+.115*S(seed+5*a+9*t)+.074*C(13*a-t*8));
        const point=[p[0]+rx*c,p[1]+d*ny,p[2]+d*nz];
        row.push([point,GlenMesh.unit([c*ry/rx,ny*s,nz*s]),t,K.falls]);
      }
      for(let i=0;i<sides;i++){
        const n=(i+1)%sides;
        if(last){
          m.vertex(...last[i]);m.vertex(...last[n]);m.vertex(...row[i]);
          m.vertex(...row[i]);m.vertex(...last[n]);m.vertex(...row[n]);
        }
        if(!j||j===steps){
          m.vertex(p,j?[0,-nz,ny]:[0,nz,-ny],t,K.falls);
          m.vertex(...row[j?i:n]);m.vertex(...row[j?n:i]);
        }
      }
      last=row;
    }
  }
  function channel(m,river,z0,z1,y){
    let last;
    for(let z=z0;z<=z1+.001;){
      const n=14,points=[];
      for(let i=0;i<=n;i++){
        const x=river(z)+3.72*(2*i/n-1);
        points.push([x,y+.013*S(z*2+x)*C(x*3.1),z]);
        if(i&&last)m.quad(last[i-1],points[i-1],points[i],last[i],0x197083,K.water);
      }
      last=points;
      if(z===z1)break;
      z=min(z1,z+(Math.abs(z+12)<5?.165:Math.abs(z)<24?.45:2.6));
    }
  }
  function stream(m,river){
    const rng=random(1338);
    channel(m,river,-92,-13.455,head);
    channel(m,river,-12.19,92,pool);
    for(const [x,y,z,w,vx,vz,level,n] of channels){
      // The deeper current follows the rock behind the faster ridges of water.
      pour(m,x,y-.093,z-.047,vx,vz-.065,level,w*1.164,.324,3*x,false);
      for(let i=0;i<n;i++){
        const q=2*(i+.5)/n-1;
        const width=w/n*(1.32+.38*rng());
        const v=vz+.28*(rng()-.5)-.23*q*q;
        const lip=z+.09*S(q*4+.65*x)+.045*rng();
        const h=y+.023*C(i*3.732);
        pour(m,x+w*q,h,lip,vx+.17*q,v,level,width,.139+.087*rng(),i+x,false);
        // Fine separated strands break away from the front of each pour.
        if(i%2===0)pour(m,x+w*q+.065,h-.061,lip,vx+.21*q,v+.221,level,.024+rng()*.041,.055,i+17,true);
      }
    }
    for(const [x,y,z,w] of splashes){
      for(let i=0;i<24;i++){
        const a=i*2.4,b=rng(),shelf=y>pool;
        const r=(.126+.316*rng())*(shelf?.82:1);
        m.orb(x+C(a)*w*b,y-.047,z+(shelf?-.11:.14)+S(a)*b*(shelf?.39:.57),r,r*(.45+.35*rng()),r*1.25,0xd1edf2,8,K.foam,.22);
      }
    }
  }

  // Weathered ledges have a fissured middle, a recessed foot and a tilted
  // upper cap. Separate strata catch slivers of sun beneath the spray.
  function ledge(m,x,z,top,w,h,d,seed){
    const rng=random(seed),n=32;
    const flank=Array.from({length:n},(_,i)=>.96+.076*S(i*2.13+seed)+.11*rng());
    const exponent=.663+.27*rng(),turn=rng()*1.2-.6;
    const power=x=>Math.sign(x)*Math.abs(x)**exponent;
    const pitch=(rng()-.5)*.34,roll=(rng()-.5)*.218;
    const shade=tint(0x636966,.715+.39*rng());
    const split=.33+.334*rng(),lean=(rng()-.5)*.36;
    let prev;
    for(const [y,r] of [[0,.79],[.147,.937],[split-.06,1],[split,.847],[split+.04,.976],
      [.766,1.018],[.87,.963],[.934,.881],[.99,.748],[1,.628]]){
      const row=flank.map((q,i)=>{
        const a=i*TAU/n+seed*.043+.173*S(seed+3*y);
        const f=q*r*(.967+.092*rng()+.063*S(7*y+i*.63));
        const u=w*power(C(a))*f,v=d*power(S(a))*f;
        const dx=u*C(turn)-v*S(turn),dz=u*S(turn)+v*C(turn);
        const crack=.109*S(a*3+seed+y*4)+.094*(rng()-.5);
        return [x+dx+lean*w*(y-.5),top-h*(1-y)+u*pitch+v*roll+crack,z+dz];
      });
      for(let i=0;i<n;i++){
        const j=(i+1)%n;
        if(prev)m.quad(prev[i],row[i],row[j],prev[j],tint(shade,.74+.34*y),K.stone);
        if(y===1)m.tri(row[j],row[i],[x+.5*lean*w,top+.088,z],tint(shade,1.16),K.stone);
        if(!y)m.tri(row[i],row[j],[x,top-h,z],shade,K.stone);
      }
      prev=row;
    }
  }
  function cliffs(m){
    const placements=[
      [.49,-13.97,4.36,2.81,5.82,1.04],
      [-1.55,-12.46,2.191,1.157,3.36,1.12],[2.132,-12.28,1.432,1.158,2.51,1.36],
      [-.87,-13.32,5.02,.354,1.39,.63],[1.39,-13.61,5.115,.498,1.33,.75],
      [-2.37,-13.67,5.34,.81,3.91,1.16],[3.02,-13.81,5.19,.672,2.55,1.11],
      [-.48,-12.04,2.514,.354,3.3,.52],[1.24,-12.18,1.92,.36,3,.74],
      [-2.52,-11.9,2.81,.52,3.9,1.03],[2.53,-11.84,1.86,.245,2.2,.476],
      [.97,-14.93,4.956,.357,.65,.54],[-.17,-14.61,4.89,.231,.54,.38],
      [-1.25,-9.71,-.024,.643,1.32,.673],[.42,-8.43,-.23,.468,1.44,.51],
      [.23,-8.76,-.34,.23,1.14,.403],[2.59,-9.84,-.19,.582,1.273,.49],
      [2.758,-11.624,1.776,.313,3.2,.696],[-1.952,-11.758,2.506,.367,3.21,.594],
      [1.23,-11.813,1.82,.461,2.7,.511],[-.69,-11.839,1.994,.303,2.756,.533],
      [1.387,-12.926,4.372,.38,5.647,.792],[-.722,-12.967,4.67,.41,5.52,.623]
    ];
    placements.forEach(([x,z,top,w,h,d],i)=>ledge(m,x,z,top,w,h,d,i+912));
    const rng=random(9082);
    // Damp stone traps moss and small plants along the two side runs.
    for(const [x,y,z] of [[-2.13,2.48,-11.86],[2.84,1.694,-11.716],[1.39,5.03,-13.56],
      [-2.261,5.24,-13.78],[-1.48,-.109,-9.816],[3.09,5.12,-13.75]]){
      for(let i=0;i<16;i++){
        const a=2.4*i,dx=S(a)*(.24+.29*rng()),dz=C(a)*(.28+.21*rng());
        m.plant('fern',[x,y-.067,z],[x+dx,y+.167+.202*rng(),z+dz],.097,0x658042,.6*rng());
      }
    }
    for(const s of [-1,1]){
      for(let j=0;j<5;j++)for(let k=0;k<3;k++){
        const x=.48+s*(3.365+j*1.27+.536*rng()),z=-13.87+1.48*k+.38*rng();
        const top=5.53-1.897*k+1.313*rng()+.64*C(j*2+k*.55);
        ledge(m,x,z,top,.919+.52*rng(),top+1,1.14+rng()*.65,319+j*22+s*(k+1));
        for(let i=0;i<5;i++){
          const r=.15+rng()**2*.489;
          m.orb(x-s*.528+rng()*.47,top-.237,z+.29+.39*rng(),r,r*.85,r*.95,
            tint(0x5f6964,.81+.34*rng()),12,K.stone,.107);
        }
        for(let i=0;i<11;i++){
          const a=i*2.42;
          m.plant('fern',[x,top-.095,z],[x+.516*S(a),top+.131+.251*rng(),z+.511*C(a)],.116,0x557a3f,.6*rng());
        }
      }
    }
  }
  function mist(m,time){
    for(let k=0;k<splashes.length;k++){
      const [x,y,z,w]=splashes[k];
      for(let i=0;i<22;i++){
        const a=2.4*i+k,p=(time*.61+i/22+k*.19)%1;
        m.puff(x+w*S(a)*(.43+p),y+.89*p,z+.554*C(a)+1.1*p,(.32+p*.58)*S(p*Math.PI),
          0xb3d9e4,K.spray);
      }
      for(let j=0;j<35;j++){
        const a=2.4*j+k,speed=1.63+1.59*(.5+.5*C(17*j+k)),life=2*speed/g;
        const t=(time+j*.4567)%life;
        m.puff(x+w*S(a)+.68*t*C(a),y+.059+t*(speed-.5*g*t),z+.21*C(j)+1.37*t,
          .021+.019*S(j*8)**2,0xd9f3fb,K.snow);
      }
    }
  }
  return {stream,cliffs,mist,channels,impact};
})();
