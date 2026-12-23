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

  clear() {
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  render({ pour, floatFactor, fillLevel }) {
    const ctx = this.ctx;
    const stageW = this.canvas.width;
    const stageH = this.canvas.height;
    ctx.clearRect(0, 0, stageW, stageH);

    // Project the same surface point used by the stream, including in tip view and manual-tilt dual mode.
    const [nx, ny] = cupScreenToViewportNorm(
      pour.screenCx ?? pour.cx,
      pour.screenCy ?? pour.cy,
      this.cssW,
      this.cssH,
      fillLevel,
      pour.mugTiltDeg ?? null
    );
    const inFoamZone = floatFactor > 0.45;
    const nearFull = fillLevel >= 0.93;
    const radius = pour.active ? 11 + 6 * pour.flow : inFoamZone ? 10.5 : 12.5;
    ctx.save();
    ctx.translate(nx * stageW, ny * stageH);
    ctx.scale(this.dpr, this.dpr);
    ctx.globalAlpha = pour.active ? 0.72 : 0.96;
    ctx.lineCap = 'round';

    // Subtle soft glow ring when dipped into the sweet microfoam float zone
    if (inFoamZone) {
      ctx.beginPath();
      ctx.arc(0, 0, radius + 3.2, 0, Math.PI * 2);
      ctx.strokeStyle = nearFull ? 'rgba(235, 88, 66, 0.48)' : 'rgba(255, 251, 235, 0.34)';
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    // Reticle arcs: crisp closed-feeling quads when in Foam Zone; wider open amber brackets when High Dive/Cut
    const gap = inFoamZone ? 0.20 : 0.44;
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      const angle = i * (Math.PI / 2);
      ctx.moveTo(radius * Math.cos(angle + gap), radius * Math.sin(angle + gap));
      ctx.arc(0, 0, radius, angle + gap, angle + Math.PI / 2 - gap);
    }
    if (!pour.active) {
      const dotR = inFoamZone ? 2.4 : 1.5;
      ctx.moveTo(dotR, 0);
      ctx.arc(0, 0, dotR, 0, Math.PI * 2);
    }
    ctx.strokeStyle = '#381e19cc';
    ctx.lineWidth = 4.2;
    ctx.stroke();
    ctx.strokeStyle = nearFull ? '#ff8b73' : inFoamZone ? '#fffef5' : '#ffd573';
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.restore();
  }
}
