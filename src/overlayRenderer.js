// Lightweight 2D Overlay Renderer:
// Now that the 3D mug, 3D brushed stainless-steel barista pitcher, 3D gravity milk inside the pitcher,
// and 3D parabolic milk stream are ALL raymarched in WebGL2, this overlay ONLY renders:
// - Optional subtle 3D-projected Ghost Target Guide lying flat on the coffee surface
// - Tiny subtle aim dot when not pouring

import { cupLocalToViewportNorm, cupScreenToViewportNorm } from './cup3d.js';

export class OverlayRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.dpr = 1;
    this.cssW = 800;
    this.cssH = 800;
  }

  resize(cssW, cssH, dpr) {
    this.dpr = dpr;
    this.cssW = Math.max(1, cssW);
    this.cssH = Math.max(1, cssH);
    const pw = Math.max(1, Math.round(this.cssW * dpr));
    const ph = Math.max(1, Math.round(this.cssH * dpr));
    if (this.canvas.width !== pw || this.canvas.height !== ph) {
      this.canvas.width = pw;
      this.canvas.height = ph;
    }
  }

  viewportNormToPx(nx, ny) {
    return [nx * this.canvas.width, ny * this.canvas.height];
  }

  render({ pour, floatFactor, level, showGuide, fillLevel, cupAngle = 0 }) {
    const ctx = this.ctx;
    const stageW = this.canvas.width;
    const stageH = this.canvas.height;
    ctx.clearRect(0, 0, stageW, stageH);

    // 1. Optional subtle Ghost Target Guide projected cleanly onto the 3D coffee plane
    if (showGuide && level && level.drawGuide) {
      const [cNx, cNy] = cupLocalToViewportNorm(0, 0, this.cssW, this.cssH, fillLevel, cupAngle);
      const [xNx, xNy] = cupLocalToViewportNorm(1, 0, this.cssW, this.cssH, fillLevel, cupAngle);
      const [yNx, yNy] = cupLocalToViewportNorm(0, 1, this.cssW, this.cssH, fillLevel, cupAngle);

      const [cx, cy] = this.viewportNormToPx(cNx, cNy);
      const [xx, xy] = this.viewportNormToPx(xNx, xNy);
      const [yx, yy] = this.viewportNormToPx(yNx, yNy);

      const guideR = 100;
      const a = (xx - cx) / guideR;
      const b = (xy - cy) / guideR;
      const c = (yx - cx) / guideR;
      const d = (yy - cy) / guideR;

      ctx.save();
      ctx.globalAlpha = 0.65;
      ctx.transform(a, b, c, d, cx, cy);
      level.drawGuide(ctx, guideR * 0.90, fillLevel);
      ctx.restore();
    }

    // 2. Subtle aim indicator on the coffee surface when not pouring
    if (!pour.active) {
      const screenCx = pour.screenCx ?? pour.cx;
      const screenCy = pour.screenCy ?? pour.cy;
      const [impNx, impNy] = cupScreenToViewportNorm(screenCx, screenCy, this.cssW, this.cssH, fillLevel);
      const [impX, impY] = this.viewportNormToPx(impNx, impNy);
      const refSize = Math.min(stageW, stageH) * 0.62;
      const isFloating = floatFactor > 0.45;
      const flowSetting = Math.max(0.18, Math.min(1.0, pour.flowSetting ?? 0.76));
      const baseR = (0.0055 + 0.0105 * flowSetting) * refSize;

      ctx.save();
      ctx.beginPath();
      ctx.ellipse(impX, impY, baseR, baseR * 0.62, 0, 0, Math.PI * 2);
      ctx.strokeStyle = isFloating
        ? 'rgba(255, 248, 236, 0.42)'
        : 'rgba(240, 178, 114, 0.42)';
      ctx.lineWidth = Math.max(1.2, refSize * 0.0024);
      if (!isFloating) {
        ctx.setLineDash([refSize * 0.007, refSize * 0.006]);
      }
      ctx.stroke();
      ctx.restore();
    }
  }
}
