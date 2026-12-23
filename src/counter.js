import { paintWall } from './cafeWall.js';

function motif(ctx, symbol, color) {
  ctx.save();
  ctx.fillStyle = ctx.strokeStyle = color;
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  const path = d => ctx.fill(new Path2D(d));
  const line = d => ctx.stroke(new Path2D(d));
  const dot = (x,y,r) => {
    ctx.beginPath();
    ctx.arc(x,y,r,0,Math.PI*2);
    ctx.fill();
  };
  switch (symbol) {
    case 'gas':
      path('M-34 -9Q-10 -15 0 -2Q13 -17 35 -13Q15 -9 6 4L-5 11Q-8 -1 -34 -9');
      break;
    case 'star':
      path('M0 -27L7 -9L28 -8L12 5L17 25L0 13L-17 25L-12 5L-28 -8L-7 -9Z');
      break;
    case 'tiger':
      path('M-32 -20L-4 -7L-26 -9ZM32 -20L4 -7L26 -9ZM-30 -4L-6 5L-25 7ZM30 -4L6 5L25 7ZM-10 12H10L0 24Z');
      break;
    case 'bolt': path('M-1 -28H22L5 -5H21L-14 32L-6 6H-22Z'); break;
    case 'wave':
      for (const y of [-14,0,14]) line('M-31 '+y+'q15 -16 31 0t31 0');
      break;
    case 'paw':
      dot(0,9,14);
      for (const x of [-22,-8,8,22]) dot(x,Math.abs(x)-26,6);
      break;
    case 'peaks': line('M-36 17L-12 -13L10 17M-2 0L14 -22L38 17H-36'); break;
    case 'tail': path('M-7 27C-45 -9 6 -5 18 -32Q37 -3 9 3L14 9L6 9Q-5 8 -7 27'); break;
    case 'skull':
      line('M-10 -9Q-31 -13 -31 -32M10 -9Q31 -13 31 -32M-24 -15L-21 -27M24 -15L21 -27');
      path('M-17 -8Q0 -23 17 -8L14 5L5 24H-5L-14 5Z');
      ctx.fillStyle='#18131b';
      dot(-8,0,4); dot(8,0,4); dot(0,14,2);
      break;
    case 'gem': line('M-30 0L0 -27L30 0L0 27ZM-16 0L0 -14L16 0L0 14Z'); break;
  }
  ctx.restore();
}

// Counter artwork is painted once per visit in hundredths of a world unit.
export function paintCounter(shop, mark) {
  const {accent, sign, theme, surface, bag, ink, origin, symbol} = shop;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1024;
  const ctx = canvas.getContext('2d');
  ctx.translate(512,512);
  ctx.scale(1024/1200,1024/1200);
  const block = (x,y,w,h,r,fill,stroke) => {
    ctx.beginPath();
    ctx.roundRect(x,y,w,h,r);
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) {
      ctx.lineWidth=2.5;
      ctx.strokeStyle=stroke;
      ctx.stroke();
    }
  };
  if (surface) {
    ctx.fillStyle=surface;
    ctx.fillRect(-600,-600,1200,1200);
    ctx.save();
    ctx.globalAlpha = 0.11;
    if (['starbucks','tiger','foxtail','buddy','lab'].includes(theme)) {
      for(let y=-600;y<600;y+=80) {
        block(-600,y,1200,2,0,'#391e20');
        for(let i=0;i<25;i++) {
          const x = -600+((i*223+y*55+36000)%1200);
          block(x,y+((i*13)%73)+3,20+(i*7)%148,1.5,1,i%3?'#481d19':'#fff8c7');
        }
      }
    } else if (theme === 'onyx') {
      for(let i=0;i<2800;i++) {
        ctx.fillStyle = i%2 ? '#282628' : '#af8e38';
        ctx.fill(new Path2D('M'+((i*337)%1200-600)+' '+((i*i*37+i*27)%1200-600)+'l6 -3l-2 7Z'));
      }
    } else {
      for(let y=-600;y<600;y+=96) {
        for(let x=-600;x<600;x+=96) {
          if (theme === 'perc' || theme === 'valor') {
            ctx.save();
            ctx.translate(x+(y%192===-24?48:0),y);
            ctx.scale(0.4,0.4);
            motif(ctx,symbol,theme==='perc'?bag:ink);
            ctx.restore();
          } else block(x,y,96,96,6,'#ffffff',bag);
        }
      }
    }
    ctx.restore();
    // Beyond the texture the shader clamps to the last texel. Fade the
    // pattern out before that edge so individual marks never stretch.
    for (let side=0;side<4;side++) {
      const fade = ctx.createLinearGradient(0,-600,0,-510);
      fade.addColorStop(0,surface);
      fade.addColorStop(0.1,surface);
      fade.addColorStop(1,surface+'00');
      ctx.fillStyle=fade;
      ctx.fillRect(-600,-600,1200,90);
      ctx.rotate(Math.PI/2);
    }
  }

  for (const [x,y,a] of [[-186,109,0.4],[-159,126,1.1],[-222,118,-0.48],[244,-76,0.31],[267,-92,1.6],[169,-202,1.7]]) {
    ctx.save();
    ctx.translate(x,y);
    ctx.rotate(a);
    block(-8,-12,16,27,8,'#70402a','#402c35');
    ctx.strokeStyle='#e4a564';
    ctx.stroke(new Path2D('M-1 -10C8 -2 -8 5 1 12'));
    ctx.restore();
  }
  return {
    table: canvas,
    bag: paintLabel(bag,ink,origin,symbol,sign,theme,mark),
    ...paintWall(theme,accent,ink,motif),
  };
}

// This texture wraps the front panel of the standing pouch. Leave a solid
// border for the shader to sample on the creased sides and sealed edges.
function paintLabel(bag,ink,origin,symbol,sign,theme,mark) {
  const label = document.createElement('canvas');
  label.width = 512;
  label.height = 768;
  const ctx = label.getContext('2d');
  ctx.fillStyle = bag;
  ctx.fillRect(0,0,label.width,label.height);
  ctx.translate(256,376);
  ctx.scale(3.26,3.26);
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(-52,-76,104,142,7);
  ctx.stroke();
  ctx.fillStyle = ink;
  ctx.textAlign='center';
  ctx.font='bold 9px Verdana,sans-serif';
  ctx.fillText(origin,0,-58,86);
  if (mark?.naturalWidth) {
    const width = Math.min(theme==='perc'?116:92,72*mark.naturalWidth/mark.naturalHeight);
    const height = width*mark.naturalHeight/mark.naturalWidth;
    ctx.drawImage(mark,-width/2,-14-height/2,width,height);
  } else {
    ctx.save();
    ctx.translate(0,-28);
    ctx.scale(0.65,0.65);
    motif(ctx,symbol,ink);
    ctx.restore();
    ctx.font = theme==='retro'?'italic bold 18px Georgia':'900 18.5px Georgia';
    ctx.fillText(theme==='gothic'?'HAGGARD':sign,0,17,90);
  }
  ctx.font='bold 9px Verdana,sans-serif';
  ctx.fillText('WHOLE BEAN',0,48,86);
  if (theme==='retro') ['#17495f','#892617','#d34f34','#db8716'].forEach((c,i)=>{ ctx.fillStyle=c; ctx.fillRect(-51,22+i*4.5,102,4.5); });
  return label;
}
