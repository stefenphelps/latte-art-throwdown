import test from 'node:test';
import assert from 'node:assert/strict';
import { TutorialCoach, TUTORIAL_STEPS, resolveControlMode } from '../src/tutorial.js';
import { CAMPAIGN_LEVELS, TUTORIAL_LEVEL } from '../src/levels.js';

test('tutorial progresses through all 5 barista control steps from live gestures', () => {
  const coach = new TutorialCoach();
  assert.equal(coach.currentStep(), null);
  coach.start();
  assert.equal(coach.currentStep().id, 'aim');

  // 1. Aim across the cup
  let ev = null;
  for (let i = 0; i <= 10 && !ev; i++) {
    ev = coach.update(1 / 30, { active: false, screenCx: -0.3 + i * 0.08, screenCy: 0, flow: 0 }, 0);
  }
  assert.equal(ev, 'step');
  assert.equal(coach.currentStep().id, 'highPour');

  // 2. High pour (floatFactor < 0.28)
  ev = null;
  for (let i = 0; i < 30 && !ev; i++) {
    ev = coach.update(1 / 30, { active: true, releasing: false, screenCx: 0, screenCy: 0, flow: 0.78 }, 0.05);
  }
  assert.equal(ev, 'step');
  assert.equal(coach.currentStep().id, 'lowFoam');

  // 3. Low floating foam (floatFactor > 0.65)
  ev = null;
  for (let i = 0; i < 30 && !ev; i++) {
    ev = coach.update(1 / 30, { active: true, releasing: false, screenCx: 0, screenCy: 0, flow: 0.76 }, 0.95);
  }
  assert.equal(ev, 'step');
  assert.equal(coach.currentStep().id, 'wiggle');

  // 4. Side-to-side wiggle while pouring low
  ev = null;
  const xs = [0, 0.14, -0.14, 0.14, -0.14];
  for (const x of xs) {
    if (ev) break;
    ev = coach.update(1 / 30, { active: true, releasing: false, screenCx: x, screenCy: 0, flow: 0.74 }, 0.92);
  }
  assert.equal(ev, 'step');
  assert.equal(coach.currentStep().id, 'cut');

  // 5. High pull-through cut
  ev = null;
  for (let i = 0; i <= 15 && !ev; i++) {
    ev = coach.update(1 / 30, { active: true, releasing: false, screenCx: 0, screenCy: -0.4 + i * 0.06, flow: 0.76 }, 0.02);
  }
  assert.equal(ev, 'complete');
  assert.equal(coach.completed, true);
  assert.equal(coach.currentStep(), null);
});

test('tutorial adapts instructions to every input mode and supports skipping', () => {
  assert.equal(resolveControlMode({ dualWorld: {} }), 'dual');
  assert.equal(resolveControlMode({ world: {} }), 'arkit');
  assert.equal(resolveControlMode({ gyroActive: true }), 'gyro');
  assert.equal(resolveControlMode({ phone: true }), 'touch');
  assert.equal(resolveControlMode({}), 'desktop');

  for (const step of TUTORIAL_STEPS) {
    for (const mode of ['arkit', 'dual', 'gyro', 'touch', 'desktop']) {
      assert.ok(step.hint[mode]?.length > 10, `${step.id} missing ${mode} hint`);
    }
  }

  const coach = new TutorialCoach();
  coach.start();
  for (let i = 0; i < TUTORIAL_STEPS.length - 1; i++) {
    assert.equal(coach.skipStep(), 'step');
  }
  assert.equal(coach.skipStep(), 'complete');
  assert.equal(CAMPAIGN_LEVELS.length, 10);
  assert.equal(TUTORIAL_LEVEL.tutorial, true);
});
