// Mono sound beds at 12 kHz. All levels below are before the shared volume control.
export const sampleRate = 12000;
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

function milk(data, random) {
  // Overlapping soft impacts, with no continuous broadband hiss.
  for (let t = 0; t < data.length / sampleRate; t += 0.008 + random() * 0.027) {
    const hz = 240 + random() * 480;
    ping(data, t, hz, 0.017 + 0.022 * random(), 0.009, 1.6);
    ping(data, t, hz * 2.1, 0.006, 0.005, 1.2);
  }
}

function cafe(data, random) {
  // Distant voices. Overlapping phrases of voiced syllables with varying pitch.
  for (let speaker = 0; speaker < 7; speaker++) {
    const base = 102 + 21 * speaker;
    for (let t = random(); t < data.length / sampleRate; t += 0.6 + random() * 1.8) {
      const count = 3 + Math.floor(random() * 8);
      for (let syllable = 0; syllable < count; syllable++) {
        const duration = 0.09 + random() * 0.18;
        const hz = base * (0.91 + random() * 0.24);
        const slope = (random() - 0.6) * 0.22;
        const start = Math.round(t * sampleRate);
        const length = Math.round(duration * sampleRate);
        const level = 0.002 + 0.004 * random();
        let phase = 0;
        for (let j = 0; j < length; j++) {
          const u = j / length;
          phase += radians * hz * (1 + slope * u);
          const vowel = Math.sin(phase) + 0.65 * Math.sin(2 * phase) + 0.4 * Math.sin(3 * phase);
          data[(start+j) % data.length] += level * 4*u*(1-u) * vowel;
        }
        t += duration + random()*0.045;
      }
    }
  }
  // A cup settling on a saucer, followed by a much lighter spoon tap.
  for (let t = 2; t < data.length / sampleRate; t += 4 + random()*5) {
    const hz = 910 + random()*420;
    ping(data,t,430,0.016,0.023);
    ping(data,t,hz,0.011,0.067);
    ping(data,t,hz*2.47,0.006,0.048);
    ping(data,t+0.16+random()*0.4,hz*1.83,0.008,0.12);
  }
}

function diesel(data, random) {
  // A six-cylinder, four-stroke engine approaches, shifts, then recedes.
  // Upper harmonics keep the engine audible on small phone speakers.
  let phase = 0;
  let road = 0;
  for (let i = 0; i < 10 * sampleRate; i++) {
    const t = i / sampleRate;
    const pass = Math.sin(Math.PI*t/10) ** 3;
    const hz = 53 + 4*t - 22/(1+Math.exp(-18*(t-4.7)));
    phase += radians * hz * (1 + 0.04*(random()-0.5));
    road = 0.91 * road + 0.09 * (random()-0.5);
    const rumble = Math.sin(phase) + 0.65*Math.sin(2*phase) + 0.44*Math.sin(3*phase);
    const knock = (0.5 + 0.5*Math.cos(phase)) ** 8 * (random()-0.5);
    data[2*sampleRate+i] = pass * (0.024*rumble + 0.043*road + 0.012*knock);
  }
}

export function makeBed(kind, random = Math.random) {
  const seconds = {milk: 4, cafe: 24, diesel: 32}[kind];
  const samples = new Float32Array(seconds * sampleRate);
  ({milk, cafe, diesel})[kind](samples, random);
  return samples;
}
