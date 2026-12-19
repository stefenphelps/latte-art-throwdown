// Resize only the 3D view. The milk textures, aim marker and UI keep their
// own resolution, so a slow GPU never changes the result of a pour.
const pixelBudgets = [360000, 550000, 800000];

export class MobileRenderScale {
  tier = pixelBudgets.length - 1;
  elapsed = 0;
  frames = 0;
  slow = 0;
  healthy = 0;

  ratio(width, height, deviceRatio) {
    return Math.min(deviceRatio, Math.sqrt(pixelBudgets[this.tier] / (width * height)));
  }

  // Use complete seconds of activity and hysteresis to avoid flickering
  // between sizes on a single late frame, app switch or level load.
  sample(ms) {
    if (ms <= 0 || ms > 200) return false;
    this.elapsed += ms;
    this.frames++;
    if (ms > 22) this.slow++;
    if (this.elapsed < 1000) return false;
    const fraction = this.slow / this.frames;
    this.elapsed = this.frames = this.slow = 0;
    this.healthy = fraction < 0.05 ? this.healthy + 1 : 0;
    if (fraction > 0.25 && this.tier > 0) this.tier--;
    else if (this.healthy >= 5 && this.tier < pixelBudgets.length - 1) this.tier++;
    else return false;
    this.healthy = 0;
    return true;
  }
}
