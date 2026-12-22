// All shapes are drawn in normalized cup coordinates [-1..1] with origin at cup center (+Y down).

function traceHeartPath(ctx, r, cx = 0, cy = -0.02, scale = 0.62) {
  const s = r * scale;
  ctx.beginPath();
  ctx.moveTo(cx * r, (cy + 0.72 * scale) * r);
  ctx.bezierCurveTo(
    cx * r - s * 0.92, (cy + 0.18 * scale) * r,
    cx * r - s * 1.02, (cy - 0.64 * scale) * r,
    cx * r - s * 0.44, (cy - 0.74 * scale) * r
  );
  ctx.bezierCurveTo(
    cx * r - s * 0.16, (cy - 0.79 * scale) * r,
    cx * r - s * 0.04, (cy - 0.56 * scale) * r,
    cx * r, (cy - 0.42 * scale) * r
  );
  ctx.bezierCurveTo(
    cx * r + s * 0.04, (cy - 0.56 * scale) * r,
    cx * r + s * 0.16, (cy - 0.79 * scale) * r,
    cx * r + s * 0.44, (cy - 0.74 * scale) * r
  );
  ctx.bezierCurveTo(
    cx * r + s * 1.02, (cy - 0.64 * scale) * r,
    cx * r + s * 0.92, (cy + 0.18 * scale) * r,
    cx * r, (cy + 0.72 * scale) * r
  );
  ctx.closePath();
}

function drawTulipPetal(ctx, r, yTip, yBottom, halfW, cupDepth) {
  // Organic cupped tulip heart-bowl that wraps gracefully upward around the layer above it
  ctx.beginPath();
  ctx.moveTo(0, yBottom * r);
  ctx.bezierCurveTo(
    -halfW * 0.78 * r, (yBottom - 0.04) * r,
    -halfW * 1.06 * r, (yTip + 0.16) * r,
    -halfW * 0.86 * r, yTip * r
  );
  ctx.bezierCurveTo(
    -halfW * 0.58 * r, (yTip - 0.08) * r,
    -halfW * 0.24 * r, (yTip + cupDepth * 0.58) * r,
    0, (yTip + cupDepth) * r
  );
  ctx.bezierCurveTo(
    halfW * 0.24 * r, (yTip + cupDepth * 0.58) * r,
    halfW * 0.58 * r, (yTip - 0.08) * r,
    halfW * 0.86 * r, yTip * r
  );
  ctx.bezierCurveTo(
    halfW * 1.06 * r, (yTip + 0.16) * r,
    halfW * 0.78 * r, (yBottom - 0.04) * r,
    0, yBottom * r
  );
  ctx.closePath();
  ctx.fill();
}

function drawCrescentGap(ctx, r, yMid, halfW, thick) {
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  ctx.fillStyle = '#000000';
  ctx.beginPath();
  ctx.moveTo(-halfW * r, (yMid - 0.14) * r);
  ctx.quadraticCurveTo(0, (yMid + 0.12) * r, halfW * r, (yMid - 0.14) * r);
  ctx.quadraticCurveTo(0, (yMid + 0.12 + thick) * r, -halfW * r, (yMid - 0.14) * r);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawTulipShapes(ctx, r) {
  ctx.fillStyle = '#ffffff';
  // Bottom wrapping tulip bowl (Layer 1)
  drawTulipPetal(ctx, r, 0.06, 0.60, 0.52, 0.24);
  // Crisp brown crema crescent separating Layer 1 & Layer 2
  drawCrescentGap(ctx, r, 0.20, 0.50, 0.095);
  // Nested middle tulip bowl (Layer 2)
  drawTulipPetal(ctx, r, -0.22, 0.24, 0.42, 0.20);
  // Crisp brown crema crescent separating Layer 2 & Crown Heart
  drawCrescentGap(ctx, r, -0.07, 0.40, 0.085);
  // Plump crown heart bud (Layer 3) nestled cleanly in Layer 2
  traceHeartPath(ctx, r, 0, -0.34, 0.30);
  ctx.fill();
  // Clean tapered pull-through stem uniting the stack to a crisp tip
  ctx.beginPath();
  ctx.moveTo(-0.036 * r, -0.18 * r);
  ctx.lineTo(0.036 * r, -0.18 * r);
  ctx.lineTo(0.018 * r, 0.54 * r);
  ctx.lineTo(0, 0.67 * r);
  ctx.lineTo(-0.018 * r, 0.54 * r);
  ctx.closePath();
  ctx.fill();
}

function drawTaperedWrap(ctx, r, x0, y0, cx1, cy1, cx2, cy2, x1, y1, baseThick) {
  ctx.beginPath();
  ctx.moveTo(x0 * r, (y0 - baseThick) * r);
  ctx.bezierCurveTo(cx1 * r, (cy1 - baseThick * 0.75) * r, cx2 * r, cy2 * r, x1 * r, y1 * r);
  ctx.bezierCurveTo((cx2 - Math.sign(x1) * 0.04) * r, (cy2 + 0.04) * r, cx1 * r, (cy1 + baseThick * 0.95) * r, x0 * r, (y0 + baseThick) * r);
  ctx.closePath();
  ctx.fill();
}

function drawRosettaShapes(ctx, r) {
  ctx.fillStyle = '#ffffff';

  // Sleek tapered outer wrap wings cradling the rosetta fern
  for (const dir of [-1, 1]) {
    drawTaperedWrap(ctx, r, 0, 0.52, dir * 0.44, 0.44, dir * 0.74, 0.08, dir * 0.64, -0.34, 0.034);
    drawTaperedWrap(ctx, r, 0, 0.43, dir * 0.38, 0.36, dir * 0.63, 0.06, dir * 0.54, -0.24, 0.025);
  }

  // Flowing pairs of lush upward-curving fern leaves fanning smoothly from the center spine
  const fronds = [
    { y: 0.32, w: 0.52, lift: 0.22, thick: 0.072 },
    { y: 0.19, w: 0.48, lift: 0.20, thick: 0.068 },
    { y: 0.06, w: 0.42, lift: 0.18, thick: 0.064 },
    { y: -0.06, w: 0.35, lift: 0.15, thick: 0.058 },
    { y: -0.17, w: 0.26, lift: 0.12, thick: 0.052 },
  ];

  for (const f of fronds) {
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(dir * 0.02 * r, f.y * r);
      ctx.bezierCurveTo(
        dir * f.w * 0.42 * r, (f.y - f.thick * 0.55) * r,
        dir * f.w * 0.80 * r, (f.y - f.lift * 0.68) * r,
        dir * f.w * r, (f.y - f.lift) * r
      );
      ctx.bezierCurveTo(
        dir * f.w * 0.76 * r, (f.y - f.lift * 0.10 + f.thick * 0.95) * r,
        dir * f.w * 0.36 * r, (f.y + f.thick * 1.15) * r,
        dir * 0.02 * r, (f.y + f.thick * 0.65) * r
      );
      ctx.closePath();
      ctx.fill();
    }
  }

  // Petite heart crown nestled above the top fern pair
  traceHeartPath(ctx, r, 0, -0.35, 0.23);
  ctx.fill();

  // Crisp tapered stem cut running cleanly down through the fern
  ctx.beginPath();
  ctx.moveTo(-0.024 * r, -0.26 * r);
  ctx.lineTo(0.024 * r, -0.26 * r);
  ctx.lineTo(0.012 * r, 0.48 * r);
  ctx.lineTo(0, 0.58 * r);
  ctx.lineTo(-0.012 * r, 0.48 * r);
  ctx.closePath();
  ctx.fill();
}

function drawSwanShapes(ctx, r) {
  ctx.fillStyle = '#ffffff';

  // Sleek tapered rippled water cradle beneath the swan's body
  for (const [yB, lx, rx, ly, ry, t] of [
    [0.44, -0.66, 0.58, -0.10, -0.02, 0.036],
    [0.36, -0.56, 0.48, -0.02, 0.04, 0.026],
  ]) {
    drawTaperedWrap(ctx, r, 0, yB, lx * 0.68, yB - 0.04, lx * 0.98, yB - 0.28, lx, ly, t);
    drawTaperedWrap(ctx, r, 0, yB, rx * 0.68, yB - 0.04, rx * 0.98, yB - 0.24, rx, ry, t);
  }

  // Smooth plump swan chest/body joining wing base into the lower neck
  ctx.beginPath();
  ctx.ellipse(0.01 * r, 0.22 * r, 0.24 * r, 0.14 * r, -0.15, 0, Math.PI * 2);
  ctx.fill();

  // Lush arched feathered wing fanning up-left (5 fuller organic plumes)
  const plumes = [
    { x0: 0.01, y0: 0.14, tx: -0.44, ty: 0.00, w: 0.095 },
    { x0: -0.03, y0: 0.01, tx: -0.46, ty: -0.14, w: 0.092 },
    { x0: -0.07, y0: -0.11, tx: -0.42, ty: -0.28, w: 0.086 },
    { x0: -0.11, y0: -0.22, tx: -0.36, ty: -0.41, w: 0.078 },
    { x0: -0.15, y0: -0.32, tx: -0.26, ty: -0.50, w: 0.068 },
  ];
  for (const p of plumes) {
    ctx.beginPath();
    ctx.moveTo(p.x0 * r, p.y0 * r);
    ctx.bezierCurveTo(
      (p.x0 - 0.18) * r, (p.y0 - p.w * 0.45) * r,
      (p.tx + 0.06) * r, (p.ty + p.w * 0.15) * r,
      p.tx * r, p.ty * r
    );
    ctx.bezierCurveTo(
      (p.tx + 0.12) * r, (p.ty + p.w * 1.48) * r,
      (p.x0 - 0.06) * r, (p.y0 + p.w * 1.38) * r,
      (p.x0 + 0.05) * r, (p.y0 + p.w * 0.78) * r
    );
    ctx.closePath();
    ctx.fill();
  }

  // Graceful tapered S-curved neck (fuller chest base tapering slender to crown)
  ctx.beginPath();
  ctx.moveTo(0.10 * r, 0.33 * r);
  ctx.bezierCurveTo(0.42 * r, 0.21 * r, 0.16 * r, -0.14 * r, 0.30 * r, -0.42 * r);
  ctx.lineTo(0.22 * r, -0.44 * r);
  ctx.bezierCurveTo(0.04 * r, -0.14 * r, 0.28 * r, 0.14 * r, -0.02 * r, 0.22 * r);
  ctx.closePath();
  ctx.fill();

  // Petite rounded swan head & crisp downward-flicked beak
  ctx.beginPath();
  ctx.ellipse(0.32 * r, -0.43 * r, 0.12 * r, 0.098 * r, -0.18, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(0.40 * r, -0.47 * r);
  ctx.quadraticCurveTo(0.52 * r, -0.40 * r, 0.54 * r, -0.27 * r);
  ctx.quadraticCurveTo(0.43 * r, -0.34 * r, 0.35 * r, -0.36 * r);
  ctx.closePath();
  ctx.fill();
}

// Keep the artwork independent of the input paths used for regression tests.
function challenge(id, name, hint, draw) {
  return {
    id, name, hint, scored: true, minStarsToPass: 3, scoreDetail: true,
    renderTargetMask(ctx, size) {
      ctx.clearRect(0, 0, size, size);
      ctx.save();
      ctx.translate(size/2, size/2);
      ctx.scale(size*0.46, size*0.46);
      ctx.fillStyle = '#fff';
      draw(ctx);
      ctx.restore();
    },
  };
}

function oval(ctx, x, y, rx, ry, angle=0) {
  ctx.beginPath();
  ctx.ellipse(x,y,rx,ry,angle,0,2*Math.PI);
  ctx.fill();
}

export const CAMPAIGN_LEVELS = [
  {
    id: 'dot',
    name: 'The Dot',
    subtitle: "Monk's Head",
    scored: true,
    minStarsToPass: 3,
    renderTargetMask(ctx, size) {
      ctx.clearRect(0, 0, size, size);
      ctx.save();
      ctx.translate(size / 2, size / 2);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, size * 0.255, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    },
    hint: 'Bring the tip close to the coffee and hold it still. Let the white circle grow from the center.',
  },
  {
    id: 'heart',
    name: 'Classic Heart',
    subtitle: 'Bloom & Cut',
    scored: true,
    minStarsToPass: 3,
    renderTargetMask(ctx, size) {
      ctx.clearRect(0, 0, size, size);
      ctx.save();
      ctx.translate(size / 2, size / 2);
      ctx.fillStyle = '#ffffff';
      traceHeartPath(ctx, size * 0.46, 0, -0.02, 0.64);
      ctx.fill();
      ctx.restore();
    },
    hint: 'Start with a round bloom. Lift the pitcher and draw a thin line through the middle to form the point.',
  },
  {
    id: 'tulip',
    startAngle: Math.PI,
    name: '3-Stack Tulip',
    subtitle: 'Layered Push',
    scored: true,
    minStarsToPass: 3,
    renderTargetMask(ctx, size) {
      ctx.clearRect(0, 0, size, size);
      ctx.save();
      ctx.translate(size / 2, size / 2);
      drawTulipShapes(ctx, size * 0.46);
      ctx.restore();
    },
    hint: 'Pause between three small blooms. Push each one into the last, then lift and cut through the stack.',
  },
  {
    id: 'rosetta',
    startAngle: Math.PI,
    name: 'Classic Rosetta',
    subtitle: 'Fern Wiggle',
    scored: true,
    minStarsToPass: 3,
    renderTargetMask(ctx, size) {
      ctx.clearRect(0, 0, size, size);
      ctx.save();
      ctx.translate(size / 2, size / 2);
      drawRosettaShapes(ctx, size * 0.46);
      ctx.restore();
    },
    hint: 'Wiggle gently as you pull back. Make each wiggle smaller, then lift and draw the stem.',
  },
  {
    id: 'swan',
    startAngle: Math.PI,
    name: 'Graceful Swan',
    subtitle: 'Barista Master',
    scored: true,
    asymmetric: true,
    minStarsToPass: 3,
    renderTargetMask(ctx, size) {
      ctx.clearRect(0, 0, size, size);
      ctx.save();
      ctx.translate(size / 2, size / 2);
      drawSwanShapes(ctx, size * 0.46);
      ctx.restore();
    },
    hint: 'Use small wiggles for the wing. Trace a curved neck along one edge and finish with a tiny flick for the beak.',
  },
  challenge('paw', 'Paw Print',
    'Pour a wide pad just below center. Leave a little coffee between the pad and each of four quick toe dots.',
    ctx => {
      oval(ctx,0,0.21,0.37,0.28);
      for (const side of [-1,1]) {
        oval(ctx,side*0.44,-0.15,0.13,0.17,side*0.4);
        oval(ctx,side*0.16,-0.4,0.13,0.17,side*0.12);
      }
    }),
  challenge('twins', 'Twin Hearts',
    'Pour two small blooms side by side. Lift and cut each one separately, keeping a slim gap between them.',
    ctx => {
      for (const side of [-1,1]) {
        traceHeartPath(ctx,1,side*0.35,0,0.39);
        ctx.fill();
      }
    }),
  challenge('daisy', 'Daisy',
    'Make six small petals around an empty center. Pull each one inward and finish with a dot in the middle.',
    ctx => {
      for (let i=0;i<6;i++) {
        const a = i*Math.PI/3;
        oval(ctx,0.42*Math.sin(a),0.42*Math.cos(a),0.15,0.24,-a);
      }
      oval(ctx,0,0,0.13,0.13);
    }),
  challenge('butterfly', 'Butterfly',
    'Pair two large upper wings with two smaller ones below. Join them with a thin pour down the center.',
    ctx => {
      for (const side of [-1,1]) {
        oval(ctx,0.32*side,-0.24,0.32,0.17,-side*0.68);
        oval(ctx,0.27*side,0.24,0.23,0.14,side*0.78);
      }
      oval(ctx,0,0,0.065,0.4);
      oval(ctx,0,-0.35,0.09,0.09);
    }),
  challenge('phoenix', 'Phoenix',
    'Pull four feathers inward on each side. Fill the space between the wings with a tiny heart and taper the tail.',
    ctx => {
      for (const side of [-1,1]) {
        for (let i=0;i<4;i++) {
          oval(ctx,side*(0.365-0.046*i),-0.24+0.17*i,0.34-0.06*i,0.048,-side*(0.70-0.045*i));
        }
      }
      traceHeartPath(ctx,1,0,-0.24,0.21);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(0,-0.25);
      ctx.bezierCurveTo(-0.17,0,-0.11,0.25,0,0.71);
      ctx.bezierCurveTo(0.11,0.25,0.17,0,0,-0.25);
      ctx.fill();
    }),
].map((level,index) => ({...level, number:index+1}));


export const TUTORIAL_LEVEL = {
  id: 'tutorial',
  number: 0,
  name: 'Pour Tutorial',
  subtitle: 'Controls & Basics',
  scored: false,
  tutorial: true,
  minStarsToPass: 0,
  renderTargetMask: null,
};

export const FREE_POUR_LEVEL = {
  id: 'freepour',
  number: 0,
  name: 'Free Pour Lab',
  subtitle: 'Sandbox',
  scored: false,
  minStarsToPass: 0,
  renderTargetMask: null,
};

export const ALL_LEVELS = [...CAMPAIGN_LEVELS, FREE_POUR_LEVEL, TUTORIAL_LEVEL];
