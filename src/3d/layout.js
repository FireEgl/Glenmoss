/* The study uses a disposable world. Never migrate or tick a saved valley
   while the placement of its buildings and garden is under review. */
const GlenLayout=(()=>{
  const seasons=['Spring','Summer','Autumn','Winter'];
  const sites=[
    // metres east, downstream, orientation in radians, construction stage
    [-13.38,-5.18,.23,10],[11.48,5.87,.65,10],[-16.5,5.2,2.13,10],
    [10.28,-7.23,-.29,10],[-34,-4.8,.16,10],[32,5,.49,10]
  ];
  function village(season){
    const w=Glenmoss.create(34);
    w.houses.forEach((house,i)=>{
      const [x,z,angle,build]=sites[i];
      Object.assign(house,{x:x*10,z,angle,build});
    });
    w.trees.find(t=>t.x===-56).x=-78;
    w.crops.forEach((c,i)=>{
      c.row=Math.floor(i/4);
      c.x=-98+17*(i%4)-c.row;
      c.growth=season==='Winter'?0:season==='Spring'?.28+.15*c.growth:Math.min(1,c.growth+.25);
    });
    return w;
  }
  const views={
    village:{x:-2.4,z:-.79,y:1.69,yaw:.468,pitch:.666,span:39},
    valley:{x:0,z:0,y:1.12,yaw:.5,pitch:.714,span:56},
    garden:{x:-6.8,z:5,y:.65,yaw:.18,pitch:.939,span:22.8},
    cottages:{x:-12.4,z:-3.54,y:3.31,yaw:.508,pitch:.411,span:21.5},
    falls:{x:.72,z:-11,y:2.08,yaw:.27,pitch:.416,span:15.5},
    mill:{x:16,z:-4.5,y:3.54,yaw:-.42,pitch:.52,span:33.5}
  };
  function camera(p,aspect){
    const {sin,cos}=Math,s=sin(p.yaw),c=cos(p.yaw),t=sin(p.pitch),u=cos(p.pitch);
    const span=p.span*Math.min(1,aspect/1.05);
    return {center:[p.x,p.y,p.z],span,height:span/aspect,
      right:[c,0,-s],up:[-s*t,u,-c*t],eye:[s*u,t,c*u]};
  }
  return {village,seasons,views,camera};
})();
