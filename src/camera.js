// Exact critically damped motion towards the current subject. Limit how far
// ahead the spring pulls so a long trip never starts with a sudden rush.
function glideCamera(x,velocity,target,width,dt,urgent=false){
  const speed=width*(urgent?.5:.19),rate=urgent?3:2;
  const reach=2*speed/rate;
  const offset=Math.max(-reach,Math.min(reach,x-target));
  // After a stalled frame or a sleeping tab, continue from the visible spot.
  const elapsed=Math.min(dt,1/15),decay=Math.exp(-rate*elapsed);
  const change=(velocity+rate*offset)*elapsed;
  const next=x-offset+(offset+change)*decay;
  const v=(velocity-rate*change)*decay;
  if(Math.abs(next-target)<.02&&Math.abs(v)<.05)return {x:target,velocity:0};
  return {x:next,velocity:v};
}
if(typeof module!=='undefined')module.exports=glideCamera;
