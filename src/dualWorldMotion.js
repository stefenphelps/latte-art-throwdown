import { inchesToHeightNorm } from './physicsConfig.js';

// Two-iPhone 1:1 physical barista tracking:
// - Mug phone (held face-up in cup hand): controls physical mug 3D position, manual tilt toward pitcher, and yaw spin.
// - Pitcher phone (held upright/tilted in pouring hand): controls 3D spout position, clearance height, and pour pitch.
// Both ARKit sessions use worldAlignment = .gravity (+Y is physical up, units are metres).
const radius = 0.05; // 10 cm cup liquid diameter (matches single-phone WorldMotion)
const startHeight = 0.10; // 10 cm initial clearance when synced at pouring pose
const maxAge = 320; // Allow slightly wider wireless jitter window before pausing pour
const degrees = 180 / Math.PI;

function validPose(pose) {
  return Array.isArray(pose) && (pose.length === 9 || pose.length === 10) && pose.every(Number.isFinite);
}

// Compute unit screen normal n = right x top for a portrait ARKit pose [px,py,pz, rx,ry,rz, tx,ty,tz].
// When the Mug phone is held face-up, n points upward (+Y).
function screenNormal(pose) {
  const rx = pose[3], ry = pose[4], rz = pose[5];
  const tx = pose[6], ty = pose[7], tz = pose[8];
  const nx = ry * tz - rz * ty;
  const ny = rz * tx - rx * tz;
  const nz = rx * ty - ry * tx;
  const len = Math.hypot(nx, ny, nz) || 1;
  return [nx / len, ny / len, nz / len];
}

// Shortest-arc un-tilted horizontal right vector for a face-up Mug phone:
// Rotates screen normal n -> (0, 1, 0) so mug tilt (pitch or roll) never couples into mug yaw spin!
function levelMugRight(pose, n) {
  const rx = pose[3], ry = pose[4], rz = pose[5];
  const denom = 1 + n[1];
  if (denom < 0.05) {
    const len = Math.hypot(rx, rz);
    return len > 1e-4 ? [rx / len, rz / len] : null;
  }
  const ux = rx - (ry * n[0]) / denom;
  const uz = rz - (ry * n[2]) / denom;
  const len = Math.hypot(ux, uz);
  return len > 1e-4 ? [ux / len, uz / len] : null;
}

export class DualWorldMotion {
  constructor() {
    this.reset();
  }

  reset() {
    this.origin = null;
    this.mugPose = null;
    this.pitcherPose = null;
    this.lastMug = -Infinity;
    this.lastPitcher = -Infinity;
  }

  resetCalibration() {
    this.origin = null;
  }

  receiveMug(pose, now) {
    if (!validPose(pose)) {
      this.mugPose = null;
      this.origin = null;
      return;
    }
    if (now - this.lastMug > maxAge) this.origin = null;
    this.lastMug = now;
    this.mugPose = pose;
  }

  receivePitcher(pose, now) {
    if (!validPose(pose)) {
      this.pitcherPose = null;
      this.origin = null;
      return;
    }
    if (now - this.lastPitcher > maxAge) this.origin = null;
    this.lastPitcher = now;
    this.pitcherPose = pose;
  }

  // Calibrate both phones simultaneously in their current pouring posture:
  // Mug phone held face-up in cup hand; Pitcher phone held ~10 cm above the mug facing the pouring axis.
  center(now, startCupAngle = 0) {
    if (!this.mugPose || !this.pitcherPose) return false;
    if (now - this.lastMug > maxAge || now - this.lastPitcher > maxAge) return false;

    const pRx = this.pitcherPose[3], pRz = this.pitcherPose[5];
    const pLen = Math.hypot(pRx, pRz);
    if (pLen < 0.5) return false;

    const mugN = screenNormal(this.mugPose);
    if (mugN[1] < 0.25) return false; // Mug phone must be held roughly screen-up
    const mugRight = levelMugRight(this.mugPose, mugN);
    if (!mugRight) return false;

    const pRightX = pRx / pLen;
    const pRightZ = pRz / pLen;
    const pHasGyro = this.pitcherPose.length === 10;
    const pTilt = pHasGyro
      ? this.pitcherPose[9]
      : Math.atan2(
          this.pitcherPose[6] * pRightZ - this.pitcherPose[8] * pRightX,
          this.pitcherPose[7]
        ) * degrees;

    this.origin = {
      px: this.pitcherPose[0],
      py: this.pitcherPose[1],
      pz: this.pitcherPose[2],
      pRightX,
      pRightZ,
      pHasGyro,
      pTilt,
      mx: this.mugPose[0],
      my: this.mugPose[1],
      mz: this.mugPose[2],
      mRightX: mugRight[0],
      mRightZ: mugRight[1],
      startCupAngle,
    };
    return true;
  }

  read(now) {
    const mugFresh = this.mugPose && (now - this.lastMug <= maxAge);
    const pitcherFresh = this.pitcherPose && (now - this.lastPitcher <= maxAge);
    if (!mugFresh || !pitcherFresh) {
      this.origin = null;
      return {
        status: !mugFresh && !pitcherFresh ? 'limited' : !pitcherFresh ? 'waiting_pitcher' : 'limited',
      };
    }
    if (!this.origin) {
      return { status: 'ready' };
    }

    const o = this.origin;

    // 1. Pitcher 3D translation in player-centric physical metres (+right, +up, +toward-user)
    const dpX = this.pitcherPose[0] - o.px;
    const dpZ = this.pitcherPose[2] - o.pz;
    const pRightM = dpX * o.pRightX + dpZ * o.pRightZ;
    const pBackM = dpZ * o.pRightX - dpX * o.pRightZ; // +cy = toward player (bottom of cup)
    const pUpM = this.pitcherPose[1] - o.py;

    // 2. Mug 3D translation in the exact same player-centric physical metres
    const dmX = this.mugPose[0] - o.mx;
    const dmZ = this.mugPose[2] - o.mz;
    const mRightM = dmX * o.mRightX + dmZ * o.mRightZ;
    const mBackM = dmZ * o.mRightX - dmX * o.mRightZ;
    const mUpM = this.mugPose[1] - o.my;

    // 3. Relative 1:1 spout position over the mug in cup-radius units & physical clearance height
    const cx = (pRightM - mRightM) / radius;
    const cy = (pBackM - mBackM) / radius;
    const clearanceMeters = startHeight + (pUpM - mUpM);
    const height = inchesToHeightNorm(clearanceMeters / 0.0254);

    // 4. Pitcher forward pouring tilt (hardware gyro degrees when available, yaw-independent)
    const rawPitch = o.pHasGyro && this.pitcherPose.length === 10
      ? this.pitcherPose[9]
      : Math.atan2(
          this.pitcherPose[6] * o.pRightZ - this.pitcherPose[8] * o.pRightX,
          this.pitcherPose[7]
        ) * degrees;
    const pitch = ((rawPitch - o.pTilt + 540) % 360) - 180;

    // 5. Manual Mug tilt angle from level (0° flat .. 45° steep) and tilt-free Mug yaw spin
    const mugN = screenNormal(this.mugPose);
    const mugTiltDeg = Math.acos(Math.max(-1, Math.min(1, mugN[1]))) * degrees;
    const mugRight = levelMugRight(this.mugPose, mugN);
    let cupAngle = o.startCupAngle;
    if (mugRight) {
      // Signed angle in horizontal XZ plane: clockwise spin when viewed from above = positive cupAngle!
      const dotR = o.mRightX * mugRight[0] + o.mRightZ * mugRight[1];
      const crossR = o.mRightX * mugRight[1] - o.mRightZ * mugRight[0];
      cupAngle = o.startCupAngle + Math.atan2(crossR, dotR);
    }

    return {
      status: Math.hypot(cx, cy) > 0.86 ? 'outside' : 'tracking',
      cx,
      cy,
      height,
      pitch,
      mugTiltDeg,
      cupAngle,
      dual: true,
    };
  }
}
