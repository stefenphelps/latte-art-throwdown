// Barista Pattern Scoring & Thumbnail Rendering

/**
 * Render the level's target pattern as a realistic miniature latte thumbnail
 * AND return its float foam mask [0..1] for scoring.
 */
export function buildTargetMask(level, size = 128) {
  const off = document.createElement('canvas');
  off.width = size;
  off.height = size;
  const ctx = off.getContext('2d');
  level.renderTargetMask(ctx, size);

  const img = ctx.getImageData(0, 0, size, size).data;
  const mask = new Float32Array(size * size);
  for (let i = 0; i < size * size; i++) {
    mask[i] = img[i * 4] / 255;
  }
  return mask;
}

export function drawMaskAsLatte(canvas, foamMask, size = 128) {
  const ctx = canvas.getContext('2d');
  const imgData = ctx.createImageData(size, size);
  const out = imgData.data;
  const half = size / 2;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = y * size + x;
      const dx = (x - half) / half;
      const dy = (y - half) / half;
      const r = Math.hypot(dx, dy);
      const o = idx * 4;
      if (r > 1.0) {
        out[o + 3] = 0;
        continue;
      }
      const f = foamMask[idx];
      // Blend rich golden crema -> warm microfoam
      const red = Math.round(162 + (250 - 162) * f);
      const grn = Math.round(98 + (242 - 98) * f);
      const blu = Math.round(48 + (228 - 48) * f);
      out[o] = red;
      out[o + 1] = grn;
      out[o + 2] = blu;
      out[o + 3] = 255;
    }
  }
  ctx.putImageData(imgData, 0, 0);
}

export function drawSnapshotAsLatte(canvas, snapshot) {
  const { size, data } = snapshot;
  const ctx = canvas.getContext('2d');
  const imgData = ctx.createImageData(size, size);
  const out = imgData.data;
  const half = size / 2;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = y * size + x;
      const dx = (x - half) / half;
      const dy = (y - half) / half;
      const o = idx * 4;
      if (Math.hypot(dx, dy) > 1.0) {
        out[o + 3] = 0;
        continue;
      }
      const foam = data[o] / 255;
      const crema = data[o + 1] / 255;
      const milkBase = data[o + 2] / 255;

      // Match display shader palette
      const eR = 46 + (143 - 46) * crema;
      const eG = 20 + (74 - 20) * crema;
      const eB = 9 + (28 - 9) * crema;

      const cR = eR + (191 - eR) * milkBase * 0.85;
      const cG = eG + (120 - eG) * milkBase * 0.85;
      const cB = eB + (61 - eB) * milkBase * 0.85;

      const fCurve = Math.max(0, Math.min(1, (foam - 0.03) / 0.88));
      out[o] = Math.round(cR + (251 - cR) * fCurve);
      out[o + 1] = Math.round(cG + (244 - cG) * fCurve);
      out[o + 2] = Math.round(cB + (232 - cB) * fCurve);
      out[o + 3] = 255;
    }
  }
  ctx.putImageData(imgData, 0, 0);
}

// Compare light and dark parts of the design at equal distances from the
// center. A plain round bloom has no such contrast, regardless of its size.
function interiorContrast(foam, target, size) {
  const center = (size-1)/2;
  const rings = Array.from({length:Math.ceil(size*0.34)}, () => ({
    milk:0, coffee:0, light:0, dark:0,
  }));
  for (let y=0; y<size; y++) {
    for (let x=0; x<size; x++) {
      const ring = rings[Math.floor(Math.hypot(x-center,y-center))];
      if (!ring) continue;
      const i = y*size+x;
      if (target[i] > 0.8) {
        ring.milk += foam[i];
        ring.light++;
      } else if (target[i] < 0.2) {
        ring.coffee += foam[i];
        ring.dark++;
      }
    }
  }
  let contrast = 0, weight = 0;
  for (const {milk,coffee,light,dark} of rings) {
    const w = Math.min(light,dark);
    if (!w) continue;
    contrast += w * (milk/light - coffee/dark);
    weight += w;
  }
  return Math.max(0, Math.min(1,contrast / Math.max(weight,1) / 0.20));
}

function rotateFoamMask(src, size, angleRad) {
  if (angleRad === 0) return src;
  const out = new Float32Array(size * size);
  if (Math.abs(angleRad - Math.PI) < 1e-6) {
    for (let y = 0; y < size; y++) {
      const sy = size - 1 - y;
      for (let x = 0; x < size; x++) {
        out[y * size + x] = src[sy * size + (size - 1 - x)];
      }
    }
    return out;
  }
  const c = Math.cos(angleRad);
  const s = Math.sin(angleRad);
  const half = (size - 1) / 2;
  for (let y = 0; y < size; y++) {
    const dy = y - half;
    for (let x = 0; x < size; x++) {
      const dx = x - half;
      const sx = half + dx * c + dy * s;
      const sy = half - dx * s + dy * c;
      const ix = Math.floor(sx);
      const iy = Math.floor(sy);
      if (ix < 0 || ix >= size - 1 || iy < 0 || iy >= size - 1) continue;
      const fx = sx - ix;
      const fy = sy - iy;
      const row0 = iy * size + ix;
      const row1 = row0 + size;
      const top = src[row0] * (1 - fx) + src[row0 + 1] * fx;
      const bot = src[row1] * (1 - fx) + src[row1 + 1] * fx;
      out[y * size + x] = top * (1 - fy) + bot * fy;
    }
  }
  return out;
}

/**
 * Evaluate player's pour against the level's target latte art.
 * Checks natural pour orientations (0°, 180°, ±12°) so pouring upright on screen
 * or comfortably rotating the cup never unfairly penalizes great latte art.
 */
export function scoreLatteArt(snapshot, level, fillLevel) {
  const size = snapshot.size;
  const target = buildTargetMask(level, size);
  const data = snapshot.data;

  const baseFoam = new Float32Array(size * size);
  const half = size / 2;
  const inside = new Uint8Array(size * size);

  let foamSum = 0;
  let highFoamPixels = 0;
  let darkCanvasPixels = 0;
  let insideCount = 0;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = y * size + x;
      const dx = (x - half) / half;
      const dy = (y - half) / half;
      if (dx * dx + dy * dy <= 0.92 * 0.92) {
        inside[idx] = 1;
        insideCount++;
        const f = data[idx * 4] / 255;
        baseFoam[idx] = f;
        foamSum += f;
        if (f > 0.62) highFoamPixels++;
        if (f < 0.22) darkCanvasPixels++;
      }
    }
  }

  // 1. Shape Match (Soft IoU with ±6px translation & gentle orientation tolerance)
  let bestIou = 0;
  let bestShapeScore = -1;
  let bestDetail = 1;
  let playerFoam = baseFoam;
  const offsets = [-6, -3, 0, 3, 6];
  const angles = [0, Math.PI, -0.21, 0.21, Math.PI - 0.21, Math.PI + 0.21];
  for (const ang of angles) {
    const candidate = rotateFoamMask(baseFoam, size, ang);
    let candIou = 0;
    for (const oy of offsets) {
      for (const ox of offsets) {
        let inter = 0;
        let union = 0;
        for (let y = 0; y < size; y++) {
          const py = y + oy;
          if (py < 0 || py >= size) continue;
          for (let x = 0; x < size; x++) {
            const px = x + ox;
            if (px < 0 || px >= size) continue;
            const tIdx = y * size + x;
            if (!inside[tIdx]) continue;
            const pVal = Math.min(1, candidate[py * size + px] * 1.1);
            const tVal = target[tIdx];
            inter += Math.min(pVal, tVal);
            union += Math.max(pVal, tVal);
          }
        }
        const iou = union > 1 ? inter / union : 0;
        if (iou > candIou) candIou = iou;
      }
    }
    const candDetail = level.scoreDetail ? interiorContrast(candidate, target, size) : 1;
    const candOverlap = Math.max(0, Math.min(100, Math.round(Math.pow(candIou / 0.65, 0.82) * 100)));
    const candScore = Math.round(candOverlap * candDetail);
    if (candScore > bestShapeScore || (candScore === bestShapeScore && candIou > bestIou)) {
      bestShapeScore = candScore;
      bestIou = candIou;
      bestDetail = candDetail;
      playerFoam = candidate;
    }
  }

  const detail = bestDetail;
  const shapeScore = Math.max(0, bestShapeScore);

  // 2. Contrast & Definition Score (bright crisp microfoam against rich crema canvas)
  const foamRatio = highFoamPixels / Math.max(insideCount, 1);
  const cremaRatio = darkCanvasPixels / Math.max(insideCount, 1);
  let contrastRaw = 0;
  if (foamSum > 30) {
    // Healthy latte art has ~12%-52% bright white foam AND >=35% clean dark crema border
    const whiteOk = Math.min(1, foamRatio / 0.14) * Math.max(0, 1 - Math.max(0, foamRatio - 0.56) * 2.2);
    const darkOk = Math.min(1, cremaRatio / 0.36);
    contrastRaw = Math.max(0, whiteOk * 0.55 + darkOk * 0.45);
  }
  const contrastScore = Math.max(0, Math.min(100, Math.round(contrastRaw * 100)));

  // 3. Symmetry Score (Left-right mirror agreement, gated by having a real figure/ground pattern)
  let symDiff = 0;
  let symEnergy = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < half; x++) {
      const idxL = y * size + x;
      const idxR = y * size + (size - 1 - x);
      if (!inside[idxL]) continue;
      const L = playerFoam[idxL];
      const R = playerFoam[idxR];
      symDiff += Math.abs(L - R);
      symEnergy += L + R;
    }
  }
  const rawSym = symEnergy > 25 ? 1 - symDiff / (symEnergy + 1e-5) : 0;
  const patternGate = Math.min(1, contrastRaw * 1.45);
  const symmetryScore = Math.max(0, Math.min(100, Math.round(Math.pow(Math.max(0, rawSym), 0.75) * patternGate * 100)));

  // 4. Fill Level Score (ideal 88%..99%)
  let fillScore = 100;
  if (fillLevel < 0.88) {
    fillScore = Math.max(20, Math.round(100 - (0.88 - fillLevel) * 180));
  } else if (fillLevel > 1.0) {
    fillScore = Math.max(30, Math.round(100 - (fillLevel - 1.0) * 600));
  }

  // Weighted Barista Total (asymmetric shapes like Swan weight Shape & Contrast higher)
  const total = level.asymmetric
    ? Math.round(shapeScore * 0.62 + contrastScore * 0.24 + fillScore * 0.14)
    : Math.round(
        shapeScore * 0.50 +
        contrastScore * 0.20 +
        symmetryScore * 0.18 +
        fillScore * 0.12
      );

  // 5-Star Scale (need >= 3 of 5 stars to pass & unlock the next World Map level!)
  let stars = 0;
  if (total >= 88) stars = 5;
  else if (total >= 76) stars = 4;
  else if (total >= 62) stars = 3;
  else if (total >= 45) stars = 2;
  else if (total >= 26) stars = 1;

  const passed = stars >= (level.minStarsToPass ?? 3);

  let note = 'Dip the pitcher within 2" after setting the base so crisp white microfoam floats on top.';
  if (fillLevel > 1.0) {
    note = 'Watch the rim! Overfilling spills the mug — ease off pouring around 94%.';
  } else if (detail < 0.65 && !passed) {
    note = 'Leave a little more coffee showing between the white shapes. Pause the pour as you reposition.';
  } else if (fillLevel < 0.78 && stars >= 3) {
    note = stars === 5
      ? 'Clean art! Pour a little more milk next time (88–98% fill) for a brimming café cup.'
      : 'Nice pattern! Fill the cup closer to 88–98% for an even higher score.';
  } else if (stars === 5) {
    note = 'Barista perfection! Café-grade contrast, silky balance, and clean finish.';
  } else if (stars === 4) {
    note = 'Delicious pour! Great definition and structure — café-ready craft!';
  } else if (stars === 3) {
    note = 'Solid café pour! Dial in symmetry and fill to push for 5 stars.';
  } else if (stars === 2) {
    note = 'Getting close! Score at least 3 of 5 stars to unlock the next café.';
  } else {
    note = 'Score at least 3 of 5 stars to pass. Pour HIGH to set the base, then dip LOW (< 2") to draw!';
  }

  return {
    total,
    stars,
    maxStars: 5,
    passed,
    note,
    targetMask: target,
    metrics: [
      { label: 'Shape', value: `${shapeScore}%` },
      { label: 'Contrast', value: `${contrastScore}%` },
      { label: 'Balance', value: `${symmetryScore}%` },
      { label: 'Fill', value: `${Math.min(100, Math.round(fillLevel * 100))}%` },
    ],
  };
}
