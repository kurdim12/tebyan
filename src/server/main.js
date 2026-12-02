'use strict';
/* Starts the HTTP server and the MLLP listener, both on 127.0.0.1 only (rule 3). */
const http = require('http');
const path = require('path');
const mllp = require('../hl7/mllp.js');
const { createReceiver } = require('../hl7/receiver.js');
const { createLog } = require('./log.js');
const { createState } = require('./state.js');
const { createApi } = require('./api.js');

const ROOT = path.resolve(__dirname, '..', '..');

async function start({
  httpPort = 8080, mllpPort = 2575, dataDir = path.join(ROOT, 'data'), consoleDir = path.join(ROOT, 'console'), quiet = false, cloud = false,
  // tests only (tests/helpers.js startServer): a session with no role reads the whole state, not just the frame.
  // Production, the stage and the cloud worker never pass it.
  testFullState = false
} = {}) {
  const log = createLog(path.join(dataDir, 'log.jsonl'));
  let api = null;
  const state = createState({ dataDir, log, onChange: (v) => { if (api) api.broadcast(v); } });
  const receiver = createReceiver({ inboxPath: path.join(dataDir, 'inbox.hl7'), onResult: state.onHl7, clock: () => state.simClock() });

  let listener = null;
  let actualMllp = 0;
  const abort = async (e, port) => {
    if (e && !e.tebyanPort) e.tebyanPort = port;
    try { if (listener) await listener.close(); } catch (x) { /* already closed */ }
    receiver.close(); state.stop(); log.close();
    throw e;
  };

  try {
    listener = await mllp.listen({ port: mllpPort, handle: receiver.handle });
  } catch (e) { return abort(e, mllpPort); }
  actualMllp = listener.port;

  const feed = {
    connected: () => listener !== null,
    async disconnect() {
      if (!listener) return;
      const l = listener;
      listener = null;
      await l.close();
    },
    async reconnect() {
      if (listener) return;
      listener = await mllp.listen({ port: actualMllp, handle: receiver.handle });
    }
  };

  api = createApi({ state, feed, consoleDir, mllpPort: () => actualMllp, receiverMax: (prefix) => receiver.maxNumber(prefix || 'S'), receiverReset: () => receiver.reset(), log, cloud, testFullState: testFullState === true });
  const server = http.createServer(api);
  try {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(httpPort, '127.0.0.1', () => { server.removeListener('error', reject); resolve(); });
    });
  } catch (e) { return abort(e, httpPort); }
  const actualHttp = server.address().port;

  log.append('server_start', { node: process.version });
  state.recompute('start');

  if (!quiet) {
    process.stdout.write('تبيان · وضع المحاكاة (مرضى وهميون) · Tebyan SIMULATION mode\n');
    process.stdout.write('http://127.0.0.1:' + actualHttp + '\n');
    process.stdout.write('MLLP 127.0.0.1:' + actualMllp + '\n');
    process.stdout.write('data: ' + dataDir + ' · مجلد البيانات\n');
  }

  let closing = null;
  function close() {
    if (closing) return closing;
    closing = (async () => {
      try { log.append('server_stop', {}); } catch (e) { /* already closed */ }
      api.closeClients();
      state.stop();
      await new Promise((res) => { server.close(() => res()); if (server.closeAllConnections) server.closeAllConnections(); });
      if (listener) { const l = listener; listener = null; await l.close(); }
      receiver.close();
      log.close();
    })();
    return closing;
  }

  return { httpPort: actualHttp, mllpPort: actualMllp, state, log, close };
}

module.exports = { start };

if (require.main === module) {
  const envPort = (name, dflt) => {
    const v = process.env[name];
    if (v === undefined || v === '') return dflt;
    if (!/^\d+$/.test(v) || Number(v) > 65535) { process.stderr.write(name + ' is not a valid port\n'); process.exit(2); }
    return Number(v);
  };
  const opts = { httpPort: envPort('TEBYAN_HTTP_PORT', 8080), mllpPort: envPort('TEBYAN_MLLP_PORT', 2575) };
  if (process.env.TEBYAN_DATA_DIR) opts.dataDir = path.resolve(process.env.TEBYAN_DATA_DIR);
  start(opts).then((srv) => {
    const stop = () => { srv.close().then(() => process.exit(0), () => process.exit(1)); };
    process.on('SIGINT', stop);
    process.on('SIGTERM', stop);
  }, (e) => {
    if (e && e.code === 'EADDRINUSE') {
      const n = e.tebyanPort || e.port;
      process.stderr.write('المنفذ ' + n + ' مستخدم: هل تبيان يعمل في نافذة أخرى؟\nport ' + n + ' is in use\n');
    } else {
      process.stderr.write('تعذّر تشغيل تبيان. Tebyan could not start' + (e && typeof e.code === 'string' ? ' (' + e.code + ')' : '') + '\n');
    }
    process.exit(1);
  });
}
