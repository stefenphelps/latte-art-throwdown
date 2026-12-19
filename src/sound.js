// Synthesized locally. Start the audio graph only from a user gesture.
let context, master, water, filter;
let muted = false;
let pouring = false;
try { muted = localStorage.getItem('crema.muted') === '1'; } catch {}

export function wakeAudio() {
  if (muted || !window.AudioContext) return;
  if (!context) {
    context = new AudioContext();
    master = context.createGain();
    master.gain.value = 0.35;
    master.connect(context.destination);
    const noise = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
    const data = noise.getChannelData(0);
    let brown = 0;
    for (let i=0; i<data.length; i++) {
      brown = 0.95 * brown + (Math.random()-0.5)*0.22;
      data[i] = brown;
    }
    const source = context.createBufferSource();
    source.buffer = noise;
    source.loop = true;
    filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    water = context.createGain();
    water.gain.value = 0;
    source.connect(filter).connect(water).connect(master);
    source.start();
  }
  if (context.state !== 'running') context.resume().catch(()=>{});
}

export function pourSound(flow, height=0) {
  if (!context || (!flow && !pouring)) return;
  pouring = flow > 0;
  const now = context.currentTime;
  water.gain.setTargetAtTime(flow * (1.3 + height), now, 0.036);
  filter.frequency.setTargetAtTime(350 + height*950 + flow*210, now, 0.06);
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
    gain.gain.linearRampToValueAtTime(event==='step'?0.13:0.34,t+0.009);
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
  document.addEventListener('keydown', wakeAudio);
  document.addEventListener('visibilitychange',()=>{ if (document.hidden) pourSound(0); });
  button.onclick = () => {
    muted = !muted;
    wakeAudio();
    if (master) master.gain.value = muted ? 0 : 0.35;
    try { localStorage.setItem('crema.muted', muted?'1':'0'); } catch {}
    paint();
    sound('turn');
  };
}
