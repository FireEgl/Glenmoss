/* Small immediate-mode mesh builder. The same local frames are used for
   architecture, character joints and tools. The GPU gets a single vertex
   stream per batch, never a draw call per stone, blade of grass or finger. */
const GlenMesh=(()=>{
  const {sin,cos,PI,hypot}=Math,TAU=PI*2;
  const origin=[1,0,0,0,1,0,0,0,1,0,0,0];
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const unit=a=>{const d=hypot(...a)||1;return [a[0]/d,a[1]/d,a[2]/d]};
  const minus=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
  const tint=(c,v)=>Math.min(255,(c>>16)*v)<<16|Math.min(255,(c>>8&255)*v)<<8|Math.min(255,(c&255)*v);
  const random=seed=>()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const circle=[];
  function ring(n){
    return circle[n]??=Array.from({length:n+1},(_,i)=>[cos(i*TAU/n),sin(i*TAU/n)]);
  }
  function transform(m,x,y,z){
    return [m[0]*x+m[3]*y+m[6]*z+m[9],m[1]*x+m[4]*y+m[7]*z+m[10],m[2]*x+m[5]*y+m[8]*z+m[11]];
  }
  const surface={plain:0,soil:1,stone:2,wood:3,leaf:4,water:5,falls:6,grass:7,
    glass:8,light:9,fire:10,shadow:11,halo:12,mist:13,snow:14,roof:15,foam:16,fir:17,leaves:18,fern:19,masonry:20,planks:21,plaster:22,blocks:23,spray:24};
  class Mesh{
    constructor(capacity=8192){
      this.data=new Float32Array(capacity*8);this.reset();
    }
    reset(){this.length=0;this.matrix=origin;this.stack=[];this.instances=new Map()}
    point(...v){return transform(this.matrix,...v)}
    push(x,y,z,yaw=0,pitch=0,roll=0,scale=1){
      const p=this.matrix,m=new Array(12),a=cos(yaw),b=sin(yaw),c=cos(pitch),d=sin(pitch),e=cos(roll),f=sin(roll);
      for(let k=0;k<3;k++){
        const u=p[k]*a-p[k+6]*b,v=p[k]*b+p[k+6]*a,w=p[k+3]*c+v*d;
        m[k]=(u*e+w*f)*scale;m[k+3]=(w*e-u*f)*scale;
        m[k+6]=(v*c-p[k+3]*d)*scale;
        m[k+9]=p[k]*x+p[k+3]*y+p[k+6]*z+p[k+9];
      }
      this.stack.push(p);this.matrix=m;
    }
    pop(){this.matrix=this.stack.pop()}
    vertex(p,n,color,kind){
      let b=this.data,i=this.length;
      if(i+8>b.length){
        this.data=new Float32Array(b.length*2);this.data.set(b);b=this.data;
      }
      const m=this.matrix,x=p[0],y=p[1],z=p[2],u=n[0],v=n[1],w=n[2];
      b[i++]=m[0]*x+m[3]*y+m[6]*z+m[9];b[i++]=m[1]*x+m[4]*y+m[7]*z+m[10];b[i++]=m[2]*x+m[5]*y+m[8]*z+m[11];
      b[i++]=m[0]*u+m[3]*v+m[6]*w;b[i++]=m[1]*u+m[4]*v+m[7]*w;b[i++]=m[2]*u+m[5]*v+m[8]*w;
      b[i++]=color;b[i++]=kind;this.length=i;
    }
    tri(a,b,c,color,k=0,n){
      n??=unit(cross(minus(b,a),minus(c,a)));
      this.vertex(a,n,color,k);this.vertex(b,n,color,k);this.vertex(c,n,color,k);
    }
    quad(a,b,c,d,color,k=0,n){
      n??=unit(cross(minus(b,a),minus(c,a)));
      this.tri(a,b,c,color,k,n);this.tri(a,c,d,color,k,n);
    }
    box(x,y,z,w,h,d,color,k=0){
      const l=x-w*.5,r=x+w*.5,b=y-h*.5,t=y+h*.5,f=z+d*.5,u=z-d*.5;
      const A=[l,b,f],B=[r,b,f],C=[r,t,f],D=[l,t,f],E=[r,b,u],F=[l,b,u],G=[l,t,u],H=[r,t,u];
      this.quad(A,B,C,D,color,k,[0,0,1]);this.quad(E,F,G,H,color,k,[0,0,-1]);
      this.quad(F,A,D,G,color,k,[-1,0,0]);this.quad(B,E,H,C,color,k,[1,0,0]);
      this.quad(D,C,H,G,color,k,[0,1,0]);this.quad(F,E,B,A,color,k,[0,-1,0]);
    }
    // Extrude a polygon in its local XY plane. Used for gable ends,
    // ironwork and the raised brass star sewn to the wool banners.
    prism(a,b,c,thickness,color,k=0){
      const back=p=>[p[0],p[1],p[2]-thickness];
      const sign=Math.sign(thickness);
      this.tri(a,b,c,color,k,[0,0,sign]);this.tri(back(c),back(b),back(a),color,k,[0,0,-sign]);
      for(const [p,q] of [[a,b],[b,c],[c,a]])this.quad(p,back(p),back(q),q,color,k);
    }
    // Slate and timber have a narrow chamfer which catches grazing light.
    beveled(x,y,z,w,h,d,col,k,lip){
      const ring=(level,inset)=>[[-1,-1],[-1,1],[1,1],[1,-1]].map(([i,j])=>
        [x+i*(w*.5-inset),y+level,z+j*(d*.5-inset)]);
      const bottom=ring(-h*.5,0),edge=ring(h*.5-lip,0),top=ring(h*.5,lip);
      this.quad(...top,col,k);
      this.quad(...bottom.slice().reverse(),col,k);
      for(let i=0;i<4;i++){
        const j=(i+1)%4;
        this.quad(bottom[i],bottom[j],edge[j],edge[i],col,k);
        this.quad(edge[i],edge[j],top[j],top[i],tint(col,1.08),k);
      }
    }
    tube(a,b,r,s,color,n=6,k=0,caps=true){
      const v=unit(minus(b,a)),u=unit(cross(v,Math.abs(v[1])>.96?[0,0,1]:[0,1,0])),w=cross(v,u);
      let last,top;
      for(const [x,y] of ring(n)){
        const dx=x*u[0]+y*w[0],dy=x*u[1]+y*w[1],dz=x*u[2]+y*w[2];
        const p=[a[0]+dx*r,a[1]+dy*r,a[2]+dz*r],q=[b[0]+dx*s,b[1]+dy*s,b[2]+dz*s];
        if(last){
          if(s)this.quad(last,p,q,top,color,k);
          else this.tri(last,p,b,color,k);
          if(caps){
            this.tri(a,p,last,color,k,[-v[0],-v[1],-v[2]]);
            if(s)this.tri(b,top,q,color,k,v);
          }
        }
        last=p;top=q;
      }
    }
    // Blend the face normal toward a rounded stone at the larger scale.
    // The underlying mesh stays irregular, without the sharp lighting seams.
    stoneFace(a,b,c,x,y,z,w,h,d,color){
      const normal=unit(cross(minus(b,a),minus(c,a)));
      for(const p of [a,b,c]){
        const radial=unit([(p[0]-x)/w**2,(p[1]-y)/h**2,(p[2]-z)/d**2]);
        this.vertex(p,radial.map((v,i)=>v*.72+normal[i]*.28),color,surface.stone);
      }
    }
    orb(x,y,z,w,h,d,color,n=6,k=0,rough=0){
      const rows=Math.max(3,Math.floor(n*.65)),r=ring(n);
      let prev;
      for(let j=0;j<=rows;j++){
        const a=j*PI/rows,t=cos(a),s=sin(a),next=[];
        for(let i=0;i<n;i++){
          const q=1+rough*sin(x*23+j*62+i*17.35+z*43);
          next.push([x+w*s*r[i][0]*q,y+h*t*(j&&j<rows?q:1),z+d*s*r[i][1]*q]);
        }
        if(j)for(let i=0;i<n;i++){
          const l=(i+1)%n;
          if(k===surface.stone&&n>=8){
            if(j>1)this.stoneFace(prev[i],prev[l],next[i],x,y,z,w,h,d,color);
            if(j<rows)this.stoneFace(next[i],prev[l],next[l],x,y,z,w,h,d,color);
            continue;
          }
          if(j>1)this.tri(prev[i],prev[l],next[i],color,k);
          if(j<rows)this.tri(next[i],prev[l],next[l],color,k);
        }
        prev=next;
      }
    }
    // Fit a solid plant model between two points in the current frame.
    // A record holds origin, axis, half-width vector, tint and lamp energy.
    plant(model,base,tip,width,color,twist=0){
      const p=this.point(...base),axis=minus(this.point(...tip),p);
      const dir=unit(axis),x=unit(cross(dir,Math.abs(dir[1])>.96?[0,0,1]:[0,1,0]));
      const z=cross(x,dir);
      const side=x.map((v,i)=>width*(v*cos(twist)+z[i]*sin(twist)));
      let records=this.instances.get(model);
      if(!records){records=[];this.instances.set(model,records)}
      records.push(...p,...axis,...side,color,0);
    }
  }
  // Only the transform, color and density type change from frame to frame.
  // Each batch shares a closed sphere, with fewer sides for tiny droplets.
  class Atmosphere{
    constructor(){this.large=[];this.small=[]}
    reset(){this.large.length=this.small.length=0}
    puff(x,y,z,r,color,kind){
      if(r>0)(r>.15?this.large:this.small).push(x,y,z,r,color,kind);
    }
  }
  return {Mesh,Atmosphere,tint,random,surface,TAU,unit,cross,minus};
})();
if(typeof module!=='undefined')module.exports=GlenMesh;
