'use strict';
/* إدارة الأسرّة (night build §5.7, fix plan of Wed 2/12 §5 and §7; work contract §4 B2): الشبكة and النقلات.
   - الشبكة (network, the beds home; target screen 4): the six fictional hospitals × now, +24, +48 and +72 h, each
     cell the free staffed beds at P80 and «لا سرير X%», tinted by its band (contract §3.6); beside it the transfer
     proposal (A → C, موافقة/رفض, «لا نقل بدون موافقة · الاقتراح ليس حجزًا») with an arrow between its two cells; then
     the same hospitals as small charts, each with a numeric axis and its values printed.
   - النقلات (transfers): each transfer with its stages (مقترح ← بانتظار قبول المستشفى المستقبل ← مقبول ومحجوز ←
     بانتظار النقل ← غادر ← وصل ← مكتمل / ملغى), its history and its next action; the receiving hospital's steps are
     simulated and say so; the census changes only at «غادر», before that the effect is «مشروط بالتنفيذ».
   Numbers come from /state (rows from TebyanNB in pages-beds.js); the arithmetic here only places pixels. */
(function (root) {
  var V = root.TebyanView, h = V.h, el = h.el, txt = h.txt, clear = h.clear, btn = h.btn, card = h.card;
  var S = function (t, a, c) { return root.TebyanCharts.S(t, a, c); };
  function H() { return h.H(); }
  function NB() { return root.TebyanNB; }
  function C() { return root.TebyanAdapter.ctx(H().dict()); }
  function f(n) { return n.toFixed(1); }
  var sortBy = { key: 'list', dir: 1 };     // the server's order (this ICU first); a column header sorts by it

  /* The bed manager's /state has no forecast (contract §3.3): the network page is ready when the feed runs. */
  function netGate(vm, st) { return vm && vm.cut && st && st.feed && st.feed.connected ? { ready: true } : vm; }

  /* ---------- one hospital as a small chart: P10–P80 band, the P50 line with its values, a numeric axis ---------- */
  function chart(row, scale, c) {
    var W = 300, Hh = 150, padX = 34, top = 18, bottom = 26, n = row.cells.length;
    var rtl = document.documentElement.dir === 'rtl';
    var X = function (i) { var x = padX + i / (n - 1) * (W - 2 * padX); return rtl ? W - x : x; };
    var Y = function (v) { return top + (scale.hi - v) / (scale.hi - scale.lo) * (Hh - top - bottom); };
    var svg = S('svg', { viewBox: '0 0 ' + W + ' ' + Hh, role: 'img', 'aria-label': aria(row, c) }, 'nb-chart');
    // the numeric axis: the lowest value, 0, the middle and the top, as whole beds
    var ticks = [scale.lo, 0, Math.round(scale.hi / 2), scale.hi].filter(function (v, i, a) { return a.indexOf(v) === i; });
    ticks.forEach(function (v) {
      svg.append(S('path', { d: 'M' + f(X(0)) + ' ' + f(Y(v)) + ' L' + f(X(n - 1)) + ' ' + f(Y(v)) }, v === 0 ? 'nb-c-zero' : 'nb-c-grid'));
      var t = S('text', { x: f(rtl ? W - 4 : 4), y: f(Y(v) + 4), 'text-anchor': rtl ? 'end' : 'start', direction: 'ltr' }, 'nb-c-y');
      t.textContent = v < 0 ? '−' + (-v) : String(v);
      svg.append(t);
    });
    var up = row.cells.map(function (x, i) { return f(X(i)) + ' ' + f(Y(x.p10)); });
    var dn = row.cells.map(function (x, i) { return f(X(i)) + ' ' + f(Y(x.p80)); }).reverse();
    svg.append(S('path', { d: 'M' + up.join(' L') + ' L' + dn.join(' L') + ' Z' }, 'm-band'));
    svg.append(S('path', { d: 'M' + up.join(' L') }, 'm-edge'), S('path', { d: 'M' + row.cells.map(function (x, i) { return f(X(i)) + ' ' + f(Y(x.p80)); }).join(' L') }, 'm-edge'));
    svg.append(S('path', { d: 'M' + row.cells.map(function (x, i) { return f(X(i)) + ' ' + f(Y(x.p50)); }).join(' L') }, 'm-p50'));
    row.cells.forEach(function (x, i) {
      svg.append(S('circle', { cx: f(X(i)), cy: f(Y(x.p50)), r: '3.5' }, 'm-dot'));
      var v = S('text', { x: f(X(i)), y: f(Y(x.p50) - 8), 'text-anchor': 'middle' }, 'nb-c-v');
      v.textContent = x.p50Text;
      svg.append(v);
      var l = S('text', { x: f(X(i)), y: f(Hh - 6), 'text-anchor': 'middle' }, 'nb-c-x');
      l.textContent = i === 0 ? c.T('nb.net.x.now') : c.T('nb.net.x.h', { h: i * 24 });
      svg.append(l);
    });
    return svg;
  }
  function aria(row, c) {
    return row.name + ': ' + row.cells.map(function (x) { return x.label + ' ' + x.p50Text + (x.key === 'now' ? '' : ' (' + x.range.replace(/[⁦⁩]/g, '') + ')'); }).join('؛ ');
  }

  function sortHead(key, text, c, rerender) {
    var b = el('button', 'nb-sort', text); b.type = 'button';
    b.setAttribute('data-k', 'sort:' + key);
    if (sortBy.key === key) b.append(el('span', 'nb-sort-i', sortBy.dir > 0 ? '▾' : '▴'));
    b.addEventListener('click', function () { sortBy = { key: key, dir: sortBy.key === key ? -sortBy.dir : 1 }; rerender(); });
    return b;
  }

  /* Screen 4: each hospital × now, +24, +48, +72 h; each cell the free staffed beds at P80 and «لا سرير X%», tinted by
     its band. The proposal's two cells are outlined and joined by an arrow. Time runs in the reading direction. */
  function netMatrixTable(m, c, rerender) {
    var wrap = el('div', 'nb-tw');
    wrap.setAttribute('data-film', 'net-table');
    var inner = el('div', 'nb-mxw');
    var t = el('table', 'nb-mx nb-netmx'), thead = el('thead'), hr = el('tr'), tb = el('tbody');
    var th = function (node, cls, sort) { var x = el('th', cls || null); x.scope = 'col'; x.append(node); if (sort) x.setAttribute('aria-sort', sort); hr.append(x); };
    var sorted = function (k) { return sortBy.key === k ? ((sortBy.dir > 0) === (k !== 'travel') ? 'descending' : 'ascending') : null; };
    th(document.createTextNode(c.T('nb.net.h.hosp')), 'nb-mx-name');
    th(sortHead('travel', c.T('nb.net.mx.travel'), c, rerender), null, sorted('travel'));
    th(document.createTextNode(c.T('nb.net.mx.cap')));
    m.cols.forEach(function (k) {
      var box = el('span', 'nb-mx-hc');
      box.append(sortHead(k.key, k.label, c, rerender));
      if (k.shift) { box.append(el('span', 'nb-mx-t', k.shift)); box.title = k.shift.replace(/[⁦-⁩]/g, ''); }
      th(box, 'nb-mx-col', sorted(k.key));
    });
    thead.append(hr);
    m.rows.forEach(function (r) {
      var tr = el('tr', (r.self ? 'is-self' : '') + (r.target ? ' is-target' : ''));
      tr.setAttribute('data-film', 'net-' + r.id);
      var name = el('th'); name.scope = 'row';
      name.append(el('span', 'strong', r.name));
      if (r.self) name.append(el('span', 'nb-mx-self', c.T('nb.net.self')));
      var tv = el('td', 'num'); tv.append(el('span', null, r.travelText));
      var cp = el('td', 'num'); cp.append(h.ltr(r.cap, 'v'));
      tr.append(name, tv, cp);
      r.cells.forEach(function (x) {
        var td = el('td', 'nb-nc band-' + x.band + (x.from ? ' is-from' : '') + (x.to ? ' is-to' : ''));
        td.setAttribute('aria-label', x.aria);
        td.append(h.ltr(x.text, 'nb-nc-v'), el('span', 'nb-nc-p', x.nobed));
        tr.append(td);
      });
      tb.append(tr);
    });
    t.append(thead, tb);
    inner.append(t);
    wrap.append(inner);
    return { root: wrap, inner: inner };
  }
  // The arrow from this ICU's cell to the receiving hospital's cell (pixels only), drawn after layout and on resize.
  function drawArrow(inner) {
    if (!inner || !inner.isConnected) return;
    var old = inner.querySelector('.nb-arrow');
    var a = inner.querySelector('.is-from'), b = inner.querySelector('.is-to'), row = inner.querySelector('tr.is-target');
    if (!a || !b) { if (old) old.remove(); return; }
    var R = document.documentElement.dir === 'rtl', w = inner.getBoundingClientRect(), ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
    if (!w.width) return;
    // redrawn only when the layout moved, so a film or a hover never sees it flicker
    var key = [R, w.width, w.height, ra.left - w.left, ra.top - w.top, rb.left - w.left, rb.top - w.top].join(',');
    if (old && inner.nbArrow === key) return;
    if (old) old.remove();
    inner.nbArrow = key;
    var down = rb.top > ra.top;
    var sx = (R ? ra.right - ra.width * 0.2 : ra.left + ra.width * 0.2) - w.left, sy = (down ? ra.bottom - 6 : ra.top + 6) - w.top;
    var ex = (R ? rb.right - rb.width * 0.3 : rb.left + rb.width * 0.3) - w.left, ey = (down ? rb.top + 10 : rb.bottom - 10) - w.top;
    var cx = (R ? Math.max(sx, ex) + 34 : Math.min(sx, ex) - 34), cy = (sy + ey) / 2;
    var svg = S('svg', { width: f(w.width), height: f(w.height), viewBox: '0 0 ' + f(w.width) + ' ' + f(w.height), 'aria-hidden': 'true', focusable: 'false' }, 'nb-arrow');
    var g = S('g', null, 'nb-arrow-g');
    g.setAttribute('data-film', 'net-arrow');
    g.append(S('path', { d: 'M' + f(sx) + ' ' + f(sy) + ' Q' + f(cx) + ' ' + f(cy) + ' ' + f(ex) + ' ' + f(ey) }, 'nb-arrow-l'));
    var ang = Math.atan2(ey - cy, ex - cx), L = 11, s1 = ang + Math.PI * 0.82, s2 = ang - Math.PI * 0.82;
    g.append(S('path', { d: 'M' + f(ex + L * Math.cos(s1)) + ' ' + f(ey + L * Math.sin(s1)) + ' L' + f(ex) + ' ' + f(ey) + ' L' + f(ex + L * Math.cos(s2)) + ' ' + f(ey + L * Math.sin(s2)) }, 'nb-arrow-h'));
    if (row) {
      var rr = row.getBoundingClientRect();
      g.insertBefore(S('rect', { x: f(rr.left - w.left - 3), y: f(rr.top - w.top - 3), width: f(rr.width + 6), height: f(rr.height + 6), rx: '12' }, 'nb-arrow-row'), g.firstChild);
    }
    svg.append(g);
    inner.append(svg);
  }
  var lastInner = null;
  root.addEventListener && root.addEventListener('resize', function () { drawArrow(lastInner); });

  function netKey(c) {
    var box = el('div', 'nb-netkey');
    var lg = el('p', 'nb-rleg');
    ['short', 'tight', 'room'].forEach(function (k) { var i = el('span', 'nb-li'); i.append(el('i', 'nb-sw band-' + k), el('span', null, c.T('nb.net.band.' + k))); lg.append(i); });
    // the reading notes folded under the key (the target image shows the key only)
    var how = el('details', 'nb-alt');
    how.append(el('summary', null, c.T('nb.net.how')), el('p', 'tm nb-key-l', c.T('nb.net.key')));
    var ul = el('ul', 'nb-defs');
    ['nb.net.def.nofree', 'nb.net.def.short'].forEach(function (k) { ul.append(el('li', null, c.T(k))); });
    how.append(ul);
    box.append(lg, how);
    return box;
  }

  // The transfer proposal (screen 4): what moves where, how far and within when, why; yes or no. Not a booking.
  // After a yes the card says what was decided, the stage now and the next step (pages-beds.js proposal()).
  var recentId = null;                        // the transfer decided on this card in this session
  function proposalCard(m, c) {
    var U = NB().ui;
    var box = card('nb-np decide' + (m.kind === 'decided' ? ' is-decided' : ''));   // «.decide .acts .btn-go» presses yes (the film)
    box.setAttribute('data-film', 'net-proposal');
    var hh = el('div', 'nb-np-h');
    hh.append(h.icon('arrow-left-right', 'nb-hic'), el('h2', 'card-t', m.kind === 'none' ? c.T('nw.v7.none') : m.title));
    box.append(hh);
    var follow = function () { return btn('btn-quiet btn-sm nb-all', c.T('nb.np.follow'), function () { H().nav('transfers'); }, 'arrow-left-right'); };
    if (m.kind === 'decided') {
      if (m.move) box.append(el('p', 'nb-np-move', m.move));
      box.append(el('h3', 'nb-np-k', c.T('nb.np.stageNow')));
      var sn = el('p', 'nb-np-when nb-np-stage'); sn.append(h.icon('hourglass'), el('span', null, m.stageText)); box.append(sn);
      if (m.next) box.append(el('p', 'nb-np-next', m.next));
      box.append(follow(), el('p', 'nb-np-note tm', c.T('nb.np.note')));
      return box;
    }
    if (m.kind !== 'proposal') {
      box.append(el('p', 'tm', m.noneWhy));
      if (m.last) box.append(el('p', 'nb-np-last', m.last), follow());
      return box;
    }
    box.append(el('p', 'nb-np-move', m.move));
    var w = el('p', 'nb-np-when'); w.append(h.icon('clock'), el('span', null, m.when)); box.append(w);
    box.append(el('h3', 'nb-np-k', c.T('nb.np.why')), el('p', 'nb-np-why', m.reason));
    var acts = el('div', 'nb-acts acts');
    var yes = btn('btn-go', c.T('nb.act.approve'), function () { recentId = m.id; U.send(yes, '/transfers/decide', { transfer_id: m.id, decision: 'approve' }, c.T('dc.logged')); });
    yes.setAttribute('data-film', 'net-approve'); yes.setAttribute('data-k', 'np:yes');
    var no = btn('', c.T('nb.act.decline'), function () { recentId = m.id; U.send(no, '/transfers/decide', { transfer_id: m.id, decision: 'decline' }, c.T('dc.logged')); });
    no.setAttribute('data-k', 'np:no');
    if (m.why) { h.disable(yes, m.why); h.disable(no, m.why); }
    acts.append(yes, no);
    box.append(acts, el('p', 'nb-np-note tm', c.T('nb.np.note')));
    return box;
  }


  /* ---------- v7: the real map of Amman, the real routes, one card per hospital ---------- */
  var geo = null, geoState = 'idle';            // network-map.json, fetched once
  var selH = 0;                                 // the selected time: 0 now, 1 +24, 2 +48, 3 +72
  // each card's top-left corner in % of the map box (A and B sit 90 px apart: opposite sides)
  var CARD_AT = { A: [76, 53], B: [47, 70], C: [75.5, 8], D: [41, 31], E: [40, 2], F: [2, 47] };
  var CARD_W = 24, CARD_H = 26;                 // the space a card takes, in % of the box (for the place labels)
  function loadGeo(again) {
    if (geoState !== 'idle') return;
    geoState = 'loading';
    if (typeof fetch !== 'function') { geoState = 'failed'; return; }
    fetch('img/v7/map/network-map.json').then(function (r) { if (!r.ok) throw new Error('map'); return r.json(); })
      .then(function (j) { geo = j; geoState = 'ready'; again(); }, function () { geoState = 'failed'; again(); });
  }
  function levelOf(band) { return band === 'room' ? 'room' : band === 'tight' ? 'tight' : 'short'; }

  function mapSvg(g, selfId) {
    var svg = S('svg', { viewBox: '0 0 ' + g.width + ' ' + g.height, 'aria-hidden': 'true', focusable: 'false', preserveAspectRatio: 'none' }, 'nw-svg');
    var routes = S('g', null, 'nw-routes');
    Object.keys(g.routes).forEach(function (id) {
      var pts = g.routes[id].path.map(function (p) { return p[0] + ',' + p[1]; }).join(' ');
      var pl = S('polyline', { points: pts }, 'nw-route');
      pl.setAttribute('data-hosp', id);
      routes.append(pl);
    });
    svg.append(routes);
    Object.keys(g.hospitals).forEach(function (id) {
      var p = g.hospitals[id], self = id === selfId, r = self ? 30 : 17, k = r * 0.55;
      var m = S('g', null, 'nw-mk' + (self ? ' is-self' : ''));
      m.setAttribute('data-hosp', id);
      m.append(S('circle', { cx: p.x, cy: p.y, r: r }, 'nw-mk-c'),
        S('path', { d: 'M' + (p.x - k) + ' ' + p.y + ' H' + (p.x + k) + ' M' + p.x + ' ' + (p.y - k) + ' V' + (p.y + k) }, 'nw-mk-p'));
      svg.append(m);
    });
    return svg;
  }
  // neighbourhood names: suburb and quarter only, the UI language, at most 18, 120 px apart and clear of markers and cards
  function placeLabels(g, lang) {
    var out = [], far = function (a, b) { return Math.hypot(a.x - b.x, a.y - b.y) >= 120; };
    var anchors = Object.keys(g.hospitals).map(function (id) { return g.hospitals[id]; });
    var boxes = Object.keys(CARD_AT).map(function (id) {
      return { x0: CARD_AT[id][0] / 100 * g.width, x1: (CARD_AT[id][0] + CARD_W) / 100 * g.width, y0: CARD_AT[id][1] / 100 * g.height, y1: (CARD_AT[id][1] + CARD_H) / 100 * g.height };
    });
    (g.places || []).forEach(function (p) {
      if (out.length >= 18 || (p.kind !== 'suburb' && p.kind !== 'quarter')) return;
      var name = lang === 'ar' ? p.ar : p.en;
      if (!name) return;
      var near = function (q) { return !far(p, q); };
      if (anchors.some(near) || out.some(near)) return;
      if (boxes.some(function (b) { return p.x > b.x0 - 60 && p.x < b.x1 + 60 && p.y > b.y0 - 30 && p.y < b.y1 + 30; })) return;
      out.push({ x: p.x, y: p.y, name: name });
    });
    return out;
  }

  function hospCard(r, raw, sel, c, pos) {
    var cell = r.cells[sel] || r.cells[0], lv = levelOf(cell.band);
    var box = el('article', 'nw-card nw-lv-' + lv + (r.self ? ' is-self' : ''));
    box.setAttribute('data-film', 'nw-card-' + r.id);
    box.setAttribute('data-hosp', r.id);
    if (pos) { box.style.setProperty('--x', pos[0] + '%'); box.style.setProperty('--y', pos[1] + '%'); }
    var hd = el('div', 'nw-card-h');
    hd.append(el('strong', 'nw-card-n', r.name));
    hd.append(el('span', 'nw-card-s tm', r.self ? c.T('nw.v7.self') : c.T('nw.v7.drive', { m: r.travel })));
    box.append(hd);
    var mid = el('div', 'nw-card-m');
    var cap = el('span', 'nw-card-c tm', c.T('nw.v7.capocc', { cap: c.ltr(String(raw.capacity)), occ: c.ltr(String(raw.census_now)) }));
    var big = el('div', 'nw-card-b');
    big.append(h.ltr(cell.text, 'nw-big'), el('span', 'nw-card-f tm', c.T('nw.v7.free')));
    mid.append(cap, big);
    box.append(mid);
    var row = el('div', 'nw-cells');
    r.cells.forEach(function (x, i) {
      var cc = el('span', 'nw-cell nw-lv-' + levelOf(x.band) + (i === sel ? ' is-sel' : ''));
      cc.append(h.ltr(x.text, 'nw-cell-v'), el('span', 'nw-cell-l', c.T('nb.net.col.' + x.key)));
      row.append(cc);
    });
    box.append(row);
    return box;
  }

  function mapSection(mx, net, c, rerender) {
    var sec = el('div', 'nw-main');
    var stage = el('div', 'nw-stage');
    var box = el('div', 'nw-mapbox');
    box.setAttribute('dir', 'ltr');
    var g = geo;
    var img = el('img', 'nw-img'); img.src = 'img/v7/map/amman-map.jpg'; img.alt = c.T('nw.v7.mapAlt');
    if (g) { img.width = g.width; img.height = g.height; }
    box.append(img);
    var self = mx.rows.filter(function (r) { return r.self; })[0];
    if (g) {
      box.append(mapSvg(g, self ? self.id : 'A'));
      placeLabels(g, c.lang).forEach(function (p) {
        var s = el('span', 'nw-place', p.name);
        s.style.setProperty('--x', (p.x / g.width * 100) + '%'); s.style.setProperty('--y', (p.y / g.height * 100) + '%');
        s.setAttribute('dir', c.lang === 'ar' ? 'rtl' : 'ltr');
        box.append(s);
      });
    } else if (geoState === 'loading') box.append(el('p', 'nw-loading tm', c.T('nw.v7.loading')));
    stage.append(box);
    var cards = el('div', 'nw-cards' + (g ? '' : ' is-flat'));
    cards.setAttribute('dir', document.documentElement.dir || 'rtl');
    var byId = {};
    net.hospitals.forEach(function (x) { byId[x.id] = x; });
    mx.rows.slice().sort(function (a, b) { return a.order - b.order; }).forEach(function (r) {
      cards.append(hospCard(r, byId[r.id] || {}, selH, c, g ? CARD_AT[r.id] : null));
    });
    stage.append(cards);
    sec.append(stage);

    var tm = el('div', 'nw-time');
    tm.append(el('span', 'nw-time-l', c.T('nw.v7.timeLbl')));
    tm.append(NB().ui.radioGroup(c.T('nw.v7.timeLbl'), mx.cols.map(function (k, i) { return { value: i, text: k.label }; }), selH, function (i) { selH = i; rerender(); }, 'nw-seg'));
    var lg = el('p', 'nw-legend');
    ['room', 'tight', 'short'].forEach(function (k) { var i = el('span', 'nw-li'); i.append(el('i', 'nw-sw nw-lv-' + k), el('span', null, c.T('nb.net.band.' + k))); lg.append(i); });
    tm.append(lg);
    sec.append(tm, el('p', 'nw-attr tm', c.T('nw.v7.attr')));
    return sec;
  }

  function nearCard(mx, c, selfName) {
    var box = card('nw-near');
    box.append(el('h2', 'card-t', c.T('nw.v7.near')), el('p', 'tm nw-near-s', c.T('nw.v7.nearSub', { from: selfName })));
    var ul = el('ol', 'nw-near-l');
    mx.rows.slice().sort(function (a, b) { return (a.travel - b.travel) || (a.order - b.order); }).forEach(function (r) {
      var cell = r.cells[selH] || r.cells[0];
      var li = el('li', 'nw-near-i' + (cell.v !== null && cell.v > 0 ? '' : ' is-zero') + (r.self ? ' is-self' : ''));
      li.append(el('span', 'nw-near-n', r.name), el('span', 'nw-near-t tm', r.self ? c.T('nw.v7.self') : r.travelText), h.ltr(cell.text, 'nw-near-v nw-lv-' + levelOf(cell.band)));
      ul.append(li);
    });
    box.append(ul);
    return box;
  }

  V.page('network', {
    build: function (main) {
      var head = h.pageHead(main, 'network');
      head.classList.add('nw-head');
      var pills = el('div', 'nw-pills');
      pills.append(el('span', 'v7-pill-real'), el('span', 'v7-pill-sim'));
      head.firstChild.append(pills);
      var b = el('div'); b.style.display = 'contents'; main.append(b);
      return { box: b, h1: head.querySelector('h1'), purpose: head.querySelector('p'), pills: pills };
    },
    render: function (refs, vm) {
      var b = h.guard(refs, netGate(vm, H().state()), function (bx) {
        var x = {};
        x.v7 = el('div', 'nw-grid');
        x.mapcol = el('div', 'nw-mapcol');
        x.side = el('div', 'nw-side stack');
        x.v7.append(x.mapcol, x.side);
        x.tbl = card('nb-netcard');
        x.tt = el('div');
        x.key = el('div');
        x.foot = el('div');
        x.kr = el('div', 'nb-net-row');
        x.kr.append(x.key, x.foot);
        x.tbl.append(x.tt, x.kr);
        x.det = el('details', 'nw-det nb-s4');
        x.det.append(el('summary'), x.tbl);
        x.det.addEventListener('toggle', function () { drawArrow(lastInner); });
        x.ch = card('nb-netcharts');
        x.ch.setAttribute('data-film', 'net-charts');
        x.chh = h.cardHead('', '');
        x.leg = el('div', 'legend nb-leg');
        x.grid = el('div', 'nb-chartgrid');
        x.alt = el('p', 'tm small-note');
        x.ch.append(x.chh.root, x.leg, x.grid, x.alt);
        x.ems = el('p', 'note-dashed');
        bx.append(x.v7, x.det, x.ch, x.ems);
        return x;
      });
      if (!b) return;
      var st = H().state(), net = st.network, c = C(), N = NB(), U = N.ui;
      if (!net) { txt(b.ems, c.T('state.notYet')); return; }
      var mx = N.netMatrix(st, c, sortBy);
      if (refs.h1) txt(refs.h1, c.T('nw.v7.h1'));
      if (refs.purpose) txt(refs.purpose, c.T('nw.v7.sub', { n: c.num(mx.count) }));
      if (refs.pills) { txt(refs.pills.firstChild, c.T('nw.v7.pillReal')); txt(refs.pills.lastChild, c.T('nw.v7.pillSim')); }
      txt(b.det.firstChild, c.T('nw.v7.details'));
      txt(b.chh.title, c.T('nb.net.charts'));
      txt(b.chh.sub, c.T('nb.net.chartsSub'));
      txt(b.alt, c.T('nb.net.alt'));
      txt(b.ems, c.T('net.ems'));
      var pm = N.proposal(st, H().session(), c, recentId);
      var rerender = function () { refs.sig = null; H().render(); };
      loadGeo(rerender);
      if (U.same(refs, 'sig', [mx, pm, c.lang, sortBy, selH, geoState, st.times, document.documentElement.dir])) { drawArrow(lastInner); return; }
      var self = mx.rows.filter(function (r) { return r.self; })[0];
      U.keepFocus(b.mapcol, function () { clear(b.mapcol); b.mapcol.append(mapSection(mx, net, c, rerender)); });
      var t = null;
      U.keepFocus(b.tt, function () { clear(b.tt); t = netMatrixTable(mx, c, rerender); b.tt.append(t.root); });
      lastInner = t ? t.inner : null;
      clear(b.key); b.key.append(netKey(c));
      clear(b.foot); b.foot.append(U.footnote(st));
      U.keepFocus(b.side, function () { clear(b.side); b.side.append(nearCard(mx, c, self ? self.name : ''), proposalCard(pm, c)); });
      var later = root.requestAnimationFrame || function (fn) { setTimeout(fn, 16); };
      later(function () { drawArrow(lastInner); });
      clear(b.leg);
      b.leg.append(h.legendItem('lg-band', c.T('nb.net.lg.band')), h.legendItem('lg-p80', c.T('nb.net.lg.p50')), h.legendItem('lg-cap', c.T('nb.net.lg.zero')));
      clear(b.grid);
      var rows = N.networkRows(st, c, { key: 'now', dir: 1 });
      var scale = N.netScale(rows);
      rows.forEach(function (r) {
        var fig = el('figure', 'nb-fig' + (r.self ? ' is-self' : ''));
        var cap = el('figcaption');
        cap.append(el('strong', null, r.name), el('span', 'tm', r.self ? c.T('net.here') : c.T('net.far', { min: r.travel })));
        fig.append(cap, chart(r, scale, c));
        b.grid.append(fig);
      });
    }
  });

  /* ---------- النقلات: the stages, their history, the next action ---------- */
  function transferCard(r, c) {
    var U = NB().ui;
    var box = el('article', 'card nb-tr' + (r.cancelled || r.done ? ' is-closed' : ''));
    box.setAttribute('data-film', 'tr-' + r.id);
    var hd = el('div', 'nb-req-h');
    var t = el('h2', 'nb-tr-t');
    t.append(h.ltr(r.id, 'nb-id'), document.createTextNode(' · ' + r.title));
    hd.append(t, el('span', 'pill ' + r.pill, r.stageText));
    box.append(hd);
    if (r.conditional) box.append(el('p', 'nb-cond', c.T('nb.tr.cond')));
    box.append(U.steps(r.steps, 'nb-trsteps'));
    if (r.steps.some(function (s) { return s.sim; })) box.append(el('p', 'tm small-note', c.T('nb.tr.simNote')));
    var hl = el('ol', 'nb-hist nb-trhist');
    r.history.forEach(function (e) { var li = el('li'); li.append(h.ltr(e.at || '—', 'tm'), document.createTextNode(' ' + e.label + (e.role ? ' · ' + e.role : ''))); hl.append(li); });
    var hw = el('div', 'nb-trh');
    hw.append(el('h3', 'nb-h3', c.T('nb.tr.history')), hl);
    box.append(hw);
    var acts = el('div', 'nb-acts');
    if (r.next) {
      var go = btn('btn-go', r.next.label, function () { U.send(go, '/transfers/advance', { transfer_id: r.id, to: r.next.to }); });
      go.setAttribute('data-film', 'tr-advance');
      go.setAttribute('data-k', 'tr:' + r.id + ':next');
      if (r.next.why) h.disable(go, r.next.why);
      acts.append(go);
      if (r.next.sim) acts.append(el('span', 'pill pill-calm', c.T('nb.tr.sim')));
    }
    if (r.cancel) {
      var x = btn('btn-quiet', c.T('nb.tr.cancel'), function () { U.send(x, '/transfers/advance', { transfer_id: r.id, to: 'cancelled' }); });
      x.setAttribute('data-k', 'tr:' + r.id + ':cancel');
      acts.append(x);
    }
    if (acts.childNodes.length) box.append(acts);
    return box;
  }

  V.page('transfers', {
    build: function (main) { h.pageHead(main, 'transfers'); var b = el('div'); b.style.display = 'contents'; main.append(b); return { box: b }; },
    render: function (refs, vm) {
      var b = h.guard(refs, NB() ? NB().ui.gate(vm) : vm, function (bx) {
        var x = {};
        x.sum = card('nb-trsum');
        x.list = el('div', 'nb-trlist');
        bx.append(x.sum, x.list);
        return x;
      });
      if (!b) return;
      var st = H().state(), c = C(), N = NB(), U = N.ui;
      var rows = N.transferRows(st, H().session(), c);
      var cen = st.census || {};
      if (U.same(refs, 'sig', [rows, cen, c.lang])) return;
      clear(b.sum);
      var line = el('p', 'nb-trline');
      line.append(document.createTextNode(c.T('nb.tr.census') + ' '), h.ltr(String(cen.now), 'v strong'));
      if (typeof cen.planned_out === 'number') {
        line.append(document.createTextNode(' · ' + c.T('nb.tr.plannedOut') + ' '), h.ltr(String(cen.planned_out), 'v strong'), document.createTextNode(' '), el('span', 'pill pill-calm', c.T('nb.cond')));
      }
      b.sum.append(line, el('p', 'tm small-note', c.T('nb.tr.rule')));
      U.keepFocus(b.list, function () {
        clear(b.list);
        if (!rows.length) { b.list.append(el('p', 'empty card', c.T('nb.tr.none'))); return; }
        rows.forEach(function (r) { b.list.append(transferCard(r, c)); });
      });
    }
  });
})(this);
