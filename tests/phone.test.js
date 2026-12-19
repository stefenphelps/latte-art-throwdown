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

test('tilt ignores heading and roll, and zeroes when the screen rotates', () => {
  const m = new PhoneMotion();
  assert.equal(m.orient({beta:null, gamma:0}), false);
  m.orient({beta:52, gamma:0});
  m.orient({beta:32, gamma:45, alpha:270});
  close(m.pitch, 20);
  for (const angle of [90, -90]) {
    m.orient({beta:0, gamma:-angle/2}, angle);
    close(m.pitch, 0);
    m.orient({beta:0, gamma:-angle/3}, angle);
    close(m.pitch, 15);
  }
});

test('tilt, drag and height stay independent, including multi-touch and cancellation', async () => {
  const win = globalThis.window = new EventTarget();
  win.DeviceOrientationEvent = {requestPermission: async () => 'denied'};
  const stage = new EventTarget();
  stage.getBoundingClientRect = () => ({width:390, height:740});
  stage.classList = {remove() {}};
  const p = new PitcherController(stage, DEFAULT_PHYSICS);
  const pointer = (type, clientX, clientY, pointerId = 1) => stage.dispatchEvent(
    Object.assign(new Event(type), {pointerId, pointerType:'touch', button:0, clientX, clientY}));
  const tilt = (beta, gamma = 0) => win.dispatchEvent(
    Object.assign(new Event('deviceorientation'), {beta, gamma}));
  const settle = () => {
    for (let i = 0; i < 60; i++) p.update(1/60, 0.5);
  };
  assert.equal(await p.enableGyroMode(), false);
  assert.equal(p.mode, 'pointer');
  win.DeviceOrientationEvent.requestPermission = async () => 'granted';
  assert.equal(await p.enableGyroMode(), true);
  assert.equal(p.mode, 'pointer');
  tilt(55);
  assert.equal(p.mode, 'gyro');
  pointer('pointerdown',100,200);
  pointer('pointermove',139,122);
  settle();
  close(p.cx,0.2);
  close(p.cy,-0.36);
  close(p.height,0.8);
  close(p.flow,0);
  pointer('pointerdown',20,500,2);
  p.setBaseHeight(0.06);
  pointer('pointerup',20,500,2);
  pointer('pointermove',100,161);
  pointer('pointerup',100,161);
  tilt(30,33);
  settle();
  close(p.cx,0);
  close(p.cy,-0.16);
  close(p.height,0.06);
  close(p.flow,20.5/27);
  pointer('pointerdown',320,400);
  p.setBaseHeight(0.84);
  settle();
  close(p.cy,-0.16);
  close(p.height,0.84);
  close(p.flow,20.5/27);
  pointer('pointermove',320,700);
  settle();
  close(p.cy,0.86);
  pointer('pointermove',320,661);
  pointer('pointercancel',320,661);
  pointer('pointermove',100,100);
  tilt(55);
  settle();
  close(p.cy,0.66);
  close(p.flow,0);
  tilt(30);
  p.calibrateGyro();
  settle();
  close(p.cy,0.04);
  close(p.height,0.84);
  close(p.flow,0);
  p.disableGyroMode();
  tilt(10);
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

test('pinch changes height independently and either finger can resume aim', () => {
  globalThis.window = new EventTarget();
  try {
    for (const mode of ['gyro','pointer']) {
      for (const firstUp of [1,2]) {
        const stage = new EventTarget();
        stage.getBoundingClientRect = () => ({left:0, top:0, width:400, height:740});
        stage.classList = {remove() {}, add() {}};
        const p = new PitcherController(stage, DEFAULT_PHYSICS);
        p.mode = mode;
        p.gyroActive = mode === 'gyro';
        const touch = (type,pointerId,clientX) => stage.dispatchEvent(
          Object.assign(new Event(type), {pointerId, pointerType:'touch', button:0, clientX, clientY:370}));
        touch('pointerdown',1,200);
        const aim = [p.targetCx,p.targetCy];
        touch('pointerdown',2,270);
        touch('pointermove',2,354);
        close(p.targetHeight,0.30);
        touch('pointermove',1,120);
        close(p.targetHeight,0);
        touch('pointermove',1,162);
        close(p.targetHeight,0.25);
        assert.deepEqual([p.targetCx,p.targetCy],aim);
        touch('pointerup',firstUp,firstUp===1?162:354);
        touch('lostpointercapture',firstUp,0);
        const survivor = 3-firstUp;
        const x = survivor===1 ? 162 : 354;
        touch('pointermove',survivor,x);
        assert.deepEqual([p.targetCx,p.targetCy],aim);
        touch('pointermove',survivor,x+20);
        close(p.targetCx,aim[0]+0.1);
        touch('pointercancel',survivor,x+20);
        assert.equal(p.update(1/60,0.5).active,false);
        close(p.targetHeight,0.25);
      }
    }
  } finally {
    delete globalThis.window;
  }
});

test('the café intro returns to the selected camera without changing its settings', () => {
  const preset = {camElevationDeg:68,camAzimuthDeg:-16,camZoom:1.46};
  updateCameraFromPhysics(preset);
  const initial = structuredClone(CUP_3D);
  updateCameraFromPhysics(preset,1);
  assert.ok(Math.hypot(...CUP_3D.camPos) > Math.hypot(...initial.camPos));
  updateCameraFromPhysics(preset,0);
  assert.deepEqual(CUP_3D, initial);
  updateCameraFromPhysics(DEFAULT_PHYSICS);
});

test('switching out of tip view keeps tilt, height and aim active', () => {
  globalThis.window = new EventTarget();
  try {
    const pitcher = new PitcherController(new EventTarget(),DEFAULT_PHYSICS);
    pitcher.gyroActive = true;
    pitcher.mode = 'gyro';
    pitcher.motion.orient({beta:50,gamma:0});
    pitcher.motion.orient({beta:30,gamma:0});
    pitcher.setBaseHeight(0.25);
    pitcher.targetCx = 0.3;
    for (let i=0;i<90;i++) pitcher.update(1/60,0.5);
    const tip = pitcher.update(1/60,0.5);
    assert.ok(tip.active && tip.tipView);
    pitcher.followTip = false;
    const wide = pitcher.update(1/60,0.5);
    assert.equal(wide.tipView,false);
    for (const key of ['flow','height','screenCx','screenCy']) close(tip[key],wide[key]);
  } finally {
    delete globalThis.window;
  }
});
