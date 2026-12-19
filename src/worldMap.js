// Candy-Crush-style Latte Art World Map & Persistent 5-Star Progression
// Progression rule: earn >= 3 of 5 stars on Level N to unlock Level N+1!

import { CAMPAIGN_LEVELS } from './levels.js';
import { buildTargetMask, drawMaskAsLatte } from './scoring.js';

const STORAGE_KEY = 'cremaLab_worldProgress_v1';

export class ProgressionStore {
  constructor() {
    this.starsById = {};
    this.load();
  }

  load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          this.starsById = parsed.starsById || {};
        }
      }
    } catch {
      this.starsById = {};
    }
  }

  save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ starsById: this.starsById }));
    } catch {
      // Ignore private-mode storage errors
    }
  }

  getBestStars(levelId) {
    return this.starsById[levelId] || 0;
  }

  recordStars(levelId, stars) {
    const prev = this.getBestStars(levelId);
    const improved = stars > prev;
    if (improved) {
      this.starsById[levelId] = stars;
      this.save();
    }
    return improved;
  }

  isUnlocked(index) {
    if (index <= 0) return true;
    const prevLevel = CAMPAIGN_LEVELS[index - 1];
    const needed = prevLevel.minStarsToPass ?? 3;
    return this.getBestStars(prevLevel.id) >= needed;
  }

  getHighestUnlockedIndex() {
    let highest = 0;
    for (let i = 0; i < CAMPAIGN_LEVELS.length; i++) {
      if (this.isUnlocked(i)) highest = i;
    }
    return highest;
  }

  getTotalStars() {
    return CAMPAIGN_LEVELS.reduce((sum, lvl) => sum + this.getBestStars(lvl.id), 0);
  }

  getMaxStars() {
    return CAMPAIGN_LEVELS.length * 5;
  }

  resetAll() {
    this.starsById = {};
    this.save();
  }
}

/**
 * Renders the winding Candy-Crush-style vertical Café World Map
 * (Level 1 at bottom -> ascending up to Level 5 Swan at the crown!)
 */
export function renderWorldMap({ containerEl, totalStarsEl, progress, onSelectLevel, onLockedTap }) {
  totalStarsEl.textContent = `★ ${progress.getTotalStars()} / ${progress.getMaxStars()}`;
  containerEl.innerHTML = '';

  const count = CAMPAIGN_LEVELS.length;
  // Normalized horizontal S-curve positions (percentage of map width) from bottom (Lv 1) to top (Lv 5)
  const xCoordsPct = [50, 26, 72, 30, 56];
  const rowGap = 150;
  const padTop = 76;
  const padBottom = 86;
  const mapHeight = padTop + padBottom + (count - 1) * rowGap;

  const canvasWrap = document.createElement('div');
  canvasWrap.className = 'map-canvas';
  canvasWrap.style.height = `${mapHeight}px`;

  // Compute node positions (Level 1 at bottom -> Level 5 at top!)
  const points = CAMPAIGN_LEVELS.map((_, i) => {
    const xPct = xCoordsPct[i % xCoordsPct.length];
    const yPx = mapHeight - padBottom - i * rowGap;
    return { xPct, yPx };
  });

  // 1. SVG Winding Coffee Trail connecting every level node
  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('class', 'map-path-svg');
  svg.setAttribute('viewBox', `0 0 100 ${mapHeight}`);
  svg.setAttribute('preserveAspectRatio', 'none');

  for (let i = 0; i < count - 1; i++) {
    const p1 = points[i];
    const p2 = points[i + 1];
    const midY = (p1.yPx + p2.yPx) / 2;
    const d = `M ${p1.xPct} ${p1.yPx} C ${p1.xPct} ${midY}, ${p2.xPct} ${midY}, ${p2.xPct} ${p2.yPx}`;

    const unlockedNext = progress.isUnlocked(i + 1);

    // Outer road shadow
    const roadBg = document.createElementNS(svgNS, 'path');
    roadBg.setAttribute('d', d);
    roadBg.setAttribute('class', unlockedNext ? 'trail-glow' : 'trail-locked-bg');
    svg.appendChild(roadBg);

    // Main winding path stroke
    const road = document.createElementNS(svgNS, 'path');
    road.setAttribute('d', d);
    road.setAttribute('class', unlockedNext ? 'trail-unlocked' : 'trail-locked');
    svg.appendChild(road);
  }
  canvasWrap.appendChild(svg);

  // 2. Decorative café bean / steam motifs floating subtly on the map
  const highestUnlocked = progress.getHighestUnlockedIndex();

  // 3. Level Nodes along the winding path
  CAMPAIGN_LEVELS.forEach((lvl, idx) => {
    const pt = points[idx];
    const unlocked = progress.isUnlocked(idx);
    const stars = progress.getBestStars(lvl.id);
    const passed = stars >= (lvl.minStarsToPass ?? 3);
    const isCurrent = unlocked && idx === highestUnlocked && !passed;

    const node = document.createElement('button');
    node.type = 'button';
    node.className = `map-node ${unlocked ? 'is-unlocked' : 'is-locked'} ${passed ? 'is-passed' : ''} ${isCurrent ? 'is-current' : ''}`;
    node.style.left = `${pt.xPct}%`;
    node.style.top = `${pt.yPx}px`;
    node.dataset.levelId = lvl.id;
    node.setAttribute('aria-label', `Level ${lvl.number}: ${lvl.name}${unlocked ? '' : ' (Locked)'}`);

    // Miniature ceramic cup preview showing the level's latte art silhouette!
    const cupDisc = document.createElement('div');
    cupDisc.className = 'node-cup';

    const thumb = document.createElement('canvas');
    thumb.width = 96;
    thumb.height = 96;
    const mask = buildTargetMask(lvl, 96);
    drawMaskAsLatte(thumb, mask, 96);
    cupDisc.appendChild(thumb);

    const numBadge = document.createElement('span');
    numBadge.className = 'node-num';
    numBadge.textContent = String(lvl.number);
    cupDisc.appendChild(numBadge);

    if (!unlocked) {
      const lockOverlay = document.createElement('div');
      lockOverlay.className = 'node-lock';
      lockOverlay.textContent = '🔒';
      cupDisc.appendChild(lockOverlay);
    } else if (isCurrent) {
      const playTag = document.createElement('span');
      playTag.className = 'node-play-tag';
      playTag.textContent = 'PLAY';
      cupDisc.appendChild(playTag);
    }

    const label = document.createElement('div');
    label.className = 'node-label';
    label.innerHTML = `<strong>${lvl.name}</strong>`;

    const starRow = document.createElement('div');
    starRow.className = 'node-stars';
    for (let s = 1; s <= 5; s++) {
      const sp = document.createElement('span');
      sp.className = s <= stars ? 'star-lit' : 'star-dim';
      sp.textContent = '★';
      starRow.appendChild(sp);
    }

    node.append(cupDisc, label, starRow);

    node.addEventListener('click', () => {
      if (!unlocked) {
        node.classList.remove('shake');
        void node.offsetWidth;
        node.classList.add('shake');
        onLockedTap(lvl, CAMPAIGN_LEVELS[idx - 1]);
        return;
      }
      onSelectLevel(lvl);
    });

    canvasWrap.appendChild(node);
  });

  containerEl.appendChild(canvasWrap);

  // Smoothly scroll so the player's current frontier level is centered in view!
  requestAnimationFrame(() => {
    const activePt = points[highestUnlocked];
    if (activePt) {
      const targetScroll = Math.max(0, activePt.yPx - containerEl.clientHeight * 0.56);
      containerEl.scrollTo({ top: targetScroll, behavior: 'smooth' });
    }
  });
}
