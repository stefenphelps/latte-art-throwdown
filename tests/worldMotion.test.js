import test from 'node:test';
import assert from 'node:assert/strict';
import { WorldMotion } from '../src/worldMotion.js';
import { DualWorldMotion } from '../src/dualWorldMotion.js';
import { PitcherController } from '../src/pitcherControls.js';
import { DEFAULT_PHYSICS, heightNormToInches } from '../src/physicsConfig.js';
import { getCupTiltState, getPitcher3DState } from '../src/cup3d.js';

function near(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-6, actual + ' vs ' + expected);
}

const neutral = [0,0,0, 1,0,0, 0,1,0];
const pouring = [0.02,-0.08,-0.01, 1,0,0, 0,Math.sqrt(0.75),-0.5];

test('ARKit metres and pitch map to calibrated cup coordinates and physical height', () => {
  const m = new WorldMotion();
  assert.equal(m.center(0), false);
  m.receive(neutral, 1);
  assert.equal(m.read(2).status, 'ready');
  assert.ok(m.center(3));
  m.receive(pouring, 4);
  const pose = m.read(5);
  near(pose.cx, 0.4);
  near(pose.cy, -0.2);
  near(heightNormToInches(pose.height) * 2.54, 2);
  near(pose.pitch, 30);
  m.center(6);
  m.receive(neutral, 7);
  const back = m.read(8);
  near(back.pitch, -30);
  near(back.cx, -0.4);
  near(back.cy, 0.2);
  near(back.height, 1);
});

test('the cup stays aligned to the starting heading as the phone turns', () => {
  const m = new WorldMotion();
  m.receive([1,2,3, 0,0,1, 0,1,0], 1);
  m.center(2);
  m.receive([1.01,2.03,3.02, 1,0,0, 0,1,0], 3);
  const pose = m.read(4);
  near(pose.cx, 0.4);
  near(pose.cy, -0.2);
  near(heightNormToInches(pose.height)*2.54, 13);
  assert.equal(m.read(254).status, 'limited');
  m.receive(neutral, 255);
  assert.equal(m.read(256).status, 'ready');
  m.center(257);
  m.receive([NaN,...neutral.slice(1)], 258);
  assert.equal(m.read(259).status, 'limited');
});

test('tracked pitcher stops at the rim or tracking loss and needs a fresh center after loss', () => {
  globalThis.window = new EventTarget();
  try {
    const p = new PitcherController(new EventTarget(), DEFAULT_PHYSICS);
    const frame = () => p.update(1/60,0.5);
    const track = pose => p.world.receive(pose,performance.now());
    p.enableWorldMode();
    track(neutral);
    p.world.center(performance.now());
    track(pouring);
    const pour = frame();
    assert.ok(pour.active && pour.tipView);
    near(getPitcher3DState(pour,0.5).pitcherTiltRad, Math.PI/3);
    near(heightNormToInches(pour.height)*2.54,2);
    track([0.06,...pouring.slice(1)]);
    assert.equal(frame().flow, 0);
    track(pouring);
    assert.ok(frame().active);
    track('limited');
    assert.equal(frame().flow,0);
    track(pouring);
    assert.equal(frame().flow,0);
    p.disableGyroMode();
    assert.equal(frame().tipView,false);
  } finally {
    delete globalThis.window;
  }
});

test('hardware gyro pitch channel stays exact and yaw-independent in solo and dual ARKit modes', () => {
  // Solo mode: calibrated tilted back -30° toward face, then tilted forward 28° while yawed 60° sideways
  const m = new WorldMotion();
  m.receive([0, 0, 0, 1, 0, 0, 0, Math.sqrt(0.75), 0.5, -30], 1);
  assert.ok(m.center(2));
  // Even with the camera basis rotated 60° in yaw, gyro pitch (-2° - (-30°) = +28°) stays exact!
  m.receive([0.01, -0.05, 0, 0.5, 0, -Math.sqrt(0.75), 0, 1, 0, -2], 3);
  const pose = m.read(4);
  assert.equal(pose.status, 'tracking');
  near(pose.cx, 0.2);
  near(pose.cy, 0);
  near(pose.pitch, 28);

  // Dual mode: Pitcher phone streams 10-element pose with hardware gyro pitch
  const dual = new DualWorldMotion();
  dual.receiveMug(mugFlat, 10);
  dual.receivePitcher([0, 0, 0, 1, 0, 0, 0, 1, 0, -25], 10);
  assert.ok(dual.center(11, 0));
  dual.receiveMug(mugFlat, 15);
  dual.receivePitcher([0, -0.06, 0, 0, 0, 1, 0, 1, 0, 5], 15);
  const dp = dual.read(16);
  assert.equal(dp.status, 'tracking');
  near(dp.pitch, 30);
});

// Face-up Mug phone pose: right = +X, top = -Z (so screen normal right x top = +Y up!)
const mugFlat = [0, 0, 0, 1, 0, 0, 0, 0, -1];

test('dual-hand ARKit combines 1:1 Mug and Pitcher 3D movement, tilt and spin without cross-coupling', () => {
  const dual = new DualWorldMotion();
  dual.receiveMug(mugFlat, 10);
  assert.equal(dual.read(11).status, 'waiting_pitcher');
  dual.receivePitcher(neutral, 12);
  assert.equal(dual.read(13).status, 'ready');
  assert.equal(dual.center(14, 0), true);

  // Move Pitcher +2 cm right, -4 cm down, -1 cm forward AND move Mug +1 cm right, +2 cm up:
  // Relative: +1 cm right (cx = 0.2), -1 cm forward (cy = -0.2), clearance = 10 - 6 = 4 cm!
  const mugRaised = [0.01, 0.02, 0, 1, 0, 0, 0, 0, -1];
  const pitcherPour = [0.02, -0.04, -0.01, 1, 0, 0, 0, Math.sqrt(0.75), -0.5];
  dual.receiveMug(mugRaised, 20);
  dual.receivePitcher(pitcherPour, 20);
  const pose = dual.read(25);
  assert.equal(pose.status, 'tracking');
  near(pose.cx, 0.2);
  near(pose.cy, -0.2);
  near(heightNormToInches(pose.height) * 2.54, 4);
  near(pose.pitch, 30);
  near(pose.mugTiltDeg, 0);
  near(pose.cupAngle, 0);

  // Tilt Mug phone 25° sideways (right edge down toward right-hand pitcher): mugTiltDeg = 25°, zero false yaw!
  const rad = (25 * Math.PI) / 180;
  const mugRolled = [0, 0, 0, Math.cos(rad), -Math.sin(rad), 0, 0, 0, -1];
  dual.receiveMug(mugRolled, 30);
  dual.receivePitcher(neutral, 30);
  const tilted = dual.read(35);
  near(tilted.mugTiltDeg, 25);
  near(tilted.cupAngle, 0);

  // Spin Mug phone 90° clockwise around gravity while keeping it tilted 25°: cupAngle = +π/2!
  // Rotate (rx, ry, rz) & (tx, ty, tz) by +90° clockwise in XZ: (x, y, z) -> (-z, y, x)
  const mugSpunTilted = [0, 0, 0, 0, -Math.sin(rad), Math.cos(rad), 1, 0, 0];
  dual.receiveMug(mugSpunTilted, 40);
  dual.receivePitcher(neutral, 40);
  const spun = dual.read(45);
  near(spun.mugTiltDeg, 25);
  near(spun.cupAngle, Math.PI / 2);
});

test('manual mug tilt allows steep barista tilt when low and spills when left tilted near full', () => {
  const lowSafe = getCupTiltState(0.36, 25);
  assert.equal(lowSafe.spilling, false);
  assert.ok(lowSafe.maxSafeTiltDeg > 35);

  const lowTooSteep = getCupTiltState(0.36, 41);
  assert.equal(lowTooSteep.spilling, true);

  const fullLevel = getCupTiltState(0.94, 2);
  assert.equal(fullLevel.spilling, false);

  const fullTiltedSpill = getCupTiltState(0.94, 15);
  assert.equal(fullTiltedSpill.spilling, true);
});

test('dual-hand PitcherController uses top-down mugView and pauses safely on tracking loss', () => {
  globalThis.window = new EventTarget();
  try {
    const p = new PitcherController(new EventTarget(), DEFAULT_PHYSICS);
    p.enableDualWorldMode();
    const now = performance.now();
    p.dualWorld.receiveMug(mugFlat, now);
    p.dualWorld.receivePitcher(neutral, now);
    assert.equal(p.dualWorld.center(now, 0), true);
    p.dualWorld.receiveMug(mugFlat, now + 5);
    p.dualWorld.receivePitcher(pouring, now + 5);
    const active = p.update(1 / 60, 0.5);
    assert.equal(active.mugView, true);
    assert.equal(active.tipView, false);
    assert.equal(active.active, true);
    near(active.mugTiltDeg, 0);

    // Losing Pitcher phone immediately disarms pouring and requires resync
    p.dualWorld.receivePitcher('limited', now + 10);
    assert.equal(p.update(1 / 60, 0.5).flow, 0);
    p.dualWorld.receivePitcher(pouring, now + 15);
    assert.equal(p.update(1 / 60, 0.5).flow, 0);
  } finally {
    delete globalThis.window;
  }
});
