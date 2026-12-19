// Device Orientation uses intrinsic Z-X'-Y'' angles. Resolve changes in
// screen coordinates so turning the phone sideways preserves the controls.
const rad = Math.PI / 180;
const clamp = (x, limit) => Math.max(-limit, Math.min(limit, x));
const delta = (a, b) => ((a - b + 540) % 360) - 180;

export class PhoneMotion {
  constructor() {
    this.reset();
  }

  reset() {
    this.position = [0, 0, 0];
    this.velocity = [0, 0, 0];
    this.lastTime = null;
    this.quiet = 0;
    this.verticalQuiet = 0;
    this.center = this.pose;
    this.pitch = this.roll = this.yaw = 0;
  }

  resetHeight() {
    this.position[2] = 0;
    this.velocity[2] = 0;
    this.verticalQuiet = 0;
  }

  orient({alpha, beta, gamma}, angle) {
    if (!Number.isFinite(beta) || !Number.isFinite(gamma)) return false;
    const a = Number.isFinite(alpha) ? alpha : null;
    const b = beta * rad, g = gamma * rad;
    const c = Math.cos(angle * rad), s = Math.sin(angle * rad);
    const upX = -Math.cos(b) * Math.sin(g);
    const upY = Math.sin(b);
    const upZ = Math.cos(b) * Math.cos(g);
    const rightZ = c * upX - s * upY;
    const topZ = s * upX + c * upY;
    const heading = Math.atan2(c * Math.sin(b) * Math.sin(g) - s * Math.cos(b),
      c * Math.cos(g)) / rad + (a ?? 0);
    this.pose = {
      angle, a, b, g, heading,
      pitch: Math.atan2(topZ, upZ) / rad,
      roll: -Math.asin(clamp(rightZ, 1)) / rad,
    };
    if (!this.center || this.center.angle !== angle) this.reset();
    this.pitch = delta(this.center.pitch, this.pose.pitch);
    this.roll = this.pose.roll - this.center.roll;
    this.yaw = a == null || this.center.a == null ? 0 : delta(this.center.heading, heading);
    return true;
  }

  move({acceleration, timeStamp}) {
    if (!this.pose || !acceleration) return;
    const {x,y,z} = acceleration;
    if (![x,y,z,timeStamp].every(Number.isFinite)) return;
    const dt = (timeStamp - this.lastTime) / 1000;
    const first = this.lastTime == null;
    this.lastTime = timeStamp;
    if (first || dt <= 0 || dt > 0.12) {
      this.velocity.fill(0);
      return;
    }

    // Rotate gravity-free acceleration into the level frame at calibration.
    const {a,b,g} = this.pose;
    const az = ((a ?? 0) - this.center.heading) * rad;
    const right = Math.cos(g)*x + Math.sin(g)*z;
    const normal = Math.cos(g)*z - Math.sin(g)*x;
    const forward = Math.cos(b)*y - Math.sin(b)*normal;
    const accel = [
      Math.cos(az)*right - Math.sin(az)*forward,
      -Math.sin(az)*right - Math.cos(az)*forward,
      Math.sin(b)*y + Math.cos(b)*normal,
    ];

    // Short relative strokes only. Stop integrating at rest and bound
    // excursions so sensor bias cannot accumulate unlimited drift.
    this.quiet = Math.hypot(x,y,z) < 0.18 ? this.quiet + dt : 0;
    for (let i = 0; i < 2; i++) {
      const input = Math.abs(accel[i]) < 0.14 ? 0 : clamp(accel[i], 8);
      const v = (this.velocity[i] + input * dt) * Math.exp(-1.8 * dt);
      this.velocity[i] = this.quiet > 0.09 ? 0 : clamp(v, 0.8);
      this.position[i] = clamp(this.position[i] + dt * this.velocity[i], 0.13);
    }

    // A dip accelerates down, coasts, then brakes upward. Strong damping
    // or a velocity reset at the midpoint makes braking undo the dip.
    // Use a separate vertical deadband and coast through short zeroes.
    const vertical = clamp(accel[2], 8);
    const moving = Math.abs(vertical) > (this.velocity[2] ? 0.055 : 0.12);
    this.verticalQuiet = moving ? 0 : this.verticalQuiet + dt;
    const previous = this.velocity[2];
    const next = (previous + (moving ? vertical * dt : 0)) * Math.exp(-0.24 * dt);
    this.velocity[2] = this.verticalQuiet > 0.18 ? 0 : clamp(next, 0.8);
    this.position[2] = clamp(this.position[2] + dt * (previous + this.velocity[2]) / 2, 0.13);
  }
}
