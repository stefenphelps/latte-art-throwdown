// A panoramic illustration for the vertical wall at the back of the bar.
// Coordinates are in hundredths of a world unit, measured up from the counter.
export function paintWall(theme,accent,ink,motif) {
  const wall = document.createElement('canvas');
  wall.width = 2048;
  wall.height = 768;
  let ctx = wall.getContext('2d');
  ctx.scale(wall.width/1200,wall.height/450);
  ctx.translate(600,450);
  ctx.lineJoin = ctx.lineCap = 'round';
  const dark = theme==='gothic';
  const line = dark ? '#100f16' : '#402c35';
  const trim = dark ? '#443a48' : '#ffe5b5';
  const paint = (shape,fill,stroke,width) => {
    if (fill) {ctx.fillStyle=fill;ctx.fill(shape);}
    if (stroke) {ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.stroke(shape);}
  };
  const path = (d,fill,stroke,width=2) => paint(new Path2D(d),fill,stroke,width);
  function rect(x,y,w,h,r,fill,stroke,width=2) {
    const p = new Path2D();
    p.roundRect(x,y,w,h,r);
    paint(p,fill,stroke,width);
  }
  function oval(x,y,w,h,fill,stroke,width=2) {
    const p = new Path2D();
    p.ellipse(x,y,w,h,0,0,Math.PI*2);
    paint(p,fill,stroke,width);
  }
  const gradient = (top,bottom,c1,c2) => {
    const g=ctx.createLinearGradient(0,top,0,bottom);
    g.addColorStop(0,c1);
    g.addColorStop(1,c2);
    return g;
  };
  rect(-600,-450,1200,450,0,accent);
  rect(-600,-450,1200,450,0,gradient(-300,0,dark?'#14111988':'#fff2cc28','#170e273c'));
  // Painted beadboard and skirting.
  rect(-600,-68,1200,68,0,'#1b102128');
  for(let x=-580;x<600;x+=31) {
    rect(x,-65,2,65,0,'#21112335');
    rect(x+2,-65,1.2,65,0,'#fff5da2b');
  }
  rect(-600,-72,1200,8,0,'#1b13284d');
  rect(-600,-72,1200,3,0,'#fff5da44');
  rect(-600,-10,1200,10,0,line);

  // Window overlooking the same hills as the café trail.
  ctx.save();
  rect(-309,-345,498,337,8,'#1a142557');
  rect(-312,-350,496,333,7,trim,line,4);
  rect(-301,-339,474,315,2,null,line,3);
  ctx.beginPath();
  ctx.rect(-300,-338,472,313);
  ctx.clip();
  ctx.clearRect(-300,-338,472,313);

  // Three wide strips in a single atlas. Overscan keeps the edges outside
  // the window, even at the most oblique camera settings.
  const outside = document.createElement('canvas');
  outside.width = 1024;
  outside.height = 1536;
  ctx = outside.getContext('2d');
  function layer(i) {
    ctx.setTransform(1024/900,0,0,512/450,500*1024/900,512*(i+1));
    ctx.beginPath();
    ctx.rect(-500,-450,900,450);
    ctx.clip();
  }
  ctx.save();
  layer(0);
  rect(-500,-450,900,450,0,gradient(-235,-35,dark?'#302b51':'#7acfd8',dark?'#ce919e':'#fff0b5'));
  oval(-168,-137,40,40,dark?'#ffeabc':'#fff3b3');
  if (dark) {
    oval(-154,-149,38,38,'#76618a');
    for(let i=0;i<65;i++) oval(-292+i*43%453,-92-(i*i*37)%188,1.2,1.5,'#fff3db');
  } else {
    path('M-270 -155q10 -14 33 -10q12 -38 49 -10q18 -5 28 20ZM20 -120q14 -20 33 -15q19 -32 49 -3q27 -5 37 18Z','#fff9e7');
  }
  ctx.restore();
  ctx.save();
  layer(1);
  path('M-500 -70L-389 -149L-310 -74L-243 -119L-176 -71L-65 -168L38 -83L106 -114L176 -70L270 -139L400 -72V0H-500Z',dark?'#675178':'#85bcb8');
  path('M-115 -124L-65 -168L-11 -123L-57 -137L-72 -125L-79 -135Z',dark?'#a189ac':'#eef5dc');
  path('M-500 -82L-310 -89Q-199 -127 -68 -67Q48 -132 180 -68Q280 -135 400 -94V0H-500Z',dark?'#443b61':'#559a86');
  ctx.restore();
  layer(2);
  path('M-500 -54L-310 -55Q-179 -100 -26 -55Q72 -81 180 -49L400 -69V0H-500Z',dark?'#302944':'#a2c77b');
  for (let i=-8;i<36;i++) {
    ctx.save();
    ctx.translate(-303+i*20,-24-((i+22)*17)%22);
    ctx.scale(0.6+((i+11)*7)%11/10,0.7+((i+16)*13)%16/10);
    path('M-14 0L-6 -13H-12L0 -35L12 -13H6L14 0Z',dark?'#262237':i%2?'#397965':'#437460');
    ctx.restore();
  }
  ctx = wall.getContext('2d');
  path('M-280 -25L-99 -338H-60L-240 -25ZM-217 -25L-36 -338H-23L-204 -25ZM17 -25L172 -293V-204L69 -25Z','#ffffff1f');
  ctx.restore();
  for(const x of [-188,-65,57]) rect(x,-340,8,316,0,trim,line,2);
  rect(-302,-208,476,8,0,trim,line,2);
  rect(-320,-26,512,13,3,trim,line,3);
  rect(-317,-14,506,6,0,'#27173563');

  // A single location-specific display to the right of the window.
  ctx.translate(279,0);
  if (theme==='retro' || theme==='foxtail' || theme==='lab') {
    const pot = theme==='retro' ? '#ffb400' : '#ea8954';
    oval(0,-3,52,7,'#29192855');
    for (const [x,y] of [[-67,-121],[74,-102],[29,-163],[-26,-183],[57,-145],[-48,-150],[-70,-83],[16,-120]]) {
      const midX=x*0.48, midY=y+24;
      path('M0 -44Q'+midX+' '+midY+' '+x+' '+y,null,'#164e44',4);
      ctx.save();
      ctx.translate(x,y);
      ctx.rotate(Math.atan2(x,-y-50)*1.5);
      const hue = y%2 ? '#478e58' : '#73b659';
      path('M0 24C-27 18 -19 -19 0 -36C26 -17 26 18 0 24Z',hue,'#19483e',2.5);
      path('M0 22Q-2 0 0 -33Q26 1 0 22Z','#286b4e');
      path('M0 19V-24M0 4L-10 -7M0 11L12 -3',null,'#b7db79',1.7);
      ctx.restore();
    }
    path('M-40 -57H40L31 -5Q0 3 -31 -5Z',pot,line,3);
    rect(-44,-68,88,17,5,pot,line,3);
    for (const [i,c] of ['#267777','#d45935','#fff0bc'].entries()) rect(-34,-39+7*i,68,7,0,c);
  } else if (dark) {
    // Mounted stag with branching antlers, a carved shield and a brass plate.
    ctx.translate(0,-94);
    path('M-56 -38Q0 -75 56 -38V14Q51 54 0 79Q-51 54 -56 14Z','#0f0e15','#110f15',6);
    path('M-50 -34Q0 -66 50 -34V13Q48 49 0 72Q-48 49 -50 13Z','#532f3c','#bb9061',2);
    for (const side of [-1,1]) {
      ctx.save();
      ctx.scale(side,1);
      const antler='M16 -20Q19 -34 48 -42Q74 -47 78 -85M61 -49Q49 -57 53 -81M37 -38Q28 -46 34 -69M72 -62L83 -71';
      path(antler,null,'#16131c',10);
      path(antler,null,'#e0c197',5);
      path('M15 -10Q34 -37 47 -24Q42 -3 18 1Z','#ac714a',line,3);
      path('M22 -8L39 -21Q35 -8 22 -8','#543241');
      ctx.restore();
    }
    path('M-17 15L-28 48Q0 65 28 48L17 15Z','#74432e',line,3);
    path('M-23 -15Q0 -32 23 -15L19 8L11 33Q0 47 -11 33L-19 8Z','#ba7a4e',line,3);
    path('M-5 -17L-12 20Q0 40 12 20L6 -17Z','#e4bc8d');
    for (const side of [-1,1]) {
      oval(side*14,1,5,6,'#18131a');
      oval(side*14-1,0,1.5,1.5,'white');
    }
    oval(0,27,14,10,'#f9dfb4');
    oval(0,23,8,5,'#161219');
    rect(-17,55,34,6,2,'#c59f69');
  } else if (theme==='wawa') {
    // Roadside diner clock.
    oval(3,-91,65,65,'#24182f66');
    oval(0,-97,65,65,'#f5bc4a',line,4);
    oval(0,-97,56,56,'#fff6d9',line,2);
    ctx.translate(0,-97);
    for(let i=0;i<12;i++){ctx.rotate(Math.PI/6);rect(-1.6,-51,3.2,9,1,line);}
    path('M-24 -17L0 0L25 -34',null,line,5);
    oval(0,0,6,6,accent);
  } else if (theme==='onyx') {
    path('M0 -450V-157',null,line,6);
    rect(-16,-159,32,17,3,line);
    oval(0,-102,49,49,'#ffeaa2');
    path('M-12 -144L-56 -103L-28 -60H28L56 -103L12 -144ZM-12 -144L-25 -103L-8 -60M12 -144L25 -103L8 -60M-56 -103H56',null,'#c29443',4);
  } else {
    // Hanging house pennants and the PERC lightning neon.
    ctx.translate(0,-98);
    if (theme==='perc') {
      ctx.scale(2.25,2.25);
      ctx.shadowColor=ink;
      ctx.shadowBlur=30;
      motif(ctx,'bolt',ink);
      ctx.scale(0.8,0.8);
      motif(ctx,'bolt','#fff6dc');
    } else {
      path('M-56 -58L0 -83L56 -58',null,line,3);
      path('M-57 -58H57V47L0 75L-57 47Z',trim,line,3);
      rect(-65,-62,130,8,4,line);
      path('M-49 -45H49V41L0 64L-49 41Z',accent);
      ctx.scale(1.25,1.25);
      motif(ctx,({tiger:'tiger',starbucks:'star',valor:'wave',buddy:'paw'})[theme],trim);
    }
  }
  return {wall, outside};
}
