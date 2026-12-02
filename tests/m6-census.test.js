'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const engine = require('../src/engine/engine.js');
const mllp = require('../src/hl7/mllp.js');
const message = require('../src/hl7/message.js');
const lock = require('./lock.json');
const { CLOCK, SCRIPTED_CALL } = require('./scenarios.js');
const { startServer, http, tmpDir } = require('./helpers.js');

const CALL = { red: 2, yellow: 3, green: 1, cause: 'FIRE', eta_min: 30 };
const FEED = 'خط حكيم مقطوع، فلا يقبل تبيان تنبيهات جديدة حتى يعود.';
const TOO_MANY = 'لا يمكن إخراج مرضى أكثر من الموجودين في العناية.';

function matchLock(shifts, locked, label) {
  locked.shifts.forEach((l, i) => {
    const s = shifts[i];
    assert.deepEqual(
      [s.p10, s.p50, s.p80, s.p90, s.roster, s.staffed_beds, s.nurses_needed, s.gap, s.over_capacity],
      [l.p10, l.p50, l.plan, l.p90, l.roster, l.staffedBeds, l.nurses, l.gap, l.overCapacity], label + ' shift ' + i);
  });
}

test('M6 census: an update changes census.now and recomputes; /reset restores 14 and the locked numbers', async () => {
  const srv = await startServer();
  const p = srv.httpPort;
  const state = async () => (await http(p, 'GET', '/state')).json;
  try {
    await http(p, 'POST', '/reset', {});
    let s = await state();
    assert.deepEqual(s.census, { base: 14, admitted: 0, discharged: 0, transferred_out: 0, now: 14, planned_out: 0 });
    assert.deepEqual(s.census_updates, []);
    matchLock(s.forecast.shifts, lock.scenarios.before, 'reset');

    const r = await http(p, 'POST', '/census', { admit: 2, discharge: 0 });
    assert.equal(r.status, 200, r.text);
    assert.deepEqual(r.json, { batch_id: 'C001', acks: [{ control_id: 'C001-1', code: 'AA' }, { control_id: 'C001-2', code: 'AA' }] });
    s = await state();
    assert.deepEqual(s.census, { base: 14, admitted: 2, discharged: 0, transferred_out: 0, now: 16, planned_out: 0 });
    assert.equal(s.census_updates.length, 1);
    const u = s.census_updates[0];
    assert.deepEqual([u.id, u.admitted, u.discharged, u.total, u.acks_aa], ['C001', 2, 0, 2, 2]);
    assert.equal(typeof u.received_at, 'string');
    // the forecast is the engine's with census 16, and it moved up from the locked baseline
    const e = engine.forecast({ census: 16 }, [], engine.ledgerInit({}), CLOCK);
    s.forecast.shifts.forEach((x, i) => {
      assert.equal(x.p80, e.shifts[i].plan, 'shift ' + i);
      assert.ok(x.p80 >= lock.scenarios.before.shifts[i].plan, 'shift ' + i);
    });
    assert.ok(s.forecast.shifts[0].p80 > lock.scenarios.before.shifts[0].plan, 'the first shift rose');
    assert.ok(s.forecast.previous, 'previous holds the forecast from before the update');
    assert.equal(s.forecast.previous.shifts[0].p80, lock.scenarios.before.shifts[0].plan);
    // rows and log
    const rows = s.hl7_recent.filter((x) => x.kind === 'census');
    assert.equal(rows.length, 2);
    assert.ok(rows.every((x) => x.type === 'ADT^A01^ADT_A01' && x.census_event === 'ADMIT' && x.batch_id === 'C001' && x.triage === null && x.op_type === null && x.ack === 'AA'));
    const log = (await http(p, 'GET', '/log')).json;
    const ev = log.find((x) => x.event === 'census');
    assert.deepEqual([ev.batch_id, ev.admitted, ev.discharged, ev.acks_aa, ev.acks_ar], ['C001', 2, 0, 2, 0]);
    assert.ok(log.some((x) => x.event === 'forecast' && x.reason === 'census' && x.census_now === 16));

    // a discharge batch: admissions first, then discharges, one message each
    assert.equal((await http(p, 'POST', '/census', { admit: 1, discharge: 3 })).json.batch_id, 'C002');
    s = await state();
    assert.equal(s.census.now, 14);
    assert.deepEqual(s.hl7_recent.slice(0, 4).map((x) => x.census_event).reverse(), ['ADMIT', 'DISCHARGE', 'DISCHARGE', 'DISCHARGE']);
    assert.deepEqual(s.hl7_recent.slice(0, 4).map((x) => x.type).reverse(), ['ADT^A01^ADT_A01', 'ADT^A03^ADT_A03', 'ADT^A03^ADT_A03', 'ADT^A03^ADT_A03']);

    // /reset: census back to 14, updates cleared, and the scripted call still matches the lock
    await http(p, 'POST', '/census', { admit: 0, discharge: 5 });
    assert.deepEqual((await http(p, 'POST', '/reset', {})).json, { ok: true });
    s = await state();
    assert.deepEqual(s.census, { base: 14, admitted: 0, discharged: 0, transferred_out: 0, now: 14, planned_out: 0 });
    assert.deepEqual(s.census_updates, []);
    matchLock(s.forecast.shifts, lock.scenarios.before, 'after reset');
    assert.equal((await http(p, 'POST', '/prealert', CALL)).status, 200);
    s = await state();
    matchLock(s.forecast.shifts, lock.scenarios.after_call, 'call after reset');
    const t = s.forecast.shifts.find((x) => x.is_tonight);
    assert.deepEqual([t.nurses_needed, t.roster], [9, 8]);
    // batch numbering starts again after /reset
    assert.equal((await http(p, 'POST', '/census', { admit: 1, discharge: 0 })).json.batch_id, 'C001');
  } finally { await srv.close(); }
});

test('M6 census: discharging more patients than are present gives 400 and sends nothing', async () => {
  const srv = await startServer();
  const p = srv.httpPort;
  try {
    let r = await http(p, 'POST', '/census', { admit: 0, discharge: 15 });
    assert.equal(r.status, 400);
    assert.equal(r.json.reason_ar, TOO_MANY);
    r = await http(p, 'POST', '/census', { admit: 2, discharge: 17 });
    assert.equal(r.status, 400);
    assert.equal(r.json.reason_ar, TOO_MANY);
    let s = (await http(p, 'GET', '/state')).json;
    assert.deepEqual(s.hl7_recent, [], 'nothing was sent');
    assert.equal(s.census.now, 14);
    // exactly everyone is allowed, and then nobody is left to discharge
    r = await http(p, 'POST', '/census', { admit: 1, discharge: 15 });
    assert.equal(r.status, 200, r.text);
    s = (await http(p, 'GET', '/state')).json;
    assert.equal(s.census.now, 0);
    r = await http(p, 'POST', '/census', { admit: 0, discharge: 1 });
    assert.equal(r.status, 400);
    assert.equal(r.json.reason_ar, TOO_MANY);
    // a discharge sent straight over MLLP (not through the API) is refused by the state with AR
    const raw = message.adt({ at: new Date(), controlId: 'C900-1', batchId: 'C900', index: 1, total: 1, event: 'DISCHARGE' });
    const [ack] = await mllp.request([raw], { port: srv.mllpPort });
    assert.equal(message.parseAck(ack).code, 'AR');
    assert.equal(message.parseAck(ack).reason, TOO_MANY);
    s = (await http(p, 'GET', '/state')).json;
    assert.equal(s.census.now, 0);
    assert.equal(s.hl7_recent[0].ack, 'AR');
    assert.equal(s.hl7_recent[0].reason_ar, TOO_MANY);
    assert.ok(!s.census_updates.some((b) => b.id === 'C900'));
    const log = (await http(p, 'GET', '/log')).json;
    assert.ok(log.some((x) => x.event === 'hl7' && x.reason_code === 'CENSUS_NEGATIVE'));
  } finally { await srv.close(); }
});

test('M6 census: field rules, and 503 while the feed is cut', async () => {
  const srv = await startServer();
  const p = srv.httpPort;
  try {
    let r = await http(p, 'POST', '/census', { admit: 1, discharge: 0, note: 'Ahmad Test' });
    assert.equal(r.status, 400);
    assert.equal(r.json.reason_ar, 'الطلب فيه حقل غير معروف. الحقول المقبولة: admit، discharge.');
    assert.ok(!r.text.includes('Ahmad') && !r.text.includes('note'));
    r = await http(p, 'POST', '/census', { admit: 1 });
    assert.equal(r.status, 400);
    assert.equal(r.json.reason_ar, 'حقل ناقص في الطلب.');
    r = await http(p, 'POST', '/census', '[1, 2]');
    assert.equal(r.status, 400);
    assert.equal(r.json.reason_ar, 'الطلب غير مفهوم.');
    for (const [admit, discharge] of [[21, 0], [0, 21], [1.5, 0], ['1', 0], [-1, 2], [null, 1]]) {
      r = await http(p, 'POST', '/census', { admit, discharge });
      assert.equal(r.status, 400, admit + '/' + discharge);
      assert.equal(r.json.reason_ar, 'عدد الدخول وعدد الخروج يجب أن يكون كل منهما رقمًا صحيحًا من 0 إلى 20.');
    }
    r = await http(p, 'POST', '/census', { admit: 0, discharge: 0 });
    assert.equal(r.status, 400);
    assert.equal(r.json.reason_ar, 'أدخل حركة واحدة على الأقل: دخولًا أو خروجًا.');
    assert.equal((await http(p, 'GET', '/census')).status, 405);
    assert.deepEqual((await http(p, 'GET', '/state')).json.hl7_recent, []);

    await http(p, 'POST', '/feed/disconnect', {});
    r = await http(p, 'POST', '/census', { admit: 1, discharge: 0 });
    assert.equal(r.status, 503);
    assert.equal(r.json.reason_ar, FEED);
    const s = (await http(p, 'GET', '/state')).json;
    assert.equal(s.census.now, 14, 'the census is still shown while cut: it is a count, not a forecast');
    assert.equal(s.forecast, null);
  } finally { await srv.close(); }
});

test('M6 census: a batch that never completes still shows after 400 ms, and ids continue after a restart', async () => {
  const dataDir = tmpDir();
  let srv = await startServer({ dataDir });
  try {
    const p = srv.httpPort;
    const at = new Date();
    const msgs = [1, 2].map((i) => message.adt({ at, controlId: 'C001-' + i, batchId: 'C001', index: i, total: 3, event: 'ADMIT' }));
    const replies = await mllp.request(msgs, { port: srv.mllpPort });
    assert.ok(replies.every((x) => message.parseAck(x).code === 'AA'));
    await new Promise((res) => setTimeout(res, 650));
    const s = (await http(p, 'GET', '/state')).json;
    assert.deepEqual([s.census_updates[0].acks_aa, s.census_updates[0].total, s.census.now], [2, 3, 16]);
    assert.ok(s.log_recent.some((x) => x.event === 'forecast' && x.reason === 'census_partial'));
    assert.equal(s.forecast.shifts[0].p80, engine.forecast({ census: 16 }, [], engine.ledgerInit({}), CLOCK).shifts[0].plan);
    // a message that contradicts its batch (another total) is refused
    const odd = message.adt({ at, controlId: 'C001-3', batchId: 'C001', index: 3, total: 4, event: 'ADMIT' });
    const [ack] = await mllp.request([odd], { port: srv.mllpPort });
    assert.equal(message.parseAck(ack).code, 'AR');
    assert.equal(message.parseAck(ack).reason, 'بيانات هذه الرسالة لا تطابق رسائل دفعة الإشغال نفسها.');
    assert.equal((await http(p, 'POST', '/census', { admit: 1, discharge: 0 })).json.batch_id, 'C002');
  } finally { await srv.close(); }
  srv = await startServer({ dataDir });
  try {
    const s = (await http(srv.httpPort, 'GET', '/state')).json;
    assert.equal(s.census.now, 14, 'the census restarts from the scenario, like calls');
    assert.equal((await http(srv.httpPort, 'POST', '/census', { admit: 1, discharge: 0 })).json.batch_id, 'C003');
  } finally { await srv.close(); }
});

test('M6 census: with the call, the census moves tonight only through the engine', async () => {
  const srv = await startServer();
  const p = srv.httpPort;
  try {
    for (const [admit, discharge] of [[1, 2], [2, 1]]) {
      await http(p, 'POST', '/reset', {});
      assert.equal((await http(p, 'POST', '/prealert', CALL)).status, 200);
      assert.equal((await http(p, 'POST', '/census', { admit, discharge })).status, 200);
      const s = (await http(p, 'GET', '/state')).json;
      const now = 14 + admit - discharge;
      assert.equal(s.census.now, now);
      const e = engine.forecast({ census: now }, [SCRIPTED_CALL], engine.ledgerInit({}), CLOCK);
      const t = s.forecast.shifts.find((x) => x.is_tonight);
      const et = e.shifts[engine.tonightIndex(e.shifts)];
      assert.deepEqual([t.p80, t.nurses_needed, t.roster, t.gap], [et.plan, et.nurses, et.roster, et.gap], admit + '/' + discharge);
    }
  } finally { await srv.close(); }
});
