/* Glass lens engine from liquidglass.dev (MIT, js/vendor/liquid-glass.js) on the existing controls.
   Chromium: refracts the real backdrop (backdrop-filter: url()).
   Safari / Firefox / others: a live copy of the note or list behind each control is bent instead,
   so the refraction is the same everywhere. Add ?lg=copy to the URL to force the copy mode. */
import { createGlass, engine } from './vendor/liquid-glass.js';

const SEL = '.ehead > .ib, .tbgrp, .histbar, .search, #btnCompose, #btnSide, #btnListMenu, #btnBackFolders, #btnNewFolder, #btnSettings, #shClose, #notes .swb';
const FALLBACK = 'blur(10px) saturate(190%) brightness(1.04)';
/* Safari/Firefox: the live-copy refraction clones the whole note into every control and re-lays it out on
   scroll, typing and animation, which is what made them stutter. Default there is plain native blur
   (cheap, GPU-composited). Add ?lg=copy to try the refraction copy again. */
const COPY = /[?&]lg=copy/.test(location.search);
const PLAIN = (engine !== 'blink' && !COPY) || /[?&]lg=plain/.test(location.search);
const BLEED = 12;
const OPTICS = { refraction: 9, bezel: 0.45, curvature: 3, ior: 1.5, blur: 3, specular: 0.25, specularWidth: 1.5 };
const lenses = new WeakMap();

function radiusOf(el) {
  const w = el.offsetWidth, h = el.offsetHeight, v = getComputedStyle(el).borderTopLeftRadius || '0';
  let r = parseFloat(v) || 0;
  if (/%$/.test(v)) r = r * Math.min(w, h) / 100;
  return Math.max(1, Math.min(r || 999, w / 2, h / 2));
}

/* ---------- backdrop mode (Chromium) ---------- */
function attachBackdrop(el) {
  lenses.set(el, createGlass(el, Object.assign({ mode: 'backdrop', fit: true, radius: radiusOf(el), chroma: 0, blur: OPTICS.blur, specular: OPTICS.specular, fallback: FALLBACK }, { refraction: OPTICS.refraction, bezel: OPTICS.bezel, curvature: OPTICS.curvature, ior: OPTICS.ior, specularWidth: OPTICS.specularWidth })));
}

/* ---------- copy mode (everything else) ---------- */
let sheet = null, cssText = '';
const feeds = {
  ed: {
    scroller: () => document.getElementById('edScroll'),
    node: () => { const d = document.getElementById('doc'); return d && !d.hidden ? d : null; },
    build: () => {
      const d = document.getElementById('doc'), e = document.getElementById('ed');
      if (!d || d.hidden) return null;
      const dc = d.cloneNode(false), ec = e.cloneNode(true);
      [dc, ec].forEach((n) => { n.removeAttribute('id'); n.removeAttribute('hidden'); });
      ec.removeAttribute('contenteditable'); ec.id = 'ed'; dc.appendChild(ec);
      dc.style.animation = 'none';
      return dc;
    },
    rect: () => document.getElementById('doc').getBoundingClientRect(),
    sources: () => [document.getElementById('ed')]
  },
  side: {
    bg: 'var(--side)',
    scroller: () => document.getElementById('folderList'),
    node: () => document.getElementById('folderList'),
    build: () => {
      const n = document.getElementById('folderList'), c = n.cloneNode(true);
      c.removeAttribute('id'); c.style.overflow = 'visible'; c.style.height = 'auto'; c.style.flex = 'none'; c.style.position = 'absolute'; c.style.inset = 'auto'; c.style.margin = '0';
      return c;
    },
    rect: () => { const n = document.getElementById('folderList'), r = n.getBoundingClientRect(); return { left: r.left, top: r.top - n.scrollTop, width: n.clientWidth }; },
    sources: () => [document.getElementById('folderList')]
  },
  list: {
    scroller: () => document.getElementById('notes'),
    node: () => document.getElementById('notes'),
    build: () => {
      const n = document.getElementById('notes'), c = n.cloneNode(true);
      c.removeAttribute('id'); c.style.overflow = 'visible'; c.style.height = 'auto'; c.style.flex = 'none'; c.style.position = 'absolute'; c.style.inset = 'auto'; c.style.margin = '0';
      return c;
    },
    rect: () => { const n = document.getElementById('notes'), r = n.getBoundingClientRect(); return { left: r.left, top: r.top - n.scrollTop, width: n.clientWidth }; },
    sources: () => [document.getElementById('notes')]
  }
};
const copies = new Set();
let dirty = false, posQueued = false, rebuildT = 0;

function feedOf(el) { return el.closest('.ehead,.histbar') ? 'ed' : el.closest('.lfoot,.lhead') ? 'list' : el.id === 'btnSide' ? null : el.closest('.side-head,.side-foot') ? 'side' : null; }

function attachCopy(el) {
  const kind = feedOf(el); if (!kind) return attachBackdropFallback(el);
  const root = document.createElement('span'); root.className = 'lgr'; root.setAttribute('aria-hidden', 'true');
  const layer = document.createElement('span'); layer.className = 'lgl';
  layer.style.cssText = 'position:absolute;inset:-' + BLEED + 'px;pointer-events:none;overflow:hidden';
  const tint = document.createElement('span'); tint.className = 'lgt';
  root.append(layer, tint); el.prepend(root);
  const sh = layer.attachShadow({ mode: 'open' });
  if (sheet) sh.adoptedStyleSheets = [sheet];
  else { const st = document.createElement('style'); st.textContent = cssText; sh.appendChild(st); }
  const wrap = document.createElement('div');
  wrap.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;color:var(--ink);font-family:var(--ui-font);inset:0;overflow:hidden;background:' + (feeds[kind].bg || 'var(--bg2)');
  const holder = document.createElement('div'); holder.style.cssText = 'position:absolute;left:0;top:0;transform-origin:0 0';
  wrap.appendChild(holder); sh.appendChild(wrap);
  const L = { el, kind, root, layer, holder, glass: null };
  L.glass = createGlass(layer, Object.assign({ x: BLEED, y: BLEED, width: el.offsetWidth, height: el.offsetHeight, radius: radiusOf(el), chroma: 0, clip: true }, OPTICS));
  if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
  el.classList.add('lgm');
  new ResizeObserver(() => { L.glass.update({ x: BLEED, y: BLEED, width: el.offsetWidth, height: el.offsetHeight, radius: radiusOf(el) }); queuePos(); }).observe(el);
  copies.add(L); lenses.set(el, L);
  fill(L); position(L);
}
function attachBackdropFallback(el) { el.style.backdropFilter = FALLBACK; el.style.webkitBackdropFilter = FALLBACK; lenses.set(el, true); }

function fill(L) {
  const n = feeds[L.kind].build();
  L.holder.replaceChildren();
  if (n) L.holder.appendChild(n);
  L.has = !!n;
}
function position(L) {
  const f = feeds[L.kind];
  if (!L.has) { L.holder.style.display = 'none'; return; }
  L.holder.style.display = '';
  const r = f.rect(), b = L.el.getBoundingClientRect(), sc = b.width && L.el.offsetWidth ? b.width / L.el.offsetWidth : 1;
  const ox = (r.left - b.left) / sc + BLEED, oy = (r.top - b.top) / sc + BLEED;
  L.holder.style.width = r.width + 'px';
  L.holder.style.transform = 'translate(' + ox.toFixed(2) + 'px,' + oy.toFixed(2) + 'px)';
}
function queuePos() {
  if (posQueued) return; posQueued = true;
  requestAnimationFrame(() => {
    posQueued = false;
    if (dirty) { dirty = false; copies.forEach(fill); }
    copies.forEach(position);
  });
}
function markDirty() { clearTimeout(rebuildT); rebuildT = setTimeout(() => { dirty = true; queuePos(); }, 90); }

function startCopyFeeds() {
  document.addEventListener('scroll', queuePos, { capture: true, passive: true });
  addEventListener('resize', queuePos);
  const mo = new MutationObserver(markDirty);
  ['ed', 'list', 'side'].forEach((k) => {
    const s = feeds[k].sources()[0]; if (!s) return;
    mo.observe(s, { childList: true, subtree: true, characterData: true, attributes: true });
  });
  // The pane the copy mirrors can move without scrolling (sidebar slide, panel resize, note switch).
  const ro = new ResizeObserver(() => { markDirty(); queuePos(); });
  ['edScroll', 'notes', 'doc', 'folderList'].forEach((id) => { const e = document.getElementById(id); if (e) ro.observe(e); });
  setInterval(queuePos, 400);
  document.addEventListener('transitionend', queuePos, true);
  document.addEventListener('animationend', queuePos, true);
  document.addEventListener('input', markDirty, true);
}

function attach(el) { if (lenses.has(el)) return; PLAIN ? attachBackdropFallback(el) : COPY ? attachCopy(el) : attachBackdrop(el); }
let scanQ = false;
function scan() { scanQ = false; document.querySelectorAll(SEL).forEach(attach); }
function scanSoon() { if (scanQ) return; scanQ = true; requestAnimationFrame(scan); }
function start() {
  document.documentElement.classList.add(COPY ? 'lg-copy' : 'lg-on'); if (PLAIN) document.documentElement.classList.add('lg-plain');
  scan();
  if (COPY) startCopyFeeds();
  new MutationObserver(scanSoon).observe(document.body, { childList: true, subtree: true });
}

if (COPY) {
  fetch('app.css').then((r) => r.text()).then((t) => {
    cssText = t;
    try { sheet = new CSSStyleSheet(); sheet.replaceSync(t); } catch (e) { sheet = null; }
  }).catch(() => { }).then(start);
} else start();
