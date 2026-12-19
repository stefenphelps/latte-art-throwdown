// WebGL2 2D Viscous Milk-on-Espresso Fluid Simulation Engine
// Features:
// - Circular ceramic mug boundary with no-slip walls & Neumann pressure BCs
// - Positive divergence expansion source (real volumetric bloom pushing prior foam into crescents)
// - MacCormack (BFECC) flux-limited advection for crisp, low-diffusion microfoam edges
// - 4-channel surface state: R=foam, G=crema, B=milkBase, A=thickness
// - Procedural espresso crema marbling + 3D normal-mapped glossy coffee rendering

import { DISPLAY_FRAG } from './displayShader.js';
import * as simulationShaders from './simulationShaders.js';
import { heightNormToInches, MUG_LAYOUT } from './physicsConfig.js';
import { CAM_BASIS, CUP_3D, getCupTiltState, getPitcher3DState, updateTipCamera, updateCameraFromPhysics } from './cup3d.js';

const FULLSCREEN_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`Shader compile error: ${info}`);
  }
  return shader;
}

function createProgram(gl, vertSrc, fragSrc) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vertSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fragSrc);
  const program = gl.createProgram();
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(program);
    throw new Error(`Program link error: ${info}`);
  }
  gl.deleteShader(vs);
  gl.deleteShader(fs);

  const uniforms = {};
  const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < count; i++) {
    const info = gl.getActiveUniform(program, i);
    if (info) {
      uniforms[info.name] = gl.getUniformLocation(program, info.name);
    }
  }
  return { program, uniforms };
}

function createFBO(gl, width, height, internalFormat, format, type, filter) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, width, height, 0, format, type, null);

  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  if (status !== gl.FRAMEBUFFER_COMPLETE) {
    throw new Error(`Framebuffer incomplete: 0x${status.toString(16)}`);
  }

  return {
    texture: tex,
    fbo,
    width,
    height,
    texelSizeX: 1 / width,
    texelSizeY: 1 / height,
    attach(unit) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      return unit;
    },
  };
}

function createDoubleFBO(gl, width, height, internalFormat, format, type, filter) {
  let a = createFBO(gl, width, height, internalFormat, format, type, filter);
  let b = createFBO(gl, width, height, internalFormat, format, type, filter);
  return {
    width,
    height,
    texelSizeX: 1 / width,
    texelSizeY: 1 / height,
    get read() {
      return a;
    },
    get write() {
      return b;
    },
    swap() {
      const tmp = a;
      a = b;
      b = tmp;
    },
  };
}

export class MilkFluidEngine {
  constructor(canvas, physics) {
    this.canvas = canvas;
    this.physics = physics;
    this.shopColor = [0.14,0.43,0.39];
    this.pitcherColor = [0,0,0];
    this.simRes = 256;
    // Keep the simulation grid independent of adaptive display resolution.
    const compact = Math.min(window.innerWidth, window.innerHeight) < 540 ||
      (navigator.maxTouchPoints > 0 && matchMedia('(pointer: coarse)').matches);
    this.dyeRes = compact ? 512 : 1024;
    this.time = 0;

    const gl = canvas.getContext('webgl2', {
      alpha: true,
      premultipliedAlpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: false,
    });
    if (!gl) {
      throw new Error('WebGL2 is required for the milk fluid simulation.');
    }
    this.gl = gl;
    // Texture unit zero is reserved for the milk simulation.
    const layers = { table: 'uCounter', bag: 'uBag', wall: 'uWall', outside: 'uOutside' };
    this.counterTextures = Object.entries(layers).map(([layer, uniform], index) => ({
      layer, uniform, unit: index + 1, texture: gl.createTexture(),
    }));
    this.setCounter(null);

    // Enable float/half-float render targets
    const extFloat = gl.getExtension('EXT_color_buffer_float');
    const extHalfFloat = gl.getExtension('EXT_color_buffer_half_float');
    if (!extFloat && !extHalfFloat) {
      throw new Error('WebGL2 half-float framebuffer rendering is not supported on this device.');
    }
    gl.getExtension('OES_texture_float_linear');
    gl.getExtension('OES_texture_half_float_linear');

    this._initQuad();
    this._initPrograms();
    this._initBuffers(!!extFloat);
    this.reset();
  }

  _initQuad() {
    const gl = this.gl;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW
    );
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    this.vao = vao;
  }

  _initPrograms() {
    const gl = this.gl;
    this.progs = { display: createProgram(gl, FULLSCREEN_VERT, DISPLAY_FRAG) };
    for (const [pass, source] of Object.entries(simulationShaders)) {
      this.progs[pass] = createProgram(gl, FULLSCREEN_VERT, source);
    }
  }

  _initBuffers(narrowTargets) {
    const gl = this.gl;
    const sim = this.simRes;
    const dye = this.dyeRes;

    // Pressure, curl and divergence only use red. Avoid storing four
    // channels on every pressure iteration. Keep the RGBA fallback on
    // implementations offering only EXT_color_buffer_half_float.
    const fmt = gl.RGBA16F;
    const baseFmt = gl.RGBA;
    const type = gl.HALF_FLOAT;
    const scalar = narrowTargets ? [gl.R16F, gl.RED] : [fmt, baseFmt];
    const vector = narrowTargets ? [gl.RG16F, gl.RG] : [fmt, baseFmt];
    this.velocity = createDoubleFBO(gl, sim, sim, ...vector, type, gl.LINEAR);
    this.pressure = createDoubleFBO(gl, sim, sim, ...scalar, type, gl.NEAREST);
    this.divergence = createFBO(gl, sim, sim, ...scalar, type, gl.NEAREST);
    this.surface = createFBO(gl, sim, sim, ...vector, type, gl.LINEAR);
    this.curl = createFBO(gl, sim, sim, ...scalar, type, gl.NEAREST);

    this.dye = createDoubleFBO(gl, dye, dye, fmt, baseFmt, type, gl.LINEAR);
    this.dyeForward = createFBO(gl, dye, dye, fmt, baseFmt, type, gl.LINEAR);

    this.readbackFbo = createFBO(gl, 128, 128, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR);
  }

  _blit(target) {
    const gl = this.gl;
    if (target) {
      gl.viewport(0, 0, target.width, target.height);
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
    } else {
      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  resize(pixelWidth, pixelHeight) {
    if (this.canvas.width !== pixelWidth || this.canvas.height !== pixelHeight) {
      this.canvas.width = pixelWidth;
      this.canvas.height = pixelHeight;
    }
  }

  reset(seed = Math.random() * 50.0) {
    const gl = this.gl;
    this.swing = 0;
    this.settleRemaining = 0;
    this.pendingStep = null;
    // Clear velocity & pressure
    const clearFbo = (fbo) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo.fbo);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    };
    clearFbo(this.velocity.read);
    clearFbo(this.velocity.write);
    clearFbo(this.pressure.read);
    clearFbo(this.pressure.write);
    clearFbo(this.divergence);
    clearFbo(this.curl);

    // Initialize espresso crema field
    const p = this.progs.initEspresso;
    gl.useProgram(p.program);
    gl.uniform1f(p.uniforms.uSeed, seed);
    gl.uniform1f(p.uniforms.uCupRadius, MUG_LAYOUT.simCupRadius);
    this._blit(this.dye.read);
    this._blit(this.dye.write);
  }

  /**
   * Convert Cup Space [-1..1] (+X right, +Y down) -> Simulation UV [0..1] (+V up)
   */
  cupToSimUv(cx, cy) {
    const r = MUG_LAYOUT.simCupRadius;
    return [0.5 + cx * r, 0.5 - cy * r];
  }

  // A slow thread sinks sooner than a broad sheet. Smoothly fade
  // deposition as the stream gains speed on its way down to the cup.
  computeFloatFactor(height, flowRate) {
    const flow = Math.min(1, flowRate / 0.78);
    const cutoff = this.physics.floatHeightCutoff * (0.78 + 0.22 * flow);
    const t = Math.max(0, Math.min(1, (height / cutoff - 0.5)));
    return (1 - t*t*(3 - 2*t)) * (0.8 + 0.2 * flow);
  }

  addedFill(dt, pour) {
    // Lifting the pitcher changes where milk mixes, not the dose.
    return pour.active ? volumeRate(pour.flow) * this.physics.fillSpeed * dt : 0;
  }

  /**
   * Advance fluid simulation by dt seconds with optional active milk pour.
   * pour = {
   *   active: boolean,
   *   cx, cy: current spout cup coords [-1..1],
   *   prevCx, prevCy: previous frame spout cup coords [-1..1],
   *   vx, vy: spout velocity in cup units/sec,
   *   headingX, headingY: unit direction pitcher spout points (cup space),
   *   flow: 0..1,
   *   height: 0..1 (0=low/float, 1=high/dive),
   *   fillLevel: 0.36..1.0
   * }
   */
  step(dt, pour) {
    const clampedDt = Math.min(dt, 1 / 24);
    this.time += clampedDt;
    // Allow residual currents to dissipate between strokes. Fresh espresso
    // and a settled cup need no more pressure or dye passes until a pour.
    if (pour.active) this.settleRemaining = 2.25;
    else if (this.settleRemaining <= 0) return;
    else this.settleRemaining -= clampedDt;

    // At 90–120 Hz, pair short samples so pressure and diffusion aren't
    // applied twice as often to slow strokes. Keep the entire travel path
    // and never combine a flowing sample with a stopped one.
    const pending = this.pendingStep;
    this.pendingStep = null;
    if (pending && pending.pour.active === pour.active && clampedDt < 0.013) {
      const duration = pending.dt + clampedDt;
      const flow = (pending.pour.flow * pending.dt + pour.flow * clampedDt) / duration;
      this._advance(duration, {...pour, flow, prevCx:pending.pour.prevCx, prevCy:pending.pour.prevCy});
      return;
    }
    if (pending) this._advance(pending.dt, pending.pour);
    if (clampedDt < 0.013) this.pendingStep = {dt:clampedDt, pour};
    else this._advance(clampedDt, pour);
  }

  _advance(duration, pour) {
    // Adaptive 1..4 substeps when pouring & moving quickly so tight Rosetta wiggles & fast curves stay silky
    const moveDist = pour.active
      ? Math.hypot(pour.cx - pour.prevCx, pour.cy - pour.prevCy)
      : 0;
    const substeps = pour.active ? Math.min(4, Math.max(1, Math.ceil(moveDist / 0.015))) : 1;
    const subDt = duration / substeps;

    for (let s = 0; s < substeps; s++) {
      const frac = (s + 1) / substeps;
      const cx = pour.prevCx + (pour.cx - pour.prevCx) * frac;
      const cy = pour.prevCy + (pour.cy - pour.prevCy) * frac;
      this._substep(subDt, { ...pour, cx, cy });
    }
  }

  _substep(dt, pour) {
    const gl = this.gl;
    const phy = this.physics;
    const cupR = MUG_LAYOUT.simCupRadius;
    const [simU, simV] = this.cupToSimUv(pour.cx, pour.cy);

    const isPouring = pour.active && pour.flow > 0.02;
    const floatFactor = isPouring
      ? this.computeFloatFactor(pour.height, pour.flow)
      : 0;
    const diveFactor = 1.0 - floatFactor;
    const headU = pour.headingX;
    const headV = -pour.headingY;
    const moveU = pour.vx * cupR;
    const moveV = -pour.vy * cupR;
    const moveSpeed = Math.hypot(moveU, moveV);
    const axialSpeed = moveU * headU + moveV * headV;
    const forwardPush = Math.max(0, axialSpeed);
    const lateralSpeed = Math.abs(moveU * -headV + moveV * headU);
    // Holding STILL = 0 (100% centered symmetric Dot & Heart circle!).
    // Pushing forward (Tulip stacks) OR wiggling side-to-side (Rosetta / Swan / Butterfly wings) = 1:
    // engages the forward wrapping spout jet so every swing curls forward & pulls crisp caramel veins between leaves!
    const motionEngage = Math.min(1.0, Math.max(forwardPush * 5.2, lateralSpeed * 2.8));
    // Retain lateral momentum through reversals, decay between pours.
    const sweep = isPouring ? Math.min(1, lateralSpeed / 0.38) * floatFactor : 0;
    this.swing += (sweep - this.swing) * (1 - Math.exp(-dt * (sweep > this.swing ? 48 : 7)));
    const sheet = Math.min(1, this.swing * 1.11) * Math.min(1, Math.max(0, (pour.flow - 0.43) / 0.24));
    const flowPush = Math.pow(Math.max(0, pour.flow), 1.75);
    // Late-pour pitcher foam stratification (78-98% fill): slightly drier, stiffer surface so final dots & lines sit put!
    const lateT = Math.max(0, Math.min(1, ((pour.fillLevel ?? 0.5) - 0.78) / 0.20));
    const lateSmooth = lateT * lateT * (3 - 2 * lateT);
    const lateExpandScale = 1.0 - 0.26 * lateSmooth;
    const lateDampScale = 1.0 + 0.28 * lateSmooth;

    // Smooth transition: stationary high pour = 1.0 (broadly submerges & shrinks white foam);
    // brisk high pull-through cut = 0.06 (zero dark center slit, zero detached pinhead bead on Heart tip!)
    const cutSpeedT = Math.max(0, Math.min(1, (moveSpeed - 0.07) / 0.28));
    const submergeScale = 1.0 - 0.94 * (cutSpeedT * cutSpeedT * (3 - 2 * cutSpeedT));

    // 1. Splat Pour Velocity (2-axis Height × Flow: trickle drawing, push/wiggle wrapping jet, lush Heart/Tulip cut!)
    if (isPouring) {
      const p = this.progs.splatVel;
      gl.useProgram(p.program);
      gl.uniform1i(p.uniforms.uVelocity, this.velocity.read.attach(0));
      gl.uniform2f(p.uniforms.uPoint, simU, simV);

      const flowRadScale = 0.62 + 0.40 * Math.pow(pour.flow, 0.55);
      // Low pours push a broader patch of surface foam than high cuts.
      const velRadius = phy.pourRadius * (0.68 + 0.66 * floatFactor) * flowRadScale;

      // High cuts scale gently with flow (heavy = dramatic deep Heart cleft; trickle = delicate Swan beak flick!)
      const flowCutScale = 0.74 + 0.32 * pour.flow;
      const cutVsWiggleScale = 0.32 * floatFactor * (1 - sheet) + 0.39 * flowCutScale * diveFactor;
      const targetVelU = moveU * phy.pullDrag * cutVsWiggleScale;
      const targetVelV = moveV * phy.pullDrag * cutVsWiggleScale;
      const moveEngage = Math.min(1.0, moveSpeed * 5.8);
      // On trickle low pours, keep drag light so fine drawn lines never tug nearby finished wings.
      // On instant release (pour.releasing), zero drag immediately so tiny dots snap off with zero accidental tail!
      const lowFlowDrag = 0.34 * Math.pow(pour.flow, 0.85);
      const highFlowDrag = 0.58 * Math.pow(pour.flow, 0.35) * (0.4 + 0.6 * cutSpeedT);
      const rawBlend = moveEngage * (lowFlowDrag * floatFactor + highFlowDrag * diveFactor);
      const dragBlend = pour.releasing ? 0 : 1 - Math.pow(1 - rawBlend, dt * 120);

      // Stationary low pour = pure symmetric radial bloom (perfect round Dot & Heart circle!).
      // Pushing forward (Tulip) OR wiggling sideways (Rosetta/Swan/Butterfly wings) at medium/heavy flow engages
      // the forward wrapping jet so each ribbon pushes ahead & separates cleanly with crisp golden caramel veins!
      const flowJetGate = Math.pow(pour.flow, 1.35);
      const jetMag = (phy.streamMomentum * 0.25 * flowPush + 0.28 * motionEngage * (1 - sheet) * flowJetGate) * floatFactor * dt * 3.85;

      gl.uniform2f(p.uniforms.uTargetVel, targetVelU, targetVelV);
      gl.uniform1f(p.uniforms.uDragBlend, dragBlend);
      gl.uniform2f(p.uniforms.uJetForce, headU * jetMag, headV * jetMag);
      gl.uniform1f(p.uniforms.uRadius, velRadius);
      gl.uniform1f(p.uniforms.uSharpWake, diveFactor);
      gl.uniform1f(p.uniforms.uCupRadius, cupR);
      gl.uniform1f(p.uniforms.uActive, 1.0);
      this._blit(this.velocity.write);
      this.velocity.swap();
    }

    // 2. Vorticity Confinement
    if (phy.vorticity > 0.01) {
      const pCurl = this.progs.curl;
      gl.useProgram(pCurl.program);
      gl.uniform1i(pCurl.uniforms.uVelocity, this.velocity.read.attach(0));
      gl.uniform2f(pCurl.uniforms.uTexelSize, this.velocity.texelSizeX, this.velocity.texelSizeY);
      this._blit(this.curl);

      const pVort = this.progs.vorticity;
      gl.useProgram(pVort.program);
      gl.uniform1i(pVort.uniforms.uVelocity, this.velocity.read.attach(0));
      gl.uniform1i(pVort.uniforms.uCurl, this.curl.attach(1));
      gl.uniform2f(pVort.uniforms.uTexelSize, this.velocity.texelSizeX, this.velocity.texelSizeY);
      gl.uniform1f(pVort.uniforms.uVorticity, phy.vorticity);
      gl.uniform1f(pVort.uniforms.uDt, dt);
      gl.uniform1f(pVort.uniforms.uCupRadius, cupR);
      this._blit(this.velocity.write);
      this.velocity.swap();
    }

    // 3. Non-Newtonian Viscous Velocity Diffusion (creamy shear-thinning milk cohesion)
    const viscAlpha = phy.viscosity * phy.viscosity * 1.15 * (1.0 + 0.25 * lateSmooth);
    if (viscAlpha > 0.002) {
      const pVisc = this.progs.viscosity;
      gl.useProgram(pVisc.program);
      gl.uniform1i(pVisc.uniforms.uDye, this.dye.read.attach(1));
      gl.uniform2f(pVisc.uniforms.uTexelSize, this.velocity.texelSizeX, this.velocity.texelSizeY);
      gl.uniform1f(pVisc.uniforms.uAlpha, viscAlpha);
      gl.uniform1f(pVisc.uniforms.uCupRadius, cupR);
      for (let i = 0; i < 3; i++) {
        gl.uniform1i(pVisc.uniforms.uVelocity, this.velocity.read.attach(0));
        this._blit(this.velocity.write);
        this.velocity.swap();
      }
    }

    // 4. Divergence with Volumetric Milk Expansion Source S(x)
    {
      const pDiv = this.progs.divergence;
      gl.useProgram(pDiv.program);
      gl.uniform1i(pDiv.uniforms.uVelocity, this.velocity.read.attach(0));
      gl.uniform2f(pDiv.uniforms.uTexelSize, this.velocity.texelSizeX, this.velocity.texelSizeY);
      // Stationary low pour blooms symmetrically right under the spout (perfect round Dot!).
      // Pushing forward shifts the bloom slightly ahead so Tulip stacks wrap cleanly without merging backward!
      // On HIGH moving cuts: place the plunging downward sink slightly ahead of the stream (+0.008 * moveDir)
      // so it swallows the 2D pressure bow wave and pulls crema cleanly inward to sharpen the exiting Heart tip!
      const pushFrac = motionEngage * Math.pow(Math.max(0, pour.flow), 1.25);
      const bloomOffset = 0.026 * floatFactor * pushFrac;
      const moveDirU = moveSpeed > 0.04 ? moveU / moveSpeed : 0.0;
      const moveDirV = moveSpeed > 0.04 ? moveV / moveSpeed : 0.0;
      const cutLeadOffset = 0.012 * diveFactor * Math.min(1.0, moveSpeed * 4.0);
      gl.uniform2f(
        pDiv.uniforms.uPourPoint,
        simU + headU * bloomOffset + moveDirU * cutLeadOffset,
        simV + headV * bloomOffset + moveDirV * cutLeadOffset
      );

      // Low pour: Non-linear volumetric bloom (∝ flow^1.75 * lateStiffness)!
      // When rapidly wiggling sideways (Rosetta), slightly moderate radial expansion so ribs stay crisp & veined!
      // High pour: Strong wide stationary hydrodynamic sink (-sink) visibly shrinks white blobs;
      // on fast cuts, balanced leading sink cancels 2D bow-wave widening without pinching the tip into a string!
      let expandAmp = 0.0;
      let expandSigma = phy.pourRadius * 1.4;
      if (isPouring) {
        const wiggleTrim = (1 - sheet) * (1 + 0.85 * motionEngage);
        const posBloom =
          phy.expansionPush * flowPush * floatFactor * lateExpandScale * wiggleTrim * this.velocity.texelSizeX * 7.8;
        const negPlunge =
          -phy.expansionPush *
          pour.flow *
          diveFactor *
          diveFactor *
          this.velocity.texelSizeX *
          (1.05 + 2.85 * submergeScale);
        expandAmp = posBloom + negPlunge;
        const sigmaFlow = 0.58 + 0.90 * Math.pow(pour.flow, 0.72);
        const diveSigma = 0.84 + 0.86 * submergeScale;
        expandSigma = phy.pourRadius * (diveSigma * diveFactor + sigmaFlow * floatFactor);
      }

      gl.uniform1f(pDiv.uniforms.uExpansion, expandAmp);
      gl.uniform1f(pDiv.uniforms.uExpandRadius, expandSigma);
      gl.uniform1f(pDiv.uniforms.uCupRadius, cupR);
      this._blit(this.divergence);
    }

    // 5. Solve Pressure Poisson Equation (Neumann BCs at circular rim)
    {
      const pPress = this.progs.pressure;
      gl.useProgram(pPress.program);
      gl.uniform1i(pPress.uniforms.uDivergence, this.divergence.attach(2));
      gl.uniform2f(pPress.uniforms.uTexelSize, this.velocity.texelSizeX, this.velocity.texelSizeY);
      gl.uniform1f(pPress.uniforms.uCupRadius, cupR);
      // Every pass uses the same viewport and geometry. Bind each
      // pressure texture once and alternate the input unit and output.
      this.pressure.read.attach(0);
      this.pressure.write.attach(1);
      gl.viewport(0, 0, this.simRes, this.simRes);
      gl.bindVertexArray(this.vao);
      for (let i = 0; i < 32; i++) {
        gl.uniform1i(pPress.uniforms.uPressure, i % 2);
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.pressure.write.fbo);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        this.pressure.swap();
      }
    }

    // 6. Subtract Pressure Gradient (enforces radial bloom + circular containment)
    {
      const pGrad = this.progs.gradSub;
      gl.useProgram(pGrad.program);
      gl.uniform1i(pGrad.uniforms.uVelocity, this.velocity.read.attach(0));
      gl.uniform1i(pGrad.uniforms.uPressure, this.pressure.read.attach(1));
      gl.uniform2f(pGrad.uniforms.uTexelSize, this.velocity.texelSizeX, this.velocity.texelSizeY);
      gl.uniform1f(pGrad.uniforms.uCupRadius, cupR);
      this._blit(this.velocity.write);
      this.velocity.swap();
    }

    // 7. Advect Velocity (with bottom-friction + non-Newtonian microfoam rest damping + late-pour stiffening)
    {
      const pAdv = this.progs.advect;
      gl.useProgram(pAdv.program);
      gl.uniform1i(pAdv.uniforms.uVelocity, this.velocity.read.attach(0));
      gl.uniform1i(pAdv.uniforms.uSource, this.velocity.read.attach(1));
      gl.uniform1i(pAdv.uniforms.uDye, this.dye.read.attach(2));
      gl.uniform1f(pAdv.uniforms.uDt, dt);
      gl.uniform1f(pAdv.uniforms.uDamping, phy.damping * lateDampScale);
      gl.uniform1f(pAdv.uniforms.uCupRadius, cupR);
      gl.uniform1f(pAdv.uniforms.uIsVelocity, 1.0);
      this._blit(this.velocity.write);
      this.velocity.swap();
    }

    const push = Math.min(1, forwardPush * 10) * (1 - sheet) * floatFactor;
    const offset = phy.pourRadius * (1.45 * sheet + 2.1 * push);
    const sourceU = simU - headU * offset;
    const sourceV = simV - headV * offset;
    const core = phy.pourRadius * 1.12;
    // A retreating spout feeds a longer ribbon. Less of the incoming
    // milk drives the existing surface forward than during a fixed wiggle.
    const retreat = Math.min(1, Math.max(0, -axialSpeed * 6)) * sheet;
    const surfaceFlow = sheet * 0.022 * (1 - 0.33 * retreat) + push * 0.008;
    const flux = surfaceFlow * flowPush * floatFactor * phy.expansionPush * lateExpandScale;
    const curl = sheet * Math.min(1, Math.max(0, (pour.flow - 0.61) / 0.18));
    let transport = this.velocity.read;
    if (isPouring && sheet + push > 0.001) {
      const p = this.progs.surface;
      gl.useProgram(p.program);
      gl.uniform1i(p.uniforms.uVelocity, transport.attach(0));
      gl.uniform2f(p.uniforms.uSourcePoint, sourceU, sourceV);
      gl.uniform2f(p.uniforms.uJetDir, headU * curl, headV * curl);
      gl.uniform1f(p.uniforms.uCore, core);
      gl.uniform1f(p.uniforms.uFlux, flux);
      gl.uniform1f(p.uniforms.uCupRadius, cupR);
      this._blit(this.surface);
      transport = this.surface;
    }

    // 8. Advect Surface Dye / Microfoam using 2nd-order MacCormack (crisp edges!)
    {
      const pAdv = this.progs.advect;
      gl.useProgram(pAdv.program);
      gl.uniform1i(pAdv.uniforms.uVelocity, transport.attach(0));
      gl.uniform1i(pAdv.uniforms.uDye, this.curl.attach(2));
      gl.uniform1f(pAdv.uniforms.uDamping, 0.0);
      gl.uniform1f(pAdv.uniforms.uCupRadius, cupR);
      gl.uniform1f(pAdv.uniforms.uIsVelocity, 0.0);

      // Forward step: phiHat = advect(phiN, +dt)
      gl.uniform1i(pAdv.uniforms.uSource, this.dye.read.attach(1));
      gl.uniform1f(pAdv.uniforms.uDt, dt);
      this._blit(this.dyeForward);

      // Backtrace the forward field directly in the correction pass.
      const pMac = this.progs.maccormack;
      gl.useProgram(pMac.program);
      gl.uniform1i(pMac.uniforms.uVelocity, transport.attach(0));
      gl.uniform1i(pMac.uniforms.uPhiN, this.dye.read.attach(1));
      gl.uniform1i(pMac.uniforms.uPhiHat, this.dyeForward.attach(2));
      gl.uniform2f(pMac.uniforms.uDyeTexelSize, this.dye.texelSizeX, this.dye.texelSizeY);
      gl.uniform1f(pMac.uniforms.uDt, dt);
      gl.uniform1f(pMac.uniforms.uCupRadius, cupR);
      this._blit(this.dye.write);
      this.dye.swap();
    }

    // 9. Splat New Microfoam / Subsurface Milk AFTER advection so fresh pour sits cleanly at spout
    if (isPouring) {
      const pDye = this.progs.splatDye;
      gl.useProgram(pDye.program);
      gl.uniform1i(pDye.uniforms.uDye, this.dye.read.attach(0));
      gl.uniform2f(pDye.uniforms.uSourcePoint, sourceU, sourceV);
      gl.uniform1f(pDye.uniforms.uCore, core * 0.62);
      gl.uniform1f(pDye.uniforms.uDilution, flux * dt * sheet * 2.0);
      const dyeOffset = 0.012 * floatFactor * motionEngage * Math.pow(pour.flow, 1.25);
      gl.uniform2f(pDye.uniforms.uPoint, simU + headU * dyeOffset, simV + headV * dyeOffset);
      // True mass-conservation speed-thinning + flow-rate width scaling:
      // - Stationary low pour = plump Dot / Heart base / Butterfly dome (~0.028 UV)
      // - Stationary trickle = crisp tiny accent dot (~0.020 UV)
      // - Gliding trickle = vivid solid opaque hairline for Swan necks & Butterfly antennae (~0.013 UV)
      // - Rapid lateral Rosetta wiggle = crisp thin ~0.012 UV ribs leaving clean golden crema veins between leaves!
      // Lateral stretching thins the ribbon most where the returning flow
      // is strongest. Preserve a wider trace for low-flow drawing strokes.
      const stretch = 0.02 * sheet + 0.075 * curl * curl;
      const trickle = 0.65 * Math.max(0, 1 - pour.flow / 0.55);
      const flowR = (0.38 + 0.50 * Math.pow(pour.flow, 0.76)) * (1 - stretch + trickle);
      const speedThin = 1.0 / Math.sqrt(1.0 + moveSpeed * 1.95);
      const thinning = (0.40 - 0.25 * retreat) * floatFactor * (1 - speedThin);
      const foamRadius = phy.pourRadius * flowR * (0.76 + 0.24 * floatFactor) * (1 - thinning);
      gl.uniform1f(pDye.uniforms.uRadius, foamRadius);
      gl.uniform1f(pDye.uniforms.uFloatFactor, floatFactor);
      // Opaque microfoam on contact for low pours (scaled cleanly so crisp edges stay sharp without bloating);
      // high-pour subduction intensity scales cleanly with pour.flow.
      const contact = Math.min(1, pour.flow / 0.25);
      const deposition = contact * (1.45 + 3.5 * Math.min(1,moveSpeed*3) + 4 * sheet);
      const depositFlow = pour.flow * 1.35 * diveFactor + deposition * floatFactor;
      gl.uniform1f(pDye.uniforms.uVolume, this.addedFill(dt, pour));
      gl.uniform1f(pDye.uniforms.uFlowAmount, depositFlow * dt * 2.65);
      gl.uniform1f(pDye.uniforms.uFoamRichness, phy.foamRichness);
      gl.uniform1f(pDye.uniforms.uFillLevel, pour.fillLevel);
      gl.uniform1f(pDye.uniforms.uSubmergeScale, submergeScale);
      gl.uniform1f(pDye.uniforms.uCupRadius, cupR);
      this._blit(this.dye.write);
      this.dye.swap();
    }
  }

  setCounter(scene) {
    const gl = this.gl;
    this.hasShop = !!scene;
    gl.activeTexture(gl.TEXTURE1);
    for (const {layer, texture} of this.counterTextures) {
      const canvas = scene?.[layer];
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      if (canvas) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
      } else {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
      }
      // Only the counter uses implicit mip selection. The wall, landscape
      // and label use explicit level-zero samples in the ray marcher.
      if (layer === 'table') gl.generateMipmap(gl.TEXTURE_2D);
      else gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    }
    gl.activeTexture(gl.TEXTURE0);
  }

  render(pour, fillLevel, cupAngle = 0, spillAmount = 0) {
    const gl = this.gl;
    const p = this.progs.display;
    const [simU, simV] = this.cupToSimUv(pour.cx, pour.cy);
    const { tiltRad, liquidZ } = getCupTiltState(fillLevel);
    const p3d = getPitcher3DState(pour, fillLevel);
    if (pour.tipView) updateTipCamera(p3d);
    else if (this.wasTipView) updateCameraFromPhysics(this.physics);
    this.wasTipView = pour.tipView;

    gl.useProgram(p.program);
    gl.uniform1i(p.uniforms.uDye, this.dye.read.attach(0));
    gl.uniform2f(p.uniforms.uDyeTexelSize, this.dye.texelSizeX, this.dye.texelSizeY);
    gl.uniform2f(p.uniforms.uResolution, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.uniform1i(p.uniforms.uHasShop, this.hasShop ? 1 : 0);
    for (const {texture, unit, uniform} of this.counterTextures) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.uniform1i(p.uniforms[uniform], unit);
    }
    gl.uniform1i(p.uniforms.uTipView, pour.tipView ? 1 : 0);
    gl.uniform1i(p.uniforms.uGothic, this.shopTheme === 'gothic' ? 1 : 0);
    gl.uniform1i(p.uniforms.uRetro, this.shopTheme === 'retro' ? 1 : 0);
    gl.uniform3fv(p.uniforms.uShopColor, this.shopColor);
    gl.uniform3fv(p.uniforms.uPitcherColor, this.pitcherColor);
    gl.uniform3fv(p.uniforms.uCamPos, CUP_3D.camPos);
    gl.uniform3fv(p.uniforms.uCamFwd, CAM_BASIS.f);
    gl.uniform3fv(p.uniforms.uCamRight, CAM_BASIS.r);
    gl.uniform3fv(p.uniforms.uCamUp, CAM_BASIS.u);
    gl.uniform1f(p.uniforms.uFovScale, CUP_3D.fovScale);
    gl.uniform1f(p.uniforms.uSimCupRadius, MUG_LAYOUT.simCupRadius);
    gl.uniform1f(p.uniforms.uFillLevel, fillLevel);
    gl.uniform1f(p.uniforms.uCupAngle, cupAngle);
    gl.uniform1f(p.uniforms.uTiltRad, tiltRad);
    gl.uniform1f(p.uniforms.uLiquidZ, liquidZ);
    gl.uniform1f(p.uniforms.uSpillAmount, spillAmount);
    gl.uniform2f(p.uniforms.uPourUv, simU, simV);
    gl.uniform3fv(p.uniforms.uPourWorld, p3d.pourWorld);
    gl.uniform3fv(p.uniforms.uSpoutWorld, p3d.spoutWorld);
    gl.uniform1f(p.uniforms.uPitcherTilt, p3d.pitcherTiltRad);
    gl.uniform1f(p.uniforms.uPitcherMilkZ, p3d.pitcherMilkZ);
    gl.uniform1f(p.uniforms.uStreamWidth, streamWidth(pour));
    gl.uniform1f(p.uniforms.uStreamTaper, streamTaper(pour));
    gl.uniform1f(p.uniforms.uPourFlow, pour.active ? pour.flow : 0.0);
    gl.uniform1f(p.uniforms.uPourHeight, pour.height ?? 0.1);
    gl.uniform1f(p.uniforms.uTime, this.time);

    this._blit(null);
  }

  /**
   * Read back a 128x128 RGBA8 snapshot of the cup surface (R=foam, G=crema, B=milkBase, A=thickness)
   * Oriented top-to-bottom (row 0 = top of cup) for easy pattern scoring!
   */
  sampleSurface() {
    const gl = this.gl;
    const size = 128;
    const p = this.progs.readback;
    gl.useProgram(p.program);
    gl.uniform1i(p.uniforms.uDye, this.dye.read.attach(0));
    gl.uniform1f(p.uniforms.uSimCupRadius, MUG_LAYOUT.simCupRadius);
    this._blit(this.readbackFbo);

    const raw = new Uint8Array(size * size * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.readbackFbo.fbo);
    gl.readPixels(0, 0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, raw);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    // Flip vertically so y=0 is top of cup (matches Canvas 2D / Target templates)
    const flipped = new Uint8Array(size * size * 4);
    const rowBytes = size * 4;
    for (let y = 0; y < size; y++) {
      const srcOffset = (size - 1 - y) * rowBytes;
      const dstOffset = y * rowBytes;
      flipped.set(raw.subarray(srcOffset, srcOffset + rowBytes), dstOffset);
    }
    return { size, data: flipped };
  }
}


function volumeRate(flow) {
  return flow * (0.16 + 0.84 * Math.pow(flow, 1.75));
}

// Estimated lip velocity in m/s. Gravity accelerates the falling jet.
// With volume flux conserved, radius scales as the inverse square root
// of speed. Compute once per frame instead of inside the ray marcher.
export function streamTaper({flow, height = 0.1}) {
  const exitSpeed = 0.28 + 0.52 * flow;
  const fall = heightNormToInches(height) * 0.0254;
  const impactSpeed = Math.sqrt(exitSpeed ** 2 + 2 * 9.81 * fall);
  return Math.sqrt(exitSpeed / impactSpeed);
}

export function streamWidth({flow, streamAge = 1}) {
  const t = Math.min(1, streamAge / 0.24);
  const startup = 0.14 + 0.86 * t*t*(3-2*t);
  return startup * Math.sqrt(volumeRate(flow));
}
