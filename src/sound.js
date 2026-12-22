import { makeBed, sampleRate } from './ambience.js';

// Synthesized locally. Start the audio graph only from a user gesture.
let context, master, milk, background;
let scene = null;
const buffers = new Map();
let muted = false;
let pouring = false;
try { muted = localStorage.getItem('crema.muted') === '1'; } catch {}

function loop(kind) {
  if (!buffers.has(kind)) {
    const samples = makeBed(kind);
    const buffer = context.createBuffer(1, samples.length, sampleRate);
    buffer.copyToChannel(samples, 0);
    buffers.set(kind, buffer);
  }
  const source = context.createBufferSource();
  source.buffer = buffers.get(kind);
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
  }
  if (context.state !== 'running') context.resume().catch(()=>{});
}
if (typeof window !== 'undefined') window.cremaAudioResume = wakeAudio;

export function pourSound(flow, height=0) {
  if (!context || (!flow && !pouring)) return;
  pouring = flow > 0;
  const now = context.currentTime;
  milk.gain.setTargetAtTime(flow * (0.42 + 0.48*height), now, 0.035);
  milk.source.playbackRate.setTargetAtTime(0.84 + height*0.36 + flow*0.1, now, 0.08);
}

const notes = {
  pick:[392,523,659], enter:[523,784], locked:[247,196],
  win:[523,659,784,1047], spill:[294,220,147,98], turn:[490], reset:[660,440], step:[156],
};
export function sound(event) {
  if (!context || muted) return;
  notes[event].forEach((hz,i)=>{
    const t = context.currentTime + i*0.095;
    const voice = context.createOscillator();
    const gain = context.createGain();
    voice.type = 'triangle';
    voice.frequency.setValueAtTime(hz,t);
    gain.gain.setValueAtTime(0,t);
    gain.gain.linearRampToValueAtTime(event==='step'?0.035:0.095,t+0.009);
    const end = t + (event==='step'?0.085:0.32);
    gain.gain.exponentialRampToValueAtTime(0.0001,end);
    voice.connect(gain).connect(master);
    voice.start(t);
    voice.stop(end);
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
