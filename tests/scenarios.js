'use strict';
const {creature}=require('../src/core');

// Populate a valley that has already had its first night. A full herd
// also keeps animal arrivals from consuming a controlled monster roll.
function addNightGame(w){
  creature(w,'Deer',-281);
  creature(w,'Deer',428);
  creature(w,'Boar',514);
}

// Start at the weather roll itself so changing the founding population
// does not change the direction of a warning or the timing of a strike.
const weatherSeeds={eastbound:1882129134,westbound:1780406216,roofStrike:1365351633,embers:1};
module.exports={addNightGame,weatherSeeds};
