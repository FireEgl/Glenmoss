const GlenVillage=(()=>{
  const {sin:S,cos:C,PI}=Math,{tint,random,TAU,surface:K}=GlenMesh;
  const {land,road,shaft,bridge,house,postZ,garden,rock,nestZ,graveZ}=GlenLand;
  const bark=0x543929,oak=0x855331,light=0xac7844,iron=0x322e2f;
  const join=(m,a,b,r=.075,col=oak)=>m.tube(a,b,r,r,col,9,K.wood);
  function fence(m,x1,z1,x2,z2,n){
    let last;
    for(let i=0;i<=n;i++){
      const x=x1+(x2-x1)*i/n,z=z1+(z2-z1)*i/n,y=land(x,z);
      m.tube([x,y-.23,z],[x+.043,y+.87+.08*S(x*37+z),z],.08,.065,bark,6,K.wood);
      if(last)for(const h of [.24,.57]){
        const [u,b,v]=last;
        join(m,[x,y+h,z],[u,b+h,v],.054,oak);
      }
      last=[x,y,z];
    }
  }
  function crossing(m){
    for(let j=0;j<27;j++){
      const x=-2.52+(j+.5)*8.24/27;
      m.beveled(x,bridge(x)-.11,0,.298,.22,3.04+.11*C(j*5),tint(0x916946,.93+.11*S(j*12)),K.wood,.017);
    }
    for(const side of [-1,1]){
      const z=1.4*side;
      for(let i=0;i<=6;i++){
        const x=-2.52+8.24*i/6,y=bridge(x),p=x-8.24/6;
        m.box(x,y-.35,z,.2,3.02,.2,bark,K.wood);
        m.box(x,y+1.105,z,.235,.095,.235,0xc2996e,K.wood);
        for(const h of [.79,.22])m.box(x,y+h,z,.21,.068,.21,iron);
        if(i){
          for(const h of [.4,.98,-.27])join(m,[p,bridge(p)+h,z],[x,y+h,z],h<0?.14:.065,h<0?bark:oak);
          join(m,[p,y-1.38,z],[x,y-.28,z],.11,bark);
        }
      }
    }
  }
  function pane(m,x,y,z,w,h){
    m.box(x,y,z,w+.18,h+.17,.14,bark,K.wood);
    m.box(x,y,z+.085,w,h,.044,0xea9b48,K.glass);
    for(let i=-1;i<=1;i++)m.box(x+i*w*.43,y,z+.12,.054,h+.046,.057,iron);
    for(const j of [-1,0,1])m.box(x,y+j*h*.46,z+.114,w+.06,.044,.063,iron);
    for(const s of [-1,1])for(const q of [-1,1]){
      join(m,[x,y+q*h*.428,z+.131],[x+s*w*.411,y,z+.131],.012,0x674632);
    }
    m.box(x,y-h*.5-.09,z+.09,w+.36,.13,.28,oak,K.wood);
  }
  function woodpile(m,x,z){
    for(let row=0;row<4;row++)for(let i=0;i<6-row;i++){
      const u=x+(i-2.5+row*.5)*.237,y=.177+row*.202;
      m.tube([u,y,z-.47],[u,y,z+.42+.075*S(i*5+row)],.122,.12,bark,7,K.wood);
      m.tube([u,y,z+.42+.075*S(i*5+row)],[u,y,z+.445+.075*S(i*5+row)],.099,.092,light,7,K.wood);
    }
  }
  // The west house has a projecting bay with a steep cap and a covered
  // stoop. Dark lintels and leaded glass read from across the river.
  function bay(m){
    m.push(-2.45,0,.61);
    m.tube([0,-.28,0],[0,1.16,0],1.69,1.53,0x938b78,8,K.blocks);
    m.tube([0,1.16,0],[0,3.86,0],1.49,1.49,0xbaac93,8,K.plaster);
    for(const y of [1.18,3.37,3.77,3.95])
      m.tube([0,y-.08,0],[0,y+.08,0],1.61,1.62,bark,8,K.wood);
    for(let j=0;j<8;j++){
      m.push(0,0,0,TAU*(j+.5)/8);
      m.box(.57,2.36,1.4,.144,2.52,.13,bark,K.wood);
      if(j>=3&&j<=7)pane(m,0,2.36,1.38,.71,1.39);
      join(m,[.56,3.93,1.41],[.56,3.34,1.83],.079,oak);
      m.pop();
    }
    for(let j=0;j<12;j++){
      const f=t=>1.98*(1-t/12)**1.32;
      m.tube([0,3.73+j*.29,0],[0,4.04+j*.29,0],f(j)+.1,f(j+1),j%3===1?0x494859:0x444354,8,K.roof);
    }
    for(let j=0;j<8;j++){
      m.push(0,0,0,TAU*j/8);
      join(m,[0,3.71,2.11],[0,5.18,1.064],.061,iron);
      join(m,[0,5.18,1.064],[0,7.34,0],.049,iron);
      m.pop();
    }
    m.tube([0,7.1,0],[0,8.09,0],.126,.012,iron);
    m.orb(0,7.38,0,.166,.174,.166,0xd3a35a,7);
    m.pop();
  }
  function gallery(m){
    m.box(.19,.27,2.77,4.91,.31,1.39,0x755238,K.planks);
    for(const x of [-2.13,-.49,1.32,2.44]){
      m.box(x,1.48,3.28,.155,2.58,.173,bark,K.wood);
      m.box(x,.48,3.28,.267,.63,.259,0x958779,K.blocks);
      for(const s of [-1,1])join(m,[x,1.96,3.28],[x+s*.57,2.58,3.28],.068,oak);
      for(const y of [1,2.014,2.64])m.box(x,y,3.28,.22,.126,.22,iron);
    }
    for(const [x,width] of [[-1.31,1.55],[1.89,1.11]]){
      m.box(x,1.11,3.31,width,.108,.133,oak,K.wood);
      for(let j=-3;j<=3;j++)m.box(x+width*j/7,.752,3.31,.066,.661,.065,bark,K.wood);
      m.box(x,.526,3.31,width,.126,.133,bark,K.wood);
    }
    m.push(.14,2.877,2.926,0,.348);
    for(let i=0;i<4;i++){
      for(let j=0;j<16;j++){
        m.push(-2.63+.35*j+.055*(i%2),.025*i,i*.41-.62,.012,.163);
        m.beveled(0,0,0,.354,.091,.462,tint(0x353442,.76+.35*C(2.19*i+j)),K.roof,.016);
        m.pop();
      }
      m.box(0,-.12,i*.41-.62,5.71,.152,.148,oak,K.wood);
    }
    m.box(0,-.025,.814,5.89,.131,.12,bark,K.wood);m.pop();
    for(const y of [0,1,2])m.box(.41,.296-.103*y,3.55+.232*y,1.69+.113*y,.217,.369,0x948675,K.stone);
  }
  function standard(m,x,y,z,angle,scale=1,color=0x9b2635){
    m.push(x,y,z,angle,0,0,scale);
    const gold=0xe9b767;
    join(m,[-.78,0,0],[.78,0,0],.046,iron);
    for(const s of [-1,1])m.orb(.776*s,0,0,.088,.092,.096,gold);
    // Swallowtails on a ripple of woven wool, with a sun and a pointed star.
    const v=(u,f)=>[u,-.073-f*(2.09-.63*Math.cos(u*4.67)),.077*S(10*u+1.89*f)+.28*f*f];
    for(let i=0;i<16;i++)for(let j=0;j<6;j++){
      const u=(i-8)*.072,w=u+.072,a=j/6,b=a+1/6;
      const face=[v(u,a),v(u,b),v(w,b),v(w,a)];
      const back=face.map(([x,y,z])=>[x,y,z-.022]);
      const col=i===1||i===14?0xaa6134:color;
      m.quad(...face,col);m.quad(...back.slice().reverse(),col);
      for(const k of [0,1,2,3]){
        if([i===0,j===5,i===15,j===0][k]){
          const n=(k+1)%4;
          m.quad(face[k],face[n],back[n],back[k],col);
        }
      }
    }
    for(let i=0;i<8;i++){
      const p=(i,r)=>[r*S(i*PI/4),-.746+r*C(i*PI/4),.181];
      m.prism(p(i-.79,.104),p(i,i%2?.209:i%4===0?.548:.344),p(i+.79,.104),.024,gold);
    }
    m.orb(0,-.748,.181,.141,.141,.037,gold,8);
    m.pop();
  }
  function creeper(m,rng,x,y,z){
    for(let j=0;j<11;j++){
      let b=[x+(rng()-.5)*1.12,y+rng()*.15,z];
      for(let i=0;i<2+rng()*8;i++){
        const end=[b[0]+(rng()-.5)*.194,b[1]-.171,b[2]+(rng()-.5)*.063];
        join(m,b,end,.011,0x453a21);
        const c=tint(i<3?0x506f2c:0x72873d,.8+rng()*.42);
        for(const s of [-1,1])m.plant('ivy',b,[end[0]+.25*s,end[1]-.061,end[2]+.1],.119,c,.88*s);
        b=end;
      }
    }
  }
  function cottage(m,h){
    const rng=random(829+h.style),right=h.style%2,[x,y,z]=house(h);
    const b=h.burnedAt!==undefined?Math.ceil(h.health/10):h.build;
    m.push(x,y,z,GlenLand.facing(h));
    if(h.burnedAt!==undefined){
      for(let i=0;i<33;i++)rock(m,rng,rng()*5-2.5,.02,rng()*4-2,.19+rng()*.34,.21,.23);
    }
    if(!b){m.pop();return}
    m.box(0,-.1,0,5.6,.85,4.48,0x625d54,K.stone);
    for(const side of [-1,1]){
      for(let i=-5;i<=5;i++)m.box(i*.5,.154,side*2.23,.47,.42,.18,tint(0x898376,.72+rng()*.52),K.stone);
      if(b<2)continue;
      for(let dx of [-2.55,-.4,2.55])m.box(dx,1.51,side*2.06,.24,2.71,.26,bark,K.wood);
      m.box(0,2.83,side*2.1,5.6,.2,.24,bark,K.wood);
      m.box(side*2.57,2.83,0,.25,.22,4.4,bark,K.wood);
      for(let s of [-1,1])join(m,[s*2.5,1.91,side*2.09],[s*1.68,2.8,side*2.09],.11,bark);
    }
    if(b>=3){
      const n=b===3?4:9;
      for(let j=0;j<n;j++){
        const y=.43+j*.273;
        if(h.style===0||h.style===4){
          m.box(0,y,0,5.31,.276,4.19,0xb4a18d,j<3?K.blocks:K.plaster);
        }else if(right){
          m.box(0,y,0,5.23,.275,4.17,0x55504a,K.stone);
          for(const side of [-1,1])for(let i=0;i<8;i++){
            const col=tint(0x968977,.68+rng()*.47);
            m.box(-2.34+i*.634+(j%2)*.19,y,side*2.077,.61,.254,.19,col,K.masonry);
            m.box(side*2.566,y,-1.82+i*.493,.21,.251,.469,col,K.masonry);
          }
        }else for(const side of [-1,1]){
          join(m,[-2.82,y,side*2.04],[2.82,y,side*2.04],.173,tint(oak,.8+rng()*.36));
          join(m,[side*2.54,y,-2.35],[side*2.54,y,2.35],.17,tint(oak,.86+rng()*.28));
        }
      }
    }
    if(b>=4){
      m.box(.41,1.35,2.18,1.32,2.18,.22,bark,K.wood);
      for(let i=0;i<6;i++)m.box(-.056+i*.186,1.32,2.321,.174,1.97,.09,i%2?bark:0x704132,K.planks);
      for(const h of [.69,1.98])m.box(.42,h,2.38,1.04,.087,.049,iron);
      m.orb(.77,1.35,2.42,.07,.07,.07,0xf6c370);
      m.box(.38,.16,2.58,1.84,.28,.65,0x736353,K.stone);
      m.box(.38,.04,3.02,1.96,.19,.35,0x88776b,K.stone);
      pane(m,-1.48,1.62,2.21,1.14,1.12);
      pane(m,1.81,1.62,2.21,.76,.92);
      for(let i=0;i<2;i++){
        const s=i?1:-1;
        for(let j=0;j<4;j++)m.box(-1.48+s*(.77+.072*j),1.62,2.34,.068,1.18,.089,0x584534,K.wood);
        for(const h of [1.22,2.02])m.box(-1.48+s*.865,h,2.402,.29,.075,.04,bark);
        m.box(.41+s*.65,1.48,2.417,.114,2.41,.145,light,K.wood);
        join(m,[.41+s*.64,1.98,2.48],[.41+s*.64,2.42,2.92],.067,bark);
      }
      m.push(.41,2.58,2.64,0,.24);
      for(let j=0;j<7;j++)m.box(-.83+.27*j,0,0,.269,.123,.88,0x634335,K.roof);
      m.pop();
      for(const s of [-1,1]){
        m.push(s*2.65,0,0,s*PI/2);pane(m,0,1.59,0,1.13,1.04);m.pop();
      }
      m.push(0,0,-2.18,PI);pane(m,1.2,1.6,0,1.02,.94);m.pop();
    }
    if(b>=5)roof(m,h,b,rng);
    if(b<10){
      for(let j=0;j<2;j++)join(m,[1.28+j*.7,0,3.53],[1.28+j*.7,3.62,2.32],.055,light);
      for(let j=1;j<=10;j++)join(m,[1.28,j*.32,3.53-j*.106],[1.98,j*.32,3.53-j*.106],.044,oak);
    }
    if(h.style===0&&b===10){
      bay(m);gallery(m);
      standard(m,1.99,2.61,3.62,0,.74);
      standard(m,-1.29,2.61,3.62,0,.74);
      creeper(m,rng,-.98,3.01,3.71);
      creeper(m,rng,2.17,2.83,3.81);
      woodpile(m,2.21,-2.43);
    }else woodpile(m,-2.04,2.62);
    if(b>=9){
      creeper(m,rng,-1.99,2.94,2.59);
      if(h.style===2){
        m.push(-2.75,2.69,1.54,-PI/2);
        standard(m,0,0,0,0,.99,0x254969);
        m.pop();
      }
    }
    m.pop();
  }
  // The shallow kick above the eaves, slightly bowed ridge and different
  // pitches distinguish houses at survey distance. Each course overlaps.
  const peak=h=>[6.24,5.78,6.64,6.19,5.67,6.5][h.style];
  function roof(m,h,b,rng){
    const top=peak(h),rise=top-2.53;
    const roof=h.scorch?0x302a29:[0x57414b,0x3b4753,0x50433d,0x503839,0x494556,0x543735][h.style];
    const rafter=(u,z)=>top-u*(rise+.56*(1-u))+.019*z*z;
    const ridge=(s,q,z)=>[s*3.29*q,rafter(q,z)-.14,z];
    for(let k=-2;k<=2;k++)for(const s of [-1,1]){
      const z=k*1.09;
      for(let j=0;j<4;j++)join(m,ridge(s,j/4,z),ridge(s,(j+1)/4,z),.103,bark);
      if(k===-2||k===2)join(m,[s*1.98,2.8,z],[s*.78,4.28,z],.091,oak);
    }
    join(m,[0,top-.08,-2.87],[0,top-.08,2.87],.12,oak);
    if(b>=6){
      const n=Math.ceil((top-2.85)/.24);
      for(let j=0;j<n;j++)m.box(1.38,top+.74-.24*j,-.62,.76+.08*rng(),.245,.78,tint(0x97877b,.77+.4*rng()),K.masonry);
      for(const j of [.37,.82])m.box(1.38,top+j,-.62,.98,.16,.97,0x5d514a,K.stone);
      m.box(1.38,top+.93,-.62,.7,.09,.68,iron);
    }
    for(const s of [-1,1]){
      if(b>=7){
        for(let i=0;i<13;i++){
          const q=i/13,f=(i+1)/13,dx=3.29/13,dy=rafter(q,0)-rafter(f,0);
          const angle=-s*Math.atan2(dy,dx),length=Math.hypot(dx,dy);
          const at=(z,height)=>m.push(s*3.29*(q+f)/2,rafter((q+f)/2,z)+height,z,0,0,angle);
          at(0,-.074);m.box(0,0,0,length+.04,.17,5.58,0x30292c,K.wood);m.pop();
          for(let j=0;j<14;j++){
            const z=-2.65+j*.398+.108*(i%2),col=tint(roof,.77+rng()*.43);
            if((h.tiles||h.health<55)&&rng()<.16)continue;
            at(z,.072+.038*rng());
            m.push(0,0,0,rng()*.042,0,s*.107);
            m.beveled(0,0,0,length+.069,.087,.409,col,K.roof,.019);
            if(rng()<.094&&!h.scorch){
              for(let j=-1;j<=1;j++)m.plant('ivy',[0,.058,0],[.17*s,.078,j*.194],.107,0x49572b,.1);
            }
            m.pop();m.pop();
          }
          for(const d of [-1,1]){
            const z=d*2.81;
            join(m,[s*3.29*q,rafter(q,z)+.166,z],[s*3.29*f,rafter(f,z)+.166,z],.114,oak);
          }
        }
        join(m,[3.28*s,2.48,-2.93],[3.28*s,2.48,2.93],.131,bark);
        for(let i=0;i<9;i++)join(m,[2.52*s,2.32,-2.42+i*.611],[3.21*s,2.45,-2.42+i*.611],.094,bark);
        for(let i=-7;i<=7;i++){
          const z=i*.385;
          join(m,[0,rafter(0,z)+.126,z-.21],[0,rafter(0,z)+.126,z+.21],.217,roof);
        }
      }
      if(b>=8){
        const z=s*2.14;
        m.prism([-2.89,2.78,z],[2.89,2.78,z],[0,top,z],s*.17,h.style?0x937a61:0xc6b9a2,h.style?K.wood:K.plaster);
        m.push(0,0,z,s<0?PI:0);
        for(const i of [-1,1]){
          join(m,[i*2.15,2.8,.07],[i*.39,top-1.06,.07],.117,bark);
          m.box(i*.66,3.76,.085,.112,2.09,.115,bark,K.wood);
          join(m,[i*.67,4.79,.122],[0,top-.35,.122],.087,bark);
          join(m,[i*1.02,top-1.02,.67],[-i*.51,top+.84,.67],.087,oak);
          m.tube([-i*.46,top+.77,.67],[-i*.637,top+1,.67],.152,.013,0xb98a45,5);
        }
        pane(m,0,3.89,.067,1,1.09);
        m.box(0,2.85,.124,5.43,.18,.186,bark,K.wood);
        // A hanging beam and a small lozenge light under the gable.
        m.box(0,top-.55,.658,.11,1.32,.12,bark,K.wood);
        m.push(0,top-1.219,.657,0,0,PI/4);
        m.box(0,0,0,.354,.354,.12,bark);
        m.box(0,0,.065,.245,.245,.04,0xffb95e,K.glass);
        m.pop();m.pop();
      }
    }
    if(b>=9&&h.style%2===0){
      // Cross-gable dormer facing the lane.
      m.push(-1.98,3.82,.39,-PI/2);
      m.box(0,.42,0,1.51,1.21,1.2,bark,K.wood);
      m.prism([-.79,1,.6],[.79,1,.6],[0,1.92,.6],.21,0x998168,K.wood);
      pane(m,0,.52,.62,.87,.86);
      for(const s of [-1,1]){
        m.push(.479*s,1.36,-.256,0,0,-s*.861);
        m.box(0,0,0,1.576,.149,2.37,0x454552,K.roof);
        m.box(0,.054,1.19,1.63,.151,.157,oak,K.wood);
        m.pop();
      }
      m.pop();
    }
  }
  function mill(m){
    m.push(18.9,land(18.9,-6.3),-6.3,-.41);
    m.tube([0,-1,0],[0,6.84,0],2.54,1.62,0x96836a,40,K.masonry);
    for(let j=0;j<8;j++){
      const r=2.48-.11*j;
      m.tube([0,j*.87,0],[0,j*.87+.14,0],r,r,bark,40,K.wood,false);
    }
    for(let j=0;j<6;j++)m.tube([0,6.61+j*.39,0],[0,7+j*.39,0],2.16-j*.345,1.86-j*.34,0x48414a,40,K.roof);
    m.tube([0,8.63,0],[0,9.47,0],.57,.4,bark,8,K.wood);
    m.tube([0,9.41,0],[0,10.9,0],.718,.016,0x3e4150,8,K.roof);
    m.tube([0,10.48,0],[0,11.74,0],.057,.054,iron,6);
    join(m,[-.83,11.35,0],[.79,11.35,0],.051,0xbd8946);
    m.prism([-.81,11.35,0],[-.36,11.59,0],[-.36,11.08,0],.064,0xf0b85f);
    m.orb(0,10.76,0,.174,.168,.177,0xd19553);
    m.box(0,1.1,2.41,1.36,2.36,.24,bark,K.planks);
    for(const y of [.43,1.76])m.box(0,y,2.55,1.21,.095,.116,iron);
    for(const s of [-1,1])m.box(.715*s,1.08,2.439,.168,2.46,.21,oak,K.wood);
    m.box(0,.09,2.7,1.84,.252,.585,0x9a9085,K.blocks);
    m.orb(.47,1.1,2.59,.079,.08,.069,0xc79841);
    creeper(m,random(18),-1.19,2.56,2.86);
    // Raised timber service gallery and braces on the mill.
    for(let j=0;j<24;j++){
      m.push(0,0,0,j*TAU/24);
      m.box(0,2.57,2.53,.793,.12,.97,oak,K.wood);
      m.box(0,3.31,2.95,.786,.082,.087,bark,K.wood);
      join(m,[0,2.54,2.942],[0,3.38,2.942],.05,bark);
      if(j%2===0)join(m,[0,1.6,2.18],[0,2.56,2.83],.082,bark);
      m.pop();
    }
    pane(m,-.85,3.71,1.98,.82,1.09);
    join(m,[0,6.72,0],[0,6.72,3.33],.28,bark);
    m.pop();
  }
  function sails(m,angle){
    m.push(18.9,land(18.9,-6.3),-6.3,-.41);
    for(let j=0;j<4;j++){
      m.push(0,6.72,3.25,0,0,angle+j*PI/2+.6);
      m.box(0,2.85,0,.16,5.7,.17,bark,K.wood);
      // Each panel of stretched canvas bellies between the spars.
      for(let i=0;i<7;i++){
        const v=(u,t,d)=>[.06+1.02*u,1.8+(i+t)*.54,d-.113*S(PI*u)*S(PI*t)];
        for(let k=0;k<5;k++)for(let l=0;l<3;l++){
          const panel=d=>[v(k/5,l/3,d),v((k+1)/5,l/3,d),v((k+1)/5,(l+1)/3,d),v(k/5,(l+1)/3,d)];
          const front=panel(.014),back=panel(-.012);
          m.quad(...front,0xe5c997);m.quad(...back.slice().reverse(),0xd2b790);
          for(let q=0;q<4;q++)if([l===0,k===4,l===2,k===0][q]){
            const r=(q+1)%4;m.quad(front[q],back[q],back[r],front[r],0xc4a678);
          }
        }
      }
      for(let i=0;i<8;i++)m.box(.56,1.8+i*.54,.054,1.24,.071,.081,oak,K.wood);
      m.box(1.09,3.64,.061,.078,3.9,.084,bark,K.wood);
      m.pop();
    }
    m.orb(0,6.72,3.36,.41,.41,.28,light,9,K.wood);m.pop();
  }
  function mine(m,w){
    const [x,z]=shaft,y=land(x,z),rng=random(251);
    for(let j=0;j<30;j++){
      const u=x+(rng()-.5)*5,v=z-rng()*3.7-1.5;
      rock(m,rng,u,land(u,v)+.68,v,1.24,1.2+rng()*1.8,1.35);
    }
    m.push(x,y,z);
    m.box(0,1.08,-.13,2.48,2.65,.12,0x151217);
    for(const s of [-1,1]){
      m.box(s*1.21,1.1,0,.26,2.95,.39,oak,K.wood);
      join(m,[s*1.18,1.68,.153],[s*.59,2.4,.153],.13,bark);
      m.box(s*.51,.09,1.48,.08,.083,3.34,iron);
    }
    for(let j=0;j<7;j++)m.box(0,.04,j*.48,1.54,.08,.16,oak,K.wood);
    m.box(0,2.57,0,3.13,.33,.48,oak,K.wood);
    for(const s of [-1,1])for(let j=0;j<6;j++)
      m.box(1.59*s,.171+j*.398,.08,.49+(j%2)*.149,.363,.81,tint(0x897863,.8+rng()*.38),K.blocks);
    for(const s of [-1,1])for(const y of [.42,1.73,2.37])
      m.box(s*1.21,y,.02,.329,.106,.49,iron);
    for(let i=0;i<9;i++)m.box(-1.43+.355*i,2.88,.01,.338,.39,.681,0x916e4b,K.planks);
    for(const s of [-1,1])m.box(s*.94,2.896,0,.128,.443,.737,iron);
    creeper(m,rng,-1.53,3.04,.361);
    if(w.mine.blockage)for(let i=0;i<14;i++)rock(m,rng,(rng()-.5)*2,rng(),.21,.62);
    m.box(0,.56,1.28,1.29,.69,1.08,bark,K.wood);
    for(const s of [-1,1])for(const q of [-1,1])m.orb(s*.62,.25,1.28+q*.36,.126,.24,.24,iron,7);
    for(let j=0;j<14;j++)m.orb(rng()-.5,.93,.92+rng()*.7,.2,.16+rng()*.13,.15,0x854733,5,K.stone,.37);
    m.pop();
  }
  function fixtures(m,w){
    crossing(m);mill(m);mine(m,w);
    for(const x of [-2.47,5.62]){
      const b=bridge(x),s=x<0?-1:1;
      for(const z of [-1.4,1.4]){
        m.box(x,b-.35,z,.65,2.54,.67,0x998e83,K.blocks);
        for(const y of [.13,.83])m.box(x,b+y,z,.71,.18,.73,0x776e68,K.stone);
        m.tube([x,b+.83,z],[x,b+1.16,z],.417,.207,0x817964,4,K.stone);
      }
      const z=1.48;
      m.tube([x,b+.9,z],[x,b+3.93,z],.087,.059,bark,7,K.wood);
      m.tube([x,b+3.88,z],[x,b+4.32,z],.132,0,0xb4824c,7);
      standard(m,x+.48*s,b+3.6,z+.081,.06,.84);
    }
    for(const sign of [-1,1]){
      const x=-7.44+3.86*sign;
      fence(m,x,1.56,x,9.34,7);fence(m,x,1.56,x-sign*2.35,1.56,2);
    }
    fence(m,-11.3,9.34,-3.58,9.34,7);
    for(const l of w.lighting.posts){
      const x=l.x/10,z=postZ(l),y=GlenLand.floor(x,z);
      m.box(x-.3,y+1.31,z,.134,2.84,.143,bark,K.wood);
      m.box(x,y+2.68,z,.94,.142,.16,oak,K.wood);
      join(m,[x-.3,y+2.26,z],[x+.09,y+2.64,z],.066,oak);
    }
    for(const n of w.nests){
      const x=n.x/10,z=nestZ(n);
      m.orb(x,land(x,z)+.12,z,.52,.17,.46,0xa38943,9,K.grass,.16);
    }
  }
  function well(m){
    const x=-2.363,z=5.66;
    m.push(x,land(x,z),z,.42);
    for(let row=0;row<4;row++)for(let i=0;i<12;i++){
      m.push(0,.04+.213*row,0,(i+row*.5)*TAU/12);
      m.box(0,0,.791,.418,.207,row===3?.342:.273,row===3?0xac9f8b:0x8c8275,K.blocks);
      m.pop();
    }
    m.tube([0,.12,0],[0,.16,0],.72,.72,0x152631,12);
    for(const s of [-1,1]){
      m.box(s*.92,1.17,0,.16,2.52,.156,bark,K.wood);
      for(const y of [1.16,2.14])m.box(s*.92,y,0,.19,.091,.19,iron);
      for(const q of [-1,1])join(m,[s*.92,1.78,0],[s*.92,2.52,q*.69],.062,bark);
      m.push(0,2.59,s*.46,0,s*.61);
      for(let j=-5;j<=5;j++)m.box(j*.226,0,0,.225,.117,1.169,0x624133,K.roof);
      m.box(0,-.071,s*.546,2.59,.156,.124,bark,K.wood);m.pop();
    }
    join(m,[-1.34,1.7,0],[1.32,1.7,0],.114,oak);
    join(m,[-1.31,1.7,0],[-1.31,1.31,.21],.066,iron);
    for(let i=-3;i<=3;i++)join(m,[i*.062,1.7,0],[i*.062+.054,1.7,0],.145,light);
    join(m,[0,1.68,.11],[0,.31,.11],.023,light);
    m.pop();
  }
  function beds(m,w){
    const rng=random(917),scatter=()=>rng()-.5;
    well(m);
    for(const c of w.crops){
      const [x,z]=garden(c),g=Math.round(c.growth*8)/8;
      m.push(x,land(x,z),z);
      m.box(0,-.037,0,1.48,.27,1.61,c.water<.3?0x825032:0x543427,K.stone);
      for(const s of [-1,1]){
        m.box(s*.735,.066,0,.061,.17,1.619,oak,K.wood);
        m.box(0,.066,s*.79,1.472,.171,.06,bark,K.wood);
        for(const d of [-1,1])m.box(s*.737,.089,d*.786,.106,.244,.104,oak,K.wood);
      }
      for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
        const u=i*.45+scatter()*.113,v=j*.48+scatter()*.109;
        m.orb(u,.087,v,.257,.067,.28,0x673d20,6,K.stone,.24);
        if(!g)continue;
        const wheat=c.type==='Wheat',tomato=c.type==='Tomato',pumpkin=c.type==='Pumpkin';
        const h=g*(wheat?1.08:tomato?.89:.58);
        if(tomato)join(m,[u-.011,.04,v-.03],[u+.049,.99,v],.017,oak);
        for(let k=0;k<(wheat?22:11);k++){
          const a=k*2.4,r=.13+.2*rng(),l=u+C(a)*r,d=v+S(a)*r;
          const y=.152+h*(.52+.51*rng());
          if(wheat){
            const col=tint(g>.6?0xcca254:0x91ab4b,.85+rng()*.28);
            const base=[u+scatter()*.39,.098,v+scatter()*.398];
            m.plant('wheat',base,[l,y+.106,d],.043,col,a);
          }else{
            const col=tint(tomato?0x548634:pumpkin?0x669130:0x719936,.66+.55*rng());
            const from=[u,.127+(tomato?k*.05:0),v];
            m.plant(tomato?'twig':pumpkin?'ivy':'fern',from,[l,y,d],pumpkin?.139:.122,col,scatter()*1.91);
            if(tomato&&g>.49&&k%3===0)m.orb(l,y-.034,d,.079,.077,.081,0xd43a18,10);
          }
        }
        if(g>.4&&pumpkin){
          const r=g*(.142+.092*rng());
          for(let k=0;k<7;k++)m.orb(u+.064*S(k*TAU/7),r+.108,v+.065*C(k*TAU/7),r*.72,r*.95,r*.72,
            tint(0xe2791d,1+.15*scatter()),9);
          join(m,[u,.108+r,v],[u+.032,.175+2*r,v],.026,0x61782e);
        }else if(!tomato&&!wheat&&g>.48)m.orb(u,.155,v,.069,.085,.077,0xf69827,7);
      }
      m.pop();
    }
  }

  function memorials(m,w){
    for(const g of w.family.graves){
      const x=g.x/10,z=graveZ(g),y=land(x,z);
      m.box(x,y+.41,z,.67,1.14,.32,0x827e74,K.stone);
      m.orb(x,y+.97,z,.35,.24,.16,0x827e74,7,K.stone);
      m.box(x,y+.76,z+.165,.34,.075,.025,bark);m.box(x,y+.72,z+.17,.068,.45,.03,bark);
      if(g.flowers)for(let i=0;i<5;i++)m.orb(x+S(i)*.28,y+.22,z+.32+i*.078,.093,.104,.091,0xffe1c5,5);
    }
  }
  return {cottage,peak,sails,beds,fixtures,memorials};
})();
