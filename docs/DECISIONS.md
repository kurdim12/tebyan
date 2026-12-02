# Decisions

This file lists where the build fills a gap in `docs/BRIEF.md` or departs from it. Each entry gives the decision, the reason, and whether any number moves. The brief stays the source of truth; this file only explains the choices made inside it.

## Milestone 1 · engine

1. **The calendar runs on Asia/Amman time, not the machine's time zone.**
   - Appendix A reads the laptop's local clock (`getHours`, `getDay`). On a laptop set to UTC or any other zone, it would show different shifts and different numbers.
   - The engine now uses a fixed +03:00 offset; Jordan has been on UTC+3 all year since October 2022.
   - A test checks that offset against the system's own time zone database, and another runs the calendar under UTC and New York time.
   - Numbers: none move. The lock is identical.
2. **The baseline loop runs until every shift is recorded.**
   - Appendix A leaves the last shift at 0 when the clock is not on a :00 or :30 mark; a clock of 09:35 gives Sunday 07:00 a P80 of 0.
   - At 09:30 the random numbers are drawn in exactly the same order as before.
   - Numbers: none move.
3. **`config/params.json` copies Appendix A word for word.**
   - The labels, sources, kinds and ranges are Appendix A's META, unchanged.
   - `step` is dropped, because no parameter is editable in the UI.
   - `seed` is added, with kind `choice`.

## Milestone 2 · HL7

4. **The receiver accepts only what a pre-alert needs.** This enforces rule 1 (no free text in HL7).
   - Segments: MSH, EVN, PV1 and ZPA, each at most once.
   - Sender and receiver must be the registered pair: `EMS-SIM` / `CIVIL-DEFENCE-SIM` sending to `TEBYAN` / `ICU-DEMO`.
   - The signal ID must be `S` + digits, or the simulator's `EMS-YYMMDDHHMMSS-XXXX`.
   - The control ID must be exactly the signal ID + `-` + n.
   - The cause must be one of the five codes, and the ETA a whole number of minutes from 0 to 1440.
   - n/total must satisfy 1 ≤ n ≤ total ≤ 180.
   - Every other field must match a fixed pattern or be empty.

   An accepted message therefore holds only codes, numbers and timestamps: there is no field a name could go in. Anything else is refused with an Arabic reason. The PID and unknown-triage refusals keep Appendix B's exact wording.
5. **A refused message is never stored raw.**
   - It may hold identity data, so it is kept out of `data/inbox.hl7`.
   - Only a sanitized record leaves the receiver: the control ID if it is a safe token, the segment names, and the reason.
   - Accepted messages, which by construction hold counts and codes only, are stored raw with fsync before the ACK.
6. **Deduplication uses MSH-10, plus the patient slot (signal + n/total).**
   - A resend that carries a new control ID is not counted twice.
   - The seen-sets are rebuilt from `data/inbox.hl7` when the server starts, so a restart doesn't cause double counting.
7. **Signal IDs never repeat.**
   - Calls from the console are numbered S001, S002, … and the numbering continues across `/reset` and restarts, picking up from the inbox.
   - The standalone `npm run ems` uses `EMS-YYMMDDHHMMSS-XXXX`.
8. **The timestamps inside HL7 messages (MSH-7, EVN-2) are the real sending time, in Amman time.**
   - They are transport metadata.
   - The model's call time is the simulation clock.
9. **The simulator connects only to 127.0.0.1.** It has no host option, so it cannot make an outbound connection (rule 3).

## Milestone 3 · server

10. **The simulation clock is frozen at Thu 26/11/2026 09:30.** It never ticks, and `/reset` puts it back. Every forecast and every call uses it as "now". Every judge therefore sees exactly the numbers in `tests/lock.json`, whatever the hour.
11. **Two kinds of time.**
    - Event timestamps (log, feed changes, receipts, HL7 rows) are real Amman time, for the audit trail.
    - The stop message's {HH:MM} is the simulation clock (09:30), so it matches the clock in the header.
12. **One recompute per call.**
    - The forecast is recomputed when a call's last message arrives, so `previous` and «قبل آخر إشارة» show the value from before the whole call.
    - A call that never completes is still shown after 400 ms.
    - `previous` changes only when an input changes: a call or a reconcile. A feed cut or reconnect doesn't touch it, and `/reset` clears it.
13. **The server writes all the text, and the console only displays it.** That covers the status line, the action line, the unit header phrase, the ledger percentage and the level label ("P80"), including their Arabic grammar. The console does no arithmetic on any of these.
14. **What survives a restart.** The ledger and the log do, as the brief requires. Calls are not restored; `data/inbox.hl7` keeps their messages, and the presenter runs `/reset` before each judge anyway.
15. **Additions to the brief's `/state` shape.**
    - `unit.label_ar`, `forecast.level_label`, and `status_ar` on each shift;
    - the previous p10/p50/p90/gap;
    - `ledger.mean_pct`;
    - `params[].range`;
    - `choices`, which lists the cause and ETA chips so the console never hardcodes them;
    - `log_recent`, the last 20 lines.
16. **Offline is enforced in the browser too.** Every response carries a Content-Security-Policy that allows only the page's own origin, so a CDN, web font or outside API would be blocked even if one slipped into the code.
17. **Stricter rules for calls.**
    - A message that contradicts earlier messages of the same call (a different total, cause or ETA) is refused.
    - A call can be reconciled only once (409).
18. **Ports and the data folder can be overridden** with `TEBYAN_HTTP_PORT`, `TEBYAN_MLLP_PORT` and `TEBYAN_DATA_DIR`. The defaults stay 8080, 2575 and `data/`.

## Milestone 4 · console

19. **`view.js` builds the whole page.**
    - `index.html` is a bare shell, so a redesign touches only `view.js` and `style.css`, as the brief requires.
    - The network and SSE glue lives in an extra file, `console/app.js`, which builds no DOM.
20. **The chart draws its lines on a `<canvas>`, while every printed number is HTML text over it.**
    - Canvas draws the P10–P90 ribbon, the P80 line, the dashed ghost of the previous forecast, the stepped staffed-beds line and the amber gap ticks.
    - The values above the dots, the axis labels, «الحاجة / الجدول» and the click targets are real HTML (buttons with Arabic labels).
    - Changes glide for 800 ms and stand still under `prefers-reduced-motion`.
    - Canvas needs neither SVG markup nor the SVG namespace, and it reads its colours from the CSS tokens, so `view.js` holds no colour values.
    - The y-scale is fixed from 0.4 × capacity to capacity + 2 (8 to 22 beds), so a call visibly moves the dots instead of rescaling the axis.
    - The 1/12 redesign that introduced this is described in `docs/DESIGN.md`, with screenshots in `docs/screens/`.
21. **Icons are an SVG sprite inserted as markup, with no URL.** Test 13 can therefore stay strict: there is no `http://` anywhere in `console/`, not even the SVG namespace.
22. **The server writes the clock label and the 503 reason.** `/state` gains `clock_label_ar` («الخميس 26/11 · 09:30») and `feed.reason_ar`, the exact 503 sentence while the feed is cut. The console never writes its own date or refusal text.
23. **«قبل آخر إشارة» shows numbers only:** «قبل آخر إشارة: 8 · P80 16», the previous nurses and the previous P80. It needs no Arabic plural rules in the browser.
24. **The log section has a reset button,** «إعادة ضبط العرض (قبل كل لجنة)», so the presenter can run `/reset` between judges without a terminal. It sits inside the collapsed log, away from the main screen.
25. **Numbers must read correctly in right-to-left text.** Inside an Arabic line, "9 / 8", "23:00–07:00" and "13–18" display reversed for anyone reading left to right, which is how judges read numbers. So:
    - nurses vs roster are two labelled lines, «الحاجة 9» and «الجدول 8»;
    - shift times use words, «من 23:00 حتى 07:00»;
    - the P10–P90 range sits in a left-to-right isolate (`<bdi dir="ltr">`), so it always shows "13–18" on one line.
26. **§5b is enforced by tests.** They check:
    - exactly the eleven colour tokens, with no other colour literal;
    - exactly one `box-shadow` (tonight's glow);
    - no gradient, backdrop blur, text shadow or emoji;
    - no web font;
    - no text input anywhere;
    - no `Math.` in the adapter.

## Staffing requests (1/12 evening)

27. **The flow:** the ICU charge nurse sees «ينقص ممرض واحد» for a shift and asks for 1 to 5 extra nurses, by choosing a shift and a number (no free text). Nursing management approves or declines. An approval adds the count to that shift's roster and the engine recomputes, so the gap closes and the status becomes «العدد يكفي». A decline changes only the request's status.
28. **Extras change only the roster, never the bed forecast.** `forecast(params, signals, ledger, now, extras)` takes an optional map of shift key (`dmy + ' ' + start`, e.g. `'26/11 23:00'`) to an integer clamped to 0..20; anything else counts as 0. P10, P50, P80 and P90 are identical with or without extras, and with no extras the output is byte-identical (the lock test proves it).
29. **State and API.**
    - The server keeps `requests` (newest first) and `extras` in memory. `/reset` clears both, while the request counter keeps counting, like signal IDs.
    - `POST /requests` takes `{ shift_key, extra }` and `POST /requests/decide` takes `{ request_id, decision }`. Both return 503 while the feed is cut, and neither echoes request text.
    - `/state` adds `requests`, `forecast.summary` (`short` and `enough`) and, per shift, `shift_key` and `roster_extra`. The console counts nothing itself.
    - The log records `request` and `decision`.

## Milestone 4b · light, four accounts (1/12/2026, evening)

27. **The light palette replaces the dark palette of §5b. This was the owner's decision.**
    - After seeing the dark console, he asked for no dark theme and a complete, easy flow.
    - The eleven tokens keep their roles (page, surface, line, text, text-2, accent, ok, short, and three triage colours), with light values.
    - The §5b bans still hold and are tested: no other colour literal, one shadow, no gradient, glass, emoji or web font.
28. **Four accounts, with no passwords.** Rule 4 of the earlier brief and the simulation framing both rule out credentials, so the role picker is only a choice of screen. All four accounts read the same `/state`.
29. **Staffing requests close the loop.** See "Staffing requests (1/12 evening)" above. The ICU asks and nursing management decides. An approval passes `extras` to the engine, which raises that shift's roster. The bed forecast and the lock never move.
30. **Old superseded items:** items 19–26 describe the first, dark console. Its structure (adapter → view, CSP, sprite icons, bidi rules) carries over, but the page layout and palette are now as described in `docs/DESIGN.md`.
31. **The logo and the brand teal (1/12/2026, evening).**
    - The owner's logo is cut out to `console/logo.png` and `console/favicon.png`. The script and the source file stay outside the project.
    - The accent becomes the logo's teal, #08756F, chosen so text and buttons stay readable on white (5.5:1).
    - "Enough" moves to #237A3B, so the teal accent and the green status stay distinct.
    - Both images are served from `console/`, so the page still loads nothing from outside.

## Addendum 1 (team decisions, 1/12/2026 evening): what was done

The full text is in `docs/ADDENDUM-1.md`.

32. **A (one button, no form): done.**
    - The ambulance account has one button, «حاكِ مكالمة الإسعاف», which sends exactly `{"red":2,"yellow":3,"green":1,"cause":"FIRE","eta_min":30}`. It is defined once, in `adapter.prealertBody()`.
    - After a call whose messages are all AA, the button reads «أُرسلت المكالمة» and stays disabled until `/reset`. This state comes from `/state`, so it survives a page reload.
    - Any failure shows the Arabic reason and leaves the button enabled. A feed cut disables it and shows the 503 reason.
    - A test checks that the body equals the preset, and that `app.js` posts nothing else.
    - The API and `npm run ems` still accept any counts.
33. **B (feed cut and the clock): done.**
    - The feed switch is in the top bar, on every account, and nowhere else.
    - Nothing claims automatic detection; the copy says the cut is manual.
    - `/reconcile` returns 503 while the feed is cut, and the ledger control is disabled.
    - The clock is fixed (item 10). Test 9 now also proves that reconcile is refused while cut and that the clock is unchanged after a cut and a reconnect.
34. **C (not built): confirmed.**
    - There is no «اشرحلي», no LLM call and no API key anywhere in `src/`, `console/`, `config/` or `package.json`.
    - The console does not copy slide 8.
    - **Resolved, 1/12/2026:** C says "the look is 5b" (dark), but the owner confirmed "keep it light". The console stays light in the logo's teal; on the look, C's "5b" is replaced by `docs/DESIGN.md`. Changing the look later would still touch only `console/style.css` and `console/view.js`.
35. **D (order and freeze): noted.**
    - Milestone 6 waits until after the final.
    - Milestone 5 runs on the stage laptop, once the owner has finished the UI/UX: Node 20 or later, a copy of the folder by USB, two cold starts with Wi-Fi off, and test 15 measured there.
    - After milestone 5 is green and the fallback video is recorded, the code is frozen.

## Correction of 1/12/2026, 21:25 (team lead): everything tonight

The correction cancels the freeze in item 35 and moves milestone 6 to tonight. The order is: Addendum 2, milestone 6 (a–c), the owner's UI/UX, then the runbook, the cold starts, the fallback video and the USB zip.

36. **Addendum 2: not received.** It is not on this PC (Downloads and the project were searched on 1/12 at about 21:30). It will be applied as soon as it arrives.
37. **Order changed, and why.**
    - The console redesign (item 38) was half-written when the correction arrived, and the console was broken until it was finished.
    - So the redesign was finished first. Milestone 6's server side was built in parallel by a second agent, under a written contract for the `/state` fields.
    - Milestone 6's console parts then went straight into the new design, instead of being built twice.
38. **Console v3, the owner's UI/UX (delegated to Claude, 1/12/2026 evening).**
    - The owner asked for something "interactive, very clean, not AI-looking".
    - The console is rebuilt as:
      - a product frame: sidebar with five numbered accounts and a live demo path, top bar with the feed switch, status bar;
      - an editorial page style: hairlines instead of cards, one large light numeral per screen;
      - an interactive 9-shift timeline in place of the shift cards and the canvas chart.
    - The tokens change: the page is white and the frame and wells are #F7F8FA; the other nine are unchanged.
    - A fifth account is added for milestone 6: «إدارة الأسرّة» (bed manager).
    - Keyboard: 1–5 open the accounts, 0 the start page; the arrow keys move along the timeline.
    - See `docs/DESIGN.md`.
39. **The demo path is computed, not scripted.** The sidebar's six steps tick off from `/state`:
    - the call made;
    - any request;
    - any approval;
    - an operating list received;
    - any transfer decision;
    - any reconciled call.
    So the presenter always sees the next step, and a reload or `/reset` keeps it truthful.
40. **The deck's slide numbers.** The deck on this PC (v7, 29/11) has no operating-list slide 7 or network slide 10, so milestone 6 follows the written correction, not a slide. Nothing is tuned to the slide's +1.7.
41. **The console's census preset is 2 in and 1 out.**
    - The first contract said 1 in, 2 out. With that, after the call the census is 13: tonight falls back to 8 of 8 and the transfer suggestion disappears, whatever the order on stage.
    - 2 in, 1 out keeps the story whole: tonight stays short, and the suggestion to C stays.
    - The API and `npm run census` still accept any counts.
    - The server-side fixture `state-after-m6.json` keeps 1/2, as built.
42. **Addendum 2 (projector) applied** (full text in `docs/ADDENDUM-2.md`).
    - **Tokens:** the accent, enough and short become mid-tones, so they carry dark text (about 5:1) and still stand 3.5:1 on white: #11978E, #279B57, #C97208. Triage yellow moves to #BD7C03, so a dot is 3.27:1 even on the grey surface.
    - **Statuses:** «ينقص» and «العدد يكفي» are filled pills with dark text and an icon. So are request states, ACKs and the network's bands (room solid green, tight hollow with a 2px outline, short solid amber).
    - **Big numbers** are weight 600 in --text.
    - **The timeline** draws its marks on white: selection is a 4px bar under the column, not a tint. Points are 16px, rings and the capacity line 2px, the staffed line and the short stem 3px.
    - **Colour is never text:** links are dark with a teal underline; icons take their colour through `--ic`.
    - **No glow.** The only shadow is the floating toast's.
    - **The demo path** is hidden by default; the D key (by physical key, any layout) shows it. The account keys also use physical keys, so an Arabic layout works.
    - **Tests:**
      - `tests/contrast.test.js` measures every text and mark pair in `style.css` with the WCAG formula.
      - `tests/stage.test.js` runs /reset then the preset call three times (S001, S002, S003) and checks each run against `tests/lock.json`.
43. **Milestone 6 in the console.**
    - **Accounts:** a fifth account, «إدارة الأسرّة» (`#/beds`, key 4); «التكامل والتدقيق» moves to key 5.
    - **«التكامل»** holds the two simulated Hakeem feeds: the operating list (SIU^S12, one click, empty body) and the census update (ADT A01/A03).
    - **The ICU shows:**
      - the operating list's effect («+2.7 سرير متوقع عند الجمعة 27/11 · 15:00», the engine's mean);
      - the census now and both ledgers;
      - a second reconcile, «كم عملية أُلغيت فعلًا».
    - **Signed numbers** (−2, +1, +2.7) sit in an LTR isolate, so the sign stays on the left inside Arabic text.
    - The server's own decisions are in `docs/M6-NOTES.md`.
44. **`docs/UI_FEATURES.md` is superseded.** It was the brief for an outside designer; the console now follows `docs/DESIGN.md` v3.
45. **Hosted copy on Cloudflare (owner's request, 1/12/2026, about 22:45).** https://tebyan-haac.abdalrhmankurdi12.workers.dev, a Worker on the owner's account (`cloudflare/`).
    - **For sharing a link only.** The stage still runs offline on 127.0.0.1 (rule 3), and the USB zip leaves `cloudflare/` out.
    - **Same code.** The console and `src/` run unchanged: `node:fs`, `node:net` and `node:http` are aliased to in-memory stand-ins, so the MLLP framing, validation and ACKs still run, through an in-memory pipe.
    - **Per-visitor isolation:** one Durable Object per random session cookie, so judges never share a state.
    - **Checked live** with a 15-step end-to-end run: the scripted call matches `tests/lock.json`; a second visitor is isolated; the operating list, census, transfer, feed cut (503), reset, and a second run as S002 all behave.
    - **Not indexed:** `X-Robots-Tag: noindex`.
    - **Timing:** Cloudflare freezes clocks while code runs, so a timing of 0 ms is left out of the compute line instead of printed. A test covers it.

## Night build, 1/12 → 2/12 (`TEBYAN_NIGHT_BUILD.md`, run unattended)

The owner is asleep. Every choice below was made without asking, in the safest reading of the night-build file. The working log is `docs/NIGHT_LOG.md`.

46. **Where the zip was.** It was not in Downloads: a profile-wide search found only `Desktop\tebyan\TEBYAN_NIGHT_BUILD.zip` (23:10), so that copy is the newest. It was extracted through an empty scratch folder first (downloaded archives are untrusted). Then `TEBYAN_NIGHT_BUILD.md` went to the root and the three references to `design/refs/`, next to the six images already there. Nothing was overwritten.
47. **Power.** AC standby and hibernate were already "never" (0). The commands in §1 were run anyway; §12 restores 0. The monitor timeout is not touched.
48. **What a backup holds.** `backups/<HHMM>-<block>.zip` holds the project without:
    - `node_modules` (as §1.3 says);
    - `backups/` itself;
    - `.build/` (downloaded tools such as Piper, its voices, and raw film takes);
    - `dist/` (the films).
    The last two can be rebuilt and are large; with them, every backup would run to gigabytes.
49. **Long media work runs early, in the background.** Generating the radio-call audio (block D) and sourcing licensed music and sound effects plus setting up the film edit (block F) take hours of downloading and rendering. They start during blocks A–C in background agents, each with its own folders. Their results are wired in, tested and checkpointed in their own blocks, so the order of blocks and checkpoints stays as written.
50. **Sessions, local and on the link.**
    - On the link, every session gets its own simulation: one Durable Object per session cookie, as §8 asks.
    - Locally (`npm start`), sessions live in memory and carry the role and the language, but there is one shared simulation, because the stage laptop has one presenter and one real MLLP port (2575).
    - The stage-path test runs two sessions one after the other, each after a reset, and both must match the lock.
51. **Page IDs.** Pages get stable English IDs in `config/rbac.json`; the Arabic and English names live only in `console/i18n/{ar,en}.json`.
    - Forecast: risk, tonight, hours72, why, whatif.
    - Signals: ems-new, ems-sent, incoming, orlist, census.
    - Decisions: requests, alerts, network, transfers.
    - Reports: briefing, ledger.
    - Administration: units, users, planning.
    - Platform: health, hakeem, assumptions, hospitals, audit.
    A test reads the §3.4 table straight from `TEBYAN_NIGHT_BUILD.md` and checks `rbac.json` against it, cell by cell.
52. **«نظرة الخطر» (risk overview) is a page.**
    - §3.1 names it as nursing management's home and §5.6 describes it, but §3.3 and §3.4 have no row for it. It joins the Forecast section with nursing A and super V; no other role needs it.
    - Recording cancelled operations follows «الإشارات الواردة» (ICU acts), because that page is where "how many actually came" is recorded.
53. **Enforcement and the open endpoints.**
    - Every action endpoint maps to a page and needs A there (`rbac.json` `endpoints`); `GET /log` needs V on the audit log.
    - `GET /state` stays open but is filtered by role on the server, so each role receives only what its pages show. For example, Civil Defence never receives the hospital's forecast.
    - The simulation drawer (reset, feed cut and restore, switch role) and the session endpoints are open to every session, because §5.8 says the drawer is not part of the product.
54. **`docs/SYSTEM.md` is generated** by `tools/gen-system-doc.js` from `config/rbac.json` and the two dictionaries, and a test fails if it is stale. What the team quotes to judges is what the server enforces.
55. **The port checks out against the reference engine (§4.3).**
    - The futures are identical: tonight has 241 futures over 16 beds before the call and 623 after, and both histograms match bed for bed.
    - Shares are rounded as the reference rounds them: `Number((count × 100 / N).toFixed(1))`. An exact half follows its binary value (241/2000 → 12.1, 623/2000 → 31.1). With this, all 36 shares in `reference_forecast_data.json` match (18 p_short, 18 over capacity).
    - This is the reference's arithmetic for a percentage, not a tuned value: the counts come straight from the engine.
56. **Paths are the 24 futures §4.2 names (0, 83, … 1909).** `reference_forecast_data.json` holds futures 0–47 instead. §4.2 is the instruction; the reference file is only a cross-check.
57. **How «ليش تغيّر الرقم» is computed.**
    - Signals (calls, OR lists, census updates) are measured at the roster before any decision: each one is "everything" minus "everything without it", which common random numbers keep clean. What they do together beyond their sum is the interaction (0 for the stage call alone).
    - Decisions follow in order: approved transfers, then each approved nurse, so the steps add up exactly to the number on screen. Stage path: the base is 12.1, the fire call +19, the ninth nurse −22, total 9.1.
    - The main forecast is always computed fresh, so its timing and the speed test stay honest. The extra runs come from a 16-entry cache, because the same inputs always give the same futures.
58. **Alerts.**
    - A shift starting within 24 hours whose shortfall odds reach the session's threshold (25%, or 40% as urgent) tells nursing management once per level.
    - The alert records the time, the shift, the odds and the newest signal.
    - Nursing management acknowledges it (`POST /alerts/ack`).
    - `/reset` clears alerts and restores the default settings, so the stage path always starts from the morning.
59. **The lock test compares the lock's own fields.** New engine fields (p_short, the histogram, the paths) appear next to the locked ones (§1.2: "new features add fields"). `tests/lock.test.js` and the milestone-6 checks now cut the engine output down to the keys the lock holds and compare those exactly. `tests/lock.json` is unchanged (sha256 acc2e142…).
    - `p_full` was renamed `p_no_free`, because the API hygiene test rightly reads "full" as part of a person's name.
    - The English names of the unit and the fictional hospitals join that test's exact-path allow-list.
60. **Ghost marks use #64748B, not #94A3B8.** §10 names #94A3B8 for "before" values, but it is 2.56:1 on white, under Addendum 2's 3:1 for marks with meaning. The dashed «before» outlines and the previous P80 line use the darker slate of the same family (4.76:1). #94A3B8 stays only on the decorative simulation-badge border.
61. **The risk meter runs from #9A3412 to #EA580C.** The amber end (#F59E0B) is 2.15:1 on the card; the meter is a mark, so it uses the two darker shortage tones (both 3:1 or more).
62. **Alerts show the simulation clock.** The demo clock is fixed at Thu 26/11 09:30, so «أُبلغت إدارة التمريض الساعة {t}» prints 09:30 (`at_clock`); the real time stays in `at` for the audit log.
63. **Sessions.** `src/server/session.js`: an HttpOnly, SameSite=Lax cookie, 2 hours idle; the session holds role and language. On the link, the worker's own cookie is reused, so only one cookie ever exists.
64. **Console v4 is a rewrite.** Tonight and 72 hours follow `design/refs/Forecast.dc.html`. Every string comes from `console/i18n/{ar,en}.json`. SVG is cloned from an inert `<template>`, so there is no innerHTML and no namespace URL. Shift percentages are shown whole (the engine's 31.1 shows as «31%»).
65. **The radio parser answers through the EMS simulator** (`POST /ems/parse`, EMS role only). It reads the transcript from `console/audio/calls.json` on the Civil Defence side and returns counts plus word positions, never words. The page underlines the words itself, and only the counts are sent (`/prealert`). A test checks `/state`, `/log`, `/session` and the parse answer for transcript phrases.
66. **The EMS page shows no hospital forecast.** EMS has no forecast access (§3.4), so after sending it shows the six AA answers, not «12% ← 31%». The change appears on the ICU's Tonight page.
67. **Sign-ins are not written to the event log.** The log keeps the system's actions (signals, forecasts, decisions). The test helper signs in before each protected call, and logging those sign-ins would push real events out of the 50-line tail.
68. **«72 ساعة قدّام، مش أرقام مخزون» stays as written.** It is §6's own caption and uses «مخزون» only to deny it. The F3 word test exempts that one line and checks it is still the denial.
69. **Story mode switches roles inside the visitor's own session** (EMS for the call, nursing for the approval, beds for the transfer), exactly as a person would through the drawer. It resets at the start and signs out at the end, so it ends on the sign-in page.
70. **The hero % animates its own element.** Gradient-clipped text does not paint an animated child in Chromium, so the number's element itself rolls.
71. **No film tonight; pages instead.** The owner asked for the PC to shut down at 05:00. A professional film (§9) needs raw takes, music, an edit and four encodes, more than the time left. So the hour went to making every role's pages exist on the link (what-if, admin, platform, reports). Story mode, the narration and the radio audio are ready for the film as the next job.
72. **v5 look: «Petrol & Signal», a flat Swiss duotone (the owner, Wed 2/12 08:20).** The owner judged the mixed teal and indigo gradients AI-made, and asked for the styles of his reference sheet (Duotone Ribbon, Fluid Line, Swiss typography, motion), not mixed colours.
    - **Two flat colours, never mixed.**
      - Petrol #006060 is sampled from the logo. It means calm, "enough" and action.
      - Signal vermilion #E4572E, its complement, means risk and shortage. Deep signal #9C2F0E carries the risk number at 7.45:1.
      - Ink #121212 on warm paper #F4F2ED, with warm greys instead of Tailwind-style blue-grey slate.
    - **Why.**
      - Indigo-500 gradients are the recognised "AI default" look (Tailwind UI's default buttons).
      - A blue-family and orange pair is the most widely recommended colour-blind-safe pair for dashboards (Okabe-Ito).
      - Swiss style is a neutral base with one strong accent.
      - Teal plus a warm accent is a common healthcare pairing; red stays reserved for the feed-cut stop.
    - **Style.**
      - Hairline panels, 8px corners.
      - Ink for the active nav and segments.
      - Bigger, bolder headings.
      - The header stripe is the two flat lines (petrol, then signal).
      - The sign-in and end card carry the ribbon motif: the same two lines bending around the page and drawing themselves in.
      - The 24 futures stay as generative line art inside the fan.
    - `tests/contrast.test.js` now forbids any gradient and measures 327 pairs. §10's teal and indigo tokens are retired.
73. **The raw takes are frame-exact, not screen recordings.** At 2880×1620 a screenshot takes about 80 ms (12–14 fps), and the CDP screencast only sends 1440×810 frames. So `tools/film/timeshim.js` freezes the page's clock (performance.now, Date.now, timers, requestAnimationFrame, and every CSS animation and transition through the Web Animations API). `tools/film/take.js` advances it exactly 1/30 s per frame, waits for the paint, and takes a full-resolution screenshot. Every motion lands smooth at 30 fps, however slow the capture. Each shot sets up its own state through the API in the page's own session, and only clicks what a person would.
74. **The score is an original composition generated in code** (`film/scripts/music.py`, dedicated CC0) instead of a downloaded track. Its sections come from the same timeline as the edit: tense pulse, then the build into the radio call, the hit when the risk jumps, the resolve at the ninth nurse, the drone at the feed cut, and the final chord. So every turn lands exactly on the story and every cut on a beat (100 BPM, one beat = 18 frames). It also has no license doubt.
75. **Each language keeps its own timing.** Shot lengths come from that language's narration, with a floor so the picture can breathe. The Arabic film runs 2:08 and the English 1:48. The films without narration keep the same cut and show the short §6 captions instead of subtitles.
76. **The network card confirms a decision.** After «وافق على النقل», the card says what was decided and that it is logged («تمت الموافقة · T…: مريض واحد إلى مستشفى ج · 18 دقيقة. سُجّل القرار في سجل التدقيق.») instead of only "no transfer suggested now".
77. **`/video` is served from the worker's own static assets** (`console/media/tebyan-film-ar.mp4`, a web encode of 24 MB or less, with Range requests), so no R2 bucket is needed. The local server serves the same file at `/video`.
78. **v6 look: the art direction swap (the owner, Wed 2/12).** It replaces 72 («Petrol & Signal»). The owner kept the colours but found the flat lines too basic, and gave a full brief: Clinical Modernism, Swiss typography, hard-edge colour blocking, functional motion.
    - **Kept as they were:** pages, roles, the access matrix, features, the engine and every number (`tests/lock.json` unchanged, hash `acc2e14212bd`), the simulation labels and counts only.
    - **Colour:** brand colours (teal #0F8B8D, petrol #102D38) and data colours (stable, warning, critical, info) are separate systems. A brand colour never carries a data meaning, and a data colour never decorates.
    - **Signature:** the petrol header block with a 4px teal band, a teal block under the active section, and the petrol hero panel with a white number and a teal meter.
    - **Type:** IBM Plex Sans Arabic and Inter (bundled woff2, OFL; Readex Pro and Reem Kufi removed). Swiss scale 12 · 14 · 16 · 20 · 28 · 40 · 64 · 112, tabular numbers, line height 1.6 for Arabic and 1.4 for English.
    - **Shape:** 12 columns, radius 8/6/4, 1px rules, one hairline shadow at most, and Lucide icons (ISC) at 20px with a 1.75px stroke.
    - **Banned, and the contrast test fails on any of them:** gradients, glass, glows, heavy shadows, and coloured accent borders on cards.
79. **One mapping from odds to a data colour.** `TebyanAdapter.level(p, gap, settings)` returns critical when the need is 2 or more nurses above the roster, or the odds reach the urgent threshold. It returns warning for 1 above, or the alert threshold. Otherwise it returns stable. The thresholds are the admin's alert settings (25% and 40% by default), so a colour and an alert never disagree. Tonight, 72 hours, the risk heat map, what-if and the alerts all use this one function.
80. **The decision cards are built by the server from the engine, never written by a model.** `buildDecisions` runs on every recompute.
    - **The options:** do nothing gives the current odds. One more nurse gives `p_short_plus1`. Moving one patient gives the same 2,000 futures (common random numbers) with the census one lower. At the stage numbers these are 31.1%, 9.1% and 19.1%.
    - **The text:** the reason, the data used and the P10–P90 range are templates filled with engine numbers. No LLM.
    - **The owner decides.** `POST /decisions` checks the card's owner:
      - Tonight: the charge nurse, `requests:create`.
      - Nursing management: `requests:decide`.
      - Network: the bed manager, `transfers:decide`.

      The owner differs per card, so this route is not in `rbac.endpoints`; its own gate checks the card.
    - **The record:** every approve or decline is logged as a `decision` event. During a feed cut the route answers 503, like every other forecast action.
    - Every card says «القرار للمسؤول المختص». Someone without the right sees the buttons disabled, with the owner's role as the reason.
81. **The delta badge counts printed points.** `p_short_delta` is the difference of the two rounded percents, so «+19 نقطة» always equals the difference of the numbers on screen (12% to 31%).
82. **Stale means the feed is cut.** The brief says stale is a cut feed or a last message older than 10 minutes on the simulation clock. The demo's simulation clock stands still at the scene's time (it is only ever reset), so a message can only age when the feed is cut. The server sends `feed.stale` and the last update's clock time. The badge «بيانات قديمة · آخر تحديث {t}» shows in the header and hides nothing silently. Every forecast panel also shows its own «آخر تحديث» time and source («حكيم · HL7 · محاكاة»).
83. **The warning colour is a fill, not a mark on its own.**
    - **The problem:** #D69A24 measures 2.5:1 on white, below the 3:1 that marks need. The brief keeps it as a fill with petrol text (5.9:1).
    - **The rule:** wherever warning paints a mark, another cue that passes carries the same meaning. On the distribution, that cue is the 2px petrol staff line and the labelled count. Other cues are the level pill with its percent, the signed value beside a waterfall bar, the percent beside an option bar, and the legend word.
    - **The check:** `tests/contrast.test.js` lists each use with its cue and fails on any new warning mark that has none.
84. **Small type on the brand colours.**
    - Teal measures 4.1:1 on white, so it is never small text (24px and up only).
    - White on teal also measures 4.1:1, so the role initial in the header became petrol on white (14.4:1). It was white on teal.
    - The logotype tile keeps white on teal under WCAG's logotype exception.
85. **Motion stays functional.**
    - **A recompute never reloads the screen.** The numbers roll in place, the changed value gets a 1.5s info outline, the earlier result stays as a ring and a ghost, and a delta badge appears.
    - **The futures redraw in four groups of six,** 250 ms apart.
    - **Transitions run 150–250 ms ease-out.** The radio wave is the only looping animation. Reduced motion turns all of it off.
86. **Density is a viewer preference.** The Comfortable/Compact switch in the user menu changes only the spacing tokens. It is stored per browser (`tebyan.density`) and never sent to the server.
87. **The test fixtures were regenerated for the new snapshot fields** (`decisions`, `p_short_delta`, `feed.stale`, `updated_clock`). Every number is identical: only the raw HL7 timestamps differ. The earlier copy is in `.build/fixtures-before-v6/`.
88. **The film takes the v6 look; the story stays.** The script, the narration, its word timings, the score and every cut are unchanged (73–75). Only the picture changes, and it follows the same brief as the product:
    - **No gradients, glows or glass, in any frame.** The transition is a petrol bar with a 16px teal edge that crosses in the reading direction (right to left in Arabic). Captions sit on a petrol lower third with a teal edge. The key phrase of a title sits on a teal block. The «محاكاة» badge is a petrol fill with a dashed border. The end card is a 7/12 petrol block beside a canvas column.
    - **The film uses the product's own fonts:** IBM Plex Sans Arabic, Inter and Plex Mono, bundled in `film/public/fonts`. Readex Pro and Reem Kufi are gone from the film too.
    - **The takes were filmed again from the v6 product.** The v5 takes are in `backups/0854-pre-swap.zip`.
89. **The camera follows the real layout.** Before each take, `tools/film/take.js` measures the elements the camera frames (the hero number, the distribution, the decision card and its options, the network cards, and so on) in the 1920×1080 picture. It writes them to `film/src/marks-<lang>.json`, and the edit's camera moves to those boxes.
    - Arabic runs right to left, so the same element sits at a different place in each language. Each language now frames its own.
    - A layout change moves the camera with it, instead of leaving it on fixed coordinates.
    - A missing mark is logged and falls back to the full frame.
    - Where a decision card sits below the fold at 810 px, the take scrolls first so the whole card shows, as a person would.
    - Where a click changes a card, the camera holds on the button through the click, then frames the result. Nursing's approval ends on the whole card («وافقت إدارة التمريض على R001…», the new odds, the audit line); the English card is taller, and the options view alone clipped its title. The network shot ends on «تمت الموافقة · T001 … سُجّل القرار في سجل التدقيق», which is what its line says: nothing moves without a yes.
90. **One story, one set of ids.**
    - **The problem:** ids never repeat on a server, by design. S, L and C continue across `/reset` and restarts, and the R, T and N counters continue across `/reset`. Filmed one after another on one server, the film's single call and single request showed as S002, S003, S004 and R003 from shot to shot.
    - **The fix:** each group of shots runs on its own fresh server with its own empty data folder. There the first call is S001, the first request R001 and the first transfer T001.
    - **Chain mode:** with `TAKE_CHAIN=1`, the shots after the call carry the state on from the shot before, without a reset (s06 → s07 → s08 ask → s08 nine → s09 → s10).
    - **The other two shots:** s05 (the call sent, seen from EMS) and s08 approve (the request approved, seen from nursing) are the same events from another role. Each replays the same steps on its own fresh server, so it shows the same ids.
    - **Unchanged:** no engine or id rule. Only the way the film is shot changed.
91. **«مقترح» only marks a card that is still open.** Once a card is decided, its buttons go and its options stay as the new odds. Until this change one of them still said «مقترح» (suggested) after the decision. `TebyanAdapter.decisionModel` now clears that flag on a decided card. The server's cards are unchanged.
92. **`/video` answers a readable 404 if the film is missing.** It returned 404 because the film was never rendered on the night (71). The fix is the film itself: the Arabic web copy in `console/media/`, deployed with the worker. If the asset is ever missing again, the worker answers «الفيلم غير موجود بعد. · The film is not here yet.» as plain text with the usual security headers. Before, the response was an empty `video/mp4` body.
    - The web copy carries no SEI units. x264 writes its version there, with its home page's URL, and test 13 (offline) allows no outside URL anywhere in `console/`. `film/scripts/web.mjs` drops them (`filter_units=remove_types=6`); playback needs none of them. The test stays as strict as it was.
93. **The USB archive is a real zip now.** The night build's `dist/tebyan-usb.zip` was a tar archive with a `.zip` name. The runbook's «Extract All» step would have failed on the stage laptop. `python tools/usb_zip.py` builds a real zip with one `tebyan/` folder: the app, the tests, the docs and the four films in `dist/video/`. It checks the archive before replacing the old one. It leaves out what only the dev PC needs: `node_modules`, `backups`, `.build`, the runtime data folder, and the film's raw takes and build media.
94. **The films meet the night build's own checks (§9: −14 LUFS, true peak −1 dBTP, no freeze over 2 s except intended holds).** The first v6 render missed two of them.
    - **Loudness:** the Arabic film measured −0.8 dBTP and the English one without narration −0.9. The AAC encode after the limiter overshoots by a few tenths. The limiter now aims at −1.5 dBTP (`film/scripts/render.mjs`), so the files measure −1 or lower.
    - **Freezes:**
      - The Arabic Tonight shot held the whole page still for 5.2 s under a long line of narration; the take is 5 s and the line runs 15 s.
      - The films without narration had still moments of about 2.2 s on the hero number and in the change shot, where nothing else moves.
      - The title held for 2.1 s.
      - Every camera hold now keeps a slow push (about 1% a second), and the title line drifts 3% while it is read.
      - The end card is the one intended hold.
95. **`/video` answers byte ranges and HEAD on the link too.** On the link `/video` sent the whole film for every request. Workers static assets answer a Range request with 200 and the full file (Cloudflare documents this), and HEAD got the API's JSON 404. Safari plays no video without byte ranges, and no browser can seek far into a film it has to download from the start.
    - **One reading of Range:** `src/server/range.js` serves both the local server (`api.js`) and the worker. One range is understood, and anything else gets the whole file, which HTTP allows. A range past the end gets 416.
    - **The worker cuts the range itself:**
      - `bytes=0-` passes the asset stream as it is.
      - Any other range goes through a `FixedLengthStream`, so `Content-Length` is exact.
      - It reads 1 MiB at a time and lets the runtime pipe the rest of the file, so a seek stays far inside the free plan's 10 ms of CPU.
    - **The length:** the assets binding gives the worker no `Content-Length` header (the runtime knows the length, JavaScript does not). The first deploy of this fix (11:38) therefore still sent 200. The worker now counts the film once per isolate and keeps the number for that ETag. Only the number is kept between requests.
    - **HEAD** answers on `/video` and on the console's files, locally and on the link.
    - **The test:** `§9.3 /video` checks ranges, HEAD and 416 on the local server, and the Range reader itself (128 tests).
    - **Checked on the link:**
      - HEAD gives 200.
      - `bytes=0-1` gives 206 with 2 bytes.
      - `0-1023`, `20000000-`, `10000000-10999999`, `-1000` and `0-` all give 206, byte for byte the file.
      - `bytes=23439218-` gives 416.
      - In a browser the film loads (128.5 s, 1920×1080) and plays after a seek to 1:40.

## Fix plan, Wed 2/12 (`TEBYAN_FIX_PLAN.md`, seven streams, contract `docs/FIX-CONTRACT.md`)

96. **The target screens set the layout; the fix plan's rules still hold** (owner, 12:29; contract §7). The five images in `docs/ui-ux/target-screens/` are the visual targets for Tonight, the floor plan, risk, network and the EMS call. Where an image and the plan disagree:
    - **Tonight is screen 1.** The plan's one-line answer, P80 in plain words and the sources link sit inside its layout.
    - **The floor plan is screen 2,** drawn as the image (owner, 12:08: «اعمل نفس كيف راسم beds لا اكثر ولا اقل»). It is Tonight's second view, behind the tabs «لوحة الليلة» / «توزيع الأسرّة», with no new page and no rbac change. It shows now and tonight at once, so the addendum's «الآن / الليلة» toggle is dropped.
    - **Menus** follow the rbac workspaces, not the images' sectioned menus.
    - **Time runs in the reading direction** in every chart and table (right to left in Arabic), so a chart and its table line up.
    - **Data colours stay levels:** 31% with a one-nurse gap is a warning (amber), not the images' red.
    - **EMS:** the image's line «الصوت والنص بيقيان هنا، على جهاز الإسعاف» is not used, because the plan forbids claiming the audio never leaves the device. «للمستشفى بتوصل الأعداد بس» stands in its place.
    - **Image defects are not copied:** the garbled role line, the malformed «26/11», and «أقل 1%» (written «أقل من 1%»).
    - **Every number comes from the state.** The images' numbers are illustrations: the engine gives 11.9 + 2.3 for the sankey where the image shows 11.8 + 2.4.
97. **An approval is a decision, not a nurse** (S1, fix plan §5).
    - **Steps:** a request goes pending → approved → assigned → confirmed → on shift, or declined or cancelled. Each step is kept in its history with time, role and a note.
    - **Approve** raises planned coverage only. `roster_planned` and `p_short_planned` are re-counted on the same futures: tonight shows 31.1% now and 9.1% planned.
    - **Confirm** raises the roster and recomputes: 9.1%, and tonight's alert closes.
    - **Refusals:** a second approval answers 409, a nurse already on that shift 409, and a nurse who is not eligible 400.
    - **The pool** (`config/nurse-pool.json`) holds ids N-014 to N-063 and qualifications only, no names; 8 are eligible.
98. **Alerts, transfers, calls and OR lists follow their real steps** (S1).
    - **Alerts** are re-evaluated after every input over all nine shifts (the 72 h scope): 3 in the morning, 6 after the call.
      - Each shift has one open alert at most.
      - Moving from warning to critical clears the acknowledgement.
      - Closed alerts stay listed, and a new trigger gets a new id.
    - **Transfers** go proposed → awaiting the receiver → accepted → awaiting transport → departed → arrived → complete, or cancelled before departure.
      - The census moves only at departure; before that the effect is planned («مشروط بالتنفيذ»).
      - A transfer in progress holds back new suggestions, and a declined suggestion ends as cancelled.
    - **EMS cancel and update travel over HL7:** ADT^A27 with a ZPC segment (`ZPC|sig|CANCEL`, `ZPC|sig|UPDATE|new`), from the EMS sender only. An unknown or already arrived call gets AR.
    - **OR lists:** the cancelled count stays empty until it is recorded, and a correction needs a reason and is logged.
    - **Times** are +03:00 (Jordan). `data_at` counts accepted HL7 messages only, and `/reset` clears it.
99. **The new screens' numbers are server fields** (S1, 13:21; contract §3.6).
    - **Per shift:** `nurse_balance` (roster − nurses needed) and `bed_balance` (staffed − ⌈P80⌉, whole beds, the same as the network's free beds at P80).
    - **Now:** `unit.now.free_staffed` (signed) and `occupancy_pct` (14 of 20 → 70).
    - **`sources`** is the mean census at that shift over the same 2,000 futures, split by origin: `current`, `routine`, each call, and the OR list.
      - The split only labels each step's first departure draws as the patients here now. It adds, moves or removes no random number, so every total and the lock (acc2e14212bd) are unchanged.
      - A call that brings nobody is left out.
    - **Tonight after S001:** the sources read 11.9 + 2.3 + 1.3 = 15.5 against 16 staffed. The bed balances over the nine shifts are −1 −1 0 −2 −2 0 −2 −2 0 and the nurse balances −1 −1 0 −1 −1 0 −1 −1 0, as screen 1 shows.
    - **The browser never subtracts or divides;** it prints these fields.
100. **Each role's `/state` holds only its own data** (S2, fix plan §2.2).
    - **The cut:** `src/server/scope.js` cuts the snapshot by the lists in `config/rbac.json` → `state`. Every signed-in payload has the frame (version, mode, role, clock, times, hospital), and a session with no role gets the frame only.
    - **What some roles never see:**
      - EMS never gets the forecast, the network, parameters, requests, alerts, logs, the unit, the feed, the census or decisions.
      - Super gets no clinical keys.
    - **Tests** read everything through a start option (`testFullState`) that `tests/helpers.js` turns on and production never passes. The scope tests start without it.
    - **Checked at 13:22:** the six payloads hold exactly their lists.
101. **A menu is a workspace** (S2, fix plan §2.1).
    - **Size:** `config/rbac.json` gives EMS 2 pages, ICU 5, nursing 5, beds 3, admin 4 and super 5; the first page is home.
    - **Pages that moved:**
      - `why` is a panel in Tonight;
      - alerts live inside risk, with a banner on Tonight;
      - the OR list and census actions moved to hakeem (super) and incoming (ICU).
    - **The consistency test checks that:**
      - the workspaces sit inside the matrix;
      - every menu page is reachable;
      - every act's endpoint is allowed;
      - the role cards match.
    - **New endpoints** got their rbac entries at once, so nothing new was ever open.
102. **Health shows what was measured** (S2, B3).
    - **The health page** shows the service, data freshness, the engine's measured time (`<1 ms` under one millisecond), the app and model versions, and the last check.
    - **The build record:** `tools/checkpoint.js` writes `console/build.json` and `console/test-report.txt` (URLs and absolute paths stripped) through `tools/build-record.js`, so the page links the real test report of the build it runs.
    - **Users, hospitals and audit:**
      - accounts are fictional ids only;
      - role changes and deactivation last for the session;
      - admin sees this hospital's audit only.
103. **Admin, platform and reports** (B3, 13:18).
    - **Users** moved to the admin workspace, with search, status, role change and deactivation.
    - **Hospitals** each have a detail view.
    - **Hakeem** separates «نوع الرسالة» from «تصنيف الحدث».
    - **Assumptions** carry readable names and a source type (علمي / افتراض الفريق / إعداد المستشفى) for all 23 parameters.
    - **Audit** shows a readable line first and the technical detail on expand.
    - **Units** preview every dated shift before anything is applied, and «استرجاع الافتراضي» fills the draft rather than applying.
    - **Planning** offers P75/P80/P90 in plain words, each with the number of shifts it changes.
    - **The briefing** carries every change source and the three data times.
    - **The ledger** says plainly that forecast-vs-actual accuracy needs real data and is not shown.
    - **Small shares:** anything under 1% reads «أقل من 1%».
104. **The film and the story click what a person clicks, found by hook** (integrator; fix plan §9.1).
    - **`tools/film/take.js`** finds every element by its `data-film` hook.
    - **One page, one role:** the filmed page is one person in one role. Everyone else acts from their own session, as on their own device:
      - the paramedic's call;
      - the charge nurse's request when a shot sets up;
      - nursing management's steps in s08c;
      - the feed cut.
      A role switch behind the page would give it another role's state, which now shows a skeleton.
    - **Shot changes:**
      - s08b films approve → assign → confirm on the request card;
      - s08c ends on the floor plan, where the confirmed ninth nurse's bracket draws in and the odds roll to 9%;
      - s10 no longer opens a drawer.
    - **Narration:** it is unchanged, and its numbers are still checked against the engine.
    - **The story mode** (`console/story.js`) follows the same steps with the same hooks (128 s).
105. **The shell follows the five screens** (B1, 13:28; fix plan §3).
    - **Sidebar:** petrol, with the logo on a white tile.
      - The role line opens the account menu: role, organisation, language, density, sign out.
      - The hospital pill has no chevron, because it does not switch anything.
      - Menu items carry icons. The current page has a teal-deep pill (#0B6E70, 6.0:1 on white).
      - Red count badges show open requests, transfers in flight, active calls without arrivals, and the EMS sent list.
    - **Top bar:** light, reading «محاكاة · HL7», or a red «مقطوع · HL7» when the feed is cut, with the scenario time and the two real times.
    - **Footer:** a pill «محاكاة · مستشفيات وبيانات وهمية».
    - **Role switch:**
      - it refetches `/state` and shows a skeleton;
      - if `/state` keeps answering for another role, it shows «أعد المحاولة» after 4 tries.
    - **Language change:** rebuilds the page and `document.title`.
    - **Phones:** below 768 px the sidebar becomes a bar with a bottom sheet.
    - **Layout:** 44 px targets. Focus survives a re-render. IBM Plex Sans Arabic 400/600/700.
    - **Sign-in page only:** the double line and the orange (#E8772E).
    - **No search box:** it could not work in time, and a box that does nothing is worse than none.
    - **Film mode:** in `?film=1` the demo bar stays hidden until `TebyanApp.drawer(true)`.
    - **Tests:** `tests/fix-shell.test.js` (7). `contrast.test.js` was changed on purpose for the new colours (9/9).
106. **Tonight is screen 1, and its floor view is screen 2** (C, 13:55).
    - **Order on the page:**
      - the one-line answer;
      - the KPI row: occupancy ring, free staffed beds now, nurse balance, and risk with «كان 12% قبل إشارة …»;
      - the 2,000-futures histogram, with P80 in plain words and the source link;
      - the 72 h fan;
      - the alerts banner;
      - the why card, with the request button and its effect;
      - the sankey;
      - the heatmap.
    - **The floor plan:**
      - it is a second view of Tonight (dashboard / floor tabs), remembered for the browser session;
      - it uses screen 2's own pixel coordinates, with the right-hand room not mirrored;
      - its beds are exactly the owner's drawing, no more and no less.
    - **Brackets and pills:**
      - a dashed bracket means planned and a solid one means confirmed, and a changed bracket is highlighted for 1.5 s;
      - uncovered beds get no bracket;
      - pills appear only under 95%: grey for occupied, teal for covered, and the level colour for uncovered;
      - a table view gives the same content.
    - **Beds 15–20 after the call:** 68, 49, 31, 18, 9 and 3%, the addendum's `bed_odds`.
    - **Text and charts:**
      - percents inside sentences are LTR-isolated;
      - the histogram's bed axis runs low → high, left to right;
      - the 72 h table is transposed;
      - the heat legend has 4 levels, with 0 neutral.
    - **Tests:** `tests/fix-tonight.test.js` (8). Six Tonight tests moved there out of `console.test.js`.
107. **The EMS call screen is screen 5** (D, 13:39).
    - **Three columns:**
      - **The call:** start time, play and replay, the words highlighted as they are spoken, and a privacy line.
      - **The counts:**
        - chips editable with −/+ (44 px), «تحقق من هذا», a sum-mismatch message and the ETA;
        - «أرسل الأعداد» stays off until «تأكد من الأعداد قبل الإرسال» is ticked;
        - the box starts unticked for every call, and ticking it clears the unsure marks.
      - **What was sent:** six HL7 rows with AA/AR from the server, the receiving hospital, and the ACK line.
    - **The library:** «مكتبة النداءات · 4 نداءات بلغتين», with an AR/EN toggle, the Piper note, and update and cancel.
    - **Narrow screens:** a single column under 1200 px.
    - **The counts column's subtitle:** «الرسالة للمستشفى بلا أسماء ولا نص ولا صوت.» replaces the image's «لا اسم ولا نص خرج من هنا», which claims more than one sentence can prove.
    - **Related pages:**
      - `ems-sent` lists the paramedic's own calls;
      - ICU `incoming` shows arrivals and the OR flow: an empty field, «ستسجّل إلغاء N من 4 عمليات», three fixed reasons, and the history.
    - **Tests:** `tests/fix-em.test.js` (8).
108. **Risk is screen 3, and the bed network is screen 4** (B2, 13:45; the proposal card was finished at 14:00).
    - **Risk:**
      - before/after bars with the 25% line, with «قبلها» drawn only when a call changed the shift;
      - the numbers as a table, with the issue time;
      - «الجدول مقابل الحاجة (P80)» from `nurse_balance`;
      - the what-if card, from the server's `/whatif` trials.
    - **Alerts:**
      - each shows «تم الاطلاع», its trigger, the value now, its history and its owner;
      - the two most urgent are shown, the rest sit under «تنبيهات أخرى (n)», and closed ones under «المغلقة (n)».
    - **The request card:**
      - موافقة / رفض, with «الموافقة قرار وليست تعيينًا…»;
      - then assign (N-014 preselected, one click), then confirm;
      - planned and confirmed cover are shown apart.
    - **Network:**
      - hospitals × الآن/+24/+48/+72; each cell holds free beds at P80 and «لا سرير X%», tinted متاح / على الحد / عجز;
      - edge values read «أقل من 1%», «>99.5%» and «—»;
      - the proposal T001 carries «لا نقل بدون موافقة · الاقتراح ليس حجزًا», with an arrow and an outline on the receiving row;
      - once approved, the card headlines the approved transfer, its stage, the next step and a link to النقلات until the transfer is complete; a declined one reads «رُفض · T001…»; «لا اقتراح» shows only when nothing is proposed or in flight.
    - **Time direction:** time runs right to left in Arabic, although the image runs it left to right.
    - **Phones:** the risk chart has a 640 px minimum, and the network table scrolls inside its card.
    - **Tests:** `tests/fix-nb.test.js` (9).
109. **Integration, 13:56** (integrator).
    - **One change at integration:** `config/rbac.json` lets EMS see `cancelled_at` on its own calls, so a cancelled call reads as cancelled.
    - **Results:**
      - `npm test` 184/184;
      - `tools/ui-check.js`: 30/30 role switches and 24/24 pages in both language directions, with no page errors.
    - **Kept open on purpose** (none changes a number):
      - Admin and EMS have no assumptions page, so the source link cannot open for them.
      - Server sentences carry a bare «%» that reads «%31.1» in Arabic. The pages wrap it for display. The fix at source belongs in `state.js` after the final.
      - The what-if card makes two `/whatif` calls per state version, so the audit log gets two entries per version.
      - `style.css` still holds dead `.ems-*` rules.
      - The adapter's decision model picks requests with `.pop()`. This is harmless with one request per shift.
110. **The last engine run survives a feed cut** (integrator, 14:10; fix plan §1.6).
    - **The bug, seen in the s10 take review:** while the Hakeem feed was cut, the top bar said «آخر تشغيل للمحرك: لم يعمل بعد», although the engine had run a minute earlier. `times.engine_run_at` was read from the forecast, which the server withholds while the feed is cut.
    - **The fix:** `src/server/state.js` keeps the time of the last run in its own variable.
      - It is set at every run and cleared only by `/reset`.
      - While a forecast exists it equals `forecast.computed_at`, as before and as `fix-s1` checks.
      - While the feed is cut, the bar now shows the real time of the last run next to «بيانات قديمة».
    - **Re-recorded:** the chained group of takes (s06–s10), in both languages.
111. **The five target screens win over the fix plan where they differ** (2/12 evening; the user: «اليو اي واليو اكس ما تزبط زي ما انا اعطيتك اياه»). Every number on them still comes from the engine.
    - **Colours (as `docs/ui-ux/target-screens/` draws them):**
      - a risk share at or over the alert threshold (25%) is red, under it calm. This replaces the fix plan's amber 31% (line 284). It applies to Tonight's KPI, the histogram tail and the risk bars (`A.riskLevel`);
      - a balance is +1 calm, 0 amber and −1 or less red, in the heatmap and in «الجدول مقابل الحاجة» (`A.balLevel`);
      - the risk chart's bars under the threshold are teal, as in image 3.
    - **Tests:** `tests/fix-tonight.test.js` and `tests/fix-nb.test.js` now pin the new rule. 185/185.
112. **The shell as image 1** (sidebar and top bar, all roles).
    - **Sidebar:**
      - the menu is grouped by `rbac.json` sections, with headers (التوقع, الإشارات, القرارات, التقارير, الإدارة, المنصة); the items per role are still `rbac.json`'s, not the images';
      - «تبيان / Tebyan» beside the logo; bordered role and hospital boxes;
      - the wave at the foot of the sidebar is drawn, not an image.
    - **Top bar:** one row: HL7 pill, scenario time (engine and data times small beside it), search (the role's own pages, datalist), EN.
    - **Demo dock:** the demo tools move to a dashed dock at the foot of the sidebar on desktop. The phone keeps the old top bar.
113. **Tonight as image 1.**
    - **Header:** the tabs sit in the title row; the answer pill and the shift line share the second row.
    - **The 72 hours:** a plain line chart (`F.Line72`: P10–P90 band, median, beds with a nurse, red capacity line, one shift's tip) replaces the fan on Tonight. The 72-hour page keeps the fan.
    - **Alerts:** Tonight's card shows only the next 24 hours, with «بعد 24 ساعة: N أخرى ضمن الـ 72 ساعة». The server still raises alerts for 72 hours, and its tests are unchanged.
    - **The why card:** the text carries the effect, so the effect box and the signal link are hidden on the dashboard.
    - **Time direction:** charts run in the reading direction, as the contract says (§7.5). The images mix directions, and the README says to pick one.
114. **«توزيع الأسرّة» stands alone, as image 2.** On desktop the floor view hides the sidebar, top bar and footer (`.app.fp-full`).
    - **Layout:**
      - the decision panel runs the full height at the reading start, in large type;
      - the plan is in the middle; the key runs down to the demo dock at the reading end;
      - the logo and «تبيان» sit at the end of the header, as in the image; the tabs move into the floor header.
    - **The demo dock** moves under the key, at the key's own width.
115. **«نظرة الخطر» as image 3.**
    - **Chart:**
      - «عتبة التنبيه 25%» sits in a pill at the end of time, above or under the line wherever no bar stands;
      - two keys only;
      - the chart's table, the sources link and the legend share one row. The forecast's issue time is left to the top bar.
    - **Alerts:** the next 24 hours, two lines each and «تم الاطلاع». The status, the risk at trigger, the history, owner and cause stay on the row as its tooltip. The rest of the 72 hours and the closed alerts are folded on the page.
    - **The open request** is compact: who, what, the effect, موافقة/رفض and the note. The five steps stay on «الطلبات».
    - **What-if:** «تجربة فقط» moves into the card's head; the «جرّب غيرها» link goes, since the menu has the page.
    - **Fit:** the page fits 1440×900 apart from the footer pill.
116. **«الشبكة» and «نداء جديد» as images 4 and 5.**
    - **Network:**
      - larger type (cells 28 px, hospital names 20 px);
      - the column dates become tooltips (the image shows «الآن / +24 س …» only);
      - the reading notes fold under «كيف تُقرأ الأرقام؟» beside the key. The image's «أقل 1%» and stray comma are not copied.
    - **EMS:** the three columns in larger type. The flow is unchanged.

## Demo film v2 (Wed 2/12 evening, after the team's review of v1)
The team said the v1 film's voice was dead and robotic, there was no music to feel, and the cuts were flat. The demo slot is short, so the film has to hook in the first seconds and hold. v2 is a new cut on the same takes and the same engine numbers.

117. **Voices: Gemini 3.8 Flash TTS (Google AI Studio, free, no API key), not Piper.**
    - The narrator is «Arlo», the paramedic «Daro». The Arabic script is Jordanian colloquial, and the style prompts are in `film/assets/vo2/SCRIPT.md`.
    - Each take was checked by a blind faster-whisper large-v3 transcript (local, CPU). The Arabic is near verbatim, and every number is said right.
    - `film/scripts/vo2.py` cuts the lines, applies a light voice chain, and normalises to −16 LUFS.
    - The end card says the voices are AI-generated (Gemini TTS), next to «محاكاة».
118. **Music: Mixkit «New Bass 01» by Lily J.** *Superseded by 123: the user rejected it.*
    - Licence: the Mixkit Stock Music Free License, which needs no attribution. The end card credits it anyway.
    - The cut follows the track at 123 BPM:
      - the title slams on the bar where the music starts;
      - the drop lands on the frame where the take turns 12% into 31%;
      - the music stops dead when the feed is cut, and comes back on the end card.
    - The quiet build (−28.5 LUFS against −19 after the drop) disappeared under the voice. `film/scripts/music2.mjs` lifts it 6 dB into `public/audio/music-v2-mix.wav` (WAV, so the bar-loop splice is sample-exact).
    - The music ducks under the narration: to about −27.5 LUFS before the drop and −25 after it, with the voice at about −16.
119. **The cut: hook first, about 60 s, 17 shots, every cut on a beat** (`film/scripts/timeline.mjs` → `src/timeline-<lang>.json`, `src/Film.tsx`).
    - **Cold open:** the paramedic's radio call over petrol, with what he says landing as type («حريق», «6 مصابين», the triage chips, the ETA) and a live trace of the radio.
    - **Product shots:** punch-ins and whip pans on the boxes each take measured.
    - **Overlays:**
      - the numbers the narration says slam in (2,000 counted up, 31% at the drop with a flash and a shake);
      - the «لا أسماء» / «لا صوت» chips carry a prohibition sign, not a strike through the words, because a struck «no names» reads as «names»;
      - a pulse on the 9% box and on the approval;
      - a glitch when the feed is cut;
      - the end card's four phrases land on beats.
    - **Numbers:** they still come only from the engine (timeline.mjs runs `engine.forecast` with the scripted call: 2,000 futures, 12% → 31%, 9% with a ninth nurse).
    - **Simulation badge:** on every frame.
120. **The radio call is diegetic.**
    - **Sound:** the paramedic goes through a radio filter (300–3400 Hz, compression, soft clip, static at −40 dBFS, squelch and a press-to-talk click).
    - **The -novo films:** they keep the call and the sound effects, and only drop the narration and the captions.
121. **`s08cEnd` camera mark.**
    - `tools/film/take.js` measures marks when a take starts. The s08c panel re-lays out when the nurse is confirmed, so the 9% box ends about 190 px lower than its mark.
    - take.js now also measures the floor boxes after the take (`s08cEnd`).
    - For the 16:46 takes, the box was measured from the take's last frame: ar [1600, 810, 516, 168], en [320, 800, 516, 192].
122. **`tests/narration.test.js` reads `film/assets/vo2/vo.json`.**
    - It pins the new spoken words to the engine numbers: ألفين/two thousand (03, 12), اثناعش/twelve (04), واحد وثلاثين/thirty-one (06), تاسع/ninth (08), تسعة/nine (09).
    - It also checks that every narration file exists.
    - The engine pin itself is unchanged, and the suite has 186 tests.
123. **Music: trailer cues from Pixabay, the user's pick.**
    - **Why:** the user rejected New Bass 01 and the other two Mixkit candidates (Odd Beats 01, A New Life). Their words: those would ruin the film; it needs hype.
    - **Search:** 30 of Pixabay's most popular "epic / hybrid / action trailer", "powerful epic", "epic sport", "epic electronic" and "epic arabic" tracks were measured: energy curve, the largest 20 ms energy jump (the drop), and tempo.
    - **Previews:** five went to the user as film-shaped previews under the hype narration (`film/assets/music-previews-v2/A–E`). Each had the build from the title slam, the drop on «الخطر», a dead stop on «بيوقف», and the drop hit again on the end card.
    - **Licence:** the Pixabay Content License (free commercial use, no attribution needed). The end card credits the track anyway: «موسيقى: title · artist · Pixabay».
    - **Config:** `film/scripts/music-v2.json` holds the five tracks (drop, tempo, gain) and `choice`. `music2.mjs` and `timeline.mjs` read it, so changing the track is one line.
    - **The pick:** the user chose C («Arabic Epic», Alec_Koff) at 17:24, then **A, «Epic Trailer» by The_Mountain** (110 BPM) at 17:29. A is in the film.
    - **A's drop:** its first big hit starts at 56.03 s (5 ms envelope, backtracked onset), and it lands on «الخطر». The hit is a pickup: both the onset grid and the low-end flux put the beats, and the bar's downbeat, 0.245 s later (`beatPhase` in `music-v2.json`).
    - **C, for the record:** its hit is a downbeat at 58.13 s, after a swell that peaks at 58.02.
    - **The cut:** the track's own build plays from the title slam, so there is no bar loop. The title still lands on a bar counted back from the drop. The end card now hits the drop again instead of resuming mid-phrase.
124. **Narration take 2 («hype»).**
    - **Why:** the user kept Arlo but asked for an energetic read.
    - **What:** same script, new style prompt (recorded in `film/assets/vo2/SCRIPT.md`). `vo2.py` gained `TAKE = 'take2-hype'`, and its line anchors accept the spellings the blind transcript heard («ويدارة», "Tebian", "2,000").
    - **Captions** still show the script's own words.
    - **Tests:** the narration test is unchanged and green (186/186).
125. **Hotter music mix for energy.**
    - **Levels:** after the drop the music sits at −16.5 LUFS; v2's first mix had −19.
    - **Under the voice:** it is ducked by half, so about 6.5 dB under the voice at −16. The duck releases between lines.
    - **Voice clarity:** `music2.mjs` dips the music 3 dB around 2.5 kHz so the voice cuts through a dense orchestral mix.
    - **Riser:** the riser before the drop is down to 0.22, because the trailer cue has its own swell.
126. **The title slam may land on a half bar.**
    - At 95.7 BPM a bar is 2.5 s. Rounding the Arabic build to whole bars either cut the title shot to 0.63 s (too short to read) or stretched it to 2.5 s.
    - `timeline.mjs` now fits the build in half bars, counted back from the downbeat after the drop (the drop's hit plus `beatPhase`), so the slam lands on beat 1 or 3 of the music. It takes the nearest fit whose title shot reads (1.2–2.2 s).
    - The cuts after the drop snap to the same grid.
    - Result with A: ar 10 bars, en 10.5 bars, title shot 1.63 s in both. The films run 60.6 s.
127. **No still holds over 2 s, and every file at −1 dBTP or lower.**
    - **The network shot:** `check.mjs` (freezedetect) found the network shot sitting nearly still for 2.2 s (3.4 s in the -novo films) between the side card and the «موافقة» click. The camera now pushes slowly from the side card into the text card and keeps pushing after the yes (`Network` in `Film.tsx`). A test render of the shot shows no freeze over 2 s.
    - **The English -novo film:** its first master measured −0.9 dBTP. The AAC encode overshot the −1.5 limiter by 0.6 dB, so it was re-mastered from its raw render with the limiter at −2.2 and measures −1.5 dBTP. The 18:00 re-render (with the network push) overshot the same way, and `--master-only` fixed it the same way: −2.2, then −1.5 dBTP.
    - **From now on:** `render.mjs` measures each file's true peak after the encode. Above −1 dBTP, it masters again with the limiter 0.7 dB lower, down to −3.5 at most. `--master-only` masters again from `out/raw-<id>.mp4` without a new render.


## Pitch intro (Wed 2/12 evening)

128. **A 30 s intro with no data plays before the pitch (`Intro-ar`, `Intro-en`).**
    - **The ask:** 30 s, no data, a very strong hook; it must not explain the idea; it sets the stage for the presenter.
    - **Dropped:** a first concept (35 s, with new narration such as «العناية بتعرف… قبل ما توصل الإسعاف»), because it explained the idea.
    - **Takes:** only the film's own, so there is no new voice and no download:
      - the radio call without the triage list. It is cut twice in the radio hiss, with 30 ms crossfades, and the hiss before the squelch-out is removed;
      - narration lines 01 and 02;
      - «تبيان.» / "Tebyan." from line 12.
    - **Music A:**
      - It comes in on a downbeat, five bars before the drop's downbeat, as the radio squelches out.
      - «العناية المركزة» lands on a beat, and «بيكفّوا؟» lands on a downbeat.
      - The track's own silence before the drop is the breath: a dark frame with «وما حدا بيعرف… لحد ما يوصلوا.», then three black frames.
      - The name slams on the hit.
      - The music stops dead on the fourth downbeat after the drop (27.7 s), with an impact, and the frame holds for the presenter.
    - **Honesty:**
      - No number is on screen; only the paramedic says «ستة» and «نص ساعة».
      - «مشهد تمثيلي» / "Dramatization" is shown during the call.
      - The end note repeats it and adds the AI-voice disclosure and the music credit.
    - **Files:**
      - `film/scripts/intro.py` writes `film/src/intro-<lang>.json`.
      - `film/src/Intro.tsx` renders it.
      - `node film/scripts/render.mjs Intro-ar Intro-en` writes `dist/video/tebyan-intro-<lang>.mp4`.
      - `Film.tsx` now exports its shared helpers (colours, fonts, easing, `Flash`). The films are unchanged.

129. **Round 2 of the intro: three teasers before the question, and no name at the end (`Intro-ar`, `Intro-en`, about 34.5 s).**
    - **The ask:** «كمان تيزر وكمان تيزر» next to the Civil Defence call, all before the video starts. It must not end on «تبيان»; it ends on «خلّينا نحكيلكم عشان تعرفوا أكثر عن مشروعنا», and nothing else.
    - **Teaser 2, the monitor (4 s):**
      - «العناية المركزة · 2:40 ص». A green ECG trace beeps on three beats.
      - Then it fibrillates, turns red, and the high-priority alarm (3 + 2 pulses) flashes the frame.
      - «سرير 4» slams in, then «والممرضة… عند سرير 9.» The alarm cuts off dead with the picture.
    - **Teaser 3, the night chat (4.4 s):**
      - A plain chat window (no app's look), «تمريض العناية».
      - مشرفة الشفت, 2:43 ص: «في حدا بيقدر ييجي هسّا؟». Typing dots appear and vanish; then 2:51 ص: «حدا؟»
      - It sets up the narration's «كل ليلة، العناية المركزة بتسأل نفس السؤال».
    - **No new voices or downloads:** teasers 2 and 3 are silent scenes with sound synthesized in `intro.py` (ECG beep, alarm, phone buzz, room tone). A voiced take (Gemini in AI Studio) would need a download, and the user hasn't approved one.
    - **The ending:**
      - The name, the logo and Arlo's «تبيان.» are gone.
      - «خلّينا نحكيلكم…» slams in on the drop; «عشان تعرفوا أكثر عن مشروعنا.» comes in on the next downbeat.
      - The music stops dead on the second downbeat after the drop (32.2 s ar), and the frame holds 2.3 s for the presenter.
    - **Unchanged:** the radio teaser; the question with lines 01 and 02; «بيكفّوا؟» on a downbeat; the dark breath; the music grid; the honesty labels.
      - «مشهد تمثيلي» is shown on all three teasers.
      - The end note is unchanged.

130. **Round 3 of the intro: real sound effects from Pixabay, none made in code (`Intro-ar`, `Intro-en`).**
    - **The ask:** «مش هو يعمل المؤثرات، يجيب من برا… او يحسن», then «حسن على الفيديو هذول الاشياء». The synthesized effects sounded made up.
    - **What changed:** every effect in the intro is now a real recording from Pixabay Sound Effects, under the Pixabay Content License (no attribution required). 29 candidates were downloaded and measured, and 12 are used. Sources and authors: `film/assets/sfx-pixabay/LICENSE.md`.
      - **The monitor:** a real monitor beep on each heartbeat. The alarm is a monitor's fast beeping (Liecio's "Cardiac Arrest", from about 10.2 s). A ventilator and hallway air sit under the room.
      - **The chat:** a real clock's tick and tock, placed on the music's beat; a phone vibrating on a table, one buzz per message; a quiet room tone.
      - **The trailer sounds:** a whoosh whose peak lands on the cut to the music; a riser that ends on the drop; a boom and a sharper hit on «حريق», «سرير 4», «بيكفّوا؟», the drop and the stop; a UI pop for the words.
    - **Levels:** each recording is set to the K-weighted loudness of the sound it replaces, so the mix keeps round 2's balance. The old files were mono, which Remotion plays 3 dB down on each side, so the stereo recordings sit 3 dB under the mono figure.
    - **Sync:** each sound's attack lands on its frame (a whoosh's peak, a riser's end). The red flashes follow the real alarm's beeps, thinned to at most 3 a second (photosensitivity).
    - **Unchanged:** the picture apart from the flash timing, the timeline, the voices, the music, and the films. The films' own `sfx/` set is untouched.

131. **Round 4 of the intro: one beat grid, one piece of music, a real ambulance radio and a strong heartbeat (`Intro-ar`, `Intro-en`).**
    - **The ask:** «الأصوات والأشياء هاي مش ظابطة، مش لابقة مع الفيديو… بدنا كل اشي يكون لابق مع كله»: the ambulance radio must sound like the real thing, the heartbeat must be really strong, and the transitions, the edits and the music must all fit together.
    - **One grid:** the whole intro sits on music A's beat (110 BPM). The music plays from the black: its own quiet opening (track 2–19 s) under the teasers, then a cut on a downbeat into its build (track 45.4 s; the chord before the cut is the one the track itself plays there). Every scene cut lands on a downbeat; the 3 frames of black between teasers are gone. Under the teasers the music is low-passed (600 Hz under the radio, opening to 2.4 kHz in the ICU and 4.8 kHz in the chat, wide open in the last 0.6 s), so it grows with the story.
    - **The radio:** rebuilt for the intro from the clean take (the film's own radio file is untouched). The siren and the cab are mixed behind the voice at the paramedic's mic, the mic is driven hard (the siren comes up in his pauses, about 11 dB under his words), then the narrow radio band through a real speech codec (AMR-NB, the ACELP family of digital emergency radios) and a small speaker, with the channel's static while the key is down. A real squelch burst as he keys up; a walkie-talkie beep and squelch tail as he lets go.
    - **The heartbeat:** two recordings layered (LensPulse's cinematic heartbeat, Universfield's deep single beat under it), the dub on the eighth note after the lub, with parallel saturation so the thump carries on small speakers. It comes in under the end of the call (a J-cut), lands on the ICU cut and the next two beats, stops when the alarm comes in on beat 4, and comes back twice in the music's silence before the drop. The riser is gone: the track's own pickup leads into the drop.
    - **The alarm:** the monitor's beeps put back on the music's eighth notes; the red flashes on its quarter notes (under 2 a second).
    - **Transitions:** the radio's trace flattens into a green line at the monitor's height (a match cut onto the ECG, whose trace now draws the heartbeats we hear); the monitor punches on each heartbeat; the alarm smash-cuts to the quiet bedroom on a downbeat; the chat flies at the camera into the music's impact (a real cinematic swell, Liecio); the question opens with a soft flash and settles. The whoosh is gone.
    - **Unchanged:** the story, the texts, the narration takes, the honesty labels, the hand-off, the dead stop and the hold. 33 more candidates were downloaded and measured; 19 recordings are used in all. Sources: `film/assets/sfx-pixabay/LICENSE.md`.

132. **Round 5 of the intro: real-looking footage from the first frame (`Intro-ar`, `Intro-en`).**
    - **The ask:** «الفريم الاولى يكون اشي حقيقي… ممكن تعمل برومبت لجيميناي الفيديو وتعدل عليه… صورة حريق وصورة اسعاف وناس تتحرك بشبه الأردن».
    - **The footage:** three prompts (`film/assets/intro/VEO-PROMPTS.md`) for Gemini video (Veo), on the user's Gemini account. Clip A came out: a hillside street in an Amman-like neighbourhood at night, neighbours in keffiyehs and hijabs, the ambulance coming up, the fire and smoke over the roofs. Clips B (the fire close up) and C (the paramedic in the cab) failed five times in a row ("Something went wrong"), most likely the account's video limit for the day, so teaser 1 is clip A in three framings on the downbeats: the street from its first frame; a punch-in on a neighbour pointing at the fire as «حريق» lands; a cut ahead to the ambulance arriving under the smoke for «بالطريق». The code takes any shot list (`SHOTS` in `intro.py`), so B and C can go in later.
    - **The look:** graded in `intro.py` (1080p30 lanczos, light sharpening, a little less saturation, teal in the shadows, a vignette, fine grain), a slow push on each shot, dark scrims for the words, the trace along the bottom. It fades into the monitor's petrol as he lets go, so the match cut onto the ECG line stays.
    - **The sound:** the clip's own sound is the street: full for the second before he keys up (the siren coming up the hill, the neighbours), then 20 dB down (17 dB under the call) and muffled (low-passed at 1 kHz) from the squelch on, fading out with the picture.
    - **Honesty:** the corner label in teaser 1 reads «مشهد تمثيلي · فيديو مولّد بالذكاء الاصطناعي» / "Dramatization · AI-generated footage", and the end note «الفيديو والأصوات مولّدة بالذكاء الاصطناعي». No real logos or readable writing were asked for; the ambulance's mirrored hood lettering is the model's own scramble.
    - **Unchanged:** the radio, the words and their timing, the grid, the music, teasers 2 and 3, the question and the hand-off. The paramedic's voice is the same take; a new take was not asked for in so many words.

133. **Round 6 of the intro: the ICU teaser plays over footage too (`Intro-ar`, `Intro-en`).**
    - **The ask:** «طيب لو عملنا بعد الاسعاف كانو اشي بالicu يكون كمان فيديو؟».
    - **The footage:** prompt D in `film/assets/intro/VEO-PROMPTS.md`: a dim ICU ward at night in a public hospital in Amman, a patient under a white blanket in front, one nurse in navy scrubs and a white hijab bent over another bed far down the ward, the camera pushing down the ward toward her. Gemini made it on the first try (21:24), after the six failures of B and C, so those were most likely not a daily limit after all. B reworded without the place name and the "news-camera" phrase (prompt B2) then came out too (21:37); it is saved in `footage/b/` and not cut in yet: the user decides.
    - **The cut:** three shots on the beat with the teaser's events (`ICU_SHOTS` in `intro.py`): the ward on the cut, under the three heartbeats; a punch-in on the patient (bed 4) as the alarm goes and «سرير 4» slams in; the nurse at the far bed, from the end of the clip, as «والممرضة… عند سرير 9.» comes in. The ECG trace, the alarm's red flashes and the words stay on top. With footage, the room takes a red tint on the alarm, and the words sit 60 px higher, over scrims and with shadows, so the nurse shows under her line. The footage comes out of the petrol the call fades to in four frames, so the match cut onto the ECG line stays.
    - **The sound:** unchanged. The clip plays muted: the room, the heartbeat with the monitor's beep and the alarm are already on the beat.
    - **Honesty:** teaser 2's corner label now reads «مشهد تمثيلي · فيديو مولّد بالذكاء الاصطناعي» / "Dramatization · AI-generated footage", as in teaser 1.
    - **Unchanged:** teaser 1, the grid, the music, the timing of every word and sound, teaser 3, the question and the hand-off.

134. **Round 7 of the intro: teaser 1 gets its fire and cab shots (`Intro-ar`, `Intro-en`).**
    - **The ask:** «معاي 6$ على open router استخدمهم وزبطلي فيديو ما صار», after round 6's note that the fire close-up (B2) was saved but not cut in, and that the cab shot (C) had never come out.
    - **How we read it:** make the shots that didn't come out, on the user's OpenRouter credit, and put them in. Teaser 1 now has the three shots it was planned with in round 5: A (the street), B2 (the fire), C (the cab).
    - **C, on OpenRouter:** prompt C2 in `film/assets/intro/VEO-PROMPTS.md` (C reworded the way B2 was, the radio lowered at the end, no voices in its sound), sent to OpenRouter's video API to two models, 8 s, 1080p, with sound: `google/veo-3.1-fast` ($0.96) and `google/gemini-omni-1.2-flash` ($0.83). The account had $6.14 before and $4.34 after. Chosen: Veo 3.1 Fast. The paramedic is seen from behind with his face mostly turned away, a walkie-talkie at his mouth, red and blue lights on the dash, a blurred street through the windshield; he lowers the radio at 4.3 s. The Omni take showed a Paris street of mansard roofs through the windshield, so it is kept unused (`footage/c/omni-c-unused.mp4`).
    - **The cut:** shot 2 is B2 from 3.4 s, the camera pushing in to the burning balcony as «حريق» lands; shot 3 is C from 2.4 s, so he lowers the radio on the beep as he lets go (frame 227 in Arabic, 229 in English). The English cut sets its words on the left, over him, so the cab shot is mirrored there (`MIRROR_LTR` in `intro.py`, `flip` in `Intro.tsx`); the Arabic words sit on the right, clear of him.
    - **The sound:** each shot's own sound under the call, low and muffled as before: the street, then the fire, then the cab (siren, engine, and a burst of static as he lets go). The cab clip has no voices.
    - **Honesty:** the label is unchanged («مشهد تمثيلي · فيديو مولّد بالذكاء الاصطناعي» / "Dramatization · AI-generated footage"): all three clips are AI-generated.
    - **Unchanged:** the grid, the music, the radio call, the timing of every word and sound, teasers 2 and 3, the question and the hand-off.

135. **A new film: the business model canvas, «الكانفس الحي» (`Canvas-ar`, `Canvas-en`).**
    - **The ask:** «طيب لو بدنا نعمل فيديو bussines model canvas explination بس بطريقة كثير جديدة شو بتقترح». Three concepts were proposed; the user then sent `Tebyan-Business-Model-Canvas.pdf` without picking, so the recommended one was built. Then: "i need only for the bussines model".
    - **How we read it:** a film that explains the canvas, not the product, so no app screens: the three cards first planned to show the app (value proposition, key resources, key activities) show footage like the others.
    - **What it is:** 52.7 s. A heartbeat draws the PDF's canvas; on music A's downbeats and in the PDF's order, each card opens to the full frame as a live shot with a judge's question and the PDF's answer, then closes back into its place, still playing, with its answer in two lines. The whole canvas lives in the music's silence; the PDF's title lands on the drop; dead stop two bars later, then a 2.5 s hold for the presenter. Script and shot list: `film/assets/canvas/SCRIPT.md`; build: `film/scripts/canvas.py`, `film/src/Canvas.tsx`; renders to `dist/video/tebyan-canvas-<lang>.mp4`.
    - **Numbers:** only the PDF's, with its qualifiers on screen as dashed pills (proposed prices, targets, our plan, simulation P50). Partners are names only, no logos.
    - **Footage:** Gemini's "Create video" was greyed out for the rest of the day, so the eight new clips were made with Veo 3.1 (seven Fast, one Lite) through OpenRouter on the user's credit: $4.02, leaving $0.32. The value proposition reuses the intro's ICU clip D. The training clip was made twice (in take 1 the trainer did not look Jordanian). The hospital clip's made-up signs are blurred.
    - **Honesty:** every open card says «فيديو مولّد بالذكاء الاصطناعي» / "AI-generated footage"; the end note says the scenes are AI-generated and the prices proposed.
    - **Unchanged:** the product, the films, the pitch intro, the lock.

136. **The app's Arabic radio calls speak with the films' voices (Gemini TTS), not Piper's kareem.**
    - **The ask:** a screenshot of «نداء جديد» (EMS) with "this we need to make a better arabic voice use the one we used in the videos".
    - **What changed:** the four Arabic calls are Daro (the films' paramedic) and the hospital desk's Arabic reply «وصل، حوّل.» is Arlo (the films' narrator): Google Gemini 3.8 Flash TTS in Google AI Studio, free in the UI. The calls were made in one take with the films' call style plus "Native Jordanian man, colloquial Jordanian Arabic. Say every number clearly"; the desk reply three times, two of them used (desk a and b, as before). The texts, the counts, the timings' format and every English file are unchanged.
    - **Checks:** `python -I -X utf8 tools/audio/takes.py` splits the takes at their pauses, transcribes every piece blind with faster-whisper large-v3, aligns the heard words to the script and refuses a wrong number. Every word of all four calls was heard as written and every number right, on the dry takes and again on the final radio-processed MP3s. The word times the transcript follows come from those transcripts (they were Piper phoneme estimates).
    - **Build:** `node tools/audio/build.js takes` puts the takes through the same radio chain, seeds, −16 LUFS loudness and MP3 settings as before and patches only the Arabic entries of `console/audio/calls.json` and `docs/AUDIO.md`. The calls are shorter now (9.7–10.5 s, were 13.9–15.1 s): the delivery is a real radio's pace.
    - **On screen:** the voice chip reads «دارو · صوت مولّد (Gemini)» / "Daro · AI voice (Gemini)", and the page note «الأصوات مولّدة بالذكاء الاصطناعي (Gemini بالعربي، Piper بالإنجليزي)، والنداءات محاكاة.»
    - **Unchanged:** the English calls (Piper), the parser, the engine, the lock (acc2e14212bd); 186 of 186 tests pass. Deployed to the hosted copy at the user's word («Redeploy it») as version 275fb245 (Wed 2/12, 23:34); the live audio files match this PC's.

137. **The roles are arranged around the demo, and the project is on GitHub (private).**
    - **The ask:** "the ui and ux and the roles are not arranged at all do you agree", then "PUSH IT TO GITHUB AFTER YOU ARE DONE" and "push it for github now".
    - **The review (all six roles, in the app):** the role split is sound, and the server enforces it. The presentation was not:
      - six equal cards with long texts;
      - no sign of the demo's order;
      - crowded home pages whose one decision sat at the bottom of a side column.
    - **Role picker («اختر دورك»):** the four story roles are a numbered path («مسار العرض»: الإسعاف ← مشرف/ة التمريض ← إدارة التمريض ← إدارة الأسرّة), with arrows in the reading direction and one line each saying what that role does in the demo. The two admin roles sit apart and smaller («الإعداد والمنصّة»). The per-card page lists and the "first page" line are gone: the sidebar shows them.
    - **ICU «الليلة»:** the decision card («ليش تغيّر الرقم؟» with «اطلب ممرض تاسع», its effect and status) moved from the bottom of the side column to the top of the main column, right under the question. The alerts and the 2,000 futures stay in the side column.
    - **Nursing «نظرة الخطر»:** the open nurse requests (approve / reject, with the effect 31% → 9%) moved to the top of the main column, above the chart.
    - **Unchanged:** every element, behaviour, hook, number and the lock. 186 of 186 tests pass, and the demo flow was walked in the app (call → request → the request at the top of nursing).
    - **GitHub:** https://github.com/kurdim12/tebyan (private), branch main.
      - Build output, backups, rendered films, graded clips and unused media candidates are left out (`.gitignore`).
      - A secret scan of the committed files found no credentials.
    - **Also:** `docs/TECH_STACK.md` lists the stack, the models and the AI used (none at runtime). The hosted copy was redeployed at the user's word («Redeploy it») as version 724364b0; its console files match this PC's.

138. **The v7 screens, on a preview only: «نداء جديد», «الليلة», «ماذا لو», «الشبكة» (Thu 3/12, after midnight).**
    - **The ask:** the team's nine notes for the v7 design pack (`tebyan_ui_v7_for_kurdi.zip`). The zip itself never reached this PC, so the four v7 mock-ups (WhatsApp images, Wed 23:53) were the design.
    - **Where:**
      - branch `ui-v7`, in a git worktree (`Desktop\tebyan-v7`);
      - deployed as a separate Worker, https://tebyan-haac-preview.abdalrhmankurdi12.workers.dev, with `cloudflare/wrangler.preview.jsonc`. Workers with Durable Objects get no Cloudflare preview URLs, hence a second Worker.
      - The live link (tebyan-haac, 724364b0) and the stage build on `main` are untouched.
    - **The only data change:** `travel_min` in `config/network.json` is the OSRM drive time from the design's real map: B 3, C 10, D 10, E 16, F 17.
      - Each fictional hospital matches its map location through the design's own bed numbers (capacity and occupancy). For example C is Prince Hamza: 24 beds, 15 occupied.
      - T001 stays A → C, now 10 minutes. The lock is unchanged (acc2e14212bd). The fixtures were regenerated.
    - **The screens:**
      - **Shared photo hero** (`console/v7.css`, `hero()` in `view.js`): the photo on the end side, the words on petrol. The caption reads «صورة مولّدة بالذكاء الاصطناعي» / "AI-generated image".
      - **«نداء جديد»:** two columns. The transcript is a paper card with the Daro voice chip (decision 136). The counts are triage tags. The HL7 rows and the call library sit below.
      - **«الليلة»:** the decision comes first (137). The verdict is the hero, with a red verdict putting the request button in the hero under the sub-line. Then the 9-shift strip, the ward, the 2,000 futures as dots, and «ليش هيك؟».
      - **«ماذا لو»:** the experiment as a sentence in the hero, the controls, a balance scale, and now vs the experiment per shift, with «حوّلها لطلب ممرض» and «ارجع للخطة».
      - **«الشبكة»:** a real map of Amman with the OSRM routes. The names stay fictional, as do the bed counts. The two pills read «الخريطة والطرق وأزمنة القيادة حقيقية» (teal) and «أسماء المستشفيات وأعداد الأسرّة بالمحاكاة» (amber). Then the nearest-bed list, the transfer card, the time control, and the numbers table in a collapsed details box.
    - **Photos:** frames from the team's own AI film clips (intro A for the ambulance, intro D for the ICU, canvas f1 for the nurses' station) stand in until the design pack's photos arrive.
    - **The map:** drawn here from OpenStreetMap data (Overpass, ODbL), because the OSM tile servers refuse tile downloads.
      - The routes and their times come from the OSRM demo server. The screen still shows `travel_min`, so there is one drive time per hospital.
      - The attribution is on screen. Builders: `map_assets.py` and `map_render.py` (session scratchpad); outputs in `console/img/v7/map/`.
    - **Also fixed:**
      - the top bar shows only the scenario clock (the search box stays: it really finds pages);
      - the EN button is visible on the landing and role pages;
      - `/reset` restarts S001 / R001 / T001 (and L, C, N), with the receiver archiving its inbox (`tests/reset-ids.test.js`);
      - `.jpg` is served;
      - `.gitattributes` keeps `tests/lock.json` byte-exact on Windows checkouts.
    - **Checks:**
      - 187 of 187 tests, the lock unchanged;
      - 16 screenshots (4 screens × AR/EN × before/after S001) in `docs/screens/v7/`, plus one sheet per screen;
      - the preview's files match the branch byte for byte.
    - **Open:** the design pack's own photos (and its map, if it has one) replace the stand-ins when the zip arrives. `story.js` step 8 no longer switches to a floor view: «الليلة» shows the ward on its main view now.
