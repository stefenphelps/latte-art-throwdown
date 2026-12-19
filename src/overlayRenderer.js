// Keep the landing marker independent of the campaign artwork.
import { cupScreenToViewportNorm } from './cup3d.js';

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

  render({ pour, floatFactor, fillLevel }) {
    const ctx = this.ctx;
    const stageW = this.canvas.width;
    const stageH = this.canvas.height;
    ctx.clearRect(0, 0, stageW, stageH);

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
