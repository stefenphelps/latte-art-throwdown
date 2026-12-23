import { shops } from './shops.js';
import {baristas, sprite, shop, landscape} from './cafeArt.js';
import {sound} from './sound.js';
// Café trail and persistent 5-star progression
// Progression rule: earn >= 3 of 5 stars on Level N to unlock Level N+1!

import { CAMPAIGN_LEVELS } from './levels.js';
import { buildTargetMask, drawMaskAsLatte } from './scoring.js';

const STORAGE_KEY = 'cremaLab_worldProgress_v1';

export class ProgressionStore {
  constructor() {
    this.starsById = {};
    this.bestScoreById = {};
    this.load();
  }

  load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          this.starsById = parsed.starsById || {};
          this.bestScoreById = parsed.bestScoreById || {};
        }
      }
    } catch {
      this.starsById = {};
      this.bestScoreById = {};
    }
  }

  save() {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ starsById: this.starsById, bestScoreById: this.bestScoreById })
      );
    } catch {
      // Ignore private-mode storage errors
    }
  }

  getBestStars(levelId) {
    return this.starsById[levelId] || 0;
  }

  getBestScore(levelId) {
    return this.bestScoreById[levelId] || 0;
  }

  recordStars(levelId, stars, score = 0) {
    const prevStars = this.getBestStars(levelId);
    const prevScore = this.getBestScore(levelId);
    const starsImproved = stars > prevStars;
    const scoreImproved = score > prevScore;
    if (starsImproved) this.starsById[levelId] = stars;
    if (scoreImproved) this.bestScoreById[levelId] = score;
    if (starsImproved || scoreImproved) this.save();
    return starsImproved || scoreImproved;
  }

  getBaristaRank() {
    const stars = this.getTotalStars();
    if (stars >= 45) return 'Throwdown Champion';
    if (stars >= 35) return 'Head Roastmaster';
    if (stars >= 22) return 'Lead Barista';
    if (stars >= 10) return 'Café Barista';
    return 'Apprentice Barista';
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
    this.bestScoreById = {};
    this.save();
  }
}

let selected = 0;
let previousStop = -1;

export function baristaSprite() {
  return sprite(selected);
}
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function setupCasting(refresh) {
  const casting = document.getElementById('casting');
  const change = document.getElementById('changeBarista');
  const map = document.getElementById('mapView');
  const title = map.querySelector('.brand-title');
  let saved;
  try { saved = localStorage.getItem('crema.barista'); } catch {}
  const index = baristas.findIndex(b=>b.id===saved);
  if (index >= 0) selected = index;
  const applyBarista = () => {
    change.innerHTML = sprite(selected);
    if (title) title.textContent = baristas[selected].name;
  };
  applyBarista();
  casting.innerHTML = landscape() + `<div class="roster">
    <div class="eyebrow">★ &nbsp; Latte Art Throwdown &nbsp; ★</div>
    <h1 id="castingTitle">Pick your barista</h1>
    <p>Ten cafés. Ten pours. One apron.</p>
    <div class="auditions">${baristas.map((b,i)=>`
      <button class="candidate" style="--tint:${b.bg};--delay:${i*-0.48}s">
        ${sprite(i)}
        <strong>${b.name}</strong>
        <span class="cand-role">${b.role}</span>
        <span class="cand-bio">${b.bio}</span>
      </button>`).join('')}</div>
    </div>`;
  const options = casting.querySelectorAll('.candidate');
  let canDismiss = index >= 0;
  function show(fromUser = false) {
    map.inert = true;
    casting.hidden = false;
    if (fromUser) options[selected].focus({preventScroll:true});
  }
  function closeIfAllowed() {
    if (!canDismiss || casting.hidden) return;
    casting.hidden = true;
    map.inert = false;
    change.focus({preventScroll:true});
  }
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Escape' && !casting.hidden) closeIfAllowed();
  });
  change.onclick = () => show(true);
  options.forEach((option,i)=>option.onclick = () => {
    selected = i;
    canDismiss = true;
    try { localStorage.setItem('crema.barista',baristas[i].id); } catch {}
    sound('pick');
    applyBarista();
    casting.hidden = true;
    map.inert = false;
    previousStop = -1;
    refresh();
    change.focus({preventScroll:true});
  });
  if (index < 0 && !location.search.includes('bench')) show();
}

const tree = `<svg viewBox="0 0 48 70" aria-hidden="true">
  <ellipse cx="23" cy="63" rx="22" ry="6" fill="#53795744"/>
  <g stroke="#375445" stroke-width="2.5" stroke-linejoin="round">
    <path fill="#b97849" d="M20 50h8v13h-8z"/>
    <path fill="#3f9874" d="M24 3L5 33H13L2 54Q24 61 46 54L35 33H43Z"/>
    <path fill="#72b97b" d="M24 3L5 33L19 30L24 34L35 28L43 33Z"/>
  </g></svg>`;

const flowers = `<svg class="wildflower" viewBox="0 0 64 32" aria-hidden="true">
  <g stroke="#375445" stroke-width="1.6">
    <circle cx="14" cy="18" r="4" fill="#fff6d9"/><circle cx="14" cy="18" r="1.8" fill="#f3b247" stroke="none"/>
    <circle cx="32" cy="12" r="4.5" fill="#ffd1be"/><circle cx="32" cy="12" r="2" fill="#e58638" stroke="none"/>
    <circle cx="50" cy="20" r="3.8" fill="#fff6d9"/><circle cx="50" cy="20" r="1.6" fill="#f3b247" stroke="none"/>
  </g></svg>`;

const signpost = `<svg class="trail-sign" viewBox="0 0 58 68" aria-hidden="true">
  <ellipse cx="29" cy="62" rx="18" ry="4.5" fill="#53795744"/>
  <g stroke="#422936" stroke-width="2.4" stroke-linejoin="round">
    <rect x="25" y="18" width="8" height="44" rx="2" fill="#b97849"/>
    <path fill="#fff5dc" d="M8 14h38l8 8-8 8H8z"/>
    <circle cx="24" cy="22" r="4" fill="#8b4d2b" stroke="none"/>
    <path d="M29 19q4 3 0 6" fill="none" stroke="#8b4d2b" stroke-width="1.8"/>
  </g></svg>`;

export function renderWorldMap({ containerEl, totalStarsEl, progress, onSelectLevel, onLockedTap, journey }) {
  totalStarsEl.textContent = `★ ${progress.getTotalStars()} / ${progress.getMaxStars()}`;
  const rankSub = document.getElementById('mapRankSub');
  if (rankSub) {
    rankSub.textContent = `${progress.getBaristaRank()} · Earn 3★ to unlock the next pour`;
  }
  const frontier = progress.getHighestUnlockedIndex();
  const stage = document.createElement('div');
  stage.className = 'map-canvas';
  const gap = 194;
  const points = CAMPAIGN_LEVELS.map((_,i)=>({x:i%2 ? 72 : 28, y:194+i*gap}));
  const height = points.at(-1).y+140;
  stage.style.height = height+'px';
  const pairs = points.slice(1).map((point,i) => [points[i], point]);
  stage.innerHTML = landscape() + `<svg class="map-path-svg" viewBox="0 0 100 ${height}" preserveAspectRatio="none" aria-hidden="true">
    ${pairs.map(([a,b],i)=>{
      const mid = (a.y+b.y)/2;
      const d = `M${a.x} ${a.y} C${a.x} ${mid} ${b.x} ${mid} ${b.x} ${b.y}`;
      return `<path d="${d}" stroke="#ba945a" stroke-width="31"/><path d="${d}" stroke="#ffdf9a" stroke-width="26"/><path d="${d}" stroke="${i<frontier?'#ba7540':'#d9b579'}" stroke-width="3" stroke-dasharray="6 10"/>`;
    }).join('')}
    </svg>`;
  points.forEach(({x,y},i)=>{
    const other = i%2 ? 22 : 78;
    const grove = document.createElement('div');
    grove.className = 'grove';
    grove.style.cssText = `left:${other}%;top:${y-44}px`;
    grove.innerHTML = tree + tree + tree + (i % 2 === 0 ? flowers : signpost);
    stage.append(grove);
    // Subtle outer hillside trees & terraces for wide desktop screens
    const outerSide = i%2 ? -22 : 122;
    const flank = document.createElement('div');
    flank.className = 'grove grove-flank';
    flank.style.cssText = `left:${outerSide}%;top:${y+12}px`;
    flank.innerHTML = tree + (i % 2 === 0 ? signpost : flowers) + tree;
    stage.append(flank);
    const farSide = i%2 ? 124 : -24;
    const farFlank = document.createElement('div');
    farFlank.className = 'grove grove-flank';
    farFlank.style.cssText = `left:${farSide}%;top:${y-66}px`;
    farFlank.innerHTML = flowers + tree;
    stage.append(farFlank);
    const level = CAMPAIGN_LEVELS[i];
    const open = progress.isUnlocked(i);
    const stars = progress.getBestStars(level.id);
    const node = document.createElement('button');
    node.className = 'map-node'+(open?'':' is-locked')+(i===frontier?' is-current':'');
    node.style.cssText = `left:${x}%;top:${y}px`;
    node.dataset.levelId = level.id;
    node.setAttribute('aria-label',`Level ${i+1}, ${level.name}, ${shops[i].name}, ${open?stars+' stars':'locked'}`);
    node.innerHTML = `${shop(i)}
      <span class="shop-title">${shops[i].name}</span>
      <span class="shop-label"><canvas width="88" height="88"></canvas>
        <b>${i+1} · ${level.name}</b>
        <span class="rating">${'★'.repeat(stars)}<span>${'★'.repeat(5-stars)}</span></span>
      </span>
      <span class="shop-tag">${open ? (i===frontier?'PLAY':'✓') : 'LOCKED'}</span>`;
    drawMaskAsLatte(node.querySelector('canvas'),buildTargetMask(level,88),88);
    node.onclick = () => {
      if (!open) {
        sound('locked');
        if (!reduced()) node.animate([{translate:'0'},{translate:'-6px'},{translate:'6px'},{translate:'0'}],{duration:250});
        onLockedTap(level,CAMPAIGN_LEVELS[i-1]);
        return;
      }
      previousStop = i;
      onSelectLevel(level);
    };
    stage.appendChild(node);
  });
  const walker = document.createElement('div');
  walker.className = 'walker';
  walker.innerHTML = sprite(selected);
  stage.appendChild(walker);
  containerEl.replaceChildren(stage);

  // Follow the same cubic curves as the trail, with a final step beside the door.
  const destination = journey?.to ?? frontier;
  const from = journey?.from ?? (previousStop < 0 ? destination-1 : previousStop);
  const start = Math.min(from,destination);
  const end = points[destination];
  const walkTime = (destination-start)*780;
  const duration = reduced()?0:walkTime+330;
  const width = stage.clientWidth;
  const side = end.x<50?1:-1;
  const scrollToY = y => {
    const target = destination <= 2 ? 0 : Math.max(0, y - containerEl.clientHeight * 0.56);
    containerEl.scrollTop = target;
  };
  let begin, step = -1;
  function walk(now) {
    if (!stage.isConnected || containerEl.closest('[hidden]') || (!journey && containerEl.closest('[inert]'))) return;
    if (begin == null) {
      begin = now;
      previousStop = destination;
      scrollToY(end.y);
    }
    const t = duration ? Math.min(1,(now-begin)/duration) : 1;
    const travel = duration ? Math.min(destination,start+t*duration/780) : destination;
    const k = Math.min(destination-1,Math.floor(travel));
    const a = points[k] ?? {x:0,y:158};
    const b = points[k+1];
    const u = travel-k;
    const ease = u*u*(3-2*u);
    const x = a.x+(b.x-a.x)*ease;
    const y = a.y+(b.y-a.y)*(u*u*u+1.5*u*(1-u));
    const doorstep = duration ? Math.max(0,(now-begin-walkTime)/330) : 1;
    if (journey) scrollToY(y);
    walker.style.left = x+'%';
    walker.style.top = (y-24*(1-Math.min(1,doorstep)))+'px';
    walker.style.marginLeft = side*Math.min(117,width*0.26)*Math.min(1,doorstep)+'px';
    walker.classList.toggle('walking',t<1);
    if (t<1) {
      if (step !== Math.floor((now-begin)/205)) {
        step = Math.floor((now-begin)/205);
        sound('step');
      }
      requestAnimationFrame(walk);
    } else journey?.arrive();
  }
  requestAnimationFrame(walk);
}
