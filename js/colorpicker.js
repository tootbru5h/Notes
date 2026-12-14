/* Colour selector: saturation and brightness square, hue slider, HEX / RGB / HSL fields, eyedropper, presets and recent colours. */
(function () {
  'use strict';
  var NA = window.NA; if (!NA) return;
  function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
  function hex2rgb(h) { h = String(h || '').trim().replace('#', ''); if (h.length === 3) h = h.replace(/./g, '$&$&'); if (!/^[0-9a-f]{6}$/i.test(h)) return null; var n = parseInt(h, 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
  function rgb2hex(r, g, b) { return '#' + [r, g, b].map(function (v) { return ('0' + Math.round(clamp(v, 0, 255)).toString(16)).slice(-2); }).join(''); }
  function rgb2hsv(r, g, b) { r /= 255; g /= 255; b /= 255; var mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, h = 0; if (d) { if (mx === r) h = ((g - b) / d) % 6; else if (mx === g) h = (b - r) / d + 2; else h = (r - g) / d + 4; h *= 60; if (h < 0) h += 360; } return [h, mx ? d / mx : 0, mx]; }
  function hue2rgb(h, c, x, m) { var r = 0, g = 0, b = 0; if (h < 60) { r = c; g = x; } else if (h < 120) { r = x; g = c; } else if (h < 180) { g = c; b = x; } else if (h < 240) { g = x; b = c; } else if (h < 300) { r = x; b = c; } else { r = c; b = x; } return [(r + m) * 255, (g + m) * 255, (b + m) * 255]; }
  function hsv2rgb(h, s, v) { var c = v * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)); return hue2rgb(h, c, x, v - c); }
  function rgb2hsl(r, g, b) { r /= 255; g /= 255; b /= 255; var mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn, h = 0, s = 0; if (d) { s = d / (1 - Math.abs(2 * l - 1)); if (mx === r) h = ((g - b) / d) % 6; else if (mx === g) h = (b - r) / d + 2; else h = (r - g) / d + 4; h *= 60; if (h < 0) h += 360; } return [h, s, l]; }
  function hsl2rgb(h, s, l) { var c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)); return hue2rgb(h, c, x, l - c / 2); }
  /* any CSS colour (including rgba over white) to #rrggbb */
  function cssToHex(v) {
    if (hex2rgb(v)) return rgb2hex.apply(null, hex2rgb(v));
    var d = document.createElement('i'); d.style.color = v; document.body.appendChild(d); var c = getComputedStyle(d).color; d.remove();
    var m = c.match(/[\d.]+/g); if (!m) return '#cccccc'; var a = m.length > 3 ? +m[3] : 1;
    return rgb2hex(+m[0] * a + 255 * (1 - a), +m[1] * a + 255 * (1 - a), +m[2] * a + 255 * (1 - a));
  }
  NA.color = { hex2rgb: hex2rgb, rgb2hex: rgb2hex, toHex: cssToHex };

  var pop = null, off = null, mode = 'hex';
  function close() { if (!pop) return; pop.remove(); pop = null; if (off) { off(); off = null; } }

  /* opts: anchor, value (#hex), presets [{key,name,css}], onChange(hex), onPreset(key), onClose() */
  NA.colorPicker = {
    close: close,
    open: function (o) {
      close();
      var start = hex2rgb(o.value) || [47, 124, 246], hsv = rgb2hsv(start[0], start[1], start[2]);
      var st = { h: hsv[0], s: hsv[1], v: hsv[2] };
      pop = document.createElement('div'); pop.className = 'cpop'; pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', o.title || 'Colour');
      var recents = (NA.S.recentColors || []).filter(function (h) { return hex2rgb(h); }).slice(0, 10);
      var swatch = function (css, attr, label) { return '<button type="button" class="cpsw" ' + attr + ' style="background:' + css + '" aria-label="' + NA.esc(label) + '" title="' + NA.esc(label) + '"></button>'; };
      pop.innerHTML =
        '<div class="cpsv" tabindex="0" role="slider" aria-label="Saturation and brightness"><i class="cph"></i></div>' +
        '<div class="cprow">' + (window.EyeDropper ? '<button type="button" class="cpeye" aria-label="Pick a colour from the screen" title="Pick from screen"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 5.5l4 4M4 20l1-4 9.5-9.5 3 3L8 19l-4 1zM15.5 4.5l1.3-1.3a1.9 1.9 0 0 1 2.7 2.7l-1.3 1.3" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg></button>' : '') +
        '<div class="cphue" tabindex="0" role="slider" aria-label="Hue" aria-valuemin="0" aria-valuemax="360"><i class="cph"></i></div><i class="cpcur" aria-hidden="true"></i></div>' +
        '<div class="cpmode"><label class="dd"><select aria-label="Colour format"><option value="hex">HEX</option><option value="rgb">RGB</option><option value="hsl">HSL</option></select></label><div class="cpf"></div></div>' +
        (o.presets && o.presets.length ? '<div class="cplab">Presets</div><div class="cpsws" data-g="p">' + o.presets.map(function (p) { return swatch(p.css, 'data-key="' + NA.esc(p.key) + '"', p.name); }).join('') + '</div>' : '') +
        (recents.length ? '<div class="cplab">Recent</div><div class="cpsws" data-g="r">' + recents.map(function (h) { return swatch(h, 'data-hex="' + h + '"', h.toUpperCase()); }).join('') + '</div>' : '');
      document.body.appendChild(pop);
      var sv = pop.querySelector('.cpsv'), svh = sv.querySelector('.cph'), hue = pop.querySelector('.cphue'), hh = hue.querySelector('.cph'), cur = pop.querySelector('.cpcur'), fields = pop.querySelector('.cpf'), sel = pop.querySelector('select');
      sel.value = mode;
      function rgb() { return hsv2rgb(st.h, st.s, st.v); }
      function hex() { var c = rgb(); return rgb2hex(c[0], c[1], c[2]); }
      function render(skipFields) {
        sv.style.background = 'hsl(' + st.h + ',100%,50%)';
        svh.style.left = st.s * 100 + '%'; svh.style.top = (1 - st.v) * 100 + '%'; svh.style.background = hex();
        hh.style.left = st.h / 360 * 100 + '%'; hh.style.background = 'hsl(' + st.h + ',100%,50%)';
        hue.setAttribute('aria-valuenow', Math.round(st.h)); cur.style.background = hex();
        if (!skipFields) renderFields();
      }
      function renderFields() {
        var c = rgb(), r = Math.round(c[0]), g = Math.round(c[1]), b = Math.round(c[2]);
        if (mode === 'hex') fields.innerHTML = '<input data-f="hex" value="' + hex().slice(1).toUpperCase() + '" maxlength="7" spellcheck="false" autocapitalize="characters" aria-label="Hex colour"><span class="cpu">#</span>';
        else if (mode === 'rgb') fields.innerHTML = [['R', r], ['G', g], ['B', b]].map(function (x, i) { return '<input data-f="rgb" data-i="' + i + '" value="' + x[1] + '" inputmode="numeric" aria-label="' + x[0] + '">'; }).join('');
        else { var l = rgb2hsl(c[0], c[1], c[2]); fields.innerHTML = [['H', Math.round(l[0])], ['S', Math.round(l[1] * 100)], ['L', Math.round(l[2] * 100)]].map(function (x, i) { return '<input data-f="hsl" data-i="' + i + '" value="' + x[1] + '" inputmode="numeric" aria-label="' + x[0] + '">'; }).join(''); }
      }
      var raf = 0;
      function emit() { if (raf) return; raf = requestAnimationFrame(function () { raf = 0; if (o.onChange) o.onChange(hex()); }); }
      function remember() { var h = hex(), a = (NA.S.recentColors || []).filter(function (x) { return x !== h; }); a.unshift(h); NA.S.recentColors = a.slice(0, 10); NA.saveSettings(); }
      function setHex(h) { var c = hex2rgb(h); if (!c) return false; var v = rgb2hsv(c[0], c[1], c[2]); st.s = v[1]; st.v = v[2]; if (v[1] > 0.001 && v[2] > 0.001) st.h = v[0]; render(); emit(); return true; }
      function drag(el, fn) {
        el.addEventListener('pointerdown', function (e) { if (e.button) return; e.preventDefault(); el.setPointerCapture(e.pointerId); el.focus({ preventScroll: true }); fn(e); var mv = function (ev) { fn(ev); }, up = function () { el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); remember(); }; el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); });
      }
      drag(sv, function (e) { var r = sv.getBoundingClientRect(); st.s = clamp((e.clientX - r.left) / r.width, 0, 1); st.v = 1 - clamp((e.clientY - r.top) / r.height, 0, 1); render(); emit(); });
      drag(hue, function (e) { var r = hue.getBoundingClientRect(); st.h = clamp((e.clientX - r.left) / r.width, 0, 1) * 359.99; render(); emit(); });
      sv.addEventListener('keydown', function (e) { var d = e.shiftKey ? .1 : .01, k = e.key; if (k === 'ArrowLeft') st.s -= d; else if (k === 'ArrowRight') st.s += d; else if (k === 'ArrowUp') st.v += d; else if (k === 'ArrowDown') st.v -= d; else return; e.preventDefault(); st.s = clamp(st.s, 0, 1); st.v = clamp(st.v, 0, 1); render(); emit(); });
      hue.addEventListener('keydown', function (e) { var d = e.shiftKey ? 10 : 1, k = e.key; if (k === 'ArrowLeft' || k === 'ArrowDown') st.h -= d; else if (k === 'ArrowRight' || k === 'ArrowUp') st.h += d; else return; e.preventDefault(); st.h = clamp(st.h, 0, 359.99); render(); emit(); });
      sel.addEventListener('change', function () { mode = sel.value; renderFields(); });
      fields.addEventListener('change', function (e) {
        var t = e.target, f = t.dataset.f; if (!f) return; var ok = true;
        if (f === 'hex') ok = setHex('#' + t.value.replace('#', ''));
        else { var ins = [].slice.call(fields.querySelectorAll('input')).map(function (x) { return parseFloat(x.value); }); if (ins.some(isNaN)) ok = false; else if (f === 'rgb') ok = setHex(rgb2hex(ins[0], ins[1], ins[2])); else { var c = hsl2rgb(clamp(ins[0], 0, 360), clamp(ins[1], 0, 100) / 100, clamp(ins[2], 0, 100) / 100); ok = setHex(rgb2hex(c[0], c[1], c[2])); } }
        if (!ok) renderFields(); else remember();
      });
      fields.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } e.stopPropagation(); });
      pop.addEventListener('click', function (e) {
        var b = e.target.closest('.cpsw'); if (b) { if (b.dataset.key != null) { var p = (o.presets || []).filter(function (x) { return x.key === b.dataset.key; })[0]; if (p) { var c = hex2rgb(cssToHex(p.css)); if (c) { var v = rgb2hsv(c[0], c[1], c[2]); st.s = v[1]; st.v = v[2]; if (v[1] > 0.001) st.h = v[0]; render(); } if (o.onPreset) o.onPreset(p.key); } } else if (b.dataset.hex) { setHex(b.dataset.hex); remember(); } return; }
        if (e.target.closest('.cpeye') && window.EyeDropper) { new window.EyeDropper().open().then(function (r) { setHex(r.sRGBHex); remember(); }).catch(function () { }); }
      });
      render();
      /* placement: next to the control on larger screens, from the bottom on phones */
      var a = o.anchor ? o.anchor.getBoundingClientRect() : null;
      if (innerWidth <= 600 || !a) { pop.classList.add('cpbot'); }
      else {
        var W = 292, left = clamp(a.right - W, 8, innerWidth - W - 8); pop.style.left = left + 'px';
        var H = pop.offsetHeight, top = a.bottom + 8; if (top + H > innerHeight - 8) top = Math.max(8, a.top - H - 8); pop.style.top = top + 'px';
      }
      requestAnimationFrame(function () { if (pop) pop.classList.add('on'); });
      function away(e) { if (pop && !pop.contains(e.target) && !(o.anchor && o.anchor.contains(e.target))) close(); if (!pop && o.onClose) o.onClose(); }
      function esc(e) { if (e.key === 'Escape' && pop) { e.stopPropagation(); e.preventDefault(); close(); if (o.onClose) o.onClose(); } }
      document.addEventListener('pointerdown', away, true); document.addEventListener('keydown', esc, true);
      off = function () { document.removeEventListener('pointerdown', away, true); document.removeEventListener('keydown', esc, true); };
      setTimeout(function () { try { sv.focus({ preventScroll: true }); } catch (e) { } }, 30);
    }
  };
})();
