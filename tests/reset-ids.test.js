'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const { startServer, http, waitFor, tmpDir } = require('./helpers.js');

const CALL = { red: 2, yellow: 3, green: 1, cause: 'FIRE', eta_min: 30 };
const state = async (p) => (await http(p, 'GET', '/state')).json;
async function call(p, expectId) {
  const r = await http(p, 'POST', '/prealert', CALL);
  assert.equal(r.status, 200);
  assert.equal(r.json.signal_id, expectId);
  return waitFor(async () => {
    const s = await state(p);
    const g = s.signals[s.signals.length - 1];
    return g && g.id === expectId && g.acks_aa === 6 && s.forecast && s.forecast.previous ? s : null;
  });
}
const key = (s) => JSON.stringify([s.forecast.previous, s.forecast.current && s.forecast.current.paths]);

test('reset restarts the ids: S001, R001, T001, and the same call counts again', async () => {
  const dataDir = tmpDir();
  const srv = await startServer({ dataDir });
  const p = srv.httpPort;
  try {
    assert.equal((await http(p, 'POST', '/reset', {})).status, 200);
    const first = await call(p, 'S001');
    const firstSig = first.signals[0];
    assert.equal(firstSig.acks_aa, 6);
    const req = await http(p, 'POST', '/requests', { shift_key: '26/11 23:00', extra: 1 });
    assert.equal(req.json.request.id, 'R001');
    const l = await http(p, 'POST', '/orlist', {});
    assert.equal(l.json.list_id, 'L001');
    const withList = await waitFor(async () => { const s = await state(p); return s.network && s.network.suggestion ? s : null; });
    assert.equal(withList.network.suggestion.id, 'T001');

    assert.equal((await http(p, 'POST', '/reset', {})).status, 200);
    assert.ok(fs.readdirSync(dataDir).some((f) => /^inbox-\d{8}-\d{6}(-\d+)?\.hl7$/.test(f)), 'old inbox archived');
    const cleared = await state(p);
    assert.deepEqual(cleared.signals, []);

    const second = await call(p, 'S001');
    const sig = second.signals[0];
    assert.equal(sig.acks_aa, 6);
    assert.equal(sig.acks_aa, firstSig.acks_aa);
    assert.equal(key(second), key(first), 'the forecast moves as it did for the first call');
    assert.equal((await http(p, 'POST', '/requests', { shift_key: '26/11 23:00', extra: 1 })).json.request.id, 'R001');
    assert.equal((await http(p, 'POST', '/orlist', {})).json.list_id, 'L001');
    const again = await waitFor(async () => { const s = await state(p); return s.network && s.network.suggestion ? s : null; });
    assert.equal(again.network.suggestion.id, 'T001');
  } finally { await srv.close(); }

  // a restart after a reset numbers on from the fresh inbox
  const srv2 = await startServer({ dataDir });
  try {
    assert.equal((await http(srv2.httpPort, 'POST', '/prealert', CALL)).json.signal_id, 'S002');
  } finally { await srv2.close(); }
});
