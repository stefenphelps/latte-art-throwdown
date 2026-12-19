import test from 'node:test';
import assert from 'node:assert/strict';
import { MilkFluidEngine, streamTaper } from '../src/fluidEngine.js';
import { DEFAULT_PHYSICS, inchesToHeightNorm } from '../src/physicsConfig.js';
import { MobileRenderScale } from '../src/renderScale.js';

const cm = distance => inchesToHeightNorm(distance / 2.54);

test('lifting changes foam and stream width without changing milk volume', () => {
  const engine = Object.assign(Object.create(MilkFluidEngine.prototype), {physics: DEFAULT_PHYSICS});
  const low = {active:true, height:cm(1), flow:0.78};
  const high = {...low, height:cm(10)};
  assert.equal(engine.addedFill(1,low), engine.addedFill(1,high));
  assert.equal(engine.addedFill(1,{...high,active:false}),0);
  assert.ok(engine.addedFill(1,low) > engine.addedFill(1,{...low,flow:0.45}));
  assert.ok(streamTaper(high) < streamTaper(low));
  assert.ok(streamTaper(high) > streamTaper({...high,flow:0.3}));
  assert.ok(engine.computeFloatFactor(low.height,low.flow) > 0.95);
  assert.equal(engine.computeFloatFactor(high.height,high.flow),0);
  assert.ok(engine.computeFloatFactor(cm(2),0.78) > engine.computeFloatFactor(cm(2),0.35));
});

test('fresh espresso sleeps, a pour wakes the solver, and residual motion settles', () => {
  const engine = Object.create(MilkFluidEngine.prototype);
  let passes = 0;
  engine.time = engine.settleRemaining = 0;
  engine._substep = () => passes++;
  const pour = {active:false,cx:0,prevCx:0,cy:0,prevCy:0};
  engine.step(1/60,pour);
  assert.equal(passes,0);
  engine.step(1/60,{...pour,active:true});
  assert.equal(passes,1);
  for (let i=0;i<180;i++) engine.step(1/60,pour);
  assert.ok(passes>60 && passes<180);
  const settled = passes;
  engine.step(1/60,pour);
  assert.equal(passes,settled);
  engine.step(1/60,{...pour,active:true});
  assert.equal(passes,settled+1);
});

test('mobile resolution scales down under sustained load and recovers gradually', () => {
  const scale = new MobileRenderScale();
  const ratio = () => scale.ratio(390,740,2);
  const initial = ratio();
  assert.equal(scale.ratio(740,390,2),initial);
  assert.ok(390*740*initial**2 <= 800001);
  assert.equal(scale.sample(1500),false);
  for (let i=0;i<30;i++) scale.sample(34);
  const lower = ratio();
  assert.ok(lower < initial);
  for (let i=0;i<240;i++) scale.sample(17);
  assert.equal(ratio(),lower);
  for (let i=0;i<60;i++) scale.sample(17);
  assert.equal(ratio(),initial);
});

test('120 Hz input retains the stroke endpoints and a brief pour on release', () => {
  const engine = Object.create(MilkFluidEngine.prototype);
  const steps = [];
  engine.time = 0;
  engine._advance = (dt, input) => steps.push({dt, input});
  const pour = {active:true,flow:0.75,prevCx:0,prevCy:0,cx:0.02,cy:0};
  engine.step(1/120,pour);
  engine.step(1/120,{...pour,prevCx:0.02,cx:0.04});
  assert.equal(steps.length,1);
  assert.equal(steps[0].dt,1/60);
  assert.equal(steps[0].input.prevCx,0);
  assert.equal(steps[0].input.cx,0.04);
  engine.step(1/120,pour);
  engine.step(1/120,{...pour,active:false,flow:0});
  assert.equal(steps[1].dt,1/120);
  assert.equal(steps[1].input.flow,0.75);
});
