'use strict';
/* ماذا لو (night build §5.4, fix plan of Wed 2/12 §8): test a decision before taking it. Nothing is saved: POST /whatif
   is pure on the server (logged as a trial, never applied). Each single choice is a radio group with a name, and each
   − and + choice says what it does («زِد الإشغال مريضًا واحدًا»): one of the 4 call presets, a nurse absent or extra
   on one shift, the census ±2. The output is a table: each shift's risk now and in the trial, side by side, the change,
   and the need against the roster, with the forecast's issue time. */
(function (root) {
  var doc = root.document;
  var V = root.TebyanView, h = V.h, el = h.el, txt = h.txt, clear = h.clear, card = h.card;
  function H() { return h.H(); }
  function NB() { return root.TebyanNB; }
  function C() { return root.TebyanAdapter.ctx(H().dict()); }
  // the data colour of a shift (art direction swap §2), the same mapping as every other page
  function level(p, gap) { return root.TebyanAdapter.level(p, gap, (H().state() || {}).settings); }
  function signed(x) { var s = String(Math.abs(x)); return (x > 0 ? '+' : x < 0 ? '−' : '±') + s; }

  function canRun() {
    var s = H().session() || {};
    if (s.pages && s.pages.whatif) return s.pages.whatif === 'A';
    return s.role === 'icu' || s.role === 'nursing';
  }

  function sv(tag, attrs, cls) {
    var n = root.TebyanCharts.S(tag, {}, cls);
    Object.keys(attrs || {}).forEach(function (k) { n.setAttribute(k, String(attrs[k])); });
    return n;
  }
  function fix1(x) { return Number(x.toFixed(1)); }

  /* the balance scale: left pan = the nurses needed, right pan = the nurses on shift in the experiment; the beam
     tilts toward the heavier side (the larger number). Fills and strokes are CSS classes (decide.css, wiv-sc-*). */
  function scale(c, have, need, sched, aria) {
    var d = need - have, ang = Math.max(-14, Math.min(14, d * 7)) * Math.PI / 180;
    var cx = 180, cy = 64, L = 100, dy = L * Math.sin(ang), dx = L * Math.cos(ang);
    var svg = sv('svg', { viewBox: '0 0 360 250', role: 'img', 'aria-label': aria, focusable: 'false' }, 'wiv-sc-svg');
    svg.append(sv('path', { d: 'M ' + (cx - 14) + ' 236 L ' + (cx - 5) + ' ' + cy + ' L ' + (cx + 5) + ' ' + cy + ' L ' + (cx + 14) + ' 236 Z' }, 'wiv-sc-post'));
    svg.append(sv('rect', { x: cx - 50, y: 236, width: 100, height: 8, rx: 4 }, 'wiv-sc-post'));
    svg.append(sv('line', { x1: fix1(cx - dx), y1: fix1(cy + dy), x2: fix1(cx + dx), y2: fix1(cy - dy) }, 'wiv-sc-beam'));
    var pan = function (ex, ey, kind, label, num, sub) {
      var yp = ey + 104, g = sv('g', {}, 'wiv-sc-pan wiv-sc-' + kind);
      g.append(sv('line', { x1: ex, y1: ey, x2: ex - 52, y2: yp }, 'wiv-sc-string'), sv('line', { x1: ex, y1: ey, x2: ex + 52, y2: yp }, 'wiv-sc-string'));
      g.append(sv('path', { d: 'M ' + (ex - 58) + ' ' + yp + ' A 58 16 0 0 0 ' + (ex + 58) + ' ' + yp + ' Z' }, 'wiv-sc-dish'));
      g.append(sv('rect', { x: ex - 60, y: yp - 74, width: 120, height: 72, rx: 8 }, 'wiv-sc-box'));
      var t1 = sv('text', { x: ex, y: yp - 54, 'text-anchor': 'middle' }, 'wiv-sc-l'); t1.textContent = label;
      var t2 = sv('text', { x: ex, y: yp - 26, 'text-anchor': 'middle' }, 'wiv-sc-n'); t2.textContent = String(num);
      g.append(t1, t2);
      if (sub) { var t3 = sv('text', { x: ex, y: yp - 10, 'text-anchor': 'middle' }, 'wiv-sc-s'); t3.textContent = sub; g.append(t3); }
      return g;
    };
    svg.append(pan(fix1(cx - dx), fix1(cy + dy), 'need', c.T('wi.v7.sc.need'), need, ''));
    svg.append(pan(fix1(cx + dx), fix1(cy - dy), 'have', c.T('wi.v7.sc.have'), have, c.T('wi.v7.sc.of', { n: sched })));
    svg.append(sv('circle', { cx: cx, cy: cy, r: 9 }, 'wiv-sc-pivot'));
    return svg;
  }

  V.page('whatif', {
    build: function (main) {
      var b = el('div'); b.style.display = 'contents'; main.append(b);
      return { box: b, q: { add_call: null, shift: null, delta: 0, census_delta: 0 }, result: null, key: null, xtra: null };
    },
    render: function (refs, vm) {
      var b = h.guard(refs, vm, function (bx) {
        var x = {};
        x.hero = h.hero({ photo: 'img/v7/hero-whatif.jpg', title: '', sub: '' });
        x.pill = el('span', 'v7-hero-pill');
        x.hero.acts.append(x.pill);
        x.body = el('div', 'wiv-body');
        bx.append(x.hero.root, x.body);
        return x;
      });
      if (!b) return;
      var st = H().state(), fc = st.forecast, q = refs.q, c = C(), U = NB().ui;
      var run = canRun();
      var warn = typeof (st.settings || {}).warn === 'number' ? st.settings.warn : 25;
      if (q.shift === null) q.shift = fc.shifts.filter(function (s) { return s.is_tonight; })[0].shift_key;
      var idx = Math.max(0, fc.shifts.findIndex(function (s) { return s.shift_key === q.shift; }));
      var sh = fc.shifts[idx];
      var exp = !!(q.add_call || q.delta || q.census_delta);
      var redo = function () { go(refs); };
      var r = refs.result && refs.key === fc.computed_at + JSON.stringify(q) ? refs.result : null;
      if (!r && run && exp) go(refs);
      // the same server trial for «one extra nurse» on the chosen shift, once per forecast and shift
      var xk = fc.computed_at + '|' + q.shift;
      if (run && refs.xtraKey !== xk) {
        refs.xtraKey = xk; refs.xtra = null;
        H().post('/whatif', { nurse: { shift_key: q.shift, delta: 1 } }).then(function (rx) {
          if (rx.status === 200 && rx.json && rx.json.scenario && rx.json.scenario[idx] && refs.xtraKey === xk) { refs.xtra = rx.json.scenario[idx]; H().render(); }
        });
      }
      var cur = sh, tri = r ? r.scenario[idx] : cur;
      var lvl = level(tri.p_short, tri.gap);

      // hero: the experiment as a sentence, and what it does to the chosen shift's risk
      var when = sh.is_tonight ? c.T('wi.v7.when.tn') : c.T('wi.v7.when.sh', { s: c.L(sh, 'weekday') + ' ' + sh.start });
      var parts = [q.add_call, q.delta, q.census_delta].filter(Boolean).length;
      var title = c.T('wi.v7.t.none');
      if (parts > 1) title = c.T('wi.v7.t.multi');
      else if (q.delta) title = c.T(q.delta < 0 ? 'wi.v7.t.absent' : 'wi.v7.t.extra', { when: when });
      else if (q.add_call) title = c.T('wi.v7.t.call', { n: q.add_call });
      else if (q.census_delta) title = c.T(q.census_delta > 0 ? 'wi.v7.t.census.p' : 'wi.v7.t.census.m', { n: c.T('n.patients', { n: Math.abs(q.census_delta) }, Math.abs(q.census_delta)) });
      b.hero.set({ photo: 'img/v7/hero-whatif.jpg', title: title, sub: '', level: lvl });
      clear(b.hero.sub); b.hero.sub.hidden = false;
      if (r && exp) {
        var bits = c.T('wi.v7.sub', { 'new': '\u0001', old: c.pct(cur.p_short) }).split('\u0001');
        var nv = el('span', 'wiv-new lv-' + lvl); nv.append(h.ltr(c.pct(tri.p_short)));
        b.hero.sub.append(doc.createTextNode(bits[0]), nv, doc.createTextNode(bits[1] || ''));
      } else b.hero.sub.append(doc.createTextNode(c.T('wi.v7.sub.none', { old: c.pct(cur.p_short) })));
      txt(b.pill, c.T('wi.label'));

      U.keepFocus(b.body, function () {
        clear(b.body);
        var why = run ? null : c.T('wi.view');
        if (!run) b.body.append(el('p', 'tm', why));
        var group = function (label, items, now, on, cls) {
          return U.radioGroup(label, items.map(function (it) { return Object.assign({ why: why }, it); }), now, on, 'wi-radios ' + (cls || ''));
        };
        var ctl = el('div', 'wiv-ctl'), cardN = card('wiv-c wiv-c-n'), cardC = card('wiv-c wiv-c-call'), cardP = card('wiv-c wiv-c-cen'), cardS = card('wiv-c wiv-c-sh');
        // nurse on the shift
        cardN.append(el('h3', 'wiv-h', c.T('wi.v7.c.nurse')));
        cardN.append(group(c.T('wi.nurse'), [
          { value: -1, text: c.T('wi.minus'), aria: c.T('nb.wi.minus') },
          { value: 0, text: c.T('wi.zero') },
          { value: 1, text: c.T('wi.plus'), aria: c.T('nb.wi.plus') }], q.delta, function (v) { q.delta = v; redo(); }, 'wiv-nurse'));
        // add a call: a select
        cardC.append(el('h3', 'wiv-h', c.T('wi.v7.c.call')));
        var sel = el('select', 'wiv-sel'); sel.setAttribute('data-k', 'wi:call'); sel.setAttribute('aria-label', c.T('wi.call'));
        var o0 = el('option', null, c.T('wi.noCall')); o0.value = ''; sel.append(o0);
        (st.calls || []).forEach(function (k) { var o = el('option', null, c.T('ems.call', { n: k.n, cause: c.T('cause.' + k.cause) })); o.value = String(k.n); sel.append(o); });
        sel.value = q.add_call ? String(q.add_call) : '';
        if (!run) { sel.disabled = true; sel.title = why; }
        sel.addEventListener('change', function () { q.add_call = sel.value ? Number(sel.value) : null; redo(); });
        cardC.append(sel);
        // census
        cardP.append(el('h3', 'wiv-h', c.T('wi.v7.c.census', { n: st.census.now })));
        cardP.append(group(c.T('wi.census') + ' · ' + st.census.now, [-2, -1, 0, 1, 2].map(function (d) {
          return { value: d, ltr: d === 0 ? '0' : signed(d), aria: c.T('nb.wi.census.' + (d < 0 ? 'm' : d > 0 ? 'p' : 'z'), { n: c.T('n.patients', { n: Math.abs(d) }, Math.abs(d)) }) };
        }), q.census_delta, function (v) { q.census_delta = v; redo(); }, 'wiv-cen'));
        // the shifts
        cardS.append(el('h3', 'wiv-h', c.T('wi.v7.c.shifts', { n: fc.shifts.length })));
        var sg = group(c.T('nb.wi.shift'), fc.shifts.map(function (s) {
          return { value: s.shift_key, ltr: s.start, text: c.L(s, 'weekday'), aria: NB().shiftText(s, c) };
        }), q.shift, function (v) { q.shift = v; redo(); }, 'wiv-shifts');
        fc.shifts.forEach(function (s, i) { if (s.is_tonight && sg.children[i]) sg.children[i].classList.add('is-tonight'); });
        cardS.append(sg);
        ctl.append(cardN, cardC, cardP, cardS);

        // the balance scale
        var have = tri.roster, need = tri.nurses_needed, diff = have - need;
        var sc = card('wiv-scale');
        sc.setAttribute('data-film', 'wi-scale');
        var sh1 = el('div', 'wiv-sc-head');
        sh1.append(el('h2', 'card-t', c.T('wi.v7.sc.title')), el('p', 'tm', c.T('wi.v7.sc.sub')));
        var bd = el('span', 'pill wiv-badge lv-' + (diff < 0 ? 'critical' : diff === 0 ? 'stable' : 'warning'));
        bd.append(h.ltr(diff < 0 ? c.T('wi.v7.sc.short', { n: -diff }) : diff === 0 ? c.T('wi.v7.sc.ok') : c.T('wi.v7.sc.over', { n: diff })));
        sc.append(sh1, scale(c, have, need, cur.roster, c.T('wi.v7.sc.aria', { have: have, need: need })), bd);
        var top = el('div', 'wiv-top'); top.append(ctl, sc);

        // the table: now / experiment x the shifts
        var tw = el('div', 'wiv-tw'); tw.setAttribute('data-film', 'wi-table');
        var tb = el('table', 'wiv-tbl'); tb.setAttribute('aria-label', c.T('wi.out'));
        var hr = el('tr'), th0 = el('th', 'wiv-rh', c.T('wi.v7.tb.shift')); th0.scope = 'col'; hr.append(th0);
        fc.shifts.forEach(function (s) {
          var th = el('th', s.is_tonight ? 'is-tonight' : null); th.scope = 'col';
          th.append(el('span', 'wiv-d', c.L(s, 'weekday')), h.ltr(s.start, 'wiv-t'));
          if (s.is_tonight) th.append(el('span', 'wiv-tn', c.T('wi.v7.tb.tonight')));
          hr.append(th);
        });
        var thead = el('thead'); thead.append(hr);
        var tbody = el('tbody');
        var rowOf = function (label, pick, isTrial) {
          var tr = el('tr', isTrial ? 'wiv-trial' : 'wiv-now');
          var rh = el('th', 'wiv-rh', label); rh.scope = 'row'; tr.append(rh);
          fc.shifts.forEach(function (s, i) {
            var v = pick(i, s), td = el('td', (v.p_short >= warn ? 'wiv-hi' : 'wiv-lo') + (s.is_tonight ? ' is-tonight' : ''));
            td.append(h.ltr(c.pct(v.p_short), 'wiv-p'));
            if (isTrial && r) {
              var dd = Number(r.scenario[i].d_p_short.toFixed(0));
              if (dd) td.append(el('span', 'wiv-delta', '(' + c.T('wi.points', { d: signed(dd) }) + ')'));
            }
            tr.append(td);
          });
          return tr;
        };
        tbody.append(rowOf(c.T('wi.now'), function (i, s) { return s; }, false), rowOf(c.T('wi.trial'), function (i, s) { return r ? r.scenario[i] : s; }, true));
        tb.append(thead, tbody); tw.append(tb);

        // the footer: the threshold, the extra-nurse chip, the two buttons
        var ft = el('div', 'wiv-foot');
        var thr = el('p', 'wiv-thr'); thr.append(el('span', 'wiv-sw'), doc.createTextNode(c.T('wi.v7.ft.th', { p: warn + '%' })));
        var chip = el('p', 'wiv-chip');
        if (refs.xtra) chip.append(doc.createTextNode(c.T('wi.v7.ft.extra', { p: c.pct(refs.xtra.p_short) }))); else chip.hidden = true;
        var acts = el('div', 'wiv-acts');
        var go1 = h.btn('btn-go', c.T('wi.v7.ft.req'), function () { H().nav('requests'); }, 'users');
        go1.setAttribute('data-k', 'wi:req');
        var back = h.btn('', c.T('wi.v7.ft.back'), function () {
          q.add_call = null; q.delta = 0; q.census_delta = 0;
          q.shift = fc.shifts.filter(function (s) { return s.is_tonight; })[0].shift_key;
          refs.result = null; refs.key = null; H().render();
        });
        back.setAttribute('data-k', 'wi:back');
        acts.append(go1, back);
        ft.append(thr, chip, acts);
        b.body.append(top, tw, ft, U.footnote(st));
      });
    }
  });

  function go(refs) {
    var q = refs.q, st = H().state();
    var body = {};
    if (q.add_call) body.add_call = q.add_call;
    if (q.delta) body.nurse = { shift_key: q.shift, delta: q.delta };
    if (q.census_delta) body.census_delta = q.census_delta;
    var key = st.forecast.computed_at + JSON.stringify(q);
    if (!Object.keys(body).length) { refs.result = null; refs.key = null; H().render(); return; }
    if (refs.pending === key) return;
    refs.pending = key;
    H().render();
    H().post('/whatif', body).then(function (r) {
      refs.pending = null;
      if (r.status === 200 && r.json) { refs.result = r.json; refs.key = key; }
      else H().toast(H().reasonOf(r));
      H().render();
    });
  }
})(this);
