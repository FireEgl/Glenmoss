/* Twin falls. All coordinates are relative to the lip of the waterfall.
   The same channels shape the cached cliff and guide the moving foam. */
function drawTwinFalls({rect,dot,poly,stone,grad,oval,glow,streak,rand,int}){
  const {round:R,floor:F,sin:S,cos:C}=Math,{clamp}=Glenmoss;
  // Each stream starts at (x,y) with width w, drifts dx over the drop h
  // and reaches the pool with width end. Smaller strands flank each fall.
  const channels=[
    {x:2,y:0,w:7,h:35,dx:4,end:10},
    {x:7,y:-1,w:3,h:35,dx:5,end:4},
    {x:10,y:2,w:1,h:31,dx:6,end:1},
    {x:-6,y:-1,w:4,h:34,dx:-6,end:5},
    {x:-9,y:3,w:1,h:28,dx:-7,end:1}
  ];

  function cliff(season){
    const icy=season==='Winter',fall=season==='Autumn';
    const shale=icy?['#405572','#475f78','#556d82','#718ba0','#859dab','#adbdc2']:
      ['#364852','#40525b','#53646a','#657476','#7f867c','#a29e85'];
    const moss=icy?['#3e606e','#537687','#90a9b9','#c6d7d9','#e0e8e4']:
      fall?['#435256','#605e47','#907148','#b49250','#d6b567']:
      ['#334e4e','#466553','#5c7c51','#8d9c5f','#b4b96a'];
    const pool=['#517479','#60898e','#709b9e','#83adb1','#94bfc0','#bfd8cf'];
    // A fractured rock with a shelf of moss.
    function crag(x,y,w,h,green=1){
      const dx=int(-2,1),l=x-w,r=x+w,b=y+h;
      poly([[l,y+2],[l+1,y],[r-2,y],[r+1,y+3],[r+dx,b-1],[r-2,b+1],[l+1,b],[l+dx,b-3]],shale[0]);
      poly([[l,y+1],[x+2,y+1],[r-2,y+1],[r,y+3],[r-2,b-2],[l+1,b]],shale[1]);
      poly([[l,y+2],[x+1,y],[r-2,y],[x+1,y+3],[x+dx-1,b-2],[l+1,b-2]],shale[2]);
      rect(l+1,y+1,w,1,shale[3]);rect(l+1,y+2,2,h*.39,shale[3]);
      for(let j=0;j<w+h;j++){
        const a=int(l+1,r-2),z=int(y+1,b-2);
        rect(a,z,int(1,3),1,shale[clamp(int(-2,1)+(a<x?2:1),0,3)]);
      }
      rect(l+2,y-1,w+2,1,shale[4]);rect(l+1,y,w*2-2,1,shale[3]);
      rect(l+3,y-1,w*.6,1,shale[5]);
      if(!green)return;
      for(let a=l;a<r;a++){
        const z=y+R(S(a*.54+x)*.65+rand()*.7),light=a<x?1:0;
        if(rand()<.09)continue;
        const down=int(0,green*2);
        rect(a,z-1,1,down+2,moss[0]);
        rect(a,z-1,1,down+1,moss[1]);
        rect(a,z-2,int(1,3),1,moss[light+2]);
        if(rand()<.35)dot(a,z-3,moss[light+3]);
        if(rand()<.19)for(let i=1;i<int(3,9);i++)dot(a+R(.7*S(7*a+i)),z+i,moss[int(0,2)]);
      }
    }
    glow(0,16,29,'#2038439e');
    crag(-19,6,9,17,2);crag(21,6,9,18,2);crag(-13,2,6,14);crag(13,0,5,14);
    crag(-18,-1,6,8);crag(21,-3,5,7);crag(29,12,8,12);crag(-28,11,7,11);
    crag(-27,19,12,14,2);crag(25,21,9,13,1);
    crag(-33,26,7,8,1);crag(35,23,9,10,2);
    // The approach to the drop narrows into the existing upstream channel.
    for(let j=0;j<9;j++){
      const x=R(4*(1-j/8)*S(.7*j)),w=3+R(j*.67);
      rect(x-w,-8+j,2*w,1,pool[j<4?4:3]);rect(x-w,-8+j,2,1,pool[1]);
      rect(x+int(-w,0),-8+j,int(2,w+1),1,pool[j%3===0?5:4]);
    }
    crag(-14,1,5,14);crag(16,1,6,9);crag(-2,5,4,19,1);crag(-3,16,5,18,1);
    crag(-4,22,4,13);crag(-2,28,5,7,0);crag(-21,14,5,10);crag(-15,24,5,9);
    crag(-3,-1,2,11);
    // The cove reflects cool sky in the middle and the shaded banks on the sides.
    grad(19,16,['#b6cbd300','#96bbbd9e'],-35,70);
    grad(34,28,['#4b747a','#719e9e','#679699','#598997'],-63,126);
    for(let j=0;j<24;j++){
      const w=int(6,19)+(.5*j);
      rect(-w+int(-4,4),34+j,w*2+int(0,8),1,pool[int(2,4)]);
    }
    for(let i=0;i<145;i++){
      const x=int(-53,53),y=int(0,23);
      rect(x,y+34,int(1,9),1,pool[int(0,4)]+'80');
    }
    grad(47,15,['#26465600','#3054653d','#305465ac'],-63,126);
    for(const s of [-1,1]){
      crag(s*31,31,10,6);
      crag(s*(23+int(-1,1)),32,5,5,0);
      crag(s*19,35,3,4,0);
      for(let j=0;j<10;j++)rect(s*int(21,36)-3,37+int(0,4),int(3,10),1,pool[int(0,3)]);
    }

    for(const channel of channels)sheet(channel);
    const rock=['#465865','#647777','#8e9991'];
    stone(-3,1,3,2,rock);stone(-5,13,3,2,rock);stone(-14,31,4,2,rock);
    for(const {x,y,h,dx,end} of channels){
      oval(x+dx,y+h,end*.7+1,1.5,'#aed9d494');
      if(end>3)glow(x+dx,y+h,end+3,'#d0e5df91');
    }
  }

  const arc=(x,dx,u)=>x+dx*(Math.sqrt(u+.035)-.187)*1.2;
  function sheet({x,y,w,h,dx,end}){
    const tones=['#578590','#6696a4','#7caab4','#96bec4','#b4d3d1','#dce8dc'];
    for(let i=0;i<=h;i++){
      const a=i/h,m=arc(x,dx,a),wide=w+(end-w)*a*a+S(a*8+w)*.6;
      const l=R(m-wide/2),r=R(m+wide/2);
      rect(l-1,y+i,r-l+2,1,tones[0]+'b0');
      for(let j=l;j<r;j++){
        const u=(j-l)/(r-l),shade=2+S(u*17+x)*.88+C(4*u-x*.41)*.77+S(u*37+h)*.47;
        const cap=i===0?1.65:i<=2?.6:0;
        const k=F(shade+cap+rand()*.65+a*a*1.7);
        dot(j,y+i,tones[clamp(k,0,5)]);
      }
    }
  }

  // Gravity speeds up the foam, stretching each highlight as it falls.
  function current(t,{x,y,w,h,dx,end},k){
    const wide=w>4,num=wide?2*w:3;
    for(let i=0;i<num;i++){
      const p=(i*.3765+k*.72+t*(44+i%5*3)/(h+8))%1;
      const u=p*(.38+.62*p),j=F(u*h);
      const lane=(i*.618+k*.45)%1-.5;
      const len=Math.min(h-j,F(1+p*(2+i%5)));
      const a=arc(x,dx,j/h)+lane*(w+(end-w)*u*u)+.48*S(t*4+i*12);
      const b=arc(x,dx,(j+len)/h)+lane*(w+(end-w)*((j+len)/h)**2);
      streak(a,y+j,b,y+j+len,i%4===2?'#456c804c':i%3?'#e0efea72':'#f6f7e495');
    }
    const cx=x+dx,cy=y+h,width=end*.46;
    for(let j=0;j<(wide?Math.ceil(end*.74):2);j++){
      const u=(j*.618+k*.37+t*(1.4+j%3*.37))%1;
      const a=(j*.387+k*.23)%1-.5,b=(1-u)*u;
      const px=cx+(2.3*a+Math.sign(a)*u)*width,py=cy-(wide?11:6)*b+S(j+k);
      dot(px,py-1,'#d9edea9e');
      rect(cx+(2.2*a+u*.21)*width,cy+S(j+t*6),wide?3:1,1,'#d0e2dc');
    }
    if(wide)for(let j=0;j<4;j++){
      const f=(j/4+t*.59+k*.77)%1;
      rect(cx+(j%2?1:-1)*(width+9*f)-3,cy+1.5+f*4,3+f*6,1,'#d5efdf8c');
    }
  }

  function flow(t){
    for(let j=0;j<3;j++){
      const a=(t*(.6+j*.12)+j*.57)%1;
      rect(1-j*2+S(a*4+j),-7+a*5,2+j,1,'#dce7d88a');
    }
    for(let k=0;k<channels.length;k++)current(t,channels[k],k);
  }
  return {cliff,flow};
}
