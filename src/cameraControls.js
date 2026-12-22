import { CAMERA_PRESETS } from './physicsConfig.js';
import { updateCameraFromPhysics } from './cup3d.js';

const INTRO_MS = 2350;

// The sliders, keyboard and camera button all edit the same values.
export function currentPreset(physics) {
  return CAMERA_PRESETS.find(({elev, azim, zoom}) =>
    elev === physics.camElevationDeg && azim === physics.camAzimuthDeg && zoom === physics.camZoom
  );
}

export function createCameraControls({gameView, physics, pitcher, onChange}) {
  const button = document.getElementById('btnCamera');
  const notice = document.getElementById('cameraNotice');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let noticeTimer;
  let introStart = null;

  function startIntro() {
    if (reducedMotion.matches || pitcher.gyroActive) return;
    introStart = performance.now();
    gameView.classList.add('entering');
  }

  function finishIntro() {
    if (introStart === null) return;
    introStart = null;
    gameView.classList.remove('entering');
    updateCameraFromPhysics(physics);
  }

  function advanceIntro(now) {
    if (introStart === null) return;
    const t = Math.max(0, (now - introStart) / INTRO_MS);
    if (t >= 1 || reducedMotion.matches || pitcher.gyroActive) return finishIntro();
    updateCameraFromPhysics(physics, 1 - t*t*(3 - 2*t));
  }

  // Restore the gameplay projection before the controller raycasts a click.
  gameView.addEventListener('pointerdown', finishIntro, true);
  gameView.addEventListener('wheel', finishIntro, {capture:true, passive:true});
  window.addEventListener('keydown', finishIntro, true);

  const atTip = () => pitcher.gyroActive && (pitcher.followTip || pitcher.mugView);
  const name = () => pitcher.mugView ? 'Mug top-down' : atTip() ? 'Pitcher tip' : currentPreset(physics)?.label ?? 'Custom';

  function syncButton() {
    if (!button) return;
    const title = 'Switch camera angle · ' + name();
    if (button.title === title) return;
    button.title = title;
    button.setAttribute('aria-label', title);
  }

  function select(preset) {
    finishIntro();
    if (pitcher.gyroActive) {
      if (pitcher.dualWorld) {
        pitcher.mugView = !preset;
        pitcher.followTip = false;
      } else {
        pitcher.followTip = !preset;
      }
    }
    if (preset) {
      physics.camElevationDeg = preset.elev;
      physics.camAzimuthDeg = preset.azim;
      physics.camZoom = preset.zoom;
      updateCameraFromPhysics(physics);
    }
    onChange();
  }

  button?.addEventListener('click', () => {
    const index = atTip() ? -1 : CAMERA_PRESETS.indexOf(currentPreset(physics));
    const next = CAMERA_PRESETS[index + 1];
    // Only motion tracking supports the tip camera.
    select(next ?? (pitcher.gyroActive ? null : CAMERA_PRESETS[0]));
    if (notice) {
      notice.textContent = name();
      notice.hidden = false;
      clearTimeout(noticeTimer);
      noticeTimer = setTimeout(() => { notice.hidden = true; }, 1100);
    }
  });

  function reset() {
    finishIntro();
    clearTimeout(noticeTimer);
    if (notice) notice.hidden = true;
  }

  return { startIntro, advanceIntro, finishIntro, select, syncButton, reset };
}
