// Run from the repository root after npm run build. No server or saved world required.
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { firefox } from 'playwright';
import sim from '../../src/world.js';
import frames from '../../src/frames.js';

const {values}=parseArgs({options:{
  seconds:{type:'string',default:'3'},limit:{type:'string',default:'0'}
}});
const seconds=Number(values.seconds),fpsLimit=Number(values.limit);
if(!Number.isInteger(seconds)||seconds<1||seconds>60)throw Error('Use 1 to 60 seconds per scene');
if(!frames.rates.includes(fpsLimit))throw Error('Supported limits in FPS are '+frames.rates.join(', '));
const url=pathToFileURL(resolve('Glenmoss.html')).href;
const viewport={width:1280,height:720};
const scenarios=[
  ['Village',12,'Clear',1,false],
  ['Roaming',12,'Clear',1,true],
  ['Night storm',0,'Storm',1,false],
  ['Fit',12,'Clear',0,false],
  ['Fit with night snow',0,'Snow',0,false]
];
// Only this disposable browser profile requests frames faster than the display.
const browser=await firefox.launch({headless:true,firefoxUserPrefs:{
  'layout.frame_rate':0,'privacy.reduceTimerPrecision':false
}});
try{
  console.log('Headless Firefox '+browser.version()+' · 1280×720 · '+seconds+' s per scene · '+
    (fpsLimit?fpsLimit+' FPS limit':'uncapped')+' · counts canvas draws, independent of physical refresh');
  const results=[];
  for(const [scene,hour,weather,zoom,roam] of scenarios){
    const w=sim.create(888);
    w.tick=200;
    sim.setTimeLock(w,true);
    w.timeLock.seconds=hour*3600;
    w.weather=weather;
    w.forecast=w.nextAttack=1e5;
    if(weather==='Snow')w.snow=1;
    for(const house of w.houses)house.build=10;
    const page=await browser.newPage({viewport,offline:true});
    const errors=[];
    page.on('pageerror',error=>errors.push(error));
    await page.addInitScript(({world,settings})=>{
      localStorage.setItem('glenmoss.world',JSON.stringify(world));
      localStorage.setItem('glenmoss.settings',JSON.stringify(settings));
    },{world:w,settings:{fpsLimit,zoom,roam}});
    await page.goto(url);
    await page.waitForTimeout(700);
    const sample=await page.evaluate(async ms=>{
      const render=Paint.render;
      let draws=0,work=0,first,last;
      Paint.render=(canvas,world,...args)=>{
        first??=world.tick;last=world.tick;
        const start=performance.now();
        render(canvas,world,...args);
        work+=performance.now()-start;
        draws++;
      };
      const start=performance.now();
      await new Promise(resolve=>setTimeout(resolve,ms));
      const elapsed=(performance.now()-start)/1000;
      if(!draws||last===first)throw Error('The viewer did not advance');
      return {fps:Math.round(draws/elapsed),renderMs:+(work/draws).toFixed(2),
        ticksPerSecond:+((last-first)/elapsed).toFixed(1)};
    },seconds*1000);
    if(errors.length)throw errors[0];
    results.push({scene,...sample});
    await page.close();
  }
  console.table(results);
}finally{
  await browser.close();
}
