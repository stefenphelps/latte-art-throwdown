// WebGL2 2D Viscous Milk-on-Espresso Fluid Simulation Engine
// Features:
// - Circular ceramic mug boundary with no-slip walls & Neumann pressure BCs
// - Positive divergence expansion source (real volumetric bloom pushing prior foam into crescents)
// - MacCormack (BFECC) flux-limited advection for crisp, low-diffusion microfoam edges
// - 4-channel surface state: R=foam, G=crema, B=milkBase, A=thickness
// - Procedural espresso crema marbling + 3D normal-mapped glossy coffee rendering

import { CAFE_SCENE } from './cafeScene.js';
import { MUG_LAYOUT } from './physicsConfig.js';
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

// 1. Initialize rich procedural tiger-striped espresso crema
const INIT_ESPRESSO_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform float uSeed;
uniform float uCupRadius;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 m = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = m * p * 2.05;
    a *= 0.5;
  }
  return v;
}

void main() {
  vec2 d = vUv - 0.5;
  float r = length(d) / uCupRadius;
  // Subtle organic swirl in fresh pulled espresso crema
  float ang = atan(d.y, d.x);
  vec2 swirlUv = vec2(
    d.x * cos(r * 1.4) - d.y * sin(r * 1.4),
    d.x * sin(r * 1.4) + d.y * cos(r * 1.4)
  );
  float n1 = fbm(swirlUv * 11.0 + uSeed);
  float n2 = fbm(swirlUv * 24.0 - uSeed * 1.7 + n1 * 1.8);
  float tiger = smoothstep(0.32, 0.76, n2);
  float rimRich = smoothstep(0.6, 1.05, r) * 0.14;
  float crema = clamp(0.68 + tiger * 0.24 + rimRich - n1 * 0.08, 0.45, 1.0);
  // Subtle micro-foam pale wisp in center of freshly pulled espresso
  float tinyCremaGold = smoothstep(0.68, 0.92, n1) * 0.03;
  // R=foam, G=crema, B=milkBase, A=thickness
  fragColor = vec4(tinyCremaGold, crema, 0.0, 0.02);
}
`;

// 2. Inject pour momentum (velocity relaxation for crisp wiggle/cut wake + forward pitcher jet)
const SPLAT_VEL_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uVelocity;
uniform vec2 uPoint;
uniform vec2 uTargetVel;
uniform float uDragBlend;
uniform vec2 uJetForce;
uniform float uRadius;
uniform float uSharpWake;     // 0 = smooth Gaussian (low bloom/wiggle), 1 = peaked Stokeslet wake (sharp V-cut!)
uniform float uCupRadius;
uniform float uActive;

void main() {
  vec2 vel = texture(uVelocity, vUv).xy;
  vec2 d = vUv - 0.5;
  float rCup = length(d);
  if (rCup >= uCupRadius) {
    fragColor = vec4(0.0);
    return;
  }

  if (uActive > 0.5) {
    vec2 diff = vUv - uPoint;
    float r = max(uRadius, 1e-4);

    // On HIGH pull-through cuts (uSharpWake -> 1), combine:
    // 1. Razor-narrow peaked centerline drag (short trailing wake so tip never drags way out far!)
    // 2. Transverse inward pinch perpendicular to cut direction (mimics 3D vertical plunging suction,
    //    squeezing left & right edges inward so the exiting Heart tip tapers to a thin, razor-sharp point!)
    float speedT = length(uTargetVel);
    float dist2 = dot(diff, diff);
    vec2 pinchVel = vec2(0.0);
    if (uSharpWake > 0.05 && speedT > 0.02) {
      vec2 dir = uTargetVel / speedT;
      vec2 perp = vec2(-dir.y, dir.x);
      // Extend the trailing wake so a high cut draws the leading edge inward.
      float wakeLen = 0.055 * uSharpWake;
      float along = clamp(dot(diff, -dir), 0.0, wakeLen);
      vec2 closest = uPoint - dir * along;
      vec2 wDiff = vUv - closest;
      float taper = mix(0.70, 1.00, along / max(wakeLen, 1e-4));
      dist2 = dot(wDiff, wDiff) / (taper * taper);

      // Balanced transverse inward pinch (0.58): cancels 2D bow-wave widening & sharpens the exiting Heart
      // bottom tip into a crisp triangular needle V while keeping the top V-cleft lush, deep, and open!
      float alongRel = dot(diff, dir);
      float side = dot(diff, perp);
      float alongEnv = exp(-pow((alongRel - 0.002) / (r * 1.50), 2.0));
      float sideAbs = abs(side);
      float pinchProf = (sideAbs / max(r * 1.18, 1e-4)) * exp(-pow(sideAbs / (r * 1.58), 2.0));
      float pinchSign = side >= 0.0 ? -1.0 : 1.0;
      pinchVel = perp * (pinchSign * pinchProf * alongEnv * speedT * 0.58 * uSharpWake);
    }

    float gGauss = exp(-dist2 / (r * r));
    float dist = sqrt(dist2 + 0.000014);
    float gPeaked = exp(-pow(dist / (r * 0.78), 1.08));
    float g = mix(gGauss, gPeaked, uSharpWake);
    vel = mix(vel, uTargetVel, clamp(g * uDragBlend, 0.0, 0.82));
    vel += pinchVel * clamp(uDragBlend * 1.15, 0.0, 0.64);

    // Smooth laminar forward pitcher jet: drives forward push + symmetric circular-wall wing wrap
    // while keeping rich golden crema cleanly behind the spout for crisp stacked tulip layers!
    float rJet = r * 1.40;
    float gJet = exp(-dot(diff, diff) / (rJet * rJet));
    vel += uJetForce * gJet;
  }

  // Clamp velocity for rock-solid numerical stability
  float speed = length(vel);
  if (speed > 2.4) {
    vel *= 2.4 / speed;
  }

  // Smooth wall boundary taper near circular ceramic rim
  float wallFade = smoothstep(uCupRadius, uCupRadius - 0.016, rCup);
  vel *= wallFade;
  fragColor = vec4(vel, 0.0, 1.0);
}
`;

// 3. Inject microfoam or subsurface milk into the 4-channel surface field
const SPLAT_DYE_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uDye;
uniform vec2 uPoint;
uniform float uRadius;
uniform float uFloatFactor;   // 0 = deep dive under crema, 1 = floats crisp white on top
uniform float uFlowAmount;    // dt-scaled flow intensity
uniform float uFoamRichness;
uniform float uFillLevel;
uniform vec2 uSourcePoint;
uniform float uDilution;
uniform float uCore;
uniform float uSubmergeScale; // 1.0 = stationary high pour (shrinks foam); ~0.12 = fast high cut (clean stem!)
uniform float uCupRadius;

void main() {
  vec4 state = texture(uDye, vUv);
  float rCup = length(vUv - 0.5);
  if (rCup >= uCupRadius) {
    fragColor = state;
    return;
  }

  vec2 diff = vUv - uPoint;
  float dist = length(diff);
  float normDist = dist / max(uRadius, 1e-5);

  // Taut, cohesive microfoam contact footprint (zero misty outer halo so tulip stacks & rosetta ribs stay crisp!)
  float dryFoam = smoothstep(0.76, 0.96, uFillLevel);
  float coreProfile = smoothstep(0.98, mix(0.42, 0.50, dryFoam), normDist);
  float softRim = exp(-normDist * normDist * mix(6.8, 8.8, dryFoam));

  // Subsurface mixing footprint (wider, softer) when milk dives beneath crema
  float diveRadius = uRadius * 2.2;
  float diveProfile = exp(-dot(diff, diff) / max(diveRadius * diveRadius, 1e-6));

  float foam = state.r;
  float crema = state.g;
  float milkBase = state.b;
  float thickness = state.a;

  // The expanding surface includes entrained liquid beneath the foam.
  // Dilute existing dye by local area growth before depositing new foam.
  // For v = Q r / (r² + c²), div(v) = 2 Q c² / (r² + c²)².
  if (uDilution > 0.0) {
    vec2 d = vUv - uSourcePoint;
    float c2 = uCore * uCore;
    float denom = dot(d,d) + c2;
    float retained = exp(-uDilution * 2.0 * c2 / (denom * denom));
    foam *= retained;
    thickness *= retained;
  }

  // LOW POUR (floatFactor high): real steamed microfoam is 100% opaque white on contact!
  // Thin trickle flow narrows radius & eliminates push — it should NOT become faint transparent watercolor!
  float deposit = uFlowAmount * uFloatFactor * uFoamRichness * (coreProfile * 0.92 + softRim * 0.24);
  foam = clamp(foam + (1.0 - foam) * clamp(deposit * 3.85, 0.0, 0.99), 0.0, 1.0);
  // Late-pour dry microfoam (80-98% fill) builds slightly plumper, brighter pillowy relief for final details!
  thickness = clamp(thickness + (1.0 - thickness) * clamp(deposit * (3.10 + 0.85 * dryFoam), 0.0, 0.99), 0.0, 1.0);

  // Locally displace crema inside fresh white core (advection wraps displaced crema into crisp caramel borders)
  crema = mix(crema, crema * 0.34, clamp(deposit * 0.78, 0.0, 0.52));

  // HIGH POUR (diveFactor high): falling stream pierces underneath the espresso!
  // 1. Subsurface milk gently warms the espresso base canvas into rich golden-caramel crema
  // 2. Stationary/slow high pour actively SUBMERGES & REDUCES white foam under crema
  // 3. Fast high pull-through glides cleanly so advection pulls a razor-sharp pointed tulip stem!
  float diveFactor = 1.0 - uFloatFactor;
  float subMix = uFlowAmount * (0.04 + 0.14 * diveFactor * diveProfile);
  milkBase = clamp(milkBase + (1.0 - milkBase) * subMix, 0.0, 0.82);

  // Stationary/slow high pour uses a wide, smooth plunging subduction footprint (2.3x radius) paired with
  // a strong inward hydrodynamic sink so white patches shrink cleanly instead of leaving a tiny pinhole donut!
  // Fast moving cut uses minimal erasure so Heart V-clefts & Tulip stems stay crisp, unbroken, and bead-free!
  float subRScale = mix(0.95, 2.65, clamp(uSubmergeScale, 0.0, 1.0));
  float subDist = normDist / subRScale;
  float plungeProfile = exp(-subDist * subDist * 1.45);
  float submerge = clamp(uFlowAmount * diveFactor * diveFactor * plungeProfile * 1.05 * uSubmergeScale, 0.0, 0.62);
  foam = max(0.0, foam * (1.0 - submerge));
  thickness = max(0.0, thickness * (1.0 - submerge * 1.1));

  // Rich golden-caramel crema closes cleanly back over submerged spots
  crema = mix(crema, 0.76, clamp(submerge * 0.80, 0.0, 0.72));
  crema = clamp(crema - uFlowAmount * diveFactor * diveProfile * 0.03 * (1.0 - foam), 0.38, 1.0);

  fragColor = vec4(foam, crema, milkBase, thickness);
}
`;

// 4. Compute curl (vorticity)
const CURL_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uVelocity;
uniform vec2 uTexelSize;

void main() {
  float L = texture(uVelocity, vUv - vec2(uTexelSize.x, 0.0)).y;
  float R = texture(uVelocity, vUv + vec2(uTexelSize.x, 0.0)).y;
  float B = texture(uVelocity, vUv - vec2(0.0, uTexelSize.y)).x;
  float T = texture(uVelocity, vUv + vec2(0.0, uTexelSize.y)).x;
  float curl = 0.5 * ((R - L) - (T - B));
  fragColor = vec4(curl, 0.0, 0.0, 1.0);
}
`;

// 5. Vorticity confinement (delicate curling at leaf & lobe edges)
const VORTICITY_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uVelocity;
uniform sampler2D uCurl;
uniform vec2 uTexelSize;
uniform float uVorticity;
uniform float uDt;
uniform float uCupRadius;

void main() {
  vec2 vel = texture(uVelocity, vUv).xy;
  float rCup = length(vUv - 0.5);
  if (rCup >= uCupRadius - 0.015) {
    fragColor = vec4(vel, 0.0, 1.0);
    return;
  }

  float L = abs(texture(uCurl, vUv - vec2(uTexelSize.x, 0.0)).x);
  float R = abs(texture(uCurl, vUv + vec2(uTexelSize.x, 0.0)).x);
  float B = abs(texture(uCurl, vUv - vec2(0.0, uTexelSize.y)).x);
  float T = abs(texture(uCurl, vUv + vec2(0.0, uTexelSize.y)).x);
  float C = texture(uCurl, vUv).x;

  vec2 grad = 0.5 * vec2(R - L, T - B);
  float len = length(grad) + 1e-5;
  vec2 n = grad / len;
  // Cross product (n x curl_z) -> (n.y * C, -n.x * C)
  vec2 force = vec2(n.y, -n.x) * C * uVorticity;
  vel += force * uDt;
  fragColor = vec4(vel, 0.0, 1.0);
}
`;

// 6. Compute velocity divergence MINUS volumetric milk expansion source S(x)
const DIVERGENCE_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uVelocity;
uniform vec2 uTexelSize;
uniform vec2 uPourPoint;
uniform float uExpansion;     // Peak divergence source amplitude (scaled by grid spacing)
uniform float uExpandRadius;  // Gaussian sigma in UV space
uniform float uCupRadius;

void main() {
  float rCup = length(vUv - 0.5);
  if (rCup >= uCupRadius) {
    fragColor = vec4(0.0);
    return;
  }

  vec2 uvL = vUv - vec2(uTexelSize.x, 0.0);
  vec2 uvR = vUv + vec2(uTexelSize.x, 0.0);
  vec2 uvB = vUv - vec2(0.0, uTexelSize.y);
  vec2 uvT = vUv + vec2(0.0, uTexelSize.y);

  // Solid no-slip wall outside cup: velocity = 0
  float L = length(uvL - 0.5) < uCupRadius ? texture(uVelocity, uvL).x : 0.0;
  float R = length(uvR - 0.5) < uCupRadius ? texture(uVelocity, uvR).x : 0.0;
  float B = length(uvB - 0.5) < uCupRadius ? texture(uVelocity, uvB).y : 0.0;
  float T = length(uvT - 0.5) < uCupRadius ? texture(uVelocity, uvT).y : 0.0;

  float div = 0.5 * ((R - L) + (T - B));

  // Volumetric surface expansion (+source when floating low) OR focused plunging subduction (-sink when diving high!)
  float source = 0.0;
  if (abs(uExpansion) > 1e-5) {
    vec2 diff = vUv - uPourPoint;
    float sig2 = max(uExpandRadius * uExpandRadius, 1e-6);
    float bump = exp(-dot(diff, diff) / (2.0 * sig2));
    // Exact mean over circular cup so net divergence = 0 (solvable Neumann BC)
    float meanBump = (2.0 * sig2) / (uCupRadius * uCupRadius);
    source = uExpansion * (bump - meanBump);
  }

  // Target: laplacian(P) = div - source
  fragColor = vec4(div - source, 0.0, 0.0, 1.0);
}
`;

// 7. Jacobi Pressure Poisson Solver with circular Neumann boundary (dP/dn = 0)
const PRESSURE_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uPressure;
uniform sampler2D uDivergence;
uniform vec2 uTexelSize;
uniform float uCupRadius;

void main() {
  float rCup = length(vUv - 0.5);
  if (rCup >= uCupRadius) {
    fragColor = vec4(0.0);
    return;
  }

  float C = texture(uPressure, vUv).x;
  vec2 uvL = vUv - vec2(uTexelSize.x, 0.0);
  vec2 uvR = vUv + vec2(uTexelSize.x, 0.0);
  vec2 uvB = vUv - vec2(0.0, uTexelSize.y);
  vec2 uvT = vUv + vec2(0.0, uTexelSize.y);

  // Neumann BC at circular rim: mirror center value for out-of-cup neighbors
  float L = length(uvL - 0.5) < uCupRadius ? texture(uPressure, uvL).x : C;
  float R = length(uvR - 0.5) < uCupRadius ? texture(uPressure, uvR).x : C;
  float B = length(uvB - 0.5) < uCupRadius ? texture(uPressure, uvB).x : C;
  float T = length(uvT - 0.5) < uCupRadius ? texture(uPressure, uvT).x : C;

  float rhs = texture(uDivergence, vUv).x;
  float p = (L + R + B + T - rhs) * 0.25;
  fragColor = vec4(p, 0.0, 0.0, 1.0);
}
`;

// 8. Subtract pressure gradient from velocity
const GRADIENT_SUB_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uVelocity;
uniform sampler2D uPressure;
uniform vec2 uTexelSize;
uniform float uCupRadius;

void main() {
  float rCup = length(vUv - 0.5);
  if (rCup >= uCupRadius) {
    fragColor = vec4(0.0);
    return;
  }

  float C = texture(uPressure, vUv).x;
  vec2 uvL = vUv - vec2(uTexelSize.x, 0.0);
  vec2 uvR = vUv + vec2(uTexelSize.x, 0.0);
  vec2 uvB = vUv - vec2(0.0, uTexelSize.y);
  vec2 uvT = vUv + vec2(0.0, uTexelSize.y);

  float L = length(uvL - 0.5) < uCupRadius ? texture(uPressure, uvL).x : C;
  float R = length(uvR - 0.5) < uCupRadius ? texture(uPressure, uvR).x : C;
  float B = length(uvB - 0.5) < uCupRadius ? texture(uPressure, uvB).x : C;
  float T = length(uvT - 0.5) < uCupRadius ? texture(uPressure, uvT).x : C;

  vec2 vel = texture(uVelocity, vUv).xy;
  vel -= 0.5 * vec2(R - L, T - B);

  // Soft no-slip rim boundary
  float wallFade = smoothstep(uCupRadius, uCupRadius - 0.014, rCup);
  vel *= wallFade;
  fragColor = vec4(vel, 0.0, 1.0);
}
`;

// 9. Non-Newtonian viscous velocity diffusion (shear-thinning microfoam cohesion / yield stress)
const VISCOSITY_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uVelocity;
uniform sampler2D uDye;
uniform vec2 uTexelSize;
uniform float uAlpha;
uniform float uCupRadius;

void main() {
  float rCup = length(vUv - 0.5);
  if (rCup >= uCupRadius) {
    fragColor = vec4(0.0);
    return;
  }
  vec2 C = texture(uVelocity, vUv).xy;
  vec2 L = texture(uVelocity, vUv - vec2(uTexelSize.x, 0.0)).xy;
  vec2 R = texture(uVelocity, vUv + vec2(uTexelSize.x, 0.0)).xy;
  vec2 B = texture(uVelocity, vUv - vec2(0.0, uTexelSize.y)).xy;
  vec2 T = texture(uVelocity, vUv + vec2(0.0, uTexelSize.y)).xy;

  // Gentle shear-thinning microfoam cohesion at near-zero shear only (keeps finished fine art crisp
  // without resisting active high pull-through cuts or closing Heart V-clefts!)
  float foam = texture(uDye, vUv).r;
  float speed = length(C);
  float lowShear = 1.0 - smoothstep(0.01, 0.14, speed);
  float localAlpha = uAlpha * (1.0 + foam * 0.25 * lowShear);

  vec2 diffused = (C + localAlpha * (L + R + B + T)) / (1.0 + 4.0 * localAlpha);
  fragColor = vec4(diffused, 0.0, 1.0);
}
`;

// Surface displacement from a shallow jet. A regularized 2D source spreads
// as 1/r outside its core. The incoming jet carries foam beyond the source,
// leaving room for crema to flow between successive swings. Keep this out
// of the persistent velocity field so a stopped stream stops displacing milk.
const SURFACE_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uVelocity;
uniform vec2 uSourcePoint;
uniform float uFlux;
uniform vec2 uJetDir;
uniform float uCore;
uniform float uCupRadius;

void main() {
  vec2 d = vUv - uSourcePoint;
  float wall = 1.0 - smoothstep(0.75, 1.0, length(vUv - 0.5) / uCupRadius);
  vec2 radial = d * (uFlux * wall / (dot(d,d) + uCore*uCore));
  // Return flow on the flanks of the spreading jet. Counter-rotating
  // eddies carry the outer edges back around the advancing stream.
  vec2 side = vec2(-uJetDir.y, uJetDir.x);
  float across = dot(d, side);
  float along = dot(d, uJetDir);
  float width = 0.185;
  float envelope = exp(-dot(d,d) / (2.0*width*width));
  vec2 circulation = side * (across * along) - uJetDir * (across * across);
  radial += circulation * (wall * uFlux * envelope * 338.0);
  fragColor = vec4(texture(uVelocity, vUv).xy + radial, 0.0, 1.0);
}
`;

// 10. Semi-Lagrangian Advection (used for velocity and MacCormack forward/backward steps)
const ADVECT_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uVelocity;
uniform sampler2D uSource;
uniform sampler2D uDye;
uniform float uDt;
uniform float uDamping;
uniform float uCupRadius;
uniform float uIsVelocity;

void main() {
  float rCup = length(vUv - 0.5);
  if (uIsVelocity > 0.5 && rCup >= uCupRadius) {
    fragColor = vec4(0.0);
    return;
  }

  vec2 vel = texture(uVelocity, vUv).xy;
  vec2 prevUv = vUv - uDt * vel;

  // Keep backtrace inside cup circle so wall never bleeds black into crema
  vec2 prevD = prevUv - 0.5;
  float prevR = length(prevD);
  if (prevR > uCupRadius - 0.003) {
    prevUv = 0.5 + prevD * ((uCupRadius - 0.003) / max(prevR, 1e-5));
  }

  vec4 val = texture(uSource, prevUv);
  if (uIsVelocity > 0.5) {
    // Exponential settling damping + pseudo-yield-stress rest damping on thick microfoam
    float speed = length(val.xy);
    float foam = texture(uDye, vUv).r;
    float settleBoost = mix(1.85, 1.0, smoothstep(0.0, 0.06, speed));
    float foamRest = 1.0 + foam * 0.16 * smoothstep(0.09, 0.005, speed);
    val.xy *= exp(-uDamping * settleBoost * foamRest * abs(uDt));
  }
  fragColor = val;
}
`;

// 11. MacCormack Error Correction with Min/Max Clamping (razor-sharp milk edges!)
const MACCORMACK_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uVelocity;
uniform sampler2D uPhiN;      // Original field
uniform sampler2D uPhiHat;    // Forward advected
uniform sampler2D uPhiHat2;   // Backward advected from phiHat
uniform vec2 uDyeTexelSize;
uniform float uDt;
uniform float uCupRadius;

void main() {
  vec2 vel = texture(uVelocity, vUv).xy;
  // Zero-drift preservation: when the latte surface is at rest, keep thin concentric stripes 100% lossless!
  if (length(vel) * abs(uDt) < 0.00004) {
    fragColor = texture(uPhiN, vUv);
    return;
  }
  vec2 prevUv = vUv - uDt * vel;

  vec2 prevD = prevUv - 0.5;
  float prevR = length(prevD);
  if (prevR > uCupRadius - 0.003) {
    prevUv = 0.5 + prevD * ((uCupRadius - 0.003) / max(prevR, 1e-5));
  }

  vec4 phiN = texture(uPhiN, vUv);
  vec4 phiHat = texture(uPhiHat, vUv);
  vec4 phiHat2 = texture(uPhiHat2, vUv);

  // 2nd-order MacCormack correction
  vec4 corrected = phiHat + 0.5 * (phiN - phiHat2);

  // Clamp to local 4-texel neighborhood at departure point to prevent overshoot/ringing
  vec2 st = prevUv / uDyeTexelSize - 0.5;
  vec2 baseUv = (floor(st) + 0.5) * uDyeTexelSize;
  vec4 n00 = texture(uPhiN, baseUv);
  vec4 n10 = texture(uPhiN, baseUv + vec2(uDyeTexelSize.x, 0.0));
  vec4 n01 = texture(uPhiN, baseUv + vec2(0.0, uDyeTexelSize.y));
  vec4 n11 = texture(uPhiN, baseUv + uDyeTexelSize);

  vec4 minVal = min(min(n00, n10), min(n01, n11));
  vec4 maxVal = max(max(n00, n10), max(n01, n11));

  // If near the rim, fall back safely to standard semi-Lagrangian
  float rCup = length(vUv - 0.5);
  float innerMask = smoothstep(uCupRadius, uCupRadius - 0.02, rCup);
  vec4 finalVal = mix(phiHat, clamp(corrected, minVal, maxVal), innerMask);

  fragColor = clamp(finalVal, 0.0, 1.0);
}
`;

// 12. Unified True-3D Raymarched Café Scene:
// - Procedural dark-walnut wood countertop with soft 3D shadows & espresso spill
// - 3D Stoneware Latte Bowl + Vertical C-Handle + Gravity-Level Espresso/Microfoam Surface
// - 3D Brushed Stainless-Steel 16oz Barista Pitcher + Strap Handle + Sculpted V-Spout
// - 3D Gravity-Leveled Steamed Milk INSIDE the Pitcher + 3D Parabolic Glossy Milk Stream!
const DISPLAY_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uDye;
uniform vec2 uDyeTexelSize;
uniform vec2 uResolution;
uniform vec3 uCamPos;
uniform vec3 uCamFwd;
uniform vec3 uCamRight;
uniform vec3 uCamUp;
uniform float uFovScale;
uniform float uSimCupRadius;
uniform float uFillLevel;      // 0.36 .. 1.0+
uniform float uCupAngle;       // Clockwise screen rotation in radians
uniform float uTiltRad;        // Automatic barista cup tilt toward pitcher (0..~0.60 rad)
uniform float uLiquidZ;        // Horizontal gravity-level coffee surface height in World Space
uniform float uSpillAmount;    // 0..1 overflowing coffee spill on table
uniform vec2 uPourUv;          // Active pour point in sim UV (cup-local)
uniform vec3 uPourWorld;       // Active pour impact point on 3D coffee surface
uniform vec3 uSpoutWorld;      // 3D V-spout pouring tip of stainless-steel pitcher
uniform bool uTipView;
uniform float uPitcherTilt;    // Forward pouring tilt of pitcher around +Y (rad)
uniform float uPitcherMilkZ;   // Horizontal gravity-level milk height inside pitcher
uniform float uStreamWidth;
uniform float uPourFlow;       // 0..1
uniform float uPourHeight;     // 0..1
uniform float uTime;

const float MUG_H = 0.90;
const float PIVOT_Z = 0.44;
const float WALL_HALF = 0.0475;
const float RIM_INNER_R = 0.84;

const float PITCHER_H = 1.18;
const float P_WALL = 0.017;
const vec3 SPOUT_LOCAL = vec3(0.0, 0.54, 1.17);

uniform sampler2D uCounter;
uniform sampler2D uWall;
uniform sampler2D uOutside;
uniform sampler2D uBag;
uniform bool uHasShop;
uniform vec3 uShopColor;
uniform bool uGothic;
uniform bool uRetro;
uniform vec3 uPitcherColor;
const vec3 INK = vec3(0.25,0.15,0.20);
const vec3 PAPER = vec3(1.0,0.96,0.84);

float hash(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

float noise2d(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float smin(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}

${CAFE_SCENE}

// Woven gingham outside a round, stitched café mat. Fade checks at grazing
// angles to avoid flicker when the camera follows the pitcher.
vec3 cafeTable(vec2 pos) {
  vec2 grid = pos*1.42;
  vec2 aa = clamp(fwidth(grid),vec2(0.001),vec2(0.24));
  vec2 checks = smoothstep(0.25-aa,0.25+aa,abs(fract(grid)-0.5));
  vec3 tint = mix(vec3(0.49,0.78,0.71),uShopColor,0.28);
  vec3 cloth = mix(PAPER,tint,0.19+0.24*(checks.x+checks.y));
  if (uGothic) {
    cloth = mix(vec3(0.072,0.061,0.09),vec3(0.185,0.15,0.21),0.5*(checks.x+checks.y));
  } else if (uRetro) {
    // Curving sunset stripes on the counter.
    float band = abs(pos.y - 0.28*sin(pos.x*1.3) + 0.12);
    cloth = mix(vec3(231,228,209)/255.0,vec3(227,220,197)/255.0,0.20*(checks.x+checks.y));
    cloth = mix(cloth,vec3(23,73,95)/255.0,1.0-smoothstep(0.75,0.765,band));
    cloth = mix(cloth,vec3(137,38,23)/255.0,1.0-smoothstep(0.56,0.575,band));
    cloth = mix(cloth,vec3(211,79,52)/255.0,1.0-smoothstep(0.37,0.385,band));
    cloth = mix(cloth,vec3(219,135,22)/255.0,1.0-smoothstep(0.18,0.195,band));
  }
  // Map the illustrated counter onto the horizontal world plane. The UV
  // transform aligns it with the default camera, not the rotating cup.
  vec2 xy = barSpace(vec3(pos,0.0)).xy;
  vec2 tableUV = vec2(xy.x,-xy.y)/12.0+0.5;
  vec4 decor = texture(uCounter,tableUV);
  cloth = mix(cloth,decor.rgb,decor.a);
  float r = length(pos);
  float edge = max(0.002,fwidth(r));
  float stitch = 1.0-smoothstep(0.007,0.007+edge,abs(r-1.255));
  stitch *= smoothstep(-0.15,0.15,cos(atan(pos.y,pos.x)*55.0));
  vec3 mat = mix(vec3(0.99,0.80,0.51),vec3(0.86,0.57,0.31),smoothstep(1.17,1.18,r));
  if (uGothic) mat = mix(vec3(0.34,0.24,0.33),vec3(0.09,0.08,0.1),smoothstep(1.17,1.18,r));
  mat = mix(mat,PAPER,stitch);
  mat = mix(mat,INK,smoothstep(1.318-edge,1.318+edge,r));
  cloth *= 0.84+0.16*smoothstep(1.31,1.46,length(pos-vec2(0.04,-0.05)));
  if (uHasShop) cloth *= counterLight(xy);
  return mix(mat,cloth,smoothstep(1.34-edge,1.34+edge,r));
}

// Helper: convert 4-channel fluid state (foam, crema, milkBase, thickness) to realistic espresso/latte color
vec3 latteColorFromState(vec4 s) {
  vec3 darkRoast   = vec3(0.30, 0.14, 0.045);
  vec3 richCrema   = vec3(0.68, 0.37, 0.12);
  vec3 goldenLatte = vec3(0.84, 0.54, 0.21);
  vec3 warmCream   = vec3(0.96, 0.91, 0.83);
  vec3 pureMicro   = vec3(0.995, 0.982, 0.955);

  vec3 espressoCol = mix(darkRoast, richCrema, clamp(s.g, 0.0, 1.0));
  vec3 canvasCol = mix(espressoCol, goldenLatte, clamp(s.b * 0.92, 0.0, 0.85));
  float foamCurve = smoothstep(0.18, 0.665, s.r);
  float cremaBorder = smoothstep(0.02, 0.16, s.r) * (1.0 - smoothstep(0.16, 0.42, s.r));
  canvasCol = mix(canvasCol, darkRoast * 1.15 + richCrema * 0.35, cremaBorder * 0.28);
  vec3 foamCol = mix(warmCream, pureMicro, smoothstep(0.22, 0.68, s.r * 0.78 + s.a * 0.28));
  return mix(canvasCol, foamCol, foamCurve);
}

// ==================== 3D CERAMIC MUG SDF ====================
float bowlOuterR(float z) {
  float t = clamp(z / MUG_H, 0.0, 1.0);
  return 0.54 + 0.40 * pow(t, 0.52);
}

vec3 worldToMug(vec3 w) {
  float ct = cos(uTiltRad);
  float st = sin(uTiltRad);
  float dz = w.z - PIVOT_Z;
  float ty = w.y * ct + dz * st;
  float tz = -w.y * st + dz * ct + PIVOT_Z;

  float ca = cos(uCupAngle);
  float sa = sin(uCupAngle);
  return vec3(w.x * ca - ty * sa, w.x * sa + ty * ca, tz);
}

float sdMugLocal(vec3 p) {
  float r = length(p.xy);

  float zWall = clamp(p.z, 0.06, MUG_H - WALL_HALF);
  float rMid = bowlOuterR(zWall) - WALL_HALF;
  float dWall = length(vec2(r - rMid, p.z - zWall)) - WALL_HALF;

  float dFloor = length(vec2(max(r - 0.54, 0.0), p.z - 0.06)) - 0.06;
  float dCup = min(dWall, dFloor);

  // Normal vertical ergonomic C-shaped mug handle in vertical X-Z plane (+X side)
  vec2 q = vec2((p.x - 0.80) / 0.46, (p.z - 0.52) / 0.26);
  float dEllipse = abs(length(q) - 1.0) * 0.29;
  float dHandle = length(vec2(dEllipse, p.y * 0.74)) - 0.056;
  dHandle = max(dHandle, bowlOuterR(clamp(p.z, 0.0, MUG_H)) - 0.03 - p.x);

  return smin(dCup, dHandle, 0.045);
}

// ==================== 3D SIDE-OF-CUP OVERFLOW SPILL RIVULETS ====================
// Evaluates 6 organic 3D liquid rivulets cresting over the left, front, and right sides of the mug
// and running down the curved porcelain bowl with plump teardrop beads!
// Returns vec2(thickness 0..1, foamStreak 0..1)
vec2 evalSpillOnMug(vec3 w, vec3 m) {
  if (uSpillAmount <= 0.002) return vec2(0.0);
  float rM = length(m.xy);
  float outerR = bowlOuterR(clamp(m.z, 0.0, MUG_H));
  // Only apply to the outer rim lip and exterior bowl wall (never inside the coffee cavity!)
  float outerMask = smoothstep(outerR - WALL_HALF * 1.15, outerR - WALL_HALF * 0.25, rM)
                  + smoothstep(MUG_H - WALL_HALF * 1.1, MUG_H - 0.004, m.z);
  outerMask = clamp(outerMask, 0.0, 1.0);
  if (outerMask < 0.01) return vec2(0.0);

  float zNorm = clamp(m.z / MUG_H, 0.0, 1.0);
  // World-space angle around mug so drips visibly spill down the LEFT, FRONT, and RIGHT sides!
  float ang = atan(w.y, w.x);

  // 6 rivulet definitions: (angleRad, startDelay, fallSpeed, angularWidth)
  vec4 streams[6];
  streams[0] = vec4(-2.82, 0.02, 1.18, 0.22); // Left side (8:30)
  streams[1] = vec4(-2.22, 0.00, 1.38, 0.27); // Front-left (7:15)
  streams[2] = vec4(-1.66, 0.07, 1.24, 0.21); // Front-center (6:15)
  streams[3] = vec4(-1.08, 0.01, 1.34, 0.26); // Front-right (5:15)
  streams[4] = vec4(-0.48, 0.08, 1.16, 0.22); // Right side (3:50)
  streams[5] = vec4( 3.04, 0.12, 1.08, 0.20); // Far-left profile edge (9:20)

  float maxThick = 0.0;
  float foamStreak = 0.0;

  for (int i = 0; i < 6; i++) {
    vec4 st = streams[i];
    float prog = clamp((uSpillAmount - st.y) * st.z, 0.0, 1.28);
    if (prog <= 0.001) continue;

    // Advancing teardrop tip height (1.0 = top rim -> 0.0 = bottom foot)
    float tipZ = 1.0 - min(prog, 1.06);
    float wobble = sin(zNorm * 10.5 + float(i) * 2.17) * 0.055 * (1.0 - zNorm);
    float da = atan(sin(ang - (st.x + wobble)), cos(ang - (st.x + wobble)));

    // Plump teardrop bead at the advancing tip + wider sheet right over the brimming rim
    float bead = exp(-pow((zNorm - tipZ) / 0.085, 2.0));
    float rimCollar = smoothstep(0.84, 1.0, zNorm);
    float halfW = st.w * (0.44 + 0.42 * bead + 0.65 * rimCollar) * smoothstep(0.0, 0.16, prog);

    float aboveTip = smoothstep(tipZ - 0.055, tipZ + 0.032, zNorm);
    float crossSec = clamp(1.0 - (da * da) / max(halfW * halfW, 1e-4), 0.0, 1.0);
    // Rounded 3D dome profile across stream width, extra plump at droplet bead
    float thick = sqrt(crossSec) * aboveTip * (0.68 + 0.55 * bead + 0.25 * rimCollar);

    if (thick > maxThick) {
      maxThick = thick;
      // Creamy white microfoam streaks pulled along the center/top of the spilling rivulet
      foamStreak = smoothstep(0.35, 0.85, crossSec) * (0.35 + 0.45 * sin(zNorm * 16.0 - prog * 9.0 + float(i)));
    }
  }

  // Subtle brimming liquid collar right over the front/side lip as overflow begins
  float sideArc = smoothstep(0.55, -0.35, sin(ang));
  float lipOverflow = smoothstep(0.92, 1.0, zNorm) * sideArc * smoothstep(0.0, 0.25, uSpillAmount) * 0.45;
  maxThick = max(maxThick, lipOverflow);

  return vec2(clamp(maxThick * outerMask, 0.0, 1.0), clamp(foamStreak, 0.0, 1.0));
}

float mapMug(vec3 w) {
  vec3 m = worldToMug(w);
  float d = sdMugLocal(m);
  if (uSpillAmount > 0.002 && d < 0.06) {
    // Physically extrude 3D glossy liquid rivulets & teardrop beads outward along the mug sides!
    vec2 sp = evalSpillOnMug(w, m);
    d -= sp.x * 0.024;
  }
  return d;
}

vec3 calcMugNormal(vec3 w) {
  const float e = 0.0022;
  return normalize(vec3(
    mapMug(w + vec3(e, 0.0, 0.0)) - mapMug(w - vec3(e, 0.0, 0.0)),
    mapMug(w + vec3(0.0, e, 0.0)) - mapMug(w - vec3(0.0, e, 0.0)),
    mapMug(w + vec3(0.0, 0.0, e)) - mapMug(w - vec3(0.0, 0.0, e))
  ));
}

// ==================== 3D STAINLESS-STEEL BARISTA PITCHER SDF ====================
// Faces the mug from the BOTTOM (-Y -> +Y): V-spout points +Y into the mug, strap handle sits at -Y!
vec3 worldToPitcher(vec3 w) {
  vec3 d = w - uSpoutWorld;
  float c = cos(uPitcherTilt);
  float s = sin(uPitcherTilt);
  // Inverse of forward tilt toward +Y (-uPitcherTilt around +X -> rotate +uPitcherTilt around +X)
  vec3 r = vec3(d.x, d.y * c - d.z * s, d.y * s + d.z * c);
  return r + SPOUT_LOCAL;
}

float pitcherOuterR(vec3 p) {
  float t = clamp(p.z / PITCHER_H, 0.0, 1.0);
  // Sleek 12oz barista jug: flared base (0.45) tapering gracefully to pouring mouth (0.35)
  float coneR = mix(0.45, 0.35, pow(t, 0.85));
  coneR += 0.012 * exp(-t * 14.0);
  // Sculpted V-spout pinching smoothly out along +Y toward the mug!
  float r = max(length(p.xy), 1e-4);
  float spoutAlign = clamp(p.y / r, 0.0, 1.0);
  float spoutExt = 0.19 * pow(spoutAlign, 5.2) * smoothstep(0.32, 1.0, t);
  return coneR + spoutExt;
}

float sdPitcherLocal(vec3 p) {
  float r = length(p.xy);
  float zClamped = clamp(p.z, 0.028, PITCHER_H - P_WALL);
  float rMid = pitcherOuterR(vec3(p.xy, zClamped)) - P_WALL;
  float dWall = (length(vec2(r - rMid, p.z - zClamped)) - P_WALL) * 0.82;
  float dBottom = length(vec2(max(r - 0.43, 0.0), p.z - 0.024)) - 0.024;
  float dBody = min(dWall, dBottom);

  // Welded vertical stainless-steel strap handle on the -Y side (pointing back toward barista!)
  vec2 qh = vec2((p.y + 0.38) / 0.37, (p.z - 0.65) / 0.41);
  float dHLoop = abs(length(qh) - 1.0) * 0.35;
  vec2 strapD = abs(vec2(dHLoop, p.x)) - vec2(0.015, 0.056);
  float dHandle = length(max(strapD, 0.0)) + min(max(strapD.x, strapD.y), 0.0) - 0.010;
  dHandle = max(dHandle, pitcherOuterR(vec3(p.xy, clamp(p.z, 0.0, PITCHER_H))) - 0.02 + p.y);

  return smin(dBody, dHandle, 0.022);
}

float mapPitcher(vec3 w) {
  return sdPitcherLocal(worldToPitcher(w));
}

vec3 calcPitcherNormal(vec3 w) {
  const float e = 0.0020;
  return normalize(vec3(
    mapPitcher(w + vec3(e, 0.0, 0.0)) - mapPitcher(w - vec3(e, 0.0, 0.0)),
    mapPitcher(w + vec3(0.0, e, 0.0)) - mapPitcher(w - vec3(0.0, e, 0.0)),
    mapPitcher(w + vec3(0.0, 0.0, e)) - mapPitcher(w - vec3(0.0, 0.0, e))
  ));
}

// ==================== 3D PARABOLIC MILK STREAM SDF ====================
float sdCapsule(vec3 p, vec3 a, vec3 b, float ra, float rb) {
  vec3 pa = p - a;
  vec3 ba = b - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);
  return length(pa - ba * h) - mix(ra, rb, h);
}

vec3 evalStreamBezier(float t) {
  vec3 p0 = uSpoutWorld;
  vec3 p2 = uPourWorld;
  vec3 p1 = vec3(mix(p0.x, p2.x, 0.62), mix(p0.y, p2.y, 0.62), p0.z + 0.02);
  float mt = 1.0 - t;
  return mt * mt * p0 + 2.0 * mt * t * p1 + t * t * p2;
}

float mapStream(vec3 w) {
  // Stream thickness reflects BOTH height (low cushion vs high thin thread) AND flow rate (trickle vs heavy pour)!
  float lowMix = 1.0 - smoothstep(0.12, 0.65, uPourHeight);
  float rTop = mix(0.0038, mix(0.033, 0.051, lowMix), uStreamWidth);
  if (uTipView) rTop *= 0.63;
  float rBot = rTop * mix(0.63, 0.98, lowMix);
  vec3 prev = evalStreamBezier(0.0);
  float d = 1e5;
  for (int i = 1; i <= 5; i++) {
    float t0 = float(i - 1) * 0.2;
    float t1 = float(i) * 0.2;
    vec3 curr = evalStreamBezier(t1);
    d = min(d, sdCapsule(w, prev, curr, mix(rTop, rBot, t0), mix(rTop, rBot, t1)));
    prev = curr;
  }
  return d;
}

vec3 calcStreamNormal(vec3 w) {
  const float e = 0.0020;
  return normalize(vec3(
    mapStream(w + vec3(e, 0.0, 0.0)) - mapStream(w - vec3(e, 0.0, 0.0)),
    mapStream(w + vec3(0.0, e, 0.0)) - mapStream(w - vec3(0.0, e, 0.0)),
    mapStream(w + vec3(0.0, 0.0, e)) - mapStream(w - vec3(0.0, 0.0, e))
  ));
}

vec2 intersectSphere(vec3 ro, vec3 rd, vec3 center, float rad) {
  vec3 oc = ro - center;
  float b = dot(oc, rd);
  float c = dot(oc, oc) - rad * rad;
  float h = b * b - c;
  if (h < 0.0) return vec2(-1.0);
  h = sqrt(h);
  return vec2(-b - h, -b + h);
}

void main() {
  float minDim = max(1.0, min(uResolution.x, uResolution.y));
  vec2 ndc = (vUv * 2.0 - 1.0) * (uResolution / minDim);
  vec3 ro = uCamPos;
  vec3 rd = normalize(uCamFwd * uFovScale + uCamRight * ndc.x + uCamUp * ndc.y);

  vec3 lightDir = normalize(vec3(-0.46, 0.44, 0.77));
  vec3 fillDir = normalize(vec3(0.55, -0.45, 0.65));

  vec3 bgCol = vec3(0.72,0.86,0.79);
  vec3 pTable = ro + rd * (ro.z / max(-rd.z,0.0005));
  vec3 tableColor = cafeTable(pTable.xy);
  if (rd.z < -0.0005) {
    bgCol = mix(bgCol,tableColor,smoothstep(0.02,0.19,-rd.z));

    // Mug shadow on the mat
    float dShMug = mapMug(vec3(pTable.xy + lightDir.xy * 0.28, 0.28));
    float dShMugTop = mapMug(vec3(pTable.xy + lightDir.xy * 0.55, 0.56));
    float dContact = mapMug(vec3(pTable.xy, 0.07));
    float mugShadow = max(
      smoothstep(0.52, -0.14, min(dShMug, dShMugTop)) * 0.36,
      smoothstep(0.26, -0.04, dContact) * 0.52
    );

    // Soft floating pitcher shadow projected along lightDir onto the mat
    vec3 pShadowSample = pTable + lightDir * max(0.35, uSpoutWorld.z * 0.75);
    float dShPitcher = mapPitcher(pShadowSample);
    float pitcherShadow = smoothstep(0.75, -0.12, dShPitcher) * (0.30 - 0.10 * uPourHeight);

    bgCol *= (1.0 - clamp(max(mugShadow, pitcherShadow), 0.0, 0.62));

    // Multi-lobed glossy latte puddle carrying ACTUAL spilled latte artwork onto the mat
    if (uSpillAmount > 0.25) {
      float poolT = clamp((uSpillAmount - 0.30) * 1.15, 0.0, 1.0);
      if (poolT > 0.005) {
        vec2 sp = pTable.xy;
        float ang = atan(sp.y, sp.x);
        float sideLobes =
            0.22 * exp(-pow(atan(sin(ang + 2.82), cos(ang + 2.82)) * 2.4, 2.0))
          + 0.34 * exp(-pow(atan(sin(ang + 2.22), cos(ang + 2.22)) * 2.1, 2.0))
          + 0.26 * exp(-pow(atan(sin(ang + 1.66), cos(ang + 1.66)) * 2.3, 2.0))
          + 0.32 * exp(-pow(atan(sin(ang + 1.08), cos(ang + 1.08)) * 2.1, 2.0))
          + 0.24 * exp(-pow(atan(sin(ang + 0.48), cos(ang + 0.48)) * 2.4, 2.0))
          + 0.16 * exp(-pow(atan(sin(ang - 3.04), cos(ang - 3.04)) * 2.5, 2.0));
        float wave = sin(ang * 5.0 + 0.6) * 0.035 + noise2d(sp * 3.8) * 0.08;
        float spillR = 0.54 + poolT * (0.34 + sideLobes * 1.15 + wave);
        float dSpill = length(sp) - spillR;
        if (dSpill < 0.09) {
          // Darkened ring around puddle edge
          float wetWood = smoothstep(0.08, -0.01, dSpill);
          bgCol *= (1.0 - wetWood * 0.26 * poolT);

          float mask = smoothstep(0.025, -0.018, dSpill);
          // Sample actual spilled artwork from uDye radially stretched into the table puddle!
          vec3 mTab = worldToMug(pTable);
          vec2 mDir = mTab.xy / max(length(mTab.xy), 1e-4);
          float swirl = noise2d(sp * 4.5 + vec2(noise2d(sp * 2.8) * 1.6));
          // Outer edge of puddle holds the first-spilled crema; closer to the mug pulls in actual white foam art!
          float radialFrac = clamp((length(sp) - 0.50) / max(spillR - 0.48, 0.15), 0.0, 1.0);
          float sampleR = uSimCupRadius * clamp(0.45 + radialFrac * 0.50 + (swirl - 0.5) * 0.18, 0.08, 0.96);
          vec4 spilledState = texture(uDye, 0.5 + mDir * sampleR);
          vec3 artPoolCol = latteColorFromState(spilledState);

          // Blend slightly deeper espresso tone at the very thin wet puddle perimeter
          vec3 rimDark = vec3(0.32, 0.16, 0.07);
          vec3 spillCol = mix(rimDark, artPoolCol, smoothstep(0.0, -0.14, dSpill) * 0.82 + 0.18);

          // Glossy wet meniscus specular ring around outer edge of puddle
          float edgeMeniscus = exp(-pow((dSpill + 0.024) / 0.018, 2.0));
          float lightAlign = clamp(dot(normalize(sp + 1e-4), -lightDir.xy) * 0.5 + 0.5, 0.0, 1.0);
          spillCol += vec3(1.0, 0.97, 0.90) * (edgeMeniscus * 0.46 * (0.4 + 0.6 * lightAlign) + 0.07 * swirl);
          bgCol = mix(bgCol, spillCol, mask * clamp(poolT * 1.6, 0.0, 0.96));
        }
      }
    }
  }

  // 2. Raymarch 3D Ceramic Mug + Handle
  float tMug = 1e5;
  vec2 mugBounds = intersectSphere(ro, rd, vec3(0.0, -0.05, 0.46), 1.58);
  if (mugBounds.y > 0.0) {
    float t = max(0.1, mugBounds.x);
    for (int i = 0; i < 44; i++) {
      float d = mapMug(ro + rd * t);
      if (d < 0.0018) { tMug = t; break; }
      t += d * 0.84;
      if (t > mugBounds.y) break;
    }
  }

  // 3. Analytical Coffee Surface inside Mug (z = uLiquidZ)
  float tLiq = 1e5;
  vec3 pLiqW = vec3(0.0);
  vec3 pLiqM = vec3(0.0);
  if (rd.z < -0.001) {
    float tPlane = (uLiquidZ - ro.z) / rd.z;
    if (tPlane > 0.1) {
      vec3 candW = ro + rd * tPlane;
      vec3 candM = worldToMug(candW);
      float innerR = bowlOuterR(clamp(candM.z, 0.05, MUG_H)) - WALL_HALF * 1.15;
      if (candM.z > 0.04 && candM.z < MUG_H + 0.035 && length(candM.xy) < innerR) {
        tLiq = tPlane;
        pLiqW = candW;
        pLiqM = candM;
      }
    }
  }

  // 4. Raymarch 3D Brushed Stainless-Steel Barista Pitcher + Handle (facing mug from bottom -Y -> +Y)
  float tPitcher = 1e5;
  float cp = cos(uPitcherTilt);
  float sp = sin(uPitcherTilt);
  // Center of jug in pitcher-local is (0, 0, 0.60) -> relative to SPOUT_LOCAL (0, 0.54, 1.17) is (0, -0.54, -0.57)
  vec3 pitcherCenterW = uSpoutWorld + vec3(0.0, -0.54 * cp - 0.57 * sp, 0.54 * sp - 0.57 * cp);
  vec2 pBounds = intersectSphere(ro, rd, pitcherCenterW, 1.28);
  if (!uTipView && pBounds.y > 0.0) {
    float t = max(0.1, pBounds.x);
    for (int i = 0; i < 48; i++) {
      float d = mapPitcher(ro + rd * t);
      if (d < 0.0016) { tPitcher = t; break; }
      t += d * 0.82;
      if (t > pBounds.y) break;
    }
  }

  // 5. Analytical 3D Gravity-Leveled Steamed Milk INSIDE the Pitcher (z = uPitcherMilkZ)
  float tPMilk = 1e5;
  vec3 pMilkW = vec3(0.0);
  vec3 pMilkP = vec3(0.0);
  if (!uTipView && rd.z < -0.001) {
    float tPlane = (uPitcherMilkZ - ro.z) / rd.z;
    if (tPlane > 0.1) {
      vec3 candW = ro + rd * tPlane;
      vec3 candP = worldToPitcher(candW);
      float innerR = pitcherOuterR(candP) - P_WALL * 1.35;
      if (candP.z > 0.05 && candP.z < PITCHER_H - 0.004 && length(candP.xy) < innerR) {
        tPMilk = tPlane;
        pMilkW = candW;
        pMilkP = candP;
      }
    }
  }

  // 6. Raymarch 3D Parabolic Glossy Milk Stream (only when pouring!)
  float tStream = 1e5;
  if (uPourFlow > 0.015) {
    vec3 midS = 0.5 * (uSpoutWorld + uPourWorld);
    float radS = length(uSpoutWorld - uPourWorld) * 0.58 + 0.14;
    vec2 sBounds = intersectSphere(ro, rd, midS, radS);
    if (sBounds.y > 0.0) {
      float t = max(uTipView ? 0.025 : 0.1, sBounds.x);
      for (int i = 0; i < 28; i++) {
        float d = mapStream(ro + rd * t);
        if (d < 0.0018) { tStream = t; break; }
        t += d * 0.9;
        if (t > sBounds.y) break;
      }
    }
  }

  // 7. Find Closest Hit Across the Entire Unified 3D World!
  // Material IDs: 0=Table, 1=Mug, 2=Coffee, 3=Pitcher Steel, 4=Milk in Pitcher, 5=Milk Stream
  float tBest = 1e4;
  int hitMat = 0;
  if (tMug < tBest) { tBest = tMug; hitMat = 1; }
  if (tLiq < tBest) { tBest = tLiq; hitMat = 2; }
  if (tPitcher < tBest) { tBest = tPitcher; hitMat = 3; }
  if (tPMilk < tBest) { tBest = tPMilk; hitMat = 4; }
  if (tStream < tBest) { tBest = tStream; hitMat = 5; }

  if (uHasShop) {
    vec3 eye = barSpace(ro);
    vec3 ray = barSpace(rd);
    float limit = rd.z < -0.0005 ? min(tBest,-ro.z/rd.z) : tBest;
    if (ray.y > 0.0001) {
      float wall = (WALL_Y-eye.y)/ray.y;
      if (wall > 0.0 && wall < limit) {
        vec3 w = eye+wall*ray;
        bgCol = cafeWall(w.xz,ray);
        limit = wall;
        hitMat = 0;
      }
    }
    eye -= BAG_BASE;
    vec2 bounds = intersectSphere(eye,ray,vec3(0.0,0.0,0.92),1.2);
    float t = max(0.0,bounds.x);
    limit = min(limit,bounds.y);
    for (int i=0;i<48;i++) {
      if (t>=limit) break;
      vec3 point = eye+t*ray;
      float d = pouch(point);
      if (d<0.0015) {
        bgCol = pouchColor(point,ray);
        hitMat = 0;
        break;
      }
      t += 0.68*d;
    }
  }
  vec3 finalCol = bgCol;
  vec3 viewDir = -rd;

  if (hitMat == 2) {
    // ===== COFFEE & MICROFOAM SURFACE =====
    // When overflowing, gently stretch the coffee surface outward toward the rim so your actual
    // latte artwork visibly flows right up to and over the overflowing ceramic lip!
    float rSlice = RIM_INNER_R * 0.96;
    float overflowExpand = 1.0 - 0.16 * clamp(uSpillAmount, 0.0, 1.0);
    vec2 simUv = 0.5 + (pLiqM.xy / rSlice) * uSimCupRadius * overflowExpand;

    vec4 s = texture(uDye, simUv);
    float foam = s.r;
    float crema = s.g;
    float milkBase = s.b;
    float thickness = s.a;

    vec4 sL = texture(uDye, simUv - vec2(uDyeTexelSize.x, 0.0));
    vec4 sR = texture(uDye, simUv + vec2(uDyeTexelSize.x, 0.0));
    vec4 sB = texture(uDye, simUv - vec2(0.0, uDyeTexelSize.y));
    vec4 sT = texture(uDye, simUv + vec2(0.0, uDyeTexelSize.y));

    float hL = sL.r * 0.50 + sL.a * 0.50;
    float hR = sR.r * 0.50 + sR.a * 0.50;
    float hB = sB.r * 0.50 + sB.a * 0.50;
    float hT = sT.r * 0.50 + sT.a * 0.50;

    vec2 localGrad = vec2((hL - hR) * 3.4, (hB - hT) * 3.4);
    if (uPourFlow > 0.02) {
      vec2 dp = simUv - uPourUv;
      float distP = length(dp);
      float env = exp(-distP * 18.0) * uPourFlow * 0.22;
      float wave = cos(distP * 135.0 - uTime * 22.0) * env;
      localGrad += (dp / max(distP, 1e-4)) * wave;
    }

    float ca = cos(uCupAngle);
    float sa = sin(uCupAngle);
    vec2 worldGrad = vec2(localGrad.x * ca + localGrad.y * sa, -localGrad.x * sa + localGrad.y * ca);

    float innerR = bowlOuterR(clamp(pLiqM.z, 0.05, MUG_H)) - WALL_HALF * 1.92;
    float normR = clamp(length(pLiqM.xy) / max(innerR, 0.1), 0.0, 1.0);
    vec2 wallDirLocal = pLiqM.xy / max(length(pLiqM.xy), 1e-4);
    vec2 wallDirWorld = vec2(wallDirLocal.x * ca + wallDirLocal.y * sa, -wallDirLocal.x * sa + wallDirLocal.y * ca);
    vec2 meniscusGrad = wallDirWorld * pow(normR, 9.0) * 0.24;

    vec3 surfNormal = normalize(vec3(worldGrad - meniscusGrad, 1.0));

    vec3 darkRoast   = vec3(0.30, 0.14, 0.045);
    vec3 richCrema   = vec3(0.68, 0.37, 0.12);
    vec3 goldenLatte = vec3(0.84, 0.54, 0.21);
    vec3 warmCream   = vec3(0.96, 0.91, 0.83);
    vec3 pureMicro   = vec3(0.995, 0.982, 0.955);

    vec3 espressoCol = mix(darkRoast, richCrema, clamp(crema, 0.0, 1.0));
    vec3 canvasCol = mix(espressoCol, goldenLatte, clamp(milkBase * 0.92, 0.0, 0.85));
    float microBubble = (hash(floor(simUv * 580.0)) - 0.5) * 0.018 * (1.0 - foam * 0.75);
    canvasCol += microBubble;

    // Taut, razor-crisp microfoam edge so compressed concentric tulip wing ribbons stay vivid & legible!
    float foamCurve = smoothstep(0.18, 0.665, foam);
    // Subtle rich amber-roast crema border tucked around white microfoam
    float cremaBorder = smoothstep(0.02, 0.16, foam) * (1.0 - smoothstep(0.16, 0.42, foam));
    canvasCol = mix(canvasCol, darkRoast * 1.15 + richCrema * 0.35, cremaBorder * 0.28);

    vec3 foamCol = mix(warmCream, pureMicro, smoothstep(0.22, 0.68, foam * 0.78 + thickness * 0.28));
    vec3 liquidCol = mix(canvasCol, foamCol, foamCurve);

    float ndl = max(dot(surfNormal, lightDir), 0.0);
    vec3 halfVec = normalize(lightDir + viewDir);
    float shininess = mix(64.0, 28.0, foamCurve);
    float specStrength = mix(0.28, 0.14, foamCurve);
    float spec = pow(max(dot(surfNormal, halfVec), 0.0), shininess) * specStrength;

    // Subtle real 3D cast shadow of the pitcher / stream onto the coffee surface
    float dPShadow = mapPitcher(pLiqW + lightDir * max(0.22, (uSpoutWorld.z - pLiqW.z) * 0.9));
    float pCoffeeSh = 1.0 - smoothstep(0.45, -0.05, dPShadow) * 0.22;

    float wallAbove = max(0.0, MUG_H - pLiqM.z);
    float wallShadow = 1.0 - clamp(wallAbove * 0.55, 0.0, 0.38) * smoothstep(0.55, 1.0, normR);
    float rimCrease = 1.0 - 0.16 * smoothstep(0.90, 1.0, normR);

    finalCol = liquidCol * (0.76 + 0.28 * ndl) * wallShadow * rimCrease * pCoffeeSh
             + vec3(1.0, 0.97, 0.92) * spec
             + vec3(0.96, 0.90, 0.82) * smoothstep(0.96, 0.998, normR) * 0.09;

  } else if (hitMat == 1) {
    // ===== 3D STONEWARE CERAMIC MUG =====
    vec3 hitW = ro + rd * tMug;
    vec3 hitM = worldToMug(hitW);
    vec3 nW = calcMugNormal(hitW);

    float rM = length(hitM.xy);
    float outerR = bowlOuterR(clamp(hitM.z, 0.0, MUG_H));
    bool isInnerWall = (rM < outerR - WALL_HALF * 1.15) && (hitM.z < MUG_H - 0.035);

    // Glazed ceramic with the storefront's enamel color and a cream lip.
    float lighting = dot(nW,lightDir);
    float facing = max(dot(nW,viewDir),0.0);
    float band = smoothstep(0.02,0.07,lighting);
    vec3 glaze = mix(uShopColor*0.74,uShopColor,band);
    glaze = mix(glaze,PAPER,0.19*smoothstep(0.70,0.76,lighting));
    float stripe = 1.0-smoothstep(0.012,0.018,abs(hitM.z-0.70));
    glaze = mix(glaze,PAPER,stripe*0.83);
    vec3 inside = mix(vec3(0.85,0.66,0.49),PAPER,0.38+0.6*band);
    inside *= 1.0-0.15*exp(-max(0.0,hitW.z-uLiquidZ)*11.0);
    // A colored glaze just below the lip also identifies the café in tip view.
    float trim = 1.0-smoothstep(0.014,0.02,abs(hitM.z-(MUG_H-0.10)));
    inside = mix(inside,uShopColor,trim*0.9);
    if (uGothic) inside = mix(vec3(0.17,0.13,0.19),vec3(0.31,0.26,0.35),band);
    vec3 mugShade = isInnerWall ? inside : glaze;
    mugShade = mix(mugShade,PAPER,smoothstep(MUG_H-0.047,MUG_H-0.034,hitM.z));
    float shine = smoothstep(0.985,0.995,dot(nW,normalize(lightDir+viewDir)));
    mugShade = mix(mugShade,vec3(1.0),shine*0.68);
    mugShade = mix(INK,mugShade,smoothstep(0.14,0.22,facing));
    vec2 spillInfo = evalSpillOnMug(hitW, hitM);
    float spillCov = smoothstep(0.08,0.34,spillInfo.x);
    float ndl = max(lighting,0.0);
    float fill = max(dot(nW,fillDir),0.0);
    vec3 halfVec = normalize(lightDir + viewDir);

    if (spillCov > 0.005) {
      // Sample the ACTUAL latte artwork (uDye) flowing over the rim and streaking down the sides!
      // Leading tip carries outer crema; liquid behind it pulls in the actual white microfoam art!
      float zNorm = clamp(hitM.z / MUG_H, 0.0, 1.0);
      vec2 mDir = hitM.xy / max(length(hitM.xy), 1e-4);
      float dropTravel = (1.0 - zNorm);
      // Sample radial line from rim (0.95) back into the artwork (0.38) as overflow progresses
      float artRadius = uSimCupRadius * clamp(0.95 - (uSpillAmount * 0.52 - dropTravel * 0.42), 0.25, 0.97);
      // Slight organic marbling streak as the artwork cascades down the curved porcelain
      float streakWarp = (noise2d(vec2(atan(hitM.y, hitM.x) * 6.0, zNorm * 9.0)) - 0.5) * 0.07;
      vec4 artSample = texture(uDye, 0.5 + mDir * clamp(artRadius + streakWarp, 0.08, 0.97 * uSimCupRadius));
      vec3 dripCol = latteColorFromState(artSample);

      // Wet liquid is much glossier than stoneware porcelain!
      float wetSpec = pow(max(dot(nW, halfVec), 0.0), 96.0) * 0.85;
      float wetRim = pow(1.0 - max(dot(nW, viewDir), 0.0), 3.0) * 0.26;
      vec3 liquidShade = dripCol * (0.58 + 0.52 * ndl + 0.16 * fill) + vec3(1.0, 0.98, 0.94) * (wetSpec + wetRim);

      // Crisp tiny contact darkening right along the border where liquid clings to porcelain
      float edgeRing = smoothstep(0.04, 0.20, spillInfo.x) * (1.0 - spillCov);
      mugShade *= (1.0 - edgeRing * 0.26);
      finalCol = mix(mugShade, liquidShade, spillCov);
    } else {
      finalCol = mugShade;
    }

  } else if (hitMat == 3) {
    // Enamel pitcher, cel-shaded with a polished lip and reflected window.
    vec3 hitW = ro + rd * tPitcher;
    vec3 hitP = worldToPitcher(hitW);
    vec3 nW = calcPitcherNormal(hitW);
    float facing = max(dot(nW,viewDir),0.0);
    float light = dot(nW,lightDir);
    bool innerWall = length(hitP.xy) < pitcherOuterR(hitP)-P_WALL*1.15;
    vec3 enamel = mix(vec3(0.10,0.31,0.32),vec3(0.16,0.55,0.52),smoothstep(-0.42,-0.38,light));
    enamel = mix(enamel,vec3(0.42,0.79,0.69),smoothstep(0.42,0.46,light));
    if (length(uPitcherColor) > 0.0) {
      enamel = uPitcherColor * (0.58 + 0.55*enamel.g);
      enamel = mix(enamel,PAPER,0.17*smoothstep(0.42,0.46,light));
      if (hitP.z > 0.18 && hitP.z < 0.24) enamel = uShopColor;
    }
    if (uGothic) enamel = vec3(0.08,0.07,0.1) + enamel*0.26;
    if (uRetro && hitP.z > 0.22 && hitP.z < 0.49) {
      enamel = hitP.z < 0.31 ? vec3(137,38,23)/255.0 : hitP.z < 0.40 ? vec3(211,79,52)/255.0 : vec3(219,135,22)/255.0;
    }
    if (innerWall) enamel *= 0.62;
    float reflection = 1.0-smoothstep(0.044,0.063,abs(facing-0.78));
    enamel = mix(enamel,PAPER,0.33*reflection*smoothstep(-0.6,0.2,light));
    enamel = mix(enamel,PAPER,smoothstep(PITCHER_H-0.035,PITCHER_H-0.026,hitP.z));
    finalCol = mix(INK,enamel,smoothstep(0.14,0.21,facing));

  } else if (hitMat == 4) {
    // ===== 3D GRAVITY-LEVELED STEAMED MILK INSIDE THE PITCHER =====
    vec3 hitP = pMilkP;
    float outerP = pitcherOuterR(hitP);
    float normR = clamp(length(hitP.xy) / max(outerP - P_WALL, 0.1), 0.0, 1.0);

    // Subtle silky microfoam ripple + meniscus curve up against the stainless-steel walls
    float swirl = noise2d(hitP.xy * 6.5 + vec2(uTime * 0.25, 0.0)) * 0.04;
    vec2 menDir = hitP.xy / max(length(hitP.xy), 1e-4);
    vec3 milkNormal = normalize(vec3(
      -menDir.x * pow(normR, 6.0) * 0.28 + swirl,
      -menDir.y * pow(normR, 6.0) * 0.28,
      1.0
    ));

    float ndl = max(dot(milkNormal, lightDir), 0.0);
    vec3 halfVec = normalize(lightDir + viewDir);
    // Wet glossy microfoam sheen (like real wet paint!)
    float wetSpec = pow(max(dot(milkNormal, halfVec), 0.0), 42.0) * 0.36;
    float broadSheen = pow(max(dot(milkNormal, halfVec), 0.0), 10.0) * 0.12;

    // Creamy ivory microfoam darkened gently by the tall steel walls around it
    float wallAbove = max(0.0, PITCHER_H - hitP.z);
    float cavityAo = 1.0 - clamp(wallAbove * 0.28, 0.0, 0.26) * smoothstep(0.35, 1.0, normR);
    float wallEdgeShadow = 1.0 - 0.18 * smoothstep(0.84, 1.0, normR);

    vec3 milkBaseCol = mix(vec3(0.94, 0.90, 0.83), vec3(0.995, 0.98, 0.95), 0.55 + 0.45 * ndl);
    finalCol = milkBaseCol * cavityAo * wallEdgeShadow + vec3(1.0, 0.99, 0.97) * (wetSpec + broadSheen);

  } else if (hitMat == 5) {
    // ===== 3D PARABOLIC GLOSSY MILK STREAM =====
    vec3 hitW = ro + rd * tStream;
    vec3 nW = calcStreamNormal(hitW);
    float ndl = max(dot(nW, lightDir), 0.0);
    float fill = max(dot(nW, fillDir), 0.0);
    vec3 halfVec = normalize(lightDir + viewDir);
    float wetSpec = pow(max(dot(nW, halfVec), 0.0), 64.0) * 0.55;
    float rimWrap = pow(1.0 - max(dot(nW, viewDir), 0.0), 2.5) * 0.18;

    // Subsurface warm creamy translucency
    vec3 streamCol = mix(vec3(0.91, 0.85, 0.77), vec3(0.995, 0.982, 0.955), 0.48 + 0.42 * ndl + 0.18 * fill);
    finalCol = streamCol + vec3(1.0, 0.99, 0.97) * (wetSpec + rimWrap);
  }

  fragColor = vec4(finalCol, 1.0);
}
`;

// 13. Simple readback shader for scoring & preview thumbnail
const READBACK_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uDye;
uniform float uSimCupRadius;
void main() {
  // Flip Y so row 0 of readPixels corresponds cleanly to top of cup (or standard mapping)
  vec2 simUv = 0.5 + (vUv - 0.5) * (2.0 * uSimCupRadius);
  fragColor = texture(uDye, simUv);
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
    // Ultra-crisp 1024x1024 microfoam grid on desktop so packed 12-leaf rosettas & butterfly antennae stay razor sharp!
    const isDesktop = typeof window !== 'undefined' && Math.min(window.innerWidth, window.innerHeight) >= 540;
    this.dyeRes = isDesktop ? 1024 : 512;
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
    this.counterTextures = Array.from({length:4}, () => gl.createTexture());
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
    this._initBuffers();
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
    this.progs = {
      initEspresso: createProgram(gl, FULLSCREEN_VERT, INIT_ESPRESSO_FRAG),
      splatVel: createProgram(gl, FULLSCREEN_VERT, SPLAT_VEL_FRAG),
      splatDye: createProgram(gl, FULLSCREEN_VERT, SPLAT_DYE_FRAG),
      curl: createProgram(gl, FULLSCREEN_VERT, CURL_FRAG),
      vorticity: createProgram(gl, FULLSCREEN_VERT, VORTICITY_FRAG),
      divergence: createProgram(gl, FULLSCREEN_VERT, DIVERGENCE_FRAG),
      pressure: createProgram(gl, FULLSCREEN_VERT, PRESSURE_FRAG),
      gradSub: createProgram(gl, FULLSCREEN_VERT, GRADIENT_SUB_FRAG),
      viscosity: createProgram(gl, FULLSCREEN_VERT, VISCOSITY_FRAG),
      advect: createProgram(gl, FULLSCREEN_VERT, ADVECT_FRAG),
      maccormack: createProgram(gl, FULLSCREEN_VERT, MACCORMACK_FRAG),
      display: createProgram(gl, FULLSCREEN_VERT, DISPLAY_FRAG),
      surface: createProgram(gl, FULLSCREEN_VERT, SURFACE_FRAG),
      readback: createProgram(gl, FULLSCREEN_VERT, READBACK_FRAG),
    };
  }

  _initBuffers() {
    const gl = this.gl;
    const sim = this.simRes;
    const dye = this.dyeRes;

    // RGBA16F is universally supported & linearly filterable in WebGL2
    const fmt = gl.RGBA16F;
    const baseFmt = gl.RGBA;
    const type = gl.HALF_FLOAT;

    this.velocity = createDoubleFBO(gl, sim, sim, fmt, baseFmt, type, gl.LINEAR);
    this.pressure = createDoubleFBO(gl, sim, sim, fmt, baseFmt, type, gl.NEAREST);
    this.divergence = createFBO(gl, sim, sim, fmt, baseFmt, type, gl.NEAREST);
    this.surface = createFBO(gl, sim, sim, fmt, baseFmt, type, gl.LINEAR);
    this.curl = createFBO(gl, sim, sim, fmt, baseFmt, type, gl.NEAREST);

    this.dye = createDoubleFBO(gl, dye, dye, fmt, baseFmt, type, gl.LINEAR);
    this.dyeTemp1 = createFBO(gl, dye, dye, fmt, baseFmt, type, gl.LINEAR);
    this.dyeTemp2 = createFBO(gl, dye, dye, fmt, baseFmt, type, gl.LINEAR);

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

  /**
   * Compute float factor [0..1] from spout height [0..1] (0=0.5" close, 1=6.0" high).
   * Real-life rule: you have to get within ~2 inches before microfoam stays above the coffee!
   * Automatic cup tilt brings the near surface slightly closer early in the pour.
   */
  computeFloatFactor(height, flowRate, fillLevel) {
    const cutoff = this.physics.floatHeightCutoff; // ~0.29 norm ≈ 2.1 inches
    // Tight realistic transition around the ~2 inch mark (~1.4" full float -> ~2.7" full dive)
    const lowEdge = Math.max(0.05, cutoff - 0.11);
    const highEdge = Math.min(0.95, cutoff + 0.11);
    const t = Math.max(0, Math.min(1, (height - lowEdge) / Math.max(highEdge - lowEdge, 0.01)));
    const smooth = t * t * (3 - 2 * t);
    const flowBoost = 0.80 + 0.20 * Math.min(1, flowRate * 1.3);
    return Math.max(0, Math.min(1, (1 - smooth) * flowBoost));
  }

  addedFill(dt, pour) {
    if (!pour.active) return 0;
    const float = this.computeFloatFactor(pour.height, pour.flow, pour.fillLevel);
    const area = 0.16 + 0.84 * Math.pow(pour.flow, 1.75);
    return pour.flow * this.physics.fillSpeed * (0.55 + 0.45 * float) * area * dt;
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

    // Adaptive 1..4 substeps when pouring & moving quickly so tight Rosetta wiggles & fast curves stay silky
    const moveDist = pour.active
      ? Math.hypot(pour.cx - pour.prevCx, pour.cy - pour.prevCy)
      : 0;
    const substeps = pour.active ? Math.min(4, Math.max(1, Math.ceil(moveDist / 0.015))) : 1;
    const subDt = clampedDt / substeps;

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
      ? this.computeFloatFactor(pour.height, pour.flow, pour.fillLevel)
      : 0;
    const diveFactor = 1.0 - floatFactor;
    const headU = pour.headingX;
    const headV = -pour.headingY;
    const moveU = pour.vx * cupR;
    const moveV = -pour.vy * cupR;
    const moveSpeed = Math.hypot(moveU, moveV);
    const forwardPush = Math.max(0, moveU * headU + moveV * headV);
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
      const cutVsWiggleScale = 0.32 * floatFactor * (1 - sheet) + 0.54 * flowCutScale * diveFactor;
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

      // LOW POUR (< 2"): Non-linear volumetric bloom (∝ flow^1.75 * lateStiffness)!
      // When rapidly wiggling sideways (Rosetta), slightly moderate radial expansion so ribs stay crisp & veined!
      // HIGH POUR (> 2.5"): Strong wide stationary hydrodynamic sink (-sink) visibly shrinks white blobs;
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
      gl.uniform1i(pPress.uniforms.uDivergence, this.divergence.attach(1));
      gl.uniform2f(pPress.uniforms.uTexelSize, this.velocity.texelSizeX, this.velocity.texelSizeY);
      gl.uniform1f(pPress.uniforms.uCupRadius, cupR);
      const iterations = 32;
      for (let i = 0; i < iterations; i++) {
        gl.uniform1i(pPress.uniforms.uPressure, this.pressure.read.attach(0));
        this._blit(this.pressure.write);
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
    const offset = phy.pourRadius * (1.55 * sheet + 2.1 * push);
    const sourceU = simU - headU * offset;
    const sourceV = simV - headV * offset;
    const core = phy.pourRadius * 1.12;
    const flux = (sheet * 0.0208 + push * 0.008) * flowPush * floatFactor * phy.expansionPush * lateExpandScale;
    const curl = sheet * Math.min(1, Math.max(0, (pour.flow - 0.68) / 0.11));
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
      this._blit(this.dyeTemp1);

      // Backward step: phiHat2 = advect(phiHat, -dt)
      gl.uniform1i(pAdv.uniforms.uSource, this.dyeTemp1.attach(1));
      gl.uniform1f(pAdv.uniforms.uDt, -dt);
      this._blit(this.dyeTemp2);

      // Flux-limited error correction
      const pMac = this.progs.maccormack;
      gl.useProgram(pMac.program);
      gl.uniform1i(pMac.uniforms.uVelocity, transport.attach(0));
      gl.uniform1i(pMac.uniforms.uPhiN, this.dye.read.attach(1));
      gl.uniform1i(pMac.uniforms.uPhiHat, this.dyeTemp1.attach(2));
      gl.uniform1i(pMac.uniforms.uPhiHat2, this.dyeTemp2.attach(3));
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
      const stretch = 0.02 * sheet + 0.22 * curl * curl;
      const trickle = 0.65 * Math.max(0, 1 - pour.flow / 0.55);
      const flowR = (0.38 + 0.50 * Math.pow(pour.flow, 0.76)) * (1 - stretch + trickle);
      const speedThin = 1.0 / Math.sqrt(1.0 + moveSpeed * 1.95);
      const foamRadius =
        phy.pourRadius * flowR * (0.76 + 0.24 * floatFactor) * (1.0 - 0.40 * floatFactor * (1.0 - speedThin));
      gl.uniform1f(pDye.uniforms.uRadius, foamRadius);
      gl.uniform1f(pDye.uniforms.uFloatFactor, floatFactor);
      // Opaque microfoam on contact for low pours (scaled cleanly so crisp edges stay sharp without bloating);
      // high-pour subduction intensity scales cleanly with pour.flow.
      const contact = Math.min(1, pour.flow / 0.25);
      const deposition = contact * (1.45 + 3.5 * Math.min(1,moveSpeed*3) + 4 * sheet);
      const depositFlow = pour.flow * 1.35 * diveFactor + deposition * floatFactor;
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
    const layers = [scene?.table, scene?.bag, scene?.wall, scene?.outside];
    this.counterTextures.forEach((texture, index) => {
      const canvas = layers[index];
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      if (canvas) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
      } else {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
      }
      gl.generateMipmap(gl.TEXTURE_2D);
    });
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
    const samplers = [p.uniforms.uCounter, p.uniforms.uBag, p.uniforms.uWall, p.uniforms.uOutside];
    this.counterTextures.forEach((texture, index) => {
      gl.activeTexture(gl.TEXTURE1 + index);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.uniform1i(samplers[index], 1 + index);
    });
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


// A meniscus forms at the spout before the full stream develops. Only the
// visible strand ramps up here. The solver already integrates actual flow.
export function streamWidth({flow, streamAge = 1}) {
  const t = Math.min(1, streamAge / 0.24);
  const startup = 0.14 + 0.86 * t*t*(3-2*t);
  return startup * Math.sqrt(flow * (0.16 + 0.84 * Math.pow(flow, 1.75)));
}
