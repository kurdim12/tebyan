'use strict';
/* The single source of truth. The console renders what snapshot() returns and computes nothing. */
const fs = require('fs');
const path = require('path');
const engine = require('../engine/engine.js');
const message = require('../hl7/message.js');
const hakeem = require('../sim/hakeem.js');
const network = require('./network.js');
const text = require('./text.js');
const { isoAmman } = require('./log.js');
const { CLOCK, CLOCK_ISO } = require('../sim/clock.js');

const CALLS = require('../../config/calls.json').calls;
const NURSE_POOL = require('../../config/nurse-pool.json');

const { bedsAr, ratioAr, nursesAr, statusAr } = text;
const PARTIAL_MS = 400;
const FEED_CUT_REASON = 'خط حكيم مقطوع، فلا يقبل تبيان تنبيهات جديدة حتى يعود.';
const FEED_CUT_REASON_EN = 'The Hakeem feed is cut, so Tebyan accepts no new signals until it is back.';
// Night build §4.2 and §5.9: settings each session may change. The defaults are the demo's, and give the lock.
const UNIT_KEYS = ['capacity', 'ratio', 'rosterDay', 'rosterEve', 'rosterNight'];
const DEFAULT_SETTINGS = Object.freeze({
  level: engine.PARAMS.level, warn: 25, urgent: 40,
  capacity: engine.PARAMS.capacity, ratio: engine.PARAMS.ratio,
  rosterDay: engine.PARAMS.rosterDay, rosterEve: engine.PARAMS.rosterEve, rosterNight: engine.PARAMS.rosterNight
});
const LEVELS = [0.75, 0.8, 0.9];
const r1 = (x) => Math.round(x * 10) / 10;
const FEED_CUT_EN_SHORT = 'The Hakeem feed is cut.';
/* Fix plan §5 and contract §3.1: the steps a nurse request and a transfer go through. */
const OPEN_REQ = ['approved', 'assigned'];               // planned cover («مخطط»)
const HELD_REQ = ['approved', 'assigned', 'confirmed', 'on_shift'];   // a nurse in these is taken for that shift
const DONE_REQ = ['confirmed', 'on_shift'];              // confirmed cover: the roster
const REQ_NOTE = {
  pending: ['طلب ممرض إضافي', 'Extra nurse requested'],
  approved: ['موافقة: التغطية مخططة حتى يتأكّد التكليف', 'Approved: planned cover until the assignment is confirmed'],
  declined: ['رُفض الطلب', 'Request declined'],
  assigned: ['خُصّص ممرض مؤهل', 'A qualified nurse was assigned'],
  confirmed: ['تأكّد التكليف وارتفع الجدول', 'Assignment confirmed: the roster is raised'],
  on_shift: ['باشر الممرض المناوبة', 'The nurse started the shift'],
  cancelled: ['أُلغي الطلب', 'Request cancelled']
};
const STAGES = ['proposed', 'awaiting_receiver', 'accepted', 'awaiting_transport', 'departed', 'arrived', 'complete', 'cancelled'];
const STAGE_NEXT = {
  proposed: ['awaiting_receiver', 'cancelled'], awaiting_receiver: ['accepted', 'cancelled'], accepted: ['awaiting_transport', 'cancelled'],
  awaiting_transport: ['departed', 'cancelled'], departed: ['arrived'], arrived: ['complete'], complete: [], cancelled: []
};
const STAGE_LABEL = {
  proposed: ['مقترح', 'Proposed'], awaiting_receiver: ['بانتظار قبول المستشفى المستقبل', 'Awaiting the receiving hospital'],
  accepted: ['مقبول ومحجوز', 'Accepted and reserved'], awaiting_transport: ['بانتظار النقل', 'Awaiting transport'],
  departed: ['غادر', 'Departed'], arrived: ['وصل', 'Arrived'], complete: ['مكتمل', 'Complete'], cancelled: ['ملغى', 'Cancelled']
};
const IN_FLIGHT = ['proposed', 'awaiting_receiver', 'accepted', 'awaiting_transport'];
const MOVED = ['departed', 'arrived', 'complete'];
const OR_CORRECTION_REASONS = ['entry_error', 'or_update', 'late_cancel'];
const HISTORY_KEEP = 8;
const SELF_HOSPITAL = network.CONFIG.hospitals.find((h) => h.self);
const SIGNAL_MISMATCH = 'بيانات هذه الرسالة لا تطابق رسائل الإشارة نفسها.';
const LIST_MISMATCH = 'بيانات هذه الرسالة لا تطابق رسائل قائمة العمليات نفسها.';
const BATCH_MISMATCH = 'بيانات هذه الرسالة لا تطابق رسائل دفعة الإشغال نفسها.';
const CENSUS_NEGATIVE = 'لا يمكن إخراج مرضى أكثر من الموجودين في العناية.';
const CENSUS_TOO_HIGH = 'عدد المرضى يتجاوز ما يقبله النموذج.';
const CENSUS_BASE = engine.PARAMS.census;
const CENSUS_MAX = engine.META.find((m) => m.key === 'census').max;
const SEGMENTS_OF = { prealert: ['MSH', 'EVN', 'PV1', 'ZPA'], orlist: ['MSH', 'ZOR'], census: ['MSH', 'EVN', 'PV1', 'ZCN'], prealert_cancel: ['MSH', 'EVN', 'PV1', 'ZPC'] };
const SIGNAL_UNKNOWN = 'لا توجد إشارة بهذا الرقم لإلغائها.';
const SIGNAL_CLOSED = 'سُجّل وصول هذه الإشارة، فلا تُلغى.';
const OR_TYPE_AR = {};
const OR_Q = {};
message.OR_TYPES.forEach((t) => { OR_TYPE_AR[t.code] = t.label_ar; OR_Q[t.code] = engine.M6[t.q_key]; });

function pad(n) { return (n < 10 ? '0' : '') + n; }
const finite = (l, keys) => l && typeof l === 'object' && keys.every((k) => typeof l[k] === 'number' && isFinite(l[k]));
function validLedger(l) { return finite(l, ['a', 'b', 'calls', 'reported', 'arrived']) && l.a > 0 && l.b > 0; }
function validOrLedger(l) { return finite(l, ['a', 'b', 'lists', 'booked', 'cancelled']) && l.a > 0 && l.b > 0; }

function createState({ dataDir, log, onChange }) {
  fs.mkdirSync(dataDir, { recursive: true });
  const ledgerPath = path.join(dataDir, 'ledger.json');
  const orLedgerPath = path.join(dataDir, 'or-ledger.json');
  let version = 1;
  let signals = [];
  let hl7Recent = [];
  let feedConnected = true;
  let feedChangedAt = isoAmman(new Date());
  let lastMessageAt = null;
  let forecast = null;
  let previous = null;
  let decisions = null;
  const lastIssued = { S: 0, L: 0, C: 0 };
  let requests = [];
  let extras = {};
  let lastRequestNo = 0;
  let timer = null;
  let partialReason = null;
  let notifyScheduled = false;
  let clock = CLOCK;
  let ledger = loadLedger();
  // Milestone 6: census updates, OR lists and their ledger, the hospital network and transfers.
  let census = { admitted: 0, discharged: 0, transferred_out: 0 };
  let censusUpdates = [];
  let orLists = [];
  let orLedger = loadOrLedger();
  let net = null;
  let transfers = [];
  let suggestion = null;
  let suppressedKey = null;
  let censusIn = {};
  let lastTransferNo = 0;
  // Night build §4.2: per-session settings, alerts, contributions, the paths before the last change, and a small
  // cache of engine runs (the same inputs always give the same futures, so a repeat costs nothing).
  let settings = Object.assign({}, DEFAULT_SETTINGS);
  let alerts = [];
  let lastAlertNo = 0;
  let contrib = null;
  let previousPaths = null;
  const runs = new Map();
  // Fix plan (Wed 2/12): the main run's futures (for planned cover and the planning preview), the last data received.
  let lastRun = null;
  let planningPreview = null;
  let lastDataAt = null;
  let engineRunAt = null;   // the last engine run; kept while the feed is cut, so the bar never says «لم يعمل بعد» after a run

  function loadLedger() {
    try {
      const l = JSON.parse(fs.readFileSync(ledgerPath, 'utf8'));
      if (validLedger(l)) return { a: l.a, b: l.b, calls: l.calls, reported: l.reported, arrived: l.arrived };
    } catch (e) { /* missing or broken: start from the prior */ }
    return engine.ledgerInit({});
  }
  function loadOrLedger() {
    try {
      const l = JSON.parse(fs.readFileSync(orLedgerPath, 'utf8'));
      if (validOrLedger(l)) return { a: l.a, b: l.b, lists: l.lists, booked: l.booked, cancelled: l.cancelled };
    } catch (e) { /* missing or broken: start from the prior */ }
    return engine.orLedgerInit();
  }
  // Write a temp file, fsync it, then rename it over the old one: a crash leaves the old file or the new one, never half.
  function writeAtomic(file, obj) {
    const tmp = file + '.tmp';
    const fd = fs.openSync(tmp, 'w');
    try { fs.writeSync(fd, JSON.stringify(obj)); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    fs.renameSync(tmp, file);
  }
  function saveLedger() { writeAtomic(ledgerPath, ledger); }
  function saveOrLedger() { writeAtomic(orLedgerPath, orLedger); }
  function bump() {
    version++;
    if (onChange && !notifyScheduled) {
      notifyScheduled = true;
      setImmediate(() => { notifyScheduled = false; try { onChange(version); } catch (e) { /* a listener must not break state */ } });
    }
  }
  function cancelTimer() { if (timer) { clearTimeout(timer); timer = null; } }
  // A batch that never completes is still shown: recompute 400 ms after its last message.
  function partial(reason) {
    cancelTimer();
    partialReason = reason;
    timer = setTimeout(() => { timer = null; recompute(partialReason); }, PARTIAL_MS);
    if (timer.unref) timer.unref();
  }

  // Ids never repeat within a run: S (calls), L (OR lists) and C (census batches) continue, via the inbox, across restarts; /reset starts them again at 001.
  function nextId(prefix, receiverMax) {
    const n = Math.max(Number(receiverMax) || 0, lastIssued[prefix]) + 1;
    lastIssued[prefix] = n;
    return prefix + String(n).padStart(3, '0');
  }
  function nextSignalId(receiverMax) { return nextId('S', receiverMax); }

  function censusNow() { return CENSUS_BASE + census.admitted - census.discharged - census.transferred_out; }

  // Messages that are valid on their own but contradict what the state already holds.
  function stateRefusal(kind, r) {
    if (kind === 'prealert') {
      const ex = signals.find((s) => s.id === r.signalId);
      if (ex && (ex.total !== r.total || ex.cause !== r.cause || ex.eta_min !== r.etaMin)) return { code: 'SIGNAL_MISMATCH', reason_ar: SIGNAL_MISMATCH };
    } else if (kind === 'orlist') {
      const ex = orLists.find((l) => l.id === r.listId);
      if (ex && ex.total !== r.total) return { code: 'LIST_MISMATCH', reason_ar: LIST_MISMATCH };
    } else if (kind === 'census') {
      const ex = censusUpdates.find((b) => b.id === r.batchId);
      if (ex && ex.total !== r.total) return { code: 'BATCH_MISMATCH', reason_ar: BATCH_MISMATCH };
      if (r.event === 'DISCHARGE' && censusNow() < 1) return { code: 'CENSUS_NEGATIVE', reason_ar: CENSUS_NEGATIVE };
      if (r.event === 'ADMIT' && censusNow() + 1 > CENSUS_MAX) return { code: 'CENSUS_MAX', reason_ar: CENSUS_TOO_HIGH };
    } else if (kind === 'prealert_cancel') {
      const ex = signals.find((s) => s.id === r.signalId);
      if (!ex) return { code: 'SIGNAL_UNKNOWN', reason_ar: SIGNAL_UNKNOWN };
      if (ex.arrived !== null) return { code: 'SIGNAL_CLOSED', reason_ar: SIGNAL_CLOSED };
    }
    return null;
  }

  function onHl7(r) {
    const at = isoAmman(r.at);
    const kind = r.kind || (r.code === 'AA' ? 'prealert' : null);
    const refusal = r.code === 'AA' && r.counted ? stateRefusal(kind, r) : null;
    const aa = r.code === 'AA' && !refusal;
    const row = {
      control_id: r.controlId || null, type: r.type || null, kind: kind || null,
      triage: kind === 'prealert' ? (r.triage || null) : null,
      ack: aa ? 'AA' : 'AR', counted: aa && !!r.counted, duplicate: !!r.duplicate, at,
      signal_id: kind === 'prealert' || kind === 'prealert_cancel' ? (r.signalId || null) : null,
      batch_id: kind === 'orlist' ? (r.listId || null) : (kind === 'census' ? (r.batchId || null) : null),
      op_type: kind === 'orlist' ? (r.opType || null) : null,
      census_event: kind === 'census' ? (r.event || null) : null,
      index: r.index == null ? null : r.index, total: r.total == null ? null : r.total,
      reason_ar: refusal ? refusal.reason_ar : (r.reason_ar || null)
    };
    if (aa) row.raw = r.raw; else row.segments = refusal ? SEGMENTS_OF[kind].slice() : (r.segments || null);
    hl7Recent.unshift(row);
    if (hl7Recent.length > 30) hl7Recent.length = 30;
    lastMessageAt = at;
    log.append('hl7', {
      control_id: row.control_id, type: row.type, kind: row.kind, triage: row.triage, ack: row.ack, counted: row.counted,
      duplicate: row.duplicate, reason_code: refusal ? refusal.code : (r.reason_code || null)
    });
    bump();
    if (refusal) {
      const e = new Error('refused by state');
      e.code = refusal.code; e.reason_ar = refusal.reason_ar;
      throw e;
    }
    if (!(aa && r.counted)) return;
    lastDataAt = at;
    if (kind === 'prealert') countPrealert(r, at);
    else if (kind === 'orlist') countOrOp(r, at);
    else if (kind === 'census') countCensus(r, at);
    else if (kind === 'prealert_cancel') countCancel(r, at);
  }

  function countPrealert(r, at) {
    let sig = signals.find((s) => s.id === r.signalId);
    if (!sig) {
      // a corrected call names the one it replaces in the cancel that came first (ZPC-3)
      const old = signals.find((s) => s.replaced_by === r.signalId);
      sig = {
        id: r.signalId, received_at: at, counts: { red: 0, yellow: 0, green: 0 }, total: r.total, cause: r.cause, eta_min: r.etaMin, acks_aa: 0, arrived: null,
        status: 'active', ack_at: null, replaces: old ? old.id : null, replaced_by: null, cancelled_at: null
      };
      signals.push(sig);
    }
    sig.counts[r.triage]++;
    sig.acks_aa++;
    if (sig.acks_aa === sig.total) { sig.ack_at = isoAmman(new Date()); recompute('prealert'); } else partial('prealert_partial');
  }
  // Fix plan §6: a cancel (ADT^A27) takes the call out of the forecast; an update is a cancel plus a new call.
  function countCancel(r, at) {
    const sig = signals.find((s) => s.id === r.signalId);
    if (!sig) return;
    const update = r.cancelReason === 'UPDATE';
    sig.status = update ? 'replaced' : 'cancelled';
    sig.cancelled_at = at;
    if (update) sig.replaced_by = r.replacedBy || null;
    // an update's new call follows at once: one recompute when it is complete (or 400 ms after this, if it never is)
    if (update) partial('prealert_update'); else recompute('prealert_cancel');
  }
  const isActive = (s) => !s.status || s.status === 'active';
  function activeSignals() { return signals.filter(isActive); }
  function countOrOp(r, at) {
    let l = orLists.find((x) => x.id === r.listId);
    if (!l) {
      l = { id: r.listId, received_at: at, total: r.total, acks_aa: 0, cancelled: null, reconciled_at: null, corrections: [], ops: [] };
      orLists.push(l);
    }
    l.ops.push({ n: r.index, type: r.opType, start: r.start, duration_min: r.durationMin });
    l.ops.sort((a, b) => a.n - b.n);
    l.acks_aa++;
    if (l.acks_aa === l.total) recompute('orlist'); else partial('orlist_partial');
  }
  function countCensus(r, at) {
    let b = censusUpdates.find((x) => x.id === r.batchId);
    if (!b) {
      b = { id: r.batchId, received_at: at, admitted: 0, discharged: 0, total: r.total, acks_aa: 0 };
      censusUpdates.push(b);
    }
    if (r.event === 'ADMIT') { b.admitted++; census.admitted++; } else { b.discharged++; census.discharged++; }
    b.acks_aa++;
    if (b.acks_aa === b.total) recompute('census'); else partial('census_partial');
  }

  function prevView(s) {
    return {
      p10: s.p10, p50: s.p50, p80: s.p80, p90: s.p90, nurses_needed: s.nurses_needed, gap: s.gap,
      p_short: s.p_short, p_short_plus1: s.p_short_plus1, short_count: s.short_count, roster: s.roster, hist: s.hist,
      staffed_beds: s.staffed_beds, p_enough: s.p_enough
    };
  }

  // The first 15:00 shift on the day after the clock date: "tomorrow afternoon", when the scripted operations are over.
  function tomorrowAfternoonKey() {
    const a = new Date(clock.getTime() + engine.TZ_OFFSET_MIN * 60000);
    const t = new Date(Date.UTC(a.getUTCFullYear(), a.getUTCMonth(), a.getUTCDate() + 1));
    return pad(t.getUTCDate()) + '/' + pad(t.getUTCMonth() + 1) + ' 15:00';
  }
  function orEffect(shifts) {
    if (!orLists.length) return null;
    const key = tomorrowAfternoonKey();
    const sh = shifts.find((s) => s.shift_key === key);
    if (!sh) return null;
    return {
      list_id: orLists[orLists.length - 1].id, shift_key: key, label_ar: sh.weekday_ar + ' ' + sh.date_dmy + ' · ' + sh.start,
      label_en: sh.weekday_en + ' ' + sh.date_dmy + ' · ' + sh.start, added_mean: sh.or_added
    };
  }

  /* Contract §3.1: planned cover (approved or assigned, not yet confirmed) re-counted on the same futures. The roster
     itself (`roster`) is the confirmed one: base + confirmed extras. */
  function plannedExtraOf(key) {
    return requests.filter((q) => q.shift_key === key && OPEN_REQ.includes(q.status)).reduce((a, q) => a + q.extra, 0);
  }
  function plannedFields(r, i, roster) {
    const key = r.shifts[i].dmy + ' ' + r.shifts[i].start;
    const planned = plannedExtraOf(key);
    const rp = roster + planned;
    const staffed = Math.min(r.params.capacity, rp * r.params.ratio);
    return {
      confirmed_extra: extras[key] || 0, planned_extra: planned, roster_planned: rp, staffed_beds_planned: staffed,
      p_short_planned: engine.shortShare(r.totals[i], staffed)
    };
  }
  // After an approval, an assignment or a cancel: only the planned cover moves; the forecast and the roster stay.
  function refreshPlanned() {
    if (!forecast || !lastRun) return;
    forecast.shifts.forEach((s, i) => Object.assign(s, plannedFields(lastRun, i, s.roster)));
  }
  /* Planning preview (fix plan §7): the nurses each level would ask for, from the same futures (no new run). */
  function buildPlanningPreview(r) {
    const sorted = r.totals.map((t) => Array.prototype.slice.call(t).sort((a, b) => a - b));
    const at = (level) => sorted.map((arr) => engine.nursesFor(r1(engine._rng.quantile(arr, level)), r.params));
    const cur = at(settings.level);
    return LEVELS.map((level) => {
      const nurses = at(level);
      return { level, label: 'P' + Math.round(level * 100), nurses, changed: nurses.filter((n, i) => n !== cur[i]).length, current: level === settings.level };
    });
  }

  function buildForecast(r) {
    const tonight = engine.tonightIndex(r.shifts);
    const levelLabel = 'P' + Math.round(r.level * 100);
    const shifts = r.shifts.map((s, i) => Object.assign({
      weekday_ar: s.weekday, weekday_en: text.weekdayEn(s.weekday), date_dmy: s.dmy, start: s.start, end: s.end, is_tonight: i === tonight,
      shift_key: s.dmy + ' ' + s.start, off_min: s.offMin, roster_extra: extras[s.dmy + ' ' + s.start] || 0,
      p10: s.p10, p50: s.p50, p80: s.plan, p90: s.p90, mean: s.mean, roster: s.roster, staffed_beds: s.staffedBeds,
      nurses_needed: s.nurses, gap: s.gap, over_capacity: s.overCapacity,
      or_added: typeof s.orAdded === 'number' ? s.orAdded : 0,
      // Night build §4.2: the odds of a shortfall and the whole distribution, straight from the futures.
      p_short: s.pShort, p_short_plus1: s.pShortPlus1, p_no_free: s.pNoFree, p_over_cap: s.pOverCap, short_count: s.shortCount, hist: s.hist,
      p_enough: s.pEnough, p_enough_plus1: s.pEnoughPlus1, roster_plus1: s.roster + 1, staffed_beds_plus1: s.staffedBedsPlus1,
      status_ar: statusAr(s.gap), status_en: text.statusEn(s.gap),
      action_line_ar: 'العناية المركزة، ' + s.weekday + ' ' + s.dmy + ' من ' + s.start + ' حتى ' + s.end +
        ': الحاجة ' + nursesAr(s.nurses) + ' بمستوى ' + levelLabel + '، وعلى الجدول ' + s.roster + '. ' + statusAr(s.gap) + '.',
      action_line_en: 'ICU, ' + text.weekdayEn(s.weekday) + ' ' + s.dmy + ' from ' + s.start + ' to ' + s.end + ': ' +
        text.nursesEn(s.nurses) + ' needed at ' + levelLabel + ', ' + s.roster + ' on the roster. ' + text.statusEn(s.gap) + '.',
      // addendum 1: bed_odds[k] = share of the futures needing at least k beds (k = 1..20, [0] = null)
      bed_odds: s.bedOdds.slice(),
      // §7 item 9 (contract §3.6): the balances the pages print, and where the census comes from (same futures)
      nurse_balance: s.roster - s.nurses, bed_balance: s.staffedBeds - Math.ceil(s.plan - 1e-9),
      sources: { current: s.sources.current, routine: s.sources.routine, signals: s.sources.signals.map((x) => ({ id: x.id, mean: x.mean })),
        or_list: s.sources.orList, total: s.sources.total, staffed: s.sources.staffed }
    }, plannedFields(r, i, s.roster)));
    return { computed_at: isoAmman(new Date()), ms: r.ms, futures: r.futures, level: r.level, seed: r.params.seed, level_label: levelLabel, shifts,
      paths: r.paths.map((p) => p.slice()),
      summary: { short: shifts.filter((x) => x.gap > 0).length, enough: shifts.filter((x) => x.gap <= 0).length },
      or_effect: orEffect(shifts) };
  }

  /* ---- Night build §4.2: engine runs for contributions and what-if, cached by their inputs ---- */
  function engineParams(censusValue) {
    const p = { census: censusValue, level: settings.level };
    UNIT_KEYS.forEach((k) => { p[k] = settings[k]; });
    return p;
  }
  // A cancelled or replaced call is out of the forecast (fix plan §6).
  function sigsForEngine(list) { return list.filter(isActive).map((s) => ({ id: s.id, counts: s.counts, total: s.total, etaMin: s.eta_min, atMin: 0, arrived: s.arrived })); }
  function moreFor(lists) { return lists.length ? { orLists: orListsForEngine(lists), orLedger: { a: orLedger.a, b: orLedger.b } } : undefined; }
  // `fresh`: the main forecast is always computed anew, so its timing is real; the extra runs may come from the cache.
  function run(params, sigs, ex, more, fresh) {
    const key = JSON.stringify([params, sigs, [ledger.a, ledger.b], ex || {}, more ? [more.orLists, more.orLedger] : null]);
    const hit = fresh ? null : runs.get(key);
    if (hit) { runs.delete(key); runs.set(key, hit); return hit; }
    runs.delete(key);
    const r = engine.forecast(params, sigs, ledger, clock, ex, more);
    runs.set(key, r);
    if (runs.size > 16) runs.delete(runs.keys().next().value);
    return r;
  }
  const point = (r, i, staffed) => ({ mean: r.shifts[i].mean, p80: r.shifts[i].plan, p_short: engine.shortShare(r.totals[i], staffed) });
  const delta = (a, b) => ({ mean: r1(a.mean - b.mean), p80: r1(a.p80 - b.p80), p_short: r1(a.p_short - b.p_short) });

  /* «ليش تغيّر الرقم»: what moved each shift, in beds (mean and P80) and in shortfall points.
     Signals are measured at the roster before any decision: each one is the run with everything minus the run
     without it (common random numbers keep this clean), and what they do together beyond their sum is the
     interaction. Decisions follow in order (transfers, then each approved nurse), so the steps add up exactly to
     the number on screen. */
  function buildContrib(main) {
    const S = main.shifts.length;
    const keys = main.shifts.map((s) => s.dmy + ' ' + s.start);
    const extraOf = (i) => extras[keys[i]] || 0;
    const staffedWith = (i, extra) => Math.min(main.params.capacity, (main.shifts[i].roster - extraOf(i) + extra) * main.params.ratio);
    const orig = keys.map((_, i) => staffedWith(i, 0));
    const base = run(engineParams(CENSUS_BASE), [], {}, undefined);
    const sigCensus = CENSUS_BASE + census.admitted - census.discharged;
    const withSignals = census.transferred_out ? run(engineParams(sigCensus), sigsForEngine(signals), {}, moreFor(orLists)) : main;
    const pts = (r, staffed) => keys.map((_, i) => point(r, i, staffed[i]));
    const B = pts(base, orig), W = pts(withSignals, orig);
    const items = [];
    const add = (id, kind, group, labels, d) => items.push({ id, kind, group, label_ar: labels[0], label_en: labels[1], d });
    activeSignals().forEach((s) => {
      const r = run(engineParams(sigCensus), sigsForEngine(signals.filter((x) => x !== s)), {}, moreFor(orLists));
      const without = pts(r, orig);
      const cause = message.CAUSES.find((c) => c.code === s.cause);
      add(s.id, 'call', 'signal', [
        'نداء ' + (cause ? cause.label_ar : s.cause) + ' ' + s.id + ' · ' + s.total + ' مصابين',
        'Call ' + s.id + ' · ' + (text.CAUSE_EN[s.cause] || s.cause) + ' · ' + s.total + ' injured'
      ], W.map((w, i) => delta(w, without[i])));
    });
    orLists.forEach((l) => {
      const r = run(engineParams(sigCensus), sigsForEngine(signals), {}, moreFor(orLists.filter((x) => x !== l)));
      const without = pts(r, orig);
      add(l.id, 'orlist', 'signal', ['قائمة العمليات ' + l.id + ' · ' + l.total + ' عمليات', 'OR list ' + l.id + ' · ' + l.total + ' operations'],
        W.map((w, i) => delta(w, without[i])));
    });
    censusUpdates.forEach((b) => {
      const r = run(engineParams(sigCensus - b.admitted + b.discharged), sigsForEngine(signals), {}, moreFor(orLists));
      const without = pts(r, orig);
      add(b.id, 'census', 'signal', ['تحديث الإشغال ' + b.id + ' · دخل ' + b.admitted + ' · خرج ' + b.discharged, 'Census ' + b.id + ' · ' + b.admitted + ' in · ' + b.discharged + ' out'],
        W.map((w, i) => delta(w, without[i])));
    });
    const sum = (group) => keys.map((_, i) => items.filter((x) => x.group === group).reduce((acc, x) => ({
      mean: acc.mean + x.d[i].mean, p80: acc.p80 + x.d[i].p80, p_short: acc.p_short + x.d[i].p_short
    }), { mean: 0, p80: 0, p_short: 0 }));
    const sigSum = sum('signal');
    const interaction = W.map((w, i) => delta(delta(w, B[i]), sigSum[i]));
    // Decisions: transfers that left lower this ICU's census (needs a run), then each confirmed nurse raises the roster.
    const T = pts(main, orig);
    if (census.transferred_out) {
      const done = transfers.filter((t) => MOVED.includes(t.stage));
      add(done.map((t) => t.id).join('·'), 'transfers', 'decision', [
        'نقل ' + census.transferred_out + ' إلى مستشفى آخر', 'Transfer of ' + census.transferred_out + ' to another hospital'
      ], T.map((t, i) => delta(t, W[i])));
    }
    const given = keys.map(() => 0);
    requests.filter((q) => DONE_REQ.includes(q.status)).slice().reverse().forEach((q) => {
      const i = keys.indexOf(q.shift_key);
      const d = keys.map(() => ({ mean: 0, p80: 0, p_short: 0 }));
      if (i >= 0) {
        const before = engine.shortShare(main.totals[i], staffedWith(i, given[i]));
        given[i] += q.extra;
        const after = engine.shortShare(main.totals[i], staffedWith(i, given[i]));
        d[i] = { mean: 0, p80: 0, p_short: r1(after - before) };
      }
      add(q.id, 'nurse', 'decision', ['ممرض إضافي ' + q.id + ' · ' + q.shift_label_ar, 'Extra nurse ' + q.id + ' · ' + q.shift_label_en], d);
    });
    const total = main.shifts.map((s) => ({ mean: s.mean, p80: s.plan, p_short: s.pShort }));
    return {
      shift_keys: keys,
      base: B.map((x) => ({ mean: x.mean, p80: x.p80, p_short: x.p_short })),
      with_signals: W.map((x) => ({ mean: x.mean, p80: x.p80, p_short: x.p_short })),
      items, interaction, total
    };
  }

  /* What made the numbers move at this input, in words (the alert's cause). */
  function causeOf(reason) {
    const last = (list) => (list.length ? list[list.length - 1] : null);
    const sig = last(activeSignals()), list = last(orLists), batch = last(censusUpdates);
    const causeName = (s) => { const c = message.CAUSES.find((x) => x.code === s.cause); return c ? c.label_ar : s.cause; };
    switch (reason) {
      case 'prealert': case 'prealert_partial': case 'prealert_update':
        return sig ? ['نداء ' + causeName(sig) + ' ' + sig.id + ' · ' + sig.total + ' مصابين', 'Call ' + sig.id + ' · ' + (text.CAUSE_EN[sig.cause] || sig.cause) + ' · ' + sig.total + ' injured', sig.id] : ['نداء إسعاف', 'An ambulance call', null];
      case 'prealert_cancel': return ['إلغاء نداء إسعاف', 'An ambulance call was cancelled', null];
      case 'orlist': case 'orlist_partial':
        return list ? ['قائمة العمليات ' + list.id + ' · ' + list.total + ' عمليات', 'OR list ' + list.id + ' · ' + list.total + ' operations', list.id] : ['قائمة العمليات', 'The OR list', null];
      case 'census': case 'census_partial':
        return batch ? ['تحديث الإشغال ' + batch.id + ' · دخل ' + batch.admitted + ' · خرج ' + batch.discharged, 'Census ' + batch.id + ' · ' + batch.admitted + ' in · ' + batch.discharged + ' out', batch.id] : ['تحديث الإشغال', 'A census update', null];
      case 'reconcile': return ['تسجيل الواصلين من نداء', 'Arrivals recorded for a call', null];
      case 'or_reconcile': case 'or_correct': return ['تسجيل العمليات الملغاة', 'Cancelled operations recorded', null];
      case 'approve': case 'assign': case 'request_cancel': return ['تغطية ممرض مخططة', 'Planned nurse cover', null];
      case 'confirm': return ['تأكيد ممرض إضافي', 'An extra nurse confirmed', null];
      case 'transfer': return ['نقل مريض إلى مستشفى آخر', 'A patient moved to another hospital', null];
      case 'transfer_stage': return ['مرحلة نقل', 'A transfer stage', null];
      case 'settings': return ['تغيير الإعدادات', 'Settings changed', null];
      case 'reconnect': return ['عودة خط حكيم', 'The Hakeem feed is back', null];
      default: return ['توقع بداية العرض', 'The opening forecast', null];
    }
  }

  /* Fix plan §1.4: alerts follow the forecast. After every input, each of the 9 shifts in the 72 hours is checked
     against the session's thresholds (warning 25%, critical 40%): a shift that reaches one opens an alert (new); an
     open alert moves (rising / falling), holds (ongoing) or closes when the risk falls below the warning threshold.
     A closed alert stays in the list as closed, with its times, so an old alert never looks current. */
  function evaluateAlerts(reason) {
    if (!forecast) return;
    const now = isoAmman(new Date());
    const cause = causeOf(reason);
    const newestSig = activeSignals().length ? activeSignals()[activeSignals().length - 1].id : null;
    const push = (a, p, status) => { a.history.push({ at: now, p, status }); if (a.history.length > HISTORY_KEEP) a.history.splice(0, a.history.length - HISTORY_KEEP); };
    forecast.shifts.forEach((s) => {
      const p = s.p_short;
      const sev = p >= settings.urgent ? 'critical' : (p >= settings.warn ? 'warning' : null);
      const open = alerts.find((a) => a.shift_key === s.shift_key && a.status !== 'closed');
      if (!open) {
        if (!sev) return;
        const a = {
          id: 'N' + String(++lastAlertNo).padStart(3, '0'), shift_key: s.shift_key,
          weekday_ar: s.weekday_ar, weekday_en: s.weekday_en, date_dmy: s.date_dmy, start: s.start,
          severity: sev, status: 'new', p_at_trigger: p, p_now: p, p_prev: null, p_planned: s.p_short_planned,
          triggered_at: now, updated_at: now, closed_at: null, owner_role: 'nursing', acked: null,
          cause_ar: cause[0], cause_en: cause[1], history: [],
          // the names the pages used before the fix plan, kept while they move over
          shift_label_ar: s.weekday_ar + ' ' + s.date_dmy + ' · ' + s.start, shift_label_en: s.weekday_en + ' ' + s.date_dmy + ' · ' + s.start,
          level: sev === 'critical' ? 'urgent' : 'warn', p_short: p, threshold: sev === 'critical' ? settings.urgent : settings.warn,
          to: 'nursing', at: now, at_clock: CLOCK_ISO.slice(11, 16), cause: newestSig, acked_at: null, acked_by: null
        };
        push(a, p, 'new');
        alerts.unshift(a);
        log.append('alert', { alert_id: a.id, shift_key: a.shift_key, level: a.level, p_short: p, threshold: a.threshold, cause: a.cause, reason });
        return;
      }
      const prev = open.p_now;
      // the odds if the planned cover is confirmed («9% إذا تأكّد التكليف»)
      open.p_planned = s.p_short_planned;
      if (!sev) {
        Object.assign(open, { status: 'closed', p_prev: prev, p_now: p, p_short: p, updated_at: now, closed_at: now });
        push(open, p, 'closed');
        log.append('alert_close', { alert_id: open.id, shift_key: open.shift_key, p_short: p, reason });
        return;
      }
      const moved = p !== prev;
      const status = p > prev ? 'rising' : (p < prev ? 'falling' : 'ongoing');
      if (sev !== open.severity) {
        // a warning that turns critical asks for a new acknowledgement
        if (sev === 'critical') { open.acked = null; open.acked_at = null; open.acked_by = null; log.append('alert', { alert_id: open.id, shift_key: open.shift_key, level: 'urgent', p_short: p, threshold: settings.urgent, cause: newestSig, reason }); }
        open.severity = sev; open.level = sev === 'critical' ? 'urgent' : 'warn'; open.threshold = sev === 'critical' ? settings.urgent : settings.warn;
      }
      if (moved || open.status !== status) open.updated_at = now;
      Object.assign(open, { status, p_prev: moved ? prev : open.p_prev, p_now: p, p_short: p });
      if (moved) push(open, p, status);
    });
  }
  function alertPolicy() {
    return {
      warn: settings.warn, urgent: settings.urgent, scope_h: 72,
      text_ar: 'تنبيه عندما يبلغ احتمال النقص ' + settings.warn + '% في أي مناوبة خلال 72 ساعة، وحرج من ' + settings.urgent + '%. يُعاد التقييم بعد كل إدخال، ويُغلق التنبيه إذا نزل الاحتمال عن ' + settings.warn + '%.',
      text_en: 'An alert when the odds of a shortfall reach ' + settings.warn + '% on any shift in the next 72 hours, critical from ' + settings.urgent + '%. Re-evaluated after every input; an alert closes when the odds fall below ' + settings.warn + '%.'
    };
  }
  function alertView(a) { return Object.assign({}, a, { acked: a.acked ? Object.assign({}, a.acked) : null, history: a.history.map((h) => Object.assign({}, h)) }); }
  function ackAlert(alertId, role) {
    if (!feedConnected) throw { status: 503, reason_ar: FEED_CUT_REASON, reason_en: FEED_CUT_REASON_EN };
    const a = alerts.find((x) => x.id === alertId);
    if (!a) throw { status: 404, reason_ar: 'لا يوجد تنبيه بهذا الرقم.', reason_en: 'There is no alert with this number.' };
    if (a.acked) throw { status: 409, reason_ar: 'أُكّد هذا التنبيه من قبل.', reason_en: 'This alert was already acknowledged.' };
    const at = isoAmman(new Date());
    a.acked = { role: role || null, at };
    a.acked_at = at;
    a.acked_by = role || null;
    log.append('alert_ack', { alert_id: a.id, role: a.acked_by });
    bump();
    return alertView(a);
  }

  /* «ماذا لو»: a forecast for a decision not taken yet. Pure: nothing in the state changes, the event is logged.
     body: { add_call: 1..4 | null, nurse: { shift_key, delta: -1 | 1 } | null, census_delta: -2..2 } */
  function whatif(body) {
    if (!feedConnected || !forecast) throw { status: 503, reason_ar: FEED_CUT_REASON, reason_en: FEED_CUT_REASON_EN };
    const bad = (ar, en) => { throw { status: 400, reason_ar: ar, reason_en: en }; };
    const call = body.add_call === null || body.add_call === undefined ? null : CALLS.find((c) => c.n === body.add_call);
    if (body.add_call !== null && body.add_call !== undefined && !call) bad('النداء يجب أن يكون من 1 إلى 4.', 'The call must be 1 to 4.');
    const cd = body.census_delta === undefined || body.census_delta === null ? 0 : body.census_delta;
    if (!Number.isInteger(cd) || cd < -2 || cd > 2) bad('تغيير الإشغال يجب أن يكون من −2 إلى +2.', 'The census change must be −2 to +2.');
    const now = censusNow();
    if (now + cd < 0 || now + cd > CENSUS_MAX) bad(CENSUS_NEGATIVE, 'The census cannot go below 0.');
    let nurse = null;
    if (body.nurse !== null && body.nurse !== undefined) {
      const n = body.nurse;
      if (!n || typeof n !== 'object' || Object.keys(n).some((k) => k !== 'shift_key' && k !== 'delta')) bad('الطلب فيه حقل غير معروف.', 'The request has an unknown field.');
      if (n.delta !== -1 && n.delta !== 1) bad('تغيير الممرضين يجب أن يكون −1 أو +1.', 'The nurse change must be −1 or +1.');
      if (!forecast.shifts.some((s) => s.shift_key === n.shift_key)) bad('لا توجد مناوبة بهذا الوقت.', 'There is no shift at this time.');
      nurse = { shift_key: n.shift_key, delta: n.delta };
    }
    const sigs = sigsForEngine(signals);
    if (call) sigs.push({ counts: { red: call.red, yellow: call.yellow, green: call.green }, total: call.red + call.yellow + call.green, etaMin: call.eta_min, atMin: 0, arrived: null });
    const r = run(engineParams(now + cd), sigs, extras, moreFor(orLists));
    const scenario = r.shifts.map((s, i) => {
      const key = s.dmy + ' ' + s.start;
      const roster = s.roster + (nurse && nurse.shift_key === key ? nurse.delta : 0);
      const staffed = Math.min(r.params.capacity, Math.max(0, roster) * r.params.ratio);
      return { shift_key: key, p_short: engine.shortShare(r.totals[i], staffed), p80: s.plan, nurses_needed: s.nurses, roster, gap: s.nurses - roster };
    });
    const current = forecast.shifts.map((s) => ({ shift_key: s.shift_key, p_short: s.p_short, p80: s.p80, nurses_needed: s.nurses_needed, roster: s.roster, gap: s.gap }));
    log.append('whatif', { add_call: call ? call.n : null, nurse_shift: nurse ? nurse.shift_key : null, nurse_delta: nurse ? nurse.delta : null, census_delta: cd });
    return {
      scenario: scenario.map((x, i) => Object.assign(x, { d_p_short: r1(x.p_short - current[i].p_short), d_need: x.nurses_needed - current[i].nurses_needed })),
      current, applied: { add_call: call ? call.n : null, nurse, census_delta: cd }
    };
  }

  /* Admin pages (§5.9): this session's settings. A change recomputes this session only; defaults bring the lock back. */
  function setPlanning(body) {
    const bad = (ar, en) => { throw { status: 400, reason_ar: ar, reason_en: en }; };
    const next = Object.assign({}, settings);
    if (body.restore) { next.level = DEFAULT_SETTINGS.level; next.warn = DEFAULT_SETTINGS.warn; next.urgent = DEFAULT_SETTINGS.urgent; }
    else {
      if (body.level !== undefined) { if (LEVELS.indexOf(body.level) < 0) bad('مستوى التخطيط يجب أن يكون P75 أو P80 أو P90.', 'The planning level must be P75, P80 or P90.'); next.level = body.level; }
      for (const k of ['warn', 'urgent']) if (body[k] !== undefined) { if (!Number.isInteger(body[k]) || body[k] < 5 || body[k] > 95) bad('العتبة يجب أن تكون رقمًا صحيحًا من 5 إلى 95.', 'A threshold must be a whole number from 5 to 95.'); next[k] = body[k]; }
      if (next.warn >= next.urgent) bad('عتبة التنبيه يجب أن تكون أقل من العتبة العاجلة.', 'The warning threshold must be below the urgent one.');
    }
    settings = next;
    log.append('settings', { what: 'planning', level: next.level, warn: next.warn, urgent: next.urgent });
    recompute('settings');
    return settingsView();
  }
  function unitsNext(body) {
    const bad = (ar, en) => { throw { status: 400, reason_ar: ar, reason_en: en }; };
    const next = Object.assign({}, settings);
    if (body.restore) UNIT_KEYS.forEach((k) => { next[k] = DEFAULT_SETTINGS[k]; });
    else {
      for (const k of UNIT_KEYS) {
        if (body[k] === undefined) continue;
        const m = engine.META.find((x) => x.key === k);
        if (!Number.isInteger(body[k]) || body[k] < Math.max(1, m.min) || body[k] > Math.min(60, m.max)) bad('قيمة غير مقبولة: ' + k + '.', 'Value not accepted: ' + k + '.');
        next[k] = body[k];
      }
      if (censusNow() > next.capacity) bad('السعة أقل من عدد المرضى الآن.', 'The capacity is below the patients now.');
    }
    return next;
  }
  /* Fix plan §7 (units & rosters): what a change would do to each shift, before it is applied. Nothing changes. */
  function previewUnits(body) {
    if (!feedConnected || !forecast) throw { status: 503, reason_ar: FEED_CUT_REASON, reason_en: FEED_CUT_REASON_EN };
    const next = unitsNext(body);
    const p = { census: censusNow(), level: next.level };
    UNIT_KEYS.forEach((k) => { p[k] = next[k]; });
    const r = run(p, sigsForEngine(signals), extras, moreFor(orLists));
    const shifts = r.shifts.map((s, i) => {
      const cur = forecast.shifts[i];
      const row = {
        shift_key: cur.shift_key, weekday_ar: cur.weekday_ar, weekday_en: cur.weekday_en, date_dmy: cur.date_dmy, start: cur.start, end: cur.end,
        roster_now: cur.roster, roster_new: s.roster, staffed_beds_now: cur.staffed_beds, staffed_beds_new: s.staffedBeds,
        nurses_needed_now: cur.nurses_needed, nurses_needed_new: s.nurses, gap_now: cur.gap, gap_new: s.gap,
        p_short_now: cur.p_short, p_short_new: s.pShort
      };
      row.changed = row.roster_new !== row.roster_now || row.gap_new !== row.gap_now || row.p_short_new !== row.p_short_now || row.staffed_beds_new !== row.staffed_beds_now;
      return row;
    });
    const unit = {};
    UNIT_KEYS.forEach((k) => { unit[k] = next[k]; });
    return { applied: false, settings: unit, shifts, changed: shifts.filter((x) => x.changed).length };
  }
  function setUnits(body) {
    const next = unitsNext(body);
    settings = next;
    log.append('settings', { what: 'units', capacity: next.capacity, ratio: next.ratio, roster: [next.rosterDay, next.rosterEve, next.rosterNight] });
    recompute('settings');
    return settingsView();
  }
  function settingsView() {
    const v = Object.assign({}, settings);
    v.level_label = 'P' + Math.round(settings.level * 100);
    v.levels = LEVELS.map((l) => ({ value: l, label: 'P' + Math.round(l * 100) }));
    v.defaults = Object.assign({}, DEFAULT_SETTINGS);
    v.is_default = Object.keys(DEFAULT_SETTINGS).every((k) => settings[k] === DEFAULT_SETTINGS[k]);
    return v;
  }

  function orListsForEngine(lists) {
    return (lists || orLists).map((l) => ({
      total: l.total, cancelled: l.cancelled,
      ops: l.ops.map((op) => ({
        n: op.n, q: OR_Q[op.type],
        endMin: (message.parseWall(op.start).getTime() - clock.getTime()) / 60000 + op.duration_min
      }))
    }));
  }

  // Everything the network numbers depend on. A declined suggestion stays hidden until one of these changes.
  function inputsKey() {
    return JSON.stringify([
      signals.map((s) => [s.id, s.acks_aa, s.arrived, s.status]),
      [census.admitted, census.discharged, census.transferred_out],
      orLists.map((l) => [l.id, l.acks_aa, l.cancelled]),
      transfers.filter((t) => t.status === 'approved').map((t) => [t.id, t.stage]),
      extras
    ]);
  }
  // Fix plan §5: a transfer under way (approved, not yet left) holds back a new suggestion, so no patient is offered twice.
  const inFlight = () => transfers.some((t) => t.status === 'approved' && IN_FLIGHT.includes(t.stage));
  const plannedOut = () => transfers.filter((t) => t.status === 'approved' && IN_FLIGHT.includes(t.stage)).reduce((a, t) => a + t.count, 0);

  function buildNetwork(r, now) {
    const v = network.compute({ main: r, censusNow: now, clock, censusIn, futures: engine.M6.networkFutures });
    if (suppressedKey !== null && suppressedKey !== inputsKey()) suppressedKey = null;
    const raw = suppressedKey === null && !inFlight() ? network.suggest(v.hospitals) : null;
    if (!raw) suggestion = null;
    else if (suggestion && suggestion.to === raw.to) suggestion = Object.assign({ id: suggestion.id, proposed_at: suggestion.proposed_at }, raw);
    else suggestion = Object.assign({ id: 'T' + String(++lastTransferNo).padStart(3, '0'), proposed_at: isoAmman(new Date()) }, raw);
    v.suggestion = suggestion ? Object.assign({}, suggestion) : null;
    return v;
  }

  // What made the forecast move last (night build §5.1: «كانت 12% قبل نداء الدفاع المدني»); the console names it.
  const CHANGE_OF = {
    prealert: 'call', orlist: 'orlist', census: 'census', approve: 'nurse', transfer: 'transfer', settings: 'settings', reconcile: 'arrivals', or_reconcile: 'cancellations',
    confirm: 'nurse', prealert_cancel: 'call', prealert_update: 'call', or_correct: 'cancellations'
  };
  /* Decision cards (art direction swap §7): every option's effect on tonight comes from the engine.
     do nothing = the current odds; +1 nurse = p_short_plus1; move one patient out tonight = a what-if with census −1. */
  function buildDecisions(r, now) {
    const i = engine.tonightIndex(r.shifts), sh = r.shifts[i];
    let move = null;
    if (now - 1 >= 0) {
      const w = run(engineParams(now - 1), sigsForEngine(signals), extras, moreFor(orLists));
      move = engine.shortShare(w.totals[i], sh.staffedBeds);
    }
    return {
      shift_key: sh.dmy + ' ' + sh.start, p_short: sh.pShort, p10: sh.p10, p90: sh.p90, roster: sh.roster, need: sh.nurses, gap: sh.gap,
      census_now: now, signals: activeSignals().map((s) => s.id), recommended: sh.gap > 0 ? 'nurse' : 'none',
      options: [{ id: 'none', p_short: sh.pShort }, { id: 'nurse', p_short: sh.pShortPlus1 }, { id: 'move', p_short: move }]
    };
  }

  function recompute(reason) {
    cancelTimer();
    if (!feedConnected) { forecast = null; net = null; contrib = null; return; }
    if (forecast) { previous = forecast.shifts.map(prevView); previousPaths = forecast.paths; }
    const now = censusNow();
    const r = run(engineParams(now), sigsForEngine(signals), extras, moreFor(orLists), true);
    lastRun = r;
    forecast = buildForecast(r);
    engineRunAt = forecast.computed_at;
    forecast.change = CHANGE_OF[reason] && previous ? { kind: CHANGE_OF[reason], reason } : null;
    contrib = buildContrib(r);
    decisions = buildDecisions(r, now);
    net = buildNetwork(r, now);
    planningPreview = buildPlanningPreview(r);
    evaluateAlerts(reason);
    const t = forecast.shifts.find((s) => s.is_tonight);
    log.append('forecast', {
      reason,
      tonight: t ? { p80: t.p80, nurses_needed: t.nurses_needed, roster: t.roster, gap: t.gap, p_short: t.p_short } : null,
      census_now: now,
      ms: forecast.ms
    });
    bump();
  }

  function reconcile(signalId, arrived) {
    const sig = signals.find((s) => s.id === signalId);
    if (!sig) throw { status: 404, reason_ar: 'لا توجد إشارة بهذا الرقم.' };
    if (sig.arrived !== null) throw { status: 409, reason_ar: 'سُجّل وصول هذه الإشارة من قبل.' };
    if (!isActive(sig)) throw { status: 409, reason_ar: 'أُلغيت هذه الإشارة أو استُبدلت، فلا يُسجَّل لها وصول.', reason_en: 'This signal was cancelled or replaced, so no arrivals are recorded for it.' };
    if (!Number.isInteger(arrived) || arrived < 0 || arrived > sig.total) {
      throw { status: 400, reason_ar: 'عدد الواصلين يجب أن يكون رقمًا صحيحًا من 0 إلى ' + sig.total + '.' };
    }
    ledger = engine.ledgerUpdate(ledger, arrived, sig.total);
    saveLedger();
    sig.arrived = arrived;
    log.append('reconcile', { signal_id: sig.id, arrived, total: sig.total, ledger: { a: ledger.a, b: ledger.b } });
    recompute('reconcile');
    return ledgerView();
  }

  // "k of the n booked operations were cancelled": Beta(a + k, b + n − k); the list then uses k/n.
  function reconcileOrList(listId, cancelled) {
    if (!feedConnected) throw { status: 503, reason_ar: FEED_CUT_REASON };
    const l = orLists.find((x) => x.id === listId);
    if (!l) throw { status: 404, reason_ar: 'لا توجد قائمة عمليات بهذا الرقم.' };
    if (l.cancelled !== null) throw { status: 409, reason_ar: 'سُجّل إلغاء هذه القائمة من قبل.' };
    if (!Number.isInteger(cancelled) || cancelled < 0 || cancelled > l.total) {
      throw { status: 400, reason_ar: 'عدد العمليات الملغاة يجب أن يكون رقمًا صحيحًا من 0 إلى ' + l.total + '.' };
    }
    orLedger = engine.orLedgerUpdate(orLedger, cancelled, l.total);
    saveOrLedger();
    l.cancelled = cancelled;
    l.reconciled_at = isoAmman(new Date());
    log.append('or_reconcile', { list_id: l.id, cancelled, total: l.total, or_ledger: { a: orLedger.a, b: orLedger.b } });
    recompute('or_reconcile');
    return orLedgerView();
  }
  /* Fix plan §1.3: a recorded count can be corrected later, with a reason code; the ledger takes the difference and
     the correction is logged and kept on the list. */
  function correctOrList(listId, cancelled, reason, role) {
    if (!feedConnected) throw { status: 503, reason_ar: FEED_CUT_REASON, reason_en: FEED_CUT_REASON_EN };
    const l = orLists.find((x) => x.id === listId);
    if (!l) throw { status: 404, reason_ar: 'لا توجد قائمة عمليات بهذا الرقم.', reason_en: 'There is no OR list with this number.' };
    if (!OR_CORRECTION_REASONS.includes(reason)) throw { status: 400, reason_ar: 'سبب التصحيح يجب أن يكون: خطأ إدخال أو تحديث من غرفة العمليات أو إلغاء متأخر.', reason_en: 'The reason must be entry_error, or_update or late_cancel.' };
    if (!Number.isInteger(cancelled) || cancelled < 0 || cancelled > l.total) {
      throw { status: 400, reason_ar: 'عدد العمليات الملغاة يجب أن يكون رقمًا صحيحًا من 0 إلى ' + l.total + '.', reason_en: 'The cancelled count must be a whole number from 0 to ' + l.total + '.' };
    }
    if (l.cancelled === null) throw { status: 409, reason_ar: 'لم يُسجَّل إلغاء هذه القائمة بعد، فلا شيء يُصحَّح.', reason_en: 'No count was recorded for this list yet, so there is nothing to correct.' };
    if (l.cancelled === cancelled) throw { status: 409, reason_ar: 'العدد المسجّل هو نفسه.', reason_en: 'That is already the recorded count.' };
    const from = l.cancelled;
    orLedger = engine.orLedgerCorrect(orLedger, from, cancelled);
    saveOrLedger();
    l.cancelled = cancelled;
    const c = { at: isoAmman(new Date()), from, to: cancelled, reason, role: role || null };
    l.corrections.push(c);
    log.append('or_correct', { list_id: l.id, from, to: cancelled, reason, total: l.total, or_ledger: { a: orLedger.a, b: orLedger.b } });
    recompute('or_correct');
    return { or_ledger: orLedgerView(), correction: Object.assign({}, c) };
  }

  // Checked by the API before the messages are built: the census can never go below 0.
  function checkCensus(admit, discharge) {
    const now = censusNow();
    if (discharge > now + admit) throw { status: 400, reason_ar: CENSUS_NEGATIVE };
    if (now + admit > CENSUS_MAX) throw { status: 400, reason_ar: CENSUS_TOO_HIGH };
  }
  function censusBatch(id) { const b = censusUpdates.find((x) => x.id === id); return b ? Object.assign({}, b) : null; }

  function decideTransfer(transferId, decision, role) {
    if (!feedConnected) throw { status: 503, reason_ar: FEED_CUT_REASON };
    if (!suggestion || suggestion.id !== transferId) throw { status: 404, reason_ar: 'لا يوجد اقتراح نقل بهذا الرقم.' };
    if (decision !== 'approve' && decision !== 'decline') throw { status: 400, reason_ar: 'القرار يجب أن يكون موافقة أو رفضًا.' };
    const s = suggestion;
    if (decision === 'approve' && censusNow() - plannedOut() < s.count) throw { status: 409, reason_ar: 'لا يوجد في هذه العناية مريض لنقله.' };
    /* Fix plan §5: approval is not execution. An approved transfer waits for the receiving hospital
       (awaiting_receiver); the census moves only when the patient leaves (/transfers/advance → departed). */
    const at = isoAmman(new Date());
    const approve = decision === 'approve';
    const rec = {
      id: s.id, from: s.from, to: s.to, to_name_ar: s.to_name_ar, to_name_en: s.to_name_en, count: s.count, travel_min: s.travel_min,
      reason_ar: s.reason_ar, reason_en: s.reason_en, horizon: s.horizon,
      status: approve ? 'approved' : 'declined', decided_at: at, stage: approve ? 'awaiting_receiver' : 'cancelled',
      history: [{ stage: 'proposed', at: s.proposed_at || at, role: null }, { stage: approve ? 'awaiting_receiver' : 'cancelled', at, role: role || 'beds' }]
    };
    transfers.unshift(rec);
    suggestion = null;
    log.append('transfer', { transfer_id: s.id, to: s.to, count: s.count, decision, stage: rec.stage });
    if (!approve) suppressedKey = inputsKey();
    if (net) net = Object.assign({}, net, { suggestion: null });
    evaluateAlerts('transfer_stage');
    bump();
    return transferView(rec);
  }
  function transferView(t) {
    return Object.assign({}, t, {
      stage_ar: STAGE_LABEL[t.stage][0], stage_en: STAGE_LABEL[t.stage][1],
      next: t.status === 'approved' ? STAGE_NEXT[t.stage].slice() : [],
      planned: t.status === 'approved' && IN_FLIGHT.includes(t.stage),
      history: t.history.map((h) => Object.assign({}, h))
    });
  }
  // One step along the stages, or a cancel before the patient leaves. The census changes at «غادر» only.
  function advanceTransfer(transferId, to, role) {
    if (!feedConnected) throw { status: 503, reason_ar: FEED_CUT_REASON, reason_en: FEED_CUT_REASON_EN };
    const t = transfers.find((x) => x.id === transferId);
    if (!t) throw { status: 404, reason_ar: 'لا يوجد نقل بهذا الرقم.', reason_en: 'There is no transfer with this number.' };
    if (typeof to !== 'string' || !STAGES.includes(to)) throw { status: 400, reason_ar: 'المرحلة غير معروفة.', reason_en: 'Unknown stage.' };
    if (t.status !== 'approved' || !STAGE_NEXT[t.stage].includes(to)) {
      throw { status: 409, reason_ar: 'لا يمكن الانتقال إلى هذه المرحلة الآن: النقل في مرحلة «' + STAGE_LABEL[t.stage][0] + '».', reason_en: 'This stage is not next: the transfer is at «' + STAGE_LABEL[t.stage][1] + '».' };
    }
    if (to === 'departed' && censusNow() < t.count) throw { status: 409, reason_ar: 'لا يوجد في هذه العناية مريض لنقله.', reason_en: 'There is no patient in this ICU to move.' };
    const at = isoAmman(new Date());
    t.stage = to;
    t.history.push({ stage: to, at, role: role || 'beds' });
    if (to === 'cancelled') t.status = 'cancelled';
    log.append('transfer_stage', { transfer_id: t.id, to: t.to, count: t.count, stage: to });
    if (to === 'departed') {
      census.transferred_out += t.count;
      censusIn[t.to] = (censusIn[t.to] || 0) + t.count;
      recompute('transfer');
    } else {
      // a cancelled transfer no longer holds the suggestion back: the network is read again (the forecast is unchanged)
      if (to === 'cancelled' && lastRun && forecast) net = buildNetwork(lastRun, censusNow());
      evaluateAlerts('transfer_stage');
      bump();
    }
    return transferView(t);
  }

  function setFeed(connected) {
    connected = !!connected;
    if (connected === feedConnected) return;
    feedConnected = connected;
    feedChangedAt = isoAmman(new Date());
    log.append('feed', { connected });
    if (!connected) { cancelTimer(); forecast = null; net = null; contrib = null; decisions = null; bump(); } else recompute('reconnect');
  }

  // The caller has already reconnected the feed, and runs recompute('reset') afterwards.
  function reset() {
    cancelTimer();
    // After a reset the numbering starts again: S001, L001, C001, R001, T001, N001 (the receiver forgets its inbox ids too).
    lastIssued.S = 0; lastIssued.L = 0; lastIssued.C = 0;
    lastRequestNo = 0; lastTransferNo = 0; lastAlertNo = 0;
    signals = [];
    hl7Recent = [];
    ledger = engine.ledgerInit({});
    saveLedger();
    requests = [];
    extras = {};
    census = { admitted: 0, discharged: 0, transferred_out: 0 };
    censusUpdates = [];
    orLists = [];
    orLedger = engine.orLedgerInit();
    saveOrLedger();
    transfers = [];
    suggestion = null;
    suppressedKey = null;
    censusIn = {};
    net = null;
    previous = null;
    previousPaths = null;
    decisions = null;
    forecast = null;
    contrib = null;
    alerts = [];
    lastRun = null;
    planningPreview = null;
    lastDataAt = null;
    engineRunAt = null;
    settings = Object.assign({}, DEFAULT_SETTINGS);
    clock = CLOCK;
    if (!feedConnected) { feedConnected = true; feedChangedAt = isoAmman(new Date()); log.append('feed', { connected: true }); }
    log.append('reset', {});
    bump();
  }

  /* ---- Fix plan §5: a nurse request follows real steps. pending → approved (planned cover «مخطط») → assigned
     (a qualified nurse from the pool) → confirmed (the roster rises: `extras`, and the forecast is recomputed) →
     on_shift; or declined, or cancelled before confirmation. ---- */
  const QUALS = NURSE_POOL.quals, POOLS = NURSE_POOL.pools;
  function nurseView(n) {
    return { id: n.id, qual: n.qual, qual_ar: QUALS[n.qual].label_ar, qual_en: QUALS[n.qual].label_en, pool_ar: POOLS[n.pool].label_ar, pool_en: POOLS[n.pool].label_en };
  }
  const nurseShifts = (id) => requests.filter((q) => HELD_REQ.includes(q.status) && q.nurses.includes(id)).map((q) => q.shift_key);
  function nursePoolView() {
    return NURSE_POOL.nurses.map((n) => Object.assign(nurseView(n), { eligible: !!QUALS[n.qual].eligible, assigned: nurseShifts(n.id) }));
  }
  function requestView(q) {
    const nurses = q.nurses.map((id) => nurseView(NURSE_POOL.nurses.find((n) => n.id === id)));
    return Object.assign({}, q, { nurses, nurse: nurses.length ? nurses[0] : null, history: q.history.map((h) => Object.assign({}, h)) });
  }
  function step(q, status, role, note) {
    const n = note || REQ_NOTE[status];
    q.status = status;
    q.history.push({ status, at: isoAmman(new Date()), role: role || null, note_ar: n[0], note_en: n[1] });
  }
  const NO_REQUEST = { status: 404, reason_ar: 'لا يوجد طلب بهذا الرقم.', reason_en: 'There is no request with this number.' };
  function findRequest(requestId) {
    const q = requests.find((r) => r.id === requestId);
    if (!q) throw NO_REQUEST;
    return q;
  }
  function feedOk() { if (!feedConnected) throw { status: 503, reason_ar: FEED_CUT_REASON, reason_en: FEED_CUT_EN_SHORT }; }

  function createRequest(shiftKey, extra, role) {
    if (!feedConnected || !forecast) throw { status: 503, reason_ar: FEED_CUT_REASON, reason_en: FEED_CUT_EN_SHORT };
    const sh = forecast.shifts.find((x) => x.shift_key === shiftKey);
    if (!sh) throw { status: 404, reason_ar: 'لا توجد مناوبة بهذا الوقت.', reason_en: 'There is no shift at this time.' };
    if (!Number.isInteger(extra) || extra < 1 || extra > 5) throw { status: 400, reason_ar: 'عدد الممرضين الإضافيين يجب أن يكون رقمًا صحيحًا من 1 إلى 5.', reason_en: 'The extra nurses must be a whole number from 1 to 5.' };
    if (requests.some((r) => r.shift_key === shiftKey && r.status === 'pending')) throw { status: 409, reason_ar: 'يوجد طلب بانتظار القرار لهذه المناوبة.', reason_en: 'A request for this shift is already waiting for a decision.' };
    const now = new Date();
    const sigs = activeSignals();
    const signalId = sigs.length ? sigs[sigs.length - 1].id : null;
    const req = {
      id: 'R' + String(++lastRequestNo).padStart(3, '0'), shift_key: shiftKey,
      shift_label_ar: sh.weekday_ar + ' ' + sh.date_dmy + ' · من ' + sh.start + ' حتى ' + sh.end,
      shift_label_en: sh.weekday_en + ' ' + sh.date_dmy + ' · ' + sh.start + ' to ' + sh.end,
      unit_ar: 'العناية المركزة', unit_en: 'ICU', requester_role: 'icu', owner_role: 'nursing',
      extra, needed: sh.nurses_needed, roster: sh.roster,
      p_short: sh.p_short, p_short_plus1: sh.p_short_plus1,
      reason_ar: 'الحاجة ' + nursesAr(sh.nurses_needed) + ' والجدول ' + sh.roster + '، واحتمال النقص ' + sh.p_short + '%' + (signalId ? '، بعد النداء ' + signalId : '') + '.',
      reason_en: text.nursesEn(sh.nurses_needed) + ' needed and ' + sh.roster + ' on the roster; odds of a shortfall ' + sh.p_short + '%' + (signalId ? ', after call ' + signalId : '') + '.',
      signal_id: signalId,
      status: 'pending', created_at: isoAmman(now), decided_at: null, history: [], nurses: []
    };
    step(req, 'pending', role || 'icu', extra > 1 ? ['طلب ' + nursesAr(extra) + ' إضافيين', extra + ' extra nurses requested'] : null);
    requests.unshift(req);
    log.append('request', { request_id: req.id, shift_key: shiftKey, extra, needed: req.needed, roster: req.roster, signal_id: req.signal_id });
    bump();
    return requestView(req);
  }

  // Approve raises the planned cover only; the roster and the forecast stay until the assignment is confirmed.
  function decideRequest(requestId, decision, role) {
    const req = findRequest(requestId);
    if (req.status !== 'pending') throw { status: 409, reason_ar: 'اتُّخذ القرار في هذا الطلب من قبل.', reason_en: 'This request was already decided.' };
    if (decision !== 'approve' && decision !== 'decline') throw { status: 400, reason_ar: 'القرار يجب أن يكون موافقة أو رفضًا.', reason_en: 'The decision must be approve or decline.' };
    feedOk();
    step(req, decision === 'approve' ? 'approved' : 'declined', role || 'nursing');
    req.decided_at = isoAmman(new Date());
    log.append('decision', { request_id: req.id, decision, shift_key: req.shift_key, extra: req.extra });
    if (decision === 'approve') { refreshPlanned(); evaluateAlerts('approve'); }
    bump();
    return requestView(req);
  }

  function assignRequest(requestId, nurseId, role) {
    const req = findRequest(requestId);
    feedOk();
    const n = NURSE_POOL.nurses.find((x) => x.id === nurseId);
    if (!n) throw { status: 404, reason_ar: 'لا يوجد ممرض بهذا الرقم في المجمع.', reason_en: 'There is no nurse with this number in the pool.' };
    if (req.status !== 'approved') throw { status: 409, reason_ar: 'لا يُخصَّص ممرض إلا لطلب موافق عليه ينتظر التخصيص.', reason_en: 'A nurse can be assigned only to an approved request that is waiting for one.' };
    if (!QUALS[n.qual].eligible) throw { status: 400, reason_ar: 'هذا الممرض غير مؤهل للعناية الحثيثة.', reason_en: 'This nurse is not qualified for the ICU.' };
    if (nurseShifts(n.id).includes(req.shift_key)) throw { status: 409, reason_ar: 'هذا الممرض مكلّف بمناوبة في الوقت نفسه.', reason_en: 'This nurse is already assigned to a shift at the same time.' };
    req.nurses.push(n.id);
    const v = nurseView(n);
    const full = req.nurses.length >= req.extra;
    const note = [REQ_NOTE.assigned[0] + ': ' + n.id + ' · ' + v.qual_ar + ' · ' + v.pool_ar, REQ_NOTE.assigned[1] + ': ' + n.id + ' · ' + v.qual_en + ' · ' + v.pool_en];
    if (full) step(req, 'assigned', role || 'nursing', note);
    else req.history.push({ status: 'approved', at: isoAmman(new Date()), role: role || 'nursing', note_ar: note[0], note_en: note[1] });
    log.append('request_assign', { request_id: req.id, nurse_id: n.id, shift_key: req.shift_key });
    evaluateAlerts('assign');
    bump();
    return requestView(req);
  }

  function confirmRequest(requestId, role) {
    const req = findRequest(requestId);
    feedOk();
    if (req.status !== 'assigned') throw { status: 409, reason_ar: 'لا يتأكّد التكليف إلا بعد تخصيص ممرض.', reason_en: 'An assignment can be confirmed only after a nurse is assigned.' };
    step(req, 'confirmed', role || 'nursing');
    extras[req.shift_key] = (extras[req.shift_key] || 0) + req.extra;
    log.append('request_confirm', { request_id: req.id, shift_key: req.shift_key, extra: req.extra });
    recompute('confirm');
    return requestView(req);
  }

  function startRequest(requestId, role) {
    const req = findRequest(requestId);
    feedOk();
    if (req.status !== 'confirmed') throw { status: 409, reason_ar: 'لا تبدأ المناوبة إلا بعد تأكيد التكليف.', reason_en: 'The shift can start only after the assignment is confirmed.' };
    step(req, 'on_shift', role || 'icu');
    log.append('request_start', { request_id: req.id, shift_key: req.shift_key });
    bump();
    return requestView(req);
  }

  function cancelRequest(requestId, role) {
    const req = findRequest(requestId);
    feedOk();
    if (!['pending', 'approved', 'assigned'].includes(req.status)) throw { status: 409, reason_ar: 'لا يُلغى الطلب بعد تأكيد التكليف أو إغلاقه.', reason_en: 'A request cannot be cancelled once it is confirmed or closed.' };
    const planned = OPEN_REQ.includes(req.status);
    step(req, 'cancelled', role || 'icu');
    log.append('request_cancel', { request_id: req.id, shift_key: req.shift_key });
    if (planned) { refreshPlanned(); evaluateAlerts('request_cancel'); }
    bump();
    return requestView(req);
  }

  function ledgerView() {
    const mean = engine.ledgerMean(ledger);
    return { a: ledger.a, b: ledger.b, mean, mean_pct: Math.round(mean * 100), calls: ledger.calls, reported: ledger.reported, arrived: ledger.arrived };
  }
  function orLedgerView() {
    const mean = orLedger.a / (orLedger.a + orLedger.b);
    return {
      a: orLedger.a, b: orLedger.b, mean: Math.round(mean * 10000) / 10000, mean_pct: Math.round(mean * 1000) / 10,
      lists: orLedger.lists, booked: orLedger.booked, cancelled: orLedger.cancelled
    };
  }
  function opView(op) {
    const start = message.parseWall(op.start);
    const end = new Date(start.getTime() + op.duration_min * 60000);
    return {
      n: op.n, type: op.type, type_ar: OR_TYPE_AR[op.type], type_en: text.OR_TYPE_EN[op.type], start_key: text.wallKey(start),
      start_label_ar: text.wallLabelAr(start), start_label_en: text.wallLabelEn(start),
      duration_min: op.duration_min, icu_at_label_ar: text.wallLabelAr(end), icu_at_label_en: text.wallLabelEn(end)
    };
  }
  function orScriptView() {
    return hakeem.scriptedOps(clock).map((op, k) => {
      const start = message.parseWall(op.start);
      return { n: k + 1, type: op.type, type_ar: OR_TYPE_AR[op.type], type_en: text.OR_TYPE_EN[op.type], start_label_ar: text.wallLabelAr(start), start_label_en: text.wallLabelEn(start), duration_min: op.durationMin };
    });
  }
  function paramEntries(cfg) {
    return Object.keys(cfg).map((key) => {
      const e = cfg[key];
      return { key, value: e.value, label_ar: e.label_ar, source_ar: e.source_ar, kind: e.kind, range: e.range.slice() };
    });
  }

  /* Contract §3.1 `unit.now`: the shift running at the scenario clock (07:00–15:00, 15:00–23:00 or 23:00–07:00). */
  function unitNow() {
    const hour = network.nowShiftHour(clock);
    const wall = new Date(clock.getTime() + engine.TZ_OFFSET_MIN * 60000);
    let day = Date.UTC(wall.getUTCFullYear(), wall.getUTCMonth(), wall.getUTCDate());
    if (hour === 23 && wall.getUTCHours() < 7) day -= 86400000;
    const startAt = new Date(day + hour * 3600000 - engine.TZ_OFFSET_MIN * 60000);
    const a = text.amman(startAt);
    const end = pad((hour + 8) % 24) + ':00', start = pad(hour) + ':00';
    const roster = hour === 7 ? settings.rosterDay : (hour === 15 ? settings.rosterEve : settings.rosterNight);
    const staffed = Math.min(settings.capacity, roster * settings.ratio), now = censusNow();
    return {
      label_ar: a.weekday + ' ' + a.dmy + ' · من ' + start + ' حتى ' + end, label_en: text.weekdayEn(a.weekday) + ' ' + a.dmy + ' · ' + start + ' to ' + end,
      date_dmy: a.dmy, start, end, roster, staffed_beds: staffed, census: now,
      // contract §3.6: printed as they are (the browser never subtracts or divides)
      free_staffed: staffed - now, occupancy_pct: Math.round(now * 100 / settings.capacity)
    };
  }
  /* Fix plan §1.6: three separate times. The scenario clock (fixed), the last engine run and the last data received
     (both real time); «الليلة» always carries its date. */
  function timesView() {
    const shifts = engine.shiftStarts(clock, 9);
    const t = shifts[engine.tonightIndex(shifts)];
    const w = text.amman(clock);
    const short = (ar) => text.weekdayEn(ar).slice(0, 3);
    return {
      scenario: CLOCK_ISO, scenario_label_ar: 'وقت السيناريو: ' + w.weekday + ' ' + w.dmy + ' · ' + w.hhmm,
      scenario_label_en: 'Scenario time: ' + short(w.weekday) + ' ' + w.dmy + ' · ' + w.hhmm,
      engine_run_at: engineRunAt, data_at: lastDataAt,
      tonight_label_ar: t ? 'الليلة · ' + t.weekday + ' ' + t.dmy : null, tonight_label_en: t ? 'Tonight · ' + short(t.weekday) + ' ' + t.dmy : null
    };
  }
  function signalView(s) {
    return {
      id: s.id, received_at: s.received_at, counts: Object.assign({}, s.counts), total: s.total, cause: s.cause, eta_min: s.eta_min, acks_aa: s.acks_aa, arrived: s.arrived,
      status: s.status, ack_at: s.ack_at, replaces: s.replaces, replaced_by: s.replaced_by, cancelled_at: s.cancelled_at
    };
  }
  function signalOf(id) { const s = signals.find((x) => x.id === id); return s ? signalView(s) : null; }

  function snapshot() {
    const cap = settings.capacity, ratio = settings.ratio;
    const hhmm = isoAmman(clock).slice(11, 16);
    return {
      version, mode: 'SIMULATION', clock: CLOCK_ISO, clock_label_ar: text.wallLabelAr(clock), clock_label_en: text.wallLabelEn(clock),
      times: timesView(),
      hospital: { id: SELF_HOSPITAL.id, name_ar: SELF_HOSPITAL.name_ar, name_en: 'Hospital ' + SELF_HOSPITAL.id },
      unit: {
        name_ar: 'العناية المركزة', name_en: 'ICU', capacity: cap, ratio,
        label_ar: 'العناية المركزة · ' + bedsAr(cap) + ' · ' + ratioAr(ratio), label_en: 'ICU · ' + text.bedsEn(cap) + ' · ' + text.ratioEn(ratio),
        now: unitNow()
      },
      feed: {
        connected: feedConnected, changed_at: feedChangedAt, last_message_at: lastMessageAt,
        stale: !feedConnected, updated_clock: hhmm,
        reason_ar: feedConnected ? null : FEED_CUT_REASON, reason_en: feedConnected ? null : FEED_CUT_REASON_EN
      },
      stop_message_ar: feedConnected ? null : 'انقطع خط حكيم الساعة ' + hhmm + '. توقّف التوقع: لا أرقام حتى يعود الخط، ولا يقبل تبيان إشارات جديدة.',
      stop_message_en: feedConnected ? null : 'The Hakeem feed was cut at ' + hhmm + '. The forecast has stopped: no numbers until the feed is back, and no new signals are accepted.',
      // p_short_delta (art direction swap §5): the change shown in the delta badge, in whole points between the two
      // printed percents, so «+19 نقطة» always matches «31%» and «كان 12%».
      forecast: forecast ? Object.assign({}, forecast, {
        shifts: forecast.shifts.map((s, i) => Object.assign({}, s, {
          p_short_delta: previous && previous[i] ? Number(s.p_short.toFixed(0)) - Number(previous[i].p_short.toFixed(0)) : null
        })),
        previous: previous ? { shifts: previous, paths: previousPaths } : null
      }) : null,
      contrib: contrib ? JSON.parse(JSON.stringify(contrib)) : null,
      decisions: decisions ? JSON.parse(JSON.stringify(decisions)) : null,
      alerts: alerts.map(alertView),
      alert_policy: alertPolicy(),
      settings: settingsView(),
      planning_preview: planningPreview ? planningPreview.map((x) => Object.assign({}, x, { nurses: x.nurses.slice() })) : null,
      calls: CALLS.map((c) => Object.assign({}, c)),
      signals: signals.map(signalView),
      ledger: ledgerView(),
      requests: requests.map(requestView),
      nurse_pool: nursePoolView(),
      // planned_out: approved transfers not yet left («مشروط بالتنفيذ»); the census moves at «غادر» only
      census: { base: CENSUS_BASE, admitted: census.admitted, discharged: census.discharged, transferred_out: census.transferred_out, now: censusNow(), planned_out: plannedOut() },
      census_updates: censusUpdates.map((b) => Object.assign({}, b)),
      or_lists: orLists.map((l) => ({
        id: l.id, received_at: l.received_at, total: l.total, acks_aa: l.acks_aa, cancelled: l.cancelled, reconciled_at: l.reconciled_at,
        corrections: l.corrections.map((c) => Object.assign({}, c)), ops: l.ops.map(opView)
      })),
      or_ledger: orLedgerView(),
      // night build §5.9: where each ledger started, so the reliability page can draw before and after
      ledger_priors: { amb: { a: engine.ledgerInit({}).a, b: engine.ledgerInit({}).b }, or: { a: engine.orLedgerInit().a, b: engine.orLedgerInit().b } },
      or_script: orScriptView(),
      network: net ? JSON.parse(JSON.stringify(net)) : null,
      transfers: transfers.map(transferView),
      params: paramEntries(engine.CONFIG).concat(paramEntries(engine.M6_CONFIG)),
      hl7_recent: hl7Recent.map((r) => Object.assign({}, r)),
      choices: {
        causes: message.CAUSES.map((c) => ({ code: c.code, label_ar: c.label_ar, label_en: text.CAUSE_EN[c.code] })),
        etas: message.ETAS.map((e) => ({ min: e.min, label_ar: e.label_ar, label_en: e.min === 60 ? 'an hour or more' : e.min + ' minutes' })),
        max_per_colour: 60,
        or_types: message.OR_TYPES.map((t) => ({ code: t.code, label_ar: t.label_ar, label_en: text.OR_TYPE_EN[t.code] }))
      },
      log_recent: log.tail(20).reverse()
    };
  }

  function decideCard(body, role) {
    if (!feedConnected) throw { status: 503, reason_ar: FEED_CUT_REASON, reason_en: FEED_CUT_REASON_EN };
    const card = body.card, option = body.option, decision = body.decision;
    if (!['tonight', 'nursing', 'network'].includes(card) || !['none', 'nurse', 'move'].includes(option) || !['approve', 'decline'].includes(decision)) {
      throw { status: 400, reason_ar: 'القرار غير مفهوم.', reason_en: 'The decision could not be read.' };
    }
    const opt = decisions ? decisions.options.find((o) => o.id === option) : null;
    let effect = null;
    // Tonight's approve creates a request; the nursing card decides it (planned cover); the network card approves a
    // transfer, which then waits for the receiving hospital (fix plan §5).
    if (decision === 'approve' && option === 'nurse' && card === 'tonight') effect = { request: createRequest(decisions.shift_key, 1, role || 'icu') };
    else if (card === 'nursing' && option === 'nurse') {
      const q = requests.filter((x) => x.status === 'pending' && x.shift_key === (decisions && decisions.shift_key)).pop();
      if (!q) throw { status: 409, reason_ar: 'لا طلب ممرض ينتظر قرارًا لهذه المناوبة.', reason_en: 'No nurse request is waiting for this shift.' };
      effect = { request: decideRequest(q.id, decision, role || 'nursing') };
    } else if (card === 'network' && option === 'move') {
      if (!suggestion) throw { status: 409, reason_ar: 'لا اقتراح نقل الآن.', reason_en: 'There is no transfer suggestion now.' };
      effect = { transfer: decideTransfer(suggestion.id, decision, role || 'beds') };
    }
    log.append('decision', { card, option, decision, p_short: opt ? opt.p_short : null });
    bump();
    return { card, option, decision, p_short: opt ? opt.p_short : null, effect };
  }

  return {
    get version() { return version; },
    simClock: () => clock,
    nextId, nextSignalId, onHl7, recompute, reconcile, reconcileOrList, checkCensus, censusBatch, decideTransfer,
    createRequest, decideRequest, setFeed, reset, snapshot, stop: cancelTimer,
    whatif, ackAlert, setPlanning, setUnits, settingsView, decideCard,
    // fix plan (Wed 2/12)
    assignRequest, confirmRequest, startRequest, cancelRequest, advanceTransfer, correctOrList, previewUnits, signalOf
  };
}

module.exports = { createState, CLOCK, CLOCK_ISO, bedsAr, ratioAr, nursesAr, statusAr };
