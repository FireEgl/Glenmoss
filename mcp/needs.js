'use strict';
const {step,restLoss,hungerGain,unassistedRest}=require('../src/work');

// Like duty estimates, report real seconds at the selected speed, excluding
// pauses. Only a simulation tick can cause collapse. Ignore floating-point
// residue at the threshold just as hungerAfter does, then keep the last tick
// visible even at 10x (0.01 real seconds).
function needs(w,a){
  function seconds(remaining,perTick){
    const ticks=Math.max(0,Math.ceil((remaining-1e-9)/perTick));
    return Math.round(ticks*step*100/w.speed)/100;
  }
  return {
    secondsUntilExhaustion:seconds(unassistedRest(a),restLoss),
    secondsUntilStarvation:seconds(100-a.hunger,hungerGain)
  };
}
module.exports=needs;
