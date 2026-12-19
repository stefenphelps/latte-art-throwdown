// Lightweight 2D Overlay Renderer:
// Now that the 3D mug, 3D brushed stainless-steel barista pitcher, 3D gravity milk inside the pitcher,
// and 3D parabolic milk stream are ALL raymarched in WebGL2, this overlay ONLY renders:
// - Optional subtle 3D-projected Ghost Target Guide lying flat on the coffee surface
// - Projected landing reticle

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

    // Project the same surface point used by the stream, including in tip view.
    const [nx,ny] = cupScreenToViewportNorm(pour.screenCx ?? pour.cx, pour.screenCy ?? pour.cy,
      this.cssW, this.cssH, fillLevel);
    const radius = pour.active ? 11 + 6*pour.flow : 11;
    ctx.save();
    ctx.translate(nx*stageW, ny*stageH);
    ctx.scale(this.dpr,this.dpr);
    ctx.globalAlpha = pour.active ? 0.68 : 0.96;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i=0; i<4; i++) {
      const angle = i*Math.PI/2;
      ctx.moveTo(radius*Math.cos(angle+0.24),radius*Math.sin(angle+0.24));
      ctx.arc(0,0,radius,angle+0.24,angle+Math.PI/2-0.24);
    }
    if (!pour.active) {
      ctx.moveTo(1.6,0);
      ctx.arc(0,0,1.6,0,Math.PI*2);
    }
    ctx.strokeStyle = '#40231eba';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.strokeStyle = floatFactor > 0.45 ? '#fffdf1' : '#ffdc83';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }
}
