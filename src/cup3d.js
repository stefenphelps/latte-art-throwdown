// Shared 3D Barista Camera, Tilted Ceramic Mug & 3D Stainless-Steel Pitcher Math
// Dynamically responds to live camera elevation, azimuth & zoom sliders!

import { INITIAL_FILL } from './physicsConfig.js';

export const CUP_3D = {
  // 8oz ceramic latte bowl geometry (Mug-Local Space, Z up, bottom at Z=0)
  height: 0.90,
  rimOuterR: 0.94,
  rimInnerR: 0.84,
  wallThick: 0.095,
  pivotZ: 0.44,
  maxTiltDeg: 24,

  // 12oz sleek stainless-steel barista steaming pitcher (WPM / Fellow Eddy proportions)
  pitcherHeight: 1.18,
  pitcherBaseR: 0.45,
  pitcherTopR: 0.35,
  // Pouring V-spout tip in Pitcher-Local Space (pointing +Y forward into mug from bottom!)
  spoutLocal: [0.0, 0.54, 1.17],

  // Live dynamic camera state (updated by updateCameraFromPhysics)
  camDistance: 4.22,
  camTarget: [0.0, -0.22, 0.46],
  camPos: [-1.50, -2.62, 3.60],
  fovScale: 1.54,
};

function normalize3(v) {
  const len = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / len, v[1] / len, v[2] / len];
}

function cross3(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function dot3(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

export const CAM_BASIS = {
  f: [0, 1, 0],
  r: [1, 0, 0],
  u: [0, 0, 1],
};

/**
 * Recompute 3D camera position & basis vectors from live physics/camera settings
 */
export function updateCameraFromPhysics(physics, intro = 0) {
  const elevDeg = Math.max(18, Math.min(78, physics.camElevationDeg ?? 48));
  const azimDeg = Math.max(-55, Math.min(55, physics.camAzimuthDeg ?? -32));
  const zoom = Math.max(1.25, Math.min(2.35, physics.camZoom ?? 1.54));

  // The opening shot glides in from a wider side view, then rises over
  // the cup. At zero the selected camera preset is restored exactly.
  const elev = ((elevDeg + (26 - elevDeg) * intro) * Math.PI) / 180;
  const azim = ((azimDeg + (-7 - azimDeg) * intro) * Math.PI) / 180;
  const dist = CUP_3D.camDistance + 6.25 * intro;

  // Center on the mug, shifted slightly toward the bottom pitcher so both mug & pitcher frame cleanly!
  const targetZ = 0.44 + (1 - Math.sin(elev)) * 0.12 + 0.10 * intro;
  CUP_3D.camTarget = [0.74 * intro, -0.22 + 1.58 * intro, targetZ];

  const horiz = dist * Math.cos(elev);
  CUP_3D.camPos = [
    CUP_3D.camTarget[0] + horiz * Math.sin(azim),
    CUP_3D.camTarget[1] - horiz * Math.cos(azim),
    CUP_3D.camTarget[2] + dist * Math.sin(elev),
  ];
  CUP_3D.fovScale = zoom + (1.69 - zoom) * intro;

  const f = normalize3([
    CUP_3D.camTarget[0] - CUP_3D.camPos[0],
    CUP_3D.camTarget[1] - CUP_3D.camPos[1],
    CUP_3D.camTarget[2] - CUP_3D.camPos[2],
  ]);
  const r = normalize3(cross3(f, [0, 0, 1]));
  const u = cross3(r, f);
  CAM_BASIS.f = f;
  CAM_BASIS.r = r;
  CAM_BASIS.u = u;
}

// Initialize default basis immediately
updateCameraFromPhysics({ camElevationDeg: 48, camAzimuthDeg: -32, camZoom: 1.54 });

/**
 * Compute barista cup tilt (automatic 24° -> 0° as cup fills, OR manual tilt in two-iPhone mode)
 * and gravity-level horizontal coffee surface height Z in World Space.
 */
export function getCupTiltState(fillLevel, manualTiltDeg = null) {
  const progress = Math.max(0, Math.min(1, (fillLevel - INITIAL_FILL) / (0.96 - INITIAL_FILL)));
  const autoTiltNorm = Math.pow(1 - progress, 1.12);
  const autoTiltDeg = autoTiltNorm * CUP_3D.maxTiltDeg;
  const isManual = manualTiltDeg != null && Number.isFinite(manualTiltDeg);
  const tiltDeg = isManual ? Math.max(0, Math.min(42, manualTiltDeg)) : autoTiltDeg;
  const tiltNorm = isManual ? Math.min(1, tiltDeg / 36) : autoTiltNorm;
  const tiltRad = (tiltDeg * Math.PI) / 180;

  const dyRim = -CUP_3D.rimInnerR;
  const dzRim = CUP_3D.height - CUP_3D.pivotZ;
  const nearRimZ = CUP_3D.pivotZ + dyRim * Math.sin(tiltRad) + dzRim * Math.cos(tiltRad);

  if (isManual) {
    // Physical tilt-spill geometry: a half-empty cup tolerates ~36° tilt; a full cup must be leveled!
    const headroom = Math.max(0, 1.005 - fillLevel);
    const maxSafeTiltRad = fillLevel >= 1.005 ? 0 : Math.atan(1.15 * headroom) + 0.045;
    const maxSafeTiltDeg = (maxSafeTiltRad * 180) / Math.PI;
    const spilling = fillLevel >= 1.005 || tiltRad > maxSafeTiltRad;
    const marginFrac = maxSafeTiltRad > 1e-4 ? Math.max(0, (maxSafeTiltRad - tiltRad) / maxSafeTiltRad) : 0;
    const baseClearance = (0.022 + 0.34 * headroom) * marginFrac;
    const clearance = spilling ? -0.004 : Math.max(0.014, baseClearance);
    const liquidZ = Math.max(0.18, nearRimZ - clearance);
    return { tiltNorm, tiltDeg, tiltRad, liquidZ, nearRimZ, maxSafeTiltDeg, spilling };
  }

  const overfill = Math.max(0, fillLevel - 0.98) * 0.9;
  const clearance = 0.072 * (1 - progress) + 0.018 * progress - overfill;
  // Cap brimming overflow right at the top of the rim lip (+0.004) so coffee visibly crests & spills!
  const liquidZ = Math.max(0.18, nearRimZ - Math.max(-0.004, clearance));

  return { tiltNorm, tiltDeg, tiltRad, liquidZ, nearRimZ, maxSafeTiltDeg: CUP_3D.maxTiltDeg, spilling: fillLevel >= 1.005 };
}

/**
 * Compute exact 3D World coordinates of the pour impact point on the coffee surface,
 * the 3D pitcher V-spout tip, the pitcher forward pouring tilt angle, and the horizontal
 * gravity-leveled steamed milk plane inside the pitcher!
 */
export function getPitcher3DState(pour, fillLevel) {
  const { tiltRad, liquidZ, nearRimZ } = getCupTiltState(fillLevel, pour.mugTiltDeg ?? null);
  const sliceCenterY = -(liquidZ - CUP_3D.pivotZ) * Math.tan(tiltRad);
  const rSlice = CUP_3D.rimInnerR * 0.96;

  const scx = pour.screenCx ?? pour.cx ?? 0;
  const scy = pour.screenCy ?? pour.cy ?? 0;
  const pourWx = scx * rSlice;
  const pourWy = sliceCenterY - scy * rSlice / Math.cos(tiltRad);
  const pourWz = liquidZ;

  const h = Math.max(0, Math.min(1, pour.height ?? 0.1));
  const flow = Math.max(0, Math.min(1, pour.flow ?? 0));
  const activeBlend = pour.tipView ? 1 : Math.min(1, flow * 5.0);

  // Pitcher approaches from the BOTTOM (-Y), V-spout pointing FORWARD (+Y) straight into the mug!
  const activeSpoutX = pourWx;
  const activeSpoutY = pourWy - (0.14 + h * 0.16);
  // Keep spout clear above the near/bottom ceramic lip (which naturally dips down when the cup tilts!)
  const minSafeSpoutZ = Math.max(pourWz + 0.16, nearRimZ + 0.06);
  const activeSpoutZ = minSafeSpoutZ + h * 0.88;

  // Resting idle position: sits neatly on the oak counter below the mug without blocking the coffee!
  const restSpoutX = pourWx * 0.30 + 0.10;
  const restSpoutY = Math.min(-1.12, activeSpoutY - 0.52);
  const restSpoutZ = 1.06 + h * 0.18;

  const spoutWx = restSpoutX + (activeSpoutX - restSpoutX) * activeBlend;
  const spoutWy = restSpoutY + (activeSpoutY - restSpoutY) * activeBlend;
  const spoutWz = restSpoutZ + (activeSpoutZ - restSpoutZ) * activeBlend;

  // Pitcher pouring tilt forward (+Y) around World +X:
  // Visibly communicates flow rate with zero UI clutter (~30° gentle trickle -> ~58° heavy pour!)
  const restTilt = 8;
  const clampedPitch = pour.pitchDegrees == null ? flow * 28 : Math.max(-18, Math.min(55, pour.pitchDegrees));
  const pourTilt = 30 + clampedPitch;
  const pitcherTiltRad = ((restTilt + (pourTilt - restTilt) * activeBlend) * Math.PI) / 180;

  // Horizontal gravity-leveled steamed milk Z inside the pitcher
  const pitcherMilkZ = spoutWz - (0.20 * (1 - activeBlend) + (0.040 - 0.024 * flow) * activeBlend);

  return {
    pourWorld: [pourWx, pourWy, pourWz],
    spoutWorld: [spoutWx, spoutWy, spoutWz],
    pitcherTiltRad,
    pitcherMilkZ,
  };
}

// Keep the eye just above the lip. A wide lens at low height keeps the
// coffee in view, and the stream enters from the bottom of the screen.
export function updateTipCamera({ spoutWorld, pourWorld, pitcherTiltRad }) {
  const [x,y,z] = spoutWorld;
  CUP_3D.camPos = [x, y + 0.17, z + 0.055];
  const depth = CUP_3D.camPos[2] - pourWorld[2];
  const forward = 0.06 + 0.13 * Math.sin(pitcherTiltRad);
  CAM_BASIS.f = normalize3([0, forward, -1]);
  CAM_BASIS.r = [1, 0, 0];
  CAM_BASIS.u = cross3(CAM_BASIS.r, CAM_BASIS.f);
  CUP_3D.fovScale = depth / (0.55 + 0.46 * depth);
}

// Top-down mug-in-hand camera for two-iPhone mode: fills the Mug iPhone screen with the ceramic cup.
export function updateMugViewCamera(fillLevel, manualTiltDeg = null) {
  const { liquidZ } = getCupTiltState(fillLevel, manualTiltDeg);
  const elev = (80 * Math.PI) / 180;
  const dist = 3.55;
  CUP_3D.camTarget = [0, 0.02, Math.max(0.38, liquidZ)];
  CUP_3D.camPos = [0, CUP_3D.camTarget[1] - dist * Math.cos(elev), CUP_3D.camTarget[2] + dist * Math.sin(elev)];
  CUP_3D.fovScale = 1.98;
  const f = normalize3([
    CUP_3D.camTarget[0] - CUP_3D.camPos[0],
    CUP_3D.camTarget[1] - CUP_3D.camPos[1],
    CUP_3D.camTarget[2] - CUP_3D.camPos[2],
  ]);
  const r = normalize3(cross3(f, [0, 0, 1]));
  const u = cross3(r, f);
  CAM_BASIS.f = f;
  CAM_BASIS.r = r;
  CAM_BASIS.u = u;
}

export function worldToMugLocal(wx, wy, wz, tiltRad, cupAngle) {
  const ct = Math.cos(tiltRad);
  const st = Math.sin(tiltRad);
  const dz = wz - CUP_3D.pivotZ;
  const ty = wy * ct + dz * st;
  const tz = -wy * st + dz * ct + CUP_3D.pivotZ;

  const ca = Math.cos(cupAngle);
  const sa = Math.sin(cupAngle);
  const mx = wx * ca - ty * sa;
  const my = wx * sa + ty * ca;
  return [mx, my, tz];
}

export function viewportNormToNdc(nx, ny, viewW, viewH) {
  const minDim = Math.max(1, Math.min(viewW, viewH));
  const scaleX = viewW / minDim;
  const scaleY = viewH / minDim;
  return [(nx * 2 - 1) * scaleX, (1 - ny * 2) * scaleY];
}

export function ndcToViewportNorm(ndcX, ndcY, viewW, viewH) {
  const minDim = Math.max(1, Math.min(viewW, viewH));
  const scaleX = viewW / minDim;
  const scaleY = viewH / minDim;
  return [0.5 + (ndcX / scaleX) * 0.5, 0.5 - (ndcY / scaleY) * 0.5];
}

export function worldToViewportNorm(wx, wy, wz, viewW, viewH) {
  const rel = [wx - CUP_3D.camPos[0], wy - CUP_3D.camPos[1], wz - CUP_3D.camPos[2]];
  const cx = dot3(rel, CAM_BASIS.r);
  const cy = dot3(rel, CAM_BASIS.u);
  const cz = dot3(rel, CAM_BASIS.f);
  const invZ = CUP_3D.fovScale / Math.max(cz, 0.1);
  return ndcToViewportNorm(cx * invZ, cy * invZ, viewW, viewH);
}

export function raycastViewportToCoffee(nx, ny, viewW, viewH, fillLevel, cupAngle) {
  const { tiltRad, liquidZ } = getCupTiltState(fillLevel);
  const [ndcX, ndcY] = viewportNormToNdc(nx, ny, viewW, viewH);

  const rd = normalize3([
    CAM_BASIS.f[0] * CUP_3D.fovScale + CAM_BASIS.r[0] * ndcX + CAM_BASIS.u[0] * ndcY,
    CAM_BASIS.f[1] * CUP_3D.fovScale + CAM_BASIS.r[1] * ndcX + CAM_BASIS.u[1] * ndcY,
    CAM_BASIS.f[2] * CUP_3D.fovScale + CAM_BASIS.r[2] * ndcX + CAM_BASIS.u[2] * ndcY,
  ]);

  const t = (liquidZ - CUP_3D.camPos[2]) / Math.min(-0.001, rd[2]);
  const wx = CUP_3D.camPos[0] + rd[0] * t;
  const wy = CUP_3D.camPos[1] + rd[1] * t;
  const wz = liquidZ;

  const sliceCenterY = -(liquidZ - CUP_3D.pivotZ) * Math.tan(tiltRad);
  const rSlice = CUP_3D.rimInnerR * 0.96;

  const screenCx = wx / rSlice;
  const screenCy = -(wy - sliceCenterY) * Math.cos(tiltRad) / rSlice;

  const [mx, my] = worldToMugLocal(wx, wy, wz, tiltRad, cupAngle);
  const localCx = mx / rSlice;
  const localCy = -my / rSlice;

  return {
    wx,
    wy,
    wz,
    screenCx,
    screenCy,
    localCx,
    localCy,
    rScreen: Math.hypot(screenCx, screenCy),
    rLocal: Math.hypot(localCx, localCy),
  };
}

export function cupLocalToViewportNorm(lx, ly, viewW, viewH, fillLevel, cupAngle) {
  const { tiltRad, liquidZ } = getCupTiltState(fillLevel);
  const rSlice = CUP_3D.rimInnerR * 0.96;
  const mx = lx * rSlice;
  const my = -ly * rSlice;

  const ca = Math.cos(cupAngle);
  const sa = Math.sin(cupAngle);
  const tx = mx * ca + my * sa;
  const ty = -mx * sa + my * ca;
  const ct = Math.cos(tiltRad);
  const st = Math.sin(tiltRad);
  const dz = (liquidZ - CUP_3D.pivotZ - ty * st) / Math.max(ct, 0.2);
  const wy = ty * ct - dz * st;
  return worldToViewportNorm(tx, wy, liquidZ, viewW, viewH);
}

export function cupScreenToViewportNorm(scx, scy, viewW, viewH, fillLevel, manualTiltDeg = null) {
  const { tiltRad, liquidZ } = getCupTiltState(fillLevel, manualTiltDeg);
  const sliceCenterY = -(liquidZ - CUP_3D.pivotZ) * Math.tan(tiltRad);
  const rSlice = CUP_3D.rimInnerR * 0.96;
  const wx = scx * rSlice;
  const wy = sliceCenterY - scy * rSlice / Math.cos(tiltRad);
  return worldToViewportNorm(wx, wy, liquidZ, viewW, viewH);
}
