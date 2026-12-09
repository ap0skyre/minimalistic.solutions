/* minimalistic.solutions — site behaviour. No dependencies. */
(function () {
  'use strict';

  var root = document.documentElement;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // canvas loops ask for colours every frame: remember them until a theme changes the body's style or class
  var cssMemo = {};
  function css(name) {
    if (!(name in cssMemo)) cssMemo[name] = getComputedStyle(document.body).getPropertyValue(name).trim();
    return cssMemo[name];
  }
  new MutationObserver(function () { cssMemo = {}; }).observe(document.body, { attributes: true, attributeFilter: ['style', 'class'] });
  function lang() { return root.getAttribute('data-lang') === 'pl' ? 'pl' : 'en'; }

  /* ------------------------------------------------------------------
     Language
     ------------------------------------------------------------------ */
  // Each language has its own URL (/ and /pl/). Remember an explicit choice
  // so the next visit opens in the same language.
  document.addEventListener('click', function (e) {
    var a = e.target.closest('[data-set-lang]');
    if (!a) return;
    try { localStorage.setItem('ms-lang', a.getAttribute('data-set-lang')); } catch (err) {}
  });
  root.classList.add('rv');

  /* ------------------------------------------------------------------
     Mobile menu
     ------------------------------------------------------------------ */
  var menuBtn = document.querySelector('.menu-btn');
  if (menuBtn) {
    var setMenu = function (open) {
      root.classList.toggle('menu-open', open);
      menuBtn.setAttribute('aria-expanded', String(open));
      document.body.style.overflow = open ? 'hidden' : '';
    };
    menuBtn.addEventListener('click', function () { setMenu(!root.classList.contains('menu-open')); });
    document.querySelectorAll('.sheet a').forEach(function (a) { a.addEventListener('click', function () { setMenu(false); }); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') setMenu(false); });
    window.matchMedia('(min-width: 861px)').addEventListener('change', function (m) { if (m.matches) setMenu(false); });
  }

  /* ------------------------------------------------------------------
     Scroll reveal
     ------------------------------------------------------------------ */
  var revealEls = document.querySelectorAll('[data-reveal],[data-wipe]');
  if ('IntersectionObserver' in window && !reduce) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target._rv.forEach(function (el) { el.classList.add('in'); }); io.unobserve(en.target); }
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    revealEls.forEach(function (el) {
      // a wipe starts fully clipped, and newer Chrome counts a clipped element as never visible: watch its parent
      var t = el.hasAttribute('data-wipe') ? el.parentNode : el;
      (t._rv = t._rv || []).push(el);
      io.observe(t);
    });
  } else {
    revealEls.forEach(function (el) { el.classList.add('in'); });
  }

  /* ------------------------------------------------------------------
     Terminal text scramble on small mono labels
     ------------------------------------------------------------------ */
  var GLYPHS = '!<>-_\\/[]{}=+*^?#01';
  function scramble(el) {
    if (reduce || el.dataset.done) return;
    el.dataset.done = '1';
    var targets = el.querySelectorAll('[lang]').length ? el.querySelectorAll('[lang]') : [el];
    targets.forEach(function (node) {
      var final = node.textContent;
      var start = performance.now();
      var dur = Math.min(900, 280 + final.length * 22);
      (function frame(now) {
        var p = Math.min(1, (now - start) / dur);
        var reveal = Math.floor(p * final.length);
        var out = '';
        for (var i = 0; i < final.length; i++) {
          var ch = final[i];
          if (i < reveal || ch === ' ') out += ch;
          else out += GLYPHS[(Math.random() * GLYPHS.length) | 0];
        }
        node.textContent = out;
        if (p < 1) requestAnimationFrame(frame); else node.textContent = final;
      })(start);
    });
  }
  var scr = document.querySelectorAll('[data-scramble]');
  // the real first letter of each scrambled label, for optical alignment while it is still scrambling
  var firstCh = new WeakMap();
  scr.forEach(function (el) {
    var t = el.querySelectorAll('[lang]');
    [].forEach.call(t.length ? t : [el], function (node) { firstCh.set(node, node.textContent.trim().charAt(0)); });
  });
  if ('IntersectionObserver' in window) {
    var sio = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) { if (en.isIntersecting) { scramble(en.target); sio.unobserve(en.target); } });
    }, { threshold: 0.6 });
    scr.forEach(function (el) { sio.observe(el); });
  }

  /* ------------------------------------------------------------------
     Footer year
     ------------------------------------------------------------------ */
  document.querySelectorAll('[data-year]').forEach(function (el) { el.textContent = new Date().getFullYear(); });

  /* ------------------------------------------------------------------
     Canvas helper
     ------------------------------------------------------------------ */
  function fitCanvas(cv) {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = cv.clientWidth, h = cv.clientHeight;
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
    var ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx: ctx, w: w, h: h };
  }

  /* ------------------------------------------------------------------
     Galton board (home hero). Every ball is a data point; the last one
     always lands in the far tail: the outlier.
     ------------------------------------------------------------------ */
  var gCanvas = document.getElementById('galton');
  if (gCanvas) {
    var ROWS = 14, BINS = ROWS + 1, TOTAL = 420;
    var out = document.getElementById('galton-n');
    var replay = document.getElementById('galton-replay');
    var G = { balls: [], landed: [], counts: [], spawned: 0, running: false, last: 0, acc: 0 };
    var dims, cFg, cFg2, cFg3, cLine, cOut;

    function readColors() {
      cFg = css('--fg'); cFg2 = css('--fg-2'); cFg3 = css('--fg-3'); cLine = css('--line-2'); cOut = css('--outlier');
    }

    function geo() {
      var w = dims.w, h = dims.h;
      var padX = Math.max(18, w * 0.06);
      var top = h * 0.07;
      var pegH = h * 0.36;
      var binTop = top + pegH + h * 0.05;
      var binBottom = h - 30;
      var binW = (w - padX * 2) / BINS;
      var colsPerBin = 3;
      var cell = Math.min(binW / colsPerBin, (binBottom - binTop) / Math.ceil((TOTAL * 0.2) / colsPerBin));
      return { w: w, h: h, padX: padX, top: top, pegH: pegH, binTop: binTop, binBottom: binBottom, binW: binW, cell: cell, cols: colsPerBin };
    }

    function pegX(g, row, k) {
      // row r has r+1 pegs, centred
      var cx = g.w / 2;
      return cx + (k - row / 2) * g.binW;
    }
    function pegY(g, row) { return g.top + (row / ROWS) * g.pegH; }

    function makeBall(forceOutlier) {
      var path = [], k = 0;
      for (var r = 0; r < ROWS; r++) {
        var right = forceOutlier ? true : Math.random() < 0.5;
        path.push(right);
        if (right) k++;
      }
      return { path: path, bin: k, t: 0, outlier: !!forceOutlier };
    }

    function reset() {
      G.balls = []; G.landed = []; G.counts = new Array(BINS).fill(0); G.spawned = 0; G.acc = 0;
    }

    function landedPos(g, bin, index) {
      var col = index % g.cols, row = Math.floor(index / g.cols);
      var bx = g.padX + bin * g.binW + (g.binW - g.cols * g.cell) / 2 + col * g.cell;
      var by = g.binBottom - (row + 1) * g.cell;
      return [bx, by];
    }

    function land(b) {
      var idx = G.counts[b.bin]++;
      G.landed.push({ bin: b.bin, idx: idx, outlier: b.outlier });
    }

    function ballXY(g, b) {
      // t goes 0..ROWS (+1 for the drop into the bin)
      var r = Math.min(Math.floor(b.t), ROWS);
      var f = b.t - r;
      var k = 0;
      for (var i = 0; i < r && i < ROWS; i++) if (b.path[i]) k++;
      if (r >= ROWS) {
        var x = g.padX + b.bin * g.binW + g.binW / 2;
        var y0 = pegY(g, ROWS - 1);
        return [x, y0 + f * (g.binTop - y0)];
      }
      var x0 = pegX(g, r, k), yA = pegY(g, r) - g.cell * 1.2;
      var nk = k + (b.path[r] ? 1 : 0);
      var x1 = (r + 1 < ROWS) ? pegX(g, r + 1, nk) : g.padX + b.bin * g.binW + g.binW / 2;
      var y1 = (r + 1 < ROWS) ? pegY(g, r + 1) - g.cell * 1.2 : pegY(g, r) + g.pegH / ROWS;
      var bounce = Math.sin(f * Math.PI) * g.cell * 1.1;
      return [x0 + (x1 - x0) * f, yA + (y1 - yA) * f * f - bounce * (1 - f)];
    }

    function draw() {
      var g = geo(), ctx = dims.ctx;
      ctx.clearRect(0, 0, g.w, g.h);

      // pegs
      ctx.fillStyle = cFg3;
      for (var r = 0; r < ROWS; r++) {
        for (var k = 0; k <= r; k++) {
          ctx.fillRect(Math.round(pegX(g, r, k)) - 1, Math.round(pegY(g, r)), 2, 2);
        }
      }
      // bin walls
      ctx.fillStyle = cLine;
      for (var b = 0; b <= BINS; b++) {
        var x = Math.round(g.padX + b * g.binW);
        ctx.fillRect(x, Math.round(g.binTop), 1, Math.round(g.binBottom - g.binTop));
      }
      ctx.fillRect(Math.round(g.padX), Math.round(g.binBottom), Math.round(g.w - g.padX * 2) + 1, 1);

      // sigma ticks
      ctx.font = '500 9.5px "JetBrains Mono", monospace';
      ctx.fillStyle = cFg3;
      ctx.textAlign = 'center';
      var sig = Math.sqrt(ROWS) / 2; // std dev in bins
      [-3, -2, -1, 0, 1, 2, 3].forEach(function (s) {
        var bx = g.w / 2 + s * sig * g.binW;
        if (bx < g.padX || bx > g.w - g.padX) return;
        ctx.fillRect(Math.round(bx), Math.round(g.binBottom) + 3, 1, 4);
        ctx.fillText(s === 0 ? 'μ' : (s > 0 ? '+' : '−') + Math.abs(s) + 'σ', bx, g.binBottom + 18);
      });

      // landed
      var s = Math.max(2, g.cell - 1.5);
      var outlierPos = null;
      for (var i = 0; i < G.landed.length; i++) {
        var L = G.landed[i];
        var p = landedPos(g, L.bin, L.idx);
        if (L.outlier) { outlierPos = p; continue; }
        ctx.fillStyle = cFg2;
        ctx.fillRect(p[0], p[1], s, s);
      }
      // falling
      ctx.fillStyle = cFg;
      for (var j = 0; j < G.balls.length; j++) {
        var q = ballXY(g, G.balls[j]);
        ctx.fillStyle = G.balls[j].outlier ? cOut : cFg;
        ctx.fillRect(q[0] - s / 2, q[1] - s / 2, s, s);
      }
      if (outlierPos) {
        ctx.fillStyle = cOut;
        ctx.fillRect(outlierPos[0] - 1, outlierPos[1] - 1, s + 2, s + 2);
        // leader + label
        var lx = Math.round(outlierPos[0] + s / 2), ly = outlierPos[1] - 4;
        var ty = Math.round(g.binTop - 4);
        ctx.fillRect(lx, ty + 4, 1, Math.max(0, ly - ty - 4));
        ctx.font = '700 10px "JetBrains Mono", monospace';
        ctx.textAlign = 'right';
        var label = lang() === 'pl' ? 'OUTLIER / TO TY?' : 'OUTLIER / YOU?';
        var tw = ctx.measureText(label).width;
        ctx.fillStyle = css('--bg-2');
        ctx.fillRect(lx - tw - 4, ty - 11, tw + 8, 15);
        ctx.fillStyle = cOut;
        ctx.fillText(label, lx + 2, ty);
      }
    }

    function step(now) {
      if (!G.running) return;
      var dt = Math.min(48, now - (G.last || now));
      G.last = now;
      G.acc += dt;
      var spawnEvery = 14;
      while (G.acc > spawnEvery && G.spawned < TOTAL) {
        G.acc -= spawnEvery;
        G.balls.push(makeBall(G.spawned === TOTAL - 1));
        G.spawned++;
      }
      var speed = dt / 55; // rows per ms
      for (var i = G.balls.length - 1; i >= 0; i--) {
        var b = G.balls[i];
        b.t += speed * (b.outlier ? 0.8 : 1);
        if (b.t >= ROWS + 1) { land(b); G.balls.splice(i, 1); }
      }
      if (out) out.textContent = String(G.landed.length).padStart(3, '0');
      draw();
      if (G.spawned >= TOTAL && G.balls.length === 0) { G.running = false; return; }
      requestAnimationFrame(step);
    }

    function instant() {
      reset();
      for (var i = 0; i < TOTAL; i++) land(makeBall(i === TOTAL - 1));
      G.spawned = TOTAL;
      if (out) out.textContent = String(TOTAL);
      draw();
    }

    function run() {
      reset();
      if (reduce) { instant(); return; }
      G.running = true; G.last = 0;
      requestAnimationFrame(step);
    }

    function layout() { dims = fitCanvas(gCanvas); readColors(); if (!G.running) draw(); }

    reset();
    layout();
    if ('ResizeObserver' in window) new ResizeObserver(function () { layout(); }).observe(gCanvas);
    var started = false;
    new IntersectionObserver(function (en) {
      if (en[0].isIntersecting && !started) { started = true; setTimeout(run, reduce ? 0 : 500); }
    }, { threshold: 0.25 }).observe(gCanvas);
    if (replay) replay.addEventListener('click', function () { G.running = false; setTimeout(run, 30); });
    document.addEventListener('langchange', function () { if (!G.running) draw(); });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { if (!G.running) draw(); });
  }

  /* ------------------------------------------------------------------
     Gaussian percentile widget (Outlier page)
     ------------------------------------------------------------------ */
  var gc = document.getElementById('gauss');
  if (gc) {
    var slider = document.getElementById('gauss-z');
    var outZ = document.getElementById('g-z'), outP = document.getElementById('g-p'), outT = document.getElementById('g-t');
    var gd;

    function erf(x) {
      var s = x < 0 ? -1 : 1; x = Math.abs(x);
      var a1 = 0.254829592, a2 = -0.284496736, a3 = 1.421413741, a4 = -1.453152027, a5 = 1.061405429, p = 0.3275911;
      var t = 1 / (1 + p * x);
      var y = 1 - (((((a5 * t + a4) * t) + a3) * t + a2) * t + a1) * t * Math.exp(-x * x);
      return s * y;
    }
    function cdf(z) { return 0.5 * (1 + erf(z / Math.SQRT2)); }
    function pdf(z) { return Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI); }

    function render() {
      var z = parseFloat(slider.value);
      var ctx = gd.ctx, w = gd.w, h = gd.h;
      var acc = css('--acc'), acc2 = css('--acc-2') || acc, fg3 = css('--fg-3'), line = css('--line-2'), fg = css('--fg');
      var padB = 26, padT = 18;
      var X = function (v) { return (v + 3.4) / 6.8 * w; };
      var Y = function (v) { return h - padB - v / pdf(0) * (h - padB - padT); };
      ctx.clearRect(0, 0, w, h);

      // hatch fill under curve left of z
      ctx.fillStyle = acc2;
      ctx.globalAlpha = 0.6;
      for (var px = 0; px <= X(z); px += 3) {
        var v = (px / w) * 6.8 - 3.4;
        var y = Y(pdf(v));
        ctx.fillRect(px, y, 1, h - padB - y);
      }
      ctx.globalAlpha = 1;

      // curve
      ctx.strokeStyle = fg;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (var i = 0; i <= w; i += 2) {
        var vv = (i / w) * 6.8 - 3.4;
        if (i === 0) ctx.moveTo(i, Y(pdf(vv))); else ctx.lineTo(i, Y(pdf(vv)));
      }
      ctx.stroke();

      // axis
      ctx.fillStyle = line;
      ctx.fillRect(0, h - padB, w, 1);
      ctx.fillStyle = fg3;
      ctx.font = '500 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      for (var s = -3; s <= 3; s++) {
        ctx.fillRect(Math.round(X(s)), h - padB, 1, 5);
        ctx.fillText(s === 0 ? 'μ' : (s > 0 ? '+' : '−') + Math.abs(s) + 'σ', X(s), h - 8);
      }

      // marker
      var mx = Math.round(X(z));
      ctx.fillStyle = acc;
      ctx.fillRect(mx - 1, padT - 6, 2, h - padB - padT + 6);
      ctx.fillRect(mx - 4, Y(pdf(z)) - 4, 8, 8);

      var p = cdf(z) * 100;
      var top = 100 - p;
      // Polish uses a decimal comma
      var num = function (v, d) { var s = v.toFixed(d); return lang() === 'pl' ? s.replace('.', ',') : s; };
      outZ.textContent = (z >= 0 ? '+' : '−') + num(Math.abs(z), 2) + 'σ';
      outP.textContent = num(p, 1) + '%';
      outT.textContent = 'TOP ' + (top < 0.1 ? '<' + num(0.1, 1) : num(top, 1)) + '%';
      slider.style.setProperty('--p', ((z + 3) / 6 * 100) + '%');
      gc.closest('.gauss-panel').classList.toggle('is-out', z >= 2.9);
      slider.setAttribute('aria-valuetext', outZ.textContent + ', ' + outP.textContent);
    }
    function layoutG() { gd = fitCanvas(gc); render(); }
    slider.addEventListener('input', render);
    layoutG();
    if ('ResizeObserver' in window) new ResizeObserver(layoutG).observe(gc);
    document.addEventListener('langchange', render);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(render);
  }

  /* ------------------------------------------------------------------
     Horizontal strip controls
     ------------------------------------------------------------------ */
  document.querySelectorAll('[data-strip]').forEach(function (wrap) {
    var strip = wrap.querySelector('.strip');
    wrap.querySelectorAll('[data-strip-dir]').forEach(function (b) {
      b.addEventListener('click', function () {
        var dir = parseInt(b.getAttribute('data-strip-dir'), 10);
        var fig = strip.querySelector('figure');
        var step = fig ? fig.getBoundingClientRect().width + 16 : 300;
        strip.scrollBy({ left: dir * step, behavior: reduce ? 'auto' : 'smooth' });
      });
    });
  });

  /* ------------------------------------------------------------------
     Killswitch live demo
     ------------------------------------------------------------------ */
  var ks = document.getElementById('ks-feed');
  if (ks) {
    var THRESH = 8, WINDOW = 10000, UNIT = 260;
    var block = document.getElementById('ks-block');
    var meter = document.getElementById('ks-meter');
    var outS = document.getElementById('ks-s'), outB = document.getElementById('ks-b'), outBig = document.getElementById('ks-count');
    var events = [], lastTop = 0, travel = 0, blocks = 0, locked = false;

    var html = '';
    for (var n = 1; n <= 60; n++) {
      html += '<div class="ks-post" aria-hidden="true"><div class="who"><span class="av"></span><span class="nm"></span></div>' +
        '<div class="media" data-n="#' + String(n).padStart(3, '0') + '"></div><div class="ln"></div><div class="ln s"></div></div>';
    }
    ks.innerHTML = html;

    function paint() {
      var now = performance.now();
      events = events.filter(function (t) { return now - t < WINDOW; });
      outS.textContent = events.length + '/' + THRESH;
      outB.textContent = String(blocks);
      meter.style.transform = 'scaleX(' + Math.min(1, events.length / THRESH) + ')';
    }

    function trigger() {
      locked = true;
      blocks++;
      outBig.textContent = String(blocks).padStart(2, '0');
      block.classList.add('on');
      block.setAttribute('aria-hidden', 'false');
      events = [];
      paint();
      setTimeout(function () {
        ks.scrollTo({ top: 0, behavior: 'auto' });
        lastTop = 0; travel = 0;
        block.classList.remove('on');
        block.setAttribute('aria-hidden', 'true');
        locked = false;
      }, 3000);
    }

    ks.addEventListener('scroll', function () {
      if (locked) return;
      var d = ks.scrollTop - lastTop;
      lastTop = ks.scrollTop;
      if (d <= 0) return;
      travel += d;
      while (travel >= UNIT) {
        travel -= UNIT;
        events.push(performance.now());
      }
      paint();
      if (events.length >= THRESH) trigger();
    }, { passive: true });
    setInterval(function () { if (!locked) paint(); }, 1000);
    paint();
  }

  /* ------------------------------------------------------------------
     Legal docs: active TOC entry
     ------------------------------------------------------------------ */
  var tocLinks = document.querySelectorAll('.toc a[href^="#"]');
  if (tocLinks.length && 'IntersectionObserver' in window) {
    var map = {};
    tocLinks.forEach(function (a) { map[a.getAttribute('href').slice(1)] = a; });
    var tio = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) {
          var a = map[en.target.id];
          if (!a) return;
          a.closest('ol').querySelectorAll('a').forEach(function (x) { x.classList.remove('on'); });
          a.classList.add('on');
        }
      });
    }, { rootMargin: '-20% 0px -70% 0px' });
    Object.keys(map).forEach(function (id) { var s = document.getElementById(id); if (s) tio.observe(s); });
  }

  /* ------------------------------------------------------------------
     Top bar drop-downs (Apps / Games). Click or hover opens; Escape,
     a click outside or focus leaving closes.
     ------------------------------------------------------------------ */
  var dds = document.querySelectorAll('.dd');
  function setDd(dd, open) {
    dd.classList.toggle('open', open);
    dd.querySelector('.dd-btn').setAttribute('aria-expanded', String(open));
  }
  dds.forEach(function (dd) {
    var btn = dd.querySelector('.dd-btn'), t = 0;
    btn.addEventListener('click', function () {
      var open = !dd.classList.contains('open');
      dds.forEach(function (o) { if (o !== dd) setDd(o, false); });
      setDd(dd, open);
    });
    dd.addEventListener('pointerenter', function (e) {
      if (e.pointerType !== 'mouse') return;
      clearTimeout(t);
      dds.forEach(function (o) { if (o !== dd) setDd(o, false); });
      setDd(dd, true);
    });
    dd.addEventListener('pointerleave', function (e) {
      if (e.pointerType !== 'mouse') return;
      t = setTimeout(function () { setDd(dd, false); }, 160);
    });
    dd.addEventListener('focusout', function (e) { if (!dd.contains(e.relatedTarget)) setDd(dd, false); });
    dd.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && dd.classList.contains('open')) { setDd(dd, false); btn.focus(); }
    });
  });
  document.addEventListener('click', function (e) {
    dds.forEach(function (dd) { if (!dd.contains(e.target)) setDd(dd, false); });
  });

  /* Run a canvas loop only while it is on screen and the tab is visible. */
  function whileVisible(el, start, stop) {
    var seen = false;
    function sync() { if (seen && !document.hidden) start(); else stop(); }
    new IntersectionObserver(function (en) { seen = en[0].isIntersecting; sync(); }).observe(el);
    document.addEventListener('visibilitychange', sync);
  }

  /* ------------------------------------------------------------------
     Home hero background: a slow network. Nodes drift, links come and go
     with distance, and packets in the products' colours hop along the
     links, lighting up each node they reach. Static for reduced motion.
     ------------------------------------------------------------------ */
  var hb = document.querySelector('.hero-bg');
  if (hb) {
    var hd, hRaf = 0, hT0 = 0, hLast = 0, hN = [], hPk = [], hNext = 0;
    var HC = ['--outlier', '--killswitch', '--deaddrop', '--badsector'];
    function hRnd(a, b) { return a + Math.random() * (b - a); }
    function hPick(a) { return a[Math.floor(Math.random() * a.length)]; }
    function hLayout() {
      var old = hd;
      hd = fitCanvas(hb);
      if (old && old.w && old.h) hN.forEach(function (n) { n.x *= hd.w / old.w; n.y *= hd.h / old.h; });
      var want = Math.round(Math.min(70, hd.w * hd.h / 17000));
      while (hN.length < want) hN.push({ x: hRnd(0, hd.w), y: hRnd(0, hd.h), vx: hRnd(-0.12, 0.12), vy: hRnd(-0.12, 0.12), hit: -1e9, c: '' });
      hN.length = want;
      hPk = [];
      if (!hRaf) hDraw(0);
    }
    function hDraw(t) {
      var ctx = hd.ctx, w = hd.w, h = hd.h, fg = css('--fg'), N = hN, R = 150, links = [];
      ctx.clearRect(0, 0, w, h);
      ctx.lineWidth = 1;
      ctx.strokeStyle = fg;
      for (var i = 0; i < N.length; i++) for (var j = i + 1; j < N.length; j++) {
        var d = Math.hypot(N[i].x - N[j].x, N[i].y - N[j].y);
        if (d < R) {
          links.push([i, j]);
          ctx.globalAlpha = (1 - d / R) * 0.2;
          ctx.beginPath(); ctx.moveTo(N[i].x, N[i].y); ctx.lineTo(N[j].x, N[j].y); ctx.stroke();
        }
      }
      if (!reduce && t > hNext && links.length) {
        var l = hPick(links), f = Math.random() < 0.5;
        hPk.push({ a: f ? l[0] : l[1], b: f ? l[1] : l[0], t: t, c: css(hPick(HC)), hops: 3 });
        hNext = t + hRnd(250, 600);
      }
      hPk = hPk.filter(function (p) {
        var q = (t - p.t) / 900, a = N[p.a], b = N[p.b];
        if (!a || !b) return false;
        if (q >= 1) {
          b.hit = t; b.c = p.c;
          if (--p.hops > 0) { // hop on to a neighbour
            var nb = links.filter(function (l) { return l[0] === p.b || l[1] === p.b; });
            if (nb.length) { var l = hPick(nb); p.a = p.b; p.b = l[0] === p.b ? l[1] : l[0]; p.t = t; return true; }
          }
          return false;
        }
        var x = a.x + (b.x - a.x) * q, y = a.y + (b.y - a.y) * q;
        ctx.globalAlpha = 0.5; ctx.strokeStyle = p.c;
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(x, y); ctx.stroke();
        ctx.globalAlpha = 1; ctx.fillStyle = p.c;
        ctx.beginPath(); ctx.arc(x, y, 2.4, 0, 6.2832); ctx.fill();
        return true;
      });
      N.forEach(function (n) {
        var k = Math.min(1, Math.max(0, 1 - (t - n.hit) / 1400)); // a redraw at t=0 after a resize can come after a hit
        ctx.globalAlpha = 0.32 + k * 0.68; ctx.fillStyle = k > 0 ? n.c : fg;
        ctx.beginPath(); ctx.arc(n.x, n.y, 1.6 + k * 2.6, 0, 6.2832); ctx.fill();
        if (k > 0) {
          ctx.globalAlpha = k * 0.6; ctx.strokeStyle = n.c;
          ctx.beginPath(); ctx.arc(n.x, n.y, 4 + (1 - k) * 16, 0, 6.2832); ctx.stroke();
        }
      });
      ctx.globalAlpha = 1;
    }
    // every frame the display gives (60, 120, 144 Hz...); movement scales with time, not frames
    function hStep(now) {
      if (!hT0) hT0 = now;
      var k = Math.min(now - hLast, 100) / 33.3;
      hLast = now;
      hN.forEach(function (n) {
        n.x += n.vx * k; n.y += n.vy * k;
        if (n.x < 0 || n.x > hd.w) n.vx *= -1;
        if (n.y < 0 || n.y > hd.h) n.vy *= -1;
      });
      hDraw(now - hT0);
      hRaf = requestAnimationFrame(hStep);
    }
    hLayout();
    if ('ResizeObserver' in window) new ResizeObserver(hLayout).observe(hb);
    if (!reduce) whileVisible(hb,
      function () { if (!hRaf) { hLast = performance.now(); hRaf = requestAnimationFrame(hStep); } },
      function () { cancelAnimationFrame(hRaf); hRaf = 0; });
  }

  /* ------------------------------------------------------------------
     DEADDROP live map: bubbles on springs. Drag one onto another to link
     them; every new link takes the next of the app's link types, in the
     colours of its STUDIO theme.
     ------------------------------------------------------------------ */
  var dm = document.getElementById('dd-map');
  if (dm) {
    var KINDS = [
      { en: 'EVIDENCE', pl: 'DOWÓD', c: '#7cff6b' },
      { en: 'CONTRADICTS', pl: 'PRZECZY', c: '#ff4b40' },
      { en: 'DEPENDS ON', pl: 'ZALEŻY OD', c: '#f7e600' },
      { en: 'SOURCE', pl: 'ŹRÓDŁO', c: '#2dd9da' },
      { en: 'PART OF', pl: 'CZĘŚĆ', c: '#ecebe6' }
    ];
    var NODES = [
      ['Idea', 'Pomysł', 0, 0, 1], ['Plan', 'Plan', 1, -0.6, 0.9], ['Draft', 'Szkic', -1, -0.5, 0.7],
      ['Sources', 'Źródła', -1.1, 0.7, 0.45], ['Questions', 'Pytania', 1.1, 0.7, 0.6],
      ['To do', 'Do zrobienia', 0.15, 1.25, 0.3], ['Old notes', 'Stare notatki', 0.2, -1.4, 0.15]
    ];
    var START = [[0, 1, -1], [0, 2, -1], [1, 4, 0], [2, 3, 3], [1, 6, 4]];
    var outLink = document.getElementById('dd-out');
    var dd, nodes, links, kindAt, drag = null, over = null, dRaf = 0, last = 0, flash = null;

    function dReset() {
      var r = Math.min(dd.w, dd.h) * 0.27;
      nodes = NODES.map(function (n, i) {
        return { en: n[0], pl: n[1], x: dd.w / 2 + n[2] * r, y: dd.h / 2 + n[3] * r, vx: 0, vy: 0,
                 heat: n[4], r: i === 0 ? 17 : 13, ph: i * 1.7 };
      });
      links = START.map(function (l) { return { a: l[0], b: l[1], k: l[2], t: -1e9 }; });
      kindAt = 0; flash = null;
      if (outLink) outLink.textContent = String(links.length).padStart(2, '0');
      for (var i = 0; reduce && i < 400; i++) dPhys(16, 0);
    }

    function dPhys(dt, t) {
      var k = dt / 16, cx = dd.w / 2, cy = dd.h / 2;
      for (var i = 0; i < nodes.length; i++) {
        var a = nodes[i];
        for (var j = i + 1; j < nodes.length; j++) {
          var b = nodes[j], dx = b.x - a.x, dy = b.y - a.y, d2 = dx * dx + dy * dy + 0.01, d = Math.sqrt(d2);
          var f = Math.min(4, 2600 / d2);
          a.vx -= dx / d * f * k; a.vy -= dy / d * f * k; b.vx += dx / d * f * k; b.vy += dy / d * f * k;
        }
        a.vx += (cx - a.x) * 0.0016 * k; a.vy += (cy - a.y) * 0.0016 * k;
        if (!reduce) { a.vx += Math.cos(t / 2300 + a.ph) * 0.012 * k; a.vy += Math.sin(t / 2900 + a.ph) * 0.012 * k; }
      }
      var rest = Math.min(dd.w, dd.h) * 0.26;
      links.forEach(function (l) {
        var a = nodes[l.a], b = nodes[l.b], dx = b.x - a.x, dy = b.y - a.y, d = Math.sqrt(dx * dx + dy * dy) || 1;
        var f = (d - rest) * 0.004 * k;
        a.vx += dx / d * f; a.vy += dy / d * f; b.vx -= dx / d * f; b.vy -= dy / d * f;
      });
      nodes.forEach(function (n) {
        if (drag && drag.n === n) { n.vx = n.vy = 0; return; }
        n.vx *= 0.86; n.vy *= 0.86;
        n.x += n.vx * k; n.y += n.vy * k;
        n.x = Math.max(n.r + 8, Math.min(dd.w - n.r - 8, n.x));
        n.y = Math.max(n.r + 8, Math.min(dd.h - n.r - 30, n.y));
      });
    }

    function dDraw(t) {
      var ctx = dd.ctx, fg = css('--fg'), fg3 = css('--fg-3'), bg = css('--bg-2'), L = lang();
      ctx.clearRect(0, 0, dd.w, dd.h);
      links.forEach(function (l) {
        var a = nodes[l.a], b = nodes[l.b], kind = KINDS[l.k];
        var age = t - l.t, grow = reduce ? 1 : Math.min(1, age / 420);
        ctx.strokeStyle = kind ? kind.c : fg3;
        ctx.globalAlpha = kind ? 0.85 : 0.5;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(a.x + (b.x - a.x) * grow, a.y + (b.y - a.y) * grow);
        ctx.stroke();
      });
      ctx.globalAlpha = 1;
      if (drag && over) {
        ctx.strokeStyle = KINDS[kindAt % KINDS.length].c;
        ctx.setLineDash([3, 4]);
        ctx.beginPath(); ctx.arc(over.x, over.y, over.r + 9, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.font = '500 9.5px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      nodes.forEach(function (n) {
        var hot = 0.35 + n.heat * 0.65;
        ctx.globalAlpha = 1;
        ctx.fillStyle = bg;
        ctx.beginPath(); ctx.arc(n.x, n.y, n.r + 4, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = fg3; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(n.x, n.y, n.r + 4, 0, Math.PI * 2); ctx.stroke();
        ctx.globalAlpha = hot;
        ctx.fillStyle = fg;
        ctx.beginPath(); ctx.arc(n.x, n.y, n.r - 1, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 1;
        ctx.fillStyle = n === nodes[0] ? css('--deaddrop-core') : bg;
        ctx.beginPath(); ctx.arc(n.x, n.y, n === nodes[0] ? 5 : 3, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = fg; ctx.globalAlpha = 0.5 + hot * 0.5;
        ctx.fillText((L === 'pl' ? n.pl : n.en).toUpperCase(), n.x, n.y + n.r + 19);
      });
      if (flash && t - flash.t < 1600) {
        var f = flash, p = Math.min(1, (t - f.t) / 200) * Math.min(1, (1600 - (t - f.t)) / 400);
        var mx = (nodes[f.a].x + nodes[f.b].x) / 2, my = (nodes[f.a].y + nodes[f.b].y) / 2;
        var label = L === 'pl' ? KINDS[f.k].pl : KINDS[f.k].en, w = ctx.measureText(label).width + 12;
        ctx.globalAlpha = p;
        ctx.fillStyle = bg; ctx.fillRect(mx - w / 2, my - 9, w, 17);
        ctx.strokeStyle = KINDS[f.k].c; ctx.lineWidth = 1; ctx.strokeRect(mx - w / 2 + 0.5, my - 8.5, w - 1, 16);
        ctx.fillStyle = KINDS[f.k].c; ctx.fillText(label, mx, my + 3.5);
      }
      ctx.globalAlpha = 1;
    }

    function dStep(now) {
      var dt = Math.min(32, now - (last || now)); last = now;
      dPhys(dt, now);
      dDraw(now);
      dRaf = requestAnimationFrame(dStep);
    }
    function redraw() { if (!dRaf) dDraw(performance.now()); }

    function at(e) { var r = dm.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
    function hit(p, skip) {
      for (var i = nodes.length - 1; i >= 0; i--) {
        var n = nodes[i];
        if (n !== skip && Math.hypot(n.x - p.x, n.y - p.y) < n.r + 14) return n;
      }
      return null;
    }
    dm.addEventListener('touchstart', function (e) {
      var t = e.touches[0], r = dm.getBoundingClientRect();
      if (hit({ x: t.clientX - r.left, y: t.clientY - r.top })) e.preventDefault();
    }, { passive: false });
    dm.addEventListener('pointerdown', function (e) {
      var p = at(e), n = hit(p);
      if (!n) return;
      drag = { n: n, dx: n.x - p.x, dy: n.y - p.y };
      dm.setPointerCapture(e.pointerId);
      dm.classList.add('grab');
    });
    dm.addEventListener('pointermove', function (e) {
      if (!drag) return;
      var p = at(e);
      drag.n.x = p.x + drag.dx; drag.n.y = p.y + drag.dy;
      over = hit(drag.n, drag.n);
      redraw();
    });
    function drop() {
      if (!drag) return;
      if (over) {
        var a = nodes.indexOf(drag.n), b = nodes.indexOf(over);
        var had = links.filter(function (l) { return (l.a === a && l.b === b) || (l.a === b && l.b === a); })[0];
        var k = kindAt++ % KINDS.length, now = performance.now();
        if (had) { had.k = k; had.t = now; } else links.push({ a: a, b: b, k: k, t: now });
        flash = { a: a, b: b, k: k, t: now };
        over.heat = drag.n.heat = 1;
        // push the dropped bubble back out so the pair stays readable
        var dx = drag.n.x - over.x || 1, dy = drag.n.y - over.y, d = Math.hypot(dx, dy) || 1;
        drag.n.x = over.x + dx / d * 60; drag.n.y = over.y + dy / d * 60;
        if (outLink) outLink.textContent = String(links.length).padStart(2, '0');
      }
      drag = null; over = null;
      dm.classList.remove('grab');
      if (reduce) { for (var i = 0; i < 200; i++) dPhys(16, 0); }
      redraw();
    }
    dm.addEventListener('pointerup', drop);
    dm.addEventListener('pointercancel', drop);
    var dReplay = document.getElementById('dd-reset');
    if (dReplay) dReplay.addEventListener('click', function () { dReset(); redraw(); });

    function dLayout() {
      var old = dd;
      dd = fitCanvas(dm);
      if (!old || !old.w || !old.h) dReset();
      else nodes.forEach(function (n) { n.x *= dd.w / old.w; n.y *= dd.h / old.h; });
      redraw();
    }
    dLayout();
    if ('ResizeObserver' in window) new ResizeObserver(dLayout).observe(dm);
    document.addEventListener('langchange', redraw);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(redraw);
    if (!reduce) whileVisible(dm,
      function () { if (!dRaf) { last = 0; dRaf = requestAnimationFrame(dStep); } },
      function () { cancelAnimationFrame(dRaf); dRaf = 0; });
  }
  /* DEADDROP depth: frames tilt toward the cursor, with a glare in their colour. */
  if (!reduce && window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
    document.querySelectorAll('.dd-layers .frame').forEach(function (f) {
      f.addEventListener('pointermove', function (e) {
        var r = f.getBoundingClientRect(), px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
        f.classList.add('tilt');
        f.style.transform = 'perspective(900px) rotateX(' + ((0.5 - py) * 9).toFixed(2) + 'deg) rotateY(' + ((px - 0.5) * 11).toFixed(2) + 'deg) translateY(-6px)';
        f.style.setProperty('--mx', (px * 100).toFixed(1) + '%');
        f.style.setProperty('--my', (py * 100).toFixed(1) + '%');
      });
      f.addEventListener('pointerleave', function () { f.classList.remove('tilt'); f.style.transform = ''; });
    });
  }

  /* DEADDROP themes: try one on the whole page; it opens as a circle from the card. */
  var tryBtns = document.querySelectorAll('.dd-themes button, .strip .try');
  tryBtns.forEach(function (b) {
    b.addEventListener('click', function (e) {
      var on = b.getAttribute('aria-pressed') !== 'true';
      var st = getComputedStyle(b), c = st.getPropertyValue('--c').trim(), bg = st.getPropertyValue('--bg-t').trim();
      function apply() {
        tryBtns.forEach(function (o) { o.setAttribute('aria-pressed', String(on && o === b)); });
        var bs = document.body.style;
        if (on) {
          bs.setProperty('--acc', c);
          bs.setProperty('--acc-2', c);
          bs.setProperty('--acc-soft', 'color-mix(in srgb, ' + c + ' 8%, transparent)');
          bs.setProperty('--bg', bg);
          bs.setProperty('--dd-grad', 'linear-gradient(100deg, ' + c + ', ' + c + ')');
        } else ['--acc', '--acc-2', '--acc-soft', '--bg', '--dd-grad'].forEach(function (k) { bs.removeProperty(k); });
      }
      if (reduce || !document.startViewTransition) { apply(); return; }
      var r = b.getBoundingClientRect();
      var x = e.clientX || r.left + r.width / 2, y = e.clientY || r.top + r.height / 2;
      var R = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
      document.startViewTransition(apply).ready.then(function () {
        root.animate({ clipPath: ['circle(0 at ' + x + 'px ' + y + 'px)', 'circle(' + R + 'px at ' + x + 'px ' + y + 'px)'] },
          { duration: 750, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)', pseudoElement: '::view-transition-new(root)' });
      });
    });
  });

  /* DEADDROP ending: drifting dots in the six link colours. The cursor (or, on
     touch, a slow wanderer) links up the ones near it: connect the dots. */
  var fc = document.querySelector('.dd-dots');
  if (fc) {
    var fd, fPts = [], fPtr = null, fRaf = 0, fLast = 0, fT = 0;
    var FK = ['--k-ev', '--k-co', '--k-de', '--k-so', '--k-pa', '--k-plain'];
    function fLayout() {
      fd = fitCanvas(fc);
      var n = Math.round(Math.min(64, Math.max(22, fd.w * fd.h / 15000)));
      fPts = [];
      for (var i = 0; i < n; i++) fPts.push({ x: Math.random() * fd.w, y: Math.random() * fd.h, vx: (Math.random() - 0.5) * 0.3, vy: (Math.random() - 0.5) * 0.3, c: css(FK[i % 6]), r: 1.2 + Math.random() * 1.6, lit: 0 });
      fDraw();
    }
    function fDraw() {
      var ctx = fd.ctx, w = fd.w, h = fd.h, fg = css('--fg');
      ctx.clearRect(0, 0, w, h);
      var p = fPtr || { x: w * (0.5 + 0.36 * Math.sin(fT / 5200)), y: h * (0.5 + 0.32 * Math.sin(fT / 3700 + 1)) };
      var R = Math.min(280, Math.max(160, w * 0.22));
      ctx.lineWidth = 1;
      ctx.strokeStyle = fg;
      for (var i = 0; i < fPts.length; i++) for (var j = i + 1; j < fPts.length; j++) {
        var a = fPts[i], b = fPts[j], d = Math.hypot(a.x - b.x, a.y - b.y);
        if (d < 120) { ctx.globalAlpha = (1 - d / 120) * 0.12; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
      }
      fPts.forEach(function (q) {
        var d = Math.hypot(q.x - p.x, q.y - p.y), k = d < R ? 1 - d / R : 0;
        q.lit += (k - q.lit) * 0.12;
        if (q.lit > 0.02) { ctx.globalAlpha = q.lit * 0.85; ctx.strokeStyle = q.c; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke(); }
        ctx.globalAlpha = 0.5 + q.lit * 0.5; ctx.fillStyle = q.c;
        ctx.beginPath(); ctx.arc(q.x, q.y, q.r + q.lit * 2, 0, 6.2832); ctx.fill();
      });
      ctx.globalAlpha = 0.6; ctx.strokeStyle = fg;
      ctx.beginPath(); ctx.arc(p.x, p.y, 5, 0, 6.2832); ctx.stroke();
      ctx.globalAlpha = 1;
    }
    function fStep(now) {
      if (now - fLast > 33) {
        fT += Math.min(now - fLast, 100); fLast = now;
        fPts.forEach(function (q) {
          q.x += q.vx; q.y += q.vy;
          if (q.x < 0 || q.x > fd.w) q.vx *= -1;
          if (q.y < 0 || q.y > fd.h) q.vy *= -1;
        });
        fDraw();
      }
      fRaf = requestAnimationFrame(fStep);
    }
    var fSec = fc.parentElement;
    fSec.addEventListener('pointermove', function (e) { var r = fc.getBoundingClientRect(); fPtr = { x: e.clientX - r.left, y: e.clientY - r.top }; });
    ['pointerleave', 'pointercancel'].forEach(function (t) { fSec.addEventListener(t, function () { fPtr = null; }); });
    fLayout();
    if ('ResizeObserver' in window) new ResizeObserver(fLayout).observe(fc);
    if (!reduce) whileVisible(fc,
      function () { if (!fRaf) { fLast = performance.now(); fRaf = requestAnimationFrame(fStep); } },
      function () { cancelAnimationFrame(fRaf); fRaf = 0; });
  }
  /* DEADDROP: a text selection is painted as one red-to-violet gradient that runs
     across every selected line (CSS ::selection only takes flat colours). */
  var selLayer = null, selRaf = 0;
  function selClear() {
    if (selLayer) selLayer.textContent = '';
    root.classList.remove('dd-sel');
  }
  function selPaint() {
    selRaf = 0;
    var sel = document.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return selClear();
    var r = sel.getRangeAt(0), host = r.commonAncestorContainer;
    if (host.nodeType !== 1) host = host.parentElement;
    if (!host || !host.closest('.theme-deaddrop') || host.closest('input, textarea')) return selClear();
    var rects = [], walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT), n, sub = document.createRange();
    while ((n = walker.nextNode()) && rects.length < 800) {
      if (!r.intersectsNode(n) || !n.data.trim()) continue;
      sub.setStart(n, n === r.startContainer ? r.startOffset : 0);
      sub.setEnd(n, n === r.endContainer ? r.endOffset : n.length);
      [].forEach.call(sub.getClientRects(), function (q) { if (q.width > 0.5 && q.height > 0) rects.push(q); });
    }
    if (!rects.length) return selClear();
    var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    rects.forEach(function (q) { x0 = Math.min(x0, q.left); y0 = Math.min(y0, q.top); x1 = Math.max(x1, q.right); y1 = Math.max(y1, q.bottom); });
    if (!selLayer) {
      selLayer = document.createElement('div');
      selLayer.className = 'sel-layer';
      selLayer.setAttribute('aria-hidden', 'true');
      document.body.appendChild(selLayer);
    }
    var sx = window.scrollX, sy = window.scrollY, html = '';
    rects.forEach(function (q) {
      html += '<i style="left:' + (q.left + sx) + 'px;top:' + (q.top + sy) + 'px;width:' + q.width + 'px;height:' + q.height +
        'px;background-size:' + (x1 - x0) + 'px ' + (y1 - y0) + 'px;background-position:' + (x0 - q.left) + 'px ' + (y0 - q.top) + 'px"></i>';
    });
    selLayer.innerHTML = html;
    root.classList.add('dd-sel');
  }
  if (document.querySelector('.theme-deaddrop')) {
    document.addEventListener('selectionchange', function () { if (!selRaf) selRaf = requestAnimationFrame(selPaint); });
    window.addEventListener('resize', function () { if (!selRaf) selRaf = requestAnimationFrame(selPaint); });
  }
  /* ------------------------------------------------------------------
     Panes that lean toward the cursor like glass: the home Galton window
     and anything marked data-tilt.
     ------------------------------------------------------------------ */
  if (!reduce && window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
    document.querySelectorAll('.hero .galton, [data-tilt]').forEach(function (el) {
      var ev = null, raf = 0;
      var tilt = function () {
        raf = 0;
        var r = el.getBoundingClientRect();
        var x = Math.min(Math.max((ev.clientX - r.left) / r.width, 0), 1);
        var y = Math.min(Math.max((ev.clientY - r.top) / r.height, 0), 1);
        el.style.transform = 'perspective(1100px) rotateX(' + ((0.5 - y) * 7).toFixed(2) + 'deg) rotateY(' + ((x - 0.5) * 7).toFixed(2) + 'deg)';
        el.style.setProperty('--mx', (x * 100).toFixed(1) + '%');
        el.style.setProperty('--my', (y * 100).toFixed(1) + '%');
      };
      el.addEventListener('pointermove', function (e) {
        ev = e;
        el.classList.add('tilt');
        if (!raf) raf = requestAnimationFrame(tilt);
      });
      el.addEventListener('pointerleave', function () {
        cancelAnimationFrame(raf); raf = 0;
        el.classList.remove('tilt');
        el.style.transform = '';
        el.style.removeProperty('--mx');
        el.style.removeProperty('--my');
      });
    });
  }

  /* The page light takes the colour of the product card in the middle of the screen. */
  var amb = document.querySelector('.ambient');
  if (amb && 'IntersectionObserver' in window) {
    var ambCur = null;
    var ambIo = new IntersectionObserver(function (en) {
      en.forEach(function (e) {
        if (e.isIntersecting) ambCur = e.target;
        else if (ambCur === e.target) ambCur = null;
      });
      if (!ambCur) { amb.style.removeProperty('--amb-a'); amb.style.removeProperty('--amb-b'); return; }
      var st = getComputedStyle(ambCur), a = st.getPropertyValue('--acc').trim(), b = st.getPropertyValue('--acc-2').trim() || a;
      amb.style.setProperty('--amb-a', 'color-mix(in srgb, ' + a + ' 11%, transparent)');
      amb.style.setProperty('--amb-b', 'color-mix(in srgb, ' + b + ' 7%, transparent)');
    }, { rootMargin: '-45% 0px -45% 0px' });
    document.querySelectorAll('[data-amb]').forEach(function (el) { ambIo.observe(el); });
  }

  /* Each section's top rule glints once as it scrolls in. */
  if (!reduce && 'IntersectionObserver' in window) {
    var seenIo = new IntersectionObserver(function (en) {
      en.forEach(function (e) {
        if (!e.isIntersecting) return;
        e.target.classList.add('seen');
        seenIo.unobserve(e.target);
      });
    }, { rootMargin: '0px 0px -12% 0px' });
    document.querySelectorAll('.section').forEach(function (el) { seenIo.observe(el); });
  }

  /* Principles and bento cells: a soft spotlight follows the cursor. */
  document.querySelectorAll('.principle, .cell').forEach(function (el) {
    el.addEventListener('pointermove', function (e) {
      var r = el.getBoundingClientRect();
      el.style.setProperty('--mx', (e.clientX - r.left) + 'px');
      el.style.setProperty('--my', (e.clientY - r.top) + 'px');
    });
  });

  /* ------------------------------------------------------------------
     Games section: a quiet minefield. Cells open in small floods and
     around the cursor, show their numbers and flags, then close again.
     ------------------------------------------------------------------ */
  var sb = document.querySelector('.sector-bg');
  if (sb) {
    var SZ = 36, sd, sK, sC = [], sCols = 0, sRows = 0, sRaf = 0, sLast = 0, sNext = 0, sPx = -1, sPy = -1;
    var sCell = function (x, y) { return x >= 0 && y >= 0 && x < sCols && y < sRows ? sC[y * sCols + x] : null; };
    var sLayout = function () {
      sd = fitCanvas(sb);
      sK = { fg: css('--fg'), num: css('--badsector'), flag: css('--badsector-2'), font: '600 13px ' + css('--mono') };
      sCols = Math.ceil(sd.w / SZ); sRows = Math.ceil(sd.h / SZ); sC = [];
      for (var i = 0; i < sCols * sRows; i++) sC.push({ m: Math.random() < 0.14, n: 0, v: 0, from: 0, until: 0 });
      for (var y = 0; y < sRows; y++) for (var x = 0; x < sCols; x++) {
        for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) {
          var o = sCell(x + dx, y + dy);
          if ((dx || dy) && o && o.m) sC[y * sCols + x].n++;
        }
      }
    };
    var sOpen = function (c, from, life) {
      if (c.until < from) c.from = from;
      c.until = Math.max(c.until, from + life);
    };
    // open the way minesweeper does: empty cells spread to their neighbours, numbers stop the spread
    var sFlood = function (now, life) {
      var start = Math.floor(Math.random() * sC.length);
      if (sC[start].m) return;
      var q = [[start % sCols, Math.floor(start / sCols), 0]], seen = {}, count = 0;
      seen[start] = 1;
      while (q.length && count < 22) {
        var it = q.shift(), c = sCell(it[0], it[1]);
        sOpen(c, now + it[2] * 70, life); count++;
        for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) {
          var x = it[0] + dx, y = it[1] + dy, o = sCell(x, y), id = y * sCols + x;
          if (!o || seen[id]) continue;
          seen[id] = 1;
          if (o.m) { if (c.n && Math.random() < 0.5) sOpen(o, now + it[2] * 70 + 300, life); }
          else if (!c.n) q.push([x, y, it[2] + 1]);
        }
      }
    };
    var sDraw = function (now, k) {
      var ctx = sd.ctx, fg = sK.fg, num = sK.num, flag = sK.flag;
      ctx.clearRect(0, 0, sd.w, sd.h);
      ctx.font = sK.font;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (var i = 0; i < sC.length; i++) {
        var c = sC[i], on = now >= c.from && now < c.until ? 1 : 0;
        c.v = k < 0 ? on : c.v + (on - c.v) * Math.min(1, k / (on ? 140 : 900));
        var x = (i % sCols) * SZ, y = Math.floor(i / sCols) * SZ;
        // covered tile, fading out as the cell opens
        ctx.globalAlpha = 0.035 * (1 - c.v);
        ctx.fillStyle = fg;
        ctx.fillRect(x + 2, y + 2, SZ - 4, SZ - 4);
        if (c.v < 0.02) continue;
        if (c.m) {
          ctx.globalAlpha = 0.65 * c.v;
          ctx.fillStyle = flag;
          ctx.beginPath(); ctx.moveTo(x + 14, y + 10); ctx.lineTo(x + 24, y + 14.5); ctx.lineTo(x + 14, y + 19); ctx.fill();
          ctx.fillRect(x + 13, y + 10, 1.5, 16);
        } else if (c.n) {
          ctx.globalAlpha = 0.6 * c.v;
          ctx.fillStyle = num;
          ctx.fillText(c.n, x + SZ / 2, y + SZ / 2 + 1);
        } else {
          ctx.globalAlpha = 0.03 * c.v;
          ctx.fillStyle = num;
          ctx.fillRect(x + 1, y + 1, SZ - 2, SZ - 2);
        }
      }
      ctx.globalAlpha = 1;
    };
    var sStep = function (now) {
      var k = Math.min(now - sLast, 100);
      sLast = now;
      if (now > sNext) { sFlood(now, 3800); sNext = now + 700 + Math.random() * 900; }
      if (sPx >= 0) {
        var cx = Math.floor(sPx / SZ), cy = Math.floor(sPy / SZ);
        for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) {
          var o = sCell(cx + dx, cy + dy);
          if (o) sOpen(o, now, 1600);
        }
      }
      sDraw(now, k);
      sRaf = requestAnimationFrame(sStep);
    };
    var sStill = function () {
      sLayout();
      for (var i = 0; i < 6; i++) sFlood(0, 1e12);
      sDraw(1e9, -1);
    };
    var sGames = sb.parentNode;
    sGames.addEventListener('pointermove', function (e) {
      var r = sb.getBoundingClientRect();
      sPx = e.clientX - r.left; sPy = e.clientY - r.top;
    });
    sGames.addEventListener('pointerleave', function () { sPx = sPy = -1; });
    if (reduce) {
      sStill();
      if ('ResizeObserver' in window) new ResizeObserver(sStill).observe(sb);
    } else {
      sLayout();
      if ('ResizeObserver' in window) new ResizeObserver(sLayout).observe(sb);
      whileVisible(sb,
        function () { if (!sRaf) { sLast = performance.now(); sRaf = requestAnimationFrame(sStep); } },
        function () { cancelAnimationFrame(sRaf); sRaf = 0; });
    }
  }

  /* ------------------------------------------------------------------
     Contact section: a bank of oscilloscope lines; now and then a pulse
     in one of the products' colours runs along one of them.
     ------------------------------------------------------------------ */
  var qb = document.querySelector('.signal-bg');
  if (qb) {
    var QGAP = 40, qd, qRaf = 0, qT0 = 0, qP = [], qNext = 0;
    var QC = ['--outlier', '--killswitch', '--deaddrop', '--badsector'];
    var qLayout = function () { qd = fitCanvas(qb); if (reduce) qDraw(4000); };
    var qDraw = function (t) {
      var ctx = qd.ctx, W = qd.w, n = Math.floor(qd.h / QGAP), fg = css('--fg');
      if (!reduce && t > qNext) {
        qP.push({ line: 1 + Math.floor(Math.random() * Math.max(1, n - 1)), t: t, c: css(QC[Math.floor(Math.random() * QC.length)]),
          dir: Math.random() < 0.5 ? 1 : -1, amp: 12 + Math.random() * 12 });
        qNext = t + 1100 + Math.random() * 1300;
      }
      qP = qP.filter(function (p) { return t - p.t < 4600; });
      ctx.clearRect(0, 0, W, qd.h);
      ctx.lineWidth = 1;
      for (var i = 1; i <= n; i++) {
        var y0 = i * QGAP, hot = null, px = 0;
        qP.forEach(function (p) { if (p.line === i) hot = p; });
        if (hot) { var q = (t - hot.t) / 4600; px = hot.dir > 0 ? -220 + q * (W + 440) : W + 220 - q * (W + 440); }
        ctx.beginPath();
        for (var x = 0; x <= W; x += 5) {
          var y = y0 + Math.sin(x * 0.012 + t * 0.0009 + i * 1.7) * 1.4 + Math.sin(x * 0.031 - t * 0.0013 + i) * 0.8;
          if (hot) y += Math.exp(-Math.pow((x - px) / 130, 2)) * hot.amp * Math.sin(x * 0.11 - t * 0.014);
          if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.globalAlpha = 0.08; ctx.strokeStyle = fg; ctx.stroke();
        if (hot) {
          // only the stretch around the pulse takes the colour
          var gr = ctx.createLinearGradient(px - 260, 0, px + 260, 0);
          gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(0.5, hot.c); gr.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.globalAlpha = 0.75; ctx.strokeStyle = gr; ctx.lineWidth = 1.5; ctx.stroke(); ctx.lineWidth = 1;
        }
      }
      ctx.globalAlpha = 1;
    };
    var qStep = function (now) {
      if (!qT0) qT0 = now;
      qDraw(now - qT0);
      qRaf = requestAnimationFrame(qStep);
    };
    qLayout();
    if ('ResizeObserver' in window) new ResizeObserver(qLayout).observe(qb);
    if (!reduce) whileVisible(qb,
      function () { if (!qRaf) qRaf = requestAnimationFrame(qStep); },
      function () { cancelAnimationFrame(qRaf); qRaf = 0; });
  }

  /* Data requests: the button unfolds the list of apps. */
  var drB = document.querySelector('.dr-toggle');
  if (drB) {
    var drM = document.getElementById(drB.getAttribute('aria-controls'));
    drB.addEventListener('click', function () {
      var open = drB.getAttribute('aria-expanded') !== 'true';
      drB.setAttribute('aria-expanded', open ? 'true' : 'false');
      drM.classList.toggle('open', open);
    });
  }
  /* Stats count up when they scroll in; a zero spins through numbers and still lands on zero. */
  if (!reduce && 'IntersectionObserver' in window) {
    var stIo = new IntersectionObserver(function (en) {
      en.forEach(function (e) {
        if (!e.isIntersecting) return;
        stIo.unobserve(e.target);
        var el = e.target, end = +el.getAttribute('data-n'), t0 = performance.now(), dur = end ? 1200 : 800;
        var tick = function (now) {
          var q = Math.min((now - t0) / dur, 1);
          el.textContent = q >= 1 ? end : end ? Math.round(end * (1 - Math.pow(1 - q, 3))) : Math.floor(Math.random() * 100);
          if (q < 1) requestAnimationFrame(tick); else el.dataset.counted = '1';
        };
        requestAnimationFrame(tick);
      });
    }, { threshold: 0.6 });
    document.querySelectorAll('.stat .n').forEach(function (n) {
      var v = n.textContent.trim();
      if (!/^\d+$/.test(v)) return;
      n.setAttribute('data-n', v);
      n.textContent = '0';
      stIo.observe(n);
    });
  }

  /* ------------------------------------------------------------------
     Outlier hero: the population as a bell curve of dots. The cursor
     lights up the dots near it; one dot sits alone in the far tail.
     ------------------------------------------------------------------ */
  var op = document.querySelector('.ol-pop');
  if (op) {
    var od, oBase = 0, oCols = [], oPtr = null, oRaf = 0, oT0 = 0, oOut = null;
    var oLayout = function () {
      od = fitCanvas(op); oCols = [];
      var step = 14, n = Math.floor(od.w / step), cx = od.w * 0.5, sig = od.w * 0.12;
      for (var i = 0; i < n; i++) {
        var x = i * step + step / 2, z = (x - cx) / sig;
        oCols.push({ x: x, k: Math.round(15 * Math.exp(-z * z / 2)), ph: Math.random() * 6.28 });
      }
      // the curve sits on the bottom of the first screen, even when the hero is taller
      oBase = Math.min(od.h, window.innerHeight) - 36;
      oOut = { x: Math.max(24, cx - sig * 3.4), y: oBase };
      if (reduce) oDraw(0);
    };
    var oDraw = function (t) {
      var ctx = od.ctx, fg = css('--fg'), acc = css('--acc'), base = oBase;
      ctx.clearRect(0, 0, od.w, od.h);
      oCols.forEach(function (c) {
        for (var j = 0; j < c.k; j++) {
          var y = base - j * 11 + Math.sin(t * 0.0012 + c.ph + j * 0.4) * 1.2;
          var d = oPtr ? Math.hypot(c.x - oPtr.x, y - oPtr.y) : 1e9, lit = Math.max(0, 1 - d / 150);
          ctx.globalAlpha = 0.14 + lit * 0.55;
          ctx.fillStyle = lit > 0 ? acc : fg;
          ctx.fillRect(c.x - 1.5, y - 1.5, 3, 3);
        }
      });
      // the one in the tail
      var q = (t % 2600) / 2600;
      ctx.fillStyle = acc; ctx.strokeStyle = acc;
      ctx.globalAlpha = (1 - q) * 0.6;
      ctx.beginPath(); ctx.arc(oOut.x, oOut.y, 4 + q * 20, 0, 6.2832); ctx.stroke();
      ctx.globalAlpha = 0.9;
      ctx.fillRect(oOut.x - 3, oOut.y - 3, 6, 6);
      ctx.globalAlpha = 0.55;
      ctx.font = '500 10px ' + css('--mono');
      ctx.fillText(lang() === 'pl' ? 'TY?' : 'YOU?', oOut.x + 12, oOut.y - 8);
      ctx.globalAlpha = 1;
    };
    var oStep = function (now) {
      if (!oT0) oT0 = now;
      oDraw(now - oT0);
      oRaf = requestAnimationFrame(oStep);
    };
    var oHero = op.parentNode;
    oHero.addEventListener('pointermove', function (e) {
      var r = op.getBoundingClientRect();
      oPtr = { x: e.clientX - r.left, y: e.clientY - r.top };
    });
    oHero.addEventListener('pointerleave', function () { oPtr = null; });
    oLayout();
    if ('ResizeObserver' in window) new ResizeObserver(oLayout).observe(op);
    if (!reduce) whileVisible(op,
      function () { if (!oRaf) oRaf = requestAnimationFrame(oStep); },
      function () { cancelAnimationFrame(oRaf); oRaf = 0; });
  }

  /* Outlier ending: the cat. It gets hungry; a click feeds it. Meals are kept on this device only. */
  var cat = document.querySelector('.cat');
  if (cat) {
    var catN = cat.querySelector('.cat-n'), catEyes = cat.querySelector('.cat-eyes'), catT = 0, meals = 0;
    try { meals = +localStorage.getItem('ms-cat') || 0; } catch (err) {}
    catN.textContent = meals;
    var catHungry = function () { cat.classList.add('hungry'); catEyes.textContent = '( -.- )'; };
    catHungry();
    cat.addEventListener('click', function (e) {
      meals++;
      catN.textContent = meals;
      try { localStorage.setItem('ms-cat', meals); } catch (err) {}
      var eat = function () {
        cat.classList.remove('hungry', 'fed');
        void cat.offsetWidth;
        cat.classList.add('fed');
        catEyes.textContent = '( ^.^ )';
        clearTimeout(catT);
        catT = setTimeout(catHungry, 9000);
      };
      if (reduce) return eat();
      // a fish flies in from where you clicked
      var face = cat.querySelector('.cat-face').getBoundingClientRect();
      var x0 = (e.clientX || face.left) - 90, y0 = (e.clientY || face.top) - 70;
      var fish = document.createElement('span');
      fish.className = 'cat-fish';
      fish.textContent = '><>';
      fish.style.left = x0 + 'px'; fish.style.top = y0 + 'px';
      document.body.appendChild(fish);
      fish.animate([
        { transform: 'translate(0, 0) rotate(-20deg)', opacity: 0 },
        { opacity: 1, offset: 0.2 },
        { transform: 'translate(' + (face.left + face.width / 2 - x0 - 12) + 'px, ' + (face.top + face.height / 2 - y0 - 8) + 'px) rotate(20deg) scale(0.6)', opacity: 1 }
      ], { duration: 550, easing: 'cubic-bezier(0.5, 0, 0.6, 1)' }).onfinish = function () { fish.remove(); eat(); };
    });
  }

  /* ------------------------------------------------------------------
     Killswitch hero: columns of an endless feed scroll up and vanish at
     the kill line. Now and then one starts to binge, speeds up and gets
     cut: it flashes red and stops.
     ------------------------------------------------------------------ */
  var kb = document.querySelector('.ks-bg');
  if (kb) {
    var kd, kCols = [], kRaf = 0, kLast = 0, kNext = 0, kLine = 0, KW = 96, KG = 18;
    var kLayout = function () {
      kd = fitCanvas(kb); kCols = [];
      kLine = Math.max(88, kd.h * 0.12);
      for (var i = 0, n = Math.ceil(kd.w / (KW + KG)); i < n; i++) {
        kCols.push({ x: i * (KW + KG) + 9, ch: 130 + (i * 7 % 3) * 34, off: Math.random() * 300, v: 16 + Math.random() * 10, boost: 0, cut: 0 });
      }
      if (reduce) kDraw(0);
    };
    var kDraw = function (now) {
      var ctx = kd.ctx, fg = css('--fg'), red = css('--killswitch');
      ctx.clearRect(0, 0, kd.w, kd.h);
      ctx.save();
      ctx.beginPath(); ctx.rect(0, kLine, kd.w, kd.h - kLine); ctx.clip();
      ctx.lineWidth = 1;
      kCols.forEach(function (c) {
        var cut = c.cut > now ? (c.cut - now) / 1600 : 0, pitch = c.ch + KG;
        ctx.strokeStyle = cut ? red : fg;
        ctx.fillStyle = cut ? red : fg;
        for (var y = kLine - (c.off % pitch); y < kd.h; y += pitch) {
          ctx.globalAlpha = cut ? 0.08 + cut * 0.4 : 0.07;
          ctx.strokeRect(c.x + 0.5, y + 0.5, KW, c.ch);
          ctx.globalAlpha = cut ? 0.05 + cut * 0.2 : 0.045;
          ctx.fillRect(c.x + 10, y + c.ch - 30, KW * 0.6, 4);
          ctx.fillRect(c.x + 10, y + c.ch - 20, KW * 0.4, 4);
        }
      });
      ctx.restore();
      // the kill line, brighter over a column that was just cut
      ctx.globalAlpha = 0.28; ctx.fillStyle = red;
      ctx.fillRect(0, kLine, kd.w, 1);
      kCols.forEach(function (c) {
        if (c.cut <= now) return;
        ctx.globalAlpha = (c.cut - now) / 1600;
        ctx.fillRect(c.x - 6, kLine - 1, KW + 12, 3);
      });
      ctx.globalAlpha = 1;
    };
    var kStep = function (now) {
      var dt = Math.min(now - kLast, 100) / 1000;
      kLast = now;
      if (now > kNext) {
        var c = kCols[Math.floor(Math.random() * kCols.length)];
        if (c.cut < now && !c.boost) c.boost = now;
        kNext = now + 2600 + Math.random() * 2400;
      }
      kCols.forEach(function (c) {
        var m = 1;
        if (c.boost) {
          // binge: speed climbs for 1.4 s, then the switch trips
          var b = (now - c.boost) / 1400;
          if (b >= 1) { c.boost = 0; c.cut = now + 1600; m = 0; }
          else m = 1 + b * b * 14;
        }
        if (c.cut > now) m = 0;
        c.off += c.v * m * dt;
      });
      kDraw(now);
      kRaf = requestAnimationFrame(kStep);
    };
    kLayout();
    if ('ResizeObserver' in window) new ResizeObserver(kLayout).observe(kb);
    if (!reduce) whileVisible(kb,
      function () { if (!kRaf) { kLast = performance.now(); kRaf = requestAnimationFrame(kStep); } },
      function () { cancelAnimationFrame(kRaf); kRaf = 0; });

    /* Doomscroll this page and Killswitch steps in, once per visit. Only scrolling done by hand counts
       (wheel or finger), not the End key or a jump to an anchor. */
    var dsLast = window.scrollY, dsLog = [], dsDone = false, dsHand = -1e9;
    ['wheel', 'touchmove'].forEach(function (ev) { window.addEventListener(ev, function () { dsHand = performance.now(); }, { passive: true }); });
    window.addEventListener('scroll', function () {
      if (dsDone) return;
      var now = performance.now(), y = window.scrollY;
      if (now - dsHand > 300) { dsLast = y; return; }
      dsLog.push([now, Math.abs(y - dsLast)]);
      dsLast = y;
      while (now - dsLog[0][0] > 2500) dsLog.shift();
      var dist = dsLog.reduce(function (a, b) { return a + b[1]; }, 0), screens = dist / window.innerHeight;
      if (screens < 5 || dsLog.length < 12) return;
      dsDone = true;
      var secs = Math.max((now - dsLog[0][0]) / 1000, 0.1), pl = lang() === 'pl', t = document.createElement('div');
      var n = Math.round(screens), s1 = secs.toFixed(1);
      if (pl) s1 = s1.replace('.', ',');
      t.className = 'ks-toast';
      t.setAttribute('role', 'status');
      t.innerHTML = 'KILLSWITCH // ' + (pl ? 'AKTYWNY' : 'TRIGGERED') + '<b>' + (pl ? 'Spokojnie.' : 'Easy there.') + '</b>' +
        (pl ? 'Przewinąłeś ' + n + ' ekranów w ' + s1 + ' s. Na telefonie w tym miejscu feed by się skończył.'
            : 'You flicked through ' + n + ' screens in ' + s1 + ' s. On your phone, this is where the feed would end.') + '<i></i>';
      document.body.appendChild(t);
      setTimeout(function () { t.classList.add('out'); setTimeout(function () { t.remove(); }, 320); }, 3200);
    }, { passive: true });
  }
  /* ------------------------------------------------------------------
     Optical alignment. Every letter carries a little empty space on its
     left (its side bearing), so text set flush with a box edge looks
     indented. Pull each block of text left by the bearing of its first
     letter, so the ink itself lines up with buttons, rules and panels.
     ------------------------------------------------------------------ */
  var WD = [[50, 'ultra-condensed'], [62.5, 'extra-condensed'], [75, 'condensed'], [87.5, 'semi-condensed'], [100, 'normal'],
    [112.5, 'semi-expanded'], [125, 'expanded'], [150, 'extra-expanded'], [200, 'ultra-expanded']];
  var optCx = document.createElement('canvas').getContext('2d', { willReadFrequently: true }), optMemo = {};
  optCx.canvas.width = 60; optCx.canvas.height = 100;
  // em from the pen to the first ink of a letter, read off the pixels
  // (text metrics round glyph bounds to 1/64 em: more than a pixel on a headline)
  function inkEm(pre, wd, family, ch) {
    var k = pre + '|' + wd + '|' + family + '|' + ch;
    if (k in optMemo) return optMemo[k];
    // the width goes in the shorthand too: browsers without ctx.fontStretch read it from there
    optCx.font = pre + ' ' + wd + ' 64px ' + family;
    if ('fontStretch' in optCx) optCx.fontStretch = wd;
    optCx.clearRect(0, 0, 60, 100);
    optCx.fillText(ch, 16, 72);
    var d = optCx.getImageData(0, 0, 60, 100).data, x, y, m = 0;
    for (x = 0; x < 60 && !m; x++) for (y = 0; y < 100; y++) m = Math.max(m, d[(y * 60 + x) * 4 + 3]);
    // x is past the first inked column; its coverage says where inside it the edge falls
    return (optMemo[k] = m ? (x - m / 255 - 16) / 64 : 0);
  }
  // how far the ink of a letter sits right of where its box starts, in em
  function bearingEm(node, ch) {
    var ts = getComputedStyle(node), s = parseFloat(ts.fontStretch) || 100, i = 0;
    if (ts.textTransform === 'uppercase') ch = ch.toUpperCase();
    // canvas only takes the named widths: interpolate between the two around it, as a variable font does
    while (i < WD.length - 2 && WD[i + 1][0] <= s) i++;
    var pre = ts.fontStyle + ' ' + ts.fontWeight, f = Math.min(1, Math.max(0, (s - WD[i][0]) / (WD[i + 1][0] - WD[i][0])));
    var em = inkEm(pre, WD[i][1], ts.fontFamily, ch);
    if (f > 0) em += f * (inkEm(pre, WD[i + 1][1], ts.fontFamily, ch) - em);
    return { em: em, fs: parseFloat(ts.fontSize) };
  }
  // where each line after the first begins: [text node, offset]
  function lineStarts(el) {
    var w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), n, top = null, out = [], r = document.createRange();
    while ((n = w.nextNode())) {
      if (!n.data.trim() || !n.parentElement.getClientRects().length) continue;
      var re = /\S+/g, m;
      while ((m = re.exec(n.data))) {
        r.setStart(n, m.index); r.setEnd(n, m.index + 1);
        var q = r.getBoundingClientRect();
        if (top === null || q.top > top + q.height * 0.5) {
          if (top !== null) out.push([n, m.index]);
          top = q.top;
        }
      }
    }
    return out;
  }
  // wrap the first letter of a line so it carries its own pull (an empty span would stay on the line above)
  function pull(list) {
    // split each text node from its end backwards, so earlier offsets stay valid
    var byNode = new Map();
    list.forEach(function (p0) { (byNode.get(p0[0]) || byNode.set(p0[0], []).get(p0[0])).push(p0[1]); });
    var flat = [];
    byNode.forEach(function (idx, node) { idx.sort(function (x, y) { return y - x; }).forEach(function (i) { flat.push([node, i]); }); });
    flat.forEach(function (p0) {
      var node = p0[0], i = p0[1], b = bearingEm(node.parentElement, node.data.charAt(i));
      if (b.em * b.fs <= 0.3) return;
      var letter = i ? node.splitText(i) : node;
      letter.splitText(1);
      var sp = document.createElement('span');
      sp.className = 'opt-pull';
      sp.style.marginLeft = (-b.em).toFixed(4) + 'em';
      letter.parentNode.insertBefore(sp, letter);
      sp.appendChild(letter);
    });
  }
  var multi = [], optReady = false, optSeen = new WeakSet(), optStale = new Set();
  // sections far off screen are not laid out yet (content-visibility), so their text has no position to measure:
  // they get measured when the browser lays them out, just before they scroll in
  function laidOut(el) { return !el.checkVisibility || el.checkVisibility({ contentVisibilityAuto: true }); }
  function optical(root) {
    var disp = new Map(), done = new Set(), indents = [], pulls = [];
    var display = function (el) { if (!disp.has(el)) disp.set(el, getComputedStyle(el).display); return disp.get(el); };
    var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), t, r = document.createRange();
    // read everything first, write afterwards: one layout instead of one per block
    while ((t = w.nextNode())) {
      if (!t.data.trim()) continue;
      var el = t.parentElement;   // the block that holds this line of text
      while (el && el !== document.body && display(el) === 'inline') el = el.parentElement;
      if (!el || done.has(el) || optSeen.has(el)) continue;
      done.add(el);
      if (el.closest('svg, canvas, select, textarea, .sel-layer') || display(el) === 'none' || !laidOut(el)) continue;
      optSeen.add(el);
      var st = getComputedStyle(el);
      if (/center|right|end/.test(st.textAlign) || st.direction === 'rtl') continue;
      var tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), n;
      while ((n = tw.nextNode()) && (!n.data.trim() || !n.parentElement.getClientRects().length));
      if (!n) continue;
      var i = n.data.search(/\S/), b = el.getBoundingClientRect();
      r.setStart(n, i); r.setEnd(n, i + 1);
      // only when the text itself starts the block (not an icon, a dot or an indent)
      if (Math.abs(r.getBoundingClientRect().left - (b.left + parseFloat(st.borderLeftWidth) + parseFloat(st.paddingLeft))) > 1) continue;
      var ch = el.getAttribute('data-n') || firstCh.get(n.parentElement) || n.data.charAt(i);
      var be = bearingEm(n.parentElement, ch.charAt(0)), fs = parseFloat(st.fontSize);
      if (be.em * be.fs > 0.3) indents.push([el, ((parseFloat(st.textIndent) - be.em * be.fs) / fs).toFixed(4) + 'em']);
      if (b.height > (parseFloat(st.lineHeight) || fs * 1.2) * 1.5) {
        multi.push(el);
        pulls = pulls.concat(lineStarts(el));
      }
    }
    // lines of blocks that changed width while they were off screen
    optStale.forEach(function (el) { if (root.contains(el) && laidOut(el)) { optStale.delete(el); pulls = pulls.concat(lineStarts(el)); } });
    // the first line moves with text-indent; it is inherited, so blocks inside keep their own start
    indents.forEach(function (x) { x[0].style.textIndent = x[1]; x[0].setAttribute('data-opt', ''); });
    indents.forEach(function (x) {
      x[0].querySelectorAll('*').forEach(function (c) {
        if (!c.hasAttribute('data-opt') && display(c) !== 'inline' && display(c) !== 'none') c.style.textIndent = '0';
      });
    });
    pull(pulls);
  }
  document.addEventListener('contentvisibilityautostatechange', function (e) { if (optReady && !e.skipped) optical(e.target); }, true);
  // lines move when the width changes: measure them again
  var optW = window.innerWidth, optT = 0;
  window.addEventListener('resize', function () {
    if (window.innerWidth === optW) return;
    optW = window.innerWidth;
    clearTimeout(optT);
    optT = setTimeout(function () {
      var p2 = [];
      multi.forEach(function (el) {
        el.querySelectorAll('.opt-pull').forEach(function (x) { x.replaceWith(x.firstChild || ''); });
        el.normalize();
        if (laidOut(el)) p2 = p2.concat(lineStarts(el)); else optStale.add(el);
      });
      pull(p2);
    }, 200);
  });
  var optRun = function () {
    var go = function () { optical(document.body); optReady = true; };
    if ('requestIdleCallback' in window) requestIdleCallback(go, { timeout: 600 }); else setTimeout(go, 1);
  };
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(optRun); else optRun();
  /* ------------------------------------------------------------------
     FOREVER: the game's menu scene, whole-pixel. Rain (or snow) on a
     roof, the wet roof mirrors the wall, FOREVER forms from raindrops
     and warms up from the left, and a tap on the cats twists their
     tails into a heart. Same layers and numbers as the game's menu.
     ------------------------------------------------------------------ */
  var BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  function bay(x, y) { return (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16; }
  function rgba(r, g, b) { return (255 << 24 | b << 16 | g << 8 | r) >>> 0; }
  function pixels(img) {
    var c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    var x = c.getContext('2d');
    x.drawImage(img, 0, 0);
    return new Uint32Array(x.getImageData(0, 0, img.width, img.height).data.buffer);
  }
  function loadAll(srcs, done) {
    var imgs = [], left = srcs.length;
    srcs.forEach(function (s, i) {
      var im = new Image();
      im.onload = function () { if (--left === 0) done(imgs); };
      im.src = s;
      imgs[i] = im;
    });
  }
  function seeded(n) { return function () { n = (n * 1103515245 + 12345) & 0x7fffffff; return n / 0x7fffffff; }; }

  // the weather picked in the hero; the rain at the end of the page follows it
  var fvWeather = 'rain';
  // tiny pixel figures for the page's small joys, drawn crisp at a whole-pixel scale
  var PIX = {
    heart: ['.X.X.', 'XXXXX', 'XXXXX', '.XXX.', '..X..'],
    z: ['XXXX', '..X.', '.X..', 'XXXX'],
    inf: ['..XXXX........XXXX..', '.XXXXXX......XXXXXX.', 'XXX..XXX....XXX..XXX', 'XX....XXX..XXX....XX', 'XX.....XXXXXX.....XX',
          'XX.....XXXXXX.....XX', 'XX....XXX..XXX....XX', 'XXX..XXX....XXX..XXX', '.XXXXXX......XXXXXX.', '..XXXX........XXXX..']
  };
  function pixSvg(rows, p) {
    var w = rows[0].length, h = rows.length, d = '';
    rows.forEach(function (r, y) { for (var x = 0; x < w; x++) if (r.charAt(x) === 'X') d += 'M' + x + ' ' + y + 'h1v1h-1z'; });
    return '<svg width="' + w * p + '" height="' + h * p + '" viewBox="0 0 ' + w + ' ' + h + '" shape-rendering="crispEdges" aria-hidden="true"><path fill="currentColor" d="' + d + '"/></svg>';
  }
  // a figure placed at (x, y) inside host; its CSS animation carries it off and it removes itself
  function fx(host, rows, p, x, y, cls, color) {
    var el = document.createElement('span');
    el.className = 'fv-fx ' + cls;
    el.innerHTML = pixSvg(rows, p);
    el.style.cssText = 'left:' + Math.round(x) + 'px;top:' + Math.round(y) + 'px;--p:' + p + 'px;color:' + color;
    el.addEventListener('animationend', function (e) { if (e.animationName === 'fv-blink') el.remove(); });
    host.appendChild(el);
    return el;
  }

  var fv = document.getElementById('fv-scene');
  if (fv) {
    var dir = document.querySelector('.app-id img').getAttribute('src').replace(/icon-192\.png.*$/, '');
    loadAll([dir + 'scene.png', dir + 'title.png', dir + 'tails.png'], function (im) {
      var TW = 440, TH = 184, LUSTRO = 152, N = 72, TAX = 184, TAY = 89, FR = 12;
      var SKY = rgba(20, 21, 38), RAIN = rgba(60, 66, 96), SPLASH = rgba(96, 104, 138), SNOW = rgba(196, 202, 224),
          DROP = rgba(120, 130, 165), COLD = rgba(124, 134, 168), WARM = rgba(168, 103, 58), KR = 38 * 0.25, KG = 40 * 0.25, KB = 51 * 0.25;
      var bg = pixels(im[0]), work = new Uint32Array(TW * TH);
      var puddle = [];
      for (var i = 0; i < bg.length; i++) if ((bg[i] >>> 24) === 0) puddle.push(i);
      // title: top half the letters, bottom half the glow (tools/art/menu.py: tytul)
      var tp = pixels(im[1]), TWd = im[1].width, THh = im[1].height / 2, tx = TW / 2 - Math.floor(TWd / 2), ty = 18;
      var rnd = seeded(5), letters = [], glow = [];
      for (var y = 0; y < THh; y++) for (var x = 0; x < TWd; x++) {
        var c = tp[y * TWd + x];
        if (c >>> 24) letters.push([x, y, c, rnd() * 0.75 + x / TWd * 0.25, bay(x, y)]);
        var g = tp[(y + THh) * TWd + x];
        if (g >>> 24) glow.push([(ty + y) * TW + tx + x, g, bay(x, y)]);
      }
      var tl = pixels(im[2]), tails = [];
      for (var f = 0; f < FR; f++) {
        var list = [];
        for (var yy = 0; yy < N; yy++) for (var xx = 0; xx < N; xx++) {
          var p = tl[yy * N * FR + f * N + xx];
          if ((p >>> 24) > 127) list.push([(TAY + yy) * TW + TAX + xx, p]);
        }
        tails.push(list);
      }

      var band = window.matchMedia('(max-width: 900px), (max-aspect-ratio: 5/4)');
      var ctx = fv.getContext('2d'), buf, b32, bw = 0, bh = 0, k = 1, sx = 0, sy = 0, offX = 0, offY = 0;
      var off = document.createElement('canvas'), octx = off.getContext('2d');
      var shade = null, shadeOn = 0, copy = document.querySelector('.fv-copy');
      var drops = [], flakes = [], splashes = [], nextSplash = 0, weather = 'rain';
      var tail = 0, tailTo = 0, tailT = 0, touched = false, t0 = performance.now(), raf = 0, last = 0;
      var r2 = seeded(8);
      for (i = 0; i < 160; i++) drops.push([r2(), r2() * 200, 140 + r2() * 50]);
      for (i = 0; i < 150; i++) flakes.push([r2(), r2() * 200, 14 + r2() * 18, r2() * 6.28]);

      // wide screens: when the copy would reach the title, the hero grows a little past the screen instead
      function fit() {
        var hero = fv.parentNode;
        hero.style.minHeight = '';
        if (band.matches || !copy) return;
        var dpr = window.devicePixelRatio || 1, cw = fv.clientWidth * dpr, h = window.innerHeight;
        var below = copy.offsetHeight + parseFloat(getComputedStyle(copy.parentNode).paddingBottom);
        for (var i = 0; i < 4; i++) {
          var kk = Math.max(1, Math.ceil(cw / TW), Math.ceil(h * dpr / TH));
          var oyy = Math.max(h * dpr - TH * kk, Math.round(64 * dpr) + Math.round(16 * dpr) - (ty + 2) * kk);
          var need = Math.ceil((oyy + (ty + 36 + 10) * kk) / dpr + below);
          if (need <= h) break;
          h = need;
        }
        if (h > window.innerHeight) hero.style.minHeight = h + 'px';
      }

      function layout() {
        fit();
        var dpr = window.devicePixelRatio || 1, W = Math.round(fv.clientWidth * dpr), H = Math.round(fv.clientHeight * dpr);
        if (!W || !H) return;
        fv.width = W; fv.height = H;
        var wide = !band.matches, clear = wide ? Math.round(64 * dpr) : 0;
        k = Math.max(1, Math.ceil(W / TW), Math.ceil(H / TH));
        // a narrow band never crops the title: the sky fills what the smaller scene leaves above
        if (!wide) k = Math.max(1, Math.min(k, Math.floor(W / (TWd + 12))));
        var oy = H - TH * k;
        // the whole title, glow included, stays 16px clear of the top bar
        oy = Math.max(oy, clear + Math.round(16 * dpr) - (ty + 2) * k);
        var ox = Math.round((W - TW * k) / 2);
        bw = Math.ceil(W / k) + 1; bh = Math.ceil(H / k) + 1;
        // ceil: the buffer starts at or left of/above the canvas edge, so no strip of bare background shows
        sx = Math.ceil(ox / k); sy = Math.ceil(oy / k);
        offX = ox - sx * k; offY = oy - sy * k;
        off.width = bw; off.height = bh;
        buf = octx.createImageData(bw, bh); b32 = new Uint32Array(buf.data.buffer);
        ctx.imageSmoothingEnabled = false;
        // a dithered shadow under the copy, like the shadow under the game's menu list
        shade = null;
        if (wide && copy) {
          var cr = copy.getBoundingClientRect(), fr = fv.getBoundingClientRect();
          // fully dark under the whole copy (icon included), fading out after it and before the tabby (scene x 206)
          var full = Math.ceil(((cr.right - fr.left) * dpr - offX) / k) + 2, y0 = Math.floor(((cr.top - fr.top) * dpr - offY) / k) - 10;
          shade = [Math.max(full + 2, Math.min(full + 12, 204 + sx)), y0, full];
        }
      }

      function draw(now) {
        var t = (now - t0) / 1000;
        work.set(bg);
        // title: drops land on the letters, then warmth sweeps in from the left
        var come = Math.min(1, Math.max(0, (t - 0.6) / 2.3)), warm = Math.min(1, Math.max(0, (t - 3.1) / 1.0));
        if (warm > 0) glow.forEach(function (g) {
          if (g[2] >= warm) return;
          var a = work[g[0]], b = g[1];
          work[g[0]] = rgba(((a & 255) * 0.65 + (b & 255) * 0.35) | 0, (((a >> 8) & 255) * 0.65 + ((b >> 8) & 255) * 0.35) | 0, (((a >> 16) & 255) * 0.65 + ((b >> 16) & 255) * 0.35) | 0);
        });
        var front = (warm * 1.25 - 0.1) * TWd;
        for (var i = 0; i < letters.length; i++) {
          var L = letters[i];
          if (L[3] <= come) work[(ty + L[1]) * TW + tx + L[0]] = L[4] > (L[0] - front) / 10 + 0.5 ? L[2] : COLD;
          else if (L[3] <= come + 0.3) {
            var dy = Math.floor(L[1] - (L[3] - come) * 300);
            for (var q = 0; q < 3; q++) if (dy + q < L[1] && ty + dy + q >= 0) work[(ty + dy + q) * TW + tx + L[0]] = DROP;
          }
        }
        // tails
        if (tail !== tailTo && now - tailT > 55) { tail += tail < tailTo ? 1 : -1; tailT = now; }
        tails[tail].forEach(function (p) { work[p[0]] = p[1]; });
        // the puddle mirrors everything above the roof line, rows ripple, every third darker
        for (i = 0; i < puddle.length; i++) {
          var idx = puddle[i], y = (idx / TW) | 0, x = idx - y * TW;
          var src = 2 * LUSTRO - y - 1, fl = Math.round(Math.sin(y * 0.9 + t * 2) * 0.8);
          var s = work[src * TW + ((x - fl + TW) % TW)], kk = (y - LUSTRO) % 3 ? 0.42 : 0.3;
          var col = rgba(((s & 255) * kk + KR) | 0, (((s >> 8) & 255) * kk + KG) | 0, (((s >> 16) & 255) * kk + KB) | 0);
          if (warm > 0 && y > LUSTRO + 4 && y < LUSTRO + 22) {
            var w2 = 0.5 + 0.5 * Math.sin(x * 0.31 + y * 2.3 + t * 2) * Math.sin(x * 0.07 - y * 0.9);
            if (w2 * (1 - Math.abs(x - TW / 2) / 70) * warm > 0.42 + bay(x, y) * 0.25) col = WARM;
          }
          work[idx] = col;
        }
        // into the visible buffer: sky above, the scene where it lands
        b32.fill(SKY);
        for (var by = 0; by < bh; by++) {
          var yy = by - sy;
          if (yy < 0 || yy >= TH) continue;
          var xa = Math.max(0, -sx), xb = Math.min(TW, bw - sx);
          if (xb > xa) b32.set(work.subarray(yy * TW + xa, yy * TW + xb), by * bw + sx + xa);
        }
        if (shade && shadeOn > 0) {
          var x1 = shade[0], y0 = shade[1], fullX = shade[2];
          for (by = Math.max(0, y0); by < bh; by++) for (var bx = 0; bx < Math.min(bw, x1); bx++) {
            var gx = bx < fullX ? 1 : 1 - (bx - fullX) / (x1 - fullX), gy = Math.min(1, (by - y0) / 10);
            if (bay(bx, by) < gx * gy * 1.6 * shadeOn) {
              var a = b32[by * bw + bx];
              b32[by * bw + bx] = rgba(((a & 255) * 0.16 + 8) | 0, (((a >> 8) & 255) * 0.16 + 7) | 0, (((a >> 16) & 255) * 0.16 + 9) | 0);
            }
          }
        }
        // weather
        if (weather === 'rain') {
          for (i = 0; i < drops.length; i++) {
            var d = drops[i], dx = Math.floor(d[0] * bw), dy0 = Math.round(((d[1] + d[2] * t) % (bh + 10)) - 5);
            for (q = 0; q < 3; q++) if (dy0 + q >= 0 && dy0 + q < bh) b32[(dy0 + q) * bw + dx] = RAIN;
          }
          if (t >= nextSplash) {
            nextSplash = t + 0.12;
            splashes.push([puddle[(r2() * puddle.length) | 0], t]);
          }
          while (splashes.length && t - splashes[0][1] > 0.22) splashes.shift();
          splashes.forEach(function (sp) {
            var py = ((sp[0] / TW) | 0) + sy, px = sp[0] % TW + sx;
            if (py < 0 || py >= bh) return;
            if (t - sp[1] < 0.08) { if (px >= 0 && px < bw) b32[py * bw + px] = SPLASH; }
            else { if (px > 0 && px <= bw) b32[py * bw + px - 1] = SPLASH; if (px + 1 >= 0 && px + 1 < bw) b32[py * bw + px + 1] = SPLASH; }
          });
        } else {
          for (i = 0; i < flakes.length; i++) {
            var fk = flakes[i], fx = Math.floor(((fk[0] * bw + Math.sin(t * 0.8 + fk[3]) * 4) % bw + bw) % bw),
                fy = Math.round(((fk[1] + fk[2] * t) % (bh + 4)) - 2);
            if (fy >= 0 && fy < bh) b32[fy * bw + fx] = SNOW;
          }
        }
        octx.putImageData(buf, 0, 0);
        ctx.drawImage(off, offX, offY, bw * k, bh * k);
      }

      function loop(now) {
        raf = requestAnimationFrame(loop);
        if (now - last < 33) return;
        last = now;
        var t = (now - t0) / 1000;
        shadeOn = Math.min(1, Math.max(0, (t - 0.45) / 0.9));
        if (!touched && t > 4.6 && tailTo === 0) tailTo = FR - 1;
        draw(now);
      }
      function start() { if (!raf) raf = requestAnimationFrame(loop); }
      function stop() { cancelAnimationFrame(raf); raf = 0; }

      function onCats(e) {
        var r = fv.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
        var x = ((e.clientX - r.left) * dpr - offX) / k - sx, y = ((e.clientY - r.top) * dpr - offY) / k - sy;
        return x > TAX + 6 && x < TAX + N - 6 && y > TAY + 6 && y < 146;
      }
      fv.addEventListener('pointermove', function (e) { fv.classList.toggle('can-tap', onCats(e)); });
      fv.addEventListener('click', function (e) {
        if (!onCats(e)) return;
        touched = true;
        tailTo = tailTo ? 0 : FR - 1;
        if (navigator.vibrate) navigator.vibrate(12);
        if (reduce) { tail = tailTo; draw(t0 + 10000); }
      });
      document.querySelectorAll('[data-weather]').forEach(function (b) {
        b.addEventListener('click', function () {
          weather = fvWeather = b.getAttribute('data-weather');
          document.querySelectorAll('[data-weather]').forEach(function (o) { o.setAttribute('aria-pressed', String(o === b)); });
          if (reduce) draw(t0 + 10000);
        });
      });

      // typing "miau" twists the tails into a heart too, and the cats answer beside their heads
      var mb = document.querySelector('.fv-meow');
      document.addEventListener('fv:meow', function () {
        touched = true; tailTo = FR - 1;
        if (reduce) { tail = tailTo; draw(t0 + 10000); }
        if (!mb) return;
        var r = fv.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
        var cx = r.left + (offX + (TAX + N / 2 + sx) * k) / dpr, cy = r.top + (offY + (112 + sy) * k) / dpr;
        var here = cy > 100 && cy < window.innerHeight - 60;
        mb.classList.toggle('at-cats', here);
        mb.style.left = mb.style.top = '';
        if (!here) return;
        mb.style.setProperty('--gap', Math.round(40 * k / dpr) + 'px'); // the two cats are about 30 scene pixels wide
        var o = (mb.offsetParent || document.body).getBoundingClientRect();
        mb.style.left = Math.round(cx - o.left) + 'px'; mb.style.top = Math.round(cy - o.top) + 'px';
      });

      layout();
      if (reduce) { tail = tailTo = FR - 1; shadeOn = 1; draw(t0 + 10000); }
      else whileVisible(fv, start, stop);
      var rs = 0;
      window.addEventListener('resize', function () {
        clearTimeout(rs);
        rs = setTimeout(function () { layout(); if (reduce) draw(t0 + 10000); }, 120);
      });
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { layout(); if (reduce) draw(t0 + 10000); });
    });
  }

  /* FOREVER: the bond icon from the game, 0 to 100 in steps of 5. */
  var fb = document.getElementById('fv-bond');
  if (fb) {
    var fbImg = new Image(), fbR = document.getElementById('fv-bond-r'), fbN = document.getElementById('fv-bond-n'),
        fbW = document.getElementById('fv-bond-word'), fbFig = fb.closest('.fv-bond'), fbx = fb.getContext('2d');
    var WORDS = { en: ['Apart', 'Curious', 'Closer', 'Almost', 'Forever'], pl: ['Osobno', 'Ciekawość', 'Bliżej', 'Prawie', 'Na zawsze'] };
    var fbSet = function (v) {
      v = Math.round(v / 5) * 5;
      fbR.value = v;
      fbR.style.setProperty('--p', v + '%');
      fbN.textContent = ('00' + v).slice(-3);
      fbx.clearRect(0, 0, 17, 15);
      if (fbImg.complete) fbx.drawImage(fbImg, v / 5 * 17, 0, 17, 15, 0, 0, 17, 15);
      fbW.textContent = WORDS[lang()][v >= 100 ? 4 : v >= 80 ? 3 : v >= 50 ? 2 : v >= 20 ? 1 : 0];
      fbFig.classList.toggle('full', v >= 100);
    };
    fbImg.onload = function () { fbSet(+fbR.value); };
    fbImg.src = document.querySelector('.app-id img').getAttribute('src').replace(/icon-192\.png.*$/, 'bond.png');
    fbR.addEventListener('input', function () { fbSet(+fbR.value); });
    document.addEventListener('langchange', function () { fbSet(+fbR.value); });
    fbSet(0);
    // the first time it scrolls in, the tails find each other on their own
    var fbIo = new IntersectionObserver(function (en) {
      if (!en[0].isIntersecting) return;
      fbIo.disconnect();
      if (reduce) { fbSet(100); return; }
      var s0 = performance.now();
      (function step(now) {
        if (fbR.dataset.user === '1') return;
        var p = Math.min(1, (now - s0) / 2600);
        fbSet(p * p * 100);
        if (p < 1) requestAnimationFrame(step);
      })(s0);
    }, { threshold: 0.6 });
    fbIo.observe(fb);
    fbR.addEventListener('pointerdown', function () { fbR.dataset.user = '1'; });
    document.addEventListener('fv:meow', function () { fbR.dataset.user = '1'; fbSet(100); });
    fbR.addEventListener('keydown', function () { fbR.dataset.user = '1'; });
  }

  /* FOREVER: petting. A tap (or the mouse moving over the cat) makes it happy and a heart
     rises in its colour; six quick taps and it curls up and sleeps for a while. */
  var HEADS = { lynx: [[28, 6], [29, 18]], nyx: [[19, 6], [18, 18]] }; // head top in sprite pixels: awake, asleep
  document.querySelectorAll('.fv-cat').forEach(function (c) {
    var sp = c.querySelector('.fv-sprite'), who = sp.getAttribute('data-cat'), side = who === 'lynx' ? 1 : -1;
    var tm = 0, st = 0, zt = 0, taps = 0, lastTap = 0, lastHeart = 0, slept = 0;
    function head(i) {
      var s = parseInt(getComputedStyle(sp).getPropertyValue('--s'), 10) || 5, h = HEADS[who][i];
      var cr = c.getBoundingClientRect(), r = sp.getBoundingClientRect();
      return [r.left - cr.left + h[0] * s, r.top - cr.top + h[1] * s, s];
    }
    function heart() {
      if (reduce || c.classList.contains('sleep')) return;
      var a = head(0), s = a[2], j = Math.floor(Math.random() * 5) - 2;
      fx(c, PIX.heart, s, a[0] + (j - 2) * s, a[1] - 6 * s, 'fv-fx--up', 'var(--c)');
    }
    function zz() {
      var a = head(1), s = a[2], p = Math.max(2, s - 2);
      fx(c, PIX.z, p, a[0] + (side > 0 ? 2 * s : -2 * s - 4 * p), a[1] - 3 * s - 4 * p, 'fv-fx--z', 'var(--fg-2)').style.setProperty('--dir', side);
    }
    function happy() {
      c.classList.add('happy');
      clearTimeout(tm);
      tm = setTimeout(function () { c.classList.remove('happy'); }, 2200);
    }
    function wake() { c.classList.remove('sleep'); clearInterval(zt); clearTimeout(st); }
    function sleep() {
      c.classList.remove('happy'); c.classList.add('sleep'); taps = 0; slept = performance.now();
      if (navigator.vibrate) navigator.vibrate([8, 140, 8]);
      if (!reduce) { zz(); zt = setInterval(zz, 1100); }
      st = setTimeout(function () { wake(); happy(); }, 9000);
    }
    c.addEventListener('click', function () {
      var now = performance.now();
      if (c.classList.contains('sleep')) { if (now - slept > 900) { wake(); happy(); heart(); } return; } // a fast tapper's next tap must not wake it at once
      taps = now - lastTap < 1200 ? taps + 1 : 1;
      lastTap = now;
      if (taps >= 6) { sleep(); return; }
      happy(); heart();
      if (navigator.vibrate) navigator.vibrate(10);
    });
    c.addEventListener('pointermove', function (e) {
      if (e.pointerType !== 'mouse') return;
      var r = sp.getBoundingClientRect(), now = performance.now();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom || now - lastHeart < 650) return;
      lastHeart = now; heart();
    });
    document.addEventListener('fv:meow', function () { wake(); happy(); heart(); setTimeout(heart, 280); });
  });

  /* FOREVER: nine lives, counted down by clicks; after the last one comes the one that does not end. */
  var nine = document.querySelector('.fv-nine');
  if (nine) {
    var nN = nine.querySelector('.n'), nL = nine.querySelectorAll('.l'), lives = 9;
    nine.addEventListener('click', function () {
      if (nN.hasAttribute('data-n') && !nN.dataset.counted) return; // still counting up: its last frame would overwrite the click
      lives = lives === 0 ? 9 : lives - 1; // 0 stands for infinity
      var inf = lives === 0;
      if (inf) nN.innerHTML = pixSvg(PIX.inf, Math.max(2, Math.round(parseFloat(getComputedStyle(nN).fontSize) * 0.07)));
      else nN.textContent = lives;
      nine.classList.toggle('inf', inf);
      nL[0].hidden = inf; nL[1].hidden = !inf;
      nN.classList.remove('fv-flip'); void nN.offsetWidth; nN.classList.add('fv-flip');
      if (navigator.vibrate) navigator.vibrate(inf ? [12, 60, 12] : 8);
    });
  }

  /* FOREVER: the palette swatches show and copy their colour. */
  var pal = document.querySelector('.fv-pal');
  if (pal) {
    var tip = pal.querySelector('.fv-pal-tip'), tipT = 0;
    var showTip = function (b, txt) {
      tip.innerHTML = '<i style="background:' + b.getAttribute('aria-label') + '"></i>' + txt;
      tip.classList.add('on');
      var pr = pal.getBoundingClientRect(), br = b.getBoundingClientRect(), w = tip.offsetWidth;
      tip.style.left = Math.round(Math.max(0, Math.min(br.left + br.width / 2 - pr.left - w / 2, pr.width - w))) + 'px';
    };
    var hideTip = function () { if (!tipT) tip.classList.remove('on'); };
    pal.querySelectorAll('button').forEach(function (b) {
      var hex = b.getAttribute('aria-label');
      b.addEventListener('mouseenter', function () { if (!tipT) showTip(b, hex); });
      b.addEventListener('focus', function () { if (!tipT) showTip(b, hex); });
      b.addEventListener('mouseleave', hideTip);
      b.addEventListener('blur', hideTip);
      b.addEventListener('click', function () {
        var say = function (txt) {
          clearTimeout(tipT);
          showTip(b, txt);
          tipT = setTimeout(function () { tipT = 0; tip.classList.remove('on'); }, 1400);
        };
        if (navigator.clipboard) navigator.clipboard.writeText(hex).then(function () { say(pal.getAttribute('data-copied') + ' ' + hex); }, function () { say(hex); });
        else say(hex);
        if (navigator.vibrate) navigator.vibrate(6);
      });
    });
  }

  /* FOREVER: at the end of the page the two cats come in from both sides, slow down and sit
     together; the bond icon from the game appears above them, full. */
  var meet = document.querySelector('.fv-meet');
  if (meet) {
    var mH = meet.querySelector('.fv-meet-heart'), mState = 0; // 0 waiting, 1 on the way, 2 together
    var duo = [
      { el: meet.children[0], dir: 1, delay: 450, head: 28, c: 'var(--lynx)' }, // Lynx from the left; his sheet faces right
      { el: meet.children[1], dir: -1, delay: 0, head: 19, c: 'var(--nyx)' }    // Nyx from the right; walking she is flipped
    ];
    var mS = function () { return parseInt(getComputedStyle(meet).getPropertyValue('--s'), 10) || 3; };
    var anim = function (el, row, n, d) { el.style.setProperty('--row', row); el.style.setProperty('--n', n); el.style.setProperty('--d', d); };
    var put = function (c, flip) { c.el.style.transform = 'translateX(' + c.x + 'px)' + (flip ? ' scaleX(-1)' : ''); };
    var aim = function () {
      var s = mS(), m = Math.round(meet.clientWidth / 2 / s) * s;
      // frame left edges: their bodies end up side by side, 4 game pixels apart, around the middle
      duo[0].to = m - 40 * s; duo[1].to = m - 8 * s;
      mH.style.left = (m - 8 * s) + 'px';
      return s;
    };
    var together = function () {
      aim();
      duo.forEach(function (c) { c.x = c.pos = c.to; c.phase = 'sit'; c.el.classList.add('on'); anim(c.el, 0, 6, '2s'); put(c, false); });
      mH.classList.add('on'); mState = 2;
    };
    var go = function () {
      var s = aim(), t0 = performance.now(), last = t0;
      duo[0].pos = -48 * s; duo[1].pos = Math.ceil(meet.clientWidth / s) * s;
      duo.forEach(function (c) { c.x = c.pos; c.phase = 'wait'; });
      mState = 1;
      (function step(now) {
        var dt = Math.min(0.05, (now - last) / 1000), sitting = 0;
        last = now; s = mS();
        duo.forEach(function (c) {
          if (c.phase === 'sit') { sitting++; return; }
          if (now - t0 < c.delay) return;
          if (c.phase === 'wait') { c.phase = 'run'; c.el.classList.add('on'); anim(c.el, 7, 4, '0.42s'); }
          var left = (c.to - c.pos) * c.dir;
          if (left <= 0) { c.phase = 'sit'; c.pos = c.x = c.to; anim(c.el, 0, 6, '2s'); put(c, false); return; }
          if (c.phase === 'run' && left < 40 * s) { c.phase = 'walk'; anim(c.el, 6, 6, '0.72s'); }
          c.pos += c.dir * Math.min((c.phase === 'run' ? 86 : 30) * s * dt, left);
          var nx = Math.round(c.pos / s) * s;
          if (nx !== c.x || !c.el.style.transform) { c.x = nx; put(c, c.dir < 0); }
        });
        if (sitting < 2) { requestAnimationFrame(step); return; }
        mState = 2;
        setTimeout(function () { mH.classList.add('on'); }, 450);
      })(t0);
    };
    var joy = function (c) {
      if (mState !== 2) return;
      anim(c.el, 1, 4, '1s');
      clearTimeout(c.tm);
      c.tm = setTimeout(function () { anim(c.el, 0, 6, '2s'); }, 2200);
      if (reduce) return;
      var s = mS(), r = c.el.getBoundingClientRect(), mr = meet.getBoundingClientRect();
      fx(meet, PIX.heart, s, r.left - mr.left + (c.head - 2) * s, r.top - mr.top - s, 'fv-fx--up', c.c);
    };
    duo.forEach(function (c) { c.el.addEventListener('click', function () { joy(c); if (navigator.vibrate) navigator.vibrate(10); }); });
    document.addEventListener('fv:meow', function () { duo.forEach(joy); });
    if (reduce) together();
    else {
      var mIo = new IntersectionObserver(function (en) {
        if (!en[0].isIntersecting || mState) return;
        mIo.disconnect();
        go();
      }, { threshold: 0.8 }); // not 1: a fraction of a pixel below the screen edge would never count as fully in
      mIo.observe(meet);
    }
    window.addEventListener('resize', function () { if (mState === 2) together(); else if (mState === 1) aim(); });
  }

  /* FOREVER: type "miau" (or "meow") anywhere on the page and the cats answer. */
  var meowBox = document.querySelector('.fv-meow');
  if (meowBox) {
    var typed = '', meowT = 0;
    document.addEventListener('keydown', function (e) {
      if (e.ctrlKey || e.metaKey || e.altKey || !e.key || e.key.length !== 1) return;
      if (e.target.closest && e.target.closest('input, textarea, select, [contenteditable]')) return;
      typed = (typed + e.key.toLowerCase()).slice(-4);
      if (typed !== 'miau' && typed !== 'meow') return;
      typed = '';
      document.dispatchEvent(new CustomEvent('fv:meow'));
      meowBox.classList.add('on');
      clearTimeout(meowT);
      meowT = setTimeout(function () { meowBox.classList.remove('on'); }, 3600);
      if (navigator.vibrate) navigator.vibrate([10, 80, 10]);
    });
    document.addEventListener('fv:meow', function () {
      document.querySelectorAll('.fv-rail .fv-mini').forEach(function (m) {
        m.classList.add('happy');
        setTimeout(function () { m.classList.remove('happy'); }, 2400);
      });
    });
    // for whoever opens the console
    if (window.console && console.log) {
      console.log('%c /\\_/\\\n( o.o )  FOREVER\n > ^ <', 'color:#f3b969;font:700 13px/1.3 monospace');
      console.log('%c' + (lang() === 'pl' ? 'Psst. Napisz tu \u201emiau\u201d. A dziewi\u0105te \u017cycie nie jest ostatnie.' : 'Psst. Type \u201cmeow\u201d here. And the ninth life is not the last one.'), 'color:#8d89a6;font:12px monospace');
    }
  }

  /* FOREVER: quiet pixel rain behind the last words. */
  var fr = document.querySelector('.fv-rain');
  if (fr && !reduce) {
    var frx = fr.getContext('2d'), frD = [], frRaf = 0, frP = 3, frW = 0, frH = 0, frT0 = performance.now();
    var frR = seeded(3);
    for (var fi = 0; fi < 140; fi++) frD.push([frR(), frR(), 0.5 + frR() * 0.5]);
    var frLayout = function () {
      var dpr = window.devicePixelRatio || 1;
      fr.width = Math.round(fr.clientWidth * dpr); fr.height = Math.round(fr.clientHeight * dpr);
      frP = Math.max(2, Math.round(3 * dpr)); frW = Math.ceil(fr.width / frP); frH = Math.ceil(fr.height / frP);
    };
    var frLoop = function (now) {
      frRaf = requestAnimationFrame(frLoop);
      var t = (now - frT0) / 1000;
      var snow = fvWeather === 'snow';
      frx.clearRect(0, 0, fr.width, fr.height);
      frx.fillStyle = snow ? 'rgba(196, 202, 224, 0.42)' : 'rgba(93, 100, 150, 0.5)';
      frD.forEach(function (d) {
        if (snow) {
          var sy = Math.round(((d[1] * frH + t * 13 * d[2]) % (frH + 2)) - 1);
          frx.fillRect(Math.floor(d[0] * frW + Math.sin(t * 0.8 + d[0] * 40) * 2) * frP, sy * frP, frP, frP);
          return;
        }
        var y = Math.round(((d[1] * frH + t * 60 * d[2]) % (frH + 6)) - 3);
        frx.fillRect(Math.floor(d[0] * frW) * frP, y * frP, frP, frP * 3);
      });
    };
    frLayout();
    window.addEventListener('resize', frLayout);
    whileVisible(fr, function () { if (!frRaf) frRaf = requestAnimationFrame(frLoop); }, function () { cancelAnimationFrame(frRaf); frRaf = 0; });
  }
})();
