/* Hover: the icon/label leans a few px toward the cursor inside its button */
(function () {
  if (!matchMedia('(hover:hover) and (pointer:fine)').matches) return;
  var SEL = 'button.ib, button.pill, .fnd-go, .fnd-b, .drwtools .dt, .drwtools .dw, #btnSide, #btnListMenu, #btnCompose, #btnNewFolder, #btnSettings, #shClose, .histbar button';
  var cur = null, MAX = 2;
  function reset(b) { if (!b) return; b.style.setProperty('--mx', '0px'); b.style.setProperty('--my', '0px'); }
  document.addEventListener('pointermove', function (e) {
    if (e.pointerType && e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
    var b = e.target.closest && e.target.closest(SEL);
    if (b !== cur) { reset(cur); cur = b; }
    if (!b || b.disabled) return;
    if (!b.hasAttribute('data-mag')) b.setAttribute('data-mag', '');
    var r = b.getBoundingClientRect(), dx = (e.clientX - (r.left + r.width / 2)) / (r.width / 2), dy = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
    b.style.setProperty('--mx', (Math.tanh(dx * .6) * MAX).toFixed(2) + 'px');
    b.style.setProperty('--my', (Math.tanh(dy * .6) * MAX).toFixed(2) + 'px');
  }, { passive: true, capture: true });
  document.documentElement.addEventListener('mouseleave', function () { reset(cur); cur = null; });
})();
