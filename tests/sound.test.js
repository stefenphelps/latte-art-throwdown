import test from 'node:test';
import assert from 'node:assert/strict';
import {makeBed, sampleRate} from '../src/ambience.js';

test('ambient loops keep headroom and leave silence between passing trucks', () => {
  let seed = 27;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (const name of ['milk','cafe','diesel']) {
    const data = makeBed(name,random);
    const peak = data.reduce((p,x)=>Math.max(p,Math.abs(x)),0);
    assert.ok(peak > 0.01 && peak < 0.12);
    if (name === 'diesel') {
      assert.ok(data.slice(12 * sampleRate).every(x=>x===0));
    }
  }
});

test('audio follows level, mute, visibility and return to map', async () => {
  const sources = [];
  const param = {setTargetAtTime(){}, setValueAtTime(){}, linearRampToValueAtTime(){}, exponentialRampToValueAtTime(){}};
  const node = () => ({
    connect(next){return next;}, start(){}, stop(){this.stopped = true;},
    gain:{...param}, frequency:param, playbackRate:param,
  });
  class AudioContext {
    state = 'running';
    currentTime = 0;
    createGain = node;
    createOscillator = node;
    createBuffer(_, length, rate) { return {duration:length/rate, copyToChannel(){}}; }
    createBufferSource() {
      const source = node();
      sources.push(source);
      return source;
    }
  }
  globalThis.document = new EventTarget();
  globalThis.window = {AudioContext};
  globalThis.AudioContext = AudioContext;
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem(){},setItem(){}}});
  const {setupSound,setAmbience,wakeAudio} = await import('../src/sound.js');
  const button = {setAttribute() {}, getAttribute() {}};
  setupSound(button);
  const active = () => sources.filter(s=>!s.stopped).map(s=>s.buffer.duration);
  setAmbience('dot');
  wakeAudio();
  assert.deepEqual(active(),[4,32]);
  setAmbience('heart');
  setAmbience('swan');
  assert.deepEqual(active(),[4,24]);
  button.onclick();
  assert.deepEqual(active(),[4]);
  button.onclick();
  assert.deepEqual(active(),[4,24]);
  document.hidden = true;
  document.dispatchEvent(new Event('visibilitychange'));
  assert.deepEqual(active(),[4]);
  document.hidden = false;
  document.dispatchEvent(new Event('visibilitychange'));
  assert.deepEqual(active(),[4,24]);
  setAmbience(null);
  assert.deepEqual(active(),[4]);
});
