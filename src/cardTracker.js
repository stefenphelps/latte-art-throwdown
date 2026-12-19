// Track an unmarked white rectangle on a darker, horizontal table. All
// coordinates are local to a downsampled rear-camera frame. No storage.
const dot = (a,b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
const cross = ([x,y,z],[a,b,c]) => [y*c-z*b,z*a-x*c,x*b-y*a];
const minus = (a,b) => a.map((v,i) => v-b[i]);
const length = v => Math.hypot(...v);
const unit = v => v.map(x => x/length(v));

export function findCard({data,width:w,height:h}) {
  const n = w*h;
  const mask = new Uint8Array(n);
  const queue = new Int32Array(n);
  let mean = 0;
  for (let i=0; i<n; i++) {
    const k = 4*i;
    mask[i] = Math.min(data[k],data[k+1],data[k+2]);
    mean += mask[i];
  }
  const threshold = Math.max(100, mean/n + 38);
  for (let i=0; i<n; i++) mask[i] = mask[i] > threshold ? 1 : 0;

  // Four connected neighbors. Reject cropped regions, glare and shapes
  // that don't fill their quadrilateral before picking the largest card.
  let best = null, largest = n*0.012;
  for (let start=0; start<n; start++) {
    if (!mask[start]) continue;
    queue[0] = start;
    mask[start] = 0;
    let count=1, clipped=false;
    let tl, tr, br, bl, minSum=Infinity, maxSum=-Infinity, minDiff=Infinity, maxDiff=-Infinity;
    for (let k=0; k<count; k++) {
      const i = queue[k], x = i%w, y = Math.floor(i/w);
      if (x+y < minSum) { minSum=x+y; tl=[x,y]; }
      if (x+y > maxSum) { maxSum=x+y; br=[x,y]; }
      if (x-y < minDiff) { minDiff=x-y; bl=[x,y]; }
      if (x-y > maxDiff) { maxDiff=x-y; tr=[x,y]; }
      if (!x || !y || x===w-1 || y===h-1) { clipped=true; continue; }
      for (const j of [i-1,i+1,i-w,i+w]) {
        if (mask[j]) { mask[j]=0; queue[count++]=j; }
      }
    }
    if (clipped || count <= largest) continue;
    const corners = [tl,tr,br,bl];
    const area = 0.5*corners.reduce((sum,[x,y],i) => {
      const [u,v] = corners[(i+1)%4];
      return sum + x*v-y*u;
    },0);
    if (area < count*0.82 || area > count*1.08) continue;
    if (tr[0]-tl[0] < 20 || br[0]-bl[0] < 20 || bl[1]-tl[1] < 10 || br[1]-tr[1] < 10) continue;
    largest = count;
    best = corners;
  }
  return best;
}

// With the card parallel to the screen's horizontal axis, the two side
// edges meet at the horizon. Estimate focal length once at calibration.
export function lensForCard([tl,tr,br,bl], w,h, [ux,uy,uz]) {
  const far = tr[0]-tl[0], near = br[0]-bl[0];
  const top = h/2-(tl[1]+tr[1])/2, bottom = h/2-(bl[1]+br[1])/2;
  const estimate = (near*top-far*bottom)*uy / ((near-far)*uz);
  const span = Math.max(w,h);
  if (Math.abs(ux)<0.12 && near-far>=4 && estimate>0.55*span && estimate<1.35*span) return estimate;
  return 0.85*span;
}

// Intersect each camera ray with the table one unit below the lens.
// The measured width of the card supplies scale, so tipping the phone
// needn't move the virtual spout. Return camera position in card widths.
export function cardPose(corners,w,h,up,focal) {
  if (!corners || !up || up[2]<0.25) return null;
  const points = [];
  for (const [x,y] of corners) {
    const ray = [x-w/2,h/2-y,-focal];
    const down = -dot(ray,up);
    if (down < 0.18*focal) return null;
    points.push(ray.map(v => v/down));
  }
  const [tl,tr,br,bl] = points;
  const top = minus(tr,tl), bottom = minus(br,bl);
  const width = (length(top)+length(bottom))/2;
  const right = unit(top.map((x,i) => x+bottom[i]));
  const away = cross(up,right);
  const side = minus(tl,bl);
  const aspect = dot(side,away)/width;
  if (!(aspect>0.38 && aspect<1.2) || Math.abs(dot(unit(side),right))>0.23 ||
      length(minus(top,bottom)) > 0.2*width) return null;
  const center = tl.map((v,i) => (v+tr[i]+br[i]+bl[i])/4);
  return [-dot(center,right)/width,dot(center,away)/width,1/width];
}

export class CardTracker {
  constructor(video) {
    this.video = video;
    this.canvas = document.createElement('canvas');
    this.ctx = this.canvas.getContext('2d',{willReadFrequently:true});
    this.session = 0;
  }

  async start() {
    this.stop();
    const session = this.session;
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode:{exact:'environment'}, width:{ideal:640}, height:{ideal:480} },
      audio:false,
    });
    if (session !== this.session) {
      stream.getTracks().forEach(t => t.stop());
      return;
    }
    this.video.srcObject = stream;
    await this.video.play();
  }

  stop() {
    this.session++;
    this.video.srcObject?.getTracks().forEach(t => t.stop());
    this.video.srcObject = null;
    this.origin = this.sample = null;
    this.ctx.clearRect(0,0,this.canvas.width,this.canvas.height);
  }

  read(pose,now) {
    const v = this.video;
    if (!pose || v.readyState<2 || !v.videoWidth) return null;
    if (this.lastFrame !== v.currentTime && (!this.sample || now-this.sample.time>32)) {
      this.lastFrame = v.currentTime;
      const scale = 320/Math.max(v.videoWidth,v.videoHeight);
      const w = Math.round(v.videoWidth*scale), h = Math.round(v.videoHeight*scale);
      if (this.canvas.width!==w || this.canvas.height!==h) {
        this.canvas.width=w;
        this.canvas.height=h;
      }
      this.ctx.drawImage(v,0,0,w,h);
      const corners = findCard(this.ctx.getImageData(0,0,w,h));
      const focal = this.origin?.focal ?? (corners && lensForCard(corners,w,h,pose.up));
      const pos = cardPose(corners,w,h,pose.up,focal);
      if (pos && (!this.origin || this.origin.angle===pose.angle)) {
        this.sample = {pos,focal,angle:pose.angle,time:now};
      }
    }
    if (!this.sample || now-this.sample.time>180) return null;
    if (!this.origin) return this.sample.pos;
    // A typical folded sheet or index card is roughly 15 cm wide.
    return minus(this.sample.pos,this.origin.pos).map(x => x*0.15);
  }

  center() {
    if (!this.sample || performance.now()-this.sample.time>180) return false;
    this.origin = this.sample;
    return true;
  }
}
