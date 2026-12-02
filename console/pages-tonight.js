'use strict';
/* الليلة (v7, Thu 3/12) and الـ 72 ساعة. Tonight is one view: the photo hero with the verdict (and, while the roster is
   short, the request button), the nine-shift strip, the ward's floor plan, the 2,000 nights and «ليش هيك؟».
   The older notes below describe the stream-C pages this replaced (stream C; fix contract §7).
   Tonight has two views, switched by two tabs at the top and kept in the UI state (ui.tnView), no page id of its own:
   «لوحة الليلة» (screen 1) — the question and its answer, the KPI row, the 2,000 futures, the 72 hours, the alerts,
   «ليش تغيّر الرقم؟» with the one primary button, the demand sources, the shift heatmap; «توزيع الأسرّة» (screen 2) —
   the floor plan with its decision panel and key, or the same beds as a table.
   Every number is the adapter's, copied from the server; this file only lays it out. Numbers never fade in: a value
   changes at once and only the change highlight (an info outline for 1.5 s) animates. Elements are built once and
   updated in place, so a new state from another role (SSE) changes the page without a skeleton and keyboard focus
   survives. data-film hooks: fix contract §5 and §7 item 10. */
(function (root) {
  var V = root.TebyanView, h = V.h, page = V.page;
  var el = h.el, txt = h.txt, clear = h.clear, segs = h.segs, btn = h.btn, label = h.label, card = h.card, cardHead = h.cardHead;
  var pageHead = h.pageHead, guard = h.guard, fanLegend = h.fanLegend, meta = h.meta, setMeta = h.setMeta, flash = h.flash;
  var F = root.TebyanFloor;
  var reduce = root.matchMedia ? root.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  function H() { return h.H(); }
  function icon(name, cls) { return F.icon(name, cls); }
  function film(e, name) { e.setAttribute('data-film', name); return e; }
  function ok(r) { return r && r.status >= 200 && r.status < 300; }
  function toast(t, action) { if (H().toast) H().toast(t, action); }
  function mine() { var s = H().session && H().session(); return s && s.pages && s.pages.myrequests ? { label: H().t('page.myrequests.name'), page: 'myrequests' } : null; }
  // A number that changed: the new value at once, an info outline on its box for 1.5 s (no fade, no count-up).
  function setNum(e, v, box) {
    v = String(v);
    if (e.textContent === v) return;
    var first = e.textContent === '';
    e.textContent = v;
    if (!first) flash(box || e);
  }
  function head2(cls, ic, title) {
    var hd = el('div', 'tn-ch ' + (cls || ''));
    var t = el('h2', null, title || '');
    if (ic) hd.append(icon(ic, 'tn-ch-ic'));
    hd.append(t);
    return { root: hd, title: t };
  }

  /* ---------- actions ---------- */
  // Tonight's one primary action: the decision card's approve, which creates the request (logged by the server).
  function askTonight(b) {
    var done = h.busy(b, 'send');
    H().post('/decisions', { card: 'tonight', option: 'nurse', decision: 'approve' }).then(function (r) {
      done();
      var q = ok(r) && r.json && r.json.effect ? r.json.effect.request : null;
      if (q) toast(H().t('toast.requested', { id: q.id }), mine());
      else if (!ok(r)) toast(H().reasonOf(r));
      H().fetchState();
    });
  }
  // A nurse for another shift (the 72 hours): the plain request, one nurse for that shift.
  function askShift(b, key) {
    var done = h.busy(b, 'send');
    H().post('/requests', { shift_key: key, extra: 1 }).then(function (r) {
      done();
      if (ok(r)) toast(H().t('toast.requested', { id: r.json && r.json.request ? r.json.request.id : '' }), mine());
      else toast(H().reasonOf(r));
      H().fetchState();
    });
  }
  // The 72 hours at one shift: the route clears the selection on a page change, so select once the route has run.
  function open72(k) {
    var app = H();
    if ((root.location.hash || '') === '#/hours72') { app.select(k); return; }
    var once = function () { root.removeEventListener('hashchange', once); setTimeout(function () { app.select(k); }, 0); };
    root.addEventListener('hashchange', once);
    app.nav('hours72');
  }

  /* ---------- a shifts-as-columns table (the heatmap and the 72 hours' table): time runs in the reading direction,
     as in every chart (right to left in Arabic), the day over its shifts, a header button per shift ---------- */
  function shiftTable(t, m, opts) {
    clear(t);
    if (m.caption) t.append(el('caption', null, m.caption));
    var thead = el('thead');
    if (opts.days) {
      var dr = el('tr');
      dr.append(el('td', 'st-corner'));
      var span = null;
      m.cols.forEach(function (c) {
        if (c.first || !span) { span = el('th', 'st-day', c.day); span.scope = 'colgroup'; span.colSpan = 1; dr.append(span); }
        else span.colSpan += 1;
      });
      thead.append(dr);
    }
    var hr = el('tr');
    hr.append(el('td', 'st-corner'));
    m.cols.forEach(function (c) {
      var th = el('th', 'st-col' + (c.today ? ' is-today' : '') + (c.sel ? ' is-sel' : '') + (c.tonight ? ' is-tonight' : ''));
      th.scope = 'col';
      var b = el('button', 'st-pick');
      b.type = 'button';
      // the time alone stays one LTR run; a weekday with its time may wrap in a narrow column
      var w = el('span', opts.days ? 'v' : 'st-when', opts.days ? c.start : c.when); if (opts.days) w.dir = 'ltr';
      b.append(w);
      if (!opts.days) { var d = el('span', 'st-date v', c.date); d.dir = 'ltr'; b.append(d); }
      if (opts.title) b.title = opts.title;
      if (c.sel) b.setAttribute('aria-pressed', 'true');
      b.addEventListener('click', function () { opts.onPick(c.k); });
      th.append(b);
      hr.append(th);
    });
    thead.append(hr);
    var tb = el('tbody');
    m.rows.forEach(function (r) {
      var tr = el('tr');
      var th = el('th', 'st-row', r.k);
      th.scope = 'row';
      if (r.sub) th.append(el('span', 'st-sub', r.sub));
      tr.append(th);
      r.cells.forEach(function (c, i) {
        var td = el('td', 'st-cell' + (c.level ? ' lv-cell' : '') + (m.cols[i].sel ? ' is-sel' : '') + (m.cols[i].today ? ' is-today' : ''));
        if (c.level) td.setAttribute('data-level', c.level);
        var v = el('span', 'v', c.v); v.dir = 'ltr';
        td.append(v);
        tr.append(td);
      });
      tb.append(tr);
    });
    t.append(thead, tb);
  }

  function renderTable(t, m) {
    clear(t);
    t.append(el('caption', null, m.caption));
    var thead = el('thead'), tr = el('tr');
    m.head.forEach(function (x) { var th = el('th', null, x); th.scope = 'col'; tr.append(th); });
    thead.append(tr);
    var tb = el('tbody');
    m.rows.forEach(function (r) {
      var row = el('tr');
      r.forEach(function (v, i) {
        var c = el(i ? 'td' : 'th', null, v);
        if (!i) c.scope = 'row';
        if (i === 0 || i === 2) c.dir = 'ltr';
        row.append(c);
      });
      tb.append(row);
    });
    t.append(thead, tb);
  }
  /* ---------- «الليلة» (v7): the verdict first, the nine shifts, the ward and the two small cards ---------- */
  function sym(name, cls) {
    var S = root.TebyanCharts.S;
    var svg = S('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true', focusable: 'false' }, 'ic' + (cls ? ' ' + cls : ''));
    var P = {
      sun: [['circle', { cx: 12, cy: 12, r: 4 }], ['path', { d: 'M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41' }]],
      'user-plus': [['path', { d: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2' }], ['circle', { cx: 9, cy: 7, r: 4 }], ['path', { d: 'M19 8v6M22 11h-6' }]]
    };
    (P[name] || []).forEach(function (n) { svg.append(S(n[0], n[1])); });
    return svg;
  }
  function T(key, vars) { return H().t(key, vars); }
  function byId(list, id) { for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i]; return null; }
  function can(act) { var s = H().session && H().session(); return !!(s && s.acts && s.acts.indexOf(act) >= 0); }
  function grp(n) { return Number(n).toLocaleString('en-US'); }
  // the balance chip's level from its text: +n green, −n red, 0 neutral
  function balLevel(v) {
    var s = String(v).replace(/[^+−\-0-9]/g, '');
    return s.charAt(0) === '+' ? 'stable' : s.charAt(0) === '−' || s.charAt(0) === '-' ? 'critical' : 'none';
  }

  function buildTonight(box) {
    var x = {};
    // 1 · the hero: the verdict; the one primary button sits in it while the roster is short
    x.hero = h.hero({ photo: 'img/v7/hero-tonight.jpg', title: '', sub: '', level: null });
    film(x.hero.title, 'tn-answer'); film(x.hero.sub, 'tn-context');
    x.act = film(btn('btn-go btn-lg tn-go', '', function () { askTonight(x.act); }), 'tn-action');
    x.act.prepend(sym('user-plus', 'tn-go-ic'));
    x.status = el('p', 'tn-status'); x.status.setAttribute('role', 'status');
    x.note = el('p', 'tn-note');
    // 2 · the nine shifts
    x.strip = film(el('section', 'tn-strip'), 'strip');
    x.scroll = el('div', 'tn-strip-scroll'); x.scroll.setAttribute('role', 'group');
    x.cards = [];
    x.next = el('a', 'tn-next'); x.next.href = '#/hours72';
    x.nextT = el('span'); x.next.append(x.nextT, icon('chevron-left', 'tn-chev'));
    x.strip.append(x.scroll, x.next);
    // the alerts, one compact line
    x.al = film(el('div', 'tn-al'), 'tn-banner');
    x.alT = el('strong', 'tn-al-h'); x.alList = el('div', 'tn-al-list'); x.alMore = el('a', 'tn-al-more');
    x.al.append(icon('bell', 'tn-al-ic'), x.alT, x.alList, x.alMore);
    // 3 · the ward (wide)
    var cols = el('div', 'tn-cols');
    var ward = film(card('tn-ward'), 'floor');
    var wh = el('div', 'tn-whead');
    x.wTitle = el('h2'); x.wPill = el('span', 'tn-wpill');
    x.tbl = film(btn('btn-sm fp-tbtn', '', function () {
      x.showTable = !x.showTable;
      x.tbl.setAttribute('aria-pressed', String(x.showTable));
      x.table.hidden = !x.showTable; x.drawing.hidden = x.showTable;
    }, 'rows-3'), 'floor-toggle');
    x.tbl.setAttribute('aria-pressed', 'false');
    var wt = el('div', 'tn-wt'); wt.append(icon('bed-double', 'tn-ch-ic'), x.wTitle);
    wh.append(wt, x.wPill, x.tbl);
    x.drawing = el('div', 'fp-drawing');
    x.plan = F.Plan(x.drawing);
    x.table = el('table', 'fp-table'); x.table.hidden = true;
    x.keyBox = film(el('aside', 'fp-key'), 'floor-key');
    x.key = F.Key(x.keyBox);
    var foot = el('div', 'fp-foot'); x.fmeta = meta(); foot.append(x.fmeta, h.sourcesLink());
    ward.append(wh, x.drawing, x.table, x.keyBox, foot);
    // 3 · the narrow side: the 2,000 nights, why, and (roster enough) the request card
    var side = el('div', 'tn-side');
    x.nights = film(card('tn-sidec'), 'dist');
    x.nh = head2('', 'calendar');
    x.dots = film(el('div', 'tn-dots'), 'tn-hist'); x.dots.setAttribute('role', 'img');
    for (var i = 0; i < 100; i++) x.dots.append(el('i', 'tn-dot'));
    x.big = film(el('b', 'tn-big num'), 'tn-risk'); x.big.dir = 'ltr';
    var nrow = el('div', 'tn-nrow'); nrow.append(x.dots, x.big);
    x.nLine = el('p', 'tn-nline');
    x.nights.append(x.nh.root, x.nLine, nrow);
    x.whyC = film(card('tn-sidec'), 'why-panel');
    x.wh = head2('', 'info');
    x.eq = film(el('div', 'tn-eq'), 'tn-sankey');
    x.eqVs = el('p', 'tn-nline');
    x.whyC.append(x.wh.root, x.eq, x.eqVs);
    x.askC = el('div', 'tn-askc');
    side.append(x.nights, x.whyC, x.askC);
    cols.append(ward, side);
    box.append(x.hero.root, x.strip, x.al, cols);
    return x;
  }

  function renderStrip(x, vm) {
    var ht = vm.heat;
    var nur = byId(ht.rows, 'nurses'), rsk = byId(ht.rows, 'risk');
    x.scroll.setAttribute('aria-label', T('tn.v7.strip.aria'));
    txt(x.nextT, T('tn.v7.next72'));
    if (x.cards.length !== ht.cols.length) {
      clear(x.scroll); x.cards = [];
      ht.cols.forEach(function () {
        var b = el('button', 'tn-sc'); b.type = 'button';
        var k = { root: b, day: el('span', 'tn-sc-day'), time: el('span', 'tn-sc-time v'), ic: el('span', 'tn-sc-ic'), risk: el('b', 'tn-sc-risk num'), bal: el('span', 'tn-sc-bal'), tag: el('span', 'tn-sc-tag'), icKind: null, k: 0 };
        k.time.dir = 'ltr'; k.risk.dir = 'ltr'; k.bal.dir = 'ltr';
        b.append(k.day, k.time, k.ic, k.tag, k.risk, k.bal);
        b.addEventListener('click', function () { open72(k.k); });
        x.cards.push(k); x.scroll.append(b);
      });
    }
    ht.cols.forEach(function (c, i) {
      var k = x.cards[i], rc = rsk.cells[i], nc = nur.cells[i];
      k.k = c.k;
      k.root.setAttribute('data-level', rc.level || 'none');
      k.root.classList.toggle('is-tonight', !!c.tonight);
      if (c.tonight) k.root.setAttribute('aria-current', 'true'); else k.root.removeAttribute('aria-current');
      k.root.title = ht.open;
      k.root.setAttribute('aria-label', T('tn.v7.card.aria', { when: c.when, risk: rc.v, bal: nc.v }));
      txt(k.day, c.day); txt(k.time, c.start);
      var kind = c.start === '23:00' ? 'moon' : 'sun';
      if (k.icKind !== kind) { clear(k.ic); k.ic.append(kind === 'moon' ? icon('moon') : sym('sun')); k.icKind = kind; }
      txt(k.tag, T('tn.v7.tonight')); k.tag.setAttribute('aria-hidden', 'true');
      txt(k.risk, rc.v); txt(k.bal, nc.v);
      k.bal.setAttribute('data-level', balLevel(nc.v));
    });
  }

  function renderAlerts(x, vm) {
    var al = vm.alerts;
    var sig = al.rows.map(function (r) { return r.id + r.level + r.title; }).join('|');
    x.al.hidden = !al.rows.length;
    if (!al.rows.length) return;
    txt(x.alT, al.title);
    if (x.al._sig !== sig) {
      x.al._sig = sig;
      clear(x.alList);
      al.rows.forEach(function (r) {
        var a = el(r.href ? 'a' : 'span', 'tn-alc');
        if (r.href) a.href = r.href;
        a.setAttribute('data-level', r.level);
        a.append(el('span', 'tn-alc-t', r.title), el('span', 'tn-alc-p', r.pill));
        x.alList.append(a);
      });
    }
    x.alMore.hidden = !al.more;
    if (al.more) { txt(x.alMore, al.more.text); if (al.more.href) x.alMore.href = al.more.href; else x.alMore.removeAttribute('href'); }
  }

  function renderTonight(x, vm) {
    var hd = vm.head, a = vm.action, need = !!hd.need;
    var kr = byId(vm.kpis, 'risk'), ko = byId(vm.kpis, 'occ');
    var riskTxt = kr ? kr.v : '—';
    // the hero: the verdict, its numbers, its level
    x.hero.set({
      photo: 'img/v7/hero-tonight.jpg',
      title: need ? (hd.answer || T('tn.v7.short')) : T('tn.v7.enough'),
      sub: T('tn.v7.hero.sub', { risk: riskTxt, roster: vm.panel.roster.v, need: vm.panel.need.v, occ: ko && ko.sub ? ko.sub : '—' }),
      level: hd.level
    });
    if (hd.stale) { x.fresh = x.fresh || el('span', 'tn-fresh is-stale'); txt(x.fresh, hd.fresh); x.hero.sub.append(' · ', x.fresh); }
    // the one primary button: in the hero while the roster is short, in its own card otherwise
    var host = need ? x.hero.acts : x.askC;
    if (x.act.parentNode !== host) {
      var had = document.activeElement === x.act;
      host.append(x.act, x.status, x.note);
      if (had) x.act.focus({ preventScroll: true });
    }
    x.askC.hidden = need;
    x.askC.classList.toggle('card', !need);
    var open = a.stage !== 'none';
    var showAct = need ? a.show : !open;
    x.act.hidden = !showAct;
    if (showAct && !x.act.classList.contains('is-busy')) {
      label(x.act, T('tn.v7.ask'));
      h.disable(x.act, need ? a.why : (can('requests:create') ? null : T('dc.why.role', { role: T('role.icu.short') })));
    }
    var st = open ? a.status : null;
    x.status.hidden = !st; txt(x.status, st || '');
    x.note.hidden = !(need && a.show && a.note); txt(x.note, need && a.show ? a.note : '');
    renderStrip(x, vm);
    renderAlerts(x, vm);
    // the ward
    var f = vm.floor;
    var withNurse = f.beds.filter(function (b) { return b.cover === 'covered'; }).length;
    var occN = f.beds.filter(function (b) { return b.occ; }).length;
    txt(x.wTitle, T('tn.v7.ward'));
    txt(x.wPill, T('tn.v7.ward.pill', { n: withNurse, occ: occN }));
    label(x.tbl, f.tableToggle);
    x.plan.update(f); x.key.update(f.key2); renderTable(x.table, f.table); setMeta(x.fmeta, f.meta);
    // the 2,000 nights: a hundred dots, the share that needs more than the staffed beds
    var hs = vm.hist, hh = hs.hist || { min: 0, counts: [] }, total = 0, over = 0;
    hh.counts.forEach(function (v, i) { total += v; if (hh.min + i > hs.staffed) over += v; });
    var share = total > 0 ? Math.round(over / total * 100) : Math.round(vm.panel.risk.odds || 0);
    var dots = x.dots.children;
    for (var i = 0; i < dots.length; i++) dots[i].classList.toggle('on', i < share);
    x.dots.setAttribute('aria-label', hs.aria);
    x.nights.setAttribute('data-level', hs.level);
    txt(x.nh.title, T('tn.v7.nights', { n: grp(total || 2000) }));
    txt(x.nLine, T('tn.v7.nights.line', { short: grp(over), total: grp(total), beds: hs.staffed }));
    txt(x.big, riskTxt);
    // why: the expected beds as an equation, against the staffed beds
    var sk = vm.sankey;
    x.whyC.hidden = !sk.ok;
    if (sk.ok) {
      txt(x.wh.title, T('tn.v7.why'));
      var terms = [byId(sk.items, 'routine'), byId(sk.items, 'current')].filter(Boolean).concat(sk.items.filter(function (t) { return t.id !== 'routine' && t.id !== 'current'; }));
      var sig = sk.total.v + '|' + terms.map(function (t) { return t.k + t.v; }).join('|');
      if (x.eq._sig !== sig) {
        x.eq._sig = sig;
        clear(x.eq);
        var chip = function (cls, k, v) { var c = el('span', 'tn-eq-c ' + cls); if (k) c.append(el('span', 'tn-eq-k', k)); var b = el('b', 'num', v); b.dir = 'ltr'; c.append(b); return c; };
        x.eq.append(chip('is-total', sk.total.unit, sk.total.v), el('span', 'tn-eq-op', '='));
        terms.forEach(function (t, j) { if (j) x.eq.append(el('span', 'tn-eq-op', '+')); x.eq.append(chip('', t.k, t.v)); });
      }
      txt(x.eqVs, T('tn.v7.why.vs', { beds: hs.staffed }));
    }
  }

  page('tonight', {
    build: function (main) { var box = el('div', 'tn tn-v7'); main.append(box); return { box: box }; },
    render: function (refs, vm) {
      // the two tabs are gone (the ward is on the main view); a stale «توزيع الأسرّة» state goes back to the dash
      if (vm && vm.view === 'floor' && H().ui) { H().ui().tnView = 'dash'; setTimeout(function () { H().render(); }, 0); }
      var b = guard(refs, vm, buildTonight);
      if (b) renderTonight(b, vm);
    }
  });

  /* ---------- الـ 72 ساعة · 72 hours (spec §7) ---------- */
  function wfRows(box, w, zoom) {
    clear(box);
    box.append(el('h3', 'tn-wf-h', w.title));
    var rows = [], cum = 0;
    w.rows.forEach(function (r) {
      var from, to;
      if (r.kind === 'base') { from = 0; to = r.v; cum = r.v; }
      else if (r.kind === 'total') { from = 0; to = r.v; }
      else { from = cum; to = cum + r.v; cum = to; }
      rows.push({ r: r, from: from, to: to });
    });
    var hi = 1, lo = 0;
    rows.forEach(function (x) { hi = Math.max(hi, x.from, x.to); });
    if (zoom) {
      lo = Infinity;
      rows.forEach(function (x) { lo = Math.min(lo, x.to, x.r.kind === 'item' ? x.from : x.to); });
      lo = Math.max(0, lo - 3);
      rows.forEach(function (x) { if (x.r.kind !== 'item') x.from = lo; });
    }
    hi = hi * 1.08;
    var list = el('div', 'wf');
    rows.forEach(function (x) {
      var r = x.r;
      var row = el('div', 'wf-row' + (r.kind !== 'item' ? ' wf-' + r.kind : ''));
      var track = el('span', 'wf-t');
      var seg = el('i', 'wf-s ' + (r.kind !== 'item' ? 'neutral' : r.v > 0 ? 'up' : r.v < 0 ? 'down' : 'zero'));
      var a = (Math.min(x.from, x.to) - lo) / (hi - lo) * 100, z = (Math.max(x.from, x.to) - lo) / (hi - lo) * 100;
      seg.style.left = a.toFixed(2) + '%';
      seg.style.width = Math.max(0.6, z - a).toFixed(2) + '%';
      track.append(seg);
      var v = el('b', 'wf-v v', r.text); v.dir = 'ltr';
      row.append(el('span', 'wf-l', r.label), track, v);
      list.append(row);
    });
    box.append(list);
  }
  // «ليش تغيّر الرقم» for the selected shift: the server's contrib as two waterfalls
  function WhyPanel() {
    var box = el('details', 'card tn-whyp');
    var sum = el('summary');
    var lead = el('p', 'tn-whyp-lead');
    var two = el('div', 'tn-whyp-two');
    var pts = el('div', 'tn-wf'), beds = el('div', 'tn-wf');
    two.append(pts, beds);
    box.append(sum, lead, two);
    return {
      root: box,
      update: function (m) {
        box.hidden = !m;
        if (!m) return;
        txt(sum, m.title);
        segs(lead, m.lead);
        wfRows(pts, m.points, false);
        wfRows(beds, m.beds, true);
      }
    };
  }

  page('hours72', {
    build: function (main) { pageHead(main, 'hours72'); var box = el('div'); box.style.display = 'contents'; main.append(box); return { box: box }; },
    render: function (refs, vm) {
      var b = guard(refs, vm, function (box) {
        var x = {};
        var grid = el('div', 'h72');
        var fan = film(card('fan-card'), 'h72-chart');
        x.fh = cardHead('', '');
        x.fleg = el('div', 'legend');
        x.tbtn = film(btn('btn-sm h72-tbtn', '', function () {
          x.showTable = !x.showTable;
          x.tbtn.setAttribute('aria-pressed', String(x.showTable));
          x.tableWrap.hidden = !x.showTable; x.chart.hidden = x.showTable;
          if (!x.showTable) x.fan.refresh();
        }, 'rows-3'), 'h72-table-toggle');
        x.tbtn.setAttribute('aria-pressed', 'false');
        var tools = el('div', 'h72-tools'); tools.append(x.fleg, x.tbtn);
        x.fh.root.append(tools);
        fan.append(x.fh.root);
        x.chart = el('div', 'h72-plot');
        x.hint = el('p', 'compute h72-hint');
        fan.append(x.chart, x.hint);
        x.fan = TebyanCharts.Fan(x.chart, {
          height: 270, scrub: true, days: true, segs: segs,
          tick: function (hh) { return H().t('h72.tick', { h: hh }); },
          onSelect: function (k) { H().select(k); }
        });
        x.table = el('table', 'st h72-table');
        x.tableWrap = el('div', 'st-wrap'); x.tableWrap.append(x.table); x.tableWrap.hidden = true;
        fan.append(x.tableWrap);
        x.compute = el('p', 'compute');
        x.meta = meta();
        var foot = el('div', 'fp-foot'); foot.append(x.meta, h.sourcesLink());
        fan.append(x.compute, foot);
        var side = card('side-dist');
        x.sh = cardHead('', '');
        x.spill = el('span', 'pill');
        x.sh.root.append(x.spill);
        side.append(x.sh.root);
        x.dist = TebyanCharts.Dist(side, { compact: true });
        x.kv = el('dl', 'kv');
        x.act = film(btn('btn-go h72-act', '', function () {
          var m = x.action;
          if (!m) return;
          if (m.kind === 'ask') askShift(x.act, m.key);
          else if (m.kind === 'risk') { H().ui().focusShift = m.key; H().nav('risk'); }
        }), 'h72-action');
        x.actStatus = el('p', 'fp-status'); x.actStatus.setAttribute('role', 'status');
        side.append(x.kv, x.act, x.actStatus);
        grid.append(fan, side);
        x.whyp = WhyPanel();
        film(x.whyp.root, 'why-panel');
        box.append(grid, x.whyp.root);
        return x;
      });
      if (!b) return;
      txt(b.fh.title, vm.head.title); txt(b.fh.sub, vm.head.sub); txt(b.hint, vm.head.scrub);
      fanLegend(b.fleg, vm.fan.legend);
      label(b.tbtn, vm.tableToggle);
      b.fan.update(vm.fan, vm.sel);
      // the table alternative: the same numbers with the shifts as columns, as the chart above it
      shiftTable(b.table, vm.table, { days: false, onPick: function (k) { H().select(k); } });
      txt(b.compute, vm.fan.compute + ' · ' + vm.issued);
      setMeta(b.meta, vm.fan.meta);
      txt(b.sh.title, vm.side.dist.title); b.sh.sub.hidden = true;
      b.spill.className = 'pill lv-' + vm.side.level; txt(b.spill, vm.side.kv[0].v);
      b.spill.dir = 'ltr';
      b.dist.update(vm.side.dist);
      clear(b.kv);
      vm.side.kv.forEach(function (r) { b.kv.append(el('dt', null, r.k), el('dd', null, r.v)); });
      b.action = vm.action;
      var a = vm.action;
      b.act.hidden = !a || a.kind === 'status';
      b.actStatus.hidden = !a || a.kind !== 'status';
      if (a && a.kind === 'status') txt(b.actStatus, a.text);
      else if (a && !b.act.classList.contains('is-busy')) { label(b.act, a.label); h.disable(b.act, a.why || null); }
      b.whyp.update(vm.why);
    }
  });
})(this);
