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
    this.quiet = [0, 0, 0];
    this.samples = 0;
    this.sign = 1;
    this.center = this.pose;
    this.pitch = this.roll = this.yaw = 0;
  }

  resetHeight() {
    this.position[2] = 0;
    this.velocity[2] = 0;
    this.quiet[2] = 0;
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
      up: [rightZ, topZ, upZ],
      pitch: Math.atan2(topZ, upZ) / rad,
      roll: -Math.asin(clamp(rightZ, 1)) / rad,
    };
    if (!this.center || this.center.angle !== angle) this.reset();
    this.pitch = delta(this.center.pitch, this.pose.pitch);
    this.roll = this.pose.roll - this.center.roll;
    this.yaw = a == null || this.center.a == null ? 0 : delta(this.center.heading, heading);
    return true;
  }

  move({acceleration, accelerationIncludingGravity: total, timeStamp}) {
    if (!this.pose || !acceleration) return;
    const {x,y,z} = acceleration;
    if (![x,y,z,timeStamp].every(Number.isFinite)) return;
    const dt = (timeStamp - this.lastTime) / 1000;
    const first = this.lastTime == null;
    this.lastTime = timeStamp;
    if (first || dt <= 0 || dt > 0.12) {
      this.samples = 0;
      this.velocity.fill(0);
      return;
    }

    this.samples++;
    // Compare measured gravity with the orientation-derived upward vector.
    // Core Motion and other browsers can report opposite accelerometer signs.
    const {a,b,g} = this.pose;
    const sb = Math.sin(b), cb = Math.cos(b), sg = Math.sin(g), cg = Math.cos(g);
    if (total && [total.x,total.y,total.z].every(Number.isFinite)) {
      const projection = -(total.x-x)*cb*sg + (total.y-y)*sb + (total.z-z)*cb*cg;
      if (Math.abs(projection) > 7 && Math.abs(projection) < 12) {
        this.sign = Math.sign(projection);
      }
    }
    const az = ((a ?? 0) - this.center.heading) * rad;
    const right = cg*x + sg*z;
    const normal = cg*z - sg*x;
    const forward = cb*y - sb*normal;
    const accel = [
      Math.cos(az)*right - Math.sin(az)*forward,
      -Math.sin(az)*right - Math.cos(az)*forward,
      sb*y + cb*normal,
    ];

    // Coast through the midpoint of a stroke. Reset each axis independently
    // so wiggling sideways cannot sustain drift in reach or height.
    for (let i = 0; i < 3; i++) {
      const previous = this.velocity[i];
      const input = this.sign * clamp(accel[i], 8);
      const moving = Math.abs(input) > (previous ? 0.055 : 0.12);
      this.quiet[i] = moving ? 0 : this.quiet[i] + dt;
      const next = (previous + (moving ? input * dt : 0)) * Math.exp(-0.24 * dt);
      this.velocity[i] = this.quiet[i] > 0.18 ? 0 : clamp(next, 0.8);
      this.position[i] = clamp(this.position[i] + dt * (previous + this.velocity[i]) / 2, 0.13);
    }
    return true;
  }
}
