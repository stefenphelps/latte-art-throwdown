import { makeBed, sampleRate } from './ambience.js';

// Synthesized locally. Start the audio graph only from a user gesture.
let context, master, milk, background;
let scene = null;
const buffers = new Map();
let muted = false;
let pouring = false;
try { muted = localStorage.getItem('crema.muted') === '1'; } catch {}

function ensureBuffer(kind) {
  if (!buffers.has(kind)) {
    const samples = makeBed(kind);
    const buffer = context.createBuffer(1, samples.length, sampleRate);
    buffer.copyToChannel(samples, 0);
    buffers.set(kind, buffer);
  }
  return buffers.get(kind);
}

function loop(kind) {
  const source = context.createBufferSource();
  source.buffer = ensureBuffer(kind);
  source.loop = true;
  const gain = context.createGain();
  gain.gain.value = 0;
  source.connect(gain).connect(master);
  source.start();
  return {source, gain: gain.gain};
}

function syncScene() {
  const wanted = muted || document.hidden ? null : scene;
  if (!context || (background?.kind ?? null) === wanted) return;
  const now = context.currentTime;
  if (background) {
    background.gain.setTargetAtTime(0, now, 0.07);
    background.source.stop(now + 0.45);
    background = null;
  }
  if (wanted) {
    background = {kind:wanted, ...loop(wanted)};
    background.gain.setTargetAtTime(1.45, now, 0.35);
  }
}

export function setAmbience(levelId) {
  scene = !levelId ? null : levelId === 'dot' ? 'diesel' : 'cafe';
  syncScene();
}

export function wakeAudio() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (muted || !Ctx) return;
  if (!context) {
    context = new Ctx();
    master = context.createGain();
    master.gain.value = 0.92;
    master.connect(context.destination);
    milk = loop('milk');
    syncScene();
    // Pre-warm the cozy café bed in the background so entering Level 2+ never hitches
    if (typeof setTimeout === 'function' && !buffers.has('cafe')) {
      setTimeout(() => {
        if (context && !buffers.has('cafe')) ensureBuffer('cafe');
      }, 450);
    }
  }
  if (context.state !== 'running') context.resume().catch(()=>{});
}
if (typeof window !== 'undefined') window.cremaAudioResume = wakeAudio;

export function pourSound(flow, height = 0, fillLevel = 0.5) {
  if (!context || (!flow && !pouring)) return;
  pouring = flow > 0;
  const now = context.currentTime;
  const fillProg = Math.max(0, Math.min(1, (fillLevel - 0.36) / 0.64));
  // Helmholtz mug-cavity pitch gently rises as the ceramic cup fills toward the brim!
  const vol = flow * (0.40 + 0.46 * height);
  const rate = 0.80 + height * 0.32 + flow * 0.08 + fillProg * 0.24;
  milk.gain.setTargetAtTime(vol, now, 0.035);
  milk.source.playbackRate.setTargetAtTime(rate, now, 0.07);
}

const notes = {
  pick: [392, 523.25, 659.25],
  enter: [523.25, 659.25, 783.99],
  locked: [246.94, 196.0],
  win: [523.25, 659.25, 783.99, 987.77, 1174.66],
  star: [587.33, 659.25, 783.99, 880.0, 1046.5],
  spill: [293.66, 220.0, 146.83, 98.0],
  turn: [493.88],
  reset: [659.25, 493.88],
  step: [164.81],
  serve: [440.0, 659.25],
};

function playTone(hz, startAt, peak, duration, type = 'triangle', overtone = 0.22) {
  const voice = context.createOscillator();
  const gain = context.createGain();
  voice.type = type;
  voice.frequency.setValueAtTime(hz, startAt);
  gain.gain.setValueAtTime(0, startAt);
  gain.gain.linearRampToValueAtTime(peak, startAt + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
  voice.connect(gain).connect(master);
  voice.start(startAt);
  voice.stop(startAt + duration);

  if (overtone > 0) {
    const bell = context.createOscillator();
    const bGain = context.createGain();
    bell.type = 'sine';
    bell.frequency.setValueAtTime(hz * 2, startAt);
    bGain.gain.setValueAtTime(0, startAt);
    bGain.gain.linearRampToValueAtTime(peak * overtone, startAt + 0.005);
    bGain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration * 0.55);
    bell.connect(bGain).connect(master);
    bell.start(startAt);
    bell.stop(startAt + duration * 0.55);
  }
}

export function sound(event, index = null) {
  if (!context || muted) return;
  const seq = notes[event];
  if (!seq) return;
  if (event === 'star' && index != null) {
    const hz = seq[Math.max(0, Math.min(seq.length - 1, index))];
    playTone(hz, context.currentTime, 0.085, 0.36, 'triangle', 0.34);
    return;
  }
  const spacing = event === 'win' ? 0.078 : 0.092;
  seq.forEach((hz, i) => {
    const t = context.currentTime + i * spacing;
    const isStep = event === 'step';
    const dur = isStep ? 0.08 : event === 'win' ? 0.48 : 0.30;
    const vol = isStep ? 0.032 : event === 'turn' ? 0.065 : 0.085;
    playTone(hz, t, vol, dur, isStep ? 'sine' : 'triangle', isStep ? 0 : 0.25);
  });
}

export function setupSound(button) {
  function paint() {
    button.setAttribute('aria-label',muted?'Turn sound on':'Mute sound');
    button.title = button.getAttribute('aria-label');
    button.innerHTML = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9h4l6-5v16l-6-5H3z"/><path d="${muted?'M17 9l5 6m0-6l-5 6':'M16 8q4 4 0 8m3-11q7 7 0 14'}"/></svg>`;
  }
  paint();
  document.addEventListener('pointerdown', wakeAudio, {passive:true});
  document.addEventListener('touchstart', wakeAudio, {passive:true});
  document.addEventListener('keydown', wakeAudio);
  document.addEventListener('click', wakeAudio, true);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pourSound(0);
    syncScene();
  });
  button.onclick = () => {
    muted = !muted;
    wakeAudio();
    if (master) master.gain.setTargetAtTime(muted ? 0 : 0.92, context.currentTime, 0.012);
    syncScene();
    try { localStorage.setItem('crema.muted', muted?'1':'0'); } catch {}
    paint();
    sound('turn');
  };
}
