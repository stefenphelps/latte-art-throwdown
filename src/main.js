// Crema Lab — Candy-Crush World Map + Zero-UI Realistic 3D Café Tabletop

import {
  CAMERA_PRESETS,
  CAMERA_SLIDERS,
  DEFAULT_PHYSICS,
  INITIAL_FILL,
  heightNormToInches,
  PHYSICS_PRESETS,
  PHYSICS_SLIDERS,
} from './physicsConfig.js';
import { cupScreenToViewportNorm, updateCameraFromPhysics } from './cup3d.js';
import { MilkFluidEngine } from './fluidEngine.js';
import { PitcherController } from './pitcherControls.js';
import { OverlayRenderer } from './overlayRenderer.js';
import { CAMPAIGN_LEVELS, FREE_POUR_LEVEL } from './levels.js';
import {
  buildTargetMask,
  drawMaskAsLatte,
  drawSnapshotAsLatte,
  scoreLatteArt,
} from './scoring.js';
import { setupSound, setAmbience, pourSound, sound } from './sound.js';
import { paintCounter } from './counter.js';
import { shops, logoFor } from './cafeArt.js';
import { ProgressionStore, setupCasting, renderWorldMap, baristaSprite } from './worldMap.js';

const physics = { ...DEFAULT_PHYSICS };
const progress = new ProgressionStore();

let activePresetKey = 'silky';
let activeCameraPresetId = 'youtube';
let activeView = 'map'; // 'map' | 'game'
let currentLevel = CAMPAIGN_LEVELS[0];
let fillLevel = INITIAL_FILL;
let hasOverfilled = false;
let spillAmount = 0;
let overflowModalTimer = null;
let mapToastTimer = null;
let lastFrameTime = performance.now();

// DOM References — World Map
const mapView = document.getElementById('mapView');
const worldMapScroll = document.getElementById('worldMapScroll');
const mapTotalStars = document.getElementById('mapTotalStars');
const mapToast = document.getElementById('mapToast');
const btnFreePour = document.getElementById('btnFreePour');

// DOM References — Zero-UI Immersive Stage
const gameView = document.getElementById('gameView');
const cupStage = document.getElementById('cupStage');
const fluidCanvas = document.getElementById('fluidCanvas');
const overlayCanvas = document.getElementById('overlayCanvas');

const btnBackMap = document.getElementById('btnBackMap');
const preview = document.getElementById('levelPreview');
const previewArt = document.getElementById('previewArt');
const btnMode = document.getElementById('btnMode');
const modeIconEl = document.getElementById('modeIcon');
const btnCalibrate = document.getElementById('btnCalibrate');
const btnReset = document.getElementById('btnReset');
const btnPhysics = document.getElementById('btnPhysics');
const controlWhisper = document.getElementById('controlWhisper');
const btnServe = document.getElementById('btnServe');

// Physics & Camera Lab Drawer
const physicsDrawer = document.getElementById('physicsDrawer');
const btnClosePhysics = document.getElementById('btnClosePhysics');
const cameraPresetRowEl = document.getElementById('cameraPresetRow');
const cameraSlidersEl = document.getElementById('cameraSliders');
const presetRowEl = document.getElementById('presetRow');
const physicsSlidersEl = document.getElementById('physicsSliders');
const btnCopyConfig = document.getElementById('btnCopyConfig');
const btnResetPhysics = document.getElementById('btnResetPhysics');

// Modals
const gyroModal = document.getElementById('gyroModal');
const gyroModalMsg = document.getElementById('gyroModalMsg');
const btnEnableGyro = document.getElementById('btnEnableGyro');
const btnCancelGyro = document.getElementById('btnCancelGyro');

const scoreModal = document.getElementById('scoreModal');
const scoreLevelNameEl = document.getElementById('scoreLevelName');
const scoreStarsEl = document.getElementById('scoreStars');
const scoreStatusEl = document.getElementById('scoreStatus');
const scoreTotalEl = document.getElementById('scoreTotal');
const scoreNoteEl = document.getElementById('scoreNote');
const scoreYoursCanvas = document.getElementById('scoreYoursCanvas');
const scoreTargetCanvas = document.getElementById('scoreTargetCanvas');
const scoreBreakdownEl = document.getElementById('scoreBreakdown');
const btnModalMap = document.getElementById('btnModalMap');
const btnRetryLevel = document.getElementById('btnRetryLevel');
const btnNextLevel = document.getElementById('btnNextLevel');

// Initialize WebGL2 Fluid Engine, Overlay & Pitcher Controls
let engine;
try {
  engine = new MilkFluidEngine(fluidCanvas, physics);
} catch (err) {
  console.error(err);
  throw err;
}

const phone = navigator.maxTouchPoints > 0 && matchMedia('(pointer: coarse)').matches;
const ar = window.webkit?.messageHandlers?.worldTracking;
const trackingInfo = document.getElementById('trackingInfo');
const trackingHint = document.getElementById('trackingHint');
const centerWorld = document.getElementById('centerWorld');
let preferMotion = (ar || phone) && !new URLSearchParams(location.search).has('bench');
const heightControl = document.getElementById('touchHeight');
const heightRange = document.getElementById('heightRange');
const heightValue = document.getElementById('heightValue');
const aimDot = document.getElementById('aimDot');
const flowValue = document.getElementById('flowValue');
const gyroInstructions = gyroModalMsg.textContent;
const overlay = new OverlayRenderer(overlayCanvas);
const pitcher = new PitcherController(cupStage, physics, {
  onStateChange: syncControlUI,
  onFirstPour: () => {
    controlWhisper.classList.add('faded');
  },
  onGyroError: (msg) => {
    preferMotion = false;
    if (phone && gyroModal.hidden) {
      controlWhisper.textContent = msg + ' Drag to pour. Use the height slider for foam.';
      return;
    }
    gyroModalMsg.textContent = msg;
    gyroModal.hidden = false;
  },
});

function resizeCanvases() {
  if (activeView !== 'game') return;
  const rect = cupStage.getBoundingClientRect();
  if (rect.width < 10 || rect.height < 10) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  engine.resize(Math.round(rect.width * dpr), Math.round(rect.height * dpr));
  overlay.resize(rect.width, rect.height, dpr);
}

const resizeObserver = new ResizeObserver(resizeCanvases);
resizeObserver.observe(cupStage);

// ==================== VIEW NAVIGATION (MAP <-> GAME) ====================
function showMapToast(msg) {
  mapToast.textContent = msg;
  mapToast.hidden = false;
  if (mapToastTimer) clearTimeout(mapToastTimer);
  mapToastTimer = setTimeout(() => {
    mapToast.hidden = true;
  }, 2400);
}

function refreshWorldMap(journey) {
  renderWorldMap({
    journey,
    containerEl: worldMapScroll,
    totalStarsEl: mapTotalStars,
    progress,
    onSelectLevel: previewLevel,
    onLockedTap: (lvl, prevLvl) => {
      showMapToast(`Earn at least 3★ on ${prevLvl.name} to unlock ${lvl.name}!`);
    },
  });
}

function stopMotion() {
  if (pitcher.world) ar.postMessage('stop');
  pitcher.disableGyroMode();
}

function startWorld() {
  preferMotion = true;
  pitcher.enableWorldMode();
  ar.postMessage('start');
}

if (ar) {
  btnMode.title = 'Switch AR tracking / touch';
  window.cremaPose = data => {
    if (!pitcher.world) return;
    if (Array.isArray(data) || data === 'limited') {
      pitcher.world.receive(data, performance.now());
      return;
    }
    preferMotion = false;
    stopMotion();
    controlWhisper.classList.remove('faded');
    controlWhisper.textContent = data === 'denied'
      ? 'Enable Camera in Settings for AR. Drag to pour with touch.'
      : 'AR tracking unavailable. Drag to pour with touch.';
  };
}

function showWorldMap() {
  pourSound(0);
  setAmbience(null);
  mapView.inert = !document.getElementById('casting').hidden;
  document.body.classList.remove('playing');
  activeView = 'map';
  stopMotion();
  gyroModal.hidden = true;
  scoreModal.hidden = true;
  physicsDrawer.hidden = true;
  btnPhysics.classList.remove('active');
  gameView.hidden = true;
  mapView.hidden = false;
  refreshWorldMap();
}

function previewLevel(level) {
  preview.dataset.theme = shops[level.number-1][4] ?? '';
  const logo = logoFor(preview.dataset.theme);
  const mark = document.getElementById('previewLogo');
  mark.hidden = !logo;
  if (logo) mark.src = logo;
  document.getElementById('previewShop').textContent = level.number + ' · ' + shops[level.number-1][0];
  document.getElementById('previewTitle').textContent = level.name;
  document.getElementById('previewHint').textContent = level.hint;
  previewArt.setAttribute('aria-label', level.name + ' target');
  drawMaskAsLatte(previewArt, buildTargetMask(level, previewArt.width), previewArt.width);
  document.getElementById('previewStart').onclick = () => {
    preview.close();
    openLevel(level);
  };
  preview.showModal();
}

document.getElementById('previewBack').onclick = () => preview.close();

function openLevel(level) {
  document.getElementById('casting').hidden = true;
  document.body.classList.add('playing');
  sound('enter');
  setAmbience(level.id);
  currentLevel = level;
  const [cafe, color, , , theme = ''] = shops[level.number-1] ?? ['Crema Lab','#236658'];
  gameView.dataset.theme = theme;
  engine.shopTheme = theme;
  const rgb = hex => hex.slice(1).match(/../g).map(channel => parseInt(channel,16)/255);
  engine.shopColor = rgb(color);
  const enamel = {
    wawa:'#c92935', starbucks:'#00754a', tiger:'#fd661b', perc:'#ff99cc',
    valor:'#3e59a1', buddy:'#919da9', foxtail:'#e8bb83', onyx:'#af8e38',
  };
  engine.pitcherColor = rgb(enamel[theme] ?? '#000000');
  const mark = document.getElementById('previewLogo');
  const logo = logoFor(theme);
  const badgeLogo = document.getElementById('cafeLogo');
  badgeLogo.hidden = !logo;
  if (logo) {
    badgeLogo.src = logo;
    badgeLogo.alt = cafe;
  }
  const paint = () => {
    if (currentLevel !== level || activeView !== 'game') return;
    const counter = paintCounter(level,logo && mark.naturalWidth ? mark : null);
    try {
      engine.setCounter(counter);
    } catch (error) {
      // Some file-based web views disallow canvas uploads containing images.
      if (error.name !== 'SecurityError') throw error;
      engine.setCounter(paintCounter(level, null));
    }
  };
  document.getElementById('pourBarista').innerHTML = baristaSprite();
  document.getElementById('cafeName').textContent = cafe;
  document.getElementById('pourName').textContent = level.scored ? level.number+' · '+level.name : 'Free Pour';
  pitcher.cupAngle = pitcher.targetCupAngle = level.startAngle ?? 0;
  activeView = 'game';
  if (level.scored) {
    paint();
    if (logo && !mark.complete) mark.addEventListener('load',paint,{once:true});
  } else engine.setCounter(null);
  mapView.hidden = true;
  gameView.hidden = false;
  resetCup();
  if (preferMotion && !pitcher.gyroActive) {
    if (ar) startWorld();
    else void pitcher.enableGyroMode();
  }
  requestAnimationFrame(resizeCanvases);
}

function resetCup() {
  if (overflowModalTimer) {
    clearTimeout(overflowModalTimer);
    overflowModalTimer = null;
  }
  fillLevel = INITIAL_FILL;
  hasOverfilled = false;
  spillAmount = 0;
  scoreModal.hidden = true;
  scoreTotalEl.classList.remove('is-loss');
  btnServe.hidden = true;
  controlWhisper.classList.remove('faded');
  engine.reset();
  pitcher.resetPosition();
  syncControlUI();
}

// ==================== CAMERA & MILK PHYSICS LAB DRAWER ====================
const sliderInputs = new Map();

function appendSliderGroup(targetEl, defs, isCamera) {
  targetEl.innerHTML = '';
  for (const def of defs) {
    const item = document.createElement('div');
    item.className = 'slider-item';

    const top = document.createElement('div');
    top.className = 'slider-top';
    const label = document.createElement('span');
    label.textContent = def.label;
    const valEl = document.createElement('strong');
    valEl.textContent = formatVal(physics[def.key], def.step, isCamera && def.key.includes('Deg'));
    top.append(label, valEl);

    const input = document.createElement('input');
    input.type = 'range';
    input.min = String(def.min);
    input.max = String(def.max);
    input.step = String(def.step);
    input.value = String(physics[def.key]);

    input.addEventListener('input', () => {
      const v = Number(input.value);
      physics[def.key] = v;
      valEl.textContent = formatVal(v, def.step, isCamera && def.key.includes('Deg'));
      if (isCamera) {
        activeCameraPresetId = '';
        updateCameraFromPhysics(physics);
      } else {
        activePresetKey = '';
      }
      syncPresetChips();
    });

    const desc = document.createElement('div');
    desc.className = 'slider-desc';
    desc.textContent = def.desc;

    item.append(top, input, desc);
    targetEl.appendChild(item);
    sliderInputs.set(def.key, { input, valEl, step: def.step, isDeg: isCamera && def.key.includes('Deg') });
  }
}

function buildPhysicsLab() {
  // Camera Angle Presets
  cameraPresetRowEl.innerHTML = '';
  for (const cp of CAMERA_PRESETS) {
    const chip = document.createElement('button');
    chip.className = `preset-chip${cp.id === activeCameraPresetId ? ' active' : ''}`;
    chip.textContent = cp.label;
    chip.dataset.camId = cp.id;
    chip.addEventListener('click', () => {
      activeCameraPresetId = cp.id;
      physics.camElevationDeg = cp.elev;
      physics.camAzimuthDeg = cp.azim;
      physics.camZoom = cp.zoom;
      updateCameraFromPhysics(physics);
      syncPhysicsSlidersUI();
    });
    cameraPresetRowEl.appendChild(chip);
  }
  appendSliderGroup(cameraSlidersEl, CAMERA_SLIDERS, true);

  // Milk Physics Presets
  presetRowEl.innerHTML = '';
  for (const [key, preset] of Object.entries(PHYSICS_PRESETS)) {
    const chip = document.createElement('button');
    chip.className = `preset-chip${key === activePresetKey ? ' active' : ''}`;
    chip.textContent = preset.label;
    chip.dataset.key = key;
    chip.addEventListener('click', () => {
      activePresetKey = key;
      // Preserve current camera angle when switching milk rheology presets
      const { camElevationDeg, camAzimuthDeg, camZoom } = physics;
      Object.assign(physics, preset.values, { camElevationDeg, camAzimuthDeg, camZoom });
      syncPhysicsSlidersUI();
    });
    presetRowEl.appendChild(chip);
  }
  appendSliderGroup(physicsSlidersEl, PHYSICS_SLIDERS, false);
}

function formatVal(v, step, isDeg = false) {
  const s = step < 0.01 ? v.toFixed(3) : step < 0.1 ? v.toFixed(2) : step < 1 ? v.toFixed(1) : String(Math.round(v));
  return isDeg ? `${s}°` : s;
}

function syncPresetChips() {
  for (const chip of presetRowEl.querySelectorAll('.preset-chip')) {
    chip.classList.toggle('active', chip.dataset.key === activePresetKey);
  }
  for (const chip of cameraPresetRowEl.querySelectorAll('.preset-chip')) {
    chip.classList.toggle('active', chip.dataset.camId === activeCameraPresetId);
  }
}

function syncPhysicsSlidersUI() {
  syncPresetChips();
  for (const [key, { input, valEl, step, isDeg }] of sliderInputs.entries()) {
    input.value = String(physics[key]);
    valEl.textContent = formatVal(physics[key], step, isDeg);
  }
}

function syncControlUI() {
  const isGyro = pitcher.mode === 'gyro';
  btnMode.classList.toggle('active', isGyro);
  trackingInfo.hidden = !pitcher.world;
  heightControl.querySelector('.height-options').hidden = !!pitcher.world;
  modeIconEl.textContent = pitcher.world ? 'AR' : isGyro ? '📱' : '☝';
  btnCalibrate.hidden = !isGyro;
  heightControl.hidden = !phone && !isGyro;
  heightRange.value = pitcher.baseHeightSetting;
  document.getElementById('touchFlow').hidden = !phone || isGyro;
  document.getElementById('flowRange').value = pitcher.desktopFlowSetting;
  document.getElementById('cupDegrees').value = pitcher.getCupAngleDeg() + '°';
  document.getElementById('aimMap').hidden = !isGyro;
  for (const el of [cameraPresetRowEl, cameraSlidersEl, document.getElementById('cameraTitle')]) {
    el.hidden = isGyro;
  }
  if (pitcher.world) {
    controlWhisper.textContent = 'Move to aim · Lower to draw · Lift to cut · Tilt forward to pour';
  } else if (isGyro) {
    controlWhisper.textContent = 'Drag to aim · Tilt forward to pour · Foam to draw · Lift to cut';
  } else if (phone) {
    controlWhisper.textContent = 'Drag to pour · Lower the height for white foam';
  } else {
    controlWhisper.innerHTML =
      'Hold click to pour · <strong>S/↓</strong> low · <strong>W/↑</strong> high · <strong>A/D</strong> wiggle · <strong>Scroll / 1-3</strong> flow · <strong>Q/E</strong> spin';
  }
}

// ==================== 5-STAR SCORING & PROGRESSION GATE ====================
function getNextCampaignLevel() {
  const idx = CAMPAIGN_LEVELS.findIndex((l) => l.id === currentLevel.id);
  if (idx >= 0 && idx + 1 < CAMPAIGN_LEVELS.length) {
    return CAMPAIGN_LEVELS[idx + 1];
  }
  return null;
}

function showOverfillLossModal() {
  const snapshot = engine.sampleSurface();

  scoreLevelNameEl.textContent = `${currentLevel.number ? `${currentLevel.number} · ` : ''}${currentLevel.name}`;
  scoreStarsEl.textContent = '☆☆☆☆☆';
  scoreStatusEl.textContent = 'Overflow Loss · Need 3★ to Pass';
  scoreStatusEl.className = 'score-status locked';
  scoreTotalEl.textContent = 'SPILLED!';
  scoreTotalEl.classList.add('is-loss');
  scoreNoteEl.textContent =
    'Coffee spilled over the rim! Watch the cup level out and stop pouring right as it reaches the lip.';

  drawSnapshotAsLatte(scoreYoursCanvas, snapshot);
  if (currentLevel.scored) {
    const res = scoreLatteArt(snapshot, currentLevel, fillLevel);
    drawMaskAsLatte(scoreTargetCanvas, res.targetMask, snapshot.size);
  } else {
    drawSnapshotAsLatte(scoreTargetCanvas, snapshot);
  }

  scoreBreakdownEl.innerHTML = `
    <div class="metric-chip"><span>Result</span><strong style="color:var(--danger)">Spilled</strong></div>
    <div class="metric-chip"><span>Cup Fill</span><strong style="color:var(--danger)">&gt;100%</strong></div>
  `;

  btnNextLevel.hidden = true;
  scoreModal.hidden = false;
}

function serveCup() {
  if (hasOverfilled) {
    showOverfillLossModal();
    return;
  }
  if (!currentLevel.scored) {
    resetCup();
    return;
  }

  const snapshot = engine.sampleSurface();
  const result = scoreLatteArt(snapshot, currentLevel, fillLevel);
  progress.recordStars(currentLevel.id, result.stars);
  sound(result.passed ? 'win' : 'locked');
  if (result.passed && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    scoreStarsEl.animate([{transform:'scale(.4) rotate(-6deg)'},{transform:'scale(1.22)'},{transform:'none'}],{duration:550});
    for (let i=0;i<24;i++) {
      const piece = document.createElement('i');
      piece.className = 'confetti';
      piece.style.background = ['#f7bf52','#f67b65','#6ac6ad'][i%3];
      scoreModal.append(piece);
      piece.animate([{transform:'none'}, {transform:`translate(${Math.cos(i*2.4)*43}vw, ${Math.sin(i*2.4)*36}vh) rotate(460deg)`,opacity:0}], {duration:820+i*15}).onfinish = ()=>piece.remove();
    }
  }

  const nextLvl = getNextCampaignLevel();
  const nextUnlocked = nextLvl && result.passed;

  scoreLevelNameEl.textContent = `${currentLevel.number} · ${currentLevel.name}`;
  scoreStarsEl.textContent = '★'.repeat(result.stars) + '☆'.repeat(5 - result.stars);
  scoreTotalEl.textContent = `${result.total}%`;
  scoreTotalEl.classList.remove('is-loss');
  scoreNoteEl.textContent = result.passed && !nextLvl
    ? 'All ten cafés complete! Return to the trail to collect any missing stars.'
    : result.note;

  if (result.passed) {
    scoreStatusEl.textContent = nextLvl
      ? `Passed (${result.stars}/5★) · ${nextLvl.name} Unlocked!`
      : `Mastered (${result.stars}/5★) · All Levels Complete!`;
    scoreStatusEl.className = 'score-status passed';
  } else {
    scoreStatusEl.textContent = `Need 3★ to Unlock Next (${result.stars}/5★)`;
    scoreStatusEl.className = 'score-status locked';
  }

  drawSnapshotAsLatte(scoreYoursCanvas, snapshot);
  drawMaskAsLatte(scoreTargetCanvas, result.targetMask, snapshot.size);

  scoreBreakdownEl.innerHTML = '';
  for (const m of result.metrics) {
    const chip = document.createElement('div');
    chip.className = 'metric-chip';
    chip.innerHTML = `<span>${m.label}</span><strong>${m.value}</strong>`;
    scoreBreakdownEl.appendChild(chip);
  }

  if (nextUnlocked) {
    btnNextLevel.hidden = false;
    btnNextLevel.textContent = `Next: ${nextLvl.name} →`;
  } else {
    btnNextLevel.hidden = true;
  }

  scoreModal.hidden = false;
}

// ==================== EVENT WIRING ====================
btnFreePour.addEventListener('click', () => openLevel(FREE_POUR_LEVEL));
btnBackMap.addEventListener('click', showWorldMap);
btnModalMap.addEventListener('click', showWorldMap);

heightRange.addEventListener('input', () => pitcher.setBaseHeight(+heightRange.value));
for (const [id, height] of [['dipLow', 0.06], ['liftHigh', 0.84]]) {
  const button = document.getElementById(id);
  // A second thumb can change height during a drag without generating a click.
  button.addEventListener('pointerdown', e => {
    if (e.pointerType === 'touch') pitcher.setBaseHeight(height);
  });
  button.addEventListener('click', () => pitcher.setBaseHeight(height));
}

btnMode.addEventListener('click', () => {
  if (pitcher.mode === 'gyro') {
    preferMotion = false;
    stopMotion();
    controlWhisper.classList.remove('faded');
  } else if (ar) {
    startWorld();
  } else {
    gyroModalMsg.textContent = gyroInstructions;
    gyroModal.hidden = false;
  }
});

btnEnableGyro.addEventListener('click', async () => {
  const ok = await pitcher.enableGyroMode();
  if (ok) {
    preferMotion = true;
    gyroModal.hidden = true;
  }
});

btnCancelGyro.addEventListener('click', () => {
  gyroModal.hidden = true;
});

function centerPitcher() {
  if (pitcher.world) {
    if (pitcher.world.center(performance.now())) {
      pitcher.flow = 0;
      pitcher.isPouring = false;
    }
  } else pitcher.calibrateGyro();
}
btnCalibrate.addEventListener('click', centerPitcher);
centerWorld.addEventListener('click', centerPitcher);

const trackingHints = {
  limited: 'Pour paused. Slowly move the camera over a well-lit, textured surface.',
  ready: 'Hold your phone upright at a comfortable angle. Set center to start 10 cm above the coffee.',
  outside: 'Pour paused. Move the dot back inside the cup.',
  tracking: 'Tracking · Tap ⌖ to recenter',
};

btnPhysics.addEventListener('click', () => {
  const open = physicsDrawer.hidden;
  physicsDrawer.hidden = !open;
  btnPhysics.classList.toggle('active', open);
});

btnClosePhysics.addEventListener('click', () => {
  physicsDrawer.hidden = true;
  btnPhysics.classList.remove('active');
});

btnReset.addEventListener('click', () => { sound('reset'); resetCup(); });
document.getElementById('flowRange').addEventListener('input', e => pitcher.setDesktopFlow(+e.target.value));
for (const button of document.querySelectorAll('[data-turn]')) {
  const rotate = () => pitcher.rotateCupByDeg(Number(button.dataset.turn));
  let timer;
  function stop() { clearTimeout(timer); clearInterval(timer); }
  button.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    stop();
    button.setPointerCapture(e.pointerId);
    sound('turn');
    rotate();
    timer = setTimeout(()=>{ timer = setInterval(rotate, 95); }, 340);
  });
  for (const event of ['pointerup','pointercancel','lostpointercapture']) button.addEventListener(event, stop);
  window.addEventListener('blur', stop);
  button.addEventListener('click', e => { if (e.detail === 0) rotate(); });
}
btnServe.addEventListener('click', serveCup);
btnRetryLevel.addEventListener('click', resetCup);
btnNextLevel.addEventListener('click', () => {
  const nextLvl = getNextCampaignLevel();
  if (!nextLvl) return showWorldMap();
  // Start a fresh tracking session only after the next preview is dismissed.
  stopMotion();
  pourSound(0);
  setAmbience(null);
  activeView = 'map';
  scoreModal.hidden = true;
  gameView.hidden = true;
  mapView.hidden = false;
  mapView.inert = true;
  document.body.classList.remove('playing');
  refreshWorldMap({
    from: CAMPAIGN_LEVELS.indexOf(currentLevel),
    to: CAMPAIGN_LEVELS.indexOf(nextLvl),
    arrive() {
      mapView.inert = false;
      previewLevel(nextLvl);
    },
  });
});

btnCopyConfig.addEventListener('click', async () => {
  const json = JSON.stringify(physics, null, 2);
  try {
    await navigator.clipboard.writeText(json);
    btnCopyConfig.textContent = 'Copied ✓';
  } catch {
    console.log('Milk Physics Config:\n', json);
    btnCopyConfig.textContent = 'Logged ✓';
  }
  setTimeout(() => {
    btnCopyConfig.textContent = 'Copy JSON';
  }, 1300);
});

btnResetPhysics.addEventListener('click', () => {
  activePresetKey = 'silky';
  activeCameraPresetId = 'youtube';
  Object.assign(physics, DEFAULT_PHYSICS);
  updateCameraFromPhysics(physics);
  syncPhysicsSlidersUI();
});

// Convenient silent keyboard shortcuts during gameplay
window.addEventListener('keydown', (e) => {
  if (activeView !== 'game' || document.activeElement?.tagName === 'INPUT') return;
  if (e.code === 'Escape') {
    if (!scoreModal.hidden) scoreModal.hidden = true;
    else if (!physicsDrawer.hidden) {
      physicsDrawer.hidden = true;
      btnPhysics.classList.remove('active');
    } else {
      showWorldMap();
    }
  } else if (e.code === 'KeyR' && !e.metaKey && !e.ctrlKey) {
    resetCup();
  } else if (e.code === 'BracketLeft') {
    physics.camElevationDeg = Math.max(18, physics.camElevationDeg - 4);
    activeCameraPresetId = '';
    updateCameraFromPhysics(physics);
    syncPhysicsSlidersUI();
  } else if (e.code === 'BracketRight') {
    physics.camElevationDeg = Math.min(76, physics.camElevationDeg + 4);
    activeCameraPresetId = '';
    updateCameraFromPhysics(physics);
    syncPhysicsSlidersUI();
  } else if (e.code === 'Enter' && scoreModal.hidden && currentLevel.scored && fillLevel > 0.45) {
    serveCup();
  }
});

// ==================== MAIN LOOP ====================
function frame(now) {
  const dt = Math.max(0, Math.min((now - lastFrameTime) / 1000, 1 / 24));
  lastFrameTime = now;

  if (activeView === 'game') {
    if (pitcher.gyroActive && (!gyroModal.hidden || !scoreModal.hidden || !physicsDrawer.hidden)) {
      pourSound(0);
      // Freeze play while adjusting settings or looking at the result.
      requestAnimationFrame(frame);
      return;
    }
    const pour = pitcher.update(dt, fillLevel);
    pourSound(pour.active && !document.hidden && scoreModal.hidden ? pour.flow : 0,pour.height);

    if (pour.tracking) {
      const hint = trackingHints[pour.tracking];
      if (trackingHint.textContent !== hint) trackingHint.textContent = hint;
      centerWorld.hidden = pour.tracking !== 'ready';
    }
    if (!heightControl.hidden) {
      if (pitcher.gyroActive) {
        aimDot.style.left = (50 + 50 * pour.screenCx) + '%';
        aimDot.style.top = (50 + 50 * pour.screenCy) + '%';
      }
      const rate = Math.round(pour.flow * 100) + '% flow';
      if (flowValue.value !== rate) flowValue.value = rate;
      const state = pour.height < physics.floatHeightCutoff ? 'Foam' : 'High';
      const label = state + ' · ' + (heightNormToInches(pour.height) * 2.54).toFixed(1) + ' cm';
      if (heightValue.value !== label) heightValue.value = label;
    }

    const floatFactor = engine.computeFloatFactor(pour.height, pour.flow, fillLevel);

    if (pour.active && !hasOverfilled) {
      // True stream-area fill volume: thin slow trickles barely raise the cup level (allowing 30-45s intricate
      // Swan & Butterfly pours), while heavy full-tilt pours still fill & overflow realistically!
      fillLevel += engine.addedFill(dt, pour);
      if (fillLevel >= 1.005) {
        fillLevel = 1.015;
        sound('spill');
        hasOverfilled = true;
        pitcher.locked = true;
        btnServe.hidden = true;
        if (currentLevel.scored) {
          // Give 1.85s so the player watches the 3D coffee crest over the rim,
          // cascade in glossy rivulets down the mug sides, and pool onto the oak counter!
          overflowModalTimer = setTimeout(() => {
            if (hasOverfilled) showOverfillLossModal();
          }, 1850);
        }
      }
    }

    if (hasOverfilled) {
      // Smooth realistic gravity cascade timeline (0 -> 1.15 over ~1.4s)
      spillAmount = Math.min(1.15, spillAmount + dt * 0.85);
    }

    // Gently show the corner Serve pill once some milk has been poured (no distracting progress bar!)
    if (currentLevel.scored && !hasOverfilled) {
      btnServe.hidden = fillLevel < 0.48;
    }

    engine.step(dt, pour);
    engine.render(pour, fillLevel, pour.cupAngle, spillAmount);

    overlay.render({ pour, floatFactor, fillLevel });
  }

  requestAnimationFrame(frame);
}

// Lightweight inspection & exact cup-projection helper for live physics testing & calibration
window.__cremaLab = {
  getState: () => ({
    activeView,
    fillLevel,
    mode: pitcher.world ? 'arkit' : pitcher.mode,
    x: pitcher.cx, y: pitcher.cy,
    height: pitcher.height,
    flow: pitcher.flow,
    flowSetting: pitcher.desktopFlowSetting,
    cupAngleDeg: pitcher.getCupAngleDeg(),
    overfilled: hasOverfilled,
  }),
  projectCup: (screenCx, screenCy) => {
    const rect = cupStage.getBoundingClientRect();
    const [nx, ny] = cupScreenToViewportNorm(
      screenCx,
      screenCy,
      Math.max(1, rect.width),
      Math.max(1, rect.height),
      fillLevel
    );
    return { x: rect.left + nx * rect.width, y: rect.top + ny * rect.height };
  },
  setFlow: (v) => pitcher.setDesktopFlow(v),
  setHeight: (v) => pitcher.setBaseHeight(v),
  setCupAngle: (deg) => pitcher.setCupAngleDeg(deg),
  setCamera: (elev, azim, zoom) => {
    physics.camElevationDeg = elev;
    physics.camAzimuthDeg = azim;
    if (zoom != null) physics.camZoom = zoom;
    updateCameraFromPhysics(physics);
  },
  reset: () => {
    resetCup();
    pitcher.setCupAngleDeg(0);
    pitcher.cupAngle = 0;
  },
  openFreePour: () => openLevel(FREE_POUR_LEVEL),
  snapshotOverhead: () => {
    const prevE = physics.camElevationDeg;
    const prevA = physics.camAzimuthDeg;
    const prevZ = physics.camZoom;
    physics.camElevationDeg = 72;
    physics.camAzimuthDeg = 0;
    physics.camZoom = 2.08;
    updateCameraFromPhysics(physics);
    engine.render(
      { active: false, cx: 0, cy: 0, screenCx: 0, screenCy: 0, flow: 0, height: 0.8 },
      fillLevel,
      pitcher.cupAngle,
      spillAmount
    );
    const url = fluidCanvas.toDataURL('image/png');
    physics.camElevationDeg = prevE;
    physics.camAzimuthDeg = prevA;
    physics.camZoom = prevZ;
    updateCameraFromPhysics(physics);
    return url;
  },
};

// Boot on the World Map (or run temporary ?bench=1 physics benchmark)
updateCameraFromPhysics(physics);
buildPhysicsLab();
setupSound(document.getElementById('soundToggle'));
setupCasting(refreshWorldMap);
syncControlUI();
showWorldMap();
requestAnimationFrame(frame);
if (new URLSearchParams(window.location.search).get('bench') === '1') {
  import('./bench.js').then((m) => m.runPhysicsBenchmark(window.__cremaLab));
}
