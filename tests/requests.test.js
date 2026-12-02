'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { startServer, http } = require('./helpers.js');

const CALL = { red: 2, yellow: 3, green: 1, cause: 'FIRE', eta_min: 30 };
const FEED = 'خط حكيم مقطوع، فلا يقبل تبيان تنبيهات جديدة حتى يعود.';
const KEY = '26/11 23:00';

test('14 staffing requests: request, duplicate, approve, decline, reset, log', async () => {
  const srv = await startServer();
  const port = srv.httpPort;
  const state = async () => (await http(port, 'GET', '/state')).json;
  const tonightOf = (s) => s.forecast.shifts.find((x) => x.is_tonight);
  try {
    await http(port, 'POST', '/reset', {});
    assert.equal((await http(port, 'POST', '/prealert', CALL)).status, 200);
    let s = await state();
    let t = tonightOf(s);
    assert.equal(t.shift_key, KEY);
    assert.equal(t.nurses_needed, 9);
    assert.equal(t.roster, 8);
    assert.equal(t.gap, 1);
    assert.equal(t.roster_extra, 0);
    assert.ok(s.forecast.summary.short >= 1);
    assert.equal(s.forecast.summary.short + s.forecast.summary.enough, s.forecast.shifts.length);
    const before = s.forecast.shifts.map((x) => x.roster);

    let r = await http(port, 'POST', '/requests', { shift_key: KEY, extra: 1 });
    assert.equal(r.status, 201);
    const req = r.json.request;
    assert.match(req.id, /^R\d{3}$/);
    assert.equal(req.status, 'pending');
    assert.equal(req.needed, 9);
    assert.equal(req.roster, 8);
    assert.match(req.signal_id, /^S\d{3}$/);
    assert.equal((await state()).requests[0].id, req.id);

    r = await http(port, 'POST', '/requests', { shift_key: KEY, extra: 1 });
    assert.equal(r.status, 409);
    assert.equal(r.json.reason_ar, 'يوجد طلب بانتظار القرار لهذه المناوبة.');

    r = await http(port, 'POST', '/requests/decide', { request_id: req.id, decision: 'approve' });
    assert.equal(r.status, 200);
    assert.equal(r.json.request.status, 'approved');
    // fix plan §5: approval raises the planned cover only («مخطط»); the roster waits for the confirmed assignment
    s = await state();
    t = tonightOf(s);
    assert.deepEqual([t.roster, t.roster_extra, t.gap, t.p_short], [8, 0, 1, 31.1]);
    assert.deepEqual([t.roster_planned, t.planned_extra, t.confirmed_extra, t.staffed_beds_planned, t.p_short_planned], [9, 1, 0, 18, 9.1]);
    r = await http(port, 'POST', '/requests/assign', { request_id: req.id, nurse_id: 'N-014' });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.json.request.status, 'assigned');
    assert.equal(tonightOf(await state()).roster, 8, 'an assignment is still planned cover');
    r = await http(port, 'POST', '/requests/confirm', { request_id: req.id });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.json.request.status, 'confirmed');
    s = await state();
    t = tonightOf(s);
    assert.equal(t.roster, 9);
    assert.equal(t.roster_extra, 1);
    assert.deepEqual([t.confirmed_extra, t.planned_extra, t.roster_planned, t.p_short, t.p_short_planned], [1, 0, 9, 9.1, 9.1]);
    assert.equal(t.gap, 0);
    assert.equal(t.status_ar, 'العدد يكفي');
    assert.ok(t.action_line_ar.endsWith('العدد يكفي.'));
    s.forecast.shifts.forEach((x, i) => { if (!x.is_tonight) assert.equal(x.roster, before[i], 'shift ' + i); });
    assert.deepEqual(s.requests.find((x) => x.id === req.id).history.map((h) => h.status), ['pending', 'approved', 'assigned', 'confirmed']);

    r = await http(port, 'POST', '/requests/decide', { request_id: req.id, decision: 'approve' });
    assert.equal(r.status, 409);
    assert.equal(r.json.reason_ar, 'اتُّخذ القرار في هذا الطلب من قبل.');

    // decline on another short shift
    const other = s.forecast.shifts.find((x) => !x.is_tonight && x.gap > 0);
    assert.ok(other, 'a second short shift exists');
    r = await http(port, 'POST', '/requests', { shift_key: other.shift_key, extra: 2 });
    assert.equal(r.status, 201);
    const id2 = r.json.request.id;
    r = await http(port, 'POST', '/requests/decide', { request_id: id2, decision: 'decline' });
    assert.equal(r.status, 200);
    assert.equal(r.json.request.status, 'declined');
    const after = (await state()).forecast.shifts.find((x) => x.shift_key === other.shift_key);
    assert.equal(after.roster, other.roster);
    assert.equal(after.roster_extra, 0);

    // log
    const log = (await http(port, 'GET', '/log')).json;
    ['request', 'decision'].forEach((ev) => {
      const rec = log.find((x) => x.event === ev);
      assert.ok(rec, ev);
      assert.equal(rec.actor, 'unauthenticated (SIMULATION)');
    });

    // reset clears, numbering starts again at R001
    await http(port, 'POST', '/reset', {});
    await http(port, 'POST', '/prealert', CALL);
    s = await state();
    assert.deepEqual(s.requests, []);
    assert.equal(tonightOf(s).roster, 8);
    assert.equal(tonightOf(s).roster_extra, 0);
    r = await http(port, 'POST', '/requests', { shift_key: KEY, extra: 1 });
    assert.equal(r.status, 201);
    assert.equal(r.json.request.id, 'R001');
  } finally {
    await srv.close();
  }
});

test('14 staffing requests: hygiene and feed cut', async () => {
  const srv = await startServer();
  const port = srv.httpPort;
  try {
    await http(port, 'POST', '/reset', {});
    await http(port, 'POST', '/prealert', CALL);
    let r = await http(port, 'POST', '/requests', { shift_key: KEY, extra: 1, note: 'Ahmad' });
    assert.equal(r.status, 400);
    assert.ok(!r.text.includes('Ahmad'));
    r = await http(port, 'POST', '/requests', { shift_key: 'xyz', extra: 1 });
    assert.equal(r.status, 400);
    for (const extra of [0, 6, '1']) {
      r = await http(port, 'POST', '/requests', { shift_key: KEY, extra });
      assert.equal(r.status, 400, 'extra ' + extra);
      assert.equal(r.json.reason_ar, 'عدد الممرضين الإضافيين يجب أن يكون رقمًا صحيحًا من 1 إلى 5.');
    }
    r = await http(port, 'POST', '/requests', { shift_key: '01/01 07:00', extra: 1 });
    assert.equal(r.status, 404);
    r = await http(port, 'POST', '/requests/decide', { request_id: 'R999', decision: 'approve' });
    assert.equal(r.status, 404);
    assert.equal(r.json.reason_ar, 'لا يوجد طلب بهذا الرقم.');
    r = await http(port, 'POST', '/requests', { shift_key: KEY, extra: 1 });
    const id = r.json.request.id;
    r = await http(port, 'POST', '/requests/decide', { request_id: id, decision: 'maybe' });
    assert.equal(r.status, 400);
    assert.equal(r.json.reason_ar, 'القرار يجب أن يكون موافقة أو رفضًا.');

    await http(port, 'POST', '/feed/disconnect', {});
    r = await http(port, 'POST', '/requests', { shift_key: KEY, extra: 1 });
    assert.equal(r.status, 503);
    assert.equal(r.json.reason_ar, FEED);
    r = await http(port, 'POST', '/requests/decide', { request_id: id, decision: 'approve' });
    assert.equal(r.status, 503);
    assert.equal(r.json.reason_ar, FEED);
  } finally {
    await srv.close();
  }
});
