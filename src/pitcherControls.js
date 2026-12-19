// Unified Realistic Pitcher Control System:
// Desktop:
//   - Mouse position -> aims pitcher over the 3D coffee surface
//   - Hold Left-Click -> tips pitcher forward to pour milk (release to stop)
//   - W / S or ArrowUp / ArrowDown (or Scroll Wheel / Space) -> vertical pitcher height (high dive <-> low float)
//   - A / D or ArrowLeft / ArrowRight -> horizontal left/right swing for crisp Rosetta wiggles
//   - Drag mug ceramic rim/handle (or Q / E) -> rotate cup 360°
// Phone (Gyroscope + Compass):
//   - Forward pitch -> pour speed | Roll + Compass yaw -> X wiggle | Hold screen -> dip low (<2")

import { raycastViewportToCoffee } from './cup3d.js';

export class PitcherController {
  constructor(stageEl, physics, callbacks = {}) {
    this.el = stageEl;
    this.physics = physics;
    this.onStateChange = callbacks.onStateChange || (() => {});
    this.onGyroError = callbacks.onGyroError || (() => {});
    this.onFirstPour = callbacks.onFirstPour || (() => {});

    this.mode = 'pointer'; // 'pointer' | 'gyro'

    // Smoothed physical spout state in Screen Cup Space [-1..1] (+X right, +Y down)
    this.cx = 0;
    this.cy = 0.04;
    this.prevCx = 0;
    this.prevCy = 0.04;
    this.targetCx = 0;
    this.targetCy = 0.04;
    this.vx = 0;
    this.vy = 0;

    // Horizontal keyboard wiggle offset (A/D or Left/Right) added smoothly on top of mouse X
    this._wiggleX = 0;
    this._targetWiggleX = 0;

    // Pitcher heading (default pointing forward/up into cup)
    this.headingX = 0;
    this.headingY = -1;

    // Pour state — starts HIGH (~4.8") just like real baristas setting the crema base,
    // press S / ArrowDown to dip within 2" for white microfoam, W / ArrowUp to lift high & cut!
    this.locked = false;
    this.isPouring = false;
    this.flow = 0;
    this.desktopFlowSetting = 0.78; // Sweet-spot barista flow (forgiving & realistic)
    this.height = 0.80;             // 0 = 0.5" (close float), 1 = 6.0" (high dive/cut)
    this.targetHeight = 0.80;
    this.baseHeightSetting = 0.80;
    this._currentFill = 0.36;

    // Cup rotation (clockwise screen radians: 0 = handle at 3 o'clock)
    this.cupAngle = 0;
    this.targetCupAngle = 0;
    this._isRotatingCup = false;
    this._rotDragStartPointerAngle = 0;
    this._rotDragStartCupAngle = 0;

    // Pointer / keyboard inputs
    this._pointerDown = false;
    this._rightMouseDown = false;
    this._spaceDown = false;
    this._shiftDown = false;
    this._keysHeld = new Set();
    this._activePointerId = null;

    // Gyroscope & compass sensor state
    this.gyroSupported = typeof window !== 'undefined' && 'DeviceOrientationEvent' in window;
    this.gyroActive = false;
    this.rawAlpha = 0;
    this.rawBeta = 55;
    this.rawGamma = 0;
    this.calAlpha = 0;
    this.calBeta = 55;
    this.calGamma = 0;
    this._hasFirstGyroReading = false;
    this.relPitchDeg = 0;
    this.relRollDeg = 0;
    this.relYawDeg = 0;

    this._bindEvents();
  }

  _bindEvents() {
    const el = this.el;

    el.addEventListener('contextmenu', (e) => e.preventDefault());

    el.addEventListener('pointerdown', (e) => {
      // Ignore clicks on floating corner icon buttons
      if (e.target && e.target.closest && e.target.closest('button, input, aside, .modal-card')) {
        return;
      }
      if (e.button === 2) {
        this._rightMouseDown = true;
        this._updateTargetHeight();
        return;
      }
      e.preventDefault();
      this._activePointerId = e.pointerId;
      try {
        el.setPointerCapture(e.pointerId);
      } catch (_) {}

      // Grabbing the outer ceramic mug rim or vertical handle spins the cup 360°!
      const raw = this._eventToRawCupCoords(e);
      if (raw.r > 0.98 && raw.r < 1.62) {
        this._isRotatingCup = true;
        this._pointerDown = false;
        this._rotDragStartPointerAngle = Math.atan2(raw.cy, raw.cx);
        this._rotDragStartCupAngle = this.targetCupAngle;
        this.el.classList.add('is-rotating');
        return;
      }

      this._isRotatingCup = false;
      this._pointerDown = true;
      this._updatePointerCoords(e);
      if (this.mode === 'gyro') {
        this.targetHeight = 0.08;
      }
      this.onFirstPour();
      this.onStateChange();
    });

    el.addEventListener('pointermove', (e) => {
      if (this._isRotatingCup) {
        const raw = this._eventToRawCupCoords(e);
        const curAngle = Math.atan2(raw.cy, raw.cx);
        const delta = curAngle - this._rotDragStartPointerAngle;
        this.targetCupAngle = this._rotDragStartCupAngle + delta;
        this.onStateChange();
        return;
      }

      if (!this._pointerDown && this.mode === 'pointer') {
        const raw = this._eventToRawCupCoords(e);
        this.el.classList.toggle('rim-hover', raw.r > 0.98 && raw.r < 1.62);
      }

      if (this.mode === 'pointer') {
        this._updatePointerCoords(e);
      } else if (this.mode === 'gyro' && this._pointerDown) {
        const { cy } = this._eventToCupCoords(e);
        this.targetCy = Math.max(-0.78, Math.min(0.78, cy));
      }
    });

    const endPointer = (e) => {
      if (e.button === 2) {
        this._rightMouseDown = false;
        this._updateTargetHeight();
        return;
      }
      if (this._activePointerId !== null && e.pointerId !== this._activePointerId) return;
      if (this._isRotatingCup) {
        this._isRotatingCup = false;
        this.el.classList.remove('is-rotating');
      }
      this._pointerDown = false;
      this._activePointerId = null;
      if (this.mode === 'gyro') {
        this.targetHeight = 0.84;
      }
      this.onStateChange();
    };

    el.addEventListener('pointerup', endPointer);
    el.addEventListener('pointercancel', endPointer);

    // Scroll wheel also smoothly adjusts vertical pitcher height
    el.addEventListener(
      'wheel',
      (e) => {
        if (this.mode !== 'pointer') return;
        e.preventDefault();
        const delta = Math.sign(e.deltaY) * 0.08;
        this.setBaseHeight(this.baseHeightSetting + delta);
      },
      { passive: false }
    );

    // WASD & Arrow keys:
    //   W / ArrowUp    -> lift pitcher higher (dive / cut)
    //   S / ArrowDown  -> lower pitcher closer to coffee (float foam)
    //   A / ArrowLeft  -> swing pitcher left (wiggle!)
    //   D / ArrowRight -> swing pitcher right (wiggle!)
    //   Space          -> quick-lift high shortcut
    //   Q / E          -> rotate cup 45° CCW / CW
    window.addEventListener('keydown', (e) => {
      if (document.activeElement?.tagName === 'INPUT') return;
      if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        this._spaceDown = true;
        this._updateTargetHeight();
      } else if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        this._shiftDown = true;
      } else if (
        e.code === 'KeyW' ||
        e.code === 'KeyS' ||
        e.code === 'KeyA' ||
        e.code === 'KeyD' ||
        e.code === 'ArrowUp' ||
        e.code === 'ArrowDown' ||
        e.code === 'ArrowLeft' ||
        e.code === 'ArrowRight'
      ) {
        e.preventDefault();
        this._keysHeld.add(e.code);
      } else if (e.code === 'KeyQ') {
        this.rotateCupByDeg(-45);
      } else if (e.code === 'KeyE') {
        this.rotateCupByDeg(45);
      }
    });

    window.addEventListener('keyup', (e) => {
      this._keysHeld.delete(e.code);
      if (e.code === 'Space') {
        this._spaceDown = false;
        this._updateTargetHeight();
      } else if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        this._shiftDown = false;
      }
    });

    this._onDeviceOrientation = (e) => {
      if (e.beta == null || e.gamma == null) return;
      if (e.alpha != null) this.rawAlpha = e.alpha;
      this.rawBeta = e.beta;
      this.rawGamma = e.gamma;
      if (!this._hasFirstGyroReading) {
        this._hasFirstGyroReading = true;
        this.calibrateGyro();
      }
    };
  }

  _eventToRawCupCoords(e) {
    const rect = this.el.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / Math.max(rect.width, 1);
    const ny = (e.clientY - rect.top) / Math.max(rect.height, 1);
    const hit = raycastViewportToCoffee(
      nx,
      ny,
      Math.max(rect.width, 1),
      Math.max(rect.height, 1),
      this._currentFill,
      this.cupAngle
    );
    return { cx: hit.screenCx, cy: hit.screenCy, r: hit.rScreen };
  }

  _eventToCupCoords(e) {
    let { cx, cy, r } = this._eventToRawCupCoords(e);
    if (r > 0.86) {
      cx *= 0.86 / r;
      cy *= 0.86 / r;
    }
    return { cx, cy };
  }

  _updatePointerCoords(e) {
    const { cx, cy } = this._eventToCupCoords(e);
    this.targetCx = cx;
    this.targetCy = cy;
  }

  setCupAngleDeg(deg) {
    const rad = (deg * Math.PI) / 180;
    const diff = Math.atan2(Math.sin(rad - this.targetCupAngle), Math.cos(rad - this.targetCupAngle));
    this.targetCupAngle += diff;
    this.onStateChange();
  }

  rotateCupByDeg(deltaDeg) {
    this.targetCupAngle += (deltaDeg * Math.PI) / 180;
    this.onStateChange();
  }

  getCupAngleDeg() {
    const raw = ((this.targetCupAngle * 180) / Math.PI) % 360;
    return Math.round((raw + 360) % 360) % 360;
  }

  _updateTargetHeight() {
    if (this.mode === 'pointer') {
      if (this._spaceDown || this._rightMouseDown) {
        this.targetHeight = 0.85; // Quick lift HIGH (~5.2") for diving base / cutting
      } else {
        this.targetHeight = this.baseHeightSetting;
      }
      this.onStateChange();
    }
  }

  setBaseHeight(val) {
    this.baseHeightSetting = Math.max(0, Math.min(1, val));
    this._updateTargetHeight();
  }

  toggleLowHigh() {
    if (this.baseHeightSetting < this.physics.floatHeightCutoff) {
      this.setBaseHeight(0.84);
    } else {
      this.setBaseHeight(0.08);
    }
  }

  setDesktopFlow(val) {
    this.desktopFlowSetting = Math.max(0.15, Math.min(1, val));
    this.onStateChange();
  }

  async enableGyroMode() {
    if (!this.gyroSupported) {
      this.onGyroError('Device orientation sensors are not available on this browser.');
      return false;
    }
    try {
      if (typeof DeviceOrientationEvent.requestPermission === 'function') {
        const perm = await DeviceOrientationEvent.requestPermission();
        if (perm !== 'granted') {
          this.onGyroError('Motion sensor permission was declined.');
          return false;
        }
      }
      this._hasFirstGyroReading = false;
      window.addEventListener('deviceorientation', this._onDeviceOrientation, true);
      this.gyroActive = true;
      this.mode = 'gyro';
      this.targetHeight = 0.84;
      this.onStateChange();
      return true;
    } catch {
      this.onGyroError(
        'Could not start gyroscope. On iPhone/Android, open this page over HTTPS.'
      );
      return false;
    }
  }

  disableGyroMode() {
    if (this.gyroActive) {
      window.removeEventListener('deviceorientation', this._onDeviceOrientation, true);
      this.gyroActive = false;
    }
    this.mode = 'pointer';
    this.targetHeight = this.baseHeightSetting;
    this.onStateChange();
  }

  calibrateGyro() {
    this.calAlpha = this.rawAlpha;
    this.calBeta = this.rawBeta;
    this.calGamma = this.rawGamma;
    this.targetCx = 0;
    this.targetCy = 0.04;
  }

  resetPosition() {
    this.locked = false;
    this.cx = 0;
    this.cy = 0.04;
    this.prevCx = 0;
    this.prevCy = 0.04;
    this.targetCx = 0;
    this.targetCy = 0.04;
    this._wiggleX = 0;
    this._targetWiggleX = 0;
    this.vx = 0;
    this.vy = 0;
    this.flow = 0;
    this.isPouring = false;
    // Reset to realistic HIGH barista starting posture (~4.8") for fresh espresso shot
    this.baseHeightSetting = 0.80;
    this.targetHeight = 0.80;
    this.height = 0.80;
  }

  update(dt, fillLevel) {
    const safeDt = Math.max(0.001, Math.min(dt, 1 / 20));
    this._currentFill = fillLevel;
    this.prevCx = this.cx;
    this.prevCy = this.cy;

    // Desktop WASD / Arrow keys:
    //   W / ArrowUp    -> Lift pitcher higher (dive / cut)
    //   S / ArrowDown  -> Lower pitcher closer to coffee (float white foam)
    //   A / ArrowLeft  -> Smooth horizontal swing LEFT (for easy rhythmic Rosetta wiggles!)
    //   D / ArrowRight -> Smooth horizontal swing RIGHT
    if (this.mode === 'pointer') {
      const liftUp = this._keysHeld.has('KeyW') || this._keysHeld.has('ArrowUp');
      const dropDown = this._keysHeld.has('KeyS') || this._keysHeld.has('ArrowDown');
      const moveLeft = this._keysHeld.has('KeyA') || this._keysHeld.has('ArrowLeft');
      const moveRight = this._keysHeld.has('KeyD') || this._keysHeld.has('ArrowRight');

      const hSpeed = 2.05 * safeDt;
      if (liftUp) this.setBaseHeight(this.baseHeightSetting + hSpeed);
      if (dropDown) this.setBaseHeight(this.baseHeightSetting - hSpeed);

      if (moveLeft && !moveRight) {
        this._targetWiggleX = -0.24;
      } else if (moveRight && !moveLeft) {
        this._targetWiggleX = 0.24;
      } else {
        this._targetWiggleX = 0;
      }
      this._wiggleX += (this._targetWiggleX - this._wiggleX) * (1 - Math.exp(-20 * safeDt));
    }

    let desiredFlow = 0;

    if (this.mode === 'gyro' && this.gyroActive) {
      this.relPitchDeg = this.calBeta - this.rawBeta;
      this.relRollDeg = this.rawGamma - this.calGamma;
      this.relYawDeg = -(((this.rawAlpha - this.calAlpha + 540) % 360) - 180);

      const tiltSens = this.physics.gyroTiltSensitivity;
      const deadzone = 4.5;
      const span = 27.0 / Math.max(0.3, tiltSens);
      const rawTilt = (this.relPitchDeg - deadzone) / span;
      desiredFlow = this.locked ? 0 : Math.max(0, Math.min(1, rawTilt));

      const rollSens = this.physics.gyroRollSensitivity;
      const compassBlend = this.physics.gyroCompassBlend ?? 0.45;
      const combinedDeg = this.relRollDeg + this.relYawDeg * compassBlend;
      const maxAngle = 28.0 / Math.max(0.3, rollSens);
      this.targetCx = Math.max(-0.78, Math.min(0.78, combinedDeg / maxAngle));

      const r = Math.hypot(this.targetCx, this.targetCy);
      if (r > 0.84) {
        this.targetCx *= 0.84 / r;
        this.targetCy *= 0.84 / r;
      }

      this.isPouring = !this.locked && desiredFlow > 0.03;
    } else {
      this.isPouring = !this.locked && this._pointerDown;
      const flowTarget = this._shiftDown ? Math.min(1.0, this.desktopFlowSetting + 0.18) : this.desktopFlowSetting;
      desiredFlow = this.isPouring ? flowTarget : 0;
    }

    // Combine mouse target + smooth keyboard horizontal wiggle, gently clamped inside cup rim
    let combinedX = this.targetCx + this._wiggleX;
    let combinedY = this.targetCy;
    const combR = Math.hypot(combinedX, combinedY);
    if (combR > 0.86) {
      combinedX *= 0.86 / combR;
      combinedY *= 0.86 / combR;
    }

    const posFollow = 1 - Math.exp(-26 * safeDt);
    this.cx += (combinedX - this.cx) * posFollow;
    this.cy += (combinedY - this.cy) * posFollow;

    const rawVx = (this.cx - this.prevCx) / safeDt;
    const rawVy = (this.cy - this.prevCy) / safeDt;
    const velSmooth = 1 - Math.exp(-22 * safeDt);
    this.vx += (rawVx - this.vx) * velSmooth;
    this.vy += (rawVy - this.vy) * velSmooth;

    // Snappy liquid pour ramp so starting a high pull-through immediately engages the top Heart cleft!
    const flowRateSpeed = desiredFlow > this.flow ? 28 : 22;
    this.flow += (desiredFlow - this.flow) * (1 - Math.exp(-flowRateSpeed * safeDt));
    if (this.flow < 0.008) this.flow = 0;

    // Snappy vertical pitcher height so lifting HIGH immediately cuts & dives with zero stray foam
    this.height += (this.targetHeight - this.height) * (1 - Math.exp(-22 * safeDt));

    // Smooth stoneware cup rotation
    this.cupAngle += (this.targetCupAngle - this.cupAngle) * (1 - Math.exp(-15 * safeDt));

    // Pitcher heading in screen space
    const hx = this.vx * 0.16;
    const hy = -1.0 + this.vy * 0.08;
    const hLen = Math.hypot(hx, hy) || 1;
    this.headingX = hx / hLen;
    this.headingY = hy / hLen;

    // Transform screen-space spout kinematics into cup-local space (zero-loss under rotation!)
    const cosA = Math.cos(this.cupAngle);
    const sinA = Math.sin(this.cupAngle);
    const toLocal = (x, y) => [x * cosA + y * sinA, -x * sinA + y * cosA];

    const [localCx, localCy] = toLocal(this.cx, this.cy);
    const [localPrevCx, localPrevCy] = toLocal(this.prevCx, this.prevCy);
    const [localVx, localVy] = toLocal(this.vx, this.vy);
    const [localHeadX, localHeadY] = toLocal(this.headingX, this.headingY);

    return {
      active: this.flow > 0.015,
      cx: localCx,
      cy: localCy,
      prevCx: localPrevCx,
      prevCy: localPrevCy,
      vx: localVx,
      vy: localVy,
      headingX: localHeadX,
      headingY: localHeadY,
      screenCx: this.cx,
      screenCy: this.cy,
      cupAngle: this.cupAngle,
      flow: this.flow,
      height: this.height,
      fillLevel,
    };
  }
}
