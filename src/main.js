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
import { CardTracker } from './cardTracker.js';
import { PitcherController } from './pitcherControls.js';
import { OverlayRenderer } from './overlayRenderer.js';
import { CAMPAIGN_LEVELS, FREE_POUR_LEVEL } from './levels.js';
import {
  drawMaskAsLatte,
  drawSnapshotAsLatte,
  scoreLatteArt,
} from './scoring.js';
import { ProgressionStore, renderWorldMap } from './worldMap.js';

const physics = { ...DEFAULT_PHYSICS };
const progress = new ProgressionStore();

let activePresetKey = 'silky';
let activeCameraPresetId = 'youtube';
let activeView = 'map'; // 'map' | 'game'
let currentLevel = CAMPAIGN_LEVELS[0];
let showGuide = true;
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
const btnGuide = document.getElementById('btnGuide');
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
let preferMotion = phone && !new URLSearchParams(location.search).has('bench');
const heightControl = document.getElementById('touchHeight');
const heightRange = document.getElementById('heightRange');
const heightValue = document.getElementById('heightValue');
const heightMotion = document.getElementById('heightMotion');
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

const cameraAim = document.getElementById('cameraAim');
const reachValue = document.getElementById('reachValue');
const cardSetup = document.getElementById('cardSetup');
const cardPreview = document.getElementById('cardPreview');
const cardConfirm = document.getElementById('cardConfirm');
const cardMessage = document.getElementById('cardMessage');
const cardVideo = document.getElementById('cardVideo');
const tracker = new CardTracker(cardVideo);
let trackingState = 'off';

function stopCamera() {
  if (trackingState === 'off') return;
  tracker.stop();
  trackingState = 'off';
  cardSetup.hidden = cardVideo.hidden = true;
  cardPreview.append(cardVideo);
  pitcher.cameraPosition = null;
  pitcher.calibrateGyro();
  syncControlUI();
}

function setupCamera(state) {
  trackingState = state;
  pitcher.flow = 0;
  cardSetup.hidden = false;
  cardPreview.append(cardVideo);
  cardConfirm.disabled = state !== 'ready';
  cardConfirm.textContent = state === 'ready' ? 'Start camera' : 'Center & play';
  cardMessage.textContent = state === 'ready' ? '' : 'Point at the card to resume.';
}

cameraAim.addEventListener('click', () => {
  if (trackingState === 'off') setupCamera('ready');
  else stopCamera();
});
document.getElementById('cardCancel').addEventListener('click', stopCamera);
cardConfirm.addEventListener('click', async () => {
  if (trackingState === 'align') {
    if (!tracker.center()) return;
    pitcher.calibrateGyro();
    pitcher.cameraPosition = [0,0,0];
    trackingState = 'live';
    cardSetup.hidden = true;
    gameView.append(cardVideo);
    syncControlUI();
    return;
  }
  if (trackingState !== 'ready') return;
  trackingState = 'request';
  cardConfirm.disabled = true;
  cardVideo.hidden = false;
  cardMessage.textContent = 'Waiting for the rear camera…';
  try {
    await tracker.start();
    if (trackingState === 'request' && cardVideo.srcObject) setupCamera('align');
  } catch (error) {
    if (trackingState !== 'request') return;
    tracker.stop();
    cardVideo.hidden = true;
    setupCamera('ready');
    cardMessage.textContent = error.name === 'NotAllowedError'
      ? 'Camera access was declined. Check Safari website permissions or cancel to use motion.'
      : 'Rear camera unavailable. Open this page in Safari over HTTPS or cancel to use motion.';
  }
});
window.addEventListener('pagehide', stopCamera);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stopCamera();
});

function updateCameraAim(now) {
  if (trackingState === 'off') return true;
  if (trackingState === 'ready' || trackingState === 'request') return false;
  const position = tracker.read(pitcher.motion.pose,now);
  if (trackingState === 'align') {
    cardConfirm.disabled = !position;
    const message = position ? 'Card found. Hold still at your starting height and tap Center & play.'
      : 'Keep the whole card in view, away from other bright objects.';
    if (cardMessage.textContent !== message) cardMessage.textContent = message;
    return false;
  }
  if (!position) {
    tracker.origin = null;
    setupCamera('align');
    return false;
  }
  pitcher.cameraPosition = position;
  return true;
}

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

function refreshWorldMap() {
  renderWorldMap({
    containerEl: worldMapScroll,
    totalStarsEl: mapTotalStars,
    progress,
    onSelectLevel: (lvl) => openLevel(lvl),
    onLockedTap: (lvl, prevLvl) => {
      showMapToast(`Earn at least 3★ on ${prevLvl.name} to unlock ${lvl.name}!`);
    },
  });
}

function showWorldMap() {
  stopCamera();
  activeView = 'map';
  pitcher.disableGyroMode();
  gyroModal.hidden = true;
  scoreModal.hidden = true;
  physicsDrawer.hidden = true;
  btnPhysics.classList.remove('active');
  gameView.hidden = true;
  mapView.hidden = false;
  refreshWorldMap();
}

function openLevel(level) {
  currentLevel = level;
  pitcher.cupAngle = pitcher.targetCupAngle = level.startAngle ?? 0;
  activeView = 'game';
  mapView.hidden = true;
  gameView.hidden = false;
  btnGuide.hidden = !level.scored;
  resetCup();
  if (preferMotion && !pitcher.gyroActive) void pitcher.enableGyroMode();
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
  if (trackingState === 'live') tracker.center();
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
  modeIconEl.textContent = isGyro ? '📱' : '☝';
  btnCalibrate.hidden = !isGyro;
  heightControl.hidden = !phone && !isGyro;
  cameraAim.hidden = reachValue.hidden = !isGyro;
  cameraAim.textContent = pitcher.cameraPosition ? 'Stop camera' : 'Camera aim';
  heightMotion.hidden = !isGyro || (!pitcher.hasAcceleration && !pitcher.cameraPosition);
  heightMotion.setAttribute('aria-pressed', String(pitcher.manualHeight == null));
  heightMotion.textContent = pitcher.manualHeight == null ? 'Motion on' : 'Use motion';
  heightRange.value = pitcher.manualHeight ?? (isGyro ? pitcher.targetHeight : pitcher.baseHeightSetting);
  for (const el of [cameraPresetRowEl, cameraSlidersEl, document.getElementById('cameraTitle')]) {
    el.hidden = isGyro;
  }
  if (isGyro) {
    controlWhisper.textContent = pitcher.cameraPosition
      ? 'Move to aim · Lower for foam · Tilt forward to pour · Keep the card in view'
      : pitcher.hasAcceleration
      ? 'Tilt forward to pour · Lower 7 cm or tap Foam · Tap Lift to cut · ⌖ to center'
      : 'Roll and twist to aim · Tilt forward to pour · Hold to dip · Drag for reach · ⌖ to center';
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
  stopCamera();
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

  const nextLvl = getNextCampaignLevel();
  const nextUnlocked = nextLvl && result.passed;

  scoreLevelNameEl.textContent = `${currentLevel.number} · ${currentLevel.name}`;
  scoreStarsEl.textContent = '★'.repeat(result.stars) + '☆'.repeat(5 - result.stars);
  scoreTotalEl.textContent = `${result.total}%`;
  scoreTotalEl.classList.remove('is-loss');
  scoreNoteEl.textContent = result.note;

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

  stopCamera();
  scoreModal.hidden = false;
}

// ==================== EVENT WIRING ====================
btnFreePour.addEventListener('click', () => openLevel(FREE_POUR_LEVEL));
btnBackMap.addEventListener('click', showWorldMap);
btnModalMap.addEventListener('click', showWorldMap);

btnGuide.addEventListener('click', () => {
  showGuide = !showGuide;
  btnGuide.classList.toggle('active', showGuide);
});

heightRange.addEventListener('input', () => pitcher.setBaseHeight(+heightRange.value));
document.getElementById('dipLow').addEventListener('click', () => pitcher.setBaseHeight(0.06));
document.getElementById('liftHigh').addEventListener('click', () => pitcher.setBaseHeight(0.84));
heightMotion.addEventListener('click', () => pitcher.resumeHeightMotion());

btnMode.addEventListener('click', () => {
  if (pitcher.mode === 'gyro') {
    preferMotion = false;
    stopCamera();
    pitcher.disableGyroMode();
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

btnCalibrate.addEventListener('click', () => {
  if (trackingState === 'live' && !tracker.center()) return;
  pitcher.calibrateGyro();
  syncControlUI();
});

btnPhysics.addEventListener('click', () => {
  const open = physicsDrawer.hidden;
  physicsDrawer.hidden = !open;
  btnPhysics.classList.toggle('active', open);
});

btnClosePhysics.addEventListener('click', () => {
  physicsDrawer.hidden = true;
  btnPhysics.classList.remove('active');
});

btnReset.addEventListener('click', resetCup);
btnServe.addEventListener('click', serveCup);
btnRetryLevel.addEventListener('click', resetCup);
btnNextLevel.addEventListener('click', () => {
  const nextLvl = getNextCampaignLevel();
  if (nextLvl) openLevel(nextLvl);
  else showWorldMap();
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
    if (!cardSetup.hidden) stopCamera();
    else if (!scoreModal.hidden) scoreModal.hidden = true;
    else if (!physicsDrawer.hidden) {
      physicsDrawer.hidden = true;
      btnPhysics.classList.remove('active');
    } else {
      showWorldMap();
    }
  } else if (e.code === 'KeyR' && !e.metaKey && !e.ctrlKey) {
    resetCup();
  } else if (e.code === 'KeyG') {
    showGuide = !showGuide;
    btnGuide.classList.toggle('active', showGuide);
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
      // Freeze play while adjusting settings or looking at the result.
      requestAnimationFrame(frame);
      return;
    }
    if (!updateCameraAim(now)) {
      requestAnimationFrame(frame);
      return;
    }
    const pour = pitcher.update(dt, fillLevel);

    if (!heightControl.hidden) {
      if (pitcher.gyroActive && pitcher.manualHeight == null) {
        heightRange.value = pitcher.targetHeight;
      }
      if (pitcher.gyroActive) {
        const source = pitcher.cameraPosition ? 'Camera' : pitcher.hasAcceleration ? 'Motion' : 'Tilt only';
        const y = Math.round(pour.screenCy * 100);
        const reach = Math.abs(y)<3 ? 'Center' : (y<0 ? 'Forward ' : 'Back ') + Math.abs(y) + '%';
        const status = source + ' · ' + reach;
        if (reachValue.value !== status) reachValue.value = status;
      }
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

    overlay.render({
      pour,
      floatFactor,
      level: currentLevel,
      showGuide: showGuide && currentLevel.scored,
      fillLevel,
      cupAngle: pour.cupAngle,
    });
  }

  requestAnimationFrame(frame);
}

// Lightweight inspection & exact cup-projection helper for live physics testing & calibration
window.__cremaLab = {
  getState: () => ({
    activeView,
    fillLevel,
    mode: pitcher.mode,
    trackingState,
    motionSamples: pitcher.motion.samples,
    sensorSign: pitcher.motion.sign,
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
syncControlUI();
showWorldMap();
requestAnimationFrame(frame);
if (new URLSearchParams(window.location.search).get('bench') === '1') {
  import('./bench.js').then((m) => m.runPhysicsBenchmark(window.__cremaLab));
}
