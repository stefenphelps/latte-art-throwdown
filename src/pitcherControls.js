// Unified Realistic Pitcher Control System:
// Desktop:
//   - Mouse position -> aims pitcher over the 3D coffee surface
//   - Hold Left-Click -> tips pitcher forward to pour milk (release to stop)
//   - W / S or ArrowUp / ArrowDown (or Space) -> vertical pitcher height (high dive <-> low float)
//   - A / D or ArrowLeft / ArrowRight -> horizontal left/right swing for crisp Rosetta wiggles
//   - Scroll Wheel or 1 / 2 / 3 (plus Shift=heavy, C/Alt=fine trickle) -> pour flow rate / stream thickness
//   - Drag mug ceramic rim/handle (or Q / E) -> rotate cup 360°
// Phone: tilt for flow, drag to aim, spread to lower, pinch to lift.
import { WorldMotion } from './worldMotion.js';
import { DualWorldMotion } from './dualWorldMotion.js';
import { PhoneMotion } from './phoneMotion.js';

import { raycastViewportToCoffee } from './cup3d.js';

export class PitcherController {
  constructor(stageEl, physics, callbacks = {}) {
    this.el = stageEl;
    this.physics = physics;
    this.onStateChange = callbacks.onStateChange || (() => {});
    this.onGyroError = callbacks.onGyroError || (() => {});
    this.onFirstPour = callbacks.onFirstPour || (() => {});

    this.streamAge = 0;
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
    this.height = 0.80;             // 0 = 0.1" (close float), 1 = 6.0" (high dive/cut)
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
    this._trickleDown = false;
    this._keysHeld = new Set();
    this._activePointerId = null;

    this._touches = new Map();

    // Tilt controls
    this.gyroSupported = typeof window !== 'undefined' && 'DeviceOrientationEvent' in window;
    this.gyroActive = false;
    this.followTip = true;
    this.mugView = false;
    this.motion = new PhoneMotion();
    this._gyroSession = 0;
    this._drag = null;

    this._bindEvents();
  }

  _bindEvents() {
    const el = this.el;

    el.addEventListener('contextmenu', (e) => e.preventDefault());

    el.addEventListener('pointerdown', (e) => {
      if (this.world || this.dualWorld) return;
      // Ignore clicks on floating corner icon buttons & docks
      if (e.target && e.target.closest && e.target.closest('button, label, input, #turnCup, #touchHeight, #pourDock, #serveDock, aside, .modal-card')) {
        return;
      }
      if (e.button === 2) {
        this._rightMouseDown = true;
        this._updateTargetHeight();
        return;
      }
      e.preventDefault();
      try {
        el.setPointerCapture(e.pointerId);
      } catch (_) {}

      if (e.pointerType === 'touch') {
        if (this._touches.size >= 2) return;
        this._touches.set(e.pointerId, {x:e.clientX, y:e.clientY});
        if (this._touches.size === 2) {
          this._span = this._touchSpan();
          const {width,height} = el.getBoundingClientRect();
          this._heightTravel = Math.max(100, Math.min(width,height)*0.42);
          return;
        }
      }
      this._activePointerId = e.pointerId;
      if (this.mode === 'gyro') {
        this._pointerDown = true;
        const {width, height} = el.getBoundingClientRect();
        // Relative travel keeps the same gain as the tip camera moves and zooms.
        this._drag = {x: e.clientX, y: e.clientY, scale: 2 / Math.max(1, Math.min(width, height))};
        return;
      }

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
      this.onFirstPour();
      this.onStateChange();
    });

    el.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') {
        const point = this._touches.get(e.pointerId);
        if (!point) return;
        point.x = e.clientX;
        point.y = e.clientY;
        if (this._touches.size === 2) {
          // Freeze aim and rotation. Incremental travel lets the user
          // reverse immediately after reaching either height limit.
          const span = this._touchSpan();
          this.setBaseHeight(this.baseHeightSetting + (this._span-span)/this._heightTravel);
          this._span = span;
          return;
        }
      }
      if (this._activePointerId !== null && this._activePointerId !== e.pointerId) return;
      if (e.target.closest?.('button, input, label, #turnCup, #touchHeight, #pourDock, #serveDock')) return;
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

      if (this.mode === 'pointer' && !this._drag) {
        this._updatePointerCoords(e);
      } else if (this._drag) {
        const drag = this._drag;
        const x = this.targetCx + (e.clientX - drag.x) * drag.scale;
        const y = this.targetCy + (e.clientY - drag.y) * drag.scale;
        const limit = Math.max(1, Math.hypot(x, y) / 0.86);
        this.targetCx = x / limit;
        this.targetCy = y / limit;
        drag.x = e.clientX;
        drag.y = e.clientY;
      }
    });

    const endPointer = (e) => {
      if (e.pointerType === 'touch') {
        if (!this._touches.delete(e.pointerId)) return;
        if (this._touches.size === 1) {
          // Either finger may lift first. Resume from the surviving finger
          // without snapping the target or the rim to its screen position.
          const [id,point] = this._touches.entries().next().value;
          this._activePointerId = id;
          if (this._isRotatingCup) {
            const raw = this._eventToRawCupCoords({clientX:point.x,clientY:point.y});
            this._rotDragStartPointerAngle = Math.atan2(raw.cy,raw.cx);
            this._rotDragStartCupAngle = this.targetCupAngle;
          } else {
            const {width,height} = el.getBoundingClientRect();
            this._drag = {...point, scale:2 / Math.max(1,Math.min(width,height))};
          }
          return;
        }
      }
      if (e.button === 2) {
        this._rightMouseDown = false;
        this._updateTargetHeight();
        return;
      }
      if (this._activePointerId !== null && e.pointerId !== this._activePointerId) return;
      if (
        this.mode === 'pointer' &&
        !this._drag &&
        !this._isRotatingCup &&
        e.pointerType !== 'touch' &&
        Number.isFinite(e.clientX)
      ) {
        this._updatePointerCoords(e);
      }
      this._clearGesture();
      this.onStateChange();
    };

    el.addEventListener('pointerup', endPointer);
    el.addEventListener('pointercancel', endPointer);
    el.addEventListener('lostpointercapture', endPointer);

    // Scroll wheel smoothly adjusts pour flow rate / stream thickness (fine trickle 18% <-> heavy pour 100%)
    el.addEventListener(
      'wheel',
      (e) => {
        if (this.mode !== 'pointer') return;
        e.preventDefault();
        const delta = -Math.sign(e.deltaY) * 0.08;
        this.setDesktopFlow(this.desktopFlowSetting + delta);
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
      if (this.el.closest?.('[hidden]') || document.activeElement?.tagName === 'INPUT') return;
      if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        this._spaceDown = true;
        this._updateTargetHeight();
      } else if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        this._shiftDown = true;
      } else if (e.code === 'KeyC' || e.code === 'AltLeft' || e.code === 'AltRight') {
        this._trickleDown = true;
      } else if (e.code === 'Digit1') {
        this.setDesktopFlow(0.30); // Fine trickle (Swan neck, Butterfly antennae, tiny accent dots)
      } else if (e.code === 'Digit2') {
        this.setDesktopFlow(0.76); // Normal barista pour (Dot, Heart, Tulip, Rosetta)
      } else if (e.code === 'Digit3') {
        this.setDesktopFlow(1.00); // Heavy surge (big blooms, pushing stacks, dramatic high cuts)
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
      } else if (e.code === 'KeyC' || e.code === 'AltLeft' || e.code === 'AltRight') {
        this._trickleDown = false;
      }
    });

    this._onDeviceOrientation = (e) => {
      const angle = window.screen?.orientation?.angle ?? window.orientation ?? 0;
      if (!this.motion.orient(e, angle)) return;
      if (!this.gyroActive) {
        clearTimeout(this._gyroTimeout);
        this.gyroActive = true;
        this.mode = 'gyro';
        this._clearGesture();
        this.targetHeight = this.baseHeightSetting;
        this._wiggleX = 0;
        this.onStateChange();
      }
    };
  }

  _clearGesture() {
    if (this._isRotatingCup) this.el.classList.remove('is-rotating');
    this._isRotatingCup = false;
    this._pointerDown = false;
    this._activePointerId = null;
    this._drag = null;
    this._touches.clear();
  }

  _touchSpan() {
    const [a,b] = this._touches.values();
    return Math.hypot(a.x-b.x,a.y-b.y);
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
    const quickLift = this.mode === 'pointer' && (this._spaceDown || this._rightMouseDown);
    this.targetHeight = quickLift ? 0.85 : this.baseHeightSetting;
    this.onStateChange();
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
    this.desktopFlowSetting = Math.max(0.18, Math.min(1.0, val));
    this.onStateChange();
  }

  enableWorldMode() {
    this.dualWorld = null;
    this.world = new WorldMotion();
    this.mode = 'gyro';
    this.gyroActive = true;
    this.followTip = true;
    this.mugView = false;
    this._wiggleX = 0;
    this.calibrateGyro();
    this.onStateChange();
  }

  enableDualWorldMode() {
    this.world = null;
    this.dualWorld = new DualWorldMotion();
    this.mode = 'gyro';
    this.gyroActive = true;
    this.followTip = false;
    this.mugView = true;
    this._wiggleX = 0;
    this.calibrateGyro();
    this.onStateChange();
  }

  async enableGyroMode() {
    if (!this.gyroSupported) {
      this.onGyroError('Device orientation sensors are not available on this browser.');
      return false;
    }
    if (this.gyroActive) return true;
    const session = ++this._gyroSession;
    try {
      const orientation = await (window.DeviceOrientationEvent.requestPermission?.() ?? 'granted');
      if (session !== this._gyroSession) return false;
      if (orientation !== 'granted') {
        this.onGyroError('Orientation permission was declined. Touch controls are still available.');
        return false;
      }
      this.motion = new PhoneMotion();
      window.addEventListener('deviceorientation', this._onDeviceOrientation, true);
      this._gyroTimeout = setTimeout(() => {
        if (!this.gyroActive && session === this._gyroSession) {
          this.disableGyroMode();
          this.onGyroError('No orientation readings. Check motion access and use HTTPS.');
        }
      }, 2500);
      return true;
    } catch {
      this.onGyroError('Could not start motion controls. Check motion access and use HTTPS.');
      return false;
    }
  }

  disableGyroMode() {
    this.world = null;
    this.dualWorld = null;
    this._gyroSession++;
    clearTimeout(this._gyroTimeout);
    window.removeEventListener('deviceorientation', this._onDeviceOrientation, true);
    this.gyroActive = false;
    this.followTip = true;
    this.mugView = false;
    this.mode = 'pointer';
    this._clearGesture();
    this.flow = 0;
    this.targetHeight = this.baseHeightSetting;
    this.onStateChange();
  }

  calibrateGyro() {
    this.motion.reset();
    this.world?.reset();
    this.dualWorld?.resetCalibration();
    this._clearGesture();
    this.isPouring = false;
    this.targetCx = 0;
    this.targetCy = 0.04;
    this.flow = 0;
  }

  resetPosition() {
    this.calibrateGyro();
    this.locked = false;
    this.cx = this.prevCx = this.targetCx;
    this.cy = this.prevCy = this.targetCy;
    this._wiggleX = 0;
    this._targetWiggleX = 0;
    this.vx = 0;
    this.vy = 0;
    this.streamAge = 0;
    this.desktopFlowSetting = 0.76;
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

    const pose = this.dualWorld
      ? this.dualWorld.read(performance.now())
      : this.world?.read(performance.now());
    if (pose?.height != null) {
      this.targetCx = pose.cx;
      this.targetCy = pose.cy;
      this.height = this.targetHeight = pose.height;
    }
    if (pose?.cupAngle != null) {
      this.cupAngle = this.targetCupAngle = pose.cupAngle;
    }
    let desiredFlow = 0;
    const wasPouring = this.isPouring;

    if (this.mode === 'gyro' && this.gyroActive) {
      const pitch = pose ? pose.pitch ?? 0 : this.motion.pitch;
      const paused = pose && pose.status !== 'tracking';
      if (paused) this.flow = 0;
      const tilt = (pitch - 4.5) * this.physics.gyroTiltSensitivity / 27;
      desiredFlow = this.locked || paused ? 0 : Math.max(0, Math.min(1, tilt));
      if (!this.isPouring && desiredFlow > 0.03) this.onFirstPour();
      this.isPouring = !this.locked && desiredFlow > 0.03;
    } else {
      this.isPouring = !this.locked && this._pointerDown;
      let flowTarget = this.desktopFlowSetting;
      if (this._trickleDown) {
        flowTarget = 0.30;
      } else if (this._shiftDown) {
        flowTarget = Math.min(1.0, this.desktopFlowSetting + 0.24);
      }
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

    const posFollow = this.gyroActive ? 1 : 1 - Math.exp(-(this.isPouring ? 26 : 42) * safeDt);
    this.cx += (combinedX - this.cx) * posFollow;
    this.cy += (combinedY - this.cy) * posFollow;

    // Moving a dry pitcher through the air before starting a new pour imparts no momentum to the coffee.
    if (!wasPouring && this.isPouring && this.flow === 0) {
      this.vx = 0;
      this.vy = 0;
    }
    const rawVx = (this.cx - this.prevCx) / safeDt;
    const rawVy = (this.cy - this.prevCy) / safeDt;
    const velSmooth = 1 - Math.exp(-22 * safeDt);
    this.vx += (rawVx - this.vx) * velSmooth;
    this.vy += (rawVy - this.vy) * velSmooth;

    // Snappy press & ultra-crisp release so tiny Butterfly dots & Swan heads snap off with ZERO accidental tail!
    const flowRateSpeed = desiredFlow > this.flow ? 28 : 48;
    this.flow += (desiredFlow - this.flow) * (1 - Math.exp(-flowRateSpeed * safeDt));
    if (this.flow < 0.012) this.flow = 0;
    if (this.isPouring) this.streamAge += safeDt;
    else if (!this.flow) this.streamAge = 0;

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
      tipView: this.gyroActive && this.followTip && !this.mugView,
      mugView: this.gyroActive && this.mugView,
      dual: !!this.dualWorld,
      mugTiltDeg: pose?.mugTiltDeg ?? null,
      tracking: pose?.status,
      pitchDegrees: pose?.pitch,
      active: this.flow > 0.015,
      releasing: !this.isPouring && this.flow > 0.015,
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
      streamAge: this.streamAge,
      flowSetting: this.desktopFlowSetting,
      height: this.height,
      fillLevel,
    };
  }
}
