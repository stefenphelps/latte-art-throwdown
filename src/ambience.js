// Warm 24 kHz procedural café, milk-pour & roadside sound beds (cleanly normalized < 0.115 peak).
export const sampleRate = 24000;
const radians = 2 * Math.PI / sampleRate;

// A short, damped resonance. Water droplets bend upwards, porcelain rings true.
function ping(data, at, frequency, volume, decay, bend = 0) {
  const start = Math.round(at * sampleRate);
  const length = Math.round(7 * decay * sampleRate);
  let phase = 0;
  const fade = Math.exp(-1 / (decay * sampleRate));
  for (let i = 0; i < length; i++) {
    phase += radians * frequency * (1 + bend * i / length);
    data[(start + i) % data.length] += Math.min(1, i / 20) * volume * Math.sin(phase);
    volume *= fade;
  }
}

// Soft electric-piano / Rhodes chord voice with gentle warm overtones and tremolo.
function addRhodesNote(data, atSec, durSec, hz, amp) {
  const start = Math.round(atSec * sampleRate);
  const len = Math.round(durSec * sampleRate);
  const attack = Math.max(1, Math.round(0.035 * sampleRate));
  for (let i = 0; i < len; i++) {
    const t = i / sampleRate;
    const env = Math.min(1, i / attack) * Math.exp(-t * 1.15) * Math.min(1, (len - i) / (0.18 * sampleRate));
    const trem = 0.90 + 0.10 * Math.sin(2 * Math.PI * 3.2 * t);
    const fundamental = Math.sin(radians * hz * i);
    const second = 0.28 * Math.exp(-t * 2.4) * Math.sin(radians * hz * 2 * i);
    const third = 0.10 * Math.exp(-t * 4.2) * Math.sin(radians * hz * 3 * i);
    const bell = 0.08 * Math.exp(-t * 7.5) * Math.sin(radians * hz * 4 * i);
    data[(start + i) % data.length] += amp * env * trem * (fundamental + second + third + bell);
  }
}

// Gentle espresso steam wand puff (soft band-limited noise burst).
function addSteamWand(data, atSec, durSec, amp, random) {
  const start = Math.round(atSec * sampleRate);
  const len = Math.round(durSec * sampleRate);
  let lp = 0, hp = 0, prev = 0;
  for (let i = 0; i < len; i++) {
    const u = i / len;
    const env = Math.sin(Math.PI * u) ** 1.6;
    const white = random() * 2 - 1;
    // Silky microfoam steam wand bandpass (~1.5–4.5 kHz at 24 kHz sample rate)
    lp += 0.36 * (white - lp);
    hp = 0.78 * (hp + lp - prev);
    prev = lp;
    data[(start + i) % data.length] += amp * env * hp;
  }
}

function normalizePeak(data, targetPeak) {
  let peak = 0;
  for (let i = 0; i < data.length; i++) {
    const a = Math.abs(data[i]);
    if (a > peak) peak = a;
  }
  if (peak > 1e-6) {
    const scale = targetPeak / peak;
    for (let i = 0; i < data.length; i++) data[i] *= scale;
  }
}

function milk(data, random) {
  // Overlapping soft impacts, with no continuous broadband hiss.
  for (let t = 0; t < data.length / sampleRate; t += 0.008 + random() * 0.027) {
    const hz = 240 + random() * 480;
    ping(data, t, hz, 0.017 + 0.022 * random(), 0.009, 1.6);
    ping(data, t, hz * 2.1, 0.006, 0.005, 1.2);
  }
  normalizePeak(data, 0.095);
}

function cafe(data, random) {
  // 1. Cozy lo-fi café Rhodes jazz progression (8 bars × 3.0s = 24.0s seamless loop!)
  const chords = [
    [174.61, 220.00, 261.63, 329.63], // Fmaj7
    [164.81, 196.00, 246.94, 293.66], // Em7
    [146.83, 174.61, 220.00, 261.63], // Dm7
    [130.81, 196.00, 246.94, 329.63], // Cmaj7
    [233.08, 293.66, 349.23, 440.00], // Bbmaj7
    [220.00, 261.63, 329.63, 392.00], // Am7
    [196.00, 233.08, 293.66, 349.23], // Gm7
    [130.81, 164.81, 233.08, 293.66], // C9
  ];
  chords.forEach((notes, bar) => {
    const barStart = bar * 3.0;
    // Soft bass root
    addRhodesNote(data, barStart, 2.85, notes[0] * 0.5, 0.020);
    // Slightly rolled warm Rhodes chord
    notes.forEach((hz, idx) => {
      addRhodesNote(data, barStart + idx * 0.045, 2.75, hz, 0.014);
    });
    // Gentle syncopated top chime on beat 3
    addRhodesNote(data, barStart + 1.5, 1.35, notes[3] * (bar % 2 === 0 ? 1.0 : 1.5), 0.008);
  });

  // 2. Warm distant coffee shop chatter murmur (soft low-frequency vocal cadence)
  for (let speaker = 0; speaker < 7; speaker++) {
    const base = 108 + 22 * speaker;
    for (let t = random(); t < data.length / sampleRate; t += 0.55 + random() * 1.4) {
      const count = 3 + Math.floor(random() * 7);
      for (let syllable = 0; syllable < count; syllable++) {
        const duration = 0.09 + random() * 0.16;
        const hz = base * (0.91 + random() * 0.24);
        const slope = (random() - 0.6) * 0.22;
        const start = Math.round(t * sampleRate);
        const length = Math.round(duration * sampleRate);
        const level = 0.005 + 0.007 * random();
        let phase = 0;
        for (let j = 0; j < length; j++) {
          const u = j / length;
          phase += radians * hz * (1 + slope * u);
          const vowel = Math.sin(phase) + 0.65 * Math.sin(2 * phase) + 0.4 * Math.sin(3 * phase);
          data[(start + j) % data.length] += level * 4 * u * (1 - u) * vowel;
        }
        t += duration + random() * 0.045;
      }
    }
  }

  // 3. Soft espresso steam wand texture & ceramic cup-on-saucer clinks
  addSteamWand(data, 4.2, 2.6, 0.022, random);
  addSteamWand(data, 15.8, 2.8, 0.020, random);
  for (let t = 2.1; t < data.length / sampleRate; t += 3.6 + random() * 4.2) {
    const hz = 920 + random() * 440;
    ping(data, t, 430, 0.024, 0.024);
    ping(data, t, hz, 0.017, 0.068);
    ping(data, t, hz * 2.47, 0.009, 0.048);
    ping(data, t + 0.16 + random() * 0.35, hz * 1.83, 0.012, 0.12);
  }

  normalizePeak(data, 0.105);
}

function diesel(data, random) {
  // A six-cylinder, four-stroke engine approaches, shifts, then recedes.
  // Upper harmonics keep the engine audible on small phone speakers.
  let phase = 0;
  let road = 0;
  for (let i = 0; i < 10 * sampleRate; i++) {
    const t = i / sampleRate;
    const pass = Math.sin(Math.PI * t / 10) ** 3;
    const hz = 53 + 4 * t - 22 / (1 + Math.exp(-18 * (t - 4.7)));
    phase += radians * hz * (1 + 0.04 * (random() - 0.5));
    road = 0.91 * road + 0.09 * (random() - 0.5);
    const rumble = Math.sin(phase) + 0.65 * Math.sin(2 * phase) + 0.44 * Math.sin(3 * phase);
    const knock = (0.5 + 0.5 * Math.cos(phase)) ** 8 * (random() - 0.5);
    data[2 * sampleRate + i] = pass * (0.024 * rumble + 0.043 * road + 0.012 * knock);
  }
  normalizePeak(data, 0.098);
}

export function makeBed(kind, random = Math.random) {
  const seconds = { milk: 4, cafe: 24, diesel: 32 }[kind];
  const samples = new Float32Array(seconds * sampleRate);
  ({ milk, cafe, diesel })[kind](samples, random);
  return samples;
}
