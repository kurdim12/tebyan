'use strict';
/* HTTP API, SSE and static files. Responses never contain request text: only codes, counts and fixed Arabic reasons. */
const fs = require('fs');
const path = require('path');
const ems = require('../sim/ems.js');
const hakeem = require('../sim/hakeem.js');
const { createSessions, HOSPITAL } = require('./session.js');
const { byteRange } = require('./range.js');
// Fix plan §2.2 and §1.7: /state per role, and the platform views (health, hospitals, audit).
const scope = require('./scope.js');
const platform = require('./health.js');
const audit = require('./audit.js');
// The EMS simulator's own side (night build §7.3): the transcripts and the parser never touch Tebyan's state or log.
const emsParser = require('../sim/ems/parser.js');
const EMS_CALLS = require('../../console/audio/calls.json').calls;

const FEED_CUT = 'خط حكيم مقطوع، فلا يقبل تبيان تنبيهات جديدة حتى يعود.';
const BAD_REQUEST = 'الطلب غير مفهوم.';
const MAX_BODY = 4096;
const PING_MS = 15000;

const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; " +
  "connect-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json; charset=utf-8', '.ico': 'image/x-icon',
  '.jpg': 'image/jpeg',   // v7 (Thu 3/12): the hero photos and the drawn Amman map in console/img/v7/
  '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.mp4': 'video/mp4', '.webm': 'video/webm',
  // fix plan §1.7: the last check's report (console/test-report.txt, written by tools/checkpoint.js)
  '.txt': 'text/plain; charset=utf-8'
};

const ROUTES = {
  '/state': 'GET', '/log': 'GET', '/events': 'GET',
  '/prealert': 'POST', '/reconcile': 'POST', '/feed/disconnect': 'POST', '/feed/reconnect': 'POST', '/reset': 'POST',
  '/requests': 'POST', '/requests/decide': 'POST',
  '/census': 'POST', '/orlist': 'POST', '/orlist/reconcile': 'POST', '/transfers/decide': 'POST',
  // night build §4.2 and §5.9
  '/whatif': 'POST', '/alerts/ack': 'POST', '/settings/planning': 'POST', '/settings/units': 'POST',
  // night build §3.2 and §8: the session (role and language)
  '/session': 'GET', '/session/signin': 'POST', '/session/signout': 'POST', '/session/lang': 'POST', '/session/role': 'POST',
  // fix plan §2.1: users & roles (this session's copy only)
  '/users/role': 'POST', '/users/active': 'POST',
  // night build §5.5 and §7.3: the Civil Defence side reads its radio call (counts and word positions out, never words)
  '/ems/parse': 'POST',
  // art direction swap §7: approve or decline a decision card (logged; applied through the same action)
  '/decisions': 'POST'
};
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
// Fix plan (Wed 2/12), contract §3.2: the data routes (S1). Access for each is in config/rbac.json `endpoints`.
Object.assign(ROUTES, {
  '/requests/assign': 'POST', '/requests/confirm': 'POST', '/requests/start': 'POST', '/requests/cancel': 'POST',
  '/transfers/advance': 'POST', '/orlist/correct': 'POST', '/prealert/cancel': 'POST', '/prealert/update': 'POST',
  '/settings/units/preview': 'POST'
});

// receiverMax(prefix): the highest S, L or C number the receiver has seen, so ids continue after a restart.
// testFullState (tests only; production, the stage and the cloud never pass it): a session with no role gets the
// whole state instead of the frame, so the older tests keep reading everything.
function createApi({ state, feed, consoleDir, mllpPort, receiverMax, receiverReset, log, cloud = false, testFullState = false }) {
  const clients = new Set();
  const sessions = createSessions({ cloud });
  const sessionView = (s) => sessions.view(s, { cloud, mllp: cloud ? null : '127.0.0.1:' + mllpPort() });
  let pingTimer = null;

  // Fix plan §2.2: GET /state per role (scope.js and config/rbac.json → state). The platform views are made only for
  // the roles that receive them.
  const engineSeen = {};   // the last measured engine run, for the health page while the feed is cut
  function stateFor(ses) {
    const snap = state.snapshot();
    const role = ses.role;
    const want = (k) => (role ? scope.wants(role, k) : testFullState);
    const extra = {};
    if (want('users')) extra.users = sessions.users(ses);
    if (want('audit')) extra.audit = audit.entries(log.tail(200), role === 'admin' ? HOSPITAL.id : null, HOSPITAL.id, { platform: role === 'super' });
    // the super admin's technical log carries no shift forecast detail (fix plan §2.1)
    if (role === 'super' && want('log_recent') && Array.isArray(snap.log_recent)) extra.log_recent = snap.log_recent.map(audit.platformView);
    if (want('health')) extra.health = platform.health(snap, { consoleDir, seen: engineSeen });
    if (want('hospitals')) extra.hospitals = platform.hospitals(snap);
    if (!role) return testFullState ? scope.full(snap, extra) : scope.frame(snap, null);
    return scope.scope(snap, role, extra);
  }

  function setCommonHeaders(res) {
    res.setHeader('X-Tebyan-Mode', 'SIMULATION');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', CSP);
  }
  function sendJson(res, status, obj) {
    const body = Buffer.from(JSON.stringify(obj), 'utf8');
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': body.length });
    res.end(body);
  }
  const fail = (res, status, reason_ar, reason_en) => sendJson(res, status, reason_en ? { reason_ar, reason_en } : { reason_ar });

  function readBody(req) {
    return new Promise((resolve) => {
      const chunks = [];
      let size = 0, tooBig = false;
      req.on('data', (c) => {
        size += c.length;
        if (size > MAX_BODY) { tooBig = true; return; }
        chunks.push(c);
      });
      req.on('error', () => resolve({ bad: true, obj: {} }));
      req.on('end', () => {
        if (tooBig) return resolve({ bad: true, obj: {} });
        const text = Buffer.concat(chunks).toString('utf8');
        if (!text.trim()) return resolve({ bad: false, obj: {} });
        let v;
        try { v = JSON.parse(text); } catch (e) { return resolve({ bad: true, obj: {} }); }
        if (!v || typeof v !== 'object' || Array.isArray(v)) return resolve({ bad: true, obj: {} });
        resolve({ bad: false, obj: v });
      });
    });
  }

  function unknownField(obj, allowed) {
    return Object.keys(obj).some((k) => !allowed.includes(k));
  }

  function sseSend(client, version) {
    try { client.write('event: state\ndata: {"version":' + version + '}\n\n'); } catch (e) { clients.delete(client); }
  }
  function broadcast(version) { for (const c of clients) sseSend(c, version); }
  function closeClients() {
    if (pingTimer) { clearInterval(pingTimer); pingTimer = null; }
    for (const c of clients) { try { c.end(); } catch (e) { /* gone */ } }
    clients.clear();
  }

  function serveStatic(req, res, rawPath) {
    let rel;
    try { rel = decodeURIComponent(rawPath); } catch (e) { return fail(res, 404, 'غير موجود.'); }
    if (rel === '/') rel = '/index.html';
    if (rel.includes('\0') || rel.includes('\\') || rel.split('/').some((s) => s === '..' || s === '.')) return fail(res, 404, 'غير موجود.');
    const root = path.resolve(consoleDir);
    const file = path.resolve(root, '.' + rel);
    if (file !== root && !file.startsWith(root + path.sep)) return fail(res, 404, 'غير موجود.');
    const type = TYPES[path.extname(file).toLowerCase()];
    let st = null;
    try { st = fs.statSync(file); } catch (e) { st = null; }
    if (!type || !st || !st.isFile()) {
      return fail(res, 404, rawPath === '/' ? 'الواجهة لم تُبنَ بعد.' : 'غير موجود.');
    }
    const data = fs.readFileSync(file);
    res.writeHead(200, { 'Content-Type': type, 'Content-Length': data.length });
    res.end(data);
  }

  // Night build §9.3: the Arabic film at /video (console/media/tebyan-film-ar.mp4), with byte ranges for seeking (and
  // for Safari, which plays no video without them) and HEAD. The link's worker reads Range the same way (range.js).
  function serveVideo(req, res) {
    const file = path.join(path.resolve(consoleDir), 'media', 'tebyan-film-ar.mp4');
    let st = null;
    try { st = fs.statSync(file); } catch (e) { return fail(res, 404, 'الفيلم غير موجود بعد.', 'The film is not here yet.'); }
    const head = req.method === 'HEAD';
    const r = byteRange(req.headers.range, st.size);
    if (r === false) { res.writeHead(416, { 'Content-Range': 'bytes */' + st.size }); return res.end(); }
    if (r) {
      res.writeHead(206, { 'Content-Type': 'video/mp4', 'Content-Length': r.end - r.start + 1, 'Content-Range': 'bytes ' + r.start + '-' + r.end + '/' + st.size, 'Accept-Ranges': 'bytes' });
      return res.end(head ? undefined : readRange(file, r.start, r.end));
    }
    res.writeHead(200, { 'Content-Type': 'video/mp4', 'Content-Length': st.size, 'Accept-Ranges': 'bytes' });
    return res.end(head ? undefined : fs.readFileSync(file));
  }
  function readRange(file, start, end) {
    const fd = fs.openSync(file, 'r');
    try { const b = Buffer.alloc(end - start + 1); fs.readSync(fd, b, 0, b.length, start); return b; } finally { fs.closeSync(fd); }
  }

  async function handle(req, res) {
    const rawPath = (req.url || '/').split('?')[0];
    const allowedMethod = ROUTES[rawPath];
    if ((req.method === 'GET' || req.method === 'HEAD') && rawPath === '/video') return serveVideo(req, res);
    if (!allowedMethod) {
      if (req.method === 'GET') return serveStatic(req, res, rawPath);
      req.resume();
      // fix plan §2: an endpoint of config/rbac.json that is not built yet still refuses the roles the matrix refuses
      if (sessions.guarded(req.method, rawPath)) {
        const g = sessions.can(sessions.get(req, res), req.method, rawPath);
        if (!g.ok) return sendJson(res, 403, { reason: g.reason, reason_ar: g.reason_ar, reason_en: g.reason_en });
      }
      return fail(res, 404, 'غير موجود.');
    }
    if (req.method !== allowedMethod) { req.resume(); return fail(res, 405, 'الطريقة غير مسموحة.'); }

    const ses = sessions.get(req, res);
    req.tebyanRole = ses.role;
    if (rawPath === '/session') return sendJson(res, 200, sessionView(ses));
    // Night build §3.4: config/rbac.json, on every endpoint; the reason comes in the session's language.
    const gate = sessions.can(ses, req.method, rawPath);
    if (!gate.ok) { req.resume(); return sendJson(res, 403, { reason: gate.reason, reason_ar: gate.reason_ar, reason_en: gate.reason_en }); }
    if (rawPath === '/state') return sendJson(res, 200, stateFor(ses));
    if (rawPath === '/log') return sendJson(res, 200, log.tail(50));
    if (rawPath === '/events') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
      clients.add(res);
      req.on('close', () => clients.delete(res));
      sseSend(res, state.version);
      if (!pingTimer) {
        pingTimer = setInterval(() => { for (const c of clients) { try { c.write(': ping\n\n'); } catch (e) { clients.delete(c); } } }, PING_MS);
        if (pingTimer.unref) pingTimer.unref();
      }
      return undefined;
    }

    const body = await readBody(req);

    if (rawPath === '/decisions') {
      if (!feed.connected()) return fail(res, 503, FEED_CUT, 'The Hakeem feed is cut.');
      if (body.bad) return fail(res, 400, BAD_REQUEST, 'The request could not be read.');
      const b = body.obj;
      if (unknownField(b, ['card', 'option', 'decision'])) return fail(res, 400, 'الطلب فيه حقل غير معروف. الحقول المقبولة: card، option، decision.', 'Unknown field. Accepted: card, option, decision.');
      // each card is decided by the role that owns its action (config/rbac.json)
      const RULE = { tonight: 'POST /requests', nursing: 'POST /requests/decide', network: 'POST /transfers/decide' };
      const gate2 = sessions.can(ses, ...String(RULE[b.card] || 'POST /requests').split(' '));
      if (!gate2.ok) return sendJson(res, 403, { reason: gate2.reason, reason_ar: gate2.reason_ar, reason_en: gate2.reason_en });
      try { return sendJson(res, 200, state.decideCard(b, req.tebyanRole || null)); } catch (e) {
        if (e && e.status && e.reason_ar) return fail(res, e.status, e.reason_ar, e.reason_en);
        throw e;
      }
    }

    if (rawPath === '/ems/parse') {
      if (body.bad) return fail(res, 400, BAD_REQUEST, 'The request could not be read.');
      const b = body.obj;
      if (unknownField(b, ['call', 'lang'])) return fail(res, 400, 'الطلب فيه حقل غير معروف. الحقول المقبولة: call، lang.', 'Unknown field. Accepted: call, lang.');
      const c = EMS_CALLS.find((x) => x.n === b.call);
      if (!c || !['ar', 'en'].includes(b.lang)) return fail(res, 400, 'لا يوجد نداء بهذا الرقم أو اللغة.', 'There is no call with this number or language.');
      const r = emsParser.parse(c[b.lang].text, b.lang);
      if (!r.ok) return sendJson(res, 422, { ok: false, reason: ses.lang === 'en' ? r.reason_en : r.reason_ar, reason_ar: r.reason_ar, reason_en: r.reason_en });
      return sendJson(res, 200, { ok: true, counts: r.counts, total: r.total, spans: r.spans });
    }

    if (rawPath.startsWith('/session/')) {
      if (body.bad) return fail(res, 400, BAD_REQUEST, 'The request could not be read.');
      const b = body.obj;
      if (rawPath === '/session/signout') { sessions.signout(ses); return sendJson(res, 200, sessionView(ses)); }
      if (rawPath === '/session/lang') {
        if (unknownField(b, ['lang']) || !sessions.setLang(ses, b.lang)) return fail(res, 400, 'اللغة غير معروفة.', 'Unknown language.');
        return sendJson(res, 200, sessionView(ses));
      }
      if (unknownField(b, ['role'])) return fail(res, 400, 'الطلب فيه حقل غير معروف. الحقول المقبولة: role.', 'Unknown field. Accepted: role.');
      if (rawPath === '/session/role' && !ses.role) return sendJson(res, 403, sessions.reason(ses, 'rbac.signin'));
      if (!sessions.signin(ses, b.role)) return fail(res, 400, 'الدور غير معروف.', 'Unknown role.');
      return sendJson(res, 200, sessionView(ses));
    }

    // Fix plan §2.1: Users & roles. A change stays in this session's copy of the fictional accounts; the log keeps a line.
    if (rawPath === '/users/role' || rawPath === '/users/active') {
      if (body.bad) return fail(res, 400, BAD_REQUEST, 'The request could not be read.');
      const b = body.obj, fields = rawPath === '/users/role' ? ['user_id', 'role'] : ['user_id', 'active'];
      if (unknownField(b, fields)) return fail(res, 400, 'الطلب فيه حقل غير معروف. الحقول المقبولة: ' + fields.join('، ') + '.', 'Unknown field. Accepted: ' + fields.join(', ') + '.');
      if (fields.some((k) => !has(b, k))) return fail(res, 400, 'حقل ناقص في الطلب.', 'A field is missing.');
      try {
        if (rawPath === '/users/role') {
          const r = sessions.setUserRole(ses, b.user_id, b.role);
          if (r.from !== r.user.role) log.append('user_role', { user_id: r.user.id, from: r.from, to: r.user.role });
          return sendJson(res, 200, { user: r.user, users: sessions.users(ses) });
        }
        const before = sessions.users(ses).find((u) => u.id === b.user_id);
        const r = sessions.setUserActive(ses, b.user_id, b.active);
        if (before && before.status !== r.user.status) log.append('user_active', { user_id: r.user.id, active: r.user.status === 'active' });
        return sendJson(res, 200, { user: r.user, users: sessions.users(ses) });
      } catch (e) {
        if (e && e.status && e.reason_ar) return fail(res, e.status, e.reason_ar, e.reason_en);
        throw e;
      }
    }

    if (rawPath === '/prealert') {
      if (!feed.connected()) return fail(res, 503, FEED_CUT);
      if (body.bad) return fail(res, 400, BAD_REQUEST);
      const b = body.obj, fields = ['red', 'yellow', 'green', 'cause', 'eta_min'];
      if (unknownField(b, fields)) return fail(res, 400, 'الطلب فيه حقل غير معروف. الحقول المقبولة: red، yellow، green، cause، eta_min.');
      if (fields.some((k) => !Object.prototype.hasOwnProperty.call(b, k))) return fail(res, 400, 'حقل ناقص في الطلب.');
      const call = { red: b.red, yellow: b.yellow, green: b.green, cause: b.cause, etaMin: b.eta_min };
      const v = ems.validateCall(Object.assign({ signalId: 'S001' }, call));
      if (!v.ok) return fail(res, 400, v.reason_ar);
      const signalId = state.nextSignalId(receiverMax('S'));
      let result;
      try {
        result = await ems.sendPrealert(Object.assign({ signalId }, call), { port: mllpPort() });
      } catch (e) {
        if (e && e.code === 'ECONNREFUSED') return fail(res, 503, FEED_CUT);
        throw e;
      }
      const aa = result.acks.filter((a) => a.code === 'AA').length;
      log.append('prealert', {
        signal_id: signalId, counts: { red: b.red, yellow: b.yellow, green: b.green }, cause: b.cause, eta_min: b.eta_min,
        acks_aa: aa, acks_ar: result.acks.length - aa
      });
      return sendJson(res, 200, { signal_id: result.signal_id, acks: result.acks });
    }

    if (rawPath === '/reconcile') {
      if (!feed.connected()) return fail(res, 503, FEED_CUT);
      if (body.bad) return fail(res, 400, BAD_REQUEST);
      const b = body.obj;
      if (unknownField(b, ['signal_id', 'arrived'])) return fail(res, 400, 'الطلب فيه حقل غير معروف. الحقول المقبولة: signal_id، arrived.');
      if (!('signal_id' in b) || !('arrived' in b)) return fail(res, 400, 'حقل ناقص في الطلب.');
      try {
        return sendJson(res, 200, { ledger: state.reconcile(typeof b.signal_id === 'string' ? b.signal_id : null, b.arrived) });
      } catch (e) {
        if (e && e.status && e.reason_ar) return fail(res, e.status, e.reason_ar);
        throw e;
      }
    }

    if (rawPath === '/requests' || rawPath === '/requests/decide') {
      if (!feed.connected()) return fail(res, 503, FEED_CUT);
      if (body.bad) return fail(res, 400, BAD_REQUEST);
      const b = body.obj, decide = rawPath === '/requests/decide';
      const fields = decide ? ['request_id', 'decision'] : ['shift_key', 'extra'];
      if (unknownField(b, fields)) return fail(res, 400, 'الطلب فيه حقل غير معروف. الحقول المقبولة: ' + fields.join('، ') + '.');
      if (fields.some((k) => !Object.prototype.hasOwnProperty.call(b, k))) return fail(res, 400, 'حقل ناقص في الطلب.');
      try {
        if (decide) {
          if (typeof b.request_id !== 'string' || !/^R\d{3,6}$/.test(b.request_id)) return fail(res, 404, 'لا يوجد طلب بهذا الرقم.');
          return sendJson(res, 200, { request: state.decideRequest(b.request_id, b.decision, req.tebyanRole || null) });
        }
        if (typeof b.shift_key !== 'string' || !/^\d{2}\/\d{2} \d{2}:\d{2}$/.test(b.shift_key)) return fail(res, 400, 'لا توجد مناوبة بهذا الوقت.');
        return sendJson(res, 201, { request: state.createRequest(b.shift_key, b.extra, req.tebyanRole || null) });
      } catch (e) {
        if (e && e.status && e.reason_ar) return fail(res, e.status, e.reason_ar, e.reason_en);
        throw e;
      }
    }

    // Milestone 6 entry points. Like the others: 503 while the feed is cut, 400 for any unknown or missing field.
    const fieldsOk = (fields) => {
      if (body.bad) { fail(res, 400, BAD_REQUEST); return false; }
      if (unknownField(body.obj, fields)) {
        fail(res, 400, 'الطلب فيه حقل غير معروف.' + (fields.length ? ' الحقول المقبولة: ' + fields.join('، ') + '.' : ''));
        return false;
      }
      if (fields.some((k) => !has(body.obj, k))) { fail(res, 400, 'حقل ناقص في الطلب.'); return false; }
      return true;
    };
    const stateCall = (fn) => {
      try { return fn(); } catch (e) {
        if (e && e.status && e.reason_ar) return fail(res, e.status, e.reason_ar, e.reason_en);
        throw e;
      }
    };
    // Fields that may be left out, but nothing else.
    const optionalOk = (fields) => {
      if (body.bad) { fail(res, 400, BAD_REQUEST); return false; }
      if (unknownField(body.obj, fields)) { fail(res, 400, 'الطلب فيه حقل غير معروف. الحقول المقبولة: ' + fields.join('، ') + '.'); return false; }
      return true;
    };

    if (rawPath === '/census') {
      if (!feed.connected()) return fail(res, 503, FEED_CUT);
      if (!fieldsOk(['admit', 'discharge'])) return undefined;
      const b = body.obj;
      const v = hakeem.validateCensus({ batchId: 'C001', admit: b.admit, discharge: b.discharge });
      if (!v.ok) return fail(res, 400, v.reason_ar);
      try { state.checkCensus(b.admit, b.discharge); } catch (e) {
        if (e && e.status && e.reason_ar) return fail(res, e.status, e.reason_ar);
        throw e;
      }
      const batchId = state.nextId('C', receiverMax('C'));
      let result;
      try {
        result = await hakeem.sendCensus({ batchId, admit: b.admit, discharge: b.discharge }, { port: mllpPort() });
      } catch (e) {
        if (e && e.code === 'ECONNREFUSED') return fail(res, 503, FEED_CUT);
        throw e;
      }
      const aa = result.acks.filter((a) => a.code === 'AA').length;
      const applied = state.censusBatch(batchId) || { admitted: 0, discharged: 0 };
      log.append('census', { batch_id: batchId, admitted: applied.admitted, discharged: applied.discharged, acks_aa: aa, acks_ar: result.acks.length - aa });
      return sendJson(res, 200, { batch_id: result.batch_id, acks: result.acks });
    }

    if (rawPath === '/orlist') {
      if (!feed.connected()) return fail(res, 503, FEED_CUT);
      // The scripted list only: the body must be empty.
      if (!fieldsOk([])) return undefined;
      const listId = state.nextId('L', receiverMax('L'));
      const ops = hakeem.scriptedOps(state.simClock());
      let result;
      try {
        result = await hakeem.sendOrList({ listId, ops }, { port: mllpPort() });
      } catch (e) {
        if (e && e.code === 'ECONNREFUSED') return fail(res, 503, FEED_CUT);
        throw e;
      }
      const aa = result.acks.filter((a) => a.code === 'AA').length;
      log.append('orlist', { list_id: listId, ops: ops.length, acks_aa: aa, acks_ar: result.acks.length - aa });
      return sendJson(res, 200, { list_id: result.list_id, acks: result.acks });
    }

    if (rawPath === '/orlist/reconcile') {
      if (!feed.connected()) return fail(res, 503, FEED_CUT);
      if (!fieldsOk(['list_id', 'cancelled'])) return undefined;
      const b = body.obj;
      return stateCall(() => sendJson(res, 200, { or_ledger: state.reconcileOrList(typeof b.list_id === 'string' ? b.list_id : null, b.cancelled) }));
    }

    if (rawPath === '/transfers/decide') {
      if (!feed.connected()) return fail(res, 503, FEED_CUT);
      if (!fieldsOk(['transfer_id', 'decision'])) return undefined;
      const b = body.obj;
      if (typeof b.transfer_id !== 'string' || !/^T\d{3,6}$/.test(b.transfer_id)) return fail(res, 404, 'لا يوجد اقتراح نقل بهذا الرقم.');
      return stateCall(() => sendJson(res, 200, { transfer: state.decideTransfer(b.transfer_id, b.decision, req.tebyanRole || null) }));
    }

    /* ---- Fix plan (Wed 2/12), contract §3.2 (S1): the steps after a decision. Each: 503 while the feed is cut,
       400 for an unknown or missing field, and the state's own 404 / 409 / 400 with reasons in both languages. ---- */
    const CUT_EN = 'The Hakeem feed is cut.';
    const actor = () => req.tebyanRole || null;
    if (rawPath === '/requests/assign' || rawPath === '/requests/confirm' || rawPath === '/requests/start' || rawPath === '/requests/cancel') {
      if (!feed.connected()) return fail(res, 503, FEED_CUT, CUT_EN);
      const assign = rawPath === '/requests/assign';
      if (!fieldsOk(assign ? ['request_id', 'nurse_id'] : ['request_id'])) return undefined;
      const b = body.obj;
      if (typeof b.request_id !== 'string' || !/^R\d{3,6}$/.test(b.request_id)) return fail(res, 404, 'لا يوجد طلب بهذا الرقم.', 'There is no request with this number.');
      return stateCall(() => {
        let out;
        if (assign) out = state.assignRequest(b.request_id, typeof b.nurse_id === 'string' ? b.nurse_id : null, actor());
        else if (rawPath === '/requests/confirm') out = state.confirmRequest(b.request_id, actor());
        else if (rawPath === '/requests/start') out = state.startRequest(b.request_id, actor());
        else out = state.cancelRequest(b.request_id, actor());
        return sendJson(res, 200, { request: out });
      });
    }
    if (rawPath === '/transfers/advance') {
      if (!feed.connected()) return fail(res, 503, FEED_CUT, CUT_EN);
      if (!fieldsOk(['transfer_id', 'to'])) return undefined;
      const b = body.obj;
      if (typeof b.transfer_id !== 'string' || !/^T\d{3,6}$/.test(b.transfer_id)) return fail(res, 404, 'لا يوجد نقل بهذا الرقم.', 'There is no transfer with this number.');
      return stateCall(() => sendJson(res, 200, { transfer: state.advanceTransfer(b.transfer_id, b.to, actor()) }));
    }
    if (rawPath === '/orlist/correct') {
      if (!feed.connected()) return fail(res, 503, FEED_CUT, CUT_EN);
      if (!fieldsOk(['list_id', 'cancelled', 'reason'])) return undefined;
      const b = body.obj;
      return stateCall(() => sendJson(res, 200, state.correctOrList(typeof b.list_id === 'string' ? b.list_id : null, b.cancelled, b.reason, actor())));
    }
    if (rawPath === '/settings/units/preview') {
      if (!feed.connected()) return fail(res, 503, FEED_CUT, CUT_EN);
      if (!optionalOk(['capacity', 'ratio', 'rosterDay', 'rosterEve', 'rosterNight', 'restore'])) return undefined;
      return stateCall(() => sendJson(res, 200, { preview: state.previewUnits(body.obj) }));
    }
    // Fix plan §6: a cancel goes over MLLP as an HL7 cancel (ADT^A27); an update is that cancel plus a new pre-alert.
    if (rawPath === '/prealert/cancel' || rawPath === '/prealert/update') {
      if (!feed.connected()) return fail(res, 503, FEED_CUT, CUT_EN);
      const update = rawPath === '/prealert/update';
      if (!fieldsOk(update ? ['signal_id', 'red', 'yellow', 'green', 'cause', 'eta_min'] : ['signal_id'])) return undefined;
      const b = body.obj;
      const sig = typeof b.signal_id === 'string' ? state.signalOf(b.signal_id) : null;
      if (!sig) return fail(res, 404, 'لا توجد إشارة بهذا الرقم.', 'There is no signal with this number.');
      if (sig.status !== 'active') return fail(res, 409, 'أُلغيت هذه الإشارة أو استُبدلت من قبل.', 'This signal was already cancelled or replaced.');
      if (sig.arrived !== null) return fail(res, 409, 'سُجّل وصول هذه الإشارة، فلا تُلغى.', 'Arrivals were recorded for this signal, so it cannot be cancelled.');
      let call = null, newId = null;
      if (update) {
        call = { red: b.red, yellow: b.yellow, green: b.green, cause: b.cause, etaMin: b.eta_min };
        const v = ems.validateCall(Object.assign({ signalId: 'S001' }, call));
        if (!v.ok) return fail(res, 400, v.reason_ar);
        newId = state.nextSignalId(receiverMax('S'));
      }
      let cancel, result = null;
      try {
        cancel = await ems.sendCancel({ signalId: sig.id, reason: update ? 'UPDATE' : 'CANCEL', replacedBy: newId }, { port: mllpPort() });
        if (cancel.ack.code !== 'AA') return fail(res, 409, cancel.ack.reason_ar || 'رفض تبيان الإلغاء.', 'Tebyan refused the cancel.');
        if (update) result = await ems.sendPrealert(Object.assign({ signalId: newId }, call), { port: mllpPort() });
      } catch (e) {
        if (e && e.code === 'ECONNREFUSED') return fail(res, 503, FEED_CUT, CUT_EN);
        throw e;
      }
      const aa = result ? result.acks.filter((a) => a.code === 'AA').length : 0;
      log.append(update ? 'prealert_update' : 'prealert_cancel', update
        ? { signal_id: sig.id, replaced_by: newId, counts: { red: b.red, yellow: b.yellow, green: b.green }, cause: b.cause, eta_min: b.eta_min, acks_aa: aa, acks_ar: result.acks.length - aa }
        : { signal_id: sig.id });
      return sendJson(res, 200, update
        ? { signal_id: newId, replaces: sig.id, cancel: cancel.ack, acks: result.acks }
        : { signal_id: sig.id, status: 'cancelled', ack: cancel.ack });
    }

    // Night build §4.2: a forecast for a decision not taken; nothing in the state changes.
    if (rawPath === '/whatif') {
      if (!feed.connected()) return fail(res, 503, FEED_CUT);
      if (!optionalOk(['add_call', 'nurse', 'census_delta'])) return undefined;
      return stateCall(() => sendJson(res, 200, state.whatif(body.obj)));
    }
    if (rawPath === '/alerts/ack') {
      if (!feed.connected()) return fail(res, 503, FEED_CUT);
      if (!fieldsOk(['alert_id'])) return undefined;
      const b = body.obj;
      if (typeof b.alert_id !== 'string' || !/^N\d{3,6}$/.test(b.alert_id)) return fail(res, 404, 'لا يوجد تنبيه بهذا الرقم.', 'There is no alert with this number.');
      return stateCall(() => sendJson(res, 200, { alert: state.ackAlert(b.alert_id, req.tebyanRole || null) }));
    }
    if (rawPath === '/settings/planning') {
      if (!feed.connected()) return fail(res, 503, FEED_CUT);
      if (!optionalOk(['level', 'warn', 'urgent', 'restore'])) return undefined;
      return stateCall(() => sendJson(res, 200, { settings: state.setPlanning(body.obj) }));
    }
    if (rawPath === '/settings/units') {
      if (!feed.connected()) return fail(res, 503, FEED_CUT);
      if (!optionalOk(['capacity', 'ratio', 'rosterDay', 'rosterEve', 'rosterNight', 'restore'])) return undefined;
      return stateCall(() => sendJson(res, 200, { settings: state.setUnits(body.obj) }));
    }

    // /feed/* and /reset take no fields at all.
    if (body.bad) return fail(res, 400, BAD_REQUEST);
    if (Object.keys(body.obj).length) return fail(res, 400, 'الطلب فيه حقل غير معروف.');

    if (rawPath === '/feed/disconnect') {
      await feed.disconnect();
      state.setFeed(false);
      return sendJson(res, 200, { ok: true });
    }
    if (rawPath === '/feed/reconnect' || rawPath === '/reset') {
      if (!feed.connected()) {
        try { await feed.reconnect(); } catch (e) {
          log.append('error', { code: typeof e.code === 'string' ? e.code : 'ELISTEN' });
          return fail(res, 500, 'تعذّر فتح خط حكيم.');
        }
      }
      if (rawPath === '/feed/reconnect') state.setFeed(true);
      else { if (receiverReset) receiverReset(); state.reset(); state.recompute('reset'); }
      return sendJson(res, 200, { ok: true });
    }
    return fail(res, 404, 'غير موجود.');
  }

  function api(req, res) {
    setCommonHeaders(res);
    handle(req, res).catch((e) => {
      try { log.append('error', { code: e && typeof e.code === 'string' ? e.code : 'EINTERNAL' }); } catch (x) { /* log closed */ }
      if (!res.headersSent) fail(res, 500, 'خطأ داخلي في تبيان.');
      else try { res.end(); } catch (x) { /* gone */ }
    });
  }
  api.broadcast = broadcast;
  api.closeClients = closeClients;
  return api;
}

module.exports = { createApi, FEED_CUT };
