// Interactive, mode-aware 5-step Pour Tutorial coach.
// Detects real player gestures (aim, high base pour, low white bloom, wiggle, high pull-through cut)
// and adapts instructions automatically to ARKit 1:1, Two-iPhone, Phone Tilt, Touch, or Desktop.

export const TUTORIAL_STEPS = [
  {
    id: 'aim',
    title: 'Aim Over the Cup',
    hint: {
      arkit: 'Move your iPhone left, right, forward, and back—the cup moves 1:1 with your hand. Tap ⌖ anytime to recenter.',
      dual: 'Move either iPhone in 3D to aim over the coffee, and tilt or spin the Mug phone in your cup hand.',
      gyro: 'Drag anywhere on the screen to aim the spout dot across the coffee.',
      touch: 'Drag your finger across the cup to move the pitcher spout.',
      desktop: 'Move your mouse across the mug to aim the pitcher spout.',
    },
    goal: 'Move across the cup',
  },
  {
    id: 'highPour',
    title: 'High Pour: Set the Base',
    hint: {
      arkit: 'Keep your phone high (> 5 cm) and tilt the top edge away from you to pour. High milk dives under the crema.',
      dual: 'Hold the Pitcher phone high (> 5 cm) above the Mug and tilt forward to pour beneath the crema.',
      gyro: 'Tap High (or pinch two fingers), then tilt the top edge away from you to pour under the crema.',
      touch: 'Tap High (or pinch two fingers), then hold & drag to pour under the crema.',
      desktop: 'Hold W / ↑ to lift high, then hold Left Click to pour milk underneath the crema.',
    },
    goal: 'Pour high to warm the base',
  },
  {
    id: 'lowFoam',
    title: 'Dip Low: Float White Foam',
    hint: {
      arkit: 'Lower your phone within 2.5 cm of the coffee and tilt forward—crisp white microfoam now floats on top!',
      dual: 'Lower the Pitcher (or raise the Mug) within 2.5 cm and tilt forward to bloom crisp white foam!',
      gyro: 'Tap Low (or spread two fingers), then tilt forward to grow a bright white circle.',
      touch: 'Tap Low (or spread two fingers), then hold still at center to bloom a bright white circle.',
      desktop: 'Hold S / ↓ to dip low (< 2"), then hold Left Click at the center to bloom a white circle.',
    },
    goal: 'Bloom white foam on top',
  },
  {
    id: 'wiggle',
    title: 'Wiggle for Ripples',
    hint: {
      arkit: 'Stay low (< 2.5 cm) and gently wiggle your hand side to side while pouring to ripple the foam.',
      dual: 'Stay low (< 2.5 cm) and wiggle the Pitcher phone gently left and right while pouring.',
      gyro: 'Stay low and drag side to side while tilting to ripple the white foam.',
      touch: 'Stay low and wiggle your finger left and right to ripple the foam.',
      desktop: 'Stay low, hold Left Click, and tap A / D (or wiggle the mouse left-right) to ripple the foam.',
    },
    goal: 'Wiggle left & right while low',
  },
  {
    id: 'cut',
    title: 'Lift High & Cut Through',
    hint: {
      arkit: 'Lift your phone high (> 5 cm) and pull straight across the white foam while pouring to slice a sharp heart tip!',
      dual: 'Lift the Pitcher high (> 5 cm) and pull straight through the white foam to cut a clean tip!',
      gyro: 'Tap High (or pinch) and drag straight through the white foam while pouring to cut a crisp tip.',
      touch: 'Tap High (or pinch) and drag straight across the white foam to cut a crisp tip.',
      desktop: 'Hold Space (or Right Click / W) to lift high, then drag straight through the white foam to cut a sharp tip.',
    },
    goal: 'Pull high across the foam',
  },
];

export class TutorialCoach {
  constructor() {
    this.reset();
  }

  reset() {
    this.active = false;
    this.index = 0;
    this.completed = false;
    this._resetStepMetrics();
  }

  start() {
    this.reset();
    this.active = true;
  }

  stop() {
    this.active = false;
  }

  _resetStepMetrics() {
    this.progress = 0;
    this._lastX = null;
    this._lastY = null;
    this._aimTravel = 0;
    this._highSeconds = 0;
    this._lowSeconds = 0;
    this._wiggleSwings = 0;
    this._wiggleDir = 0;
    this._wiggleAnchorX = null;
    this._cutTravel = 0;
  }

  currentStep() {
    if (!this.active || this.completed) return null;
    return TUTORIAL_STEPS[this.index] || null;
  }

  skipStep() {
    if (!this.active || this.completed) return false;
    return this._advance();
  }

  _advance() {
    this.index++;
    this._resetStepMetrics();
    if (this.index >= TUTORIAL_STEPS.length) {
      this.completed = true;
      this.progress = 1;
      return 'complete';
    }
    return 'step';
  }

  /**
   * Update live tutorial progress from one simulation frame.
   * Returns null | 'step' | 'complete'.
   */
  update(dt, pour, floatFactor) {
    if (!this.active || this.completed || !pour) return null;
    const step = TUTORIAL_STEPS[this.index];
    if (!step) return null;

    const x = pour.screenCx ?? pour.cx ?? 0;
    const y = pour.screenCy ?? pour.cy ?? 0;
    const dx = this._lastX == null ? 0 : x - this._lastX;
    const dy = this._lastY == null ? 0 : y - this._lastY;
    const dist = Math.hypot(dx, dy);
    this._lastX = x;
    this._lastY = y;

    const pouring = !!(pour.active && !pour.releasing && pour.flow > 0.08);
    const isHigh = floatFactor < 0.28;
    const isLow = floatFactor > 0.65;

    if (step.id === 'aim') {
      if (dist > 0.002 && dist < 0.5) this._aimTravel += dist;
      this.progress = Math.min(1, this._aimTravel / 0.45);
      if (this._aimTravel >= 0.45) return this._advance();
      return null;
    }

    if (step.id === 'highPour') {
      if (pouring && isHigh) this._highSeconds += dt;
      this.progress = Math.min(1, this._highSeconds / 0.65);
      if (this._highSeconds >= 0.65) return this._advance();
      return null;
    }

    if (step.id === 'lowFoam') {
      if (pouring && isLow) this._lowSeconds += dt;
      this.progress = Math.min(1, this._lowSeconds / 0.70);
      if (this._lowSeconds >= 0.70) return this._advance();
      return null;
    }

    if (step.id === 'wiggle') {
      if (pouring && isLow) {
        if (this._wiggleAnchorX == null) this._wiggleAnchorX = x;
        const deltaX = x - this._wiggleAnchorX;
        if (deltaX > 0.075 && this._wiggleDir <= 0) {
          this._wiggleDir = 1;
          this._wiggleAnchorX = x;
          this._wiggleSwings++;
        } else if (deltaX < -0.075 && this._wiggleDir >= 0) {
          this._wiggleDir = -1;
          this._wiggleAnchorX = x;
          this._wiggleSwings++;
        }
      }
      this.progress = Math.min(1, this._wiggleSwings / 3);
      if (this._wiggleSwings >= 3) return this._advance();
      return null;
    }

    if (step.id === 'cut') {
      if (pouring && isHigh && dist > 0.002 && dist < 0.5) {
        this._cutTravel += dist;
      }
      this.progress = Math.min(1, this._cutTravel / 0.38);
      if (this._cutTravel >= 0.38) return this._advance();
      return null;
    }

    return null;
  }
}

export function resolveControlMode({ dualWorld, world, gyroActive, phone }) {
  if (dualWorld) return 'dual';
  if (world) return 'arkit';
  if (gyroActive) return 'gyro';
  if (phone) return 'touch';
  return 'desktop';
}
