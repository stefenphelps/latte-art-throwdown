// Shared geometry & tunable milk physics configuration

export const MUG_LAYOUT = {
  // Normalized canvas coordinates [0..1] for the cup stage (centered for 360° handle rotation)
  centerX: 0.50,
  centerY: 0.50,
  liquidRadius: 0.348,
  rimOuterRadius: 0.398,
  // Simulation texture UV radius for the liquid circle
  simCupRadius: 0.47,
  // Physical pitcher height range (in inches above coffee surface)
  minHeightInches: 0.5,
  maxHeightInches: 6.0,
  // Max automatic barista cup tilt at initial espresso shot (levels to 0° as cup fills!)
  maxCupTiltDeg: 36,
};

export const INITIAL_FILL = 0.36; // Fresh double espresso shot base

/**
 * Automatic barista cup tilt: starts tilted toward the pitcher at 36% fill
 * and smoothly levels to 0° by 96% fill!
 * Returns { tiltNorm (0..1), tiltDeg (0..36), tiltSquash (0.90..1.0) }
 */
export function computeAutoCupTilt(fillLevel) {
  const progress = Math.max(0, Math.min(1, (fillLevel - INITIAL_FILL) / (0.96 - INITIAL_FILL)));
  // Gentle ease-out so the mug levels gracefully as it nears the brim
  const tiltNorm = Math.pow(1 - progress, 1.15);
  const tiltDeg = tiltNorm * MUG_LAYOUT.maxCupTiltDeg;
  const tiltSquash = 1.0 - 0.10 * tiltNorm;
  return { tiltNorm, tiltDeg, tiltSquash };
}

export function heightNormToInches(hNorm) {
  return MUG_LAYOUT.minHeightInches + Math.max(0, Math.min(1, hNorm)) * (MUG_LAYOUT.maxHeightInches - MUG_LAYOUT.minHeightInches);
}

export function inchesToHeightNorm(inches) {
  return Math.max(
    0,
    Math.min(1, (inches - MUG_LAYOUT.minHeightInches) / (MUG_LAYOUT.maxHeightInches - MUG_LAYOUT.minHeightInches))
  );
}

export const DEFAULT_PHYSICS = {
  // Fluid rheology (laminar silky microfoam tuned to 6-panel winged tulip dynamics)
  viscosity: 0.32,          // Silky viscous shear coupling across concentric foam ribbons
  damping: 2.30,            // Crisp settling between stacked tulip pours
  vorticity: 0.48,          // Gentle laminar curl without chaotic turbulence

  // Pour dynamics
  expansionPush: 1.55,      // Clean radial bloom (perfect round Dot when still, crisp crescents when stacking)
  streamMomentum: 0.14,     // Subtle resting spout flow (ramps automatically when pushing forward into stacks!)
  pullDrag: 0.92,           // Responsive wiggle & sharp pinched Heart/Tulip cut
  pourRadius: 0.036,        // Crisp stream footprint in sim UV space

  // Height / Buoyancy
  // 0.29 norm ≈ 2.1 inches above coffee surface: must get within ~2 inches for foam to float!
  floatHeightCutoff: 0.29,  // Height below which milk floats as crisp white microfoam (~2.1")
  foamRichness: 0.96,       // Density/opacity rate of white microfoam deposition
  fillSpeed: 0.112,         // Cup fill rate per second at 100% low flow (allows full 4-stack tulip!)

  // Live 3D Camera Angle (over-the-left-shoulder barista view: bottom pitcher never blocks the coffee!)
  camElevationDeg: 48,      // 18° low side-angle .. 76° overhead
  camAzimuthDeg: -32,       // Peeks past left side of bottom pitcher so spout, stream & coffee stay 100% visible!
  camZoom: 1.54,            // Balanced framing for centered mug + bottom-approaching pitcher

  // Gyroscope & compass ergonomics
  gyroTiltSensitivity: 1.0, // Pitch forward sensitivity (flow speed)
  gyroRollSensitivity: 1.15,// Wrist roll + compass yaw sensitivity (X-axis wiggle)
  gyroCompassBlend: 0.45,   // Blend compass yaw (alpha) into X wiggle alongside wrist roll (gamma)
};

export const PHYSICS_PRESETS = {
  silky: {
    label: 'Silky Microfoam',
    values: { ...DEFAULT_PHYSICS },
  },
  flatWhite: {
    label: 'Velvet Flat White',
    values: {
      ...DEFAULT_PHYSICS,
      viscosity: 0.20,
      damping: 1.65,
      vorticity: 1.95,
      expansionPush: 1.35,
      streamMomentum: 0.42,
      pullDrag: 1.85,
      pourRadius: 0.028,
      floatHeightCutoff: 0.24,
      foamRichness: 0.88,
    },
  },
  cappuccino: {
    label: 'Thick Cappuccino',
    values: {
      ...DEFAULT_PHYSICS,
      viscosity: 0.58,
      damping: 3.1,
      vorticity: 0.75,
      expansionPush: 0.92,
      streamMomentum: 0.22,
      pullDrag: 1.25,
      pourRadius: 0.042,
      floatHeightCutoff: 0.38,
      foamRichness: 1.0,
    },
  },
  practice: {
    label: 'Slow-Mo Practice',
    values: {
      ...DEFAULT_PHYSICS,
      viscosity: 0.36,
      damping: 2.5,
      expansionPush: 1.0,
      fillSpeed: 0.085,
      floatHeightCutoff: 0.34,
    },
  },
};

export const CAMERA_PRESETS = [
  { id: 'youtube', label: 'Barista 48°', elev: 48, azim: -32, zoom: 1.54 },
  { id: 'low', label: 'Low 32°', elev: 32, azim: -38, zoom: 1.56 },
  { id: 'classic', label: 'Side 40°', elev: 40, azim: -44, zoom: 1.52 },
  { id: 'overhead', label: 'Top 68°', elev: 68, azim: -16, zoom: 1.46 },
];

export const CAMERA_SLIDERS = [
  {
    key: 'camElevationDeg',
    label: 'Camera Tilt Angle',
    min: 18,
    max: 76,
    step: 1,
    desc: 'Lower = cinematic side angle showing mug & pitcher depth; higher = overhead view.',
  },
  {
    key: 'camAzimuthDeg',
    label: 'Side Orbit Angle',
    min: -55,
    max: 55,
    step: 1,
    desc: 'Orbit camera left or right around the mug and pitcher.',
  },
  {
    key: 'camZoom',
    label: 'Camera Zoom',
    min: 1.35,
    max: 2.35,
    step: 0.02,
    desc: 'Frame tighter on the mug or pull back to show more counter and pitcher.',
  },
];

export const PHYSICS_SLIDERS = [
  {
    key: 'viscosity',
    label: 'Milk Viscosity',
    min: 0.05,
    max: 0.9,
    step: 0.01,
    desc: 'Higher = thicker, creamier shear coupling between adjacent foam layers.',
  },
  {
    key: 'damping',
    label: 'Settling Friction',
    min: 0.8,
    max: 5.0,
    step: 0.05,
    desc: 'How quickly the latte comes to a glossy rest after you stop pouring.',
  },
  {
    key: 'expansionPush',
    label: 'Bloom Expansion',
    min: 0.3,
    max: 2.8,
    step: 0.05,
    desc: 'Radial push that wraps earlier blobs into crescents (key for tulips & rosettas).',
  },
  {
    key: 'streamMomentum',
    label: 'Forward Pour Jet',
    min: 0.0,
    max: 1.2,
    step: 0.02,
    desc: 'Directional forward momentum from pitcher angle that curls heart lobes.',
  },
  {
    key: 'pullDrag',
    label: 'Wiggle & Pull Drag',
    min: 0.4,
    max: 3.0,
    step: 0.05,
    desc: 'How strongly spout movement drags leaves sideways and cuts the final tail.',
  },
  {
    key: 'vorticity',
    label: 'Edge Curl (Vorticity)',
    min: 0.0,
    max: 4.5,
    step: 0.05,
    desc: 'Delicate swirling along foam/crema edges.',
  },
  {
    key: 'pourRadius',
    label: 'Spout Stream Width',
    min: 0.018,
    max: 0.065,
    step: 0.002,
    desc: 'Footprint radius of the microfoam stream landing on the surface.',
  },
  {
    key: 'floatHeightCutoff',
    label: 'Foam Float Cutoff',
    min: 0.14,
    max: 0.55,
    step: 0.01,
    desc: 'Spout height below this (~2 in default) floats white foam; higher dives under crema.',
  },
  {
    key: 'fillSpeed',
    label: 'Cup Fill Speed',
    min: 0.05,
    max: 0.25,
    step: 0.005,
    desc: 'How fast the mug fills while pouring.',
  },
  {
    key: 'gyroTiltSensitivity',
    label: 'Gyro Pitch Sensitivity',
    min: 0.5,
    max: 2.0,
    step: 0.05,
    desc: 'Phone forward-tilt sensitivity for pour flow rate.',
  },
  {
    key: 'gyroRollSensitivity',
    label: 'Gyro Wiggle Sensitivity',
    min: 0.5,
    max: 2.2,
    step: 0.05,
    desc: 'Phone wrist-roll / compass sensitivity for rosetta side-to-side wiggle.',
  },
  {
    key: 'gyroCompassBlend',
    label: 'Compass Yaw Assist',
    min: 0.0,
    max: 1.0,
    step: 0.05,
    desc: 'How much compass horizontal sweep (alpha) blends with wrist roll (gamma) on phones.',
  },
];
