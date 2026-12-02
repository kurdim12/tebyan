'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const engine = require('../src/engine/engine.js');
const network = require('../src/server/network.js');
const cfg = require('../config/network.json');
const { CLOCK, SCRIPTED_CALL, pick } = require('./scenarios.js');
const { startServer, http } = require('./helpers.js');

const CALL = { red: 2, yellow: 3, green: 1, cause: 'FIRE', eta_min: 30 };
const FEED = 'خط حكيم مقطوع، فلا يقبل تبيان تنبيهات جديدة حتى يعود.';
const FICTIONAL = 'مستشفى وهمي للعرض. كل أرقامه افتراض.';
const band = (free) => (free >= 2 ? 'room' : (free >= 0 ? 'tight' : 'short'));
const cellOf = (h, k) => h.cells.find((c) => c.key === k);

// What the suggestion rule says for a /state network, computed here independently of the server.
function expectedSuggestion(net) {
  const a = net.hospitals.find((h) => h.self);
  if (Math.min(cellOf(a, 'now').free, cellOf(a, 'h24').free) > 0) return null;
  const ok = net.hospitals.filter((h) => !h.self && cellOf(h, 'now').band === 'room' && cellOf(h, 'h24').band === 'room');
  ok.sort((x, y) => x.travel_min - y.travel_min || x.id.localeCompare(y.id));
  return ok.length ? ok[0].id : null;
}

test('M6 network: config/network.json is the six hospitals of the brief, validated at load', () => {
  assert.deepEqual(cfg.hospitals.map((h) => [h.id, h.name_ar, h.travel_min]), [
    ['A', 'مستشفى أ', 0], ['B', 'مستشفى ب', 3], ['C', 'مستشفى ج', 10], ['D', 'مستشفى د', 10], ['E', 'مستشفى هـ', 16], ['F', 'مستشفى و', 17]
  ]);
  const others = cfg.hospitals.filter((h) => !h.self);
  assert.deepEqual(others.map((h) => [h.capacity, h.ratio, h.rosterDay, h.rosterEve, h.rosterNight, h.census, h.admitsPerDay, h.meanLosDays]), [
    [12, 2, 5, 5, 5, 10, 3, 3.5], [24, 2, 11, 10, 10, 15, 4, 3.5], [10, 2, 4, 4, 4, 8, 2.5, 3], [16, 2, 8, 7, 7, 11, 3, 3.5], [8, 2, 4, 3, 3, 5, 1.5, 3]
  ]);
  others.forEach((h, i) => {
    assert.equal(h.seed, 20261126 + i + 1, h.id);
    assert.equal(h.kind, 'assumption');
    assert.equal(h.source_ar, FICTIONAL);
  });
  const self = cfg.hospitals[0];
  assert.deepEqual([self.self, self.note_ar], [true, 'هذه العناية']);
  // broken files are refused before the server starts
  const clone = () => JSON.parse(JSON.stringify(cfg));
  const breakers = [
    (c) => { c.hospitals[1].capacity = 500; },
    (c) => { c.hospitals[1].ratio = 1.5; },
    (c) => { delete c.hospitals[2].census; },
    (c) => { c.hospitals[2].note = 'free text'; },
    (c) => { c.hospitals[3].id = 'B'; },
    (c) => { c.hospitals[1].self = true; },
    (c) => { c.hospitals[4].kind = 'guess'; },
    (c) => { c.hospitals[5].name_ar = 'Hospital F'; },
    (c) => { c.hospitals[5].travel_min = 0; },
    (c) => { c.extra = 1; }
  ];
  for (const b of breakers) { const c = clone(); b(c); assert.throws(() => network.validateNetwork(c), /network\.json/); }
  assert.doesNotThrow(() => network.validateNetwork(clone()));
});

test('M6 network: the rule for suggestions (pure)', () => {
  const H = (id, travel, now, h24, self) => ({
    id, name_ar: 'مستشفى ' + id, self: !!self, travel_min: travel,
    cells: [{ key: 'now', free: now, band: band(now) }, { key: 'h24', free: h24, band: band(h24) }, { key: 'h48', free: 9, band: 'room' }, { key: 'h72', free: 9, band: 'room' }]
  });
  // enough room here: no suggestion
  assert.equal(network.suggest([H('A', 0, 4, 1, true), H('B', 10, 5, 5)]), null);
  // none qualifies: B is tight now, C is tight after 24 h
  assert.equal(network.suggest([H('A', 0, 4, 0, true), H('B', 5, 1, 5), H('C', 9, 5, 1)]), null);
  // nearest room-at-both wins; ties go to the id order
  let s = network.suggest([H('A', 0, 4, 0, true), H('E', 30, 9, 9), H('D', 20, 3, 2), H('C', 20, 2, 2), H('B', 5, 1, 9)]);
  assert.deepEqual([s.from, s.to, s.count, s.travel_min, s.horizon], ['A', 'C', 1, 20, 'h24']);
  assert.equal(s.reason_ar, 'لا سرير فارغًا مع ممرض في هذه العناية بعد 24 ساعة (0)، ولدى مستشفى C مكان الآن (2) وبعد 24 ساعة (2)، ويبعد 20 دقيقة.');
  // short now: the worse of the two horizons is named, with its number
  s = network.suggest([H('A', 0, -1, 0, true), H('B', 7, 4, 4)]);
  assert.equal(s.horizon, 'now');
  assert.equal(s.reason_ar, 'ينقص هذه العناية سرير واحد مع ممرض الآن (-1)، ولدى مستشفى B مكان الآن (4) وبعد 24 ساعة (4)، ويبعد 7 دقائق.');
  s = network.suggest([H('A', 0, 0, -3, true), H('B', 1, 4, 4)]);
  assert.equal(s.horizon, 'h24');
  assert.equal(s.reason_ar, 'ينقص هذه العناية 3 أسرّة مع ممرض بعد 24 ساعة (-3)، ولدى مستشفى B مكان الآن (4) وبعد 24 ساعة (4)، ويبعد دقيقة واحدة.');
  assert.equal(network.bandOf(2), 'room');
  assert.equal(network.bandOf(1), 'tight');
  assert.equal(network.bandOf(0), 'tight');
  assert.equal(network.bandOf(-1), 'short');
});

test('M6 network: six hospitals, four horizons, bands, A equal to the main forecast, B–F equal to the engine', async () => {
  const srv = await startServer();
  const p = srv.httpPort;
  try {
    await http(p, 'POST', '/reset', {});
    for (const step of ['reset', 'call']) {
      if (step === 'call') assert.equal((await http(p, 'POST', '/prealert', CALL)).status, 200);
      const s = (await http(p, 'GET', '/state')).json;
      const net = s.network;
      assert.equal(net.futures, 600);
      assert.equal(typeof net.ms, 'number');
      assert.equal(net.note_ar, 'توجيه الإسعاف إلى المستشفى المناسب قبل أن يغادر موقع الحادث هدف يحتاج الدفاع المدني، ولم يُبنَ.');
      assert.deepEqual(net.bands, [
        { key: 'room', label_ar: 'متسع', rule_ar: 'سريران فارغان أو أكثر', label_en: 'Room', rule_en: 'two free beds or more' },
        { key: 'tight', label_ar: 'ضيق', rule_ar: 'صفر أو سرير واحد', label_en: 'Tight', rule_en: 'zero or one free bed' },
        { key: 'short', label_ar: 'عجز', rule_ar: 'أقل من صفر', label_en: 'Short', rule_en: 'below zero' }
      ]);
      assert.deepEqual(net.horizons, [
        { key: 'now', label_ar: 'الآن', label_en: 'Now', shift_key: null, shift_label_ar: null, shift_label_en: null },
        { key: 'h24', label_ar: 'بعد 24 ساعة', label_en: 'In 24 hours', shift_key: '27/11 07:00', shift_label_ar: 'الجمعة 27/11 · 07:00', shift_label_en: 'Friday 27/11 · 07:00' },
        { key: 'h48', label_ar: 'بعد 48 ساعة', label_en: 'In 48 hours', shift_key: '28/11 07:00', shift_label_ar: 'السبت 28/11 · 07:00', shift_label_en: 'Saturday 28/11 · 07:00' },
        { key: 'h72', label_ar: 'بعد 72 ساعة', label_en: 'In 72 hours', shift_key: '29/11 07:00', shift_label_ar: 'الأحد 29/11 · 07:00', shift_label_en: 'Sunday 29/11 · 07:00' }
      ]);
      assert.deepEqual(net.hospitals.map((h) => h.id), ['A', 'B', 'C', 'D', 'E', 'F']);
      for (const h of net.hospitals) {
        assert.deepEqual(h.cells.map((c) => c.key), ['now', 'h24', 'h48', 'h72'], h.id);
        for (const c of h.cells) {
          assert.equal(c.free, c.staffed_beds - Math.ceil(c.p80 - 1e-9), h.id + ' ' + c.key);
          assert.equal(c.band, band(c.free), h.id + ' ' + c.key);
        }
        assert.deepEqual(h.assumptions.map((x) => x.key), ['travel_min', 'capacity', 'ratio', 'rosterDay', 'rosterEve', 'rosterNight', 'census', 'admitsPerDay', 'meanLosDays', 'seed']);
        h.assumptions.forEach((x) => assert.match(x.label_ar, /[؀-ۿ]/));
      }
      // A: this ICU, the main forecast
      const a = net.hospitals[0];
      assert.deepEqual([a.self, a.name_ar, a.note_ar, a.travel_min, a.capacity, a.census_now], [true, 'مستشفى أ', 'هذه العناية', 0, 20, s.census.now]);
      const fNow = 18 - s.census.now;
      assert.deepEqual(cellOf(a, 'now'), { key: 'now', free: fNow, band: band(fNow), p80: s.census.now, staffed_beds: 18, free_p10: fNow, free_p50: fNow, free_p80: fNow, p_no_free: fNow <= 0 ? 100 : 0 });
      for (const hz of net.horizons.slice(1)) {
        const sh = s.forecast.shifts.find((x) => x.shift_key === hz.shift_key);
        const c = cellOf(a, hz.key);
        assert.deepEqual([c.p80, c.staffed_beds], [sh.p80, sh.staffed_beds], step + ' A ' + hz.key);
      }
      // B–F: the same engine with their own numbers, 600 futures and their own seed
      for (const h of net.hospitals.slice(1)) {
        const c = cfg.hospitals.find((x) => x.id === h.id);
        assert.deepEqual([h.self, h.note_ar, h.kind, h.source_ar, h.capacity, h.census_now, h.travel_min], [false, null, 'assumption', FICTIONAL, c.capacity, c.census, c.travel_min]);
        const r = engine.forecast({
          capacity: c.capacity, ratio: c.ratio, rosterDay: c.rosterDay, rosterEve: c.rosterEve, rosterNight: c.rosterNight,
          census: c.census, admitsPerDay: c.admitsPerDay, meanLosDays: c.meanLosDays, futures: 600, seed: c.seed
        }, [], null, CLOCK, null);
        assert.equal(r.futures, 600);
        net.horizons.slice(1).forEach((hz) => {
          const sh = r.shifts.find((x) => x.dmy + ' ' + x.start === hz.shift_key);
          assert.deepEqual([cellOf(h, hz.key).p80, cellOf(h, hz.key).staffed_beds], [sh.plan, sh.staffedBeds], h.id + ' ' + hz.key);
        });
        assert.equal(cellOf(h, 'now').staffed_beds, Math.min(c.capacity, c.rosterDay * c.ratio), h.id + ' now uses the 07:00 roster');
        // the other hospitals never see this ICU's signals
        assert.deepEqual(h.assumptions.find((x) => x.key === 'census').value, c.census);
      }
      // the suggestion follows the rule
      const want = expectedSuggestion(net);
      assert.equal(net.suggestion ? net.suggestion.to : null, want, step);
      if (step === 'reset') assert.equal(net.suggestion, null);
      if (step === 'call') {
        // the scripted call leaves no free staffed bed here at 07:00 tomorrow; hospital C is the nearest with room
        assert.equal(net.suggestion.to_name_en, 'Hospital ' + net.suggestion.to);
        assert.ok(/^This ICU /.test(net.suggestion.reason_en), net.suggestion.reason_en);
        assert.deepEqual(pick(net.suggestion, { id: 0, from: 0, to: 0, to_name_ar: 0, count: 0, travel_min: 0, horizon: 0, reason_ar: 0 }), {
          id: 'T001', from: 'A', to: 'C', to_name_ar: 'مستشفى ج', count: 1, travel_min: 10, horizon: 'h24',
          reason_ar: 'لا سرير فارغًا مع ممرض في هذه العناية بعد 24 ساعة (0)، ولدى مستشفى ج مكان الآن (7) وبعد 24 ساعة (5)، ويبعد 10 دقائق.'
        });
      }
    }
    // the same suggestion keeps its id across recomputes that do not change it
    assert.equal((await http(p, 'POST', '/orlist', {})).status, 200);
    const s2 = (await http(p, 'GET', '/state')).json;
    assert.equal(s2.network.suggestion.id, 'T001');
  } finally { await srv.close(); }
});

test('M6 network: approving plans the move; the counts move at «غادر», everything recomputes, and it is logged', async () => {
  const srv = await startServer();
  const p = srv.httpPort;
  try {
    await http(p, 'POST', '/reset', {});
    await http(p, 'POST', '/prealert', CALL);
    let s = (await http(p, 'GET', '/state')).json;
    const sug = s.network.suggestion;
    assert.ok(sug, 'a suggestion after the call');
    const before = s.network.hospitals.find((h) => h.id === sug.to).census_now;
    assert.deepEqual(s.transfers, []);
    let r = await http(p, 'POST', '/transfers/decide', { transfer_id: 'T999', decision: 'approve' });
    assert.equal(r.status, 404);
    assert.equal(r.json.reason_ar, 'لا يوجد اقتراح نقل بهذا الرقم.');
    r = await http(p, 'POST', '/transfers/decide', { transfer_id: sug.id, decision: 'maybe' });
    assert.equal(r.status, 400);
    assert.equal(r.json.reason_ar, 'القرار يجب أن يكون موافقة أو رفضًا.');
    r = await http(p, 'POST', '/transfers/decide', { transfer_id: sug.id, decision: 'approve' });
    assert.equal(r.status, 200, r.text);
    assert.deepEqual([r.json.transfer.id, r.json.transfer.to, r.json.transfer.to_name_ar, r.json.transfer.count, r.json.transfer.status],
      [sug.id, sug.to, sug.to_name_ar, 1, 'approved']);
    assert.equal(typeof r.json.transfer.decided_at, 'string');
    // fix plan §5: approval is not execution. The transfer waits for the receiving hospital; nothing moves yet
    // (planned_out, «مشروط بالتنفيذ»), and no second suggestion is offered while it is under way.
    assert.equal(r.json.transfer.stage, 'awaiting_receiver');
    assert.deepEqual(r.json.transfer.next, ['accepted', 'cancelled']);
    s = (await http(p, 'GET', '/state')).json;
    assert.deepEqual(s.census, { base: 14, admitted: 0, discharged: 0, transferred_out: 0, now: 14, planned_out: 1 });
    assert.equal(s.network.hospitals.find((h) => h.id === sug.to).census_now, before);
    assert.equal(s.network.suggestion, null);
    assert.equal((await http(p, 'POST', '/transfers/advance', { transfer_id: sug.id, to: 'departed' })).status, 409, 'stages are not skipped');
    for (const to of ['accepted', 'awaiting_transport', 'departed']) {
      r = await http(p, 'POST', '/transfers/advance', { transfer_id: sug.id, to });
      assert.equal(r.status, 200, to + ' ' + r.text);
      assert.equal(r.json.transfer.stage, to);
    }
    s = (await http(p, 'GET', '/state')).json;
    assert.deepEqual(s.census, { base: 14, admitted: 0, discharged: 0, transferred_out: 1, now: 13, planned_out: 0 });
    assert.deepEqual(s.transfers[0].history.map((h) => h.stage), ['proposed', 'awaiting_receiver', 'accepted', 'awaiting_transport', 'departed']);
    assert.equal(s.network.hospitals.find((h) => h.id === sug.to).census_now, before + 1);
    assert.equal(s.network.hospitals[0].census_now, 13);
    assert.deepEqual(s.transfers.map((t) => [t.id, t.to, t.status]), [[sug.id, sug.to, 'approved']]);
    // everything recomputed: this ICU from 13 patients, the target from one more
    const e = engine.forecast({ census: 13 }, [SCRIPTED_CALL], engine.ledgerInit({}), CLOCK);
    s.forecast.shifts.forEach((x, i) => assert.equal(x.p80, e.shifts[i].plan, 'shift ' + i));
    const c = cfg.hospitals.find((x) => x.id === sug.to);
    const ce = engine.forecast({ capacity: c.capacity, ratio: c.ratio, rosterDay: c.rosterDay, rosterEve: c.rosterEve, rosterNight: c.rosterNight,
      census: c.census + 1, admitsPerDay: c.admitsPerDay, meanLosDays: c.meanLosDays, futures: 600, seed: c.seed }, [], null, CLOCK, null);
    const target = s.network.hospitals.find((h) => h.id === sug.to);
    assert.equal(cellOf(target, 'h24').p80, ce.shifts.find((x) => x.dmy + ' ' + x.start === '27/11 07:00').plan);
    assert.equal(s.network.suggestion ? s.network.suggestion.to : null, expectedSuggestion(s.network));
    assert.ok(s.log_recent.some((x) => x.event === 'forecast' && x.reason === 'transfer'));
    const log = (await http(p, 'GET', '/log')).json;
    const ev = log.find((x) => x.event === 'transfer');
    assert.deepEqual([ev.transfer_id, ev.to, ev.count, ev.decision, ev.actor], [sug.id, sug.to, 1, 'approve', 'unauthenticated (SIMULATION)']);
    // the same id cannot be decided twice
    r = await http(p, 'POST', '/transfers/decide', { transfer_id: sug.id, decision: 'approve' });
    assert.equal(r.status, 404);
    // /reset clears transfers and puts every census back
    await http(p, 'POST', '/reset', {});
    s = (await http(p, 'GET', '/state')).json;
    assert.deepEqual(s.transfers, []);
    assert.equal(s.census.now, 14);
    assert.equal(s.network.hospitals.find((h) => h.id === sug.to).census_now, before);
    assert.equal(s.network.suggestion, null);
  } finally { await srv.close(); }
});

test('M6 network: a decline is logged and suppresses the suggestion until an input changes', async () => {
  const srv = await startServer();
  const p = srv.httpPort;
  try {
    await http(p, 'POST', '/reset', {});
    await http(p, 'POST', '/prealert', CALL);
    let s = (await http(p, 'GET', '/state')).json;
    const id = s.network.suggestion.id;
    let r = await http(p, 'POST', '/transfers/decide', { transfer_id: id, decision: 'decline' });
    assert.equal(r.status, 200);
    assert.equal(r.json.transfer.status, 'declined');
    s = (await http(p, 'GET', '/state')).json;
    assert.equal(s.network.suggestion, null);
    assert.deepEqual(s.census, { base: 14, admitted: 0, discharged: 0, transferred_out: 0, now: 14, planned_out: 0 }, 'a decline moves nobody');
    assert.equal(s.network.hospitals.find((h) => h.id === 'C').census_now, 15);
    assert.deepEqual(s.transfers.map((t) => [t.id, t.status]), [[id, 'declined']]);
    const log = (await http(p, 'GET', '/log')).json;
    assert.ok(log.some((x) => x.event === 'transfer' && x.transfer_id === id && x.decision === 'decline' && x.count === 1));
    // a recompute with the same inputs (cut and reconnect) brings no new suggestion
    await http(p, 'POST', '/feed/disconnect', {});
    s = (await http(p, 'GET', '/state')).json;
    assert.equal(s.network, null, 'no network while the feed is cut');
    assert.equal(s.transfers.length, 1, 'transfers are kept while the feed is cut');
    await http(p, 'POST', '/feed/reconnect', {});
    s = (await http(p, 'GET', '/state')).json;
    assert.ok(s.network);
    assert.equal(s.network.suggestion, null, 'still suppressed: nothing changed');
    // a new input (one more admission) lifts the suppression, with a new id
    assert.equal((await http(p, 'POST', '/census', { admit: 1, discharge: 0 })).status, 200);
    s = (await http(p, 'GET', '/state')).json;
    assert.ok(s.network.suggestion, 'a new input brings the suggestion back');
    assert.notEqual(s.network.suggestion.id, id);
    assert.equal(s.network.suggestion.to, expectedSuggestion(s.network));
  } finally { await srv.close(); }
});

test('M6 network: while the feed is cut, network is null and every new entry endpoint gives 503', async () => {
  const srv = await startServer();
  const p = srv.httpPort;
  try {
    await http(p, 'POST', '/reset', {});
    await http(p, 'POST', '/prealert', CALL);
    await http(p, 'POST', '/orlist', {});
    const before = (await http(p, 'GET', '/state')).json;
    const id = before.network.suggestion.id;
    await http(p, 'POST', '/feed/disconnect', {});
    const cut = (await http(p, 'GET', '/state')).json;
    assert.equal(cut.network, null);
    assert.equal(cut.forecast, null);
    for (const [route, body] of [
      ['/census', { admit: 1, discharge: 0 }], ['/orlist', {}], ['/orlist/reconcile', { list_id: 'L001', cancelled: 1 }],
      ['/transfers/decide', { transfer_id: id, decision: 'approve' }],
      ['/census', { note: 'Ahmad' }], ['/transfers/decide', {}]
    ]) {
      const r = await http(p, 'POST', route, body);
      assert.equal(r.status, 503, route);
      assert.equal(r.json.reason_ar, FEED, route);
    }
    await http(p, 'POST', '/feed/reconnect', {});
    const back = (await http(p, 'GET', '/state')).json;
    assert.deepEqual(back.network.hospitals, before.network.hospitals);
    assert.equal(back.network.suggestion.id, id, 'the pending suggestion keeps its id');
    assert.deepEqual(back.transfers, []);
  } finally { await srv.close(); }
});

test('M6 API: unknown and missing fields get 400 on every new endpoint, and nothing typed is echoed', async () => {
  const srv = await startServer();
  const p = srv.httpPort;
  try {
    const cases = [
      ['/census', { admit: 1, discharge: 0, note: 'Ahmad Test' }, 'الطلب فيه حقل غير معروف. الحقول المقبولة: admit، discharge.'],
      ['/orlist', { list: 'Ahmad Test' }, 'الطلب فيه حقل غير معروف.'],
      ['/orlist/reconcile', { list_id: 'L001', cancelled: 0, name: 'Ahmad Test' }, 'الطلب فيه حقل غير معروف. الحقول المقبولة: list_id، cancelled.'],
      ['/transfers/decide', { transfer_id: 'T001', decision: 'approve', reason: 'Ahmad Test' }, 'الطلب فيه حقل غير معروف. الحقول المقبولة: transfer_id، decision.'],
      ['/transfers/decide', { decision: 'approve' }, 'حقل ناقص في الطلب.'],
      ['/transfers/decide', '{"transfer_id": Ahmad', 'الطلب غير مفهوم.'],
      ['/census', 'x'.repeat(5000), 'الطلب غير مفهوم.']
    ];
    for (const [route, body, reason] of cases) {
      const r = await http(p, 'POST', route, body);
      assert.equal(r.status, 400, route);
      assert.equal(r.json.reason_ar, reason, route);
      assert.ok(!r.text.includes('Ahmad'), route);
    }
    const r = await http(p, 'POST', '/transfers/decide', { transfer_id: 'Ahmad', decision: 'approve' });
    assert.equal(r.status, 404);
    assert.ok(!r.text.includes('Ahmad'));
    for (const path of ['/state', '/log']) assert.ok(!(await http(p, 'GET', path)).text.includes('Ahmad'), path);
  } finally { await srv.close(); }
});

test('M6 speed: 20 recomputes with the call, the OR list and a census update (network included), p95 under 200 ms', async (t) => {
  const srv = await startServer();
  try {
    const p = srv.httpPort;
    assert.equal((await http(p, 'POST', '/prealert', CALL)).status, 200);
    assert.equal((await http(p, 'POST', '/orlist', {})).status, 200);
    assert.equal((await http(p, 'POST', '/census', { admit: 1, discharge: 2 })).status, 200);
    const times = [];
    for (let i = 0; i < 20; i++) {
      const t0 = process.hrtime.bigint();
      srv.state.recompute('speed');
      times.push(Number(process.hrtime.bigint() - t0) / 1e6);
    }
    const sorted = times.slice().sort((a, b) => a - b);
    const p50 = sorted[Math.ceil(0.5 * sorted.length) - 1];
    const p95 = sorted[Math.ceil(0.95 * sorted.length) - 1];
    const line = 'M6 speed: 20 recomputes with call + OR list + census, 6-hospital network: p50 ' + p50.toFixed(1) + ' ms, p95 ' + p95.toFixed(1) + ' ms';
    t.diagnostic(line);
    console.log(line);
    assert.ok(p95 < 200, 'p95 ' + p95 + ' ms');
  } finally { await srv.close(); }
});
