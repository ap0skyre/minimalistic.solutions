/* minimalistic.solutions — site behaviour. No dependencies. */
(function () {
  'use strict';

  var root = document.documentElement;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function css(name) {
    return getComputedStyle(document.body).getPropertyValue(name).trim();
  }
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
        if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); }
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    revealEls.forEach(function (el) { io.observe(el); });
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
        var k = Math.max(0, 1 - (t - n.hit) / 1400);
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
  var tryBtns = document.querySelectorAll('.dd-themes button');
  tryBtns.forEach(function (b) {
    b.addEventListener('click', function (e) {
      var on = b.getAttribute('aria-pressed') !== 'true';
      var st = getComputedStyle(b), c = st.getPropertyValue('--c').trim(), bg = st.getPropertyValue('--bg-t').trim();
      function apply() {
        tryBtns.forEach(function (o) { o.setAttribute('aria-pressed', String(on && o === b)); });
        var bs = document.body.style;
        if (on) {
          bs.setProperty('--acc', c);
          bs.setProperty('--acc-soft', 'color-mix(in srgb, ' + c + ' 8%, transparent)');
          bs.setProperty('--bg', bg);
        } else ['--acc', '--acc-soft', '--bg'].forEach(function (k) { bs.removeProperty(k); });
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
})();
