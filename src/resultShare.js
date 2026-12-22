import {shopFor} from './shops.js';

export function resultCard(level, pour, {total, stars, passed, spilled}) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1080;
  const ctx = canvas.getContext('2d');
  const ink = '#422936';
  const paper = '#fff5dc';
  const shop = shopFor(level);

  function label(text, y, font, color = ink) {
    ctx.fillStyle = color;
    ctx.font = 'bold ' + font;
    ctx.textAlign = 'center';
    ctx.fillText(text, 540, y, 944);
  }
  function circle(x, y, radius, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = ink;
  ctx.fillRect(0, 0, 1080, 1080);
  ctx.fillStyle = paper;
  ctx.beginPath();
  ctx.roundRect(24, 24, 1032, 1032, 58);
  ctx.fill();
  const venue = level.number ? 'LEVEL ' + level.number + '  •  ' + shop.name.toUpperCase() : 'FREE POUR';
  label(venue, 96, '32px sans-serif', '#86503c');
  label(level.name, 184, '78px Georgia, serif');

  // Draw only the scored surface, independent of camera angle and HUD.
  circle(797, 503, 72, ink);
  circle(797, 503, 63, '#fff');
  circle(797, 503, 35, ink);
  circle(797, 503, 27, paper);
  circle(540, 513, 282, ink);
  circle(540, 498, 281, ink);
  circle(540, 498, 272, '#fff');
  // Crop the transparent edge of the small readback to a smooth rim.
  ctx.save();
  ctx.beginPath();
  ctx.arc(540, 498, 252, 0, Math.PI * 2);
  ctx.clip();
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(pour, 282, 240, 516, 516);
  ctx.restore();

  for (let i = 0; i < 5; i++) {
    const x = 540 + (i - 2) * 88;
    ctx.beginPath();
    for (let j = 0; j < 10; j++) {
      const angle = j * Math.PI / 5 - Math.PI / 2;
      const r = j % 2 ? 17 : 36;
      ctx.lineTo(x + r * Math.cos(angle), 852 + r * Math.sin(angle));
    }
    ctx.closePath();
    ctx.fillStyle = i < stars ? '#ffbc42' : paper;
    ctx.strokeStyle = ink;
    ctx.lineJoin = 'round';
    ctx.lineWidth = 5;
    ctx.fill();
    ctx.stroke();
  }
  const outcome = passed ? 'Passed' : 'Try again';
  label(spilled ? 'Spilled!' : total + '%  ·  ' + outcome, 949, '64px Georgia, serif', passed ? '#236658' : '#ac352d');
  label('Latte Art Throwdown', 1023, '42px Georgia, serif');
  return canvas;
}

export function prepareResultShare(level, pour, result) {
  const button = document.getElementById('btnShareResult');
  const status = document.getElementById('shareStatus');
  status.textContent = '';
  button.disabled = false;
  button.onclick = async function share() {
    status.textContent = '';
    try {
      // Keep the share call in the tap event so mobile browsers retain user activation.
      const png = resultCard(level, pour, result).toDataURL('image/png');
      const base64 = png.split(',')[1];
      const native = window.webkit?.messageHandlers?.shareResult;
      if (native) {
        native.postMessage(base64);
        return;
      }

      const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
      const file = new File([bytes], 'latte-art-throwdown-' + level.id + '.png', {type:'image/png'});
      if (navigator.share && navigator.canShare?.({files:[file]})) {
        button.disabled = true;
        try {
          await navigator.share({files:[file]});
          return;
        } catch (error) {
          if (error.name === 'AbortError' || button.onclick !== share) return;
        } finally {
          if (button.onclick === share) button.disabled = false;
        }
      }

      const link = document.createElement('a');
      link.download = file.name;
      link.href = png;
      link.click();
      status.textContent = 'Check your downloads for the image to share.';
    } catch {
      status.textContent = 'Could not create the image. Please try again.';
    }
  };
}
