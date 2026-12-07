/* Aba "Gráfico Wave Smooth" - porta do WaveSmooth.mq5 v3.51 (isolado em IIFE, não colide com script.js) */
(function () {
  'use strict';
  var DATA_URL = 'candles.json'; // gerado pelo EA (array de {t,o,h,l,c}, mais antigo primeiro)
  var $ = function (id) { return document.getElementById(id); };
  var cv = $('ws-cv'), ctx = cv.getContext('2d');
  var D = [], R = null, view = { n: 120, off: 0 };

  /* ===== Abas ===== */
  function showTab(name) {
    document.querySelectorAll('.ws-tabs button').forEach(function (b) {
      b.setAttribute('aria-selected', String(b.dataset.tab === name));
      var pane = $('tab-' + b.dataset.tab);
      if (pane) pane.hidden = b.dataset.tab !== name;
    });
    if (name === 'grafico') { D.length ? draw() : refresh(); }
    try { history.replaceState(null, '', name === 'painel' ? location.pathname + location.search : '#' + name); } catch (e) {}
  }
  document.querySelectorAll('.ws-tabs button').forEach(function (b) {
    b.addEventListener('click', function () { showTab(b.dataset.tab); });
  });

  /* ===== Dados ===== */
  function simulate(n) {
    n = n || 600;
    var p = 96000, t = Math.floor(Date.now() / 1000) - n * 360, out = [], tr = 0;
    for (var i = 0; i < n; i++) {
      if (i % 70 === 0) tr = (Math.random() - 0.5) * 90;
      var o = p, c = o + tr + (Math.random() - 0.5) * 220;
      out.push({ t: t + i * 360, o: o, h: Math.max(o, c) + Math.random() * 90, l: Math.min(o, c) - Math.random() * 90, c: c });
      p = c;
    }
    return out;
  }
  var META = { symbol: '', tf: '' };

  function tfLabel(sec) {
    var m = Math.round(sec / 60);
    if (m < 60) return 'M' + m;
    if (m < 1440) return 'H' + (m / 60);
    if (m === 1440) return 'D1';
    if (m === 10080) return 'W1';
    return 'MN1';
  }
  function showMeta() {
    var sy = META.symbol || '-', tf = META.tf;
    if (!tf && D.length > 3) tf = tfLabel(D[D.length - 2].t - D[D.length - 3].t); // infere pelo espaçamento dos candles
    tf = tf || '-';
    $('ws-meta').textContent = sy + ' · ' + tf;
    $('ws-sy').textContent = sy;
    $('ws-tf').textContent = tf;
  }

  function loadData() {
    return fetch(DATA_URL + '?' + Date.now(), { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw 0; return r.json(); })
      .then(function (d) {
        // Formato novo: {symbol, tf, candles:[...]} | formato antigo: [...]
        if (d && !Array.isArray(d) && Array.isArray(d.candles)) {
          META = { symbol: d.symbol || '', tf: d.tf || '' };
          d = d.candles;
        } else {
          META = { symbol: '', tf: '' };
        }
        if (!Array.isArray(d) || d.length < 60) throw 0;
        $('ws-src').textContent = 'Fonte: candles.json';
        return d;
      })
      .catch(function () {
        META = { symbol: 'SIMULADO', tf: 'M6' };
        $('ws-src').textContent = 'Fonte: dados simulados (candles.json não encontrado)';
        return simulate();
      });
  }

  /* ===== Cálculo ===== */
  function calc(d, cfg) {
    var n = d.length, P = Math.max(1, cfg.P), F = Math.max(1, cfg.F), S = Math.max(1, cfg.S), conf = Math.max(1, cfg.C);
    var z = function () { return new Array(n).fill(0); };
    var R = { n: n, so: z(), sh: z(), sl: z(), sc: z(), ef: z(), es: z(), buy: z(), sell: z(), minBars: 0 };
    var kF = 2 / (F + 1), kS = 2 / (S + 1), k = 2 / (P + 1), i;
    R.ef[0] = R.es[0] = d[0].c;
    for (i = 1; i < n; i++) { R.ef[i] = d[i].c * kF + R.ef[i - 1] * (1 - kF); R.es[i] = d[i].c * kS + R.es[i - 1] * (1 - kS); }
    var hO = z(), hC = z(), minBars = Math.max(P, S) + conf + 10;
    R.minBars = minBars;
    if (n < minBars) return R;

    function consec(i, bull) {
      var c = 0;
      for (var j = i; j >= 1; j--) {
        var u = R.sc[j] > R.so[j], v = R.sc[j] < R.so[j];
        if (bull ? u : v) c++; else break;
      }
      return c;
    }
    function shadowOk(o, c, h, l, bull) {
      if (!cfg.sh) return true;
      var r = h - l; if (r <= 0) return true;
      var tol = r * cfg.T / 100;
      return bull ? (Math.min(o, c) - l) <= tol : (h - Math.max(o, c)) <= tol;
    }
    function signalAt(i) {
      var o = R.so[i], c = R.sc[i], h = R.sh[i], l = R.sl[i], bull = c > o, bear = c < o, j;
      if (!bull && !bear) return 0;
      if (consec(i, bull) < conf) return 0;
      if (!shadowOk(o, c, h, l, bull)) return 0;
      if (cfg.ema) {
        var up = R.ef[i] > R.es[i], dn = R.ef[i] < R.es[i];
        if (bull && !up) return 0;
        if (bear && !dn) return 0;
        for (j = i - 1; j >= 1; j--) {
          var ju = R.ef[j] > R.es[j], jd = R.ef[j] < R.es[j];
          if (bull && !ju) break;
          if (bear && !jd) break;
          if (bull && R.buy[j] > 0) return 0;
          if (bear && R.sell[j] > 0) return 0;
        }
      } else {
        for (j = i - 1; j >= 1; j--) {
          var ku = R.sc[j] > R.so[j], kd = R.sc[j] < R.so[j];
          if (!((bull && ku) || (bear && kd))) break;
          if (bull && R.buy[j] > 0) return 0;
          if (bear && R.sell[j] > 0) return 0;
        }
      }
      return bull ? 1 : -1;
    }

    for (i = 1; i < n; i++) {
      var x = d[i];
      hC[i] = (x.o + x.h + x.l + x.c) / 4;
      hO[i] = (i === 1) ? (d[0].o + d[0].c) / 2 : (hO[i - 1] + hC[i - 1]) / 2;
      var so = (i <= P + 1) ? hO[i] : hO[i] * k + R.so[i - 1] * (1 - k);
      var sc = (i <= P + 1) ? hC[i] : hC[i] * k + R.sc[i - 1] * (1 - k);
      R.so[i] = so; R.sc[i] = sc;
      R.sh[i] = Math.max(x.h, so, sc);
      R.sl[i] = Math.min(x.l, so, sc);
      if (i < minBars || i >= n - 1) continue; // sinais só em velas fechadas
      var sg = signalAt(i), pad = Math.max(R.sh[i] - R.sl[i], 1e-5) * 0.15;
      if (sg > 0) R.buy[i] = R.sl[i] - pad;
      else if (sg < 0) R.sell[i] = R.sh[i] + pad;
    }
    return R;
  }

  /* ===== Desenho ===== */
  function draw() {
    if (!R || $('tab-grafico').hidden) return;
    var dpr = window.devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight;
    if (!W || !H) return;
    cv.width = W * dpr; cv.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    var padR = 70, padB = 26, cw = W - padR, ch = H - padB;
    var end = R.n - view.off, start = Math.max(0, end - view.n), cnt = end - start, bw = cw / cnt, i;
    var lo = Infinity, hi = -Infinity;
    for (i = start; i < end; i++) {
      lo = Math.min(lo, R.sl[i] || D[i].l, D[i].l, R.ef[i], R.es[i]);
      hi = Math.max(hi, R.sh[i] || D[i].h, D[i].h, R.ef[i], R.es[i]);
    }
    var m = (hi - lo) * 0.06; lo -= m; hi += m;
    var Y = function (v) { return ch - (v - lo) / (hi - lo) * ch; };
    var X = function (i) { return (i - start + 0.5) * bw; };

    ctx.font = '11px Segoe UI,sans-serif'; ctx.fillStyle = '#8d9bb8'; ctx.strokeStyle = '#1b2740'; ctx.lineWidth = 1;
    for (var g = 0; g <= 6; g++) {
      var v = lo + (hi - lo) * g / 6, y = Y(v);
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(cw, y); ctx.stroke();
      ctx.fillText(v.toFixed(2), cw + 6, y + 4);
    }
    var step = Math.max(1, Math.floor(cnt / 8));
    for (i = start; i < end; i += step) {
      var dt = new Date(D[i].t * 1000);
      ctx.fillText(dt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }), X(i) - 14, H - 8);
    }
    var from = Math.max(start, 1);
    for (i = from; i < end; i++) {
      var col = R.sc[i] >= R.so[i] ? '#32cd32' : '#ff0000', x = X(i);
      ctx.strokeStyle = col; ctx.fillStyle = col;
      ctx.beginPath(); ctx.moveTo(x, Y(R.sh[i])); ctx.lineTo(x, Y(R.sl[i])); ctx.stroke();
      var y1 = Y(Math.max(R.so[i], R.sc[i])), y2 = Y(Math.min(R.so[i], R.sc[i]));
      ctx.fillRect(x - bw * 0.35, y1, bw * 0.7, Math.max(1, y2 - y1));
    }
    function line(a, col, dash) {
      ctx.beginPath(); ctx.setLineDash(dash); ctx.strokeStyle = col; ctx.lineWidth = 1.4;
      for (var i = from; i < end; i++) { var x = X(i), y = Y(a[i]); i === from ? ctx.moveTo(x, y) : ctx.lineTo(x, y); }
      ctx.stroke(); ctx.setLineDash([]);
    }
    line(R.ef, '#1e90ff', []); line(R.es, '#ffa500', [2, 3]);
    for (i = from; i < end; i++) {
      var xx = X(i), s = Math.max(6, Math.min(11, bw * 0.6)), yy;
      if (R.buy[i] > 0) { yy = Y(R.buy[i]); ctx.fillStyle = '#00ff00'; ctx.beginPath(); ctx.moveTo(xx, yy); ctx.lineTo(xx - s, yy + s * 1.6); ctx.lineTo(xx + s, yy + s * 1.6); ctx.fill(); }
      if (R.sell[i] > 0) { yy = Y(R.sell[i]); ctx.fillStyle = '#ff2a2a'; ctx.beginPath(); ctx.moveTo(xx, yy); ctx.lineTo(xx - s, yy - s * 1.6); ctx.lineTo(xx + s, yy - s * 1.6); ctx.fill(); }
    }
    var py = Y(D[R.n - 1].c);
    ctx.strokeStyle = '#00c8ff'; ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.moveTo(0, py); ctx.lineTo(cw, py); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = '#00c8ff'; ctx.fillRect(cw, py - 8, padR, 16);
    ctx.fillStyle = '#001018'; ctx.fillText(D[R.n - 1].c.toFixed(2), cw + 6, py + 4);
  }

  /* ===== Painel lateral (última vela fechada, como no MT5) ===== */
  function side() {
    var last = R.n - 2;
    if (last < R.minBars) return;
    var bull = R.sc[last] > R.so[last], emaUp = R.ef[last] > R.es[last], c = 0, j;
    for (j = last; j >= 1; j--) { var u = R.sc[j] > R.so[j], v = R.sc[j] < R.so[j]; if (bull ? u : v) c++; else break; }
    var conf = Math.max(1, +$('ws-pC').value), col = function (t) { return t ? '#2ee59d' : '#ff5a6e'; };
    $('ws-s0').textContent = bull ? 'ALTA' : 'BAIXA'; $('ws-s0').style.color = col(bull);
    $('ws-s1').textContent = emaUp ? 'COMPRA' : 'VENDA'; $('ws-s1').style.color = col(emaUp);
    $('ws-s2').textContent = c + ' / ' + conf + ' VELAS'; $('ws-s2').style.color = c >= conf ? '#2ee59d' : 'orange';
    $('ws-s3').textContent = D[R.n - 1].c.toFixed(2);
    var li = -1;
    for (j = R.n - 2; j >= 1; j--) if (R.buy[j] > 0 || R.sell[j] > 0) { li = j; break; }
    $('ws-s4').textContent = li < 0 ? '-' : (R.buy[li] > 0 ? 'BUY' : 'SELL') + ' · ' +
      new Date(D[li].t * 1000).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    var now = R.buy[last] > 0 ? 'BUY' : R.sell[last] > 0 ? 'SELL' : 'AGUARDANDO', sg = $('ws-s5');
    sg.textContent = now; sg.style.color = now === 'BUY' ? '#2ee59d' : now === 'SELL' ? '#ff5a6e' : '#8d9bb8';
  }

  function recalc() {
    R = calc(D, { P: +$('ws-pHA').value, F: +$('ws-pF').value, S: +$('ws-pS').value, C: +$('ws-pC').value, T: +$('ws-pT').value, sh: $('ws-fSh').checked, ema: $('ws-fEma').checked });
    showMeta(); side(); draw();
  }
  function refresh() { return loadData().then(function (d) { D = d; recalc(); }); }

  /* ===== Interação ===== */
  $('ws-reload').addEventListener('click', refresh);
  ['ws-pHA', 'ws-pF', 'ws-pS', 'ws-pC', 'ws-pT', 'ws-fSh', 'ws-fEma'].forEach(function (id) {
    $(id).addEventListener('change', function () { if (D.length) recalc(); });
  });
  cv.addEventListener('wheel', function (e) {
    if (!R) return; e.preventDefault();
    view.n = Math.max(20, Math.min(R.n, Math.round(view.n * (e.deltaY > 0 ? 1.12 : 0.89)))); draw();
  }, { passive: false });
  var drag = null;
  cv.addEventListener('mousedown', function (e) { drag = { x: e.clientX, off: view.off }; cv.style.cursor = 'grabbing'; });
  window.addEventListener('mouseup', function () { drag = null; cv.style.cursor = 'grab'; });
  window.addEventListener('mousemove', function (e) {
    if (!drag || !R) return;
    var bw = (cv.clientWidth - 70) / view.n;
    view.off = Math.max(0, Math.min(R.n - view.n, drag.off + Math.round((e.clientX - drag.x) / bw))); draw();
  });
  window.addEventListener('resize', draw);
  setInterval(function () { if (!$('tab-grafico').hidden) refresh(); }, 30000);

  var abaInicial = location.hash.slice(1);
  if (abaInicial && $('tab-' + abaInicial)) showTab(abaInicial);
})();
