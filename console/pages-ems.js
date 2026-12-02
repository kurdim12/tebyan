'use strict';
/* الإسعاف · نداء جديد (fix plan §6, work contract §4 D and §7, target screen 5 in docs/ui-ux/target-screens): the Civil
   Defence side as three columns in the reading direction, and the call library under them.
   1 «عند الدفاع المدني»: the active call and its start time; play, pause, replay; the transcript, each word lit as it
     is said; the privacy line «للمستشفى بتوصل الأعداد بس» (never a claim that the audio stays on the device).
   2 «يطلع: أعداد فقط»: the counts as chips (cause, total, red, yellow, green, arrival time), editable before sending,
     the total checked against the colours; a field the parser was not sure of says «تحقق من هذا»; the checkbox
     «تأكد من الأعداد قبل الإرسال», then «أرسل الأعداد», the one primary button; after sending, update or cancel.
   3 «يصل إلى تبيان»: one HL7 message per injured person with the hospital's AA, then «استلم المستشفى النداء · {time}».
   The library: the 4 calls in two languages (synthetic voices: Gemini in Arabic, Piper in English, simulated calls).
   The parser runs on this side (POST /ems/parse, the EMS simulator): it returns counts and word positions, never words.
   EMS receives no hospital data: from /state this page reads only its own calls (signals), the call choices, the
   receiver, the hospital's name, the times and the frame (READS below; tests/fix-em.test.js checks). The four calls
   and their audio come from console/audio/calls.json (TebyanApp.calls()). */
(function (root) {
  var NODE = typeof module === 'object' && module.exports;
  var A = NODE ? require('./adapter.js') : root.TebyanAdapter;

  /* ---------- the pure part (tests/fix-em.test.js runs it in Node) ---------- */
  // The frame and the EMS keys of the contract (§3.3): the only parts of /state the EMS pages read.
  var READS = ['version', 'mode', 'role', 'clock', 'clock_label_ar', 'clock_label_en', 'times', 'hospital', 'receiver', 'calls', 'signals', 'choices'];
  var COUNTS = ['red', 'yellow', 'green'];
  var ETAS = [15, 30, 45, 60];
  var CAUSES = ['FIRE', 'RTA', 'COLLAPSE', 'HAZMAT', 'OTHER'];
  // A zero said as "none" («ولا حالة حرجة», "no critical"): the parser reads 0, a person checks it.
  var SOFT = { 'ولا': 1, no: 1, none: 1 };

  function emsView(st) {
    if (!st) return null;
    var ch = st.choices || null;
    return {
      clock: st.clock || null,
      times: st.times || null,
      hospital: st.hospital || null,
      accepting: !(st.receiver && st.receiver.accepting === false),
      signals: Array.isArray(st.signals) ? st.signals : [],
      causes: ch && Array.isArray(ch.causes) ? ch.causes.map(function (x) { return x.code; }) : CAUSES.slice(),
      etas: ch && Array.isArray(ch.etas) ? ch.etas : ETAS.map(function (n) { return { min: n }; })
    };
  }
  function isCount(n) { return typeof n === 'number' && n % 1 === 0 && n >= 0 && n <= 60; }
  // The gate on this side before anything is sent. The total said on the radio must equal the three colours.
  function formCheck(f, open, c) {
    if (!f) return { ok: false, sum: true, why: c.T('em.why.play') };
    if (!COUNTS.concat(['total']).every(function (k) { return isCount(f[k]); })) return { ok: false, sum: true, why: c.T('em.why.counts') };
    if (f.red + f.yellow + f.green !== f.total) {
      return { ok: false, sum: false, why: c.T('em.why.sum'), off: c.T('em.sum.off', { total: f.total, red: f.red, yellow: f.yellow, green: f.green }) };
    }
    if (f.total < 1) return { ok: false, sum: true, why: c.T('em.why.none') };
    if (!f.cause) return { ok: false, sum: true, why: c.T('em.why.cause') };
    if (ETAS.indexOf(f.eta_min) < 0) return { ok: false, sum: true, why: c.T('em.why.eta') };
    if (open && open.length) return { ok: false, sum: true, why: c.T('em.why.unsure', { fields: open.map(function (k) { return c.T('em.f.' + k); }).join(c.lang === 'en' ? ', ' : '، ') }) };
    return { ok: true, sum: true, why: null };
  }
  function clean(w) { return String(w).replace(/[،,.:;!?؟"«»()]/g, '').replace(/[ً-ْٰ]/g, '').toLowerCase(); }
  // The fields the parser was not sure of: its own list when it sends one, else a field said through a soft word.
  function unsureOf(parsed, words) {
    if (!parsed || !parsed.ok) return [];
    if (Array.isArray(parsed.unsure)) return parsed.unsure.slice();
    var out = [];
    Object.keys(parsed.spans || {}).forEach(function (f) {
      var sp = parsed.spans[f];
      for (var i = sp[0]; i <= sp[1]; i++) if (words && words[i] && SOFT[clean(words[i].w)]) { out.push(f); return; }
    });
    return out;
  }
  function statusOf(s) { return s && s.status ? s.status : 'active'; }
  // The hospital's ACK time: the signal's ack_at; before the server sends it, the time the last AA came in.
  function ackAt(s) { return s ? (s.ack_at || (s.total > 0 && s.acks_aa >= s.total ? s.received_at : null)) : null; }
  /* The HL7 messages of a call (column 3): one per injured person in the simulator's order (red, yellow, green), each
     with the hospital's answer once it is in: the codes the server returned to this screen, else AA for as many
     messages as the server counted (acks_aa). */
  function hl7Rows(counts, total, acks, aa) {
    var colours = [], out = [];
    COUNTS.forEach(function (k) { for (var i = 0; i < (counts && counts[k] > 0 ? counts[k] : 0); i++) colours.push(k); });
    for (var j = 0; j < total; j++) {
      var a = acks ? acks[j] || null : null;
      out.push({ colour: colours[j] || null, code: a ? a.code : (!acks && j < (aa || 0) ? 'AA' : null), id: a ? a.control_id : null });
    }
    return out;
  }

  var api = { READS: READS, emsView: emsView, formCheck: formCheck, unsureOf: unsureOf, statusOf: statusOf, ackAt: ackAt, hl7Rows: hl7Rows };
  if (NODE) { module.exports = api; return; }
  root.TebyanEms = api;

  /* ---------- the page ---------- */
  var V = root.TebyanView, h = V.h, el = h.el, txt = h.txt, clear = h.clear, btn = h.btn;
  var FIELD_OF = { cause: 'f-cause', total: 'f-total', red: 'f-red', yellow: 'f-yellow', green: 'f-green', eta_min: 'f-eta' };
  // Lucide shapes the icon set lacks (ISC, as icons.js): pause, rotate-ccw, layers, arrow-left.
  var IC = root.TebyanIcons || {};
  if (!IC.pause) IC.pause = [['rect', { x: '14', y: '4', width: '4', height: '16', rx: '1' }], ['rect', { x: '6', y: '4', width: '4', height: '16', rx: '1' }]];
  if (!IC['rotate-ccw']) IC['rotate-ccw'] = [['path', { d: 'M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8' }], ['path', { d: 'M3 3v5h5' }]];
  if (!IC.layers) IC.layers = [['path', { d: 'M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z' }], ['path', { d: 'M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12' }], ['path', { d: 'M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17' }]];
  if (!IC['arrow-left']) IC['arrow-left'] = [['path', { d: 'm12 19-7-7 7-7' }], ['path', { d: 'M19 12H5' }]];

  function H() { return h.H(); }
  function ctx() { return A.ctx(H().dict()); }
  function filming() { return document.documentElement.classList.contains('film'); }
  // What this page remembers while the person moves between the two EMS pages (this tab only).
  var MEM = { sel: null, form: null, parsed: null, unsure: [], checked: {}, ticked: false, parseErr: null, started: null,
    sentId: null, seen: false, mode: 'compose', acks: null, acksFor: null, error: null, cancelAsk: false, from: {} };

  function setIcon(b, name) {
    var old = b.querySelector('svg.ic');
    var n = h.icon(name);
    if (old) b.replaceChild(n, old); else b.insertBefore(n, b.firstChild);
  }
  function lib() { return H().calls(); }
  function current(m) { var L = lib(); return L ? L.calls.filter(function (k) { return k.n === m.sel.n; })[0] || L.calls[0] : null; }
  function voice(x) { var k = current(x.m); return k ? k[x.m.sel.lang] : null; }
  function findSig(st, id) { return st && id ? st.signals.filter(function (s) { return s.id === id; })[0] || null : null; }
  function openUnsure(m) { return (m.unsure || []).filter(function (k) { return !m.checked[k]; }); }
  function editable(m) { return !!m.form && (m.mode === 'update' || (m.mode === 'compose' && !m.sentId)); }
  // The real clock when Play is first pressed, in the server's own offset (taken from the frame's ISO times).
  function offsetMin(iso) { var r = /([+-])(\d\d):(\d\d)$/.exec(String(iso || '')); return r ? (r[1] === '-' ? -1 : 1) * (Number(r[2]) * 60 + Number(r[3])) : 0; }
  function nowLabel() {
    var st = H().state(), iso = st ? ((st.times && st.times.engine_run_at) || st.clock) : null;
    return new Date(Date.now() + offsetMin(iso) * 60000).toISOString().slice(11, 16);
  }
  function hhmm(iso) { return String(iso || '').slice(11, 16); }

  /* ---------- building blocks ---------- */
  function colHead(n) {
    var r = { root: el('div', 'em-ch') };
    var num = el('span', 'em-num', n); num.setAttribute('aria-hidden', 'true');
    r.t = el('h2', 'em-ct'); r.sub = el('p', 'em-cs');
    var tx = el('div', 'em-chx'); tx.append(r.t, r.sub);
    r.root.append(num, tx);
    return r;
  }
  function arrow() { var a = el('div', 'em-arrow'); a.setAttribute('aria-hidden', 'true'); a.append(h.icon('arrow-left')); return a; }
  // A count chip, «2 أحمر»: − and + at its two ends (44px each, named «قلّل/زِد عدد الأحمر») while it can change.
  function countChip(x, k) {
    var r = { root: el('div', 'em-cc em-cc-' + k), k: k };
    r.root.setAttribute('data-f', k);
    r.root.setAttribute('role', 'group');
    r.dec = btn('em-sb', '−', function () { bump(x, k, -1); });
    r.inc = btn('em-sb', '+', function () { bump(x, k, 1); });
    r.mid = el('span', 'em-cv');
    if (k !== 'total') r.mid.append(el('i', 'em-dot em-dot-' + k));
    r.val = el('span'); r.val.setAttribute('aria-live', 'polite');
    r.mid.append(r.val);
    r.root.append(r.dec, r.mid, r.inc);
    return r;
  }
  // A choice chip (the cause, the arrival time): a native select drawn like the other chips.
  function selectChip(x, k) {
    var r = { root: el('div', 'em-cc em-cc-' + (k === 'eta_min' ? 'eta' : k)), k: k };
    r.root.setAttribute('data-f', k);
    r.sel = el('select', 'em-csel'); r.sel.id = 'em-' + k;
    r.sel.addEventListener('change', function () {
      var m = x.m;
      if (!editable(m)) return;
      m.form[k] = k === 'eta_min' ? Number(r.sel.value) : r.sel.value;
      m.checked[k] = true;
      V.render.again();
    });
    r.root.append(r.sel);
    return r;
  }

  V.page('ems-new', {
    build: function (main) {
      var hero = h.hero({ photo: 'img/v7/hero-ems.jpg', title: H().t('page.ems-new.name'), sub: H().t('em.v7.hero.sub') });
      main.append(hero.root);
      var x = { hero: hero, m: MEM, callBtns: [], langBtns: [], playing: false, pos: 0, ended: false, clock: 'page', raf: null, busy: false };
      var page = el('div', 'em-page');
      // ---- 1 «عند الدفاع المدني»: the call, heard and read ----
      var c1 = el('section', 'card em-col em-col1 em-paper'); c1.setAttribute('data-film', 'ems-col1');
      x.h1 = colHead('1');
      x.h1.sub.hidden = true;
      x.active = el('div', 'em-active'); x.active.setAttribute('data-film', 'ems-active');
      x.title = el('p', 'em-title'); x.start = el('p', 'em-start');
      x.active.append(x.title, x.start);
      x.player = el('div', 'em-player'); x.player.setAttribute('data-film', 'ems-player');
      x.wave = el('div', 'em-wave');
      x.waveSvg = TebyanCharts.S('svg', { preserveAspectRatio: 'none', viewBox: '0 0 300 48', 'aria-hidden': 'true', focusable: 'false' });
      x.wave.append(x.waveSvg);
      x.play = btn('em-play', '', function () { if (x.playing) pause(x); else play(x); }, 'play');
      x.play.setAttribute('data-film', 'ems-play');
      x.replay = btn('em-replay', '', function () { replay(x); }, 'rotate-ccw');
      x.player.append(x.play, x.wave, x.replay);
      x.voiceChip = el('p', 'em-voice');
      x.quote = el('div', 'em-quote');
      x.words = el('p', 'em-words'); x.words.setAttribute('data-film', 'ems-words');
      x.desk = el('p', 'em-desk'); x.desk.hidden = true;
      x.quote.append(x.words, x.desk);
      c1.append(x.h1.root, x.active, x.player, x.voiceChip, x.quote);
      // ---- 2 «يطلع: أعداد فقط»: the counts, checked by a person, then sent ----
      var c2 = el('section', 'card em-col em-col2'); c2.setAttribute('data-film', 'ems-col2');
      x.h2 = colHead('2');
      x.h2.sub.hidden = true;
      x.v7sum = el('p', 'em-v7sum'); x.v7sum.setAttribute('role', 'status');
      x.tags = el('ul', 'em-tags'); x.tags.setAttribute('data-film', 'ems-tags');
      x.legend = el('p', 'em-legend');
      x.note = el('p', 'em-note'); x.note.setAttribute('role', 'status');
      x.fields = el('div', 'em-ccs'); x.fields.setAttribute('data-film', 'ems-fields');
      x.f = { cause: selectChip(x, 'cause'), total: countChip(x, 'total'), red: countChip(x, 'red'), yellow: countChip(x, 'yellow'), green: countChip(x, 'green'), eta_min: selectChip(x, 'eta_min') };
      x.fields.append(x.f.cause.root, x.f.total.root, x.f.red.root, x.f.yellow.root, x.f.green.root, x.f.eta_min.root);
      x.sum = el('p', 'em-sum'); x.sum.setAttribute('role', 'status');
      x.unsure = el('p', 'em-unsure-line'); x.unsure.setAttribute('role', 'status');
      x.gate = el('div', 'em-gate');
      x.checkRow = el('label', 'em-check');
      x.check = el('input'); x.check.type = 'checkbox'; x.check.setAttribute('data-film', 'ems-check');
      x.check.addEventListener('change', function () { confirmCounts(x, x.check.checked); });
      x.checkT = el('span');
      x.checkRow.append(x.check, x.checkT);
      x.sendRow = el('div', 'em-sendrow');
      x.send = btn('btn-go btn-lg em-send', '', function () { submit(x); }, 'send');
      x.dest = el('span', 'em-dest'); x.destT = el('span'); x.dest.append(h.icon('hospital', 'ic-sm'), x.destT); x.send.append(x.dest);
      x.send.setAttribute('data-film', 'ems-send');
      x.updBack = btn('btn-quiet', '', function () { x.m.mode = 'sent'; x.m.error = null; x.m.ticked = false; V.render.again(); });
      x.sendRow.append(x.send, x.updBack);
      x.priv = el('p', 'em-v7priv');
      x.fnote = el('p', 'em-v7note'); x.fnote.append(h.icon('info', 'ic-sm'), (x.fnoteT = el('span')));
      x.gate.append(x.priv, x.checkRow, x.sendRow, x.fnote);
      x.err = el('p', 'err em-err'); x.err.setAttribute('role', 'alert'); x.err.hidden = true;
      x.after = el('div', 'em-after');
      x.sentLine = el('p', 'em-sl');
      x.acts = el('div', 'em-acts');
      x.upd = btn('', '', function () { startUpdate(x); }, 'refresh-cw');
      x.upd.setAttribute('data-film', 'ems-update');
      x.can = btn('', '', function () { x.m.cancelAsk = true; x.m.error = null; V.render.again(); x.askNo.focus(); }, 'x');
      x.can.setAttribute('data-film', 'ems-cancel');
      x.again = btn('btn-quiet', '', function () { newCall(x); }, 'radio');
      x.acts.append(x.upd, x.can, x.again);
      x.ask = el('div', 'em-ask'); x.ask.setAttribute('role', 'group');
      x.askQ = el('p');
      x.askYes = btn('em-danger', '', function () { doCancel(x); }, 'x');
      x.askNo = btn('btn-quiet', '', function () { x.m.cancelAsk = false; V.render.again(); x.can.focus(); });
      var askActs = el('div', 'em-acts'); askActs.append(x.askYes, x.askNo);
      x.ask.append(x.askQ, askActs);
      x.after.append(x.sentLine, x.acts, x.ask);
      c2.append(x.h2.root, x.v7sum, x.tags, x.legend, x.note, x.fields, x.sum, x.unsure, x.gate, x.err, x.after);
      // ---- 3 «يصل إلى تبيان»: the HL7 messages and the hospital's ACK ----
      var c3 = el('section', 'card em-col em-col3'); c3.setAttribute('data-film', 'ems-col3');
      x.h3 = colHead('3');
      x.rows = el('ol', 'em-hl7'); x.rows.setAttribute('data-film', 'ems-hl7');
      x.ack = el('div', 'em-ack'); x.ack.setAttribute('data-film', 'ems-ack'); x.ack.setAttribute('role', 'status'); x.ack.tabIndex = -1;
      x.ackT = el('p', 'em-ack-t'); x.ackS = el('p', 'em-ack-s');
      var ackTx = el('div', 'em-ack-x'); ackTx.append(x.ackT, x.ackS);
      x.ack.append(h.icon('check', 'em-ack-ic'), ackTx);
      x.wait = el('p', 'em-wait'); x.wait.setAttribute('role', 'status'); x.wait.tabIndex = -1;
      x.gone = el('p', 'em-gone'); x.gone.setAttribute('role', 'status'); x.gone.tabIndex = -1;
      c3.append(x.h3.root, x.rows, x.ack, x.wait, x.gone);
      // ---- the call library: 4 calls, 2 languages ----
      var lb = el('section', 'card em-lib'); lb.setAttribute('data-film', 'ems-library');
      var lh = el('div', 'em-libh');
      x.libT = el('h2', 'em-libt'); x.libN = el('span', 'em-libn');
      lh.append(h.icon('layers'), x.libT, x.libN);
      x.pick = el('div', 'em-pick');
      x.pickCalls = el('div', 'em-seg em-calls'); x.pickCalls.setAttribute('role', 'group'); x.pickCalls.setAttribute('data-film', 'ems-pick');
      x.pickLang = el('div', 'em-seg em-langs'); x.pickLang.setAttribute('role', 'group');
      x.pick.append(x.pickCalls, x.pickLang);
      x.libNote = el('p', 'em-libnote');
      lb.append(lh, x.pick, x.libNote);
      x.arrows = [];
      page.append(c1, c2, c3, lb);
      main.append(page);
      x.root = page;
      x.audio = new Audio();
      x.audio.preload = 'auto';
      x.audio.addEventListener('ended', function () { if (x.clock === 'audio' && x.playing) end(x); });
      return x;
    },
    render: function (x) {
      var L = lib();
      if (!L) return;
      var c = ctx(), m = x.m, st = emsView(H().state());
      if (!m.sel) {
        var stage = L.calls.filter(function (k) { return k.stage; })[0] || L.calls[0];
        m.sel = { n: stage.n, lang: c.lang === 'en' ? 'en' : 'ar' };
      }
      syncSent(m, st);
      var k = current(m), v = k[m.sel.lang], ul = c.lang;
      var sig = findSig(st, m.sentId);
      picker(x, L, c);
      if (x.wordsKey !== m.sel.n + m.sel.lang) buildCall(x, v);
      x.arrows.forEach(function (a) { a.classList.toggle('ltr', ul === 'en'); });
      // 1 the call: the active call and its start time, play, pause, replay, the transcript
      txt(x.h1.t, c.T('em.c1'));
      x.hero.set({ photo: 'img/v7/hero-ems.jpg', title: c.T('page.ems-new.name'), sub: c.T('em.v7.hero.sub') });
      txt(x.title, c.T('ems.call', { n: k.n, cause: c.T('cause.' + k.cause) }) + (sig ? ' · ' + c.ltr(sig.id) : ''));
      h.segs(x.start, m.started ? c.R('em.start.at', { time: m.started }) : [[c.T('em.start.ready'), 0]]);
      h.label(x.play, x.playing ? c.T('em.pause') : (x.pos > 0 && !x.ended ? c.T('em.resume') : c.T('ems.play')));
      if (x.playIc !== x.playing) { setIcon(x.play, x.playing ? 'pause' : 'play'); x.playIc = x.playing; }
      x.play.setAttribute('aria-pressed', String(x.playing));
      x.replay.setAttribute('aria-label', c.T('em.replay'));
      x.replay.title = c.T('em.replay');
      txt(x.voiceChip, v['voice_label_' + ul] || v.voice_label_ar || '');
      x.voiceChip.hidden = !v.voice_label_ar;
      x.words.setAttribute('aria-label', c.T('em.words'));
      marks(x);
      if (x.ended && v.desk) txt(x.desk, c.T('ems.desk', { text: v.desk.text }));
      x.desk.hidden = !(x.ended && v.desk);
      // 2 the counts that go out
      txt(x.h2.t, c.T(m.mode === 'update' && m.sentId ? 'em.update.title' : 'em.c2'));
      txt(x.h2.sub, c.T('em.c2.sub'));
      txt(x.legend, c.T('em.legend'));
      var chk = fields(x, c, st);
      v7counts(x, c, st);
      gate(x, c, st, chk);
      after(x, c, sig);
      // 3 what arrives
      out(x, c, st, sig);
      // the library
      txt(x.libT, c.T('em.lib'));
      txt(x.libN, '· ' + c.T('em.lib.n', { n: L.calls.length }, L.calls.length));
      txt(x.libNote, c.T('ems.voices'));
    }
  });

  // The library: the 4 calls (data-call = the index in TebyanApp.calls().calls) and the call's language.
  function picker(x, L, c) {
    var m = x.m;
    if (!x.callBtns.length) {
      L.calls.forEach(function (k, i) {
        var b = el('button', 'em-opt em-callopt'); b.type = 'button';
        b.setAttribute('data-call', String(i));
        if (k.stage) b.setAttribute('data-stage', 'true');
        b.addEventListener('click', function () { select(x, k.n, x.m.sel.lang); });
        x.pickCalls.append(b);
        x.callBtns.push({ b: b, k: k });
      });
      ['ar', 'en'].forEach(function (l) {
        var b = el('button', 'em-opt em-langopt'); b.type = 'button';
        b.setAttribute('data-lang', l);
        b.setAttribute('data-film', 'ems-lang');
        b.addEventListener('click', function () { select(x, x.m.sel.n, l); });
        x.pickLang.append(b);
        x.langBtns.push({ b: b, l: l });
      });
    }
    x.pickCalls.setAttribute('aria-label', c.T('em.pick.call'));
    x.pickLang.setAttribute('aria-label', c.T('em.pick.lang'));
    x.callBtns.forEach(function (o) {
      txt(o.b, c.T('ems.call', { n: o.k.n, cause: c.T('cause.' + o.k.cause) }));
      o.b.setAttribute('aria-pressed', String(m.sel.n === o.k.n));
      h.disable(o.b, x.busy ? c.T('busy.send') : null);
    });
    x.langBtns.forEach(function (o) {
      txt(o.b, c.T(o.l === 'ar' ? 'ems.langAr' : 'ems.langEn'));
      o.b.setAttribute('aria-pressed', String(m.sel.lang === o.l));
      h.disable(o.b, x.busy ? c.T('busy.send') : null);
    });
  }
  function select(x, n, lang) {
    if (x.busy) return;
    var m = x.m;
    if (m.sel && m.sel.n === n && m.sel.lang === lang) return;
    stop(x);
    m.sel = { n: n, lang: lang };
    fresh(x);
    V.render.again();
  }
  // A new call from the start: nothing heard, nothing read, nothing sent from this screen.
  function fresh(x) {
    var m = x.m;
    m.form = null; m.parsed = null; m.unsure = []; m.checked = {}; m.ticked = false; m.parseErr = null; m.started = null;
    m.sentId = null; m.seen = false; m.mode = 'compose'; m.acks = null; m.acksFor = null; m.error = null; m.cancelAsk = false;
    x.pos = 0; x.ended = false; x.parsing = false;
    x.wordsKey = null;
  }
  function newCall(x) { stop(x); fresh(x); V.render.again(); x.play.focus(); }
  // The sent call as the server has it now: a reset empties the list; an update elsewhere points to the new call.
  function syncSent(m, st) {
    if (!m.sentId || !st) return;
    var s = findSig(st, m.sentId);
    if (s) {
      m.seen = true;
      if (statusOf(s) === 'replaced' && s.replaced_by && m.mode !== 'update' && findSig(st, s.replaced_by)) m.sentId = s.replaced_by;
    } else if (m.seen) {
      m.sentId = null; m.seen = false; m.mode = 'compose'; m.acks = null; m.acksFor = null; m.cancelAsk = false;
      m.form = null; m.parsed = null; m.unsure = []; m.checked = {}; m.ticked = false;
    }
  }

  // The words of the selected call (its own reading direction) and its waveform.
  function buildCall(x, v) {
    x.wordsKey = x.m.sel.n + x.m.sel.lang;
    clear(x.words);
    x.words.dir = x.m.sel.lang === 'ar' ? 'rtl' : 'ltr';
    x.words.lang = x.m.sel.lang;
    x.wordEls = v.words.map(function (w, i) { var s = el('span', 'w', w.w); if (i) x.words.append(document.createTextNode(' ')); x.words.append(s); return s; });
    if (x.ended) x.wordEls.forEach(function (s) { s.classList.add('said'); });
    var svg = x.waveSvg;
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    var p = v.peaks && v.peaks.length ? v.peaks : null, n = p ? p.length : 72, w = 300 / n;
    x.bars = [];
    for (var i = 0; i < n; i++) {
      var hv = (p ? (p[i] > 0.06 ? p[i] : 0.06) : 0.12) * 44;
      var r = TebyanCharts.S('rect', { x: (i * w + 0.5).toFixed(2), y: (24 - hv / 2).toFixed(1), width: (w - 1).toFixed(2), height: hv.toFixed(1), rx: '1' }, 'wv');
      svg.append(r);
      x.bars.push(r);
    }
    x.wave.classList.toggle('rtl', x.m.sel.lang === 'ar');
    progress(x, x.ended ? 1 : 0);
  }
  function progress(x, f) { var n = (x.bars || []).length; (x.bars || []).forEach(function (r, i) { r.classList.toggle('on', i < f * n); }); }
  function marks(x) {
    var m = x.m;
    if (!x.wordEls) return;
    x.wordEls.forEach(function (s) { s.className = s.className.replace(/ ?(f-[\w]+|unsure)/g, ''); });
    if (!m.parsed || !m.parsed.ok) return;
    var open = openUnsure(m);
    Object.keys(m.parsed.spans || {}).forEach(function (f) {
      var sp = m.parsed.spans[f];
      for (var i = sp[0]; i <= sp[1]; i++) if (x.wordEls[i]) { x.wordEls[i].classList.add(FIELD_OF[f]); if (open.indexOf(f) >= 0) x.wordEls[i].classList.add('unsure'); }
    });
  }

  /* ---------- play, pause, replay: the words follow the audio's own clock, or the page clock (film, autoplay off) ---------- */
  function at(x) { return x.clock === 'audio' ? x.audio.currentTime : x.pos + (x.playing ? (performance.now() - x.t0) / 1000 : 0); }
  function play(x) {
    var m = x.m, v = voice(x);
    if (!v) return;
    if (x.ended) rewind(x);
    if (!m.started) m.started = nowLabel();
    x.playing = true; x.clock = 'page'; x.t0 = performance.now();
    if (!filming()) {
      if (x.src !== v.file) { x.audio.src = v.file; x.src = v.file; }
      try { x.audio.currentTime = x.pos; } catch (e) { /* not loaded yet: starts at 0 */ }
      x.clock = 'audio';
      var p = x.audio.play();
      if (p && p.catch) p.catch(function () { if (x.playing && x.clock === 'audio') { x.clock = 'page'; x.t0 = performance.now(); } });
    }
    tick(x);
    V.render.again();
  }
  function pause(x) {
    if (!x.playing) return;
    x.pos = at(x);
    stop(x);
    V.render.again();
  }
  function stop(x) {
    x.playing = false;
    try { x.audio.pause(); } catch (e) { /* not playing */ }
    if (x.raf) cancelAnimationFrame(x.raf);
    x.raf = null;
  }
  function rewind(x) {
    stop(x);
    x.pos = 0; x.ended = false; x.clock = 'page';
    (x.wordEls || []).forEach(function (s) { s.classList.remove('said', 'now'); });
    progress(x, 0);
  }
  function replay(x) { rewind(x); play(x); }
  function tick(x) {
    if (x.raf) cancelAnimationFrame(x.raf);
    function frame() {
      x.raf = null;
      if (!x.playing) return;
      if (!x.root.isConnected) { stop(x); return; }     // the page was left
      var v = voice(x), t = at(x);
      v.words.forEach(function (w, i) { var s = x.wordEls[i]; if (!s) return; s.classList.toggle('said', w.t0 <= t); s.classList.toggle('now', w.t0 <= t && t < w.t1); });
      progress(x, t / v.duration);
      if (t >= v.duration) { end(x); return; }
      x.raf = requestAnimationFrame(frame);
    }
    x.raf = requestAnimationFrame(frame);
  }
  function end(x) {
    if (x.ended) return;
    var m = x.m, v = voice(x);
    stop(x);
    x.ended = true; x.pos = v.duration;
    (x.wordEls || []).forEach(function (s) { s.classList.add('said'); s.classList.remove('now'); });
    progress(x, 1);
    // the hospital desk answers on the radio, in a second voice
    if (v.desk && !filming()) { var a2 = new Audio(v.desk.file); var p2 = a2.play(); if (p2 && p2.catch) p2.catch(function () { /* blocked */ }); }
    if (!m.form && !m.sentId) parse(x);
    V.render.again();
  }
  // The EMS simulator reads the call on this side: counts and word positions come back, never words.
  function parse(x) {
    var m = x.m, sel = m.sel;
    x.parsing = true; m.parseErr = null;
    H().post('/ems/parse', { call: sel.n, lang: sel.lang }).then(function (r) {
      x.parsing = false;
      if (m.sel !== sel) return;
      if (r.status === 200 && r.json && r.json.ok) {
        var k = r.json.counts;
        m.parsed = r.json;
        m.form = { cause: k.cause, red: k.red, yellow: k.yellow, green: k.green, total: r.json.total, eta_min: k.eta_min };
        m.unsure = unsureOf(r.json, voice(x).words);
        m.checked = {}; m.ticked = false;
      } else m.parseErr = H().reasonOf(r);
      V.render.again();
    });
  }

  /* ---------- 2. the counts: chips, the total check, «تحقق من هذا», the checkbox, the one primary button ---------- */
  function bump(x, k, d) {
    var m = x.m;
    if (!editable(m)) return;
    var n = m.form[k] + d;
    if (n < 0 || n > 60) return;
    m.form[k] = n;
    m.checked[k] = true;
    V.render.again();
  }
  function fields(x, c, st) {
    var m = x.m, f = m.form, can = editable(m), open = openUnsure(m);
    var notYet = m.sentId && m.mode !== 'update' ? c.T('em.why.sent') : (x.parsing ? c.T('em.review.reading') : c.T('em.why.play'));
    var note = '';
    if (m.mode === 'update' && m.sentId) note = c.T('em.update.note', { id: c.ltr(m.sentId) });
    else if (!f) note = x.parsing ? c.T('em.review.reading') : (m.parseErr ? c.T('ems.refused', { reason: m.parseErr }) : c.T('em.review.wait'));
    x.note.hidden = !note; txt(x.note, note);
    x.note.classList.toggle('em-note-err', !!(m.parseErr && !f));
    x.fields.classList.toggle('is-locked', !can);
    // the cause
    var cr = x.f.cause, causes = st ? st.causes : CAUSES;
    if (cr.key !== causes.join() + c.lang) {
      cr.key = causes.join() + c.lang;
      clear(cr.sel);
      var none = el('option', null, '—'); none.value = ''; cr.sel.append(none);
      causes.forEach(function (code) { var o = el('option', null, c.T('cause.' + code)); o.value = code; cr.sel.append(o); });
    }
    cr.sel.value = f && f.cause ? f.cause : '';
    cr.sel.disabled = !can;
    cr.sel.title = can ? '' : notYet;
    cr.sel.setAttribute('aria-label', c.T('em.f.cause'));
    cr.root.classList.toggle('is-unsure', can && open.indexOf('cause') >= 0);
    // the counts: «6 مصابين», «2 أحمر», «3 أصفر», «1 أخضر»
    COUNTS.concat(['total']).forEach(function (k) {
      var r = x.f[k];
      r.root.setAttribute('aria-label', c.T('em.f.' + k));
      txt(r.val, f ? (k === 'total' ? c.T('n.injured', { n: f.total }, f.total) : f[k] + ' ' + c.T('tri.' + k)) : (k === 'total' ? c.T('em.cc.total0') : '— ' + c.T('tri.' + k)));
      r.dec.setAttribute('aria-label', c.T('em.dec.' + k));
      r.inc.setAttribute('aria-label', c.T('em.inc.' + k));
      h.disable(r.dec, can ? (f[k] <= 0 ? c.T('em.why.min') : null) : notYet);
      h.disable(r.inc, can ? (f[k] >= 60 ? c.T('em.why.max') : null) : notYet);
      if (!r.dec.hasAttribute('aria-disabled')) r.dec.title = c.T('em.dec.' + k);
      if (!r.inc.hasAttribute('aria-disabled')) r.inc.title = c.T('em.inc.' + k);
      r.root.classList.toggle('is-unsure', can && open.indexOf(k) >= 0);
    });
    var chk = formCheck(f, open, c);
    x.sum.hidden = !f || chk.sum;
    txt(x.sum, f && !chk.sum ? chk.off : '');
    x.f.total.root.classList.toggle('is-off', !!f && !chk.sum);
    // the arrival time
    var er = x.f.eta_min, etas = st ? st.etas : ETAS.map(function (n) { return { min: n }; });
    var ek = etas.map(function (e) { return e.min; }).join() + c.lang;
    if (er.key !== ek) {
      er.key = ek;
      clear(er.sel);
      var no = el('option', null, '—'); no.value = ''; er.sel.append(no);
      etas.forEach(function (e) {
        var o = el('option', null, c.T('em.eta.in', { eta: e.label_ar ? c.L(e, 'label') : c.T('n.min', { n: e.min }, e.min) }));
        o.value = String(e.min);
        er.sel.append(o);
      });
    }
    er.sel.value = f && ETAS.indexOf(f.eta_min) >= 0 ? String(f.eta_min) : '';
    er.sel.disabled = !can;
    er.sel.title = can ? '' : notYet;
    er.sel.setAttribute('aria-label', c.T('em.f.eta_min'));
    er.root.classList.toggle('is-unsure', can && open.indexOf('eta_min') >= 0);
    // «تحقق من هذا»: the fields the parser was not sure of, until the person ticks the box or changes them
    var shown = can ? open : [];
    x.unsure.hidden = !shown.length;
    txt(x.unsure, shown.length ? c.T('em.unsure.line', { fields: shown.map(function (k) { return c.T('em.f.' + k); }).join(c.lang === 'en' ? ', ' : '، ') }) : '');
    return chk;
  }
  // v7: the summary line and the luggage tags, one per injured person, from the counts on the form.
  function v7counts(x, c, st) {
    var f = x.m.form;
    x.v7sum.hidden = !f;
    x.tags.hidden = !f;
    var key = f ? [f.red, f.yellow, f.green, f.total].join() + c.lang : '';
    if (x.tagsKey !== key) {
      x.tagsKey = key;
      clear(x.tags);
      if (f) {
        x.tags.setAttribute('aria-label', c.T('em.v7.tags'));
        COUNTS.forEach(function (k) {
          for (var i = 0; i < f[k]; i++) {
            var li = el('li', 'em-tg em-tg-' + k);
            var body = el('span', 'em-tgb', c.T('em.v7.tag.' + k));
            li.append(el('i', 'em-tgs'), body);
            x.tags.append(li);
          }
        });
      }
    }
    txt(x.v7sum, f ? c.T('em.v7.sum', { injured: c.T('n.injured', { n: f.total }, f.total), red: f.red, yellow: f.yellow, green: f.green }) : '');
    txt(x.priv, c.T('em.v7.privacy'));
    txt(x.fnoteT, c.T('em.v7.forecast'));
    txt(x.destT, st && st.hospital ? c.L(st.hospital, 'name') : c.T('em.hospital.demo'));
  }
  // «تأكد من الأعداد قبل الإرسال»: ticking it is the person's own check, so it also clears the doubtful words.
  function confirmCounts(x, on) {
    var m = x.m;
    if (!editable(m) || x.busy) { x.check.checked = !!m.ticked; return; }
    m.ticked = !!on;
    if (m.ticked) openUnsure(m).forEach(function (k) { m.checked[k] = true; });
    V.render.again();
  }
  function gate(x, c, st, chk) {
    var m = x.m, can = editable(m), show = !m.sentId || m.mode === 'update';
    x.gate.hidden = !show;
    txt(x.checkT, c.T('em.check'));
    x.check.checked = !!m.ticked;
    x.check.disabled = !can || x.busy;
    x.checkRow.classList.toggle('is-on', !!m.ticked);
    x.checkRow.classList.toggle('is-off', x.check.disabled);
    x.checkRow.title = x.check.disabled ? (x.parsing ? c.T('em.review.reading') : c.T('em.review.wait')) : '';
    x.updBack.hidden = m.mode !== 'update';
    h.label(x.updBack, c.T('em.back'));
    if (!x.busy) {
      h.label(x.send, m.mode === 'update' ? c.T('em.update.send') : c.T('ems.send'));
      var why = st && !st.accepting ? c.T('em.why.receiver') : (m.parseErr && !m.form ? c.T('ems.refused', { reason: m.parseErr }) : chk.why);
      if (x.parsing) why = c.T('em.review.reading');
      if (!why && !m.ticked) why = c.T('em.why.check');
      h.disable(x.send, show ? why : null);
    }
    x.err.hidden = !m.error; txt(x.err, m.error || '');
  }

  /* ---------- send (a new call, or the update of a sent one), update, cancel ---------- */
  function settle(x, then) {
    H().fetchState().then(function () { V.render.again(); if (then) then(); });
  }
  function focusOut(x) { var t = !x.ack.hidden ? x.ack : (!x.wait.hidden ? x.wait : (!x.gone.hidden ? x.gone : null)); if (t) t.focus(); }
  function submit(x) {
    var m = x.m, c = ctx(), st = emsView(H().state());
    if (x.busy || !m.form || !m.ticked) return;
    if (!formCheck(m.form, openUnsure(m), c).ok || (st && !st.accepting)) return;
    var f = m.form, body = { red: f.red, yellow: f.yellow, green: f.green, cause: f.cause, eta_min: f.eta_min };
    var url = '/prealert', upd = m.mode === 'update' && m.sentId;
    if (upd) { url = '/prealert/update'; body = { signal_id: m.sentId, red: f.red, yellow: f.yellow, green: f.green, cause: f.cause, eta_min: f.eta_min }; }
    x.busy = true; m.error = null;
    var done = h.busy(x.send, 'send');
    H().post(url, body).then(function (r) {
      x.busy = false; done();
      var j = r.json || {}, id = j.signal_id || (j.signal && j.signal.id) || null;
      if (r.status >= 200 && r.status < 300 && id) {
        m.from[id] = { n: m.sel.n, lang: m.sel.lang };
        m.sentId = id; m.seen = false; m.mode = 'sent'; m.acks = j.acks || null; m.acksFor = id; m.cancelAsk = false; m.ticked = false;
      } else m.error = c.T('ems.refused', { reason: H().reasonOf(r) });
      V.render.again();
      settle(x, function () { if (m.mode === 'sent') focusOut(x); });
    });
  }
  function startUpdate(x) {
    var m = x.m, st = emsView(H().state()), s = findSig(st, m.sentId);
    if (!s || statusOf(s) !== 'active') return;
    m.form = { cause: s.cause, red: s.counts.red, yellow: s.counts.yellow, green: s.counts.green, total: s.total, eta_min: s.eta_min };
    m.unsure = []; m.checked = {}; m.ticked = false; m.mode = 'update'; m.error = null; m.cancelAsk = false;
    V.render.again();
    x.f.red.inc.focus();
  }
  function doCancel(x) {
    var m = x.m, c = ctx();
    if (x.busy || !m.sentId) return;
    x.busy = true; m.error = null;
    var done = h.busy(x.askYes, 'send');
    H().post('/prealert/cancel', { signal_id: m.sentId }).then(function (r) {
      x.busy = false; done();
      if (r.status >= 200 && r.status < 300) m.cancelAsk = false;
      else m.error = c.T('ems.refused', { reason: H().reasonOf(r) });
      V.render.again();
      settle(x, function () { if (!m.cancelAsk) focusOut(x); });
    });
  }

  // Column 2 once the call is out: its id and status, then update, cancel or a new call.
  function after(x, c, s) {
    var m = x.m;
    x.after.hidden = !m.sentId || m.mode === 'update';
    if (x.after.hidden) return;
    clear(x.sentLine);
    var status = s ? statusOf(s) : 'active';
    if (s) {
      x.sentLine.append(h.ltr(s.id, 'mono'));
      x.sentLine.append(statusPill(s, c));
      if (s.replaces) x.sentLine.append(el('span', 'em-small', c.T('em.replaces', { id: c.ltr(s.replaces) })));
    }
    var live = !!s && status === 'active';
    h.label(x.upd, c.T('em.update')); h.label(x.can, c.T('em.cancel')); h.label(x.again, c.T('em.new'));
    x.upd.hidden = x.can.hidden = !live;
    h.disable(x.upd, x.busy ? c.T('busy.send') : null);
    h.disable(x.can, x.busy ? c.T('busy.send') : null);
    x.ask.hidden = !(m.cancelAsk && live);
    txt(x.askQ, c.T('em.cancel.q', { id: c.ltr(m.sentId) }));
    if (!x.busy) h.label(x.askYes, c.T('em.cancel.yes'));
    h.label(x.askNo, c.T('em.back'));
  }
  function statusPill(s, c) {
    var st = statusOf(s);
    if (st === 'cancelled') return el('span', 'pill pill-calm', c.T('em.status.cancelled'));
    if (st === 'replaced') return el('span', 'pill pill-calm', c.T('em.status.replaced', { id: c.ltr(s.replaced_by || '') }));
    return el('span', 'pill pill-info', c.T('em.status.active'));
  }

  /* ---------- 3. what arrives: one HL7 message per injured person, the hospital's ACK ---------- */
  function out(x, c, st, s) {
    var m = x.m, f = m.form;
    var sent = s && m.mode !== 'update' ? s : null;
    var counts = sent ? sent.counts : (f ? { red: f.red, yellow: f.yellow, green: f.green } : null);
    var total = sent ? sent.total : (f ? f.total : 0);
    var hosp = st && st.hospital ? c.L(st.hospital, 'name') : c.T('em.hospital.demo');
    txt(x.h3.t, c.T('em.c3'));
    txt(x.h3.sub, total > 0 ? c.T('em.c3.sub', { n: total, hospital: hosp }, total) : c.T('em.c3.sub0', { hospital: hosp }));
    var acks = sent && m.acks && m.acksFor === sent.id ? m.acks : null;
    var list = counts && total > 0 ? hl7Rows(counts, total, acks, sent ? sent.acks_aa : 0) : [];
    var key = JSON.stringify(list) + c.lang;
    if (x.rowsKey !== key) {
      x.rowsKey = key;
      clear(x.rows);
      if (!list.length) x.rows.append(el('li', 'em-hl7-none', c.T('em.hl7.none')));
      list.forEach(function (r, i) {
        var li = el('li', 'em-msg');
        if (r.id) li.title = r.id;
        li.append(el('span', 'em-msg-n', c.T('ems.row', { i: i + 1, total: total })), el('i', 'em-dot em-dot-' + (r.colour || 'none')),
          el('span', 'em-code' + (r.code === 'AA' ? ' is-aa' : r.code ? ' is-ar' : ''), r.code || c.T('em.code.wait')));
        x.rows.append(li);
      });
    }
    var status = sent ? statusOf(sent) : null, ack = sent ? ackAt(sent) : null;
    x.ack.hidden = !(sent && ack && status !== 'cancelled');
    if (!x.ack.hidden) {
      h.segs(x.ackT, c.R('em.ack', { time: hhmm(ack) }));
      var aa = acks ? acks.filter(function (a) { return a.code === 'AA'; }).length : sent.acks_aa;
      var ar = acks ? acks.filter(function (a) { return a.code !== 'AA'; }).length : 0;
      txt(x.ackS, ar ? c.T('em.arrived.ar', { aa: aa, ar: ar }) : c.T('em.arrived', { aa: aa }));
    }
    x.wait.hidden = !(sent && !ack && status === 'active');
    txt(x.wait, c.T('em.ack.wait'));
    x.gone.hidden = !(sent && status === 'cancelled');
    txt(x.gone, sent ? c.T('em.cancelled.line', { id: c.ltr(sent.id) }) : '');
  }

  // النداءات المرسلة → «حدّث»: open the sent call on نداء جديد, its counts ready to change.
  api.edit = function (id) {
    var st = emsView(H().state()), s = findSig(st, id);
    if (!s) return;
    var from = MEM.from[id];
    if (from && (!MEM.sel || MEM.sel.n !== from.n || MEM.sel.lang !== from.lang)) { MEM.sel = { n: from.n, lang: from.lang }; }
    MEM.sentId = id; MEM.seen = true; MEM.acks = null; MEM.acksFor = null; MEM.error = null; MEM.cancelAsk = false;
    MEM.form = { cause: s.cause, red: s.counts.red, yellow: s.counts.yellow, green: s.counts.green, total: s.total, eta_min: s.eta_min };
    MEM.unsure = []; MEM.checked = {}; MEM.ticked = false; MEM.parsed = null; MEM.parseErr = null;
    MEM.mode = statusOf(s) === 'active' ? 'update' : 'sent';
    H().nav('ems-new');
  };
})(this);
