'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const engine = require('../src/engine/engine.js');
const lock = require('./lock.json');
const { pick } = require('./scenarios.js');
const { CLOCK, SCRIPTED_CALL } = require('./scenarios.js');
const { startServer, http, tmpDir } = require('./helpers.js');

const FIELDS = ['p10', 'p50', 'plan', 'p90', 'mean'];
const CALL = { red: 2, yellow: 3, green: 1, cause: 'FIRE', eta_min: 30 };
const FEED = 'خط حكيم مقطوع، فلا يقبل تبيان تنبيهات جديدة حتى يعود.';
// The scripted list as the engine sees it: minutes from the clock (Thu 09:30) to each operation's end, and its ICU odds.
const M6 = engine.M6;
const OPS = [
  { n: 1, endMin: 1350 + 240, q: M6.qCardiac },   // Fri 08:00 + 4 h
  { n: 2, endMin: 1380 + 180, q: M6.qNeuro },     // Fri 08:30 + 3 h
  { n: 3, endMin: 1470 + 240, q: M6.qCardiac },   // Fri 10:00 + 4 h
  { n: 4, endMin: 1530 + 180, q: M6.qNeuro }      // Fri 11:00 + 3 h
];
const LIST = { total: 4, cancelled: null, ops: OPS };
const PRIOR = { a: M6.orCancelA, b: M6.orCancelB };

function run(signals, more, params) {
  const r = engine.forecast(params || {}, signals || [], engine.ledgerInit({}), CLOCK, undefined, more);
  delete r.ms;
  return r;
}

test('M6 config: m6.json keeps the five fields and passes the params.json rules', () => {
  const cfg = require('../config/m6.json');
  assert.deepEqual(Object.keys(cfg), ['orCancelA', 'orCancelB', 'qCardiac', 'qNeuro', 'networkFutures']);
  for (const [k, e] of Object.entries(cfg)) {
    assert.deepEqual(Object.keys(e).sort(), ['kind', 'label_ar', 'range', 'source_ar', 'value'], k);
    assert.ok(engine.KINDS.includes(e.kind), k);
    assert.ok(e.range[0] <= e.value && e.value <= e.range[1], k);
    for (const f of ['label_ar', 'source_ar']) assert.match(e[f], /[؀-ۿ]/, k + '.' + f);
    assert.ok(!(k in engine.PARAMS), k + ' must not be in params.json');
  }
  // the prior: Beta(0.93, 9.07), a mean of 9.3% (Jordan University Hospital, PMID 28835881), strength 10
  assert.equal(cfg.orCancelA.value, 0.93);
  assert.equal(cfg.orCancelB.value, 9.07);
  assert.match(cfg.orCancelA.source_ar, /PMID 28835881/);
  assert.equal(cfg.networkFutures.value, 600);
  assert.deepEqual(engine.M6, { orCancelA: 0.93, orCancelB: 9.07, qCardiac: cfg.qCardiac.value, qNeuro: cfg.qNeuro.value, networkFutures: 600 });
  // the same validator refuses a broken entry
  const bad = [
    { x: { value: 1, label_ar: 'س', source_ar: 'س', kind: 'given' } },
    { x: { value: 1, label_ar: 'س', source_ar: 'س', kind: 'guess', range: [0, 2] } },
    { x: { value: 3, label_ar: 'س', source_ar: 'س', kind: 'given', range: [0, 2] } },
    { x: { value: 1, label_ar: ' ', source_ar: 'س', kind: 'given', range: [0, 2] } },
    { x: { value: 1, label_ar: 'س', source_ar: 'س', kind: 'given', range: [0, 2], note: 'free text' } }
  ];
  for (const b of bad) assert.throws(() => engine.validateConfig(b, 'm6.json'), /m6\.json/);
});

test('M6 engine: no OR list gives exactly the milestone-5 forecast', () => {
  for (const signals of [[], [SCRIPTED_CALL]]) {
    const base = run(signals);
    assert.deepStrictEqual(run(signals, { orLists: [] }), base);
    assert.deepStrictEqual(run(signals, { orLists: [], orLedger: { a: 3, b: 1 } }), base);
    assert.deepStrictEqual(run(signals, undefined, { census: 14 }), base, 'census 14 is the default census');
    assert.ok(base.shifts.every((s) => !('orAdded' in s)));
  }
  const locked = (n) => lock.scenarios[n].shifts;
  assert.deepStrictEqual(pick(run([], { orLists: [] }).shifts, locked('before')), locked('before'));
  assert.deepStrictEqual(pick(run([SCRIPTED_CALL], { orLists: [] }).shifts, locked('after_call')), locked('after_call'));
});

test('M6 engine: an OR list only adds beds, at every shift and every quantile (common random numbers)', () => {
  for (const signals of [[], [SCRIPTED_CALL]]) {
    const before = run(signals);
    const after = run(signals, { orLists: [LIST], orLedger: PRIOR });
    let raised = false;
    after.shifts.forEach((s, i) => {
      FIELDS.forEach((f) => assert.ok(s[f] >= before.shifts[i][f], f + ' shift ' + i));
      if (s.plan > before.shifts[i].plan) raised = true;
      assert.ok(s.orAdded >= 0);
      // no operation has ended before Friday 11:30, so the shifts before it carry no OR patient
      if (s.offMin < 1560) assert.equal(s.orAdded, 0, 'shift ' + i);
    });
    assert.ok(raised, 'no plan was raised');
    // a second list never lowers anything either
    const two = run(signals, { orLists: [LIST, LIST], orLedger: PRIOR });
    two.shifts.forEach((s, i) => FIELDS.concat(['orAdded']).forEach((f) => assert.ok(s[f] >= after.shifts[i][f], f + ' shift ' + i)));
  }
});

test('M6 engine: a fully cancelled list adds nothing, and the baseline and call streams are untouched', () => {
  const none = run([SCRIPTED_CALL]);
  const cancelled = run([SCRIPTED_CALL], { orLists: [Object.assign({}, LIST, { cancelled: 4 })], orLedger: PRIOR });
  cancelled.shifts.forEach((s, i) => {
    assert.equal(s.orAdded, 0);
    const copy = Object.assign({}, s);
    delete copy.orAdded;
    assert.deepStrictEqual(copy, none.shifts[i], 'shift ' + i);
  });
  // ICU odds of 0 add nothing either
  const noIcu = run([], { orLists: [{ total: 4, cancelled: null, ops: OPS.map((o) => Object.assign({}, o, { q: 0 })) }] });
  noIcu.shifts.forEach((s, i) => assert.equal(s.plan, run([]).shifts[i].plan));
});

test('M6 engine: more cancellations never raise the forecast (reconcile sweep), and the draws are deterministic', () => {
  const steps = [];
  for (let k = 0; k <= 4; k++) steps.push(run([SCRIPTED_CALL], { orLists: [Object.assign({}, LIST, { cancelled: k })], orLedger: PRIOR }).shifts);
  for (let i = 1; i < steps.length; i++) {
    steps[i].forEach((s, j) => FIELDS.concat(['orAdded']).forEach((f) => assert.ok(s[f] <= steps[i - 1][j][f], 'k ' + i + ' shift ' + j + ' ' + f)));
  }
  const a = run([SCRIPTED_CALL], { orLists: [LIST], orLedger: PRIOR });
  assert.deepStrictEqual(run([SCRIPTED_CALL], { orLists: [LIST], orLedger: PRIOR }), a);
  // an operation that arrives late keeps the draws of the others: slot n always uses the same random numbers
  const partial = run([], { orLists: [{ total: 4, cancelled: null, ops: [OPS[0], OPS[2], OPS[3]] }], orLedger: PRIOR });
  const full = run([], { orLists: [LIST], orLedger: PRIOR });
  full.shifts.forEach((s, i) => assert.ok(s.orAdded >= partial.shifts[i].orAdded));
});

test('M6 engine: OR patients match the expected count (queue math for the OR stream)', () => {
  const r = run([], { orLists: [LIST], orLedger: PRIOR });
  const pc = M6.orCancelA / (M6.orCancelA + M6.orCancelB);
  const los = engine.PARAMS.meanLosDays * 1440;
  r.shifts.forEach((s, i) => {
    let expected = 0;
    for (const op of OPS) if (s.offMin >= op.endMin) expected += op.q * (1 - pc) * Math.exp(-(s.offMin - op.endMin) / los);
    assert.ok(Math.abs(s.orAdded - expected) <= 0.15, 'shift ' + i + ' orAdded ' + s.orAdded + ' expected ' + expected.toFixed(3));
  });
});

test('M6 engine: the OR ledger update', () => {
  const l0 = engine.orLedgerInit();
  assert.deepEqual(l0, { a: 0.93, b: 9.07, lists: 0, booked: 0, cancelled: 0 });
  const l1 = engine.orLedgerUpdate(l0, 1, 4);
  assert.deepEqual(l1, { a: 1.93, b: 12.07, lists: 1, booked: 4, cancelled: 1 });
  const l2 = engine.orLedgerUpdate(l1, 0, 4);
  assert.deepEqual(l2, { a: 1.93, b: 16.07, lists: 2, booked: 8, cancelled: 1 });
});

test('M6 API: the scripted OR list end to end (4 AA, or_lists, or_effect, labels, log)', async () => {
  const srv = await startServer();
  const p = srv.httpPort;
  try {
    await http(p, 'POST', '/reset', {});
    let s = (await http(p, 'GET', '/state')).json;
    assert.deepEqual(s.or_lists, []);
    assert.equal(s.forecast.or_effect, null);
    assert.ok(s.forecast.shifts.every((x) => x.or_added === 0));
    assert.ok(s.or_script.every((o) => o.type_en && o.start_label_en), 'English twins');
    assert.deepEqual(s.or_script.map((o) => ({ n: o.n, type: o.type, type_ar: o.type_ar, start_label_ar: o.start_label_ar, duration_min: o.duration_min })), [
      { n: 1, type: 'CARDIAC', type_ar: 'عملية قلب', start_label_ar: 'الجمعة 27/11 · 08:00', duration_min: 240 },
      { n: 2, type: 'NEURO', type_ar: 'عملية دماغ', start_label_ar: 'الجمعة 27/11 · 08:30', duration_min: 180 },
      { n: 3, type: 'CARDIAC', type_ar: 'عملية قلب', start_label_ar: 'الجمعة 27/11 · 10:00', duration_min: 240 },
      { n: 4, type: 'NEURO', type_ar: 'عملية دماغ', start_label_ar: 'الجمعة 27/11 · 11:00', duration_min: 180 }
    ]);
    assert.deepEqual(s.choices.or_types.map((t) => ({ code: t.code, label_ar: t.label_ar })), [{ code: 'CARDIAC', label_ar: 'عملية قلب' }, { code: 'NEURO', label_ar: 'عملية دماغ' }]);
    assert.deepEqual(s.choices.or_types.map((t) => t.label_en), ['Heart surgery', 'Brain surgery']);
    assert.deepEqual(s.or_ledger, { a: 0.93, b: 9.07, mean: 0.093, mean_pct: 9.3, lists: 0, booked: 0, cancelled: 0 });
    const keys = s.params.map((x) => x.key);
    assert.deepEqual(keys, Object.keys(require('../config/params.json')).concat(Object.keys(require('../config/m6.json'))));

    const r = await http(p, 'POST', '/orlist');
    assert.equal(r.status, 200, r.text);
    assert.equal(r.json.list_id, 'L001');
    assert.deepEqual(r.json.acks, ['L001-1', 'L001-2', 'L001-3', 'L001-4'].map((id) => ({ control_id: id, code: 'AA' })));

    s = (await http(p, 'GET', '/state')).json;
    assert.equal(s.or_lists.length, 1);
    const l = s.or_lists[0];
    assert.deepEqual([l.id, l.total, l.acks_aa, l.cancelled], ['L001', 4, 4, null]);
    assert.ok(l.ops[0].type_en && l.ops[0].start_label_en && l.ops[0].icu_at_label_en, 'English twins');
    assert.deepEqual(pick(l.ops[0], { n: 0, type: 0, type_ar: 0, start_key: 0, start_label_ar: 0, duration_min: 0, icu_at_label_ar: 0 }), {
      n: 1, type: 'CARDIAC', type_ar: 'عملية قلب', start_key: '27/11 08:00', start_label_ar: 'الجمعة 27/11 · 08:00',
      duration_min: 240, icu_at_label_ar: 'الجمعة 27/11 · 12:00'
    });
    assert.deepEqual(l.ops.map((o) => o.icu_at_label_ar), ['الجمعة 27/11 · 12:00', 'الجمعة 27/11 · 11:30', 'الجمعة 27/11 · 14:00', 'الجمعة 27/11 · 14:00']);
    // the server's forecast is the engine's, with the list as minutes from the clock
    const e = engine.forecast({}, [], engine.ledgerInit({}), CLOCK, {}, { orLists: [LIST], orLedger: PRIOR });
    s.forecast.shifts.forEach((x, i) => {
      assert.equal(x.p80, e.shifts[i].plan, 'p80 ' + i);
      assert.equal(x.or_added, e.shifts[i].orAdded, 'or_added ' + i);
    });
    const eff = s.forecast.or_effect;
    const pm = s.forecast.shifts.find((x) => x.shift_key === '27/11 15:00');
    assert.deepEqual(eff, { list_id: 'L001', shift_key: '27/11 15:00', label_ar: 'الجمعة 27/11 · 15:00', label_en: 'Friday 27/11 · 15:00', added_mean: pm.or_added });
    assert.ok(eff.added_mean > 0);
    // tonight is before any operation ends: unchanged
    const t = s.forecast.shifts.find((x) => x.is_tonight);
    assert.equal(t.p80, lock.scenarios.before.shifts[1].plan);
    assert.equal(t.or_added, 0);
    // HL7 rows and the log
    const rows = s.hl7_recent.filter((x) => x.kind === 'orlist');
    assert.equal(rows.length, 4);
    assert.ok(rows.every((x) => x.ack === 'AA' && x.counted && x.batch_id === 'L001' && x.triage === null && x.census_event === null && x.signal_id === null));
    assert.deepEqual(rows.map((x) => x.op_type).reverse(), ['CARDIAC', 'NEURO', 'CARDIAC', 'NEURO']);
    const log = (await http(p, 'GET', '/log')).json;
    const ev = log.filter((x) => x.event === 'orlist');
    assert.equal(ev.length, 1);
    assert.deepEqual([ev[0].list_id, ev[0].ops, ev[0].acks_aa, ev[0].acks_ar, ev[0].actor], ['L001', 4, 4, 0, 'unauthenticated (SIMULATION)']);
    assert.ok(log.some((x) => x.event === 'forecast' && x.reason === 'orlist'));

    // the next list is L002
    assert.equal((await http(p, 'POST', '/orlist', {})).json.list_id, 'L002');
  } finally { await srv.close(); }
});

test('M6 API: OR reconcile updates the ledger, persists across a restart, and /reset restores the prior', async () => {
  const dataDir = tmpDir();
  let srv = await startServer({ dataDir });
  try {
    const p = srv.httpPort;
    assert.equal((await http(p, 'POST', '/orlist', {})).status, 200);
    let r = await http(p, 'POST', '/orlist/reconcile', { list_id: 'L001', cancelled: 5 });
    assert.equal(r.status, 400);
    assert.equal(r.json.reason_ar, 'عدد العمليات الملغاة يجب أن يكون رقمًا صحيحًا من 0 إلى 4.');
    for (const bad of [-1, 1.5, '1', null]) assert.equal((await http(p, 'POST', '/orlist/reconcile', { list_id: 'L001', cancelled: bad })).status, 400);
    r = await http(p, 'POST', '/orlist/reconcile', { list_id: 'L404', cancelled: 1 });
    assert.equal(r.status, 404);
    assert.equal(r.json.reason_ar, 'لا توجد قائمة عمليات بهذا الرقم.');
    assert.equal((await http(p, 'POST', '/orlist/reconcile', { list_id: 7, cancelled: 1 })).status, 404);

    r = await http(p, 'POST', '/orlist/reconcile', { list_id: 'L001', cancelled: 1 });
    assert.equal(r.status, 200, r.text);
    assert.deepEqual(r.json.or_ledger, { a: 1.93, b: 12.07, mean: 0.1379, mean_pct: 13.8, lists: 1, booked: 4, cancelled: 1 });
    r = await http(p, 'POST', '/orlist/reconcile', { list_id: 'L001', cancelled: 1 });
    assert.equal(r.status, 409);
    assert.equal(r.json.reason_ar, 'سُجّل إلغاء هذه القائمة من قبل.');

    const s = (await http(p, 'GET', '/state')).json;
    assert.equal(s.or_lists[0].cancelled, 1);
    // the reconciled list now uses 1/4 instead of a draw
    const e = engine.forecast({}, [], engine.ledgerInit({}), CLOCK, {}, { orLists: [Object.assign({}, LIST, { cancelled: 1 })], orLedger: { a: 1.93, b: 12.07 } });
    s.forecast.shifts.forEach((x, i) => assert.equal(x.or_added, e.shifts[i].orAdded, 'shift ' + i));
    const log = (await http(p, 'GET', '/log')).json;
    const rec = log.find((x) => x.event === 'or_reconcile');
    assert.deepEqual([rec.list_id, rec.cancelled, rec.total, rec.or_ledger], ['L001', 1, 4, { a: 1.93, b: 12.07 }]);
  } finally { await srv.close(); }

  const disk = JSON.parse(fs.readFileSync(path.join(dataDir, 'or-ledger.json'), 'utf8'));
  assert.deepEqual(disk, { a: 1.93, b: 12.07, lists: 1, booked: 4, cancelled: 1 });
  assert.ok(!fs.existsSync(path.join(dataDir, 'or-ledger.json.tmp')));

  srv = await startServer({ dataDir });
  try {
    const p = srv.httpPort;
    let s = (await http(p, 'GET', '/state')).json;
    assert.deepEqual(s.or_ledger, { a: 1.93, b: 12.07, mean: 0.1379, mean_pct: 13.8, lists: 1, booked: 4, cancelled: 1 }, 'the ledger survives a restart');
    assert.deepEqual(s.or_lists, [], 'lists are not restored, like calls');
    assert.equal((await http(p, 'POST', '/orlist', {})).json.list_id, 'L002', 'numbering continues from the inbox');
    assert.deepEqual((await http(p, 'POST', '/reset', {})).json, { ok: true });
    s = (await http(p, 'GET', '/state')).json;
    assert.deepEqual(s.or_ledger, { a: 0.93, b: 9.07, mean: 0.093, mean_pct: 9.3, lists: 0, booked: 0, cancelled: 0 });
    assert.deepEqual(s.or_lists, []);
    assert.equal(s.forecast.or_effect, null);
    s.forecast.shifts.forEach((x, i) => assert.equal(x.p80, lock.scenarios.before.shifts[i].plan));
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dataDir, 'or-ledger.json'), 'utf8')), { a: 0.93, b: 9.07, lists: 0, booked: 0, cancelled: 0 });
    assert.equal((await http(p, 'POST', '/orlist', {})).json.list_id, 'L001', 'numbering starts again after /reset');
  } finally { await srv.close(); }
});

test('M6 API: /orlist takes no fields, and both OR endpoints refuse while the feed is cut', async () => {
  const srv = await startServer();
  const p = srv.httpPort;
  try {
    let r = await http(p, 'POST', '/orlist', { ops: 'Ahmad Test' });
    assert.equal(r.status, 400);
    assert.equal(r.json.reason_ar, 'الطلب فيه حقل غير معروف.');
    assert.ok(!r.text.includes('Ahmad'));
    r = await http(p, 'POST', '/orlist', '{"x": Ahmad');
    assert.equal(r.status, 400);
    assert.equal(r.json.reason_ar, 'الطلب غير مفهوم.');
    r = await http(p, 'POST', '/orlist/reconcile', { list_id: 'L001', cancelled: 1, note: 'Ahmad Test' });
    assert.equal(r.status, 400);
    assert.equal(r.json.reason_ar, 'الطلب فيه حقل غير معروف. الحقول المقبولة: list_id، cancelled.');
    r = await http(p, 'POST', '/orlist/reconcile', { list_id: 'L001' });
    assert.equal(r.status, 400);
    assert.equal(r.json.reason_ar, 'حقل ناقص في الطلب.');
    assert.equal((await http(p, 'GET', '/orlist')).status, 405);
    assert.equal((await http(p, 'POST', '/orlist', {})).status, 200);
    await http(p, 'POST', '/feed/disconnect', {});
    for (const [route, body] of [['/orlist', {}], ['/orlist/reconcile', { list_id: 'L001', cancelled: 1 }]]) {
      r = await http(p, 'POST', route, body);
      assert.equal(r.status, 503, route);
      assert.equal(r.json.reason_ar, FEED, route);
    }
    const s = (await http(p, 'GET', '/state')).json;
    assert.equal(s.forecast, null);
    assert.equal(s.or_lists.length, 1, 'the lists stay while the feed is cut');
    assert.equal(s.or_ledger.a, 0.93, 'the ledger did not move');
  } finally { await srv.close(); }
});
