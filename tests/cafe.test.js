import test from 'node:test';
import assert from 'node:assert/strict';
import { streamWidth } from '../src/fluidEngine.js';
import { PitcherController } from '../src/pitcherControls.js';
import { DEFAULT_PHYSICS } from '../src/physicsConfig.js';
import { ProgressionStore } from '../src/worldMap.js';
import { CAMPAIGN_LEVELS } from '../src/levels.js';
import { shops, baristas, sprite } from '../src/cafeArt.js';

test('milk starts fine and thickens with time and flow', () => {
  const width = (flow,streamAge) => streamWidth({flow,streamAge});
  assert.equal(width(0,1),0);
  assert.ok(width(1,0.02)<width(1,0.12));
  assert.ok(width(1,0.12)<width(1,0.24));
  assert.equal(width(1,0.24),width(1,3));
  assert.ok(width(0.3,1)<width(0.76,1));
  assert.ok(width(0.76,1)<width(1,1));
});

test('tilt mode rotates the cup beneath a fixed target without starting flow', () => {
  globalThis.window = new EventTarget();
  try {
    const p = new PitcherController(new EventTarget(),DEFAULT_PHYSICS);
    p.gyroActive = true;
    p.mode = 'gyro';
    p.targetCx = 0.45;
    p.targetCy = 0;
    for (let i=0; i<6; i++) p.rotateCupByDeg(15);
    let state;
    for (let i=0; i<60; i++) state = p.update(1/60,0.5);
    assert.equal(state.screenCx,0.45);
    assert.ok(Math.abs(state.cy+0.45)<1e-5);
    assert.equal(state.active,false);
    p.rotateCupByDeg(-105);
    assert.equal(p.getCupAngleDeg(),345);
  } finally {
    delete globalThis.window;
  }
});

test('each café unlocks at three stars and all characters have distinct artwork', () => {
  const progress = new ProgressionStore();
  assert.equal(CAMPAIGN_LEVELS.length,10);
  assert.equal(shops.length,CAMPAIGN_LEVELS.length);
  assert.equal(new Set(baristas.map((_,i)=>sprite(i))).size,3);
  CAMPAIGN_LEVELS.forEach(({id},i)=>{
    assert.equal(progress.getHighestUnlockedIndex(),i);
    progress.recordStars(id,2);
    assert.equal(progress.getHighestUnlockedIndex(),i);
    progress.recordStars(id,3);
  });
  assert.equal(progress.getTotalStars(),30);
});
