/* Low-resolution painter. Scenery is cached at world resolution and composited in layers. */
const Paint=(()=>{
  let ctx,seed=1;
  const {floor:F,round:R,sin:S,cos:C,PI}=Math, {clamp,ground:G}=Glenmoss;
  function rand(){seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296}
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
  function oval(x,y,w,h,c){
    ctx.fillStyle=c;
    for(let j=-F(h);j<=h;j++){
      let a=R(w*Math.sqrt(1-j*j/((h+.38)*(h+.38))));
      ctx.fillRect(R(x)-a,R(y)+j,1+2*a,1);
    }
  }
  function glow(x,y,r,c){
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
      const shade=['#b2d6f6','#d9eeff','#fffbe9','#fffef7'];
      for(let c=0;c<4;c++)for(let [a,b,r,s] of balls)oval(a-c*1.8,b-c*1.8,r-c*1.3,s*.93-c*.8,shade[c]);
      for(let j=0;j<16;j++){
        const a=int(20,140), b=int(50,58);
        oval(a,b,int(7,20),int(2,6),one(['#d6eafa','#e4f3ff','#f4faff']));
      }
      for(let i=0;i<22;i++)rect(int(4,125),int(58,68),int(4,33),1,one(shade));
    });
  }
  function clouds(cam,t,W,H,light,weather){
    ctx.save();ctx.globalAlpha=.16+.81*light;
    for(let i=0;i<6;i++){
      const span=942;
      const x=((i*157+span*2+t*.76-cam*.22+85)%span)-205;
      const scale=[.83,.68,.45,1.03,.46,.81][(i+6)%6];
      const y=[.21,.144,.25,.139,.42,.16][(i+6)%6];
      ctx.drawImage(cloud((i+6)%6),R(W*.5+x-270-(i===1?26:0)),R(H*y),R(164*scale),R(70*scale));
    }
    seed=7782;
    for(let i=0;i<46;i++){
      const x=(int(0,999)+t*.46-cam*.19+1000)%1000-500+W*.5;
      rect(x,int(R(H*.33),R(H*.56)),int(4,32),1,'#ffffff75');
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
      slopes.push([x+i,y+R(Math.abs(k)*h+Math.abs(k)*9*S(k*16)+jitter+S(k*22)*3+S(k*36)*2.7+S(k*7)*7)]);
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
      const far=['#a1c6ea','#bdd9ee','#a2cbe9','#92bce4','#f1f8f3','#cee4f7'];
      const near=['#7aa9dc','#9ac4e6','#729fd4','#6895cf','#fffdec','#c4def4'];
      for(let x=-800;x<820;x+=62)peak(x,int(-146,-108),int(70,115),122,far);
      for(let [x,y,r] of [[-410,-164,154],[-252,-160,144],[-174,-129,108],[-55,-140,124],[-81,-156,132],[6,-110,81],[144,-146,132],[118,-131,96],[303,-171,145],[423,-137,127]])peak(x,y,r,134,near);
      grad(-118,90,['#cbe9fb00','#bedbf5aa','#e7f6ff']);
    });
  }
  function forest(){
    return get('forest',1540,245,()=>{
      seed=713;ctx.translate(770,215);
      const palettes=[['#86b8d7','#91c1df'],['#598fba','#659ec3'],['#387fa1','#4c94ad'],['#296b86','#488f95']];
      for(let j=0;j<4;j++){
        const [d,l]=palettes[j];
        function hill(x){return R(-60+j*13+13*S(.019*x+j*1.6)+8*C(x*.038+j*2)+S(x*.073)*1.8-Math.min(32,Math.abs(x-12)*.17))}
        for(let x=-770;x<770;x++) rect(x,hill(x),1,164,d);
        for(let x=-770;x<770;x+=int(2,5+j))pine(x,hill(x)+6,int(7,18+j*5),d,l);
        grad(-85+j*12,64,['#a1def500','#abebefaa']);
      }
      // Basalt cliffs around a gap overlooking the falls.
      for(const s of [-1,1]){
        for(let i=0;i<175;i++){
          const off=int(5,395),x=18+s*off;
          const y=-Math.min(71,45+off*.22+S(x/20)*6)+int(-4,7);
          const w=int(4,16);
          rect(x,y,w,100,one(['#447e95','#4b8199','#578ca0','#3a768a']));
          rect(x,y,w,int(3,9),'#499588');
          rect(x,y,w,2,'#76b99a');
          if(rand()<.24)pine(x+3,y,int(11,35),'#367787','#40918d');
        }
      }
      grad(-68,60,['#86dfdf00','#94dadb7f','#9ee5e9']);
    });
  }
  function lake(t){
    const x=11,y=-53;
    rect(x-1,y,15,38,'#64bfd6');rect(x+1,y,9,38,'#a2e7f2');
    for(let i=0;i<17;i++){
      let a=x+(i*11)%14;
      rect(a,y+(t*(18+i%6)+i*3)%28,1,4+i%5,'#ebffffaf');
    }
    for(let i=0;i<19;i++)oval(x-3+i,y-1+S(t*1.8+i)*.7,2,1,'#c4f7f3');
    for(let i=0;i<27;i++)oval(x-8+i,-20+S(t*3+i)*1.6,4,2,'#c5f7f3');
    grad(-19,27,['#85e4e8','#53c4d2','#389eb8']);
    seed=124;
    for(let i=0;i<330;i++){
      const a=int(-380,380),b=int(-19,4);
      rect(a+3*S(i+t*.7),b,int(1,12),1,one(['#d1f9f5','#9eeced','#55bace','#75d3d7']));
    }
  }
  function sky(w,t,cam,W,H,Y,daylight,dusk){
    const day=['#4094ef','#68bef9','#a0e1ff','#f9f4d2'],night=['#03071b','#0b1340','#1b285f','#524776'],eve=['#524b9e','#cf78a7','#ffa879','#ffe391'];
    const h=Glenmoss.time(w);
    grad(0,H*.65,day.map((c,i)=>mix(mix(night[i],c,daylight),eve[i],dusk)),0,W);
    if(daylight<.88){
      seed=8417;
      for(let i=0;i<225;i++){
        const x=(int(0,1023)-cam*.05+1024)%1024-512+W/2,y=int(0,R(H*.59));
        ctx.globalAlpha=(1-daylight)*(.66+.32*S(i+t*2));
        dot(x,y,'#fffce2');if(i%17===0){rect(x-1,y,3,1,'#fffcd5');rect(x,y-1,1,3,'#fffcd5')}
      }
      ctx.globalAlpha=1;
    }
    const moon=h<5.9||h>18.5,p=moon?((h+6)%24)/12:(h-6)/12.5;
    const sunX=R((.13+p*.74)*W-cam*.025),sunY=R(H*(.47-.309*Math.pow(Math.max(0,S(PI*p)),.49)));
    const sun=moon?'#d6eeff':'#fff89c';
    glow(sunX,sunY,63,sun+'72');
    for(let [r,a] of [[25,'22'],[19,'44'],[16,'55']])oval(sunX,sunY,r,r,sun+a);
    oval(sunX,sunY,13,13,moon?'#d5efff':'#fff399');oval(sunX,sunY-1,12,12,moon?'#fffcea':'#fffedf');
    if(moon){oval(sunX+4,sunY-5,3,3,'#cde3f3');oval(sunX-3,sunY+5,2,2,'#cde3f3')}
    if(moon&&daylight<.45){
      glow(sunX,sunY,34,'#bedaed7b');
      const a=(t+6)%29;
      if(a<1.2){
        const x=W*.53+a*62,y=H*.105+a*22;
        for(let j=1;j<19;j++)dot(x-j,y-j*.36,'#a1c3e2');
        dot(x,y,'#fff9df',2);
      }
    }
    clouds(cam,t,W,H,daylight,w.weather);
    // Snow clouds shade the sky only. Leave the village and its lamps clear.
    if(w.weather==='Snow'&&daylight){
      ctx.globalAlpha=daylight*clamp((w.tick-w.changed)*.036,0,1);
      grad(0,H*.68,['#162b50b0','#35578795','#49638a46'],0,W);
      ctx.globalAlpha=1;
    }
    const scale=ctx.getTransform().a;
    ctx.save();ctx.translate(R((W/2-cam*.22)*scale)/scale,Y);ctx.scale(1,clamp(H/325,.66,1.46));blit(mountains(),-770,-252);ctx.restore();
    ctx.save();ctx.translate(R((W/2-cam*.42)*scale)/scale,Y);blit(forest(),-770,-215);lake(t);ctx.restore();
    ctx.globalAlpha=(1-daylight)*.81;
    grad(0,H*.76,['#060c2400','#07103322','#081336e8','#07132b'],0,W);
    ctx.globalAlpha=1;
    if(dusk>0)rect(0,0,W,H,'#fa7764'+R(dusk*63).toString(16).padStart(2,'0'));
  }

  const green=['#153e3c','#195346','#277249','#439342','#76b83e','#acd643','#e4ed70'];
  const spring=['#153843','#135356','#18735a','#349051','#5bb347','#8ed447','#cfef6a'];
  const amber=['#572133','#863433','#ad3d2a','#d05524','#f6812e','#ffa638','#ffdd68'];
  const frosted=['#233550','#2d5068','#446883','#668aa6','#a0c6d3','#e0f4f7','#fffefa'];
  const gold=['#2e493b','#495e36','#787d2c','#ada22f','#dbc137','#f6d65b','#fff18e'];
  const ink='#2c1e30';
  function spray(x,y,r,pal=green,tone=0){
    const leaf=n=>pal[clamp(n+tone,0,6)];
    oval(x,y,r*.85,r*.7,leaf(0));
    for(let j=0;j<11;j++) {
      let a=j*PI/5.5;oval(x+C(a)*r*.68,y+S(a)*r*.45,r*.36,r*.32,leaf(0));
    }
    for(let j=0;j<4;j++){
      const center=y+(1-j*2)*r*.103;
      const rad=r*(.89-j*.11);
      oval(x-j*.7,center,rad,rad*.49,leaf(j+1));
      for(let k=0;k<13;k++){
        const dx=int(-R(rad),R(rad));
        const dy=S(k*2.3)*rad*.33;
        oval(x+dx-j*.75,center+dy,rand()*r*.17+1,rand()*r*.16+1,leaf(j+1));
      }
    }
    for(let j=0;j<r*2.6;j++){
      let dx=int(-r,r),dy=int(-R(r*.75),R(r*.7));
      if(dx*dx+dy*dy*1.5>r*r*.96)continue;
      const col=leaf(R(2.65-dy/r*3-dx/r*.5)+int(-1,1));
      rect(x+dx,y+dy,int(1,3),1,col);dot(x+dx+1,y+dy-1,col);
      if(rand()<.23)dot(x+dx+3,y+dy+1,col);
    }
  }
  function branch(x,y,u,v,d,c){
    line(x,y,u,v,c,d);line(x,y,u,v,'#905137',Math.max(1,d*.6));line(x,y,u,v,'#ce8340',1);
  }
  function treeArt(tree,season){
    const {x,type}=tree;
    const id='tree'+x+season;
    return get(id,168,178,()=>{
      seed=x*x+1;
      ctx.translate(84,175);
      let h=({'-229':103,'-249':84,'-56':66,'-202':53,'175':62,'269':88,'-274':130})[x]||int(62,108);
      if(type==='Pine'){
        rect(-3,-h,7,h,ink);rect(-2,-h,3,h,'#9b6841');
        for(let j=10;j>=0;j--){
          const y=-h+j*h*.073,r=R((j+3)*2);
          for(let i=-r;i<=r;i++){
            const dy=R(Math.abs(i)/r*16+S(i*.66)*1.7)+int(-2,2);
            const p=season==='Winter'?frosted:i>0?spring:green;
            rect(i,y+dy,1,int(8,14),p[0]);rect(i,y+dy-1,1,int(5,10),p[i>0?1:2]);
            rect(i,y+dy-2,1,int(2,6),p[i>0?2:4]);
          }
        }
        return;
      }
      const s=h/94,p=season==='Winter'?frosted:season==='Autumn'?(x%2?amber:gold):type==='Birch'?gold:(x<0&&x!==-56||x===269)?green:spring;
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
        line(dx,y,dx,y+int(3,11),'#214c39');
        for(let k=0;k<4;k++)rect(dx+int(-1,1),y+int(1,12),2,2,one(p.slice(1,5)));
      }
    });
  }
  function trees(w,left,right){
    for(const tree of w.trees){
      const {x,size,fruit}=tree;
      if(x<left-100||x>right+100)continue;
      let y=G(x);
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
      if(size<.3){
        rect(x-4,y-5,9,6,'#4a2a2c');rect(x-3,y-5,6,4,'#905237');rect(x-4,y-6,9,2,'#ffbd65');
        line(x+3,y-5,x+5,y-6-size*38,'#6e9037',1);
        oval(x+7,y-7-size*38,2,1,'#b4e242');
        continue;
      }
      ctx.drawImage(treeArt(tree,Glenmoss.season(w)),R(x-84*size),R(y-175*size),R(168*size),R(178*size));
      if(Glenmoss.soundTree(tree)){
        const b=y-Glenmoss.roostHeight(tree);
        for(const side of [-1,1]){
          line(x+side*3,b+5,x+side*9,b,'#382538',3);
          line(x+side*9,b,x+side*16,b,'#382538',2);
          line(x+side*5,b+3,x+side*9,b,'#af693d');
          line(x+side*9,b,x+side*15,b,'#d38c4c');
          rect(x+side*16-1,b-2,3,2,Glenmoss.season(w)==='Winter'?'#cbdef5':'#95bb42');
        }
      }
      if(fruit){
        const h=({'-229':103,'-56':66,'175':62})[x]||80;
        for(let i=0;i<fruit;i++){
          const u=x+[-.26,.24,-.09,.32,.09,-.32][i]*h,v=y-h*[.52,.64,.85,.49,.72,.74][i];
          oval(u,v,2.3,2.3,'#842337');oval(u-.4,v-.5,1.7,1.7,'#ff4831');
          dot(u-1,v-1,'#ffdf7c');rect(u,v-4,1,2,'#59302a');rect(u+1,v-4,2,1,'#caf250');
        }
      }
    }
  }
  function grass(x,y,col){
    line(x,y,x+int(-3,3),y-int(2,5),col);
    line(x,y,x+int(-3,3),y-int(1,3),col);
  }
  function flower(x,y,k,h=int(3,8)){
    rect(x,y-h,1,h,'#529238');rect(x-1,y-2,3,1,'#a5cf3a');
    const c=['#fffad8','#ff5e65','#ffaf15','#b698ff'][k];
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
  function soil(){
    return get('soil',1400,325,()=>{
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
        rect(i,y,1,7+d,'#34462f');rect(i,y,1,5+d,'#528031');
        rect(i,y-1,1,5+F(d*.5),'#86b52e');rect(i,y-1,1,2+int(0,1),'#d9eb47');
        if(rand()>.25)grass(i,y,one(['#a8ce32','#70a427','#cbdf42','#73ad38']));
        if(rand()<.12) {
          const n=int(3,18);
          for(let j=0;j<n;j++){
            const x=i+S(j*.6)*1.3;
            dot(x,y+5+j,'#35492a');
            if(rand()<.6)rect(x+(j%2?1:-1),y+5+j,2,2,one(['#4d7e2a','#6c9629','#345726']));
          }
        }
      }
      for(const [x,y,k] of [[-227,37,1],[-86,68,0],[96,43,0],[237,62,1],[-310,60,0],[377,45,1],[563,65,0],[-476,70,1]]){
        oval(x,y,18,9,'#261929');oval(x,y+1,15,8,'#191529');
        const c=k?['#6646ab','#ad78ff','#ffd6ff']:['#186379','#31bbc7','#b5fff5'];
        for(let j=-2;j<=2;j++){
          let h=int(5,14),u=x+j*4,v=y+7;
          poly([[u-2,v],[u-3,v-h*.69],[u+j*1.6,v-h],[u+2,v-h*.6],[u+2,v]],c[0]);
          line(u+j*1.6,v-h,u,v-2,c[1],2);line(u+j*1.6,v-h,u-1,v-h*.61,c[2]);
        }
        glow(x,y,20,c[1]+'35');
      }
      grad(18,170,['#18142b00','#19152755','#151426bf','#171727']);
      // Stream cut into the bank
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
  function fence(x,b){
    for(let j=x;j<=b;j++){
      let y=G(j);
      for(let d of [5,10]){
        rect(j,y-d,1,3,'#653830');dot(j,y-d,'#e4a758');
      }
      if((j-x)%13===0){
        rect(j-2,y-14,5,15,'#583334');rect(j-1,y-14,2,14,'#bb6e39');
        rect(j-1,y-15,3,1,'#f1b965');dot(j,y-10,'#523a37');
      }
    }
  }
  function garden(){
    return get('hedge',1400,130,()=>{
      ctx.translate(700,107);seed=362;
      for(let i=-655;i<=655;i+=int(5,11)){
        if(i<-30||i>60)spray(i,G(i)-2,int(6,19),one([green,spring]),-1);
      }
      for(let [a,b] of [[-362,-256],[-210,-157],[-112,-48],[62,133],[143,199],[220,302],[406,470],[-530,-453]])fence(a,b);
      for(let x of [-254,-237,-195,-188,-107,-52,-39,61,149,170,191,250,262,387,-402]){
        for(let i=0;i<3;i++)spray(x+int(-6,6),G(x)-3,int(5,10),one([green,spring]),0);
      }
    });
  }
  function border(){
    return get('border',1400,110,()=>{
      ctx.translate(700,83);seed=34532;
      for(let x=-650;x<650;x+=int(3,10)){
        if(x>-18&&x<50)continue;
        grass(x,G(x)+1,one(['#639622','#92bd29','#cee145']));
        if(rand()<.5){
          const c=int(0,3);for(let j=0;j<int(1,4);j++)flower(x+int(-2,2),G(x),c);
        }
      }
      for(let x of [-582,-357,-241,-188,-49,58,159,254,377,481,568]){
        fungi(x,G(x));fungi(x+6,G(x+6)+2,'#ff7243');
      }
      for(const x of Glenmoss.wildflowers){
        flower(x,G(x),Math.abs(x)%4,9);
        line(x,G(x)-3,x-3,G(x)-5,'#96c44d');
        line(x,G(x)-4,x+3,G(x)-6,'#6ca640');
      }
      for(let x of [-19,52]){
        for(let j=0;j<7;j++){
          const h=int(5,16);
          line(x,4,x+S(j)*5,5-h,'#3e732e');
          if(h>12)rect(x+S(j)*5,1-h,2,5,'#9a4b28');
        }
      }
    });
  }
  function bridge(t){
    for(let i=-18;i<=50;i++){
      const y=G(i);
      rect(i,y-1,1,6,ink);
      rect(i,y-1,1,4,i%6?'#934d2c':'#4e2d29');
      rect(i,y-1,1,2,i%6?'#f0ac55':'#c47434');
      rect(i,y-11,1,3,'#613133');dot(i,y-11,'#e5a253');
    }
    for(let x=-14;x<=46;x+=15){
      const y=G(x);
      if(x!==16){
        rect(x-2,y,5,12-y,'#533339');rect(x-1,y+1,2,10-y,'#8e5035');
      }
      rect(x-2,y-14,5,14,'#532f2b');rect(x-1,y-14,2,13,'#ae5a2b');rect(x-2,y-14,5,2,'#f5c268');
      rect(x-2,y-10,5,2,'#c0834b');dot(x,y-9,'#55302c');
    }
    rect(-15,9,63,2,'#b9f7e9');
    for(let j=0;j<10;j++)rect(14+S(j*42+t*.65)*25,10+j%4,5,1,j%2?'#72d9dc':'#e0ffff');
  }

  const wood=['#382030','#62312b','#935036','#c67b3d','#efa44b','#ffcf75'];
  const red=['#462233','#772538','#ae332e','#dd4424','#f7692b','#ffa14a'];
  const blue=['#20213a','#31335a','#2b5067','#387592','#51a5aa','#91d4bd'];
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
  function windowBox(x,y,w,h,lit=true,plants=false){
    rect(x-2,y-2,w+4,h+5,wood[0]);rect(x-1,y-1,w+2,h+2,wood[2]);
    rect(x,y,w,h,lit?'#ffb537':'#375563');rect(x+1,y+1,w-2,h-3,lit?'#fff580':'#66a5b6');
    rect(x+F(w/2),y,1,h,wood[1]);rect(x,y+F(h/2),w,1,wood[1]);
    rect(x-3,y+h+1,w+6,2,wood[3]);rect(x-3,y+h+1,w+6,1,wood[5]);
    if(plants){
      for(let i=-2;i<=w+1;i++){rect(x+i,y+h+1,1,int(2,5),one(green.slice(1,5)));if(rand()<.44)dot(x+i,y+h-1,one(['#f03551','#ffd44d','#fff7d5']),2)}
    }
  }
  function bricks(x,y,w,h){
    for(let j=0;j<h;j+=4)for(let i=0;i<w;i++){
      let edge=(i+j)%7;
      if(edge===0||!i)ctx.fillStyle=one(['#87767a','#655662','#7e6b68','#a18a78']);
      ctx.fillRect(x+i,y+j,1,4);
      let c=ctx.fillStyle;
      if(!edge)rect(x+i,y+j,1,4,'#493846');
      else dot(x+i,y+j,'#b39b80');
      ctx.fillStyle=c;
    }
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
  function cottage(h){
    const {style,build:b}=h,p=style%2?blue:red;
    return get('house'+style+'-'+b,108,104,()=>{
      ctx.translate(54,102);seed=733+style;
      rect(-30,-6,61,8,ink);bricks(-29,-5,59,6);
      if (b===1)return;
      for(let x of [-29,-4,26])beam(x,-34,x,-4,3);
      beam(-30,-34,29,-34,3);beam(-28,-18,29,-18,2);
      if(b<5){beam(-28,-4,-5,-31);beam(-4,-31,26,-4)}
      if(b>=3){
        for(let j=0;j<Math.min(7,(b-2)*3);j++){
          rect(-28,-9-j*4,56,4,wood[1]);rect(-27,-9-j*4,54,3,wood[3]);
          for(let i=0;i<6;i++)rect(int(-26,18),-9-j*4+int(0,2),int(2,8),1,one([wood[2],wood[4]]));
        }
        for(let x of [-29,-7,25])beam(x,-34,x,-6);
        for(let x of [-25,21])rect(x,-32,2,27,wood[2]);
      }
      if(b>=4){
        beam(-32,-37,31,-37);beam(-32,-35,-19,-60);beam(-19,-60,19,-60);beam(19,-60,31,-36);
        for(let i=-9;i<16;i+=10)beam(i-7,-35,i,-59,2);
        beam(-31,-46,30,-46,1);beam(-27,-54,26,-54,1);
        rect(1,-25,14,25,wood[0]);rect(3,-24,10,23,wood[1]);
        for(let i=3;i<14;i+=3)rect(i,-22,1,21,wood[2]);
        rect(3,-18,10,2,'#46272d');rect(3,-6,10,2,'#46272d');rect(10,-12,2,2,'#ffd04f');
        rect(-1,-3,18,3,wood[3]);rect(-1,-4,18,1,wood[5]);
        windowBox(-21,-25,9,12,b>=9,b>=9);
      }
      if(b>=6){
        rect(12,-70,12,25,ink);bricks(13,-69,10,24);
        rect(10,-72,16,5,ink);rect(11,-71,14,3,'#974735');rect(11,-71,14,1,'#ed8655');
      }
      if(b>=7){
        roof(-35,-59,70,25,p);
        rect(-32,-32,65,3,wood[0]);
        for(let i=-30;i<33;i+=10)beam(i,-31,i,-28,2);
      }
      if(b>=8){
        const c=style%2?7:-14;
        for(let j=0;j<=26;j++){
          const d=R(j*.85);rect(c-d,-62+j,d*2+1,1,j%4?wood[4]:wood[3]);
        }
        beam(c,-66,c,-33,2);
        for(let s of [-1,1]){
          beam(c-1,-67,c+s*24,-34,4);
          line(c-1,-69,c+s*24,-36,p[0],5);line(c-1,-69,c+s*24,-36,p[3],3);
          line(c,-69,c+s*24,-36,p[5],1);
          line(c+s*20,-39,c+s*26,-39,p[4],2);
        }
        beam(c-18,-36,c+17,-36,2);windowBox(c-4,-51,9,10,b>=9);
      }
      if(b<10){
        // Timber scaffolding, ladder and a pile of cut lumber.
        for(let i=-34;i<=32;i+=33)beam(i,-46,i,-2,2);
        beam(-38,-31,36,-31,2);beam(-34,-12,-1,-30,1);
        for(let i=0;i<=2;i++)rect(-33,-6-i*4,16-i*3,4,wood[1]);
        for(let i=0;i<=2;i++)oval(-18-i*3,-4-i*4,2,2,wood[4]);
        for(let i=0;i<10;i++)rect(17+i*.68,-39+i*4,9,2,wood[4]);
        for(let i=0;i<=8;i+=8)beam(16+i,-40,23+i,-1,1);
      }else{
        rect(18,-27,6,2,wood[1]);rect(20,-28,1,5,ink);
        for(let i=0;i<6;i++){
          const x=-32+i;
          for(let j=0;j<int(4,22);j++){rect(x+S(j),-34+j,2,2,one(green.slice(0,5)))}
        }
        rect(-6,-27,24,3,wood[0]);rect(-6,-28,24,2,p[4]);
      }
    });
  }
  function windmill(t){
    ctx.save();ctx.translate(220,-16);
    blit(get('mill',88,124,()=>{
      ctx.translate(44,123);seed=139;
      for(let j=0;j<63;j++){
        let r=R(22-j*.12);
        rect(-r,-j,r*2+1,1,'#49303a');rect(1-r,-j,r*2-2,1,'#b78363');
        rect(1-r,-j,r*1.46,1,'#f8ce8d');
        rect(3-r,-j,r*.47,1,'#ffe6a5');
        if(j%5===0)for(let i=0;i<3;i++)rect(int(-r+3,r-8),-j,int(2,6),2,'#d89d6c');
      }
      bricks(-22,-8,44,8);rect(-22,-27,44,4,wood[1]);rect(-22,-30,44,1,wood[4]);
      rect(-6,-19,12,19,wood[0]);rect(-5,-18,10,18,wood[2]);rect(2,-9,2,2,wood[5]);
      windowBox(-3,-47,7,9,false);
      roof(-22,-84,44,25,red,true);
      rect(0,-96,1,14,wood[1]);rect(1,-96,11,5,'#fc6632');rect(11,-95,4,4,'#df4126');
    }),-44,-123);
    for(let j=0;j<4;j++){
      let r=t+j*PI/2+.36;
      const pt=(u,v)=>[R(C(r)*u-S(r)*v),R(-59+S(r)*u+C(r)*v)];
      poly([pt(10,0),pt(39,0),pt(39,8),pt(10,5)],'#fff1b9');
      for(let i=10;i<40;i+=5)line(...pt(i,0),...pt(i,5+(i-10)/10),'#bf8151');
      line(...pt(10,5),...pt(39,8),'#9d5232');line(...pt(0,0),...pt(41,0),wood[0],3);line(...pt(0,0),...pt(41,0),wood[3],1);
    }
    oval(0,-59,5,5,wood[0]);oval(0,-59,3,3,wood[3]);dot(-1,-60,'#f8dd95',2);
    ctx.restore();
  }
  // The same shell highlights follow the eggs from straw to basket.
  const shell={d:'#493044',s:'#baa2a0',c:'#ffe2ba',w:'#fffef2'};
  function egg(x,y){
    sprite(['..d..','.dwd.','dwwwd','dwwcd','dwccd','dccsd','.ddd.'],shell,x-2,y-3);
  }
  function nest(n){
    const x=n.x,y=G(x),straw={d:'#3c2330',b:'#824027',o:'#ca7328',y:'#f6b639',w:'#fff09a'};
    oval(x,y,9,1,'#29152880');
    sprite(['..y....o.....w..o..','o..oyywowyyoy.oy..w','.yobbbobbbbbbooyyo.','..obdddbdddbdddbo..','..dbbbbbbbbbbbbbd..'],
      straw,x-9,y-8);
    // Draw a second row behind the front clutch. The tooltip gives the exact total.
    if(n.eggs>3)egg(x-2,y-11);
    if(n.eggs>4)egg(x+2,y-11);
    if(n.eggs>1){egg(x-(n.eggs>2?5:3),y-8);egg(x+(n.eggs>2?5:3),y-8)}
    if(n.eggs===1||n.eggs>2)egg(x,y-8);
    sprite(['w..y............o.w','.yoywyo..ywyoywyoy.','..booyywwyoyyooob..','.odyboobboyoobybdo.','...dbbyoobybyobd...','.....ddddddddd.....'],
      straw,x-9,y-6);
  }
  function crops(w,t){
    seed=651;
    for(let c of w.crops){
      const {x,type,growth}=c;const y=G(x);
      rect(x-3,y-2,7,5,'#5d3827');rect(x-3,y-1,7,2,c.water>.28?'#85452c':'#ba6937');
      if(!growth)continue;
      for(let j=-3;j<=3;j+=2){
        const h=R((type==='Wheat'?19:11)*growth*rand()*.5+(type==='Wheat'?13:9)*growth+2);
        const u=x+j+S(t*2+x)*1.4,b=y-h;
        line(x+j,y-2,u,b,type==='Wheat'?'#d5801d':'#517826');
        line(x+j,y-2,u+2,b+3,one(['#7bac26','#85b12a','#9cc42a']));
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

  // Cross-section of the mine. Draw only the shaft and lengths actually excavated.
  function oreRock(x,y,size){
    oval(x,y,size,size*.7,'#1d1829');
    oval(x,y-1,size-1,Math.max(1,size*.7-1),'#666379');
    rect(x-size+2,y-2,size,2,'#aaa5a5');
    rect(x-1,y-2,size,1,'#ffd394');
    dot(x-2,y-3,'#fff8db');
    dot(x+1,y,'#d78546');
  }
  function mineLamp(x,y,t){
    rect(x,y-4,1,5,wood[0]);rect(x-2,y,5,6,ink);
    rect(x-1,y+1,3,3,'#fe9123');dot(x,y+1,'#fff890',2);
    glow(x,y+3,17+S(t*4+x)*1.4,'#fea12e72');
  }
  function post(x,y,k){
    rect(x,y,4,k,wood[0]);rect(x+1,y,2,k-1,wood[2]);
    rect(x+1,y,1,k-3,wood[3]);
    for(const offset of [1,k-4]){
      rect(x,y+offset,4,2,'#423442');dot(x+1,y+offset,'#afb3a1');
    }
  }
  function rubble(y,elapsed,cleared){
    const x=Glenmoss.pitX;
    // Each pair of stones is removed by one pick swing. The lowest fall first.
    for(let i=19;i>=cleared/5;i--){
      const col=i%4,row=F(i/4);
      const age=elapsed-.023*(19-i);
      if(age<0)continue;
      const u=x-8+col*5+row%2;
      const drop=9+row*4+(i%3)*2;
      const hit=Math.sqrt(drop/120),bounce=clamp((age-hit)*6,0,1);
      const v=R(y-20+row*4+S(i*6.9)-Math.max(0,drop-120*age*age)-2*S(bounce*PI));
      const r=3+(i%3===1?1:0);
      oval(u,v,r+1,3,ink);
      oval(u,v,r,2,i%2?'#624954':'#554455');
      rect(u-r+1,v-2,r+1,2,i%3?'#a28171':'#897079');
      rect(u-r+2,v-2,2,1,i%2?'#f0c188':'#cba793');
      dot(u+1,v+1,'#31283c');
    }
    // Broken ladder rails jut out of the rock pile.
    for(const s of [-1,1]){
      const h=s<0?9:4;
      if(elapsed<.54||cleared>=(s<0?40:70))continue;
      line(x+s*8,y-8-h,x-s*2,y-1-h,ink,3);
      line(x+s*8+1,y-8-h,x-s*2+1,y-1-h,wood[2],2);
      line(x+s*8+1,y-8-h,x-s*2+1,y-1-h,wood[4]);
      dot(x+s*7+1,y-6-h,'#ffda95');
    }
    if(elapsed>2.2)return;
    ctx.save();
    for(let i=0;i<19;i++){
      const age=elapsed-.18-.035*i;
      if(age<0||age>1.3)continue;
      const side=i%2?1:-1;
      ctx.globalAlpha=.75*(1-age/1.3);
      const u=x+side*(i%6+age*(10+6*C(i)));
      const v=y-2-i%5*4-age*(9+5*S(i));
      oval(u,v,2+age*6,1+age*5,i%3?'#ba8a69':'#eed2a3');
      dot(u+side*age*9,v+24*age*age,'#ffd287',i%2+1);
    }
    ctx.restore();
  }
  function mine(m,t){
    const x=Glenmoss.pitX;
    for(const d of m.drives){
      const side=Math.sign(d.offset),y=d.level,vein=x+d.offset+side*14;
      if(d.dug>0){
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
        // A timber frame every few strides, with a lamp on every other one.
        for(let i=24;i<length-4;i+=31){
          const u=x+side*i;
          post(u-2,y-25,25);
          for(let s of [-1,1])line(u,y-17,u+6*s,y-24,wood[2],2);
          rect(u-9,y-26,19,3,wood[1]);rect(u-9,y-26,19,1,wood[3]);
          if(i%62===24)mineLamp(u+side*7,y-21,t);
        }
      }
      // A thin band of iron ore remains in the far wall after the face opens.
      for(let i=0;i<9;i++){
        const u=vein+side*(R(3*S(i*2.31))+F(i*.8));
        oreRock(u,y-4-i*2,i%3+3);
      }
      if(d.dug===Math.abs(d.offset))glow(vein,y-11,13,'#ffb95149');
    }
    const bottom=m.depth;
    rect(x-9,0,19,bottom+2,'#15121e');
    for(const s of [-1,1]){
      for(let y=3;y<bottom;y++)if(!m.drives.some(d=>d.dug&&s===Math.sign(d.offset)&&y<d.level&&y>d.level-25)){
        rect(x+s*9-1,y,3,1,y%7?'#372334':'#5c3839');
      }
      rect(x+s*5-1,-4,3,bottom+4,wood[1]);rect(x+s*5,-4,1,bottom+3,wood[4]);
    }
    for(let y=0;y<bottom;y+=5){
      rect(x-5,y,11,2,wood[1]);rect(x-5,y,11,1,wood[3]);
      dot(x-5,y,'#e4c687');dot(x+5,y,'#e4c687');
    }
    for(let y=26;y<bottom;y+=38)mineLamp(x-7,y-4,t);
    // Surface hoist and pithead.
    for(const s of [-1,1]){
      post(x+8*s-2,-19,21);
      line(x+s*8,-11,x+s*2,-18,wood[2],2);
      rect(x+s*9-3,0,7,3,'#766470');
    }
    rect(x-12,-21,25,4,ink);rect(x-11,-20,23,2,wood[3]);
    oval(x,-19,4,4,ink);oval(x,-19,3,3,'#72646c');oval(x,-19,2,2,ink);
    const angle=t*1.9;
    line(x-2*C(angle),-19-2*S(angle),x+2*C(angle),-19+2*S(angle),'#e5b26b');
    rect(x+3,-17,1,17,'#c79752');mineLamp(x-6,-13,t);
    for(let j=0;j<Math.min(4,m.ore);j++)oreRock(x+10+j%2*4,-2-F(j/2)*4,3);
    if(m.blockage){
      rect(x+13,-10,3,10,wood[0]);rect(x+14,-9,1,8,wood[3]);
      rect(x+9,-15,11,11,ink);rect(x+10,-14,9,9,'#962f26');
      for(const s of [-1,1])line(x+14+s*3,-13,x+14-s*3,-7,'#ffdc91',2);
    }
  }
  function miner(a,t){
    const task=a.task,work=task.phase==='extract'||task.phase==='dig'||task.phase==='down';
    const climb=a.move&&(task.phase==='down'||task.phase==='up');
    glow(2,-16,22,'#ffc3545c');
    // Helmet with an amber lamp.
    rect(-6,-22,12,5,ink);rect(-4,-23,8,1,ink);
    rect(-5,-21,10,3,'#d47b29');rect(-4,-22,8,2,'#ffc04b');
    rect(-7,-18,15,2,ink);rect(-6,-18,13,1,'#ffcc53');
    rect(3,-22,4,5,'#453147');rect(4,-21,3,3,'#fff7ac');
    glow(6,-20,9,'#ffd03aa0');
    if(climb){
      const reach=R(S(t*10)*3);
      for(const s of [-1,1]){
        const y=-9+reach*s;
        line(s*4,-9,s*5,y,ink,2);rect(s*5,y,2,2,'#ffc987');
      }
    }else if(work&&!a.move){
      const phase=((task.work||0)%6)/6;
      const angle=-1.86+(task.phase==='down'?3.07:2.42)*(.5-.5*C(PI*phase*1.52));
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


  const outfits=[
    ['#b94a29','#ef8834','#ec5231','#fcb64c'],['#784032','#bf6533','#398bb7','#81d7dc'],
    ['#533338','#8b4733','#379056','#92d569'],['#2f3043','#464c71','#5272a6','#96d4de'],
    ['#ac4223','#fc7d2c','#a557af','#f8a0bc'],['#714432','#e4943e','#d57930','#ffd754'],
    ['#684031','#a25734','#d84447','#ff9770'],['#472642','#967096','#138076','#79ded4']
  ];
  function youngster(a,t){
    const [hair,shine]=outfits[a.look??0];
    const baby=a.age<2;
    const bob=a.move?R(Math.abs(S(t*11))):0;
    const pal={'#':ink,H:shine,h:hair,s:'#ef935b',S:'#ffd090',w:'#fff1c9',a:a.style===6?'#dc4674':'#358ea8',A:a.style===6?'#ff94a0':'#73ded5'};
    if(baby){
      sprite(['...####...','..#wwww#..','.#whhhhw#.','#whSSSSSw#','#wSs#SS#w#','#wSSssSSw#',
        '.#wwSSww#.','.#AawwAa#.','.#aAwaaA#.','..#aaAa#..','...####...'],pal,-5,-11-bob);
      return;
    }
    const stride=a.move?R(S(t*12)*2):0;
    for(const side of [-1,1]){
      const x=side*(2+stride)-1;
      rect(x,-4,3,4,ink);dot(x+1,-2,'#ba7543');
    }
    sprite(['..#####...','.#HHhhh#..','#HHhhHHh#.','#hhhSSSh#.','#hhSSS#SS#','#hsSSS#Ss#',
      '.#hsSSss#.','..##ss##..','..#aAAa#..','.#AaaAaA#.','.#saaaaS#.','..#aAAa#..','..######..'],pal,-5,-16-bob);
    if(a.vigil){
      line(2,-6,6,-10,'#7fab47');dot(5,-11,'#fff9c4',3);dot(6,-10,'#ffc269');
    }else if(a.action==='Picking wildflowers'){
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
    const tilt=(a.move||a.action==='Keeping watch') ? .31 : (a.pitch||0)-kick*.12+lever*.4;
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
  const defending=a=>a.action==='Defending the village'||a.action==='Running into range';
  const running=a=>a.move&&((a.fear&&!a.inside)||defending(a)||a.task?.job==='rescue');
  const strideRate=a=>running(a)?16:10*Glenmoss.walkingPace(a.age);
  // The wandering crystal stays visible above tools and the mining helmet.
  function visitorCrystal(a,t){
    const y=-34+R(1.5*S(3*t+a.id));
    glow(0,y+4,12,'#57fff4a0');
    sprite(['...#...','..#w#..','.#wcc#.','#wcccb#','.#cbb#.','..#b#..','...#...'],
      {'#':'#22194b',w:'#ffffff',c:'#69fff3',b:'#288ed9'},-3,y);
    if(S(t*4+a.id)>.5)dot(5,y+1,'#f5fffc');
  }
  function person(a,t){
    if(a.age<13)return youngster(a,t);
    if(a.age<18)ctx.scale(.88,.88);
    const k=a.agent?7:a.style%8, [,,shirt,trim]=outfits[k];
    const [hair,light]=a.age>=60?['#9c99a5','#ffefd9']:outfits[a.look??k];
    const scared=!!a.fear&&!a.inside,run=running(a);
    const pace=t*strideRate(a),bob=a.move?R(Math.abs(S(pace))*(run?2:1)):0;
    const tan=[0,5,6].includes(a.look??k);
    const effort=!a.move&&a.task?.work&&['reap','tend','sow','fell','build','repair','collect','gather','water'].includes(a.task.job);
    // The repair hammer lands on the same tick as the chips, sound and health gain.
    const swing=effort&&(a.task.job==='repair'||a.task.rebuilding)?
      (1+C(2*PI*Glenmoss.step*(a.task.work+(t/Glenmoss.step)%1)))*.5:(1-C(t*7))*.5;
    if(effort){
      const bend=2*swing;
      ctx.translate(R(bend*.9),R(bend*1.1));
    }
    const pal={'#':ink,h:hair,H:light,a:shirt,A:trim,s:tan?'#cc7549':'#f59e63',S:tan?'#f29f64':'#ffce88',p:'#da644b',w:'#fff6cf',b:'#694137',o:'#ffbe36',y:'#fff77a',d:'#473149'};
    if(a.agent)Object.assign(pal,{a:'#6146c4',A:'#a583ff',v:'#362678',c:'#4efaea',C:'#edffff'});
    const stride=a.move?R(S(pace)*(run?2.8:1.6)):0;
    for(let j of [-1,1]){
      let x=j*(2+stride)-2,y=-4-(a.move&&stride*j>0?1:0);
      rect(x,y,4,4,ink);rect(x+1,y+1,2,2,'#664140');dot(x+3,y+3,ink);
    }
    const helping=a.task?.job==='rescue'&&!a.move;
    ctx.save();ctx.translate(-6+(run||helping?2:scared?R(S(t*23)):0),-21-bob+(helping?4:scared&&!run?3:0));
    // Shift the head down by whole pixels to keep the bowed pose crisp.
    const reading=a.agent&&a.resting;
    const bow=a.vigil?2+R(S(t*2+a.id)*.65):reading?1:0;
    if(a.agent){
      // A violet travelling cloak with a turquoise hem and two tails.
      const sway=a.move?R(1.5*S(pace)):0;
      sprite(['.....#####','....#Aaaa#','....#aaav#','...#Aaaav#','...#aavvv#',
        '..#Aaavva#','..#aavva#.', '.#ccccca#.','#vav##va#.','###...##..'],pal,-4+sway,9);
    }
    sprite([
      '...#aAAAa#..',
      '..#aaaAaa#..',
      '..#a#aAoa#..',
      '..###aaaab#.',
      '..#s#bboob#.',
      '..###aaaaa#.',
      '...#######..'
    ],pal,0,10);
    if(bow)ctx.translate(reading?1:2,bow);
    sprite([
      '...######...',
      '..#HHHHhh#..',
      '.#HHhhHHhh#.',
      '.#Hhhhhhhh#.',
      '.#hhhSSShS#.',
      '.#hhSsS#SS##',
      '.#hssSS#SSS#',
      '.#hsSppSSSs#',
      '..#hsSSSSs#.',
      '...##sss##..'
    ],pal);
    if((k===1||k===6)&&a.task?.job!=='mine'){
      sprite(['....######....','...#yyyyoo#...','...#oooobb#...','.##yyyyyyyy##.','#oooooooooooo#','.############.'],pal,-1,-3);
    }
    if(k===3||k===2){
      sprite(['.....####...','..###aAAa#..','.#aaAAAaaa#.','#aa#aaaaaa#.','###a########'],pal,-1,-2);
    }
    if(k===4){rect(0,7,3,6,ink);rect(1,7,2,5,hair);dot(0,4,'#fffdd9',2);dot(1,5,'#f5579a')}
    if(k===0)rect(2,3,8,1,'#dd372a');
    if(a.age>=50){rect(2,4,2,3,'#c1bcca');dot(3,4,'#fff2db')}
    if(a.age>=60){line(4,5,8,5,'#eee0c4');dot(7,6,ink);dot(6,7,'#c4745c')}
    if(k===5)sprite(['....####....','..##oooo##..','.#oyyyyyo#..','.#ooooooo##.','############'],pal,0,-2);
    if(a.agent){
      if(a.task?.job!=='mine')sprite([
        '....######....','...#AAAAaa#...','..#AAaaaaaa#..','.#Aaaaaaccca#.',
        '.#aaaaccvvvv#.','#Aaavc#.....#.','#aavc#.......','#avvc#.......',
        '#avvc#.......','.#vvc#.......','.#vvc#.......','..###........'
      ],pal,-1,-3);
      rect(2,10,8,2,ink);rect(3,10,6,1,pal.c);dot(7,10,pal.o,2);dot(7,10,pal.w);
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
    rect(9,12,3,4,ink);rect(10,13,2,2,pal.S);
    const task=a.task,job=task?.job,working=!!task?.work&&!a.move&&!defending(a);
    const armed=a.style===3&&!scared&&(defending(a)||job==='hunt'||job==='watch');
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
      if(job==='pick'||job==='eat')oval(14,y,2,2,'#ff5736');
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

    if(k===3){rect(1,11,6,6,ink);rect(2,12,4,4,'#53919e');rect(3,12,1,4,'#ffcb4a')}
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
    Rabbit:['...##.##...','...#w##w#..','...#p##p#..','...#p##w#..','..##wwwww#.','.#wwwww#w#.','#w#wwwwwws#','.##wssss##.','..##.###...'],
    Deer:['........b.b...b','.......bb.b..b.','........bb..b..','..........bb...','......#bb#b###.','.......#bbbbbb#','.......#bbo#bb#','..#######booow#','.#bbbbbbboo##..','#bwooboobo#....','.booooooo#.....','..#wwwwwb#.....','..#b#.##b#.....','..#b#..#b#.....','..##...##......'],
    Hen:['.....rrr..','....#wrw#.','w#..#ww#w#','#ww##wwwoy','.wwwwwwwr.','.#wwwww#..','..#sss#...','...o.o....'],
    Fox:['............#..#','..##.......#o##o','.#ww#.....#oooo#','.wooo######oo#o#','..ooooooorooows#','...#rooooooww##.','.....#o#..#o#...','.....##...##....'],
    Sheep:['...wwwww.....','..wwwwwww....','.wwsswwwwww##','wsswwwwww#bb#','.wwwwwsww#b#w','.swwsswws#bb#','..sssssss##..','..#b#..#b#...','..##...##....'],
    Squirrel:['.####.....','.#oo#..#..','#or##.#o#.','#o##.#oo##','#ro##oo#o#','.#rooows#.','..#ooww#..','...####...'],
    Boar:['....####..#..','..##bbbb##bb.','.#bbrbbbbbbb#','#bbrrrbbb#bb#','.#bbbbbbbwwpp','..#b#####bw..','..##....##...'],
    Frog:['.##.##.','.g#gg#.', '#ggggg#','g#gyyg#','##.##..'],
    Bluebird:['....#cc#..','...#cc#c#y','cc#ddcccy.','.#cccww#..','..####....'],
    Trout:['g....###...', 'gg##gggg##.', '.gggccccc#c','gg##wwwww#.','g....###...'],
  };
  const pal={'#':'#251c31',r:'#ca3828',o:'#f17b2d',b:'#a35935',s:'#dfb68a',w:'#fffae0',g:'#78c830',t:'#298056',c:'#52dff3',d:'#404270',v:'#9555c8',p:'#f79688',y:'#ffdc4c'};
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
    Deer:['..........b..b..','.........bb.b...','..######..bb....','.#bbbbbb###b##..','#bwwwbob#bbbbb#.','#boobboobb##bb##','#oooooooowwwwbb#','.##bss##bww####.','...#########....'],
    Hen:['..#####.....','.#wwwww#rr..','wwwwwwwwww#.','#wwwwww##woy','.wwwwsswwr..','..#sssss#...','...#####....'],
    Fox:['........#..#..','...######oo#..','..#roooooooo#.','.#ooooooo##ow#','#oooorrrwwww#.','#rooowww###...','.##rrrooooo#..','...########...'],
    Sheep:['...wwwwww....','..wwwwwwww...','.wwsswwww####','wsswwwww#bbb#','wwwwwwwwb##bw','.wsswwwssbb#.','..#######....'],
    Squirrel:['..####....','.#rooo#...','#ro#####..','#oo#oo##o#','#oo#owww#.','.#roooo#..','..#####...'],
    Boar:['...#####..#..','..#rbbbb##b#.','.#rrbbbbbbb##','#bbbbbbb##bpp','.bbbbbbswww##','..########...'],
    Bluebird:['....####..','..##cccc#.','.#dcc##ccy','ccddccww#.','.#ddcww#..','..#####...','...y.y....'],
    Butterfly:['.#..#..','#p##p#.','#pppp#.','.#pop#.','..#po##','...###.'],
    Bee:['..ww...','.wwww..','.#y#y#.','#yy#yy#','.####..']
  };
  function animal(a,t){
    const k=a.kind;
    if(k==='Hen'&&a.nesting?.work){
      sprite(['.......rrr..','......#wrw#.','w#....#ww#w#','#ww###wwwwoy','.wwwwwwwwr..','.#wwwwwss#..','..#sssss#...','...#####....'],
        pal,-6,-11+R(S(t*5)*.6));
      return;
    }
    if(a.resting&&asleep[k]){
      const pose=asleep[k],colors=k==='Butterfly'&&a.id%2===0?{...pal,p:'#ffb430',o:'#ffef89'}:pal;
      sprite(pose,colors,-F(pose[0].length/2),-pose.length);
      return;
    }
    if(k==='Trout'&&a.travel!==undefined&&!a.fall)osprey(t,a.id);
    if(k==='Butterfly'||k==='Bee'){
      const c=k==='Bee'?'#ffd734':a.id%2?'#f76396':'#ffaf19';
      rect(-2,-1,4,2,ink);dot(-1,-1,c,2);
      for(let i of [-1,1])oval(i*1.6,-2,1,1.3+S(t*22)*.94,k==='Bee'?'#ffffd5':c);
      return;
    }
    const s=critters[k],x=-F(s[0].length/2),y=-s.length;
    sprite(s,pal,x,y);
    if(k==='Frog'&&!a.move&&a.croak!==undefined){
      const age=t-a.croak*Glenmoss.step;
      if(age>=0&&age<.8){
        const r=1+Math.abs(S(age*2.5*PI));
        oval(2,-1.5,r,r,'#779445');oval(2,-1.5,r-.6,r-.6,'#e0da87');
      }
    }
    if(k==='Bluebird')rect(-3,-4,4,R(4*S(t*15)),'#2f78bc');
    if(a.move&&['Deer','Sheep','Hen','Rabbit','Boar','Fox'].includes(k)){
      const u=k==='Hen'?'#e79235':ink;
      line(x+2,-2,x+2+R(S(t*16)*1.8),0,u);line(2,-2,2-R(S(t*16)*1.8),0,u);
    }
  }
  const pose=Glenmoss.actorY;
  function haunch(x,y){
    sprite(['..####......','.#pprr#.....','#pprrrr#.#w#','#prrrbr##ww#','#rrrbbwww##.','.#brbb##ww#.','..####..##..'],{'#':ink,p:'#ffb275',r:'#e34834',b:'#9c2b35',w:'#fff2c1'},x,y);
  }
  function missiles(w,t){
    for(const s of w.arrows){
      const p=Glenmoss.boltFrame(w,s,t*10);
      if(!p)continue;
      ctx.save();ctx.translate(R(p.x),R(p.y));ctx.rotate(p.angle);bolt();ctx.restore();
    }
    for(const a of w.actors){
      if(a.task?.job==='collect')haunch(a.task.x-5,G(a.task.x)-7);
    }
  }
  const monsters=drawMonsters({sprite,rect,dot,line,glow,oval});
  function monster(a,t,portrait=false){
    const strike=portrait?0:clamp(1-(t*10-a.swing)/5,0,1)||0;
    ctx.save();ctx.translate(R(strike*5),0);
    monsters.paint(a,t,strike);
    ctx.restore();
    if(strike>0){
      const x=15+R(4*strike),y=-R(18*strike)-1;
      for(let j=0;j<2;j++){
        line(x-5,y+j*4-3,x+2,y+j*4,'#ff714a',2);
        line(x+2,y+j*4,x+4,y+j*4+3,'#fff4b0',1);
      }
    }
  }

  function actor(a,t,position,torch){
    if(a.inside||a.hidden)return;
    const x=position?.x??a.x;
    ctx.save();
    const y=a.depth&&position?R(position.depth):pose(a,t);
    ctx.translate(R(x),y);ctx.scale(a.dir,1);
    if(!a.alt&&!a.depth)oval(0,G(x)-y,a.group==='monster'?13:6,1,'#35193873');
    if(t*10-a.hurt<4)ctx.translate(-3,0);
    if(a.group==='person'){
      if(a.camping){
        const y=-16-R(S(t*2+a.id)*2);
        sprite(['wwwww','...w.','..w..','.w...','wwwww'],{w:'#ddfaff'},6,y);
        ctx.translate(-8,-5);ctx.rotate(PI/2);
      }else if(a.down){
        const treated=a.tendedAt!==undefined;
        const y=-23-R(S(t*(treated?4:7)));
        const color=treated?'#6ae7ad':'#ff5867';
        sprite(['.###.###.','#rww#rrr#','#rwrrrrr#','#rrrrrrr#','.#rrrrr#.','..#rrr#..','...#r#...','....#....'],
          {'#':ink,r:color,w:'#fff6dc'},-4,y);
        rect(-8,-13,16,3,ink);rect(-7,-12,Math.ceil(14*a.down/Glenmoss.woundTicks),1,color);
        ctx.translate(-8,-5);ctx.rotate(Math.PI/2);
      }
      person(a,t);
      if(torch)drawTorch(a,t,torch);
      if(a.task?.job==='mine')miner(a,t);
      if(a.agent&&!a.down&&!a.fear&&!a.vigil)visitorCrystal(a,t);
      if(a.fear&&(a.move||t*10-a.fear.since<20)){
        const lift=R(2*Math.abs(S(t*7)));
        sprite(['.####.','#wwwy#','#wyyy#','#yyyo#','#yyyo#','.yyo#.','.####.','......','.####.','.yyo#.','.yyo#.','.####.'],
          {'#':'#542333',w:'#fff6cb',y:'#ffdd47',o:'#ff7637'},-3,-40-lift);
      }
    }else if(a.group==='monster')monster(a,t);
    else {
      if(t*10-a.startled<10){
        const y=-(critters[a.kind]?.length||5)-10-R(2*Math.abs(S(t*8)));
        sprite(['###','#y#','#y#','#y#','.#.','...','###','#w#','###'],{'#':ink,y:'#ffad31',w:'#fff3a9'},-1,y);
      }
      if(a.born)ctx.scale(.72,.72);
      animal(a,t);
    }
    ctx.restore();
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
          const x=f.x+S(j*31)*8-dt*(23+7*j),y=f.y-dt*(29+j*5)+dt*dt*60;
          if(y>G(x))continue;
          const d=R(C(dt*13+j)*4);
          line(x,y,x+d,y+2,ink,3);
          line(x,y,x+d,y+2,f.blue?'#61bdd3':'#ff7634',2);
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
  function fire(h,t,windy){
    const {x,y}=Glenmoss.firePoint(h),tree=h.size!==undefined;
    const size=tree?.95*h.size:.45+.55*h.fire/60,drift=windy?33:13;
    ctx.save();
    for(let j=0;j<15;j++){
      const u=(t*.27+j/15)%1;
      ctx.globalAlpha=.66*(1-u);
      oval(x-u*drift+S(j*3+u*4)*u*11,y-7-u*85,5+13*u,5+9*u,j%2?'#403342':'#655565');
    }
    ctx.globalAlpha=1;
    glow(x,y-7,66*size,'#ff731dd9');
    glow(x,y+17,53*size,'#ff421581');
    for(let i=-3;i<=3;i++){
      const k=Math.abs(i);
      flame(x+i*5*size,y+k*6*size,t+i*2.4,(30-k*4)*size,windy?8:3);
    }
    if(tree){
      for(let j=-1;j<=1;j++){
        const u=x+j*14*size,v=y-(j===0?17:6)*size;
        flame(u,v,t+j*4,24*size,windy?7:2);
        flame(x+j*5,G(x)-6,t*1.33+j,17*size,3);
      }
      glow(x,G(x)-9,30*size,'#ff690aa3');
    }else if(h.health<50){
      for(let j of [-1,1])flame(h.x+j*22,G(h.x)-14,t+j*3,21*size,5);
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
  function weather(w,t,W,H,Y,cam,flash){
    if(Y<=0)return;
    seed=98112;
    const storm=w.weather==='Storm',wet=Glenmoss.wet(w);
    const alpha=clamp((w.tick-w.changed)*.036,0,1);
    if(wet||w.weather==='Mist'){
      // Thin the mist before dawn, then blend back to regular fog around noon.
      // Fade both the sky veil and the overlapping banks near the ground.
      const h=Glenmoss.time(w),morning=clamp(Math.min(h-4.5,12.5-h),0,1);
      ctx.globalAlpha=alpha*(w.weather==='Mist'?1-.8*morning:1);
      if(w.weather!=='Snow'){
        const night=Glenmoss.dark(w);
        grad(0,Y,night?['#050b2466','#101c3933','#10213b00']:['#2029516a','#49658c66','#acc7dd33','#aac5ff00'],0,W);
      }
      if(w.weather==='Snow'){
        for(let i=0;i<475;i++){
          const x=(int(0,W+14)+Math.sin(t*1.5+i)*6+t*5)%(W+14)-7;
          const y=(int(0,Y)+t*(12+i%19))%Math.max(1,Y-int(-6,7));
          dot(x,y,i%3?'#dae9ffb0':'#f6fbfff2',i%6?1:2);
        }
      }else if(w.weather==='Mist'){
        for(let j=0;j<15;j++)oval((int(0,W+400)+t*7)%(W+400)-200,int(Y-84,Y-8),int(60,162),int(6,24),Glenmoss.dark(w)?'#55719b18':'#e7fbff2e');
      }else{
        for(let j=0;j<(storm?530:345);j++){
          const x=(int(0,W)-(t*(storm?68:39))%W+W)%W;
          const y=(int(0,Y)+t*(202+j%35))%Math.max(1,Y+int(-4,15));
          line(x,y,x-1-(storm?1:0),y+int(3,8),'#caeefb42');
        }
        if(flash&&storm&&w.lightning&&w.tick-w.lightning<4){
          // The same bolt touches the same point at every zoom level.
          const x0=W/2+(w.strikeX??0)-cam,y0=Y+(w.strikeY??-56);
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
          rect(0,0,W,H,'#e6ffff'+['80','55','30','15'][w.tick-w.lightning]);
        }
      }
      ctx.globalAlpha=1;
    }
    if(Glenmoss.dark(w)&&!wet&&Glenmoss.season(w)!=='Winter'){
      // Local swarms trace overlapping, non-repeating arcs above the water and hedges.
      // Anchor them to the landscape so panning never pushes them across the screen.
      const fade=clamp(Math.min((Glenmoss.time(w)+5.4)%24,11-(Glenmoss.time(w)+5.4)%24)*2,0,1);
      for(const anchor of [-568,-388,-237,-85,-18,55,175,287,421,537]){
        const base=W/2+anchor-cam;
        if(base<-45||base>W+45)continue;
        for(let j=0;j<4;j++){
          const p=anchor*1.711+j*2.31,f=.78+.28*C(p);
          const x=base+17*S(t*f*.48+p)+10*C(t*.92+p*4)+4*S(t*1.42+p*.36);
          const y=Y+G(anchor)-28+12*C(t*f*.73+p*2)+9*S(t*.35+p)+4*C(t*1.36+p*7);
          const pulse=clamp(.4+.51*S(t*f*1.89+p)+.26*C(p*2+t*.68),0,1);
          ctx.globalAlpha=pulse*fade;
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
  const warmLight='#ffa435',wispLight='#34f4ff';
  function litHouse(h){return h.build===10&&h.health>5&&!h.fire}
  function nightShade(w,t,positions,left,Y,W,H,night,torches,flash){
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
    for(const h of w.houses){
      if(!litHouse(h)||!visible(h.x))continue;
      const x=h.x,y=G(x),warm=.91+.035*S(t*2.1+x)+.025*S(t*4.3-x);
      // Downstairs window, porch lantern and the two pools on the doorstep.
      spill(x-17,y-15,37,28,warmLight,.34*warm);
      if(h.lantern?.lit){
        spill(x+20,y-16,39,30,warmLight,.31*warm);
        spill(x+22,y,44,11,warmLight,.39*warm);
      }
      spill(x-18,y,39,10,warmLight,.34*warm);
      spill(x+(h.style%2?7:-14),y-46,26,23,warmLight,.22*warm);
    }
    for(const l of w.lighting.posts)if(l.lit&&visible(l.x)){
      spill(l.x,l.y+8,29,24,warmLight,.23);
      spill(l.x,l.y+20,31,9,warmLight,.22);
    }
    if(w.festival&&flash)for(const s of w.festival.shots){
      const age=t-s.burst*Glenmoss.step;
      if(age<0||age>1.6)continue;
      const power=Math.min(1,age*9)*(1-age/1.6)**2;
      spill(s.cx,-65,141,125,sparkColors[s.color][0],power*.63);
      spill(s.cx,G(s.cx),110,20,sparkColors[s.color][0],power*.31);
    }
    for(const a of w.actors){
      if(a.hidden||a.inside||a.down)continue;
      const pos=positions?.get(a.id),x=R(pos?.x??a.x);
      if(!visible(x))continue;
      if(a.kind==='Marsh wisp'){
        const y=pose(a,t)-9,pulse=.91+.08*S(t*3.3+a.id);
        const strength=clamp(1-(G(x)-y)/68,0,1);
        spill(x,y,54,46,wispLight,.61*pulse);
        spill(x,G(x),44,12,wispLight,.68*strength*pulse);
      }else if(a.group==='person'){
        if(a.agent&&!a.fear&&!a.vigil)spill(x,pose(a,t)-27,22,21,wispLight,.55);
        if(a.task?.job==='mine'){
          const y=a.depth&&pos?R(pos.depth):pose(a,t);
          spill(x+a.dir*10,y-17,30,25,warmLight,.34);
        }else if(a.task?.job==='relight'){
          // Follow the smaller flame as the villager lifts it to the wick.
          const u=x+a.dir*10,y=pose(a,t)-22+taperTip(a.task);
          spill(u,y,27,23,warmLight,.42+.03*S(18*t));
          spill(u,G(u),22,7,warmLight,.23);
        }else if(a.age>=18&&!a.vigil&&!a.depth&&!a.camping&&a.task?.job!=='douse'&&night>.55){
          const torch=heldTorch(a,t,night);
          torches.set(a.id,torch);
          const u=x+a.dir*torch.x,y=pose(a,t)+torch.y;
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
  }

  function heldTorch(a,t,night){
    // Carry it in the other hand when a tool, basket or crossbow is in front.
    const busy=a.resting||a.load||defending(a)||a.task?.job==='rescue'||a.style===3&&['hunt','watch'].includes(a.task?.job)||a.task?.work&&a.task.job!=='watch';
    const side=busy?-1:1,phase=t*10+a.id;
    const bob=a.move?R(Math.abs(S(t*strideRate(a)))*2):0;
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
    ctx.save();
    for(const site of show.sites){
      const x=site.x,y=G(x),next=show.shots.find(s=>s.x===x&&s.launch*Glenmoss.step>t);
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

  function render(canvas,w,t,cam,positions,flash=true,baseline=canvas.height*.741,scale=1){
    ctx=canvas.getContext('2d');ctx.imageSmoothingEnabled=false;
    // Extra horizontal samples let the camera pan a screen pixel at a time
    // without blurring the sprites or changing their size in the valley.
    ctx.setTransform(scale,0,0,1,0,0);
    const W=canvas.width/scale,H=canvas.height,Y=R(baseline),left=cam-W/2,right=cam+W/2;
    const origin=R(-left*scale)/scale;
    const h=Glenmoss.time(w),light=clamp((6.65-Math.abs(h-12.1))/2.1,0,1);
    const dusk=Math.max(0,1-Math.abs(Math.abs(h-12.25)-5.9)*.68);
    // Keep the horizon above the treetops in the overview. The foreground stays at
    // one canvas pixel per landscape pixel, including in tall, narrow windows.
    const skyHeight=Math.max(130,Y/.741);
    const backdrop=Math.max(1,skyHeight/455);
    ctx.save();ctx.scale(backdrop,backdrop);
    sky(w,t,cam/backdrop,W/backdrop,skyHeight/backdrop,Y/backdrop,light,dusk);
    ctx.restore();
    rect(0,Y+180,W,Math.max(0,H-Y-180),'#171727');
    ctx.save();ctx.translate(origin,Y);
    blit(garden(),-700,-107);
    trees(w,left,right);
    windmill(w.blades);
    blit(soil(),-700,-70);
    bridge(t);
    for(const h of w.houses){
      if(h.x<left-54||h.x>right+54)continue;
      if(!h.build){
        if(h.burnedAt!==undefined){
          ruins(h,t);
          // Lay the new foundation over the rubble during the first ten strikes.
          if(h.health>0){
            const width=R(61*h.health/10);
            ctx.drawImage(cottage({...h,build:1}),24,96,width,8,h.x-30,G(h.x)-6,width,8);
          }
        }
        continue;
      }
      const y=G(h.x);
      blit(cottage(h),h.x-54,y-102);
      if(h.lantern)lamp(h.lantern.x,h.lantern.y,h.lantern.lit&&litHouse(h));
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
        const u=h.x+(h.style%2?7:-14);
        for(let i=-4;i<=4;i++){
          const v=y-69+Math.abs(i)*4;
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
      if(litHouse(h))for(let j=0;j<8;j++){
        const d=(t*6+j*4)%32;
        ctx.globalAlpha=.65*(1-d/33);
        oval(h.x+17+d*.48+S(d*.4+t)*2,y-72-d,1+d*.14,1+d*.11,'#fff9e1');
      }
      ctx.globalAlpha=1;
    }
    crops(w,t);
    for(const l of w.lighting.posts){
      const x=l.x-6,y=l.y+20;
      beam(x,y-28,x,y-1,1);beam(x-1,y-28,x+8,y-28,1);line(x+6,y-28,x+6,y-21,ink);
      lamp(l.x,l.y,l.lit);
    }
    blit(border(),-700,-83);
    if(w.snow>0){
      ctx.save();ctx.globalAlpha=clamp(w.snow*2,0,1);
      for(let x=F(left);x<=right;x++){
        const d=1+R(w.snow*(2+S(x*.16)+C(x*.59)));
        rect(x,G(x)-d,1,d+2,'#98badd');rect(x,G(x)-d,1,d,'#f0faff');
      }
      for(const h of w.houses){
        if(h.build<7)continue;
        const x=h.x,y=G(x),c=x+(h.style%2?7:-14);
        rect(x-23,y-63,47,3,'#edf8ff');
        for(let side of [-1,1])line(c,y-70,c+side*25,y-38,'#f3fbff',2);
      }
      ctx.restore();
    }

    for(const n of w.nests)nest(n);
    for(const g of w.family.graves)grave(g);
    mine(w.mine,t);
    for(let j=0;j<17;j++)rect(-14+(j*13+t*9)%57,11+j%3,2,1,'#dfffffb8');
    for(let i=0;i<3;i++){
      if(light<.5)break;
      const x=((t*6-cam*.13+1480)%580)+[0,14,26,42,48][i]-345+cam;
      const y=-Y*.68+S(i*.35+t*.6)*5+[1,-4,-8,1,7][i];
      const wing=R(S(i+t*6)*2);
      line(x-3,y-wing,x,y,'#345a7c');line(x,y,x+3,y-wing,'#345a7c');
    }
    ctx.restore();
    const torches=new Map();
    if(light<1)nightShade(w,t,positions,left,Y,W,H,1-light,torches,flash);
    // Keep sunrise color in the sky without washing out the foreground.
    if(dusk)rect(0,0,W,H,'#ff6936'+R((h<12?9:44)*dusk).toString(16).padStart(2,'0'));
    ctx.save();ctx.translate(origin,Y);
    if(light<.96){
      ctx.globalAlpha=1-light;
      for(const l of w.lighting.posts)if(l.lit){lamp(l.x,l.y,true);glow(l.x,l.y,23,'#ff993172')}
      for(const h of w.houses){
        if(!litHouse(h)||h.x<left-56||h.x>right+56)continue;
        const x=h.x,y=G(x);
        for(let [a,b] of [[-17,-19],[h.style%2?7:-14,-46],[20,-20]]){
          if(a===20&&!h.lantern?.lit)continue;
          glow(x+a,y+b,27,'#ff9e326b');glow(x+a,y+b,11,'#ffc239c0');
          if(a!==20){for(let i=0;i<4;i++)rect(x+a-4+i%2*5,y+b-5+F(i/2)*5,4,4,'#fff08c')}
          else lamp(x+a,y+b,true);
        }
        if(w.actors.some(a=>a.inside&&Math.abs(x-a.x)<5))glow(x+8,y-14,14,'#ffb52d9a');
      }
      for(let y=26;y<w.mine.depth;y+=38)glow(Glenmoss.pitX-7,y,16,'#ffaf409f');
      for(const d of w.mine.drives)for(let i=24;i<d.dug+6;i+=62)glow(Glenmoss.pitX+Math.sign(d.offset)*(i+7),d.level-18,15,'#ff9a4695');
      for(const a of w.actors){
        if(a.group!=='monster'||a.hidden||a.inside)continue;
        const x=positions?.get(a.id)?.x??a.x;
        if(a.kind==='Marsh wisp'){
          glow(x,pose(a,t)-9,29+S(t*3.3+a.id)*2,'#43ffef66');
        }else glow(x,pose(a,t)-6,13,'#b159ef75');
      }
      ctx.globalAlpha=1;
    }
    for(const group of [w.trees,w.houses]){
      for(const h of group)if(h.fire&&h.x>left-85&&h.x<right+85)fire(h,t,w.weather==='Storm'||w.weather==='Wind');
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
        actor(a,t,positions?.get(a.id),torches.get(a.id));
        if(a.task?.phase==='collapse')rubble(R(a.depth),t-a.task.fallTick*Glenmoss.step,0);
      }
    }
    ctx.globalAlpha=1;
    const b=w.mine.blockage;
    if(b)rubble(b.y,t-(b.t-Glenmoss.collapseTicks)*Glenmoss.step,b.cleared);
    if(w.court?.wed)wedding(w.court,t);
    for(const b of w.ospreys||[]){
      const age=t-b.t*.1,x=b.x+b.dir*36*age;
      if(x<left-24||x>right+24)continue;
      ctx.save();
      ctx.translate(R(x),R(-72-28*(1-Math.exp(-age*.55))-2*S(t*2+b.id)));
      ctx.scale(b.dir,1);osprey(t,b.id);ctx.restore();
    }
    missiles(w,t);
    effects(w,t);
    ctx.restore();
    weather(w,t,W,H,Y,cam,flash);
  }
  function portrait(canvas,a){
    ctx=canvas.getContext('2d');ctx.clearRect(0,0,32,32);
    ctx.save();ctx.translate(16,29);
    if(a.group==='grave'){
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
  return {render,pose,portrait,monsterHeights:monsters.heights};
})();
