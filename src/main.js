// Latte Art Throwdown — Candy-Crush World Map + Zero-UI Realistic 3D Café Tabletop

import {prepareResultShare} from './resultShare.js';
import {playExample} from './examplePlayer.js';
import {
  CAMERA_PRESETS,
  CAMERA_SLIDERS,
  DEFAULT_PHYSICS,
  INITIAL_FILL,
  heightNormToInches,
  PHYSICS_PRESETS,
  PHYSICS_SLIDERS,
} from './physicsConfig.js';
import { createCameraControls, currentPreset } from './cameraControls.js';
import { cupScreenToViewportNorm, getCupTiltState, updateCameraFromPhysics } from './cup3d.js';
import { MobileRenderScale } from './renderScale.js';
import { MilkFluidEngine } from './fluidEngine.js';
import { PitcherController } from './pitcherControls.js';
import { OverlayRenderer } from './overlayRenderer.js';
import { CAMPAIGN_LEVELS, FREE_POUR_LEVEL, TUTORIAL_LEVEL } from './levels.js';
import { TutorialCoach, TUTORIAL_STEPS, resolveControlMode } from './tutorial.js';
import {
  buildTargetMask,
  drawMaskAsLatte,
  drawSnapshotAsLatte,
  scoreLatteArt,
} from './scoring.js';
import { setupSound, setAmbience, pourSound, sound } from './sound.js';
import { paintCounter } from './counter.js';
import { shopFor } from './shops.js';
import { ProgressionStore, setupCasting, renderWorldMap, baristaSprite } from './worldMap.js';

const physics = { ...DEFAULT_PHYSICS };
const progress = new ProgressionStore();

let activePresetKey = 'silky';
let activeView = 'map'; // 'map' | 'game'
let currentLevel = CAMPAIGN_LEVELS[0];
let fillLevel = INITIAL_FILL;
let hasOverfilled = false;
let overfillReason = 'fill'; // 'fill' | 'tilt'
let spillAmount = 0;
let overflowModalTimer = null;
let mapToastTimer = null;
let lastFrameTime = performance.now();

// DOM References — World Map
const mapView = document.getElementById('mapView');
const worldMapScroll = document.getElementById('worldMapScroll');
const mapTotalStars = document.getElementById('mapTotalStars');
const mapToast = document.getElementById('mapToast');
const btnTutorial = document.getElementById('btnTutorial');
const btnFreePour = document.getElementById('btnFreePour');
const btnMapDual = document.getElementById('btnMapDual');

// DOM References — Zero-UI Immersive Stage
const gameView = document.getElementById('gameView');
const cupStage = document.getElementById('cupStage');
const fluidCanvas = document.getElementById('fluidCanvas');
const overlayCanvas = document.getElementById('overlayCanvas');

const btnBackMap = document.getElementById('btnBackMap');
const preview = document.getElementById('levelPreview');
const previewArt = document.getElementById('previewArt');
const btnDual = document.getElementById('btnDual');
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

const tutorialCard = document.getElementById('tutorialCard');
const tutorialStepBadge = document.getElementById('tutorialStepBadge');
const tutorialDots = document.getElementById('tutorialDots');
const tutorialTitle = document.getElementById('tutorialTitle');
const tutorialHint = document.getElementById('tutorialHint');
const tutorialFill = document.getElementById('tutorialFill');
const btnTutorialSkip = document.getElementById('btnTutorialSkip');
const tutorialDoneModal = document.getElementById('tutorialDoneModal');
const btnTutorialMap = document.getElementById('btnTutorialMap');
const btnTutorialReplay = document.getElementById('btnTutorialReplay');
const btnTutorialLevel1 = document.getElementById('btnTutorialLevel1');
const tutorial = new TutorialCoach();
const arPrepOverlay = document.getElementById('arPrepOverlay');
const arPrepCard = document.getElementById('arPrepCard');
const arPrepTitle = document.getElementById('arPrepTitle');
const arPrepTips = document.getElementById('arPrepTips');
const arPrepStatus = document.getElementById('arPrepStatus');
const btnArReady = document.getElementById('btnArReady');
const btnArUseTouch = document.getElementById('btnArUseTouch');
const arCountdownWrap = document.getElementById('arCountdownWrap');
const arCountdownNum = document.getElementById('arCountdownNum');
const arCountdownSub = document.getElementById('arCountdownSub');
let arPrepState = 'idle'; // 'idle' | 'guide' | 'countdown'
let arCountdownTimers = [];
const dualModal = document.getElementById('dualModal');
const dualModalStatus = document.getElementById('dualModalStatus');
const btnRoleMug = document.getElementById('btnRoleMug');
const btnRolePitcher = document.getElementById('btnRolePitcher');
const btnDualDisconnect = document.getElementById('btnDualDisconnect');
const btnDualClose = document.getElementById('btnDualClose');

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
const dualAr = window.webkit?.messageHandlers?.dualTracking;
const mobileScale = phone || ar ? new MobileRenderScale() : null;
const trackingInfo = document.getElementById('trackingInfo');
const trackingHint = document.getElementById('trackingHint');
const centerWorld = document.getElementById('centerWorld');
let preferMotion = (ar || phone) && !new URLSearchParams(location.search).has('bench');
let autoCenterPending = false;
let dualSession = { role: 'none', connected: false, peerName: '', status: '' };
let lastHudPush = 0;
const heightControl = document.getElementById('touchHeight');
const heightRange = document.getElementById('heightRange');
const heightValue = document.getElementById('heightValue');
const mugTiltValue = document.getElementById('mugTiltValue');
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
      controlWhisper.textContent = msg + ' Drag to pour. Spread two fingers to lower the tip.';
      return;
    }
    gyroModalMsg.textContent = msg;
    gyroModal.hidden = false;
  },
});

const camera = createCameraControls({ gameView, physics, pitcher, onChange: syncPhysicsSlidersUI });

function resizeCanvases() {
  if (activeView !== 'game') return;
  const rect = cupStage.getBoundingClientRect();
  if (rect.width < 10 || rect.height < 10) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const scale = mobileScale?.ratio(rect.width, rect.height, dpr) ?? dpr;
  engine.resize(Math.round(rect.width * scale), Math.round(rect.height * scale));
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

function cancelArPrep() {
  for (const id of arCountdownTimers) clearTimeout(id);
  arCountdownTimers = [];
  arPrepState = 'idle';
  if (arPrepOverlay) arPrepOverlay.hidden = true;
}

function updateArPrepStatus() {
  if (arPrepState !== 'guide' || !arPrepStatus) return;
  const now = performance.now();
  if (pitcher.dualWorld) {
    const m = pitcher.dualWorld.mugPose;
    const p = pitcher.dualWorld.pitcherPose;
    const ready = !!(m && p);
    arPrepStatus.textContent = ready
      ? '✓ Both iPhones tracking — tap Ready when in position'
      : !p
        ? 'Waiting for Pitcher iPhone tracking…'
        : 'Move Mug iPhone gently to lock ARKit…';
    arPrepStatus.classList.toggle('is-ready', ready);
    return;
  }
  if (pitcher.world) {
    const pose = pitcher.world.pose;
    if (!pose) {
      arPrepStatus.textContent = 'Warming up ARKit… point at a lit surface';
      arPrepStatus.classList.remove('is-ready');
      return;
    }
    const upright = Math.hypot(pose[3], pose[5]) >= 0.5;
    arPrepStatus.textContent = upright
      ? '✓ ARKit ready — tap Ready when comfortable'
      : 'Hold your iPhone upright in portrait';
    arPrepStatus.classList.toggle('is-ready', upright);
  }
}

function openArPrep(immediateCountdown = false) {
  if (!arPrepOverlay || (!pitcher.world && !pitcher.dualWorld)) return;
  cancelArPrep();
  pitcher.flow = 0;
  pitcher.isPouring = false;
  arPrepOverlay.hidden = false;
  if (pitcher.dualWorld) {
    arPrepTitle.textContent = 'Two-iPhone Barista Stance';
    arPrepTips.innerHTML =
      '<li><strong>Mug phone</strong> flat or slightly tilted in your cup hand.</li>' +
      '<li><strong>Pitcher phone</strong> ~10 cm (4") above the mug in your pouring hand.</li>' +
      '<li><strong>Hold steady during 3-2-1</strong>—both phones sync automatically on <em>Pour!</em></li>';
    arCountdownSub.textContent = 'Hold Pitcher ~10 cm above the Mug';
  } else {
    arPrepTitle.textContent = 'Hold Like a Barista Pitcher';
    arPrepTips.innerHTML =
      '<li><strong>Hold upright</strong> at a comfortable chest-high angle, screen facing you.</li>' +
      '<li><strong>Leave ~10 cm (4") below</strong> your hand so you have room to dip down for foam.</li>' +
      '<li><strong>Get steady during 3-2-1</strong>—your pose locks automatically on <em>Pour!</em></li>';
    arCountdownSub.textContent = 'Keep ~10 cm of room underneath';
  }
  if (immediateCountdown) {
    startArCountdown();
  } else {
    arPrepState = 'guide';
    arPrepCard.hidden = false;
    arCountdownWrap.hidden = true;
    updateArPrepStatus();
  }
}

function startArCountdown() {
  if (!arPrepOverlay) return;
  cancelArPrep();
  arPrepState = 'countdown';
  arPrepOverlay.hidden = false;
  arPrepCard.hidden = true;
  arCountdownWrap.hidden = false;
  arCountdownNum.classList.remove('is-go');

  const showTick = (label, isGo, sfx) => {
    arCountdownNum.textContent = label;
    arCountdownNum.classList.toggle('is-go', isGo);
    sound(sfx);
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      arCountdownNum.animate(
        [{ transform: 'scale(0.72)', opacity: 0.4 }, { transform: 'scale(1.06)', opacity: 1 }, { transform: 'scale(1)', opacity: 1 }],
        { duration: 280, easing: 'ease-out' }
      );
    }
  };

  showTick('3', false, 'turn');
  arCountdownTimers.push(setTimeout(() => showTick('2', false, 'turn'), 900));
  arCountdownTimers.push(setTimeout(() => showTick('1', false, 'pick'), 1800));
  arCountdownTimers.push(setTimeout(() => {
    centerPitcher();
    showTick('POUR!', true, 'enter');
  }, 2700));
  arCountdownTimers.push(setTimeout(() => {
    cancelArPrep();
  }, 3150));
}

function stopMotion() {
  cancelArPrep();
  if (pitcher.world) ar?.postMessage('stop');
  if (pitcher.dualWorld) dualAr?.postMessage({ type: 'pause' });
  pitcher.disableGyroMode();
}

function startWorld() {
  preferMotion = true;
  if (dualSession.role === 'mug' && dualSession.connected) {
    pitcher.enableDualWorldMode();
    dualAr?.postMessage({ type: 'resume' });
    openArPrep(false);
    return;
  }
  autoCenterPending = false;
  pitcher.enableWorldMode();
  ar?.postMessage('start');
  openArPrep(false);
}

function syncDualUI() {
  if (!dualAr) return;
  const active = dualSession.role !== 'none';
  btnMapDual.hidden = false;
  btnDual.hidden = false;
  btnMapDual.classList.toggle('active', dualSession.connected);
  btnDual.classList.toggle('active', dualSession.connected);
  btnMapDual.textContent = dualSession.connected ? '2-Phone ✓' : active ? 'Pairing…' : '2-Phone';
  btnDualDisconnect.hidden = !active;
  if (dualSession.connected) {
    dualModalStatus.textContent =
      `Connected to ${dualSession.peerName || 'iPhone'} (${dualSession.role === 'mug' ? 'Mug in this hand' : 'Pitcher controller'}).`;
  } else if (dualSession.status) {
    dualModalStatus.textContent = dualSession.status;
  } else {
    dualModalStatus.textContent =
      'Use two iPhones together over peer-to-peer ARKit — hold the Mug phone in one hand and pour with the Pitcher phone in the other.';
  }
}

if (ar) {
  btnMode.title = 'Switch AR tracking / touch';
  window.cremaPose = data => {
    if (!pitcher.world) return;
    if (Array.isArray(data) || data === 'limited') {
      const now = performance.now();
      pitcher.world.receive(data, now);
      if (arPrepState === 'guide') {
        updateArPrepStatus();
        return;
      }
      if (arPrepState === 'countdown') return;
      // If AR tracking recovers after a brief interruption, re-center cleanly without locking up.
      if (Array.isArray(data)) {
        if (!pitcher.world.origin) {
          if (pitcher.world.center(now)) {
            autoCenterPending = false;
            pitcher.flow = 0;
            pitcher.isPouring = false;
          }
        } else if (fillLevel <= INITIAL_FILL + 0.002) {
          const check = pitcher.world.read(now);
          if (check.status === 'outside' && Math.hypot(check.cx, check.cy) > 2.2) {
            pitcher.world.center(now);
            pitcher.flow = 0;
            pitcher.isPouring = false;
          }
        }
      }
      return;
    }
    preferMotion = false;
    stopMotion();
    controlWhisper.classList.remove('faded');
    controlWhisper.hidden = false;
    controlWhisper.textContent = data === 'denied'
      ? 'Enable Camera in iOS Settings → Latte Art Throwdown for AR movement, or drag with touch.'
      : 'AR tracking unavailable. Drag to pour with touch.';
  };
}

if (dualAr) {
  syncDualUI();
  window.cremaDualState = (state) => {
    dualSession = {
      role: state?.role || 'none',
      connected: !!state?.connected,
      peerName: state?.peerName || '',
      status: state?.status || '',
    };
    syncDualUI();
    if (dualSession.role === 'mug' && dualSession.connected) {
      dualModal.hidden = true;
      if (activeView === 'game') {
        ar?.postMessage('stop');
        pitcher.enableDualWorldMode();
        dualAr.postMessage({ type: 'resume' });
        openArPrep(false);
      }
    } else if (pitcher.dualWorld && (!dualSession.connected || dualSession.role !== 'mug')) {
      pitcher.disableGyroMode();
      if (activeView === 'game' && preferMotion && ar && dualSession.role === 'none') {
        startWorld();
      }
    }
    syncControlUI();
  };

  window.cremaDualPose = (role, data) => {
    if (!pitcher.dualWorld) return;
    const now = performance.now();
    if (role === 'mug') pitcher.dualWorld.receiveMug(data, now);
    else if (role === 'pitcher') pitcher.dualWorld.receivePitcher(data, now);
    if (arPrepState === 'guide') updateArPrepStatus();
  };

  window.cremaDualCommand = (cmd) => {
    if (activeView !== 'game') return;
    if (cmd === 'sync') {
      if (arPrepState === 'guide') startArCountdown();
      else openArPrep(true);
    } else if (cmd === 'reset') {
      sound('reset');
      resetCup();
    } else if (cmd === 'serve' && currentLevel.scored && !hasOverfilled && fillLevel >= 0.48) {
      serveCup();
    }
  };
}

function leaveLevel() {
  camera.reset();
  pourSound(0);
  setAmbience(null);
  mapView.inert = !document.getElementById('casting').hidden;
  document.body.classList.remove('playing');
  activeView = 'map';
  stopMotion();
  gyroModal.hidden = true;
  dualModal.hidden = true;
  tutorialDoneModal.hidden = true;
  tutorial.stop();
  tutorialCard.hidden = true;
  scoreModal.hidden = true;
  physicsDrawer.hidden = true;
  btnPhysics.classList.remove('active');
  gameView.hidden = true;
  mapView.hidden = false;
}

function showWorldMap() {
  leaveLevel();
  refreshWorldMap();
}

function previewLevel(level) {
  document.getElementById('playExample').onclick = () => playExample(level);
  const {theme, name, logo} = shopFor(level);
  preview.dataset.theme = theme;
  const mark = document.getElementById('previewLogo');
  mark.hidden = !logo;
  if (logo) mark.src = logo;
  document.getElementById('previewShop').textContent = level.number + ' · ' + name;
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
  const shop = shopFor(level);
  const {name: cafe, theme, logo} = shop;
  gameView.dataset.theme = theme;
  engine.shopTheme = theme;
  const rgb = hex => hex.slice(1).match(/../g).map(channel => parseInt(channel,16)/255);
  engine.shopColor = rgb(shop.accent);
  engine.pitcherColor = rgb(shop.enamel);
  const mark = document.getElementById('previewLogo');
  const badgeLogo = document.getElementById('cafeLogo');
  badgeLogo.hidden = !logo;
  if (logo) {
    badgeLogo.src = logo;
    badgeLogo.alt = cafe;
  }
  const paint = () => {
    if (currentLevel !== level || activeView !== 'game') return;
    const counter = paintCounter(shop,logo && mark.naturalWidth ? mark : null);
    try {
      engine.setCounter(counter);
    } catch (error) {
      // Some file-based web views disallow canvas uploads containing images.
      if (error.name !== 'SecurityError') throw error;
      engine.setCounter(paintCounter(shop, null));
    }
  };
  document.getElementById('pourBarista').innerHTML = baristaSprite();
  document.getElementById('cafeName').textContent = cafe;
  document.getElementById('pourName').textContent = level.scored ? level.number+' · '+level.name : level.tutorial ? 'Tutorial' : 'Free Pour';
  pitcher.cupAngle = pitcher.targetCupAngle = level.startAngle ?? 0;
  activeView = 'game';
  paint();
  if (logo && !mark.complete) mark.addEventListener('load',paint,{once:true});
  mapView.hidden = true;
  gameView.hidden = false;
  tutorialDoneModal.hidden = true;
  if (level.tutorial) {
    tutorial.start();
  } else {
    tutorial.stop();
  }
  resetCup();
  syncTutorialUI();
  if (level.scored && !phone && !ar) camera.startIntro();
  if ((preferMotion || (dualSession.role === 'mug' && dualSession.connected)) && !pitcher.gyroActive) {
    if (ar || dualAr) startWorld();
    else void pitcher.enableGyroMode();
  }
  resizeCanvases();
}

function resetCup() {
  camera.finishIntro();
  if (overflowModalTimer) {
    clearTimeout(overflowModalTimer);
    overflowModalTimer = null;
  }
  fillLevel = INITIAL_FILL;
  hasOverfilled = false;
  overfillReason = 'fill';
  spillAmount = 0;
  scoreModal.hidden = true;
  scoreTotalEl.classList.remove('is-loss');
  btnServe.hidden = true;
  controlWhisper.classList.remove('faded');
  engine.reset();
  const savedWorldOrigin = pitcher.world?.origin ? { ...pitcher.world.origin } : null;
  const savedDualOrigin = pitcher.dualWorld?.origin ? { ...pitcher.dualWorld.origin } : null;
  pitcher.resetPosition();
  if (savedWorldOrigin && pitcher.world) {
    pitcher.world.origin = savedWorldOrigin;
  } else if (pitcher.world) {
    autoCenterPending = true;
  }
  if (savedDualOrigin && pitcher.dualWorld) {
    savedDualOrigin.startCupAngle = currentLevel.startAngle ?? 0;
    pitcher.dualWorld.origin = savedDualOrigin;
  }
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
    chip.className = `preset-chip${cp === currentPreset(physics) ? ' active' : ''}`;
    chip.textContent = cp.label;
    chip.dataset.camId = cp.id;
    chip.addEventListener('click', () => camera.select(cp));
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
  camera.syncButton();
  for (const chip of presetRowEl.querySelectorAll('.preset-chip')) {
    chip.classList.toggle('active', chip.dataset.key === activePresetKey);
  }
  const selected = currentPreset(physics);
  for (const chip of cameraPresetRowEl.querySelectorAll('.preset-chip')) {
    chip.classList.toggle('active', chip.dataset.camId === selected?.id);
  }
}

function syncPhysicsSlidersUI() {
  syncPresetChips();
  for (const [key, { input, valEl, step, isDeg }] of sliderInputs.entries()) {
    input.value = String(physics[key]);
    valEl.textContent = formatVal(physics[key], step, isDeg);
  }
}

function syncTutorialUI() {
  const step = tutorial.currentStep();
  const show = activeView === 'game' && !!step;
  tutorialCard.hidden = !show;
  controlWhisper.hidden = !!currentLevel.tutorial;
  if (!show) return;
  const modeKey = resolveControlMode({
    dualWorld: pitcher.dualWorld,
    world: pitcher.world,
    gyroActive: pitcher.gyroActive,
    phone,
  });
  tutorialStepBadge.textContent = `Step ${tutorial.index + 1} / ${TUTORIAL_STEPS.length}`;
  tutorialTitle.textContent = step.title;
  tutorialHint.textContent = step.hint[modeKey] || step.hint.desktop;
  tutorialFill.style.width = `${Math.round(tutorial.progress * 100)}%`;
  if (tutorialDots.childElementCount !== TUTORIAL_STEPS.length) {
    tutorialDots.innerHTML = TUTORIAL_STEPS.map(() => '<i></i>').join('');
  }
  [...tutorialDots.children].forEach((dot, i) => {
    dot.className = i < tutorial.index ? 'is-done' : i === tutorial.index ? 'is-now' : '';
  });
}

function handleTutorialEvent(ev) {
  if (!ev) return;
  if (ev === 'step') {
    sound('pick');
    syncTutorialUI();
  } else if (ev === 'complete') {
    sound('win');
    syncTutorialUI();
    tutorialDoneModal.hidden = false;
  }
}

function syncControlUI() {
  camera.syncButton();
  syncTutorialUI();
  const isGyro = pitcher.mode === 'gyro';
  const hasWorld = !!(pitcher.world || pitcher.dualWorld);
  btnMode.classList.toggle('active', isGyro);
  trackingInfo.hidden = !hasWorld;
  heightControl.querySelector('.height-options').hidden = hasWorld;
  heightValue.hidden = !hasWorld;
  mugTiltValue.hidden = !pitcher.dualWorld;
  modeIconEl.textContent = pitcher.dualWorld ? '2AR' : pitcher.world ? 'AR' : isGyro ? '📱' : '☝';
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
  if (pitcher.dualWorld) {
    controlWhisper.textContent = 'Tilt & spin the Mug phone · Move & tilt the Pitcher phone to pour';
  } else if (pitcher.world) {
    controlWhisper.textContent = 'Move to aim · Lower to draw · Lift to cut · Tilt forward to pour';
  } else if (isGyro) {
    controlWhisper.textContent = 'Drag to aim · Tilt to pour · Spread to lower · Pinch to lift';
  } else if (phone) {
    controlWhisper.textContent = 'Drag to pour · Spread to lower · Pinch to lift';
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
    overfillReason === 'tilt'
      ? 'Coffee spilled over the tilted rim! Slowly level the Mug phone flat as the cup fills.'
      : 'Coffee spilled over the rim! Watch the cup level out and stop pouring right as it reaches the lip.';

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
  prepareResultShare(currentLevel, scoreYoursCanvas, {spilled: true, stars: 0});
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

  prepareResultShare(currentLevel, scoreYoursCanvas, result);
  scoreModal.hidden = false;
}

// ==================== EVENT WIRING ====================
btnTutorial?.addEventListener('click', () => openLevel(TUTORIAL_LEVEL));
btnTutorialSkip?.addEventListener('click', () => handleTutorialEvent(tutorial.skipStep()));
btnTutorialMap?.addEventListener('click', showWorldMap);
btnTutorialReplay?.addEventListener('click', () => openLevel(TUTORIAL_LEVEL));
btnTutorialLevel1?.addEventListener('click', () => openLevel(CAMPAIGN_LEVELS[0]));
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

function openDualModal() {
  syncDualUI();
  dualModal.hidden = false;
}
btnMapDual?.addEventListener('click', openDualModal);
btnDual?.addEventListener('click', openDualModal);
btnDualClose?.addEventListener('click', () => { dualModal.hidden = true; });
btnRoleMug?.addEventListener('click', () => {
  dualAr?.postMessage({ type: 'hostMug' });
});
btnRolePitcher?.addEventListener('click', () => {
  dualModal.hidden = true;
  dualAr?.postMessage({ type: 'joinPitcher' });
});
btnDualDisconnect?.addEventListener('click', () => {
  dualAr?.postMessage({ type: 'disconnect' });
  dualModal.hidden = true;
});

function centerPitcher() {
  if (pitcher.dualWorld) {
    if (pitcher.dualWorld.center(performance.now(), pitcher.cupAngle)) {
      pitcher.flow = 0;
      pitcher.isPouring = false;
      sound('pick');
    }
  } else if (pitcher.world) {
    if (pitcher.world.center(performance.now())) {
      pitcher.flow = 0;
      pitcher.isPouring = false;
    }
  } else pitcher.calibrateGyro();
}
btnCalibrate.addEventListener('click', () => {
  if (pitcher.world || pitcher.dualWorld) openArPrep(true);
  else centerPitcher();
});
centerWorld.addEventListener('click', centerPitcher);
btnArReady?.addEventListener('click', startArCountdown);
btnArUseTouch?.addEventListener('click', () => {
  preferMotion = false;
  stopMotion();
  controlWhisper.classList.remove('faded');
});

const trackingHints = {
  limited: 'Pour paused. Slowly move the camera over a well-lit, textured surface.',
  waiting_pitcher: 'Waiting for Pitcher iPhone tracking… Move the Pitcher phone over a well-lit surface.',
  ready: 'Hold the pitcher ~10 cm above the mug. Tap Set center to sync.',
  outside: 'Pour paused. Move the spout back inside the cup.',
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
  leaveLevel();
  mapView.inert = true;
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
  } else if (e.code === 'BracketLeft' || e.code === 'BracketRight') {
    const delta = e.code === 'BracketLeft' ? -4 : 4;
    physics.camElevationDeg = Math.min(76, Math.max(18, physics.camElevationDeg + delta));
    updateCameraFromPhysics(physics);
    syncPhysicsSlidersUI();
  } else if (e.code === 'Enter' && scoreModal.hidden && currentLevel.scored && fillLevel > 0.45) {
    serveCup();
  }
});

// ==================== MAIN LOOP ====================
function frame(now) {
  const frameMs = now - lastFrameTime;
  const dt = Math.max(0, Math.min(frameMs / 1000, 1 / 24));
  lastFrameTime = now;

  if (activeView === 'game') {
    if (pitcher.gyroActive && (!gyroModal.hidden || !dualModal.hidden || !tutorialDoneModal.hidden || !scoreModal.hidden || !physicsDrawer.hidden)) {
      pourSound(0);
      // Freeze play while adjusting settings or looking at the result.
      requestAnimationFrame(frame);
      return;
    }
    if (arPrepState !== 'idle') {
      pourSound(0);
      if (mobileScale?.sample(frameMs)) resizeCanvases();
      engine.render(
        { active: false, cx: 0, cy: 0, screenCx: 0, screenCy: 0, flow: 0, height: 0.65, tipView: !!pitcher.world, mugView: !!pitcher.dualWorld },
        fillLevel,
        pitcher.cupAngle,
        spillAmount
      );
      requestAnimationFrame(frame);
      return;
    }
    if (mobileScale?.sample(frameMs)) resizeCanvases();
    camera.advanceIntro(now);
    const pour = pitcher.update(dt, fillLevel);
    pourSound(pour.active && !document.hidden && scoreModal.hidden ? pour.flow : 0,pour.height);
    const tiltState = pour.mugTiltDeg != null ? getCupTiltState(fillLevel, pour.mugTiltDeg) : null;

    if (pour.tracking) {
      const hint = trackingHints[pour.tracking] || trackingHints.limited;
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
      if (pitcher.world || pitcher.dualWorld) {
        const label = (heightNormToInches(pour.height) * 2.54).toFixed(1) + ' cm';
        if (heightValue.value !== label) heightValue.value = label;
      }
      if (tiltState) {
        const tiltLabel = `${Math.round(tiltState.tiltDeg)}° / ${Math.round(tiltState.maxSafeTiltDeg)}°`;
        if (mugTiltValue.value !== tiltLabel) mugTiltValue.value = tiltLabel;
        mugTiltValue.classList.toggle('is-warn', tiltState.tiltDeg > tiltState.maxSafeTiltDeg - 4);
      }
    }

    const floatFactor = engine.computeFloatFactor(pour.height, pour.flow);

    const triggerSpill = (reason) => {
      overfillReason = reason;
      if (reason === 'fill') fillLevel = 1.015;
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
    };

    if (pour.active && !hasOverfilled) {
      fillLevel += engine.addedFill(dt, pour);
      if (currentLevel.tutorial && fillLevel >= 0.96) {
        // Keep the tutorial flowing smoothly with a fresh shot if the cup gets full!
        sound('reset');
        fillLevel = INITIAL_FILL;
        engine.reset();
      } else if (fillLevel >= 1.005) {
        triggerSpill('fill');
      }
    }
    if (!hasOverfilled && !currentLevel.tutorial && tiltState && (pour.tracking === 'tracking' || pour.tracking === 'outside') && tiltState.spilling) {
      triggerSpill('tilt');
    }
    if (tutorial.active && !tutorial.completed) {
      const ev = tutorial.update(dt, pour, floatFactor);
      if (ev) handleTutorialEvent(ev);
      else tutorialFill.style.width = `${Math.round(tutorial.progress * 100)}%`;
    }

    if (pitcher.dualWorld && dualAr && now - lastHudPush > 65) {
      lastHudPush = now;
      dualAr.postMessage({
        type: 'hud',
        levelName: currentLevel.name,
        tracking: pour.tracking || 'limited',
        heightCm: +(heightNormToInches(pour.height) * 2.54).toFixed(1),
        flow: +pour.flow.toFixed(2),
        pitchDeg: Math.round(pour.pitchDegrees ?? 0),
        cx: +pour.screenCx.toFixed(3),
        cy: +pour.screenCy.toFixed(3),
        fillPct: Math.min(100, Math.round(fillLevel * 100)),
        mugTiltDeg: Math.round(tiltState?.tiltDeg ?? 0),
        maxSafeTiltDeg: Math.round(tiltState?.maxSafeTiltDeg ?? 36),
        spilled: hasOverfilled,
        canServe: !!(currentLevel.scored && !hasOverfilled && fillLevel >= 0.48),
      });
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
    mode: pitcher.dualWorld ? 'dual-arkit' : pitcher.world ? 'arkit' : pitcher.mode,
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
    camera.finishIntro();
    physics.camElevationDeg = elev;
    physics.camAzimuthDeg = azim;
    if (zoom != null) physics.camZoom = zoom;
    updateCameraFromPhysics(physics);
    syncPhysicsSlidersUI();
  },
  reset: () => {
    resetCup();
    pitcher.setCupAngleDeg(0);
    pitcher.cupAngle = 0;
  },
  openFreePour: () => openLevel(FREE_POUR_LEVEL),
  snapshotOverhead: () => {
    updateCameraFromPhysics({camElevationDeg:72, camAzimuthDeg:0, camZoom:2.08});
    engine.render(
      { active: false, cx: 0, cy: 0, screenCx: 0, screenCy: 0, flow: 0, height: 0.8 },
      fillLevel,
      pitcher.cupAngle,
      spillAmount
    );
    updateCameraFromPhysics(physics);
    return fluidCanvas.toDataURL('image/png');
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
