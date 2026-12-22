/* Each mark is one world pixel. Parts move on integer coordinates, like the villagers.
   The origin is at the creature's feet and all designs face right. */
function drawMonsters({sprite,rect,dot,oval,line,glow}){
  const {sin,cos,round}=Math;
  const ink='#1d1930';
  const colors={
    '#':ink,k:'#32243f',d:'#454062',s:'#655d82',l:'#8987a9',h:'#babdd1',w:'#fff4cf',
    g:'#356342',m:'#65a538',a:'#a6d841',u:'#e0ef75',
    b:'#653242',r:'#bb3630',o:'#f86824',y:'#ffbe38',f:'#fff68d',
    p:'#bc5fab',v:'#804099',n:'#562e75',i:'#29315c',c:'#36c6d3',e:'#a4fff9'
  };
  function part(x,y,rows,palette=colors){sprite(rows,palette,x,y)}
  const rows=s=>s.trim().split(/\s+/);
  const rockHead=rows(`
    .....a...g........
    ...maag.gm...a....
    ....gmmgamgaamg...
    ..##aauammmgmg##..
    .#llaaggmggggssl#.
    #hllssgmsslsllsd#.
    #lsdsslssdslsddd#.
    #sddkddddddddkkd#.
    #sdkk##########k#.
    #sd##oyyr##ryyo##
    #ld##rffy##yffr##
    .#ddkkrrk##krrk#.
    .#sdssddkddkddsd#
    ..#lsslsdsssdss#.
    ...##dddsddddd#..
    .....#########...
  `);
  const rockChest=rows(`
    ...##############...
    ..#hhlssdddddllss#..
    .#llssd######dsssd#.
    .#lsdddssdddlsdddk#.
    .#sdsslddkkkddslsk#.
    .#dsllddkkyokksldd#.
    .#lddkkkkyffokdddk#.
    .#dsslldkoyyrkdsdk#.
    ..#dsslddkrbkdddk#..
    ..#kddddsdsssdskk#..
    ...#kkddkkdkkddk#...
    ....############....
  `);
  const fist=rows(`
    ..gmaag..
    .#auammg.
    #hlmgggs#
    #lsdsssd#
    #ssldsdk#
    .#ddddk#.
    .#kkddk#.
    #hllslss#
    #lssdsdd#
    #sddkdsk#
    #ddkdkkk#
    .#######.
  `);
  const foot=rows(`
    .#dssd#.
    .#ddkd#.
    .#lsld#.
    #hlsssd#
    #sdkddk#
    ########
  `);
  function brute(t,stride,swing){
    const step=round(stride*2),sway=round(Math.abs(stride));
    part(-9+step,-6-Math.max(0,step),foot);
    part(1-step,-6+Math.min(0,step),foot);
    part(6+round(swing*4),-16-step-round(swing*3),fist);
    part(-10,-16-sway,rockChest);
    part(-7+round(swing*2),-29-sway,rockHead);
    part(-15-step+round(swing*5),-17+step-round(swing*4),fist);
    const y=-19-sway;
    for(const x of [0,6])glow(x+round(swing*2),y,5,'#ff631957');
    glow(0,-10-sway,4,'#ff993169');
  }

  const blob=rows(`
    .......########.......
    .....##uaaaaaam##.....
    ....#uuffaaamammg#....
    ...#uuwfaammmmmmmg#...
    ..#auwfaammmgggmmmg#..
    ..#aufammmgggggggmg#..
    .#auaaammg##gggg##gg#.
    .#aammmmg#oy#gg#yo#g#.
    .#amgmmmg#ff#gg#ff#g#.
    #ammggmmgg##gggg##ggg#
    #mgmmgggggg######ggdg#
    #gmmggdgggk#w##w#ggdg#
    .#gggddgdgggkkkkggdg#.
    ..#ddggggddgggggddd#..
    ...################...
  `);
  const moss={...colors,g:'#309066',d:'#216158',m:'#60b641',a:'#acdc3f',u:'#e3fa73'};
  function jelly(t,stride,swing){
    const bob=round(Math.abs(stride)*2+sin(3*t)*.55);
    const y=-16+bob;
    oval(0,-2,10+bob,2,ink);oval(0,-2,9+bob,1,moss.d);
    part(-11,y,blob,moss);
    const x=round(1.5*sin(t*4));
    line(0,y+1,x-1,y-5,moss.d);
    part(x-6,y-7,['....a.......','gammg..gmaa.','.ggmm.gmmg..','...ggggg....','.....g......'],moss);
    dot(x+3,y-2,colors.u);
    if(swing>.3)rect(-1,y+11,7,2,ink);
  }

  const cap=rows(`
    ........######........
    ......##oooooo##......
    .....#oyyyorrrro#.....
    ....#ywwyorrwwroo#....
    ...#owwwyorwwwrroo#...
    ..#oywyorrrooorrbro#..
    ..#oorrrrrooorrbbrr#..
    .#rywrrrowwworrbrwyr#.
    #royyrrrywwwrrbrrowrb#
    #rorrrbrryorrbbbrrbbb#
    .#bbbbbbbbbbbbbbbbbb#.
    .#yywyoyywyoyywoywyb#.
    ..#obrbbrrrrrbrrbb#...
    ...###############....
  `);
  const sporeBody=rows(`
    ...##########..
    ..#bbyyyyyyyb#.
    ..#bywwwyywyb#.
    ..#oyy######y#.
    ..#oyo#f##f#y#.
    ..#byr#y##y#r#.
    ..#byyo####ob#.
    .#byyyyyoyoyb#.
    #byobroorrbroy#
    #ybryyyoooyobr#
    .##bbyoooobr##.
    ....########...
  `);
  function spore(t,stride,swing){
    const d=round(stride*1.5),b=round(sin(t*3)*.65);
    part(-5+d,-4,['#bb#','#yo#','#bb#','####']);
    part(1-d,-4,['#bb#','#yo#','#bb#','####']);
    part(-8,-14+b,sporeBody);
    part(-11-d,-24+b,cap);
    for(let j=0;j<3;j++){
      const h=(t*5+j*4)%12;
      const x=round(9*sin(t+j*2)+j-1);
      if(h<8)dot(x,-23-h,colors.y);
    }
    if(swing>.35)line(6,-9,10,-6,colors.w,2);
  }

  const wisp=rows(`
    .........i.....
    ......i..ci....
    ......ci.cci...
    ...i..ccicci...
    ...ii.icecci.i.
    ...ici.ceeci.ci
    ..icccceeecccc.
    .iceeeeeeececi.
    .iceeeccccceci.
    icceciddddicci.
    iceciddkkkdici.
    icecidkekkekici
    .iccikkekkekici
    .icecikkkkdicii
    ..iccecdddccii.
    ...iicceeecci..
    ....iiicccii...
    .......ici.....
  `);
  const flame={...colors,i:'#2c4080',c:'#329fe4',e:'#92ffe8',k:'#202346',d:'#6350ae'};
  function spirit(t,stride,swing){
    glow(0,-9,19,'#31f4ec72');
    const x=round(sin(t*4)*2);
    for(let i=0;i<9;i++){
      const u=round(x+sin(t*4+i*.45)*1.6);
      rect(u,-14-i,3-i*.25,i%2?2:1,i<6?flame.c:flame.e);
    }
    part(-7,-18,wisp,flame);
    for(let j=0;j<4;j++){
      const y=(t*9+j*6)%24;
      dot((j%2?1:-1)*(7.5+sin(t*3+j)*2),-y,j%2?flame.c:flame.e);
    }
    if(swing>.2)glow(6,-8,11,'#94fbffb5');
  }


  // The wing folds along the outer finger as it moves through the downstroke.
  const wings=[
    rows(`
      .......##
      ......#ph#
      .....#pv#
      ....#pvv#
      ...#pvvnk#
      ..#pvvnnk#
      .#pvnnnk#.
      #pvnnn#k#.
      #vnnn##.#.
      #vnn#.....
      #nnk#.....
      #nk#......
      .##.......
    `),
    rows(`
      .....######
      ...##pvvnn#
      ..#ppvnnk#
      .#pvvnnnk#
      #pvvnnkk#.
      #vnnnn#k#.
      #nnnn##.#.
      #nnk#.....
      .###......
    `),
    rows(`
      .####.....
      #pvvv##...
      #vpvvvv##.
      #nvvppvvv#
      #nnvnnvnn#
      .#knnnnkn#
      ..#kkknn#k
      ....##kk#.
      ......###.
    `),
    rows(`
      .###......
      #pvv##....
      #vppvv#...
      #nvvppv#..
      .#nnnvpv#.
      ..#nnnnvv#
      ..#kknnnv#
      ...#kknnn#
      .....#knn#
      ......#kn#
      .......###
    `)
  ];
  const bat=rows(`
    #..........#
    #v#......#p#
    #pv##..##pv#
    #nppv##vppv#
    .#nvlllvnn#.
    .#vlvsvvvs#.
    .#nk##s##k#.
    .#n#fy#yf##.
    .#vkrrkrrk#.
    ..#nnwwkn#..
    ...#dnnnd#..
    ...#nsnsn#..
    ....#nnn#...
    .....###....
  `);
  const batColors={...colors,p:'#eb82ad',v:'#a94485',n:'#542862',l:'#b29cde'};
  function nightwing(t,stride,swing){
    const beat=[0,1,2,3,2,1][Math.floor(t*23)%6], wing=wings[beat];
    const y=[-20,-15,-11,-9][beat];
    for(let j=0;j<wing.length;j++)for(let i=0;i<wing[j].length;i++){
      const c=batColors[wing[j][i]];
      if(!c)continue;
      dot(4+i,y+j,c);dot(-4-i,y+j,c);
    }
    part(-6,-16,bat,batColors);
    if(swing>.1)rect(0,-7,2,3,colors.w);
  }

  const imp=rows(`
    ..b.............b..
    ..bo...........ob..
    .#bb#.u...a...#bb#.
    .#byb#gmaagg.#byb#.
    ..#ybb#aggmg#bby#..
    ...#bbmgmgmmgbb#...
    ....#gmaaammgg#....
    .##.#mmmmaaggmg#.##
    #ug##mmgmmggggg#mg#
    .#gammgg####g##gg#.
    ..#ggmg#roy#kyo##..
    ...#gmg#fyf##yf##..
    ....#ggg###ag##g#..
    ....#gaggggggggm#..
    .....#gg#wwkkw##...
    ......##gkkggg#....
    .....#rrr####r#....
    ....#broorrrbbb#...
    ....#bbbroobbkk#...
    .....#ggbbbbgg#....
    .....#bbyyybbb#....
    ....#bbkkkkkbb#....
    ....############...
  `);
  const impColors={...colors,m:'#78b03e',g:'#377342',u:'#e5e55f'};
  function thorn(t,stride,swing){
    const d=round(2*stride),b=round(Math.abs(stride));
    for(const x of [-5+d,1-d])part(x,-5,['#gg#','#gm#','#bg##','#bbo#','#####']);
    part(-10,-26-b,imp,impColors);
    part(-9-d,-10,['.###.','#mmg#','#ggg#','#bmgg','.#gg#','..##.'],impColors);
    const dx=round(4*swing);
    line(4,-9,8+dx,-7,ink,3);line(4,-9,8+dx,-7,colors.g);
    part(7+dx,-15+dx,['....#','...#w','..#wh','..#hl','.#hl#','#yl#.','.#yo#','.#b#.','#g#..','.##..']);
    if(swing<.2)line(-6,-3,-10,-7+b,impColors.g);
  }

  const fur=rows(`
    ..........#...#.........
    .........#l#.#l##.......
    .......##sl##lsd#.......
    ..#..##llssssdsk#.......
    ..#l#sslsdssdddk##......
    ...#lsdssddsdkkkdk#.....
    ..#slssddsdkkslddk#.....
    .#hlsdddkkksllssddk#....
    #llssdddkssllssdddk#....
    #dsssdkkkddllssddkk#....
    #dddddkkkkklssddkk#.....
    .#dkkk#kkkdlsdhdk#......
    ..####..####khd#........
    ............###.........
  `);
  const wolfHead=rows(`
    ..#......#....
    .#l#....#h#...
    .#ls#..#ls#...
    .#pss##sps#...
    .#kldslssd#...
    #lsslddddk#...
    .#sdk####dk#..
    #lldkroyrkk###
    .#lhdkrrkshhd#
    ..#hhlsshwwh#.
    .#hllhh##w#k#.
    ..#hlhskkk##..
    ...#hsdshh#...
    ....#dkk##....
  `);
  const wolfColors={...colors,p:'#da6174',h:'#e6d9c8',l:'#9eacce',s:'#657699',d:'#414467',k:'#322642'};
  function wolf(t,stride,swing){
    const d=round(stride*2),y=round(Math.abs(stride));
    const foot=rows('.##.. #sd#. #dk#. #ssk# #####');
    for(const x of [-8+d,-4-d,2+d,6-d])part(x,-5,foot,wolfColors);
    part(-16,-14+round(sin(t*5)),['#.......','#h##....','.#sl##..','.#ssld##','..#ssdds','...#dddk','....####'],wolfColors);
    part(-10,-17-y,fur,wolfColors);
    part(2+round(swing*2),-19+round(swing*3)-y,wolfHead,wolfColors);
    glow(10,-11-y,4,'#ff463e76');
  }

  const hood=rows(`
    .......####......
    .....##pvvv#.....
    ....#vvlnnnv#....
    ...#vplnndknv#...
    ..#vllnndd#knv#..
    ..#vlnnd##i#kn#..
    .#vlnnd#iiiiknv#.
    .#lnnd#iiikkkkv#.
    #vnnk##eeiikee##.
    #vnd#kiceiikeck#.
    #nnk#kiiciiicik#.
    .#nk#kkiiiiikk#..
    ..#nd##kkkkk##...
    .#pvnnn#####nn#..
    #vlnnvvnyfynvnv#.
    #lnnknvvnyvnnkn#.
    #nnk#dnvnvnnk#kn#
    .#n##knvnnnnk##k#
    .##.#ndvndndk#.##
    ....#nkvnknnk#...
    ...#nkknnknkk#...
  `);
  const shadeColors={...colors,p:'#e290de',l:'#9f69bc',k:'#281c4a',i:'#140f26'};
  function shade(t,stride,swing){
    const y=round(sin(t*2.1));
    for(let i=0;i<6;i++){
      const dx=round(1.9*sin(t*3+i)),x=i*2-5;
      line(x,-8+y,x+dx,-3+round(sin(i*4+t*3)),i%2?colors.n:colors.k,2);
      dot(x+dx,-1+y,colors.v);
    }
    part(-8,-26+y,hood,shadeColors);
    for(const s of [-1,1]){
      const x=s*(10+round(swing*2)),v=round(sin(t*3+s)*2-swing*4)-10;
      line(6*s,-9+y,x,v,colors.k,3);
      part(x-2,v-2,['.h.h.','#hlhh','#dhl#','.###.']);
    }
    glow(3,-16+y,7,'#60fff744');dot(6,-17+y,colors.e);
  }

  const artists={'Stone brute':brute,'Moss blob':jelly,Sporeling:spore,Nightwing:nightwing,
    'Marsh wisp':spirit,'Thorn imp':thorn,'Dire wolf':wolf,'Hollow shade':shade};
  const heights=Glenmoss.monsterHeights;
  function paint(a,t,swing){
    const stride=a.move?sin(t*(a.kind==='Dire wolf'?14:8)+a.id):0;
    const phase=t+(a.id||0)*.13;
    const tint=a.kind==='Marsh wisp'?'#48e0ed51':'#913dad4d';
    glow(0,-heights[a.kind]*.5,heights[a.kind]*.74,tint);
    artists[a.kind](phase,stride,swing);
  }
  return {paint,heights};
}
