'use strict';
const fs = require('fs');
const path = require('path');
const msg = require('./message.js');
const { CLOCK } = require('../sim/clock.js');

const { SAFE_ID } = msg;

// The slot a message fills: one reported patient, one booked operation or one census movement.
// A resend under a new control ID lands on the same slot, so it is never counted twice.
function slotOf(kind, m) {
  if (kind === 'prealert') return 'P|' + m.zpa.signalId + '#' + m.zpa.index;
  if (kind === 'orlist') return 'L|' + m.zor.listId + '#' + m.zor.index;
  // fix plan §6: one cancel per call, so a resent cancel is never applied twice
  if (kind === 'prealert_cancel') return 'X|' + m.zpc.signalId;
  return 'C|' + m.zcn.batchId + '#' + m.zcn.index;
}
function hasBody(kind, m) {
  return (kind === 'prealert' && !!m.zpa) || (kind === 'orlist' && !!m.zor) || (kind === 'census' && !!m.zcn) || (kind === 'prealert_cancel' && !!m.zpc);
}

/* clock: the simulation clock, for the OR-list time window (defaults to the fixed demo clock).
   now: real time, for the ACK and the receipt timestamps. */
function createReceiver({ inboxPath, onResult, now = () => new Date(), clock = () => CLOCK }) {
  const seenControl = new Set();
  const seenSlot = new Set();
  // Highest number seen per id prefix, so the server's numbering continues after a restart.
  // S counts every S + digits (milestone 2). L and C count 3 to 5 digits only: the Hakeem simulator's own
  // CLI ids have 6 digits, so a test run from the command line never moves the console's numbering.
  const maxIds = { S: 0, L: 0, C: 0 };
  const st = { received: 0, accepted: 0, counted: 0, duplicates: 0, refused: 0 };

  function noteId(kind, m) {
    let x = null, key = null;
    if (kind === 'prealert') { x = /^S(\d+)$/.exec(m.zpa.signalId); key = 'S'; }
    else if (kind === 'orlist') { x = /^L(\d{3,5})$/.exec(m.zor.listId); key = 'L'; }
    else if (kind === 'census') { x = /^C(\d{3,5})$/.exec(m.zcn.batchId); key = 'C'; }
    if (x) maxIds[key] = Math.max(maxIds[key], Number(x[1]));
  }

  fs.mkdirSync(path.dirname(inboxPath), { recursive: true });
  if (fs.existsSync(inboxPath)) {
    const lines = fs.readFileSync(inboxPath, 'utf8').split(/\r\n|\r|\n/);
    const groups = [];
    for (const l of lines) {
      if (l.startsWith('MSH|')) groups.push([l]);
      else if (l.length && groups.length) groups[groups.length - 1].push(l);
    }
    for (const g of groups) {
      const m = msg.parse(g.join('\r'));
      const kind = m.ok ? msg.kindOf(m.type) : null;
      if (!kind || !hasBody(kind, m)) continue;
      seenControl.add(m.controlId);
      seenSlot.add(slotOf(kind, m));
      noteId(kind, m);
    }
  }
  let fd = fs.openSync(inboxPath, 'a');

  function handle(raw) {
    raw = String(raw);
    const at = now();
    const m = msg.parse(raw);
    const v = msg.validate(m, { clock: clock() });
    const kind = m.ok ? msg.kindOf(m.type) : null;
    st.received++;
    if (!v.ok) {
      st.refused++;
      const controlId = SAFE_ID.test(m.controlId || '') ? m.controlId : null;
      if (onResult) {
        try {
          onResult({
            at, code: 'AR', counted: false, duplicate: false, controlId, kind,
            type: /^[A-Z0-9^_]{1,20}$/.test(m.type || '') ? m.type : null,
            segments: msg.safeSegmentNames(m), reason_code: v.code, reason_ar: v.reason
          });
        } catch (e) { /* a refusal is still a refusal */ }
      }
      return msg.ack(m, false, at, v.reason);
    }
    fs.writeSync(fd, raw + '\n');
    fs.fsyncSync(fd);
    const slot = slotOf(kind, m);
    const duplicate = seenControl.has(m.controlId) || seenSlot.has(slot);
    const addedControl = !seenControl.has(m.controlId);
    const addedSlot = !seenSlot.has(slot);
    seenControl.add(m.controlId);
    seenSlot.add(slot);
    noteId(kind, m);
    const result = { at, code: 'AA', counted: !duplicate, duplicate, controlId: m.controlId, type: m.type, kind, raw };
    if (kind === 'prealert') {
      const z = m.zpa;
      Object.assign(result, { triage: z.triage, signalId: z.signalId, index: z.index, total: z.total, cause: z.cause, etaMin: z.etaMin });
    } else if (kind === 'orlist') {
      const z = m.zor;
      Object.assign(result, { listId: z.listId, index: z.index, total: z.total, opType: z.opType, start: z.start, durationMin: z.durationMin });
    } else if (kind === 'prealert_cancel') {
      const z = m.zpc;
      Object.assign(result, { signalId: z.signalId, cancelReason: z.reason, replacedBy: z.replacedBy || null });
    } else {
      const z = m.zcn;
      Object.assign(result, { batchId: z.batchId, index: z.index, total: z.total, event: z.event });
    }
    try {
      if (onResult) onResult(result);
    } catch (e) {
      if (addedControl) seenControl.delete(m.controlId);
      if (addedSlot) seenSlot.delete(slot);
      return msg.ack(m, false, at, typeof e.reason_ar === 'string' ? e.reason_ar : 'خطأ داخلي في تبيان، لم تُحتسب الرسالة.');
    }
    st.accepted++;
    if (duplicate) st.duplicates++; else st.counted++;
    return msg.ack(m, true, at);
  }

  // /reset: forget what was seen, archive the inbox next to itself (inbox-YYYYMMDD-HHMMSS.hl7) and start a fresh one,
  // so a new S001 is counted, not taken for a duplicate, and a restart numbers from the fresh inbox.
  function reset() {
    seenControl.clear();
    seenSlot.clear();
    maxIds.S = 0; maxIds.L = 0; maxIds.C = 0;
    try { fs.closeSync(fd); } catch (e) { /* already closed */ }
    const d = now();
    const p2 = (n) => String(n).padStart(2, '0');
    const stamp = d.getFullYear() + p2(d.getMonth() + 1) + p2(d.getDate()) + '-' + p2(d.getHours()) + p2(d.getMinutes()) + p2(d.getSeconds());
    const dir = path.dirname(inboxPath);
    let archive = path.join(dir, 'inbox-' + stamp + '.hl7');
    for (let i = 2; fs.existsSync(archive); i++) archive = path.join(dir, 'inbox-' + stamp + '-' + i + '.hl7');
    try { if (fs.existsSync(inboxPath)) fs.renameSync(inboxPath, archive); } catch (e) { /* keep appending to the same file */ }
    fd = fs.openSync(inboxPath, 'a');
  }

  return {
    handle,
    reset,
    maxSignalNumber: () => maxIds.S,
    maxNumber: (prefix) => maxIds[prefix] || 0,
    stats: () => Object.assign({}, st),
    close: () => { try { fs.closeSync(fd); } catch (e) { /* already closed */ } }
  };
}

module.exports = { createReceiver };
