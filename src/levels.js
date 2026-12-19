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

function drawTulipShapes(ctx, r) {
  const layers = [
    { y: 0.20, rx: 0.56, ry: 0.34, cutY: 0.02, cutRx: 0.44, cutRy: 0.28 },
    { y: -0.04, rx: 0.45, ry: 0.28, cutY: -0.20, cutRx: 0.33, cutRy: 0.23 },
  ];

  ctx.fillStyle = '#ffffff';
  for (const L of layers) {
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(0, L.y * r, L.rx * r, L.ry * r, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath();
    ctx.ellipse(0, L.cutY * r, L.cutRx * r, L.cutRy * r, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  traceHeartPath(ctx, r, 0, -0.26, 0.32);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-0.045 * r, -0.05 * r);
  ctx.lineTo(0.045 * r, -0.05 * r);
  ctx.lineTo(0, 0.68 * r);
  ctx.closePath();
  ctx.fill();
}

function drawRosettaShapes(ctx, r) {
  const fronds = [
    { y: 0.28, w: 0.66, h: 0.16, droop: 0.14 },
    { y: 0.10, w: 0.56, h: 0.14, droop: 0.11 },
    { y: -0.07, w: 0.45, h: 0.12, droop: 0.08 },
    { y: -0.22, w: 0.34, h: 0.10, droop: 0.05 },
  ];

  ctx.fillStyle = '#ffffff';
  for (const f of fronds) {
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(0, f.y * r);
      ctx.bezierCurveTo(
        dir * f.w * 0.45 * r, (f.y - f.h) * r,
        dir * f.w * 0.98 * r, (f.y - f.h * 0.3) * r,
        dir * f.w * r, (f.y + f.droop) * r
      );
      ctx.bezierCurveTo(
        dir * f.w * 0.65 * r, (f.y + f.h * 0.85) * r,
        dir * f.w * 0.25 * r, (f.y + f.h * 0.45) * r,
        0, (f.y + f.h * 0.38) * r
      );
      ctx.closePath();
      ctx.fill();
    }
  }
  traceHeartPath(ctx, r, 0, -0.38, 0.22);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-0.04 * r, -0.34 * r);
  ctx.lineTo(0.04 * r, -0.34 * r);
  ctx.lineTo(0, 0.64 * r);
  ctx.closePath();
  ctx.fill();
}

function drawSwanShapes(ctx, r) {
  // Feathered wing sweeping left/bottom, curved S-neck rising right, mini heart head at top-right!
  ctx.fillStyle = '#ffffff';
  // Winged body (layered feathers fanning toward left)
  const feathers = [
    { y: 0.40, x0: 0.16, w: 0.62, h: 0.16 },
    { y: 0.22, x0: 0.12, w: 0.66, h: 0.15 },
    { y: 0.04, x0: 0.06, w: 0.56, h: 0.14 },
    { y: -0.12, x0: -0.02, w: 0.42, h: 0.12 },
  ];
  for (const f of feathers) {
    ctx.beginPath();
    ctx.moveTo(f.x0 * r, f.y * r);
    ctx.bezierCurveTo(
      (f.x0 - f.w * 0.5) * r, (f.y - f.h) * r,
      (f.x0 - f.w) * r, (f.y - f.h * 0.2) * r,
      (f.x0 - f.w * 0.96) * r, (f.y + f.h * 0.55) * r
    );
    ctx.bezierCurveTo(
      (f.x0 - f.w * 0.52) * r, (f.y + f.h * 0.85) * r,
      (f.x0 - f.w * 0.18) * r, (f.y + f.h * 0.4) * r,
      f.x0 * r, (f.y + f.h * 0.35) * r
    );
    ctx.closePath();
    ctx.fill();
  }

  // Graceful S-curved neck
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = r * 0.12;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0.14 * r, 0.42 * r);
  ctx.bezierCurveTo(0.46 * r, 0.22 * r, 0.06 * r, -0.18 * r, 0.26 * r, -0.44 * r);
  ctx.stroke();

  // Small head & pointed beak facing right
  ctx.beginPath();
  ctx.ellipse(0.32 * r, -0.45 * r, 0.15 * r, 0.12 * r, -0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(0.42 * r, -0.49 * r);
  ctx.lineTo(0.58 * r, -0.37 * r);
  ctx.lineTo(0.38 * r, -0.37 * r);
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


export const FREE_POUR_LEVEL = {
  id: 'freepour',
  number: 0,
  name: 'Free Pour Lab',
  subtitle: 'Sandbox',
  scored: false,
  minStarsToPass: 0,
  renderTargetMask: null,
};

export const ALL_LEVELS = [...CAMPAIGN_LEVELS, FREE_POUR_LEVEL];
