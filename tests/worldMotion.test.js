import test from 'node:test';
import assert from 'node:assert/strict';
import { WorldMotion } from '../src/worldMotion.js';
import { PitcherController } from '../src/pitcherControls.js';
import { DEFAULT_PHYSICS, heightNormToInches } from '../src/physicsConfig.js';
import { getPitcher3DState } from '../src/cup3d.js';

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
