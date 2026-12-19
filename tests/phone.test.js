import test from 'node:test';
import assert from 'node:assert/strict';
import { PhoneMotion } from '../src/phoneMotion.js';
import { PitcherController } from '../src/pitcherControls.js';
import { DEFAULT_PHYSICS } from '../src/physicsConfig.js';
import {
  getPitcher3DState, updateTipCamera, cupScreenToViewportNorm, raycastViewportToCoffee,
  cupLocalToViewportNorm, updateCameraFromPhysics, CUP_3D,
} from '../src/cup3d.js';

function close(actual, expected, tolerance = 1e-6) {
  assert.ok(Math.abs(actual - expected) < tolerance, actual + ' vs ' + expected);
}

test('orientation calibration, compass wrap, rotation and missing heading', () => {
  const m = new PhoneMotion();
  assert.equal(m.orient({beta:null,gamma:1},0), false);
  m.orient({alpha:358,beta:55,gamma:0},0);
  m.orient({alpha:2,beta:32,gamma:0},0);
  close(m.yaw,-4);
  close(m.pitch,23);
  close(m.roll,0);
  m.orient({alpha:null,beta:0,gamma:-50},90);
  close(m.pitch,0);
  m.orient({alpha:null,beta:0,gamma:-25},90);
  close(m.pitch,25);
  close(m.roll,0);
  close(m.yaw,0);
});

test('a tilted phone translates on each world axis and holds still without drift', () => {
  const c = Math.SQRT1_2;
  for (const [axis, acceleration] of [
    [0,{x:3,y:0,z:0}], [1,{x:0,y:-3*c,z:3*c}], [2,{x:0,y:3*c,z:3*c}],
  ]) {
    const m = new PhoneMotion();
    m.orient({beta:45,gamma:0,alpha:88},0);
    for (let i = 0; i < 50; i++) {
      m.move({acceleration: i < 12 ? acceleration : {x:0,y:0,z:0}, timeStamp:10*i});
    }
    assert.ok(m.position[axis] > 0.03);
    m.position.forEach((value,i) => { if (i !== axis) close(value,0); });
    assert.deepEqual(m.velocity,[0,0,0]);
    m.reset();
    assert.deepEqual(m.position,[0,0,0]);
  }
});

test('permission denial stays in touch mode and valid readings enable motion', async () => {
  const win = globalThis.window = new EventTarget();
  win.DeviceOrientationEvent = {requestPermission: async () => 'denied'};
  const p = new PitcherController(new EventTarget(), DEFAULT_PHYSICS);
  assert.equal(await p.enableGyroMode(),false);
  assert.equal(p.mode,'pointer');
  win.DeviceOrientationEvent.requestPermission = async () => 'granted';
  win.DeviceMotionEvent = win.DeviceOrientationEvent;
  assert.equal(await p.enableGyroMode(),true);
  assert.equal(p.mode,'pointer');
  const orient = (beta, gamma, alpha) => win.dispatchEvent(
    Object.assign(new Event('deviceorientation'), {beta,gamma,alpha}));
  orient(55,0,0);
  assert.equal(p.mode,'gyro');
  orient(31,6,6);
  for (let i=0; i<14; i++) {
    const event = new Event('devicemotion');
    Object.defineProperty(event, 'timeStamp', {value:i*20});
    event.acceleration = {x:0,y:-2,z:-3};
    win.dispatchEvent(event);
  }
  for (let i=0; i<20; i++) p.update(1/60,0.6);
  assert.ok(p.cx>0.15 && p.cy< -0.1 && p.height<0.1 && p.flow>0.6);
  p.calibrateGyro();
  close(p.update(1/60,0.6).flow,0);
  p.disableGyroMode();
  orient(12,0,0);
  assert.equal(p.mode,'pointer');
  delete globalThis.window;
});

test('active and idle spout views agree with raycast and rotated guides', () => {
  for (const fill of [0.36,0.66,0.96]) {
    for (const height of [0.06,0.8]) {
      const pour = {screenCx:0.24,screenCy:-0.35,height,tipView:true};
      const state = getPitcher3DState(pour,fill);
      assert.deepEqual(state.spoutWorld,getPitcher3DState({...pour,flow:1},fill).spoutWorld);
      updateTipCamera(state);
      const [x,y] = cupScreenToViewportNorm(0.24,-0.35,390,740,fill);
      close(x,0.5);
      assert.ok(y>0.35 && y<0.65);
      const hit = raycastViewportToCoffee(x,y,390,740,fill,Math.PI);
      close(hit.screenCx,0.24);
      close(hit.screenCy,-0.35);
      const guide = cupLocalToViewportNorm(-0.24,0.35,390,740,fill,Math.PI);
      close(guide[0],x);
      close(guide[1],y);
    }
  }
  updateCameraFromPhysics(DEFAULT_PHYSICS);
  close(CUP_3D.fovScale, DEFAULT_PHYSICS.camZoom);
});

test('a real stop after an 8 cm dip stays low, then a lift returns high', () => {
  for (const hz of [30, 60, 100]) {
    for (const duration of [0.4, 0.8, 1.2, 1.6]) {
      globalThis.window = new EventTarget();
      const p = new PitcherController(new EventTarget(), DEFAULT_PHYSICS);
      p.mode = 'gyro';
      p.gyroActive = true;
      p.motion.orient({beta:55, gamma:0},0);
      p.motion.orient({beta:30, gamma:0},0);
      let frame = 0;
      function travel(distance) {
        for (let i=0; i < (duration+0.6)*hz; i++) {
          // Smooth rest-to-rest motion including the opposite braking impulse.
          const t = i/hz;
          const a = t < duration ? 2*Math.PI*distance/duration**2*Math.sin(2*Math.PI*t/duration) : 0;
          p.motion.move({
            timeStamp: frame++*1000/hz,
            acceleration: {x:0,y:a/2,z:a*Math.sqrt(3)/2},
          });
          p.update(1/hz,0.6);
        }
      }
      travel(-0.08);
      assert.ok(p.height < DEFAULT_PHYSICS.floatHeightCutoff, [hz,duration,p.height].join(' '));
      close(p.flow,20.5/27);
      travel(0.08);
      close(p.height,0.8,0.05);
      p.setBaseHeight(0.06);
      travel(0.08);
      close(p.height,0.06);
      p.setBaseHeight(0.84);
      travel(-0.08);
      close(p.height,0.84);
      p.resumeHeightMotion();
      travel(-0.08);
      assert.ok(p.height < DEFAULT_PHYSICS.floatHeightCutoff);
    }
  }
  delete globalThis.window;
});
