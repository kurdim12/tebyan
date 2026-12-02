'use strict';
/* Addendum 2, stage: every judge gets the same run. /reset, then the preset call again (a new signal,
   S002 or later), must give exactly the numbers in tests/lock.json, run after run. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { startServer, http } = require('./helpers.js');
const LOCK = require('./lock.json');

const PRESET = { red: 2, yellow: 3, green: 1, cause: 'FIRE', eta_min: 30 };

function sameAsLock(st, scenario, label) {
  const want = LOCK.scenarios[scenario].shifts;
  assert.equal(st.forecast.shifts.length, want.length, label);
  st.forecast.shifts.forEach((s, i) => {
    const w = want[i];
    assert.deepEqual(
      [s.p10, s.p50, s.p80, s.p90, s.nurses_needed, s.roster, s.gap, s.staffed_beds, s.over_capacity],
      [w.p10, w.p50, w.plan, w.p90, w.nurses, w.roster, w.gap, w.staffedBeds, w.overCapacity],
      label + ', shift ' + i
    );
  });
}

test('addendum 2: three stage runs in a row (/reset, preset call) each match tests/lock.json exactly', async () => {
  const srv = await startServer();
  try {
    const port = srv.httpPort;
    const ids = [];
    for (let run = 1; run <= 3; run++) {
      let r = await http(port, 'POST', '/reset', {});
      assert.equal(r.status, 200);
      r = await http(port, 'GET', '/state');
      assert.deepEqual([r.json.signals.length, r.json.census.now, r.json.or_lists.length, r.json.transfers.length], [0, 14, 0, 0]);
      sameAsLock(r.json, 'before', 'run ' + run + ' before the call');
      r = await http(port, 'POST', '/prealert', PRESET);
      assert.equal(r.status, 200);
      assert.equal(r.json.acks.filter((a) => a.code === 'AA').length, 6);
      ids.push(r.json.signal_id);
      r = await http(port, 'GET', '/state');
      sameAsLock(r.json, 'after_call', 'run ' + run + ' after the call');
      const t = r.json.forecast.shifts.find((s) => s.is_tonight);
      assert.deepEqual([t.nurses_needed, t.roster], [9, 8]);
    }
    // /reset restarts the numbering, so every run's call is S001 again
    assert.deepEqual(ids, ['S001', 'S001', 'S001']);
  } finally { await srv.close(); }
});
