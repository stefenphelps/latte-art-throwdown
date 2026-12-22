import { inchesToHeightNorm } from './physicsConfig.js';

// ARKit units are metres. The original game specifies a vertical range but
// no real cup diameter, so define a 10 cm liquid surface at unit radius.
const radius = 0.05;
const startHeight = 0.10;
const maxAge = 250;
const degrees = 180 / Math.PI;

export class WorldMotion {
  reset() {
    this.origin = null;
    this.pose = null;
  }

  receive(pose, now) {
    if (!Array.isArray(pose) || (pose.length !== 9 && pose.length !== 10) || !pose.every(Number.isFinite)) {
      this.reset();
      return;
    }
    if (now - this.last > maxAge) this.reset();
    this.last = now;
    this.pose = pose;
  }

  center(now) {
    if (!this.pose || now - this.last > maxAge) return false;
    const [x,y,z,rx,,rz] = this.pose;
    const length = Math.hypot(rx,rz);
    if (length < 0.5) return false;
    // Freeze the horizontal basis here. Tilting or turning later must never
    // rotate existing positions around the cup.
    this.origin = {x,y,z, rightX:rx/length, rightZ:rz/length, hasGyro: this.pose.length === 10};
    this.origin.tilt = this.tilt();
    return true;
  }

  tilt() {
    // Prefer the 100 Hz hardware gyroscope pitch channel when present (yaw-independent, zero VIO jitter).
    if (this.origin?.hasGyro && this.pose.length === 10) return this.pose[9];
    const {rightX,rightZ} = this.origin;
    const [,,,,,,tx,ty,tz] = this.pose;
    return Math.atan2(tx*rightZ - tz*rightX, ty) * degrees;
  }

  read(now) {
    if (now - this.last > maxAge) this.reset();
    if (!this.origin) return {status: this.pose ? 'ready' : 'limited'};
    const {x,y,z,rightX,rightZ,tilt} = this.origin;
    const dx = this.pose[0]-x, dz = this.pose[2]-z;
    const cx = (dx*rightX + dz*rightZ) / radius;
    const cy = (dz*rightX - dx*rightZ) / radius;
    const height = inchesToHeightNorm((startHeight + this.pose[1]-y)/0.0254);
    const pitch = (this.tilt()-tilt+540)%360-180;
    return {status: Math.hypot(cx,cy) > 0.86 ? 'outside' : 'tracking', cx,cy,height,pitch};
  }
}
