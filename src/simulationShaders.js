// Fragment programs used by the milk solver and scoring readback.

// Initialize rich procedural tiger-striped espresso crema
export const initEspresso = `#version 300 es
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

// Inject pour momentum (velocity relaxation for crisp wiggle/cut wake + forward pitcher jet)
export const splatVel = `#version 300 es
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
      // Balanced trailing wake (0.048): carves a 22-26% Heart V-cleft & 45-60° Rosetta V-chevrons
      // while keeping Tulip bowls broad and rounded.
      float wakeLen = 0.048 * uSharpWake;
      float along = clamp(dot(diff, -dir), 0.0, wakeLen);
      vec2 closest = uPoint - dir * along;
      vec2 wDiff = vUv - closest;
      float taper = mix(0.69, 1.00, along / max(wakeLen, 1e-4));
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

// Inject microfoam or subsurface milk into the 4-channel surface field
export const splatDye = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uDye;
uniform vec2 uPoint;
uniform float uRadius;
uniform float uFloatFactor;   // 0 = deep dive under crema, 1 = floats crisp white on top
uniform float uVolume;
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
  // Submerged milk tints the bulk espresso in proportion to the dose.
  // Fresh foam displaces the surface locally, leaving distant crema dark.
  float integrated = uVolume * diveFactor / max(0.1, uFillLevel);
  float subMix = integrated + uFlowAmount * 0.14 * diveFactor * diveProfile;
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

// Compute curl (vorticity)
export const curl = `#version 300 es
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

// Vorticity confinement (delicate curling at leaf & lobe edges)
export const vorticity = `#version 300 es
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

// Compute velocity divergence MINUS volumetric milk expansion source S(x)
export const divergence = `#version 300 es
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

// Jacobi Pressure Poisson Solver with circular Neumann boundary (dP/dn = 0)
export const pressure = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uPressure;
uniform sampler2D uDivergence;
uniform sampler2D uDye;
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
  float foam = texture(uDye, vUv).r;
  // 2.5D buoyant microfoam raft over 3D espresso bath:
  // Buoyant surface microfoam (foam -> 1) cannot sink, transmitting 2D bloom pressure almost unscreened (0.0008);
  // open espresso/crema (foam -> 0) subducts freely downward into the 3D bulk bath (0.0135, Λ ≈ 8.6 cells),
  // preventing separate Daisy petals, Twin Hearts, or Paw toes from shoving finished petals across crema gaps!
  float screen = mix(0.0135, 0.0008, smoothstep(0.08, 0.48, foam));
  float p = (L + R + B + T - rhs) / (4.0 + screen);
  fragColor = vec4(p, 0.0, 0.0, 1.0);
}
`;

// Subtract pressure gradient from velocity
export const gradSub = `#version 300 es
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

// Non-Newtonian viscous velocity diffusion (shear-thinning microfoam cohesion / yield stress)
export const viscosity = `#version 300 es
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
export const surface = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uVelocity;
uniform vec2 uSourcePoint;
uniform float uFlux;
uniform vec2 uJetDir;
uniform vec2 uPushDir;
uniform float uCore;
uniform float uCupRadius;

void main() {
  vec2 d = vUv - uSourcePoint;
  float wall = 1.0 - smoothstep(0.68, 0.95, length(vUv - 0.5) / uCupRadius);

  // Return flow on the flanks of the spreading jet. Counter-rotating
  // eddies carry the outer edges back around the advancing stream.
  vec2 side = vec2(-uJetDir.y, uJetDir.x);
  float across = dot(d, side);
  float along = dot(d, uJetDir);
  float width = 0.164;
  float envelope = exp(-dot(d,d) / (2.0*width*width));
  // Swinging Rosetta/Swan jet spreads along the pour & curls outer fronds ~200-220°;
  // straight axial Tulip push (uPushDir) widens bowls laterally without back-curling into trailing crema gaps!
  vec2 pSide = vec2(-uPushDir.y, uPushDir.x);
  float pAcross = dot(d, pSide);
  vec2 spread = d + 0.28 * (uJetDir * along - side * across) + 0.36 * pSide * pAcross;
  vec2 radial = spread * (uFlux * wall / (dot(d,d) + uCore*uCore));
  vec2 circulation = side * (across * along * 0.71) - uJetDir * (across * across);
  radial += circulation * (wall * uFlux * envelope * 505.0);
  fragColor = vec4(texture(uVelocity, vUv).xy + radial, 0.0, 1.0);
}
`;

// Semi-Lagrangian Advection (used for velocity and MacCormack forward/backward steps)
export const advect = `#version 300 es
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
    // Exponential settling damping + Herschel-Bulkley microfoam yield-stress cohesion at low residual speeds
    // (locks settled Daisy petals, Paw toes & Twin Hearts against weak far-field creep without resisting active cuts!)
    float speed = length(val.xy);
    float foam = texture(uDye, vUv).r;
    float settleBoost = mix(1.85, 1.0, smoothstep(0.0, 0.06, speed));
    float foamRest = 1.0 + foam * 1.25 * smoothstep(0.085, 0.006, speed);
    val.xy *= exp(-uDamping * settleBoost * foamRest * abs(uDt));
  }
  fragColor = val;
}
`;

// MacCormack Error Correction with Min/Max Clamping (razor-sharp milk edges!)
export const maccormack = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uVelocity;
uniform sampler2D uPhiN;      // Original field
uniform sampler2D uPhiHat;    // Forward advected
uniform vec2 uDyeTexelSize;
uniform float uDt;
uniform float uCupRadius;

vec2 inCup(vec2 uv) {
  vec2 d = uv - 0.5;
  float r = length(d);
  float edge = uCupRadius - 0.003;
  return r > edge ? 0.5 + d * (edge / r) : uv;
}

void main() {
  vec2 vel = texture(uVelocity, vUv).xy;
  // Zero-drift preservation: when the latte surface is at rest, keep thin concentric stripes 100% lossless!
  if (length(vel) * abs(uDt) < 0.00004) {
    fragColor = texture(uPhiN, vUv);
    return;
  }
  vec2 prevUv = inCup(vUv - uDt * vel);
  vec2 reverseUv = inCup(vUv + uDt * vel);

  vec4 phiN = texture(uPhiN, vUv);
  vec4 phiHat = texture(uPhiHat, vUv);
  vec4 phiHat2 = texture(uPhiHat, reverseUv);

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

// Simple readback shader for scoring & preview thumbnail
export const readback = `#version 300 es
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
