// Use only the elevation of the screen's top edge. Heading and translation
// never feed the pitcher position. Re-zero when the display rotates.
export class PhoneMotion {
  constructor() {
    this.reset();
  }

  reset() {
    this.center = this.pose;
    this.pitch = 0;
  }

  orient({beta, gamma}, angle = 0) {
    if (!Number.isFinite(beta) || !Number.isFinite(gamma)) return false;
    const rad = Math.PI / 180;
    const b = beta * rad;
    const topZ = Math.cos(angle * rad) * Math.sin(b)
      - Math.sin(angle * rad) * Math.cos(b) * Math.sin(gamma * rad);
    const elevation = Math.asin(Math.max(-1, Math.min(1, topZ))) / rad;
    this.pose = {angle, elevation};
    if (this.center?.angle !== angle) this.reset();
    this.pitch = this.center.elevation - elevation;
    return true;
  }
}
