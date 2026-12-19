// Latte Art Campaign Levels (Candy-Crush Progression Ladder) + Free Pour Sandbox
// Level 1: The Dot (Monk's Head) -> Level 2: Classic Heart -> Level 3: 3-Stack Tulip
// -> Level 4: Classic Rosetta -> Level 5: Graceful Swan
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

function drawTulipShapes(ctx, r, fillMode) {
  const layers = [
    { y: 0.20, rx: 0.56, ry: 0.34, cutY: 0.02, cutRx: 0.44, cutRy: 0.28 },
    { y: -0.04, rx: 0.45, ry: 0.28, cutY: -0.20, cutRx: 0.33, cutRy: 0.23 },
  ];

  if (fillMode) {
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
  } else {
    ctx.beginPath();
    ctx.arc(0, 0.06 * r, 0.50 * r, 0.14 * Math.PI, 0.86 * Math.PI);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, -0.14 * r, 0.38 * r, 0.16 * Math.PI, 0.84 * Math.PI);
    ctx.stroke();

    traceHeartPath(ctx, r, 0, -0.28, 0.30);
    ctx.stroke();
  }
}

function drawRosettaShapes(ctx, r, fillMode) {
  const fronds = [
    { y: 0.28, w: 0.66, h: 0.16, droop: 0.14 },
    { y: 0.10, w: 0.56, h: 0.14, droop: 0.11 },
    { y: -0.07, w: 0.45, h: 0.12, droop: 0.08 },
    { y: -0.22, w: 0.34, h: 0.10, droop: 0.05 },
  ];

  if (fillMode) {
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
  } else {
    for (const f of fronds) {
      for (const dir of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(0, f.y * r);
        ctx.quadraticCurveTo(
          dir * f.w * 0.72 * r,
          (f.y - f.h * 0.6) * r,
          dir * f.w * r,
          (f.y + f.droop) * r
        );
        ctx.stroke();
      }
    }
    traceHeartPath(ctx, r, 0, -0.38, 0.21);
    ctx.stroke();
  }
}

function drawSwanShapes(ctx, r, fillMode) {
  // Feathered wing sweeping left/bottom, curved S-neck rising right, mini heart head at top-right!
  if (fillMode) {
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
  } else {
    // Wing arcs
    ctx.beginPath();
    ctx.moveTo(0.14 * r, 0.42 * r);
    ctx.bezierCurveTo(-0.46 * r, 0.54 * r, -0.62 * r, -0.02 * r, -0.12 * r, -0.24 * r);
    ctx.stroke();
    // Neck S-curve
    ctx.beginPath();
    ctx.moveTo(0.14 * r, 0.42 * r);
    ctx.bezierCurveTo(0.46 * r, 0.22 * r, 0.06 * r, -0.18 * r, 0.26 * r, -0.44 * r);
    ctx.stroke();
    // Head circle
    ctx.beginPath();
    ctx.arc(0.34 * r, -0.44 * r, 0.13 * r, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function drawArrow(ctx, x1, y1, x2, y2, headSize) {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  const ang = Math.atan2(y2 - y1, x2 - x1);
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - Math.cos(ang - 0.5) * headSize, y2 - Math.sin(ang - 0.5) * headSize);
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - Math.cos(ang + 0.5) * headSize, y2 - Math.sin(ang + 0.5) * headSize);
  ctx.stroke();
}

export const CAMPAIGN_LEVELS = [
  {
    id: 'dot',
    number: 1,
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
    drawGuide(ctx, r, fill) {
      ctx.strokeStyle = 'rgba(255, 240, 214, 0.34)';
      ctx.lineWidth = Math.max(1.5, r * 0.015);
      ctx.setLineDash([r * 0.04, r * 0.03]);
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.54, 0, Math.PI * 2);
      ctx.stroke();

      ctx.setLineDash([]);
      if (fill < 0.62) {
        ctx.strokeStyle = 'rgba(240, 178, 114, 0.6)';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.14, 0, Math.PI * 1.5);
        ctx.stroke();
      } else {
        ctx.fillStyle = 'rgba(255, 250, 240, 0.55)';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.06, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    getCoachTip(fill) {
      if (fill < 0.60) return 'Pour HIGH (> 2") center to warm the golden base.';
      if (fill < 0.90) return 'Dip LOW (< 2") right in the center to bloom a crisp dot!';
      return 'Cup nearly full — stop before 100% and tap Serve!';
    },
  },
  {
    id: 'heart',
    number: 2,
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
    drawGuide(ctx, r, fill) {
      ctx.strokeStyle = 'rgba(255, 240, 214, 0.34)';
      ctx.lineWidth = Math.max(1.5, r * 0.015);
      ctx.setLineDash([r * 0.04, r * 0.03]);
      traceHeartPath(ctx, r, 0, -0.02, 0.64);
      ctx.stroke();

      ctx.setLineDash([]);
      if (fill < 0.56) {
        ctx.strokeStyle = 'rgba(240, 178, 114, 0.55)';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.14, 0, Math.PI * 1.5);
        ctx.stroke();
      } else if (fill < 0.84) {
        ctx.fillStyle = 'rgba(255, 250, 240, 0.5)';
        ctx.beginPath();
        ctx.arc(0, -0.08 * r, r * 0.055, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.strokeStyle = 'rgba(240, 178, 114, 0.8)';
        ctx.lineWidth = Math.max(2, r * 0.018);
        drawArrow(ctx, 0, -0.34 * r, 0, 0.48 * r, r * 0.08);
      }
    },
    getCoachTip(fill) {
      if (fill < 0.56) return 'Pour HIGH (> 2") center to set the crema base.';
      if (fill < 0.84) return 'Dip LOW (< 2") on the dot to bloom a plump circle.';
      return 'Lift HIGH and glide straight along the arrow to cut the heart!';
    },
  },
  {
    id: 'tulip',
    startAngle: Math.PI,
    number: 3,
    name: '3-Stack Tulip',
    subtitle: 'Layered Push',
    scored: true,
    minStarsToPass: 3,
    renderTargetMask(ctx, size) {
      ctx.clearRect(0, 0, size, size);
      ctx.save();
      ctx.translate(size / 2, size / 2);
      drawTulipShapes(ctx, size * 0.46, true);
      ctx.restore();
    },
    drawGuide(ctx, r, fill) {
      ctx.strokeStyle = 'rgba(255, 240, 214, 0.32)';
      ctx.lineWidth = Math.max(1.5, r * 0.014);
      ctx.setLineDash([r * 0.038, r * 0.03]);
      drawTulipShapes(ctx, r, false);

      ctx.setLineDash([]);
      if (fill >= 0.54 && fill < 0.86) {
        const spots = [
          { y: 0.20, n: '1', active: fill < 0.66 },
          { y: -0.24, n: '2', active: fill >= 0.66 && fill < 0.77 },
          { y: -0.60, n: '3', active: fill >= 0.77 },
        ];
        ctx.font = `700 ${Math.round(r * 0.095)}px -apple-system, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (const s of spots) {
          ctx.beginPath();
          ctx.arc(0, s.y * r, r * 0.075, 0, Math.PI * 2);
          ctx.fillStyle = s.active ? 'rgba(240, 178, 114, 0.82)' : 'rgba(255, 248, 236, 0.25)';
          ctx.fill();
          ctx.fillStyle = s.active ? '#1d1007' : 'rgba(255, 248, 236, 0.85)';
          ctx.fillText(s.n, 0, s.y * r);
        }
      } else if (fill >= 0.86) {
        ctx.strokeStyle = 'rgba(240, 178, 114, 0.8)';
        ctx.lineWidth = Math.max(2, r * 0.018);
        drawArrow(ctx, 0, -0.68 * r, 0, 0.69 * r, r * 0.08);
      }
    },
    getCoachTip(fill) {
      if (fill < 0.54) return 'Pour HIGH (> 2") center to set the crema base.';
      if (fill < 0.86) return 'Dip LOW and stack 3 blobs (1 → 2 → 3), pausing briefly between each.';
      return 'Lift HIGH and pull cleanly through all 3 layers!';
    },
  },
  {
    id: 'rosetta',
    startAngle: Math.PI,
    number: 4,
    name: 'Classic Rosetta',
    subtitle: 'Fern Wiggle',
    scored: true,
    minStarsToPass: 3,
    renderTargetMask(ctx, size) {
      ctx.clearRect(0, 0, size, size);
      ctx.save();
      ctx.translate(size / 2, size / 2);
      drawRosettaShapes(ctx, size * 0.46, true);
      ctx.restore();
    },
    drawGuide(ctx, r, fill) {
      ctx.strokeStyle = 'rgba(255, 240, 214, 0.30)';
      ctx.lineWidth = Math.max(1.5, r * 0.014);
      ctx.setLineDash([r * 0.036, r * 0.028]);
      drawRosettaShapes(ctx, r, false);

      ctx.setLineDash([]);
      if (fill >= 0.54 && fill < 0.86) {
        ctx.strokeStyle = 'rgba(240, 178, 114, 0.65)';
        ctx.lineWidth = Math.max(1.8, r * 0.016);
        ctx.beginPath();
        const steps = 80;
        for (let i = 0; i <= steps; i++) {
          const t = i / steps;
          const y = (-0.08 - t * 0.44) * r;
          const amp = (0.24 - t * 0.13) * r;
          const x = Math.sin(t * Math.PI * 10) * amp;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      } else if (fill >= 0.86) {
        ctx.strokeStyle = 'rgba(240, 178, 114, 0.82)';
        ctx.lineWidth = Math.max(2, r * 0.018);
        drawArrow(ctx, 0, -0.44 * r, 0, 0.56 * r, r * 0.08);
      }
    },
    getCoachTip(fill) {
      if (fill < 0.54) return 'Pour HIGH (> 2") center to set the crema canvas.';
      if (fill < 0.86) return 'Wiggle LOW in place until arcs wrap around the spout, then draw back slowly and pause for the heart.';
      return 'Lift HIGH at the crown and slice straight through the stem!';
    },
  },
  {
    id: 'swan',
    startAngle: Math.PI,
    number: 5,
    name: 'Graceful Swan',
    subtitle: 'Barista Master',
    scored: true,
    asymmetric: true,
    minStarsToPass: 3,
    renderTargetMask(ctx, size) {
      ctx.clearRect(0, 0, size, size);
      ctx.save();
      ctx.translate(size / 2, size / 2);
      drawSwanShapes(ctx, size * 0.46, true);
      ctx.restore();
    },
    drawGuide(ctx, r, fill) {
      ctx.strokeStyle = 'rgba(255, 240, 214, 0.30)';
      ctx.lineWidth = Math.max(1.5, r * 0.014);
      ctx.setLineDash([r * 0.036, r * 0.028]);
      drawSwanShapes(ctx, r, false);

      ctx.setLineDash([]);
      if (fill >= 0.54 && fill < 0.78) {
        ctx.strokeStyle = 'rgba(240, 178, 114, 0.68)';
        ctx.lineWidth = Math.max(1.8, r * 0.015);
        if (fill < 0.68) {
          // Start with a stationary wiggle before retreating up the wing.
          drawArrow(ctx, -0.22 * r, 0.04 * r, 0.11 * r, 0.04 * r, r * 0.06);
        } else {
          drawArrow(ctx, -0.06 * r, 0.02 * r, -0.29 * r, -0.55 * r, r * 0.07);
        }
      } else if (fill >= 0.78) {
        ctx.strokeStyle = 'rgba(240, 178, 114, 0.82)';
        ctx.lineWidth = Math.max(2, r * 0.017);
        ctx.beginPath();
        ctx.moveTo(0.14 * r, 0.40 * r);
        ctx.bezierCurveTo(0.44 * r, 0.20 * r, 0.08 * r, -0.18 * r, 0.30 * r, -0.44 * r);
        ctx.stroke();
      }
    },
    getCoachTip(fill) {
      if (fill < 0.54) return 'Pour HIGH (> 2") center to build a smooth crema canvas.';
      if (fill < 0.68) return 'Dip LOW and wiggle in place for the base, then pause for a round body.';
      if (fill < 0.78) return 'Draw back with smaller wiggles, then cut down the inside of the wing.';
      return 'Trace the S-neck up the right side, drop a tiny head, and flick the beak!';
    },
  },
];

export const FREE_POUR_LEVEL = {
  id: 'freepour',
  number: 0,
  name: 'Free Pour Lab',
  subtitle: 'Sandbox',
  scored: false,
  minStarsToPass: 0,
  renderTargetMask: null,
  drawGuide: null,
  getCoachTip(fill) {
    if (fill > 0.99) return 'Cup brimming! Tap Reset for a fresh espresso shot.';
    return 'Free pour sandbox — open ⚙ Physics Lab anytime to tune the milk live.';
  },
};

export const ALL_LEVELS = [...CAMPAIGN_LEVELS, FREE_POUR_LEVEL];
