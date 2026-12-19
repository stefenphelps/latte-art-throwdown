// Temporary automated 8-panel physics visual benchmark (?bench=1)
// Drives 100% real PointerEvents through PitcherController & MilkFluidEngine and renders a crisp 4x2 contact sheet.

export async function runPhysicsBenchmark(lab) {
  const stage = document.getElementById('cupStage');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFrames = async (n = 3) => {
    for (let i = 0; i < n; i++) await new Promise((r) => requestAnimationFrame(r));
  };

  let lastX = 0;
  let lastY = 0;

  function emit(type, cx, cy) {
    const p = lab.projectCup(cx, cy);
    stage.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        pointerId: 1,
        pointerType: 'mouse',
        button: 0,
        buttons: type === 'pointerup' ? 0 : type === 'pointerdown' ? 1 : 0,
        clientX: p.x,
        clientY: p.y,
      })
    );
    lastX = cx;
    lastY = cy;
  }

  async function holdPour(cx, cy, ms, h, flow, settleH = true) {
    lab.setHeight(h);
    lab.setFlow(flow);
    emit('pointermove', cx, cy);
    await sleep(settleH ? 180 : 50);
    emit('pointerdown', cx, cy);
    await sleep(ms);
    emit('pointerup', cx, cy);
    await sleep(80);
  }

  async function strokePour(fn, ms, h, flow, settleH = true) {
    lab.setHeight(h);
    lab.setFlow(flow);
    const [x0, y0] = fn(0);
    emit('pointermove', x0, y0);
    await sleep(settleH ? 190 : 50);
    emit('pointerdown', x0, y0);
    const tStart = performance.now();
    while (true) {
      const elapsed = performance.now() - tStart;
      const t = Math.min(1, elapsed / ms);
      const [x, y] = fn(t);
      emit('pointermove', x, y);
      if (t >= 1) break;
      await new Promise((r) => requestAnimationFrame(r));
    }
    const [xe, ye] = fn(1);
    emit('pointerup', xe, ye);
    await sleep(80);
  }

  async function spinTo(deg) {
    lab.setCupAngle(deg);
    await sleep(340);
  }

  // Status banner while running
  const banner = document.createElement('div');
  banner.id = 'benchBanner';
  banner.style.cssText =
    'position:fixed;top:12px;left:50%;transform:translateX(-50%);background:rgba(0,0,0,0.82);color:#fff;padding:8px 16px;border-radius:999px;font:600 13px system-ui,sans-serif;z-index:99998;';
  banner.textContent = 'Running 8-panel physics benchmark...';
  document.body.appendChild(banner);

  lab.openFreePour();
  await waitFrames(6);
  const results = [];

  async function snap(label) {
    await sleep(240);
    const st = lab.getState();
    const url = lab.snapshotOverhead();
    const tag = `${label} · ${Math.round(st.fillLevel * 100)}%${st.overfilled ? ' SPILL!' : ''}`;
    results.push({ label: tag, url, fill: st.fillLevel, overfilled: st.overfilled });
    banner.textContent = `Captured ${results.length}/8: ${tag}`;
  }

  // 1. DOT (stationary low pour -> perfect centered round circle)
  lab.reset();
  await holdPour(0, 0, 850, 0.85, 0.78);
  await holdPour(0, 0, 1450, 0.06, 0.78);
  await snap('1. Dot');

  // 2. CLASSIC HEART (normal full pull-through cut, top -> bottom)
  lab.reset();
  await holdPour(0, 0, 850, 0.85, 0.78);
  await holdPour(0, 0, 1750, 0.06, 0.82);
  await strokePour((t) => [0, -0.62 + t * 1.32], 650, 0.88, 0.84);
  await snap('2. Heart (T→B)');

  // 3. CLASSIC HEART (slow cut, bottom -> top)
  lab.reset();
  await holdPour(0, 0, 850, 0.85, 0.78);
  await holdPour(0, 0, 1750, 0.06, 0.82);
  await strokePour((t) => [0, 0.62 - t * 1.32], 1450, 0.88, 0.84);
  await snap('3. Heart (slow B→T)');

  // 4. 4-STACK WINGED TULIP (real drop-and-push choreography matching the 6-panel photo!)
  lab.reset();
  await holdPour(0, 0, 750, 0.85, 0.78);
  // Layer 1: wide winged base (wiggle gently + push forward toward far rim)
  await strokePour((t) => [Math.sin(t * Math.PI * 8) * 0.22, 0.04 - t * 0.34], 950, 0.06, 0.78);
  // Layer 2: drop in fresh crema at y=+0.18, push smoothly forward into Layer 1 (no dead-still stall!)
  await strokePour((t) => [Math.sin(t * Math.PI * 2) * 0.04, 0.20 - t * 0.22], 520, 0.06, 0.74, false);
  // Layer 3: drop in fresh crema at y=+0.42, push smoothly forward into Layer 2
  await strokePour((t) => [Math.sin(t * Math.PI * 2) * 0.03, 0.42 - t * 0.18], 420, 0.06, 0.70, false);
  // Layer 4: crisp small top heart near pitcher rim
  await holdPour(0, 0.58, 300, 0.06, 0.62, false);
  // High pull-through straight forward (bottom -> top)
  await strokePour((t) => [0, 0.74 - t * 1.52], 740, 0.88, 0.78);
  await snap('4. Winged Tulip');

  // 5. CLASSIC ROSETTA (rapid crisp wiggle while retreating backward + pause top heart + high stem cut)
  lab.reset();
  await holdPour(0, 0, 750, 0.85, 0.78);
  // Wiggle 10 lush swings while steadily retreating backward from y=-0.28 down to y=+0.44
  await strokePour(
    (t) => [Math.sin(t * Math.PI * 14) * (0.28 - 0.10 * t), -0.28 + t * 0.72],
    2200,
    0.06,
    0.72
  );
  // Pause plump crown heart at y=+0.56
  await holdPour(0, 0.56, 380, 0.06, 0.66, false);
  // High thin stem cut straight up through all leaves
  await strokePour((t) => [0, 0.72 - t * 1.50], 780, 0.88, 0.74);
  await snap('5. Rosetta');

  // 6. GRACEFUL SWAN (half-rosetta curved wing -> fine trickle S-neck -> tiny heart head + connected beak!)
  lab.reset();
  await holdPour(0, 0, 750, 0.85, 0.78);
  // Half-rosetta wing sweeping down-right from upper-left to bottom-center
  await strokePour(
    (t) => [-0.26 + t * 0.28 + Math.sin(t * Math.PI * 10) * 0.22, -0.26 + t * 0.70],
    1700,
    0.06,
    0.70
  );
  // Fine trickle S-neck sweeping up-right (Digit1 = 0.30!)
  await strokePour(
    (t) => {
      const x = 0.04 + 0.34 * Math.sin(t * Math.PI * 0.90) + 0.06 * t;
      const y = 0.44 - t * 0.88;
      return [x, y];
    },
    1150,
    0.06,
    0.30
  );
  // Tiny heart head pause at top of neck + quick lifted beak flick right
  const hx = 0.04 + 0.34 * Math.sin(Math.PI * 0.90) + 0.06;
  await holdPour(hx, -0.44, 380, 0.06, 0.44, false);
  await strokePour((t) => [hx - 0.03 + t * 0.24, -0.44 + t * 0.06], 280, 0.88, 0.36);
  await snap('6. Swan');

  // 7. BUTTERFLY (pure free-pour: 4 rotated fanned wings + trickle C/J antennae + thorax/head + 2x3 corner dots!)
  lab.reset();
  await holdPour(0, 0, 750, 0.85, 0.78);
  // Upper-left forewing
  await spinTo(46);
  await strokePour((t) => [Math.sin(t * Math.PI * 10) * 0.19, -0.60 + t * 0.42], 1050, 0.06, 0.62);
  // Upper-right forewing
  await spinTo(-46);
  await strokePour((t) => [Math.sin(t * Math.PI * 10) * 0.19, -0.60 + t * 0.42], 1050, 0.06, 0.62);
  // Lower-left hindwing
  await spinTo(126);
  await strokePour((t) => [Math.sin(t * Math.PI * 8) * 0.14, -0.52 + t * 0.32], 780, 0.06, 0.52);
  // Lower-right hindwing
  await spinTo(-126);
  await strokePour((t) => [Math.sin(t * Math.PI * 8) * 0.14, -0.52 + t * 0.32], 780, 0.06, 0.52);
  // Return to 0° for thorax, head, curled antennae, and 2x3 accent dot clusters
  await spinTo(0);
  await holdPour(0, 0.04, 520, 0.06, 0.54); // thorax dome
  await holdPour(0, -0.18, 380, 0.06, 0.42, false); // head dome
  // Left & right curled C/J antennae arching up cleanly into open top crema
  await strokePour(
    (t) => [-0.04 - 0.17 * Math.sin(t * Math.PI * 0.98) - 0.08 * t, -0.26 - 0.38 * Math.sin(t * Math.PI * 0.76)],
    780,
    0.06,
    0.32,
    false
  );
  await strokePour(
    (t) => [0.04 + 0.17 * Math.sin(t * Math.PI * 0.98) + 0.08 * t, -0.26 - 0.38 * Math.sin(t * Math.PI * 0.76)],
    780,
    0.06,
    0.32,
    false
  );
  // Two crisp triangular clusters of 3 accent micro-dots in open bottom crema
  for (const [dx, dy] of [
    [-0.14, 0.52],
    [0.0, 0.62],
    [0.14, 0.52],
    [-0.64, -0.02],
    [-0.58, 0.10],
    [0.64, -0.02],
  ]) {
    await holdPour(dx, dy, 240, 0.06, 0.34, false);
  }
  await snap('7. Butterfly');

  // 8. HIGH-POUR SUBDUCTION (start at same fill base -> big white dot -> hold HIGH stationary over center!)
  lab.reset();
  await holdPour(0, 0, 1400, 0.85, 0.80); // high base to ~60% (0% white foam!)
  await holdPour(0, 0, 1750, 0.06, 0.84); // big white dot
  await holdPour(0, 0, 1250, 0.90, 0.88); // hold HIGH stationary right over white center -> shrinks/clears!
  await snap('8. High Subduction');

  banner.remove();

  // Render crisp 4x2 contact sheet covering the viewport
  const c = document.createElement('canvas');
  c.id = 'benchSheet';
  const cw = 320;
  const ch = 320;
  c.width = cw * 4;
  c.height = ch * 2;
  c.style.cssText =
    'position:fixed;inset:0;width:100vw;height:100vh;object-fit:contain;background:#14110f;z-index:99999;';
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#14110f';
  ctx.fillRect(0, 0, c.width, c.height);

  for (let i = 0; i < results.length; i++) {
    const img = new Image();
    img.src = results[i].url;
    await img.decode();
    const col = i % 4;
    const row = Math.floor(i / 4);
    const s = Math.min(img.width, img.height);
    const crop = s * 0.66;
    const ox = img.width * 0.5 - crop * 0.5;
    const oy = img.height * 0.48 - crop * 0.5;
    ctx.drawImage(img, ox, oy, crop, crop, col * cw, row * ch, cw, ch);
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 2;
    ctx.strokeRect(col * cw, row * ch, cw, ch);
    ctx.fillStyle = 'rgba(0,0,0,0.72)';
    ctx.fillRect(col * cw + 6, row * ch + 6, cw - 12, 26);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 14px system-ui, sans-serif';
    ctx.fillText(results[i].label, col * cw + 14, row * ch + 24);
  }
  document.body.appendChild(c);
  document.title = 'BENCH_DONE ' + results.map((r) => `${Math.round(r.fill * 100)}%`).join(',');
  try {
    await fetch('/__bench', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        png: c.toDataURL('image/png'),
        meta: {
          title: document.title,
          results: results.map((r) => ({ label: r.label, fill: r.fill, overfilled: r.overfilled })),
        },
      }),
    });
  } catch (_) {}
}
