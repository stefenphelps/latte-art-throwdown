import {MilkFluidEngine} from '../src/fluidEngine.js';
import {PitcherController} from '../src/pitcherControls.js';
import {DEFAULT_PHYSICS, INITIAL_FILL} from '../src/physicsConfig.js';
import {CAMPAIGN_LEVELS} from '../src/levels.js';
import {scoreLatteArt, drawSnapshotAsLatte, drawMaskAsLatte} from '../src/scoring.js';

import {updateCameraFromPhysics, cupScreenToViewportNorm} from '../src/cup3d.js';

const stage = document.createElement('canvas');
stage.style.cssText = 'position:fixed;left:0;top:0;width:100vw;height:100vh;visibility:hidden';
document.body.append(stage);
const physics = {...DEFAULT_PHYSICS};
const engine = new MilkFluidEngine(stage, physics);
engine.resize(500,500);
const controller = new PitcherController(stage, physics);
const output = document.querySelector('output');
const options = new URLSearchParams(location.search);
const fps = Math.max(24,Math.min(120,Number(options.get('fps')) || 30));
const original = options.has('original');
const dt = 1 / fps;
let fill, direction, down = false;

// Optional frame-by-frame readbacks for comparison with overhead pours.
// Keep GPU readback out of normal gameplay and performance measurements.
const trace = options.has('trace') ? new Map() : null;
let framesForLevel;
if (trace) window.pourTrace = trace;

function stroke(seconds, flow, path, height = 0.06) {
  controller.setBaseHeight(height);
  controller.setDesktopFlow(flow);

  const frames = Math.round(seconds * fps);
  for (let i = 1; i <= frames; i++) {
    const [x,y] = path(i / frames);
    const [u,v] = cupScreenToViewportNorm(direction*x,direction*y,innerWidth,innerHeight,fill);
    const type = down === (flow > 0) ? 'pointermove' : down ? 'pointerup' : 'pointerdown';
    down = flow > 0;
    stage.dispatchEvent(new PointerEvent(type, {
      pointerId: 1, button: 0, pointerType: 'mouse',
      clientX: u*innerWidth, clientY: v*innerHeight,
    }));
    const p = controller.update(dt, fill);
    fill += engine.addedFill(dt, p);
    engine.step(dt,p);
    if (framesForLevel) {
      const {data} = engine.sampleSurface();
      const foam = new Uint8Array(data.length / 4);
      for (let j=0;j<foam.length;j++) foam[j] = data[4*j];
      framesForLevel.push({foam, x:p.cx, y:p.cy, flow:p.flow, height:p.height, fill});
    }
  }
}
const hold = (x,y) => () => [x,y];
function cut(y) {
  stroke(0.14,0,hold(0,y),0.82);
  stroke(0.75,0.76,t=>[0,y+(0.71-y)*t],0.82);
}
const phases = document.createElement('section');
document.body.append(phases);
function phase(label) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  drawSnapshotAsLatte(canvas,engine.sampleSurface());
  const item = document.createElement('figure');
  item.append(canvas,document.createElement('br'),label);
  phases.append(item);
}
// Additional gestures estimated from overhead footage. Keep the regular
// campaign replays fixed so changing these inputs cannot hide a regression.
const overhead = {
  rosetta() {
    stroke(1.58,0.79,t=>[0.15*Math.sin(t*10*Math.PI),-0.075]);
    stroke(1.55,0.74,t=>[(0.235-0.12*t)*Math.sin(t*10*Math.PI),-0.075-0.655*t]);
    stroke(0.59,0.76,hold(0,-0.73));
    cut(-0.80);
  },
  swan() {
    stroke(0.20,0,hold(0,-0.155));
    stroke(1.16,0.79,t=>[0.14*Math.sin(t*8*Math.PI),-0.155]);
    stroke(0.54,0.61,t=>[0,-0.155-0.04*t]);
    stroke(1.24,0.72,t=>[-0.04*t+(0.195-0.08*t)*Math.sin(t*9*Math.PI),-0.195-0.595*t]);
    stroke(0.55,0.49,t=>[0.07+0.10*t,-0.79+1.0*t],0.26);
    stroke(1.14,0.44,t=>[0.17+0.23*t+0.04*Math.sin(t*2*Math.PI),0.21-0.90*t-0.13*Math.sin(t**4*Math.PI)]);
    stroke(0.38,0.61,hold(0.4,-0.69));
    stroke(0.21,0.41,t=>[0.4+t*0.105,-0.69+t*0.16],0.55);
  },
};

const paths = {
  dot() { stroke(1.45,0.78,hold(0,0)); },
  heart() { stroke(1.75,0.82,hold(0,0)); cut(-0.75); },
  tulip() {
    for (const [y, duration, flow] of [[0.18,0.91,0.80],[-0.22,0.67,0.76],[-0.56,0.55,0.74]]) {
      stroke(0.17,0,hold(0,y));
      stroke(duration,flow,t=>[0,y+0.1*t]);
    }
    cut(-0.77);
  },
  rosetta() {
    stroke(1.58,0.79,t=>[0.15*Math.sin(t*10*Math.PI),-0.05]);
    phase('Wrap');
    stroke(1.55,0.74,t=>[(0.215-0.12*t)*Math.sin(t*10*Math.PI),-0.05-0.42*t]);
    stroke(0.59,0.76,hold(0,-0.47));
    phase('Crown');
    cut(-0.67);
  },
  swan() {
    // Spread a base, back up the wing, then run down its inner edge.
    stroke(0.20,0,options.has('moving') ? hold(0,-0.16) : hold(-0.05,0.035));
    stroke(1.16,0.79,t=>[-0.05+0.14*Math.sin(t*8*Math.PI),0.035]);
    stroke(0.54,0.74,hold(-0.04,0.03));
    phase('Base');
    stroke(1.24,0.70,t=>[-0.06-0.205*t+(0.08-0.03*t)*Math.sin(t*9*Math.PI),0.02-0.52*t]);
    phase('Wing');
    stroke(0.55,0.51,t=>[-0.215+0.29*t,-0.48+0.74*t],0.26);
    phase('Fold');
    stroke(1.14,0.40,t=>[0.075+0.30*t+0.065*Math.sin(t*2*Math.PI),0.26-0.69*t-0.17*Math.sin(t**4*Math.PI)]);
    phase('Neck');
    stroke(0.38,0.61,hold(0.375,-0.43));
    stroke(0.21,0.41,t=>[0.375+t*0.105,-0.43+t*0.18],0.55);
  },
  paw() {
    stroke(0.2,0,hold(0,0.22));
    stroke(1.12,0.77,hold(0,0.22));
    for (const x of [-0.44,-0.16,0.16,0.44]) {
      const y = Math.abs(x)>0.3 ? -0.15 : -0.40;
      stroke(0.2,0,hold(x,y));
      stroke(0.39,0.68,hold(x,y));
    }
  },
  twins() {
    for (const x of [-0.35,0.35]) {
      stroke(0.2,0,hold(x,0));
      stroke(0.88,0.72,hold(x,0));
      stroke(0.15,0,hold(x,-0.39),0.82);
      stroke(0.46,0.65,t=>[x,-0.39+t*0.81],0.82);
    }
  },
  daisy() {
    for (let i=0;i<6;i++) {
      const a=i*Math.PI/3;
      const petal = t=>[(0.46-t*0.18)*Math.sin(a),(0.46-t*0.18)*Math.cos(a)];
      stroke(0.18,0,()=>petal(0));
      stroke(0.53,0.73,petal);
    }
    stroke(0.2,0,hold(0,0));
    stroke(0.34,0.67,hold(0,0));
  },
  butterfly() {
    for (const side of [-1,1]) {
      stroke(0.17,0,hold(side*0.37,-0.3));
      stroke(0.77,0.73,t=>[side*(0.37-t*0.2),-0.3+0.2*t]);
      stroke(0.17,0,hold(side*0.25,0.26));
      stroke(0.52,0.69,t=>[side*(0.25-t*0.15),0.26-0.13*t]);
    }
    stroke(0.2,0,hold(0,-0.37));
    stroke(0.8,0.48,t=>[0,-0.37+0.77*t]);
  },
  phoenix() {
    for (const side of [-1,1]) {
      for (let i=0;i<4;i++) {
        const feather = t=>[side*(0.10+(0.46-i*0.086)*(1-t)),0.01+0.11*i-(0.46-i*0.098)*(1-t)];
        stroke(0.17,0,()=>feather(0));
        stroke(0.44,0.665,feather);
      }
    }
    stroke(0.2,0,hold(0,-0.24));
    stroke(0.43,0.66,hold(0,-0.24));
    stroke(1.1,0.54,t=>[0,-0.24+t*0.87]);
  },
};
// Preserve the original gestures as controls when tuning against video.
const controls = {
  rosetta() {
    stroke(1.58,0.79,t=>[0.16*Math.sin(t*10*Math.PI),-0.07]);
    stroke(1.55,0.74,t=>[(0.20-0.09*t)*Math.sin(t*10*Math.PI),-0.07-0.40*t]);
    stroke(0.42,0.69,hold(0,-0.48));
    cut(-0.65);
  },
  swan() {
    stroke(1.85,0.68,t=>[-0.23+0.07*t+0.165*Math.sin(t*8*Math.PI),-0.09+0.49*t]);
    stroke(0.14,0,hold(-0.04,-0.34),0.82);
    stroke(0.48,0.53,t=>[-0.11+0.10*t,-0.34+0.75*t],0.82);
    stroke(0.1,0,hold(-0.1,0.35));
    stroke(0.26,0.48,t=>[-0.13+0.15*t,0.34+0.045*Math.sin(t*Math.PI)]);
    stroke(1.15,0.39,t=>[0.02+0.27*t+0.1*Math.sin(t*2*Math.PI),0.40-0.84*t]);
    stroke(0.38,0.55,hold(0.29,-0.44));
    stroke(0.22,0.27,t=>[0.29+t*0.25,-0.44+t*0.07]);
  },
};
// Count separate foam bands away from the center stem. A single white
// blob can score well on overlap alone, even if every leaf has merged.
function bands({data,size}, x) {
  let count = 0, white = false;
  for (let y = 0; y < size; y++) {
    const foam = data[(y * size + x) * 4];
    if (!white && foam > 112) count++;
    white = foam > (white ? 72 : 112);
  }
  return count;
}
// Require a continuous foam path from the head into the body. Search
// only the neck side of the cup so a detached head cannot pass via a wing.
function connectedNeck({data,size}) {
  const queue = [];
  const seen = new Set();
  function visit(x,y) {
    if (x < size/2 || x >= size || y < 0 || y >= size) return;
    const i = y*size+x;
    if (seen.has(i) || data[4*i] < 100) return;
    seen.add(i);
    queue.push([x,y]);
  }
  for (let x=80; x<=94; x++) for (let y=30; y<=40; y++) visit(x,y);
  while (queue.length) {
    const [x,y] = queue.pop();
    if (y >= 78 && x <= 78) return true;
    for (let dx=-1; dx<=1; dx++) for (let dy=-1; dy<=1; dy++) visit(x+dx,y+dy);
  }
  return false;
}

const failures = [];
let dotSample;
for (const level of CAMPAIGN_LEVELS) {
  output.value = 'Running '+level.id;
  await new Promise(requestAnimationFrame);
  engine.reset(12);
  controller.resetPosition();
  // Face the pitcher into the stack so the cut goes toward the far rim.
  const angle = original && level.id === 'swan' ? 0 : (level.startAngle ?? 0);
  controller.cupAngle = controller.targetCupAngle = angle;
  direction = Math.cos(controller.cupAngle);
  fill = INITIAL_FILL;
  stroke(2.4,0.91,hold(0,0),0.85);
  stroke(0.2,0,hold(0,0));
  const replay = original && controls[level.id] ? controls[level.id] : paths[level.id];
  if (trace && ['rosetta','swan'].includes(level.id)) {
    framesForLevel = [];
    trace.set(level.id,framesForLevel);
  }
  if (options.has('overhead') && overhead[level.id]) overhead[level.id]();
  else replay();
  stroke(0.24,0,hold(direction*controller.targetCx,direction*controller.targetCy),controller.targetHeight);
  if (framesForLevel) {
    const download = document.createElement('a');
    download.download = level.id + '.raw';
    download.href = URL.createObjectURL(new Blob(framesForLevel.map(frame => frame.foam)));
    download.textContent = 'Download ' + level.id + ' trace';
    phases.append(download, document.createElement('br'));
  }
  framesForLevel = null;
  const snapshot = engine.sampleSurface();
  const score = scoreLatteArt(snapshot,level,fill);
  const figure = document.createElement('figure');
  figure.innerHTML = '<canvas width="128" height="128"></canvas><br><canvas width="128" height="128"></canvas><figcaption></figcaption>';
  drawMaskAsLatte(figure.firstChild,score.targetMask);
  drawSnapshotAsLatte(figure.querySelectorAll('canvas')[1],snapshot);
  figure.lastChild.textContent = level.id+' '+score.total+' · shape '+score.metrics[0].value+' · '+score.metrics[3].value;
  document.querySelector('div').append(figure);
  // Render the same cup in the game's shader, rotated for the scoring view.
  const view = document.createElement('canvas');
  view.width = view.height = 220;
  updateCameraFromPhysics({camElevationDeg:78, camAzimuthDeg:0, camZoom:2.35});
  engine.render({active:false,cx:0,cy:0,flow:0,height:0.8},fill,0);
  view.getContext('2d').drawImage(stage, 116, 70, 268, 268, 0, 0, 220, 220);
  updateCameraFromPhysics(physics);
  figure.insertBefore(document.createElement('br'),figure.lastChild);
  figure.insertBefore(view,figure.lastChild);
  const counts = [48,52,56,72,76,80].map(x => bands(snapshot,x));
  figure.lastChild.append(document.createElement('br'), 'Bands ' + counts.join(' '));
  const minimum = {dot:1,heart:1,tulip:3,rosetta:5,swan:3,paw:2,twins:1,daisy:2,butterfly:2,phoenix:2}[level.id];
  const errors = [];
  if (level.id === 'dot') dotSample = snapshot;
  if (level.number > 5) {
    const sample = new Uint8Array(snapshot.data.length);
    score.targetMask.forEach((value,i)=>{ sample[i*4]=Math.round(value*255); });
    const ideal = scoreLatteArt({size:snapshot.size,data:sample},level,0.92);
    if (ideal.stars !== 5) errors.push('target missed five stars');
    const plain = scoreLatteArt(dotSample,level,fill);
    figure.lastChild.append(' · plain dot '+plain.total);
    if (plain.passed) errors.push('plain dot passes');
  }
  if (!score.passed) errors.push('score');
  if (fill > 1) errors.push('overflow');
  if (Math.max(...counts) < minimum) errors.push('merged layers');
  if (level.id === 'rosetta' && [counts.slice(0,3),counts.slice(3)].some(side => Math.max(...side) < 5)) {
    errors.push('missing leaves');
  }
  if (level.id === 'swan' && !connectedNeck(snapshot)) errors.push('broken neck');
  if (errors.length) {
    figure.lastChild.append(document.createElement('br'),errors.join(', '));
    figure.style.color = 'salmon';
    failures.push(level.id);
  }
}
output.value='Finished at '+fps+' fps · '+(failures.length ? 'Failed '+failures.join(', ') : 'All passed');
