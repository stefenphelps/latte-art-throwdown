// Render the café, mug, pitcher, and surface from the current simulation textures.
import { CAFE_SCENE } from './cafeScene.js';

export const DISPLAY_FRAG = `#version 300 es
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
uniform float uStreamTaper;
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

// Woven gingham outside a round, stitched café mat. Derivatives are computed in
// uniform control flow so mug/pitcher silhouettes never trigger mip-level seams.
vec3 cafeTable(vec2 pos, vec2 aa, float edge, vec2 tableUV, vec2 dUVx, vec2 dUVy) {
  vec2 grid = pos*1.42;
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
  vec2 xy = barSpace(vec3(pos,0.0)).xy;
  vec4 decor = textureGrad(uCounter,tableUV,dUVx,dUVy);
  cloth = mix(cloth,decor.rgb,decor.a);
  float r = length(pos);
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
  // Constant horizontal speed, accelerating downward from the lip.
  vec3 p1 = vec3(mix(p0.xy,p2.xy,0.5), mix(p0.z,p2.z,0.12));
  float mt = 1.0 - t;
  return mt * mt * p0 + 2.0 * mt * t * p1 + t * t * p2;
}

float mapStream(vec3 w) {
  float rTop = mix(0.0038, 0.049, uStreamWidth);
  if (uTipView) rTop *= 0.63;
  float rBot = rTop * uStreamTaper;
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
  // Precompute table plane coordinates and screen-space derivatives in uniform control flow.
  vec3 pTable = ro + rd * (ro.z / max(-rd.z, 0.0005));
  vec2 tableGridAA = clamp(fwidth(pTable.xy * 1.42), vec2(0.001), vec2(0.24));
  float tableEdge = max(0.002, fwidth(length(pTable.xy)));
  vec2 tableBarXY = barSpace(vec3(pTable.xy, 0.0)).xy;
  vec2 tableUV = vec2(tableBarXY.x, -tableBarXY.y) / 12.0 + 0.5;
  vec2 tableDUVx = dFdx(tableUV);
  vec2 tableDUVy = dFdy(tableUV);
  // 1. Analytical Coffee Surface inside Mug (z = uLiquidZ)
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

  // 2. Raymarch 3D Ceramic Mug + Handle
  float tMug = 1e5;
  vec2 mugBounds = intersectSphere(ro, rd, vec3(0.0, -0.05, 0.46), 1.58);
  if (mugBounds.y > 0.0) {
    float t = max(0.1, mugBounds.x);
    for (int i = 0; i < 44; i++) {
      float d = mapMug(ro + rd * t);
      if (d < 0.0018) { tMug = t; break; }
      t += d * 0.84;
      if (t > min(mugBounds.y, tLiq)) break;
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
      if (t > min(pBounds.y,min(tMug,tLiq))) break;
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
        if (t > min(sBounds.y,min(tMug,tLiq))) break;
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

  // Opaque surfaces hide the counter and its shadow samples.
  if (hitMat == 0 && rd.z < -0.0005) {
    vec3 tableColor = cafeTable(pTable.xy, tableGridAA, tableEdge, tableUV, tableDUVx, tableDUVy);
    bgCol = mix(bgCol,tableColor,smoothstep(0.02,0.19,-rd.z));

    // Mug shadow on the mat
    float dShMug = mapMug(vec3(pTable.xy + lightDir.xy * 0.28, 0.28));
    float dShMugTop = mapMug(vec3(pTable.xy + lightDir.xy * 0.55, 0.56));
    float dContact = mapMug(vec3(pTable.xy, 0.07));
    float mugShadow = max(
      smoothstep(0.52, -0.14, min(dShMug, dShMugTop)) * 0.36,
      smoothstep(0.26, -0.04, dContact) * 0.52
    );

    // Soft floating pitcher shadow projected along lightDir onto the mat (only when pitcher is rendered)
    float pitcherShadow = 0.0;
    if (!uTipView) {
      vec3 pShadowSample = pTable + lightDir * max(0.35, uSpoutWorld.z * 0.75);
      float dShPitcher = mapPitcher(pShadowSample);
      pitcherShadow = smoothstep(0.75, -0.12, dShPitcher) * (0.30 - 0.10 * uPourHeight);
    }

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

  if (uHasShop) {
    vec3 eye = barSpace(ro);
    vec3 ray = barSpace(rd);
    float tableT = rd.z < -0.0005 ? -ro.z/rd.z : 1e5;
    vec2 table = eye.xy + ray.xy*tableT;
    float border = min(3.30-abs(table.x),2.00-abs(table.y+0.32));
    bool onCounter = border>=0.0;
    if (onCounter) bgCol = mix(INK,bgCol,smoothstep(0.0,0.028,border));
    float limit = onCounter ? min(tBest,tableT) : tBest;
    if (!onCounter && hitMat == 0) bgCol = cafeRoom(eye,ray);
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

    // Subtle real 3D cast shadow of the pitcher / stream onto the coffee surface (only when pitcher is visible)
    float pCoffeeSh = 1.0;
    if (!uTipView) {
      float dPShadow = mapPitcher(pLiqW + lightDir * max(0.22, (uSpoutWorld.z - pLiqW.z) * 0.9));
      pCoffeeSh = 1.0 - smoothstep(0.45, -0.05, dPShadow) * 0.22;
    }

    float wallAbove = max(0.0, MUG_H - pLiqM.z);
    float wallShadow = 1.0 - clamp(wallAbove * 0.55, 0.0, 0.38) * smoothstep(0.55, 1.0, normR);
    float rimCrease = 1.0 - 0.16 * smoothstep(0.90, 1.0, normR);

    // Soft warm ceramic gloss + micro-sparkle right where milk enters the surface
    float impactGlow = 0.0;
    if (uPourFlow > 0.02) {
      float dImp = length(simUv - uPourUv);
      impactGlow = exp(-dImp * 34.0) * uPourFlow * 0.14;
    }

    finalCol = liquidCol * (0.76 + 0.28 * ndl) * wallShadow * rimCrease * pCoffeeSh
             + vec3(1.0, 0.97, 0.92) * (spec + impactGlow)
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

  // Charming curling espresso steam ribbons rising gently above the warm mug (attenuated while pouring, hidden in tip view)
  if (!uTipView && rd.z < -0.05) {
    float steamAlpha = 0.0;
    for (int sIdx = 0; sIdx < 3; sIdx++) {
      float zLayer = uLiquidZ + 0.20 + float(sIdx) * 0.28;
      float tS = (zLayer - ro.z) / rd.z;
      if (tS > 0.2 && tS < tBest) {
        vec3 sp = ro + rd * tS;
        // Three delicate sinusoidal steam ribbons rising out of the dark espresso bowl
        float phase = uTime * (1.25 + float(sIdx) * 0.22) + float(sIdx) * 2.1;
        float cx = (float(sIdx) - 1.0) * 0.26 + sin(sp.y * 5.2 - phase) * 0.095;
        float dx = abs(sp.x - cx);
        float ribbon = smoothstep(0.11, 0.022, dx);
        float yBand = smoothstep(-0.36, -0.05, sp.y) * smoothstep(0.62, 0.05, sp.y);
        float pulse = 0.65 + 0.35 * sin(sp.y * 6.5 - phase * 1.15);
        steamAlpha += ribbon * yBand * pulse * (0.14 - float(sIdx) * 0.022);
      }
    }
    steamAlpha *= (1.0 - 0.55 * clamp(uPourFlow, 0.0, 1.0));
    finalCol = mix(finalCol, vec3(1.0, 0.985, 0.945), clamp(steamAlpha, 0.0, 0.28));
  }

  fragColor = vec4(finalCol, 1.0);
}
`;
