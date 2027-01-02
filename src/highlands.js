/* Highland hills. The painter pans the three layers independently.
   All distances here are in world pixels, relative to the waterline. */
function drawHighlands({landscape,rect,dot,line,oval,stone,grad,mix,nextSeed,rand,int,one}){
  const {floor:F,round:R,sin:S,cos:C}=Math,{clamp,ground}=Glenmoss;
  // A fixed noise field keeps the rock faces, banks and tree line in place
  // when the season changes. Sample between pixels for the larger folds.
  let seed=50731;
  const grain=new Float32Array(256*256);
  for(let i=0;i<grain.length;i++)grain[i]=(seed=nextSeed(seed))/2147483648-1;
  const grit=(x,y)=>grain[(F(x)&255)+((F(y)&255)<<8)];
  function noise(x,y){
    const a=x-F(x),b=y-F(y);
    return (grit(x,y)*(1-a)+grit(x+1,y)*a)*(1-b)+(grit(x,y+1)*(1-a)+grit(x+1,y+1)*a)*b;
  }
  function horizon(sun){
    const level=x=>R(124+17*(.42*S(x*.029+124)+.63*noise(x/73,124)+.27*noise(x/24,124)+
      .64*(.09*noise(x/8,124)+.045*noise(x/3,124))));
    for(let x=-770;x<770;x++){
      const h=level(x),slope=(level(x+6)-level(x-6))*sun;
      const span=R(23+3*S(x/22)+4*S(x/6)+1.4*noise(x/3,25));
      const light=clamp((5-slope)/12,.14,1);
      rect(x,-h,1,h+26,'#859db4');
      rect(x,-h,1,span,'#91a9b9');
      rect(x,-h,1,Math.max(1,R(span*light+noise(x*.08,3)*3)),'#9fb5be');
      if(slope<-3)rect(x,-h,1,R(span*.28*light)+int(0,2),'#c6ccbe');
    }
  }

  // Center, height and the span of the two slopes, from back to front.
  const ridges=[
    [-713,147,141,117],[-574,136,127,132],[-460,158,100,146],[-280,138,131,151],
    [-142,153,182,208],[-82,129,105,139],[31,100,98,151],[154,139,188,149],
    [227,116,119,130],[364,158,168,152],[540,136,126,155],[691,160,181,128]
  ];
  const rock=['#555d73','#616e80','#7a7d85','#97908b','#b2a18e','#d8bf99'];
  const grass=['#425b70','#526c77','#6a827b','#879a73','#a5b863','#d2c47f'];
  const heather=['#62647a','#7b7480','#978284','#b18b78','#cca071','#e4ba7b'];
  const frost=['#586b85','#768ca2','#a2b5c6','#c7d7df','#ebede2','#fff9e9'];

  // Trace each face once. A run holds its morning and afternoon shades
  // so changing the light never moves a ridge, a snow line or a rock.
  let strata;
  function traceCrags(){
    const band=(light,moss,glint)=>(moss?0:6)+Math.min(5,F(Math.max(0,light))+glint);
    const runs=[];
    const visible=new Uint8Array(1540).fill(45);
    for(let i=ridges.length-1;i>=0;i--){
      const [center,height,left,right]=ridges[i],crag=i*27.3;
      const flank=x=>{
        const span=x<0?left:right;
        const drop=Math.pow(Math.abs(x/span),1.54)*(height-58);
        const folds=noise(x/29,crag)*14+noise(x/12,crag+2)*6+noise(x/4,crag)*2.5;
        return R(height-drop+(folds*.58+grit(x,crag)*.49)*Math.min(1,.28+Math.abs(x)*.055));
      };
      for(let x=-left;x<=right;x++){
        const col=center+x,slot=col+770;
        if(slot<0||slot>=visible.length)continue;
        const top=flank(x),base=visible[slot];
        if(top<=base)continue;
        visible[slot]=top;
        const pitch=(flank(x+6)-flank(x-6))/9;
        const cap=9+5*noise(col*.058,2)+3*noise(col*.19,5)+7*clamp(-pitch,0,.8);
        let start=top,morning,afternoon;
        for(let h=top;h>base;h--){
          const depth=height-h,below=top-h;
          const chip=grit(col,h),fault=2.5*noise(x/13,h/6)+noise(x/4,h/3)+chip*.53;
          const u=x-depth*.15+fault*.73;
          const fold=noise(u/12,crag+depth*.032)+.57*noise(u/4,crag+depth*.075);
          const shale=.55*noise(u*.38,h*.063)+.16*chip;
          const facing=x-depth*(.17+.26*S(i*12+depth*.029))+5*fold+shale*2<=0?1:-1;
          const shelf=below+fault+3*noise(x*.072,h*.18+crag);
          const moss=shelf<cap||shelf>22+fold*8+3*shale||
            shelf>13&&shelf<18&&noise(col/15,7)>.02;
          const ambient=moss?1.865+.75*fold+1.97*clamp(1-below/14,0,1)+shale*.58-.018*below:
            2.035+fold*1.38+shale;
          const sun=moss ? .465*facing+.53*pitch : .885*facing+.65*pitch;
          const glint=!moss&&(shelf+75)%9<1.6?1:0;
          const am=band(ambient+sun,moss,glint),pm=band(ambient-sun,moss,glint);
          if(h<top&&(am!==morning||pm!==afternoon)){
            runs.push(col,-start,start-h,morning,afternoon);
            start=h;
          }
          morning=am;afternoon=pm;
        }
        runs.push(col,-start,start-base,morning,afternoon);
      }
    }
    return Int16Array.from(runs);
  }
  function hills(season,sun){
    horizon(sun);
    const turf=season==='Winter'?frost:season==='Autumn'?heather:grass;
    const palette=turf.concat(rock),shade=sun<0?3:4;
    strata??=traceCrags();
    rect(-770,-45,1540,55,turf[0]);
    for(let i=0;i<strata.length;i+=5)
      rect(strata[i],strata[i+1],1,strata[i+2],palette[strata[i+shade]]);
    grad(-164,115,['#aeb9c000','#a0b8c227','#94abbfbe']);
    grad(-145,115,['#ffd59c00','#f5d5b724','#f6e6c880','#e9e7cd']);
  }

  // Distant woodlands share the village's seasonal colors, compressed towards
  // the sky so fruit, roofs, walking figures and fires read first.
  function woodedPalette(season,depth){
    const snow=season==='Winter';
    const fog=['#253e49','#647c85','#8ba4a8','#b6bfb9'][depth];
    const fade=p=>p.map(c=>mix(c,fog,[.31,.38,.54,.7][depth]));
    const {sunlit,shade,birch}=landscape[season];
    const fir=snow?['#26364c','#344c61','#48677a','#7493aa','#b9d1d7','#f3f9f3']:
      ['#1c323d','#264948','#355e51','#4c7760','#719259','#a3b56c'];
    const turf=snow?['#60768c','#7897ad','#a1bcca','#c4d6dd','#e3f2f3','#fdfbf1']:
      season==='Autumn'?['#5d5943','#766b48','#9e814b','#c19c58','#dcb567','#efd482']:
      ['#364e42','#476b49','#698748','#92a944','#b1c151','#dbd268'];
    return {fir:fade(fir),leaves:[sunlit,shade,birch].map(fade),grass:fade(turf)};
  }
  function thicket(x,y,r,p,sun){
    // Small broken pixels outside each clump, with clustered upper highlights.
    oval(x,y,r,r*.56,p[0]);
    for(let j=0;j<6;j++){
      const u=R(x+r*(j%3-1)*.55+int(-1,1)),v=R(y+(j<3?.1:-.22)*r+int(-1,1));
      const w=r*(.35+.28*rand()),t=j<3?1:j===4-sun?2:3;
      oval(u,v,w,w*.75,p[t-1]);
      oval(u-1,v-1,w*.89,w*.54,p[t]);
      const crown=v-w*.51;
      rect(u-w*.65,crown,Math.max(1,w),1,p[t+1]);
      for(let i=0;i<r*.72+1;i++){
        const a=int(-R(w),R(w)),b=R(crown+int(-1,R(w*.47))+Math.abs(a)*.31);
        rect(u+a,b,int(1,3),1,p[t+int(-1,2)]);
        if(i%3===0)dot(u+a-1,b-1,p[t+1]);
      }
    }
  }
  function broadleaf(x,y,h,p,sun){
    const r=R(h*(.27+rand()*.09));
    rect(x-1,y-h*.7,2,R(h*.7),p[0]);
    if(h>30){
      rect(x-2,y-h*.62,1,h*.6,p[1]);
      line(x,y-h*.24,x-r*.78,y-h*.57,p[0],2);
      line(x,y-h*.31,x+r*.6,y-h*.62,p[0],2);
    }
    thicket(x+int(-2,2),y-h*.53,r*1.19,p,sun);
    thicket(x+r*.57,y-h*.68,r*.89,p,sun);
    thicket(x-r*.75,y-h*.64,r*.95,p,sun);
    thicket(x+int(-3,2),y-h*.79,r,p,sun);
  }
  function firTree(x,y,h,p,sun){
    const tiers=R(h*.122)+2;
    rect(x,y-h,h<36?1:2,h,p[0]);
    const width=.135+rand()*.095;
    for(let i=tiers;i>0;i--){
      const start=y-h+(i-1)/tiers*h*.79;
      for(const side of [-1,1]){
        const r=R((.6+h*width*i/tiers)*(.68+rand()*.67));
        for(let j=0;j<=r;j++){
          const v=R(start+j*.68+S(j*.73+i)*.81+rand()*.86);
          const len=R((1-j/(r+1))*h/tiers*1.06)+int(1,2);
          const u=x+side*j,k=side===sun?1:0;
          rect(u,v,1,len,p[0]);
          rect(u,v,1,R(len*.62),p[k+1]);
          if(rand()>.23)rect(u,v-1,1,int(1,3),p[k+2]);
          if(j%4===1)rect(u,v-2,2,1,p[k?4:1]);
        }
      }
    }
  }
  function copse(season,sun){
    const {fir,leaves}=woodedPalette(season,0);
    for(const x of [-582,-531,-447,-386,-340,-308,-265,-191,-145,-105,-72,-43,83,147,193,228,271,305,366,394,444,483,539,578,625]){
      const s=ground(x);
      if(Math.abs(x)%3===1){
        firTree(x,s+2,int(55,93),fir,sun);firTree(x+int(7,22),s+3,int(30,68),fir,sun);
      }else broadleaf(x,s+3,int(38,70),one(leaves),sun);
      for(let i=0;i<4;i++)thicket(x+int(-25,25),s-int(6,20),int(8,17),one(leaves),sun);
    }
  }
  function woodland(season,sun){
    const snow=season==='Winter';
    for(let j=2;j>=1;j--){
      const {fir,leaves,grass}=woodedPalette(season,j+1);
      const hill=x=>R(40+j*12+Math.min(27,Math.abs(x-7)*.16)+S(x*.021+j)*8+C(x*.047+j*2)*6+noise(x/14,j)*3);
      for(let x=-770;x<770;x++){
        const k=hill(x);
        rect(x,-k,1,k+11,fir[2]);rect(x,-k,1,14,grass[2]);
      }
      for(let x=-770;x<770;x+=int(2,7)){
        const h=int(7,23-j*3)+R(4*C(x*.07));
        if(noise(x*.038,j*3)<.12)firTree(x,-hill(x)+3,h,fir,sun);
        else thicket(x,-hill(x),int(5,10),one(leaves),sun);
      }
      grad(-101+j*5,50,[snow?'#b3cdd100':'#d9c69b00',snow?'#a7c4d884':'#b5c4bdac']);
    }
    banks(season,sun);
  }

  // Leave an opening in the ledge for the moving water and foam.
  function banks(season,sun){
    const snow=season==='Winter';
    const rock=snow?['#415573','#536b84','#6d8598','#91a6b1','#bed1d4','#e8f2e9']:
      ['#424c5c','#535963','#656966','#82806b','#a69b77','#cfc38c'];
    const {fir,leaves,grass}=woodedPalette(season,1);
    const bank=x=>R(51+Math.min(16,Math.abs(x-18)*.15)+S((x-18)/27)*3+3*noise(x/13,71));
    for(let x=-770;x<770;x++){
      const level=x>=10&&x<=26?-51:-bank(x),cap=int(2,5);
      rect(x,level,1,12-level,rock[0]);
      for(let b=level+6;b<-17;b++){
        const ledge=b+2*S(x*.078)+noise(x*.06,b*.05)*4;
        const split=F((x+b*.16+noise(x*.16,b*.15)*2)/6);
        const shade=1.2+grit(split,F(ledge/10))*.88+noise(x/21,19)*1.42+.63*noise(x/6,ledge/3)+(ledge+128)%7*.08;
        dot(x,b,rock[F(clamp(shade,0,3))]);
      }
      rect(x,level,1,cap+6,grass[0]);rect(x,level,1,cap+1,grass[1]);
      rect(x,level,1,2,grass[4]);if(rand()>.7)dot(x,level-1,grass[5]);
    }
    // Horizontal ledges break up the vertical stone faces.
    for(let i=0;i<1250;i++){
      const x=int(-770,769),y=-bank(x)+int(7,30);
      if(x>=7&&x<=29)continue;
      const w=int(3,12),k=int(0,2);
      rect(x,y,w,2,rock[k]);rect(x+1,y-1,w-2,1,rock[k+1]);
      if(i%5===0)rect(x,y-2,w,1,grass[1]);
    }
    for(let x=-770;x<770;x+=int(4,13)){
      if(x>1&&x<36)continue;
      const y=-bank(x);
      if(rand()<.32)firTree(x,y+1,int(11,33),fir,sun);
      else if(rand()<.43)broadleaf(x,y+1,int(11,25),one(leaves),sun);
      thicket(x,y+int(0,3),int(3,8),one(leaves),sun);
      for(let j=0;j<6;j++){
        let a=x+int(-3,3);
        const v=y+5,n=int(2,13);
        for(let k=0;k<n;k++){
          a+=int(-1,1);
          rect(a,v+k,int(1,3),1,grass[int(0,2)]);
        }
      }
      if(rand()<.62)stone(x,y+int(-1,4),int(2,6),int(2,4),[rock[0],rock[2],snow?rock[5]:rock[4]]);
    }
    for(const s of [-1,1])for(let n=0;n<3;n++){
      const x=18+s*(12+6*n),y=-49+int(-1,2);
      stone(x,y,5,4,[rock[0],rock[2],rock[4]]);
      thicket(x,y-5,4,one(leaves),sun);
    }
    grad(-50,35,['#75b6c000','#85bcc862','#7fc5cbdb']);
  }
  return {hills,woodland,copse};
}
