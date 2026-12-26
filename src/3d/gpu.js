/* Perspective WebGL 2 renderer. Sun occlusion is cached independently
   of the camera so orbiting and following don't re-render the shadow map. */
const GlenGPU=(()=>{
  const vegetation=`
    #ifdef BOTANY
    in vec3 stem,axis,across;
    in vec2 pigment;
    vec3 placed(vec3 vertex){
      vec3 crest=normalize(cross(across,axis))*length(across);
      return stem+mat3(across,axis,crest)*vertex;
    }
    #endif`;
  const vertex=`
    precision highp float;
    in vec3 position;
    in vec3 normal;
    in vec2 material;
    uniform mat4 projectionMatrix,modelViewMatrix;
    ${vegetation}
    #ifdef PARTICLES
    in vec4 cloud;
    #endif
    uniform vec3 eye,center;
    uniform float time;
    #if defined(STATIC_LIGHTS) && !defined(BOTANY)
    in float lampEnergy;
    #elif !defined(BOTANY)
    uniform vec4 lights[32];
    uniform int count;
    #endif
    out vec3 pos,N,albedo,radiance;
    out float depth;
    flat out int kind;
    void main(){
      vec3 p=position;
      kind=int(material.y);
      #ifdef BOTANY
      p=placed(p);
      #elif defined(PARTICLES)
      p=cloud.xyz+cloud.w*p;
      #endif
      vec3 q=p-center;
      depth=dot(eye,q);
      gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      pos=p; N=normal;
      int c=int(material.x);
      albedo=vec3(c>>16,(c>>8)&255,c&255)/255.;
      #ifdef BOTANY
      // Inverse transpose for orthogonal but non-uniformly scaled axes.
      vec3 crest=normalize(cross(across,axis))*length(across);
      N=mat3(across,axis*dot(across,across)/dot(axis,axis),crest)*normal;
      int tint=int(pigment.x);
      if(kind!=3)albedo*=vec3(tint>>16,(tint>>8)&255,tint&255)/206.;
      radiance=vec3(.98,.42,.075)*pigment.y;
      #elif defined(PARTICLES)
      radiance=vec3(0.);
      #elif defined(STATIC_LIGHTS)
      radiance=vec3(.98,.42,.075)*lampEnergy;
      #else
      radiance=vec3(0.);
      for(int i=0;i<count;i++){
        vec3 d=lights[i].xyz-p;
        float f=lights[i].w;
        float falloff=max(0.,1.-dot(d,d)/abs(f));
        radiance+=falloff*falloff*vec3(.98,.42,.075);
      }
      #endif
    }`;
  const shadow=`
    precision highp float;
    in vec3 position;
    ${vegetation}
    void main(){
      vec3 p=position;
      #ifdef BOTANY
      p=placed(p);
      #endif
      gl_Position=vec4((p.xz+vec2(.89,-.40)*p.y)/vec2(70.,36.),-p.y*.038,1.);
    }`;
  const shadowFrag=`
    precision highp float;
    out vec4 color;
    void main(){color=vec4(1.);}`;
  // The coordinates of the falling water use seconds since the lip.
  // A pulse at t=0 travels with gravity down each of the modeled streams.
  const waterVertex=`
    precision highp float;
    in vec3 position,normal;
    in vec2 material;
    uniform mat4 projectionMatrix,modelViewMatrix;
    uniform float time;
    out vec3 pos,N;
    out float phase;
    flat out int kind;
    void main(){
      vec3 p=position;
      kind=int(material.y);
      phase=0.;
      if(kind==6){
        phase=material.x;
        float u=phase-time;
        float travel=sin(5.7*p.x+11.*u)+.43*sin(18.*u-17.*p.x)+.22*sin(38.*u+41.*p.x);
        p+=normal*(.011+.017*smoothstep(.06,.94,phase))*travel;
        p.x+=.039*smoothstep(-.06,.85,phase)*cos(7.*u+15.*p.z);
      }else if(kind==16){
        p.y+=.072*sin(time*8.+p.x*9.+p.z*4.)+.042*sin(13.*time+p.z*17.);
        p.z+=.084*sin(time*4.+p.x*4.);
      }else{
        p.y+=.023*sin(3.6*(p.z-time)+1.6*p.x)+.014*cos(p.z*7.4-time*4.+5.*p.x);
        float r=distance(p.xz,vec2(.18,-10.87));
        p.y+=.098*sin(r*12.4-time*9.5)*exp(-r*.79);
      }
      N=normal;pos=p;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
    }`;
  const waterFragment=`
    precision highp float;
    precision highp sampler2DShadow;
    precision highp int;
    in vec3 pos,N;
    in float phase;
    flat in int kind;
    uniform float time,day,dusk,span;
    uniform vec3 cameraPosition,center,eye;
    uniform sampler2D grain;
    uniform vec2 pixel;
    uniform sampler2DShadow shade;
    out vec4 outColor;
    vec3 ripple(vec2 p){return texture(grain,p).rgb-.5;}
    void main(){
      vec3 view=normalize(cameraPosition-pos);
      vec2 st=pos.xz+pos.y*vec2(.89,-.40);
      float sun=texture(shade,vec3(st/vec2(140.,72.)+.5,.5-pos.y*.019-.0021));
      vec3 sky=mix(vec3(.105,.226,.362),vec3(.583,.782,.866),day);
      vec3 white=mix(vec3(.31,.477,.64),vec3(1.,1.,.96),day);
      vec3 color;
      if(kind==6){
        vec2 flow=vec2(pos.x+.097*pos.z,phase-time);
        vec3 wave=ripple(flow*vec2(.229,.185));
        vec3 fine=ripple(flow*vec2(.498,.197)+wave.rb*.032);
        vec3 bubbles=ripple(flow*vec2(.359,.915)+fine.rb*.036);
        vec3 caustic=ripple(flow*vec2(.784,.224)+fine.xy*.024);
        vec3 n=normalize(N+vec3(.8*wave.g,.53*fine.g,.45*fine.r));
        float front=abs(dot(n,view));
        // Diffuse light penetrates the water. Soften the shadow of the
        // surrounding rock over a wider area than on the dry stone itself.
        for(int i=0;i<6;i++){
          float a=float(i)*2.4;
          vec2 d=vec2(cos(a),sin(a))*(.115+.089*float(i));
          sun+=texture(shade,vec3((st+d)/vec2(140.,72.)+.5,.5-pos.y*.019-.0021));
        }
        sun/=7.;
        float entrained=smoothstep(-.19,.59,phase);
        float foam=smoothstep(-.45,.47,wave.r+.56*wave.g+.51*fine.g+.43*caustic.r+entrained*.17);
        float gleam=smoothstep(.27,.54,fine.g+.49*caustic.b);
        float spray=smoothstep(-.16,.41,bubbles.g+.52*bubbles.r+fine.g*.41);
        float lift=clamp(.057+.137*entrained+.634*foam+.216*gleam+.26*spray*entrained,0.,1.08);
        float thread=pow(max(0.,1.-abs(caustic.r+.53*fine.g)),11.);
        lift+=.18*thread;
        vec3 clear=vec3(.027,.237,.274)*(.52+day*.48);
        color=mix(clear,white,lift)*(.56+.302*front+.125*sun+.144*caustic.g);
        color+=sky*(1.-front)*.164;
      }else{
        vec2 flow=vec2(pos.x+.113*sin(pos.z*2.1+pos.x),pos.z-.962*time);
        vec3 swell=ripple(flow*vec2(.105,.072));
        vec3 wave=ripple(flow*vec2(.231,.141)+swell.rg*.096+vec2(0.,-.067*time));
        vec3 fine=ripple(flow*.33+vec2(.06*time,.025*time)+wave.rg*.036);
        vec3 n=normalize(N+vec3(wave.g,.01,swell.g+.38*fine.r)*.93);
        float shine=pow(max(0.,dot(reflect(normalize(vec3(.89,-1.,-.4)),n),view)),19.);
        float fresnel=pow(1.-max(0.,dot(view,n)),3.);
        vec3 deep=mix(vec3(.022,.122,.147),vec3(.081,.356,.353),clamp(.56+swell.r+.82*wave.r,0.,1.));
        color=deep*(.55+day*.53)*(.77+.23*sun);
        color+=sky*(.058+.423*fresnel+.18*wave.g)+white*(.74*shine*sun+.047*fine.g);
        // Whorls of aerated water disperse downstream of the plunge pool.
        float radius=length((pos.xz-vec2(.28,-10.47))*vec2(.459,.519));
        float churn=1.-smoothstep(.64,2.21,radius+wave.r*.694+swell.g*.382);
        float lace=1.-smoothstep(.014,.141,abs(swell.r+.56*wave.r+.13*fine.g));
        float froth=clamp(churn*(.87+.39*lace)+.14*wave.g,0.,1.);
        if(pos.y>4.)froth=smoothstep(-15.97,-13.18,pos.z);
        if(kind==16)froth=1.;
        float eddy=smoothstep(.14,.45,swell.r+wave.g+.43*fine.g+.41*churn);
        float mist=clamp(froth*(.315+.73*eddy+.4*lace)+.08*eddy,0.,1.);
        if(kind==16)mist=clamp(.853+.31*wave.g+.41*fine.g,.46,1.);
        color=mix(color,white*(.863+.15*sun+.126*fine.r),mist);
      }
      float haze=smoothstep(-4.,max(21.,span*.56),-dot(eye,pos-center));
      color=mix(color,sky*.79,.53*haze+.042);
      vec2 edge=gl_FragCoord.xy*pixel-.5;
      color*=1.-smoothstep(.07,.52,dot(edge,edge))*.39;
      outColor=vec4(color,1.);
    }`;
  const fragment=`
    precision highp float;
    precision highp sampler2DShadow;
    precision highp int;
    in vec3 pos,N,albedo,radiance;
    in float depth;
    flat in int kind;
    uniform vec3 eye,cameraPosition;
    uniform float time,season,day,dusk,wet,snow,flash,overcast,span;
    uniform sampler2D grain;
    uniform highp sampler2DArray materials;
    uniform sampler2DShadow shade;
    out vec4 outColor;
    vec3 noise3(vec2 p){return texture(grain,p).rgb-.5;}
    vec3 photo(vec2 p,float tile){return texture(materials,vec3(p,tile)).rgb;}
    void main(){
      vec3 a=albedo;
      #ifdef PARTICLES
        // Integrate density through a world-space shell. The radial normal
        // falls to zero at its silhouette, including off the optical axis.
        float d=max(0.,dot(normalize(N),normalize(cameraPosition-pos)));
        float fog=kind==12?.42:kind==14?.77:kind==24?.174:.22;
        float density=d*d*d;
        if(kind==13||kind==24)density*=.83+noise3(pos.xy*.31+pos.z*.07-time*.029).r*.69;
        outColor=vec4(a,density*fog);
        return;
      #endif
      if(kind==9||kind==10){outColor=vec4(a*(kind==9?1.:1.15),1.);return;}
      vec3 n=normalize(N);
      vec3 sun=normalize(vec3(-.89,1.,.40));
      vec2 st=pos.xz+pos.y*vec2(.89,-.40);
      float bias=.0014+.0018*(1.-abs(dot(n,sun)));
      vec3 shadowPos=vec3(st/vec2(140.,72.)+.5,.5-pos.y*.019-bias);
      float sh=0.;
      for(int i=0;i<6;i++){
        float a=float(i)*2.4;
        vec3 d=vec3(cos(a),2.*sin(a),0.)*.00015*sqrt(float(i));
        sh+=texture(shade,shadowPos+d)/6.;
      }
      vec2 uv=abs(n.y)>.61?pos.xz:abs(n.z)>abs(n.x)?pos.xy:pos.zy;
      float spec=0.;
      bool foliage=kind==7||(kind>=17&&kind<=19);
      if(foliage){
        // Thin leaves transmit light as well as reflecting it.
        float leafUp=clamp(n.y*.5+.5,0.,1.);
        a*=.835+.26*leafUp;
        sh=.18+.82*sh;
        n=normalize(n+vec3(0.,.72,.0));
      }
      {
        vec3 broad=noise3(uv*.047);
        vec3 fine=noise3(uv*.51+broad.xx*.025);
        if(kind==1){
          vec2 xy=pos.xz;
          float lane=abs(xy.y-sin(.21*xy.x)*min(1.,abs(xy.x)/19.)*.94-sin(xy.x*.55)*.15);
          float ruts=1.-smoothstep(.04,.24,abs(lane-.75+broad.g*.21));
          float grit=broad.g*.23+fine.g*.45+fine.r*.34;
          float path=smoothstep(.06,.83,max(1.36-lane*.685,a.r)+grit);
          vec3 sod=photo(xy*.23,0.);
          vec3 stone=photo(xy*.27,1.);
          float paving=smoothstep(.06,.74,.86+grit-abs(lane)*.43+broad.r*1.8);
          vec3 cobble=photo(xy*.32+broad.gb*.022,8.);
          stone=mix(stone,cobble*vec3(.883,.929,1.05),paving);
          float cobbleHeight=(cobble.r+cobble.g)*paving;
          n=normalize(n+vec3(dFdx(cobbleHeight),0.,dFdy(cobbleHeight))*.51);
          vec3 grass=sod*vec3(.63,.89,.67)*(.93+broad.g*.32+fine.r*.22);
          grass=mix(grass,photo(xy*.24,6.)*vec3(1.,.97,.78),smoothstep(.05,.38,broad.b));
          float meadow=smoothstep(.12,.83,abs(sin(pos.y*.83))+.33*broad.r);
          grass*=mix(vec3(.93,1.,.83),vec3(.68,.69,.71),meadow);
          if(season==2.)grass*=vec3(1.0,.75,.48);
          a=mix(grass,stone*vec3(1.19,1.16,1.15)*(.93+.18*grit-.24*ruts),path);
          float s=smoothstep(.025,.72,(1.-path*(.627+.21*ruts))*snow+snow*(fine.r*.49+broad.b*.41));
          if(snow>0.)a=mix(a,photo(xy*.14,5.)*vec3(.77,.84,.855),s);
          n=normalize(n+vec3(fine.r,.0,fine.g)*.28);
        }else{
          if(kind==2){
            vec3 weights=pow(abs(n),vec3(2.));
            weights/=max(.001,dot(weights,vec3(1.)));
            vec3 g=photo(pos.zy*.36,2.)*weights.x+photo(pos.xz*.36,2.)*weights.y+photo(pos.xy*.36,2.)*weights.z;
            a=mix(g*(a*1.31),a,.14)*(.9+.31*fine.g);
            float wetBank=(1.-smoothstep(4.,8.,abs(pos.x-.41)))*(1.-smoothstep(2.6,5.,abs(pos.z+12.)));
            float moss=smoothstep(.15,.66,broad.r+.56*broad.g+.34*fine.r+.34*n.y);
            a=mix(a,photo(pos.xz*.57+pos.y*.174,0.)*vec3(.442,.643,.363),wetBank*moss*.83);
            n=normalize(n+fine*.42);
          }else if(kind==15){
            a*=photo(uv*vec2(.24,.281),4.)*2.06;
          }else if(kind==20){
            a=photo(uv*vec2(.278,.35),7.)*a*1.94;
          }else if(kind==21||kind==22||kind==23){
            float tile=float(kind-12);
            a*=photo(uv*(kind==21?.393:.251),tile)*(kind==22?1.782:2.39);
          }else if(kind==3){
            vec3 timber=photo(vec2(uv.y,uv.x)*.41,3.);
            a*=timber*2.28;
          }else if(kind==4||kind==7){
            a*=.78+broad.b*.32+fine.g*.5;
            n.y=max(n.y,.26);
          }else if(!foliage)a*=1.+fine.b*.24;
          if(snow>.0&&kind!=8&&kind!=0){
            float cover=kind==7?.34:kind==4?.54:kind==3?.44*max(0.,n.y):kind==17?.11+.64*max(0.,n.y):kind==18?.26:kind==15?.447:kind==2?.64*max(0.,n.y):max(0.,n.y);
            float s=smoothstep(.21,.83,cover*snow*1.17+fine.r*.48+broad.g*.48);
            a=mix(a,photo(uv*.235,5.)*vec3(.85,.885,.93),s);
          }
        }
        if(wet>.0&&kind!=8)spec=wet*.47*pow(max(0.,dot(reflect(-sun,n),eye)),12.);
      }
      float direct=(foliage?.23+.74*max(0.,dot(n,sun)):max(0.,dot(n,sun)))*sh;
      float hemi=.79+.21*n.y;
      vec3 fill=mix(vec3(.115,.182,.324),vec3(.335,.431,.553),day)*hemi;
      vec3 key=mix(vec3(.229,.504,.688),vec3(1.23,1.10,.832),day);
      key=mix(key,vec3(1.18,.63,.281),dusk*.96);
      vec3 c=a*(fill+key*(direct*.967+.034)*(1.-overcast*.65));
      // Retain surface grain in the overlapping circles of lamplight.
      c+=a*(1.-exp(-radiance*1.7))*1.41;
      c+=key*spec*sh;
      c+=(1.-exp(-radiance*1.5))*vec3(.16,.107,.052);
      if(kind==8){
        float firelight=.875+.09*sin(4.3*pos.y)+.15*noise3(pos.xy*.321).r;
        c=mix(a*(fill+vec3(.09)),(vec3(1.,.589,.152)+a*.42)*firelight,.66+.34*(1.-day));
      }
      float haze=smoothstep(-5.,max(21.,span*.56),-depth)*.669;
      haze+=.027+.041*(1.-day);
      vec3 air=mix(vec3(.092,.174,.291),vec3(.476,.603,.717),day);
      haze+=smoothstep(.08,.695,-depth/span)*.48;
      c=mix(c,air,min(.94,haze));
      // Integrate thin shafts of light from the sun map along the view ray.
      float ray=0.;
      vec3 march=vec3((eye.xz+vec2(.89,-.40)*eye.y)/vec2(140.,72.),-eye.y*.019);
      float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
      for(int i=0;i<9;i++){
        float d=(float(i)+jitter)*1.12;
        ray+=texture(shade,shadowPos+march*d)*clamp(1.-(pos.y+d*eye.y)*.109,0.,1.);
      }
      c+=mix(vec3(.049,.185,.252),vec3(1.,.784,.49),day)*ray*(.008+.014*dusk);
      c+=flash*vec3(.41,.52,.64);
      c=mix(c,vec3(dot(c,vec3(.28,.54,.18))),.102);
      c+=vec3(.007,.03,.041)*(1.-smoothstep(.04,.41,c.g));
      c=clamp((c-.29)*1.047+.29,0.,1.6);
      c-=max(c-.72,0.)*.54;
      outColor=vec4(c,1.);
    }`;
  function detail(){
    // Three seamless noise octaves. Mipmaps keep roof and ground grain
    // stable at the survey camera's distance.
    const data=new Uint8Array(256*256*4),rng=GlenMesh.random(9762);
    for(let k=0;k<3;k++){
      const n=[16,64,256][k],v=Float32Array.from({length:n*n},rng);
      const read=(x,y)=>v[(x%n)+(y%n)*n];
      for(let j=0;j<256;j++)for(let i=0;i<256;i++){
        const u=i*n/256,w=j*n/256,x=u|0,y=w|0,s=u-x,t=w-y;
        data[(j*256+i)*4+k]=255*((1-t)*((1-s)*read(x,y)+s*read(x+1,y))+t*((1-s)*read(x,y+1)+s*read(x+1,y+1)));
      }
    }
    const t=new THREE.DataTexture(data,256,256);
    return repeat(t);
  }
  function repeat(t){
    t.wrapS=t.wrapT=THREE.RepeatWrapping;
    t.magFilter=THREE.LinearFilter;t.minFilter=THREE.LinearMipmapLinearFilter;
    t.generateMipmaps=true;t.needsUpdate=true;
    return t;
  }
  // One small mipmapped array keeps each scanned material independently
  // tileable. The atlas holds surface colors only.
  function materials(image){
    const s=512,paper=document.createElement('canvas');
    paper.width=paper.height=s;
    const ctx=paper.getContext('2d',{willReadFrequently:true}),data=new Uint8Array(12*s*s*4);
    for(let i=0;i<12;i++){
      ctx.clearRect(0,0,s,s);
      ctx.drawImage(image,(i%4)*s,Math.floor(i/4)*s,s,s,0,0,s,s);
      data.set(ctx.getImageData(0,0,s,s).data,i*s*s*4);
    }
    return repeat(new THREE.DataArrayTexture(data,s,s,12));
  }
  // Convert perspective depth back to metres before comparing occlusion.
  // Sampling both sides keeps a continuous slope from darkening itself.
  const finish=`
    precision highp float;
    in vec2 st;
    uniform sampler2D frame,zbuffer;
    uniform vec2 pixel;
    uniform float radius,day,season;
    out vec4 result;
    float distanceAt(vec2 uv){return 150./(300.-299.5*texture(zbuffer,uv).r);}
    void main(){
      vec3 c=texture(frame,st).rgb;
      float z=distanceAt(st);
      float ao=0.;
      vec3 bloom=vec3(0.);
      vec2 arc=vec2(.78,.626);
      for(int i=0;i<10;i++){
        float f=(float(i)+1.)*.1;
        vec2 v=arc*pixel*max(1.7,radius*f*f);
        vec2 d=z-vec2(distanceAt(st+v),distanceAt(st-v));
        float range=1.-smoothstep(1.67,4.95,max(abs(d.x),abs(d.y)));
        ao+=clamp((d.x+d.y-.025)/(f*.72+.088),0.,1.)*range;
        bloom+=max(texture(frame,st+v).rgb-.71,vec3(0.));
        arc=mat2(.408,-.913,.913,.408)*arc;
      }
      c*=1.-min(.61,ao*.074);
      c+=bloom*.142;
      vec2 dx=vec2(pixel.x,0.),dy=vec2(0.,pixel.y);
      vec3 nearColor=(texture(frame,st+dx).rgb+texture(frame,st-dx).rgb+
        texture(frame,st+dy).rgb+texture(frame,st-dy).rgb)*.25;
      c=mix(c,nearColor,clamp(length(c-nearColor)*.43,.061,.285));
      c*=.968+.084*smoothstep(.12,.86,c.g);
      c+=vec3(.011,.014,.022)*(1.-c.g);
      vec2 edge=st-.5;
      c*=1.-smoothstep(.07,.52,dot(edge,edge))*.39;
      result=vec4(c,1.);
    }`;
  // The same vertices occur in adjoining rings of water. Reuse the
  // shader result across triangles while keeping distinct hard normals.
  function indexed(m){
    const ids=new Map(),data=new Float32Array(m.length),index=[];
    let length=0;
    for(let i=0;i<m.length;i+=8){
      const v=m.data.subarray(i,i+8),key=v.join();
      let id=ids.get(key);
      if(id===undefined){
        id=length/8;ids.set(key,id);
        data.set(v,length);length+=8;
      }
      index.push(id);
    }
    const g=geometry({data,length},false);
    g.setIndex(index);
    g.setDrawRange(0,index.length);
    return g;
  }
  function geometry(m,dynamic){
    const g=new THREE.BufferGeometry();
    const b=new THREE.InterleavedBuffer(dynamic?m.data:m.data.slice(0,m.length),8);
    if(dynamic)b.setUsage(THREE.DynamicDrawUsage);
    for(const [name,size,offset] of [['position',3,0],['normal',3,3],['material',2,6]])
      g.setAttribute(name,new THREE.InterleavedBufferAttribute(b,size,offset));
    g.setDrawRange(0,m.length/8);
    return g;
  }
  // Lantern positions and reach depend on the staged village and sky.
  // Evaluate the static vertices once per change, not once per camera frame.
  function bakeLamps(g,lights){
    const instances=g.attributes.stem?.data;
    const vertices=(instances||g.attributes.position.data).array;
    const a=instances||g.attributes.lampEnergy.data;
    const stride=instances?11:8,step=instances?11:1,offset=instances?10:0;
    if(!g.boundingSphere)g.computeBoundingSphere();
    const {center,radius}=g.boundingSphere;
    const local=lights.filter(([x,y,z,r])=>
      (center.x-x)**2+(center.y-y)**2+(center.z-z)**2<(radius+Math.sqrt(r))**2);
    for(let k=offset;k<a.array.length;k+=step)a.array[k]=0;
    for(const [x,y,z,r] of local){
      for(let i=0,k=offset;i<vertices.length;i+=stride,k+=step){
        const u=x-vertices[i],v=y-vertices[i+1],w=z-vertices[i+2],d=u*u+v*v+w*w;
        if(d<r)a.array[k]+=(1-d/r)**2;
      }
    }
    a.needsUpdate=true;
  }
  function create(canvas,image){
    const renderer=new THREE.WebGLRenderer({canvas,powerPreference:'high-performance',antialias:false,alpha:false});
    const scene=new THREE.Scene(),motion=new THREE.Scene();
    const camera=new THREE.PerspectiveCamera(30,1,.5,300);
    const sunScene=new THREE.Scene(),screen=new THREE.Scene();
    const makeTarget=(w,h)=>new THREE.WebGLRenderTarget(w,h,{depthTexture:new THREE.DepthTexture(w,h)});
    const size=Math.min(4096,renderer.capabilities.maxTextureSize);
    const sun=makeTarget(size,size/2),target=makeTarget(1,1);
    const beauty=new THREE.WebGLRenderTarget(1,1,{depthBuffer:false});
    sun.depthTexture.minFilter=sun.depthTexture.magFilter=THREE.LinearFilter;
    sun.depthTexture.compareFunction=THREE.LessEqualCompare;
    const uniforms={
      grain:{value:detail()},shade:{value:sun.depthTexture},materials:{value:materials(image)},
      beauty:{value:beauty.texture},frame:{value:target.texture},zbuffer:{value:target.depthTexture},
      lights:{value:new Float32Array(32*4)},pixel:{value:new THREE.Vector2()}
    };
    for(const k of 'time day dusk wet snow flash overcast span radius count season'.split(' '))uniforms[k]={value:0};
    for(const k of ['center','eye'])uniforms[k]={value:new THREE.Vector3()};
    const shader=(v,f,opts={})=>new THREE.RawShaderMaterial({
      uniforms,glslVersion:THREE.GLSL3,vertexShader:v,fragmentShader:f,side:THREE.DoubleSide,...opts
    });
    const baked=shader(vertex,fragment,{defines:{STATIC_LIGHTS:1}});
    const water=shader(waterVertex,waterFragment,{side:THREE.FrontSide});
    const lit=shader(vertex,fragment);
    const soft=shader(vertex,fragment,{
      defines:{PARTICLES:1},side:THREE.FrontSide,transparent:true,depthWrite:false
    });
    const shadowMat=shader(shadow,shadowFrag);
    const living=shader(vertex,fragment,{defines:{BOTANY:1},side:THREE.FrontSide});
    const plantShadow=shader(shadow,shadowFrag,{defines:{BOTANY:1}});
    const quad=`precision highp float;
      in vec3 position;
      out vec2 st;
      void main(){st=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}`;
    const post=shader(quad,finish,{depthTest:false,depthWrite:false});
    // Cache static color and depth. The water, moving sails and drifting
    // smoke can still pass behind the trees without relighting the valley.
    const copy=shader(quad,`precision highp float;
      in vec2 st;
      uniform sampler2D beauty,zbuffer;
      out vec4 result;
      void main(){
        result=texture(beauty,st);
        gl_FragDepth=texture(zbuffer,st).r;
      }`);
    const plane=new THREE.Mesh(new THREE.PlaneGeometry(2,2),post);
    plane.frustumCulled=false;screen.add(plane);
    const groups=new Map(),groves=[];
    let invalidate=true,lastView='',lastLight='';
    // Bin large batches once, so Three's view-frustum test can skip the
    // woods outside the lens. The cached shadow still sees every cell.
    function tiles(id,m){
      for(const [name,records] of m.instances)plants(name,records);
      const cells=new Map(),data=m.data;
      const key=i=>Math.floor(data[i]/11)+64*Math.floor(data[i+2]/11);
      for(let i=0;i<m.length;i+=24){
        const k=key(i);
        let cell=cells.get(k);
        if(!cell){cell={length:0};cells.set(k,cell)}
        cell.length+=24;
      }
      for(const cell of cells.values()){cell.data=new Float32Array(cell.length);cell.length=0}
      for(let i=0;i<m.length;i+=24){
        const cell=cells.get(key(i));
        cell.data.set(data.subarray(i,i+24),cell.length);cell.length+=24;
      }
      for(const [k,cell] of cells)upload(id+k,cell);
    }
    // Thousands of stems share a model. Each patch has one transform
    // buffer for both levels of detail and one matching shadow caster.
    function plants(name,records){
      const cells=new Map(),stride=11;
      for(let i=0;i<records.length;i+=stride){
        const key=Math.floor(records[i]/12)+64*Math.floor(records[i+2]/12);
        let cell=cells.get(key);
        if(!cell){cell=[];cells.set(key,cell)}
        for(let j=0;j<stride;j++)cell.push(records[i+j]);
      }
      const template=fine=>geometry(GlenPlants.model(name,fine),false).attributes;
      const full=template(true),simple=template(false);
      for(const cell of cells.values()){
        const data=new THREE.InstancedInterleavedBuffer(new Float32Array(cell),stride);
        const count=cell.length/stride;
        const center=new THREE.Vector3();
        for(let j=0;j<cell.length;j+=stride){
          center.x+=cell[j];center.y+=cell[j+1];center.z+=cell[j+2];
        }
        center.multiplyScalar(1/count);
        let radius=0;
        for(let j=0;j<cell.length;j+=stride){
          const r=Math.hypot(cell[j]-center.x,cell[j+1]-center.y,cell[j+2]-center.z);
          const extent=Math.hypot(cell[j+3],cell[j+4],cell[j+5])+2*Math.hypot(cell[j+6],cell[j+7],cell[j+8]);
          radius=Math.max(radius,r+extent);
        }
        function batch(attrs){
          const g=new THREE.InstancedBufferGeometry();
          for(const key in attrs)g.setAttribute(key,attrs[key]);
          for(const [id,n,k] of [['stem',3,0],['axis',3,3],['across',3,6],['pigment',2,9]])
            g.setAttribute(id,new THREE.InterleavedBufferAttribute(data,n,k));
          g.boundingSphere=new THREE.Sphere(center,radius);
          g.instanceCount=count;
          return g;
        }
        const fine=batch(full),far=batch(simple);
        const mesh=new THREE.Mesh(fine,living),caster=new THREE.Mesh(far,plantShadow);
        caster.frustumCulled=false;
        scene.add(mesh);sunScene.add(caster);
        groves.push({center,mesh,fine,far,name});
      }
    }
    function clouds(id,records,sides){
      let group=groups.get(id);
      if(!group||group.buffer.array.length<records.length){
        if(group){motion.remove(group.mesh);group.mesh.geometry.dispose()}
        const sphere=new THREE.SphereGeometry(1,sides,sides===8?5:3);
        const g=new THREE.InstancedBufferGeometry();
        g.setIndex(sphere.index);
        for(const a of ['position','normal'])g.setAttribute(a,sphere.attributes[a]);
        const buffer=new THREE.InstancedInterleavedBuffer(new Float32Array(records.length+6*128),6);
        buffer.setUsage(THREE.DynamicDrawUsage);
        g.setAttribute('cloud',new THREE.InterleavedBufferAttribute(buffer,4,0));
        g.setAttribute('material',new THREE.InterleavedBufferAttribute(buffer,2,4));
        const mesh=new THREE.Mesh(g,soft);
        mesh.frustumCulled=false;
        group={mesh,buffer};
        groups.set(id,group);motion.add(mesh);
      }
      const {buffer,mesh}=group;
      mesh.geometry.instanceCount=records.length/6;
      buffer.array.set(records);buffer.needsUpdate=true;
    }
    function atmosphere(m){
      clouds('mist',m.large,8);
      clouds('drops',m.small,4);
    }
    function upload(id,m,dynamic=false,cast=true){
      if(!dynamic)lastView='';
      const g=groups.get(id);
      if(g&&dynamic&&g.mesh.geometry.attributes.position.data.array===m.data){
        const b=g.mesh.geometry.attributes.position.data;
        b.clearUpdateRanges();b.addUpdateRange(0,m.length);b.needsUpdate=true;
        g.mesh.geometry.setDrawRange(0,m.length/8);
        return;
      }
      if(g){
        g.mesh.removeFromParent();g.mesh.geometry.dispose();
        if(g.caster)sunScene.remove(g.caster);
      }
      const geom=id==='water'?indexed(m):geometry(m,dynamic);
      if(!dynamic){
        const energy=new THREE.InterleavedBuffer(new Float32Array(m.length/8),1);
        geom.setAttribute('lampEnergy',new THREE.InterleavedBufferAttribute(energy,1,0));
        lastLight='';
      }
      const mesh=new THREE.Mesh(geom,id==='water'?water:dynamic?lit:baked);
      mesh.frustumCulled=!dynamic;(dynamic?motion:scene).add(mesh);
      let caster;
      if(cast&&!dynamic){
        caster=new THREE.Mesh(geom,shadowMat);
        caster.frustumCulled=false;sunScene.add(caster);invalidate=true;
      }
      groups.set(id,{mesh,caster});
    }
    function resize(width,height){
      renderer.setSize(width,height,false);
      target.setSize(width,height);beauty.setSize(width,height);lastView='';
      uniforms.pixel.value.set(1/width,1/height);
    }
    function render(cam,env,lights,reduced){
      if(invalidate){
        renderer.setRenderTarget(sun);renderer.render(sunScene,camera);
        invalidate=false;
      }
      const {span,height,center,eye}=cam;
      const distance=Math.max(.89*span,height*1.28);
      camera.aspect=span/height;
      camera.fov=360/Math.PI*Math.atan(.5*height/distance);
      camera.position.fromArray(center).addScaledVector(uniforms.eye.value.fromArray(eye),distance);
      camera.up.fromArray(cam.up);
      camera.lookAt(...center);
      camera.updateProjectionMatrix();camera.updateMatrixWorld();
      uniforms.center.value.fromArray(center);
      uniforms.radius.value=Math.min(50,canvas.width/span*1.02);
      uniforms.span.value=span;
      for(const name in env)uniforms[name].value=env[name];
      const count=Math.min(32,lights.length);
      for(let i=0;i<count;i++)uniforms.lights.value.set(lights[i],i*4);
      uniforms.count.value=count;
      const lightKey=lights.join();
      if(lightKey!==lastLight){
        for(const mesh of scene.children)bakeLamps(mesh.geometry,lights);
        lastLight=lightKey;lastView='';
      }
      const view=[...center,...eye,span,height,env.day,env.dusk,env.snow,env.wet,env.overcast,env.flash,env.season,reduced].join();
      if(view!==lastView){
        for(const grove of groves){
          const d=Math.hypot(grove.center.x-center[0],grove.center.z-center[2]);
          const radius=grove.name==='fir'||grove.name==='twig'?28:18;
          grove.mesh.geometry=!reduced&&d+.21*span<radius?grove.fine:grove.far;
        }
        renderer.setRenderTarget(target);renderer.render(scene,camera);
        plane.material=post;
        renderer.setRenderTarget(beauty);renderer.render(screen,camera);
        lastView=view;
      }
      plane.material=copy;
      renderer.setRenderTarget(null);renderer.render(screen,camera);
      renderer.autoClear=false;
      renderer.render(motion,camera);
      renderer.autoClear=true;
    }
    function reset(){
      for(const g of groups.values())g.mesh.geometry.dispose();
      for(const g of groves){g.fine.dispose();g.far.dispose()}
      groves.length=0;
      groups.clear();scene.clear();motion.clear();sunScene.clear();invalidate=true;lastView='';
    }
    resize(canvas.width,canvas.height);
    return {upload,atmosphere,tiles,render,resize,reset};
  }
  return {create};
})();
