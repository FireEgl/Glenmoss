// A viewer preference. The final slider stop follows every browser frame.
const GlenmossFrames=(()=>{
  const rates=[15,20,24,30,40,45,48,50,60,72,75,90,100,120,144,165,180,200,240,0];
  function pace(limit){
    if(limit===0)return ()=>true;
    const interval=1000/limit;
    let next=-Infinity;
    return now=>{
      // Keep the fractional deadline across uneven refresh intervals. Allow
      // for rounded browser timestamps and discard missed frames after stalls.
      if(now<next-.7)return false;
      next=(now-next>=interval?now:next)+interval;
      return true;
    };
  }
  return {rates,pace};
})();
if(typeof module!=='undefined')module.exports=GlenmossFrames;
