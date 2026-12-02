'use strict';
/* Night build block C (§3.4, §8, §2): the access matrix on every endpoint, sessions, and isolation.
   - Every protected endpoint answers 403 to every role the matrix refuses, with the reason in the session's language.
   - The session cookie is HttpOnly, SameSite=Lax and lasts 2 hours idle; it holds the role and the language.
   - Two simulations in one process (as two Durable Objects can share an isolate) never see each other's changes.
   - The stage path, twice, each run in its own session after a reset, matches tests/lock.json, with a new signal ID. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { startServer, http, rawHttp } = require('./helpers.js');
const RBAC = require('../config/rbac.json');
const AR = require('../console/i18n/ar.json');
const EN = require('../console/i18n/en.json');
const adapter = require('../console/adapter.js');
const LOCK = require('./lock.json');

const RANK = { '-': 0, V: 1, A: 2 };
const PRESET = { red: 2, yellow: 3, green: 1, cause: 'FIRE', eta_min: 30 };
const allowed = (role, rule) => RANK[RBAC.pages[rule.page][role]] >= RANK[rule.need] && (!rule.act || RBAC.acts[rule.act].includes(role));

test('§3.4: every protected endpoint answers each role exactly as config/rbac.json says', async () => {
  const srv = await startServer();
  try {
    const p = srv.httpPort;
    for (const [key, rule] of Object.entries(RBAC.endpoints)) {
      const [method, path] = key.split(' ');
      for (const role of RBAC.roles) {
        const jar = { cookie: null };
        assert.equal((await rawHttp(p, 'POST', '/session/signin', { role }, jar)).status, 200);
        const r = await rawHttp(p, method, path, method === 'GET' ? undefined : { probe: 1 }, jar);
        if (allowed(role, rule)) assert.notEqual(r.status, 403, role + ' ' + key);
        else {
          assert.equal(r.status, 403, role + ' ' + key);
          assert.ok(r.json.reason_ar.includes(AR['role.' + role + '.name']) && r.json.reason_ar.includes(AR['page.' + rule.page + '.name']), r.json.reason_ar);
          assert.equal(r.json.reason, r.json.reason_ar);
        }
      }
    }
  } finally { await srv.close(); }
});

test('§3.4: signed out is refused; the reason follows the session language', async () => {
  const srv = await startServer();
  try {
    const p = srv.httpPort, jar = { cookie: null };
    let r = await rawHttp(p, 'POST', '/requests', { shift_key: '26/11 23:00', extra: 1 }, jar);
    assert.equal(r.status, 403);
    assert.equal(r.json.reason_ar, AR['rbac.signin']);
    assert.equal((await rawHttp(p, 'POST', '/session/lang', { lang: 'en' }, jar)).json.lang, 'en');
    await rawHttp(p, 'POST', '/session/signin', { role: 'icu' }, jar);
    r = await rawHttp(p, 'POST', '/requests/decide', { request_id: 'R001', decision: 'approve' }, jar);
    assert.equal(r.status, 403);
    assert.equal(r.json.reason, r.json.reason_en);
    assert.ok(r.json.reason_en.includes(EN['role.icu.name']) && r.json.reason_en.includes(EN['page.requests.name']), r.json.reason_en);
    // the open routes need no role (§5.8: the drawer is not part of the product)
    const out = { cookie: null };
    for (const [m, path] of [['GET', '/state'], ['GET', '/session'], ['POST', '/reset'], ['POST', '/feed/disconnect'], ['POST', '/feed/reconnect']]) {
      const r2 = await rawHttp(p, m, path, m === 'GET' ? undefined : {}, out);
      assert.ok(r2.status === 200, path + ' ' + r2.status);
    }
  } finally { await srv.close(); }
});

test('§8: the session cookie is HttpOnly, SameSite=Lax, 2 hours idle; it holds the role and the language', async () => {
  const srv = await startServer();
  try {
    const p = srv.httpPort, jar = { cookie: null };
    const r = await rawHttp(p, 'GET', '/session', undefined, jar);
    const c = [].concat(r.headers['set-cookie']).join(';');
    assert.match(c, /tebyan_sid=[0-9a-f]{32}; Path=\/; Max-Age=7200; HttpOnly; SameSite=Lax/);
    assert.deepEqual([r.json.signed_in, r.json.role, r.json.lang], [false, null, 'ar']);
    await rawHttp(p, 'POST', '/session/signin', { role: 'nursing' }, jar);
    await rawHttp(p, 'POST', '/session/lang', { lang: 'en' }, jar);
    const s = (await rawHttp(p, 'GET', '/session', undefined, jar)).json;
    assert.deepEqual([s.signed_in, s.role, s.lang, s.home], [true, 'nursing', 'en', 'risk']);
    assert.deepEqual(s.sections.map((x) => x.id), ['forecast', 'signals', 'decisions', 'reports', 'admin', 'platform'].filter((id) => s.sections.some((y) => y.id === id)));
    assert.ok(!('hours72' in s.pages) || s.pages.hours72 === 'V');
    assert.equal((await rawHttp(p, 'POST', '/session/signin', { role: 'boss' }, jar)).status, 400);
    assert.equal((await rawHttp(p, 'POST', '/session/lang', { lang: 'fr' }, jar)).status, 400);
    await rawHttp(p, 'POST', '/session/signout', {}, jar);
    assert.equal((await rawHttp(p, 'GET', '/session', undefined, jar)).json.signed_in, false);
  } finally { await srv.close(); }
});

test('§8: two simulations in one process never see each other (as two Durable Objects sharing an isolate)', async () => {
  const a = await startServer(), b = await startServer({ cloud: true });
  try {
    await http(a.httpPort, 'POST', '/reset', {});
    await http(b.httpPort, 'POST', '/reset', {});
    assert.equal((await http(a.httpPort, 'POST', '/prealert', PRESET)).status, 200);
    let sa = (await http(a.httpPort, 'GET', '/state')).json, sb = (await http(b.httpPort, 'GET', '/state')).json;
    assert.equal(sa.signals.length, 1);
    assert.equal(sb.signals.length, 0);
    assert.notEqual(sa.forecast.shifts[1].p_short, sb.forecast.shifts[1].p_short);
    await http(b.httpPort, 'POST', '/feed/disconnect', {});
    sa = (await http(a.httpPort, 'GET', '/state')).json;
    assert.equal(sa.feed.connected, true);
    assert.equal(sa.signals.length, 1);
    // cloud honesty (§2): the hosted build never claims the MLLP address
    const ses = (await http(b.httpPort, 'GET', '/session')).json;
    assert.deepEqual([ses.cloud, ses.mllp], [true, null]);
    assert.equal(adapter.shell(null, ses, { page: 'tonight' }, AR).transport, 'HL7 · محاكاة');
    const local = (await http(a.httpPort, 'GET', '/session')).json;
    assert.match(adapter.shell(null, local, { page: 'tonight' }, AR).transport, /^HL7 · MLLP 127\.0\.0\.1:\d+$/);
  } finally { await a.close(); await b.close(); }
});

test('§2: the stage path twice, each after a reset in its own session, matches the lock, each call S001 again', async () => {
  const srv = await startServer();
  try {
    const p = srv.httpPort, ids = [];
    for (let run = 1; run <= 2; run++) {
      const jar = { cookie: null };
      await rawHttp(p, 'GET', '/session', undefined, jar);
      assert.equal((await http(p, 'POST', '/reset', {}, { jar })).status, 200);
      const r = await http(p, 'POST', '/prealert', PRESET, { jar });
      assert.equal(r.status, 200);
      ids.push(r.json.signal_id);
      const st = (await http(p, 'GET', '/state', undefined, { jar })).json;
      st.forecast.shifts.forEach((s, i) => {
        const w = LOCK.scenarios.after_call.shifts[i];
        assert.deepEqual([s.p10, s.p50, s.p80, s.p90, s.nurses_needed, s.roster, s.gap, s.staffed_beds], [w.p10, w.p50, w.plan, w.p90, w.nurses, w.roster, w.gap, w.staffedBeds], 'run ' + run + ' shift ' + i);
      });
      assert.equal(st.forecast.shifts[1].p_short, 31.1);
    }
    assert.deepEqual(ids, ['S001', 'S001'], '/reset restarts the numbering');
  } finally { await srv.close(); }
});
