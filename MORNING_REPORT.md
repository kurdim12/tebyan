# Report · UI targets + demo film v2 (Wed 2/12 evening)

**Done.** The screens follow your five target images, and the film is rebuilt from scratch with a real voice and hype music. Both are deployed.
- The engine and the lock are unchanged (`acc2e14212bd`).
- `npm test` passes 186 of 186.
- The PC stays on.

**Link:** https://tebyan-haac.abdalrhmankurdi12.workers.dev, with the film at `/video`.
- Deploy c108b634 at 16:10: the UI targets (Tonight, floor plan, risk, network, new call).
- Deploy 566a2cb5 at 18:00: film v2.

## Film v2: what changed and why
v1 sounded robotic (Piper), had no music you could feel, and the cuts were flat. v2 is a new cut on the same product takes and the same engine numbers.

- **Voices:** Gemini 3.8 Flash TTS (Google AI Studio, free).
  - **Narrator «Arlo»:** Jordanian colloquial in the Arabic film. It uses the energetic take you asked for (take 2, «hype»).
  - **Paramedic «Daro»:** heard over a two-way radio.
  - **Checks:** a blind Whisper transcript checked every take, and every number is said right.
  - **Disclosure:** the end card says the voices are AI-generated.
- **Music:** your pick, **A: «Epic Trailer» by The_Mountain** (Pixabay, free for commercial use; credited on the end card). The cut follows it:
  - the music starts with the title slam;
  - the drop hits on the exact frame where the risk jumps from 12% to 31%;
  - the music stops dead when the feed is cut, and the end card hits the drop again.
- **The hook:** the film opens on the radio call, not on a logo. What the paramedic says lands as big type: «حريق», «6 مصابين», the triage chips, the ETA. A live trace of his voice runs underneath.
- **Pace:** about 60 s, 17 shots, the cuts on the beat.
  - **Camera:** punch-ins and whip pans onto the boxes each take measured.
  - **Numbers:** 2,000 counts up, and 31% slams in with a flash and a shake.
  - **Overlays:** «لا أسماء» / «لا صوت» chips, a pulse on 9% and on the approval, a glitch at the feed cut, and the last line's four phrases on the beat.
- **Captions** follow the voice phrase by phrase. The simulation badge is on every frame.

**Files:**

| Film | Length | Size |
|---|---|---|
| `dist/video/tebyan-film-ar.mp4` | 60.7 s | 28.0 MB |
| `dist/video/tebyan-film-ar-novo.mp4` | 60.7 s | 27.8 MB |
| `dist/video/tebyan-film-en.mp4` | 60.6 s | 31.5 MB |
| `dist/video/tebyan-film-en-novo.mp4` | 60.6 s | 31.2 MB |

- **Loudness:** every file is −14 LUFS, true peak −1 dBTP or lower.
- **Checks (`check.mjs`):** no black frames, and no still hold over 2 s except the end card. The network shot used to sit still for 2–3 s; the camera now pushes through it.
- **-novo films:** for a live voice-over. They keep the radio call, the music and the sound effects, and drop the narration and the captions.
- **Web copy:** `console/media/tebyan-film-ar.mp4` (23.4 MB) is what `/video` plays.
- **USB:** `Desktop\tebyan-usb.zip` is rebuilt with the four new films.
- **v1 (Piper):** those films are kept in `backups/film-v1-piper/`.

**How to rebuild:**
1. `python -X utf8 film/scripts/vo2.py` (narration and radio)
2. `node film/scripts/music2.mjs` (the track chosen in `film/scripts/music-v2.json`)
3. `node film/scripts/timeline.mjs`
4. `node film/scripts/render.mjs`
5. `node film/scripts/check.mjs`
6. `node film/scripts/web.mjs`

To change the music, set `choice` in `film/scripts/music-v2.json` to A–E and run steps 2–6. The decisions are 117–127 in `docs/DECISIONS.md`.
- Step 4 masters again on its own if a file measures above −1 dBTP after the encode.
- `node film/scripts/render.mjs Film-en-novo --master-only` re-masters one film from its raw render without rendering it again.

## Pitch intro (three teasers, no data)
You asked for an intro before the pitch: no data, a strong hook, and nothing that explains the idea. Then for two more teasers next to the Civil Defence call, and an ending without «تبيان». Then for real sound effects instead of ones made in code. Then (round 4) for everything to fit together: a real ambulance radio, a strong heartbeat, transitions and music that belong to the film. Then (round 5) for the first frame to be real: footage of the fire, the ambulance and people moving, in a place that looks like Jordan. Then (round 6) for the ICU teaser to be footage too. Then (round 7) for the shots that hadn't come out, on your OpenRouter credit: the fire and the paramedic in the cab.
- teasers 1 and 2 are real-looking footage (AI video, labelled as AI-generated): a hillside street at night, the ambulance coming up through the neighbours, the fire over the roofs, the burning balcony, the paramedic on the radio in the cab; then an ICU ward at night, the patient of bed 4 in front and the nurse far away at another bed;
- one piece of music from the first frame and one beat grid: every cut lands on a downbeat;
- the paramedic's call is the film's radio call, rebuilt as an ambulance radio (siren and cab behind the voice, codec, static, squelch);
- a strong heartbeat carries the cut from the radio to the ICU and comes back before the drop;
- teasers 2 and 3 have no voice; the narration is the film's lines 01 and 02;
- every sound effect is a real recording from Pixabay (19 of them, free licence). Sources and authors: `film/assets/sfx-pixabay/LICENSE.md`.

**Files:**
- `dist/video/tebyan-intro-ar.mp4` (34.2 s, 25.3 MB)
- `dist/video/tebyan-intro-en.mp4` (34.2 s, 25.3 MB)

Both are −14 LUFS with a true peak of −1 dBTP or lower, and both are in the USB zip.

**Sequence:**
1. **Teaser 1:** from the first frame, a night street on a hill: the ambulance's siren, neighbours, fire over the roofs. The paramedic keys up on the radio: «حريق» over the burning balcony, «مصابين», «بالطريق» over him in the cab; he lowers the radio as he lets go. Labelled «مشهد تمثيلي · فيديو مولّد بالذكاء الاصطناعي». A heartbeat comes in under his last words; the picture fades and his trace flattens into a green line.
2. **Teaser 2:** match cut onto the ECG line, over an ICU ward at 2:40 at night. Three strong heartbeats on the beat, then the alarm: a punch-in on the patient, the room turns red, «سرير 4»; then the nurse far away at another bed: «والممرضة… عند سرير 9.»
3. **Teaser 3:** smash cut to the night nurses' chat, a clock ticking on the beat. «في حدا بيقدر ييجي هسّا؟». Someone starts typing, then stops. «حدا؟». The phone flies at the camera into the music.
4. «كل ليلة، العناية المركزة بتسأل نفس السؤال: الممرضين اللي على الجدول… بيكفّوا؟», on the beat.
5. A dark breath in the music's own silence, two heartbeats in it: «وما حدا بيعرف… لحد ما يوصلوا.»
6. On the drop: «خلّينا نحكيلكم…», then «عشان تعرفوا أكثر عن مشروعنا.» No name and no logo.
7. The music stops dead at 31.8 s. The frame holds, and the presenter starts in the silence.

**On stage:** play it full screen at full volume, with the presenter standing ready for the stop. The heartbeat has a lot of low end: on a hall system it will be felt.

**OpenRouter:** the cab shot cost $0.96, and a second take from another model, not used, $0.83; $4.34 is left on the account.

**Script and timing:** `film/assets/intro/SCRIPT.md`; video prompts: `film/assets/intro/VEO-PROMPTS.md`; decisions 128 to 134.

## Arabic call voices in the app (Wed 2/12 night)
You asked for a better Arabic voice in «نداء جديد», the one from the videos.
- **The four Arabic calls** are now Daro, the films' paramedic.
- **The hospital desk's reply «وصل، حوّل.»** is now Arlo, the films' narrator.
- **Source:** Gemini 3.8 Flash TTS in Google AI Studio, free.
- **Kept:** the same app radio sound (band, hiss, click, squelch) and the same −16 LUFS loudness.
- **Checked word by word:** a blind transcript (faster-whisper) heard every word of all four calls as written and every number right, on the raw takes and again on the final files.
- **The words on screen follow the new voice:** their times come from those transcripts.
- **In the app:** the voice chip reads «دارو · صوت مولّد (Gemini)», and the note under the library says the Arabic voices are Gemini and the English ones Piper.
- **The calls are shorter now** (about 10 s, were 14–15 s), at a real radio's pace.
- **English calls:** unchanged (Piper).
- **Tests:** 186 of 186 pass; the lock is unchanged.
- **Where it ships:** the USB zip is rebuilt with the new audio, and the hosted link is redeployed (version 275fb245, 23:34). Its audio, calls.json and Arabic strings match this PC byte for byte.
- **Rebuild:** `python -I -X utf8 tools/audio/takes.py`, then `node tools/audio/build.js takes`. Decision 136.

**The first canvas film («الكانفس الحي»)** is kept as a backup: `dist/video/tebyan-canvas-ar.mp4` (52.8 s). Its English render timed out and was not redone. The new canvas film «الجولة» is being made in its own session.

## Roles arranged around the demo, and GitHub (Wed 2/12, about midnight)
You said the UI, the UX and the roles were not arranged. I reviewed all six roles in the app: the split is right, the presentation was not. What changed (no number, engine or behaviour changed):
- **«اختر دورك» is now the demo path:** four numbered steps in order (الإسعاف ← مشرف/ة التمريض ← إدارة التمريض ← إدارة الأسرّة), each with one line on what that role does. The two admin roles sit below, apart and smaller. **Rehearse it once in the morning.**
- **ICU «الليلة»:** the decision card («ليش تغيّر الرقم؟» and «اطلب ممرض تاسع») is now at the top, right under the question; it used to be at the bottom of the side column.
- **Nursing «نظرة الخطر»:** the nurse request (approve / reject, 31% → 9%) is now at the top, above the chart.
- **Checks:** 186 of 186 tests; I walked the flow in the app (call → request → the request at the top of nursing).
- **GitHub:** https://github.com/kurdim12/tebyan (private). Build output, backups, renders and unused media are left out; a scan found no keys or passwords in what was pushed.
- **The tech stack, the models and the AI used:** `docs/TECH_STACK.md`. The product uses no AI at runtime.
- **Hosted link:** redeployed with the new UI (version 724364b0); its files match this PC byte for byte.
- **Decision:** 137.

## Business model film, narrated: «تبيان بتسع أسئلة» (Thu 3/12, about 00:15)
You turned down «الجولة» (no voice, the music, the concept, and nobody would understand it), so this one explains. Arlo, the films' narrator, asks each block's question and answers it in plain Jordanian Arabic, on the script you approved.
- **On screen:** each block's shot, the narrator's question, and every key phrase as he says it, with the PDF's qualifiers as pills (مقترح، محاكاة، مستهدف، خطتنا، بيانات 2024، مجرّب). A small canvas in the corner lights the current block.
- **Opening:** what Tebyan does (beds and nurses per shift), over the empty canvas of nine numbered cells.
- **Close:** the whole canvas with every answer, the PDF's title line phrase by phrase, then «هاد تبيان!» with the logo.
- **Music:** «Epic Trailer» (the films' music), under the voice. It drops on «قدّيش السعر؟».
- **Files:** `dist/video/tebyan-bmc-ar.mp4` (107.7 s, 73.9 MB) and `dist/video/tebyan-bmc-en.mp4` (102.4 s, 71.6 MB). Both are −14 LUFS, true peak −2.4 / −2.1 dBTP, with no black frames. Phone copies (720p, about 25 MB each) were sent to you.
- **USB:** both films are in the rebuilt `Desktop\tebyan-usb.zip` (433.4 MB; SHA-256 d1f409c0… matches `dist/tebyan-usb.zip`). Backup `backups/0014-bmc.zip`, 186 of 186 tests, lock unchanged.
- **«الجولة»** is kept out of the USB zip, in `backups/film-round-rejected/`.
- **Script, style and rebuild:** `film/assets/vo3/SCRIPT.md`; decisions 138–139.

## Still open
- `Desktop\tebyan-fallback.mp4` is the screen recording from before the restyles. Either re-record it, or play `dist/video/tebyan-film-ar-novo.mp4` as the fallback.
- `/video` has not been tried on an iPhone.
- The team's cold starts and one story run on the stage laptop.
- Known small UI items, none of which moves a number:
  - EN Tonight: the «Capacity 20» tooltip covers part of the label.
  - s08c: «N-014 confirmed» runs close to the bed number.

---

# Report · fix plan (Wed 2/12)

**The fix plan is done:** §1–§11, the floor-plan addendum and your 12:08 note. The screens follow the five visual targets you sent at 12:29.
- The four films were rendered at 14:54, before the 20:00 deadline.
- `/video` plays the Arabic web version on the link.
- The engine and the lock are unchanged (`acc2e14212bd`).
- `npm test` passes 185 of 185.
- The PC stays on.

**Link:** https://tebyan-haac.abdalrhmankurdi12.workers.dev, with the film at `/video`.
- Deploy 46761e93 at 13:58: every page in the plan.
- Deploy cc9b6463 at 14:59: the films.
- Each is a row in `docs/NIGHT_LOG.md`, with a backup in `backups/`.

**How it was built:** seven streams worked in parallel on one written contract (`docs/FIX-CONTRACT.md`):
- S1: server data;
- S2: roles and scoping;
- B1: the shell;
- B2: risk and network;
- B3: admin and platform;
- C: Tonight and the floor plan;
- D: EMS.

I integrated the streams, rebuilt the film takes and the story mode, and wrote decisions 96–110 in `docs/DECISIONS.md`. Decision 110 fixes one bug the film review found: the last engine run time vanished while the feed was cut.

## What was done, by section

### §1 Confirmed bugs
1. **Blank page after a role switch:**
   - A role switch now fetches the new role's state first, with a skeleton while it waits.
   - If `/state` still answers for another role after 4 tries, the page shows «أعد المحاولة» instead of an empty area.
   - **Test:** `tools/ui-check.js` switches every role to every other role, with a call, a request and a transfer in the session. 30/30 home pages render, with no page errors.
2. **Language switch:**
   - The whole page and `document.title` rebuild in the same render.
   - **Test:** `tools/ui-check.js` switches AR→EN→AR on every page and finds no string from the other language: 24/24.
3. **OR cancellations:**
   - The field starts empty, labelled «عدد العمليات الملغاة من أصل 4».
   - Before saving, the page says «ستسجّل إلغاء N من 4 عمليات».
   - A later correction takes one of three reasons and is logged.
4. **Alerts follow the forecast:**
   - All 9 shifts are re-evaluated after every input: call, OR list, census, arrivals, approvals and settings.
   - Statuses are جديد / مستمر / تصاعد / انخفض / أُغلق.
   - Each alert shows the risk when it was raised, the risk now, a short history and its owner.
   - Closed alerts stay listed apart.
   - The policy is on the risk page.
5. **Small changes:** when the change is under one point, it reads «تغيّر أقل من نقطة مئوية» or shows one decimal.
6. **Three times:** the top bar keeps them apart:
   - «وقت السيناريو: …»;
   - the last engine run (real, +03:00), which stays shown while the feed is cut (decision 110);
   - the last data received.

   «الليلة» always carries its date.
7. **System health** shows:
   - the measured engine time (`<1 ms` under one millisecond);
   - the app and model versions;
   - the last check, with its date and build id, linked to that build's real test report;
   - three separate states: «الخدمة تعمل» / «البيانات حديثة» / «المحرك صالح لإنتاج توقع».

### §2 Roles
- **2.1 Workspaces:** each role has its own flat menu, exactly the table in the plan:

  | Role | Pages |
  |---|---|
  | EMS | 2 |
  | ICU | 5 |
  | Nursing | 5 |
  | Beds | 3 |
  | Admin | 4 |
  | Super | 5 |

  - There are no «للاطّلاع» stamps. A control a role cannot use is disabled, with the reason.
  - «ليش تغيّر الرقم» is a panel in Tonight.
  - Alerts live in the risk page, with a banner on Tonight.
  - «مصادر الأرقام» opens the assumptions from under every forecast.
  - The super admin sees no clinical page.
  - A test checks that the matrix, the buttons and the role cards say the same thing.
- **2.2 Scoping:** see the payload results below.
- **2.3 Shell:**
  - **Desktop:** a right-hand menu and a light top bar. The bar shows the hospital, unit, shift and three times, and «محاكاة · HL7», which turns red as «مقطوع · HL7» when the feed is cut.
  - **Account menu:** a real menu with role, organisation, language, density and sign out.
  - **Phone:** a bottom sheet.
  - **Demo bar:** a separate «تجربة الأدوار · محاكاة» bar holds the roles, reset, the feed cut and the story.

### §3 Amendments
- **Look:**
  - teal stays the identity, on a light canvas with white cards;
  - the teal-and-orange double line appears only on the sign-in page;
  - the official logo mark is in the header on every page;
  - IBM Plex Sans Arabic at 400/600, with 700 for the hero number.
- **Behaviour:**
  - each task has one primary button, which says «جارٍ الإرسال…» at once;
  - values appear at once, and only the change highlight animates;
  - P80, times and IDs are isolated as LTR.

### §4 Tonight
Tonight now reads top to bottom:
- the answer in one line;
- the numbers: occupancy, free staffed beds now, the nurse balance, and the risk with «كان 12% قبل إشارة …»;
- the request button, with its effect;
- why the number changed, with the call and the before/after;
- the 72 hours, with the riskiest shift marked;
- the 2,000-futures distribution, with P80 in plain words («تكفي في 8 من كل 10 ليالٍ»).

The gap and the shortage risk stay two separate numbers, each explained in its own line.

### Addendum and your 12:08 note: the floor plan
- **The view:** the floor plan is Tonight's second view, built on your reference image's own coordinates:
  - two rooms of 10 beds facing the corridor;
  - the nurse station;
  - double doors at the top and the bottom;
  - the image's three key entries and its decision panel.

  Nothing is drawn beyond the image and the addendum's data.
- **The data:**
  - `bed_odds` comes from the server.
  - Tonight after the call reads 15: 67.9 · 16: 48.5 · 17: 31.1 · 18: 18.1 · 19: 9.1 · 20: 3.4, exactly the addendum's cross-check.
  - Tests check that `bed_odds[staffed+1] = p_short` and `bed_odds[staffed+3] = p_short_plus1`.
- **Brackets:** one per nurse per bed pair. A planned nurse gets a dashed «مخطط» bracket, and a confirmed one a solid bracket.
- **Motion:** when a signal lands, the beds whose odds changed are highlighted for 1.5 s.
- **Accessibility:** a table view, and every bed has a spoken label.
- **Left out on purpose:** the «الآن / الليلة» toggle, because your note says to draw only what the image shows.

### §5 Decisions follow real steps
- **Nurse:** the steps are طلب ← موافقة ← تخصيص ← تأكيد ← مباشرة.
  - Approval raises **planned** cover: the risk reads 9.1% «إذا تأكّد التكليف».
  - Assignment picks N-014 from a fictional pool: ID and qualification, no names.
  - Confirmation raises the roster to 9 and closes tonight's alert.
  - **Tests:**
    - a second approval gets 409;
    - one nurse on two requests for the same shift gets 409;
    - an ineligible nurse gets 400;
    - a name in the request is refused.
- **Transfer:** the stages are مقترح ← بانتظار قبول المستشفى المستقبل ← مقبول ومحجوز ← بانتظار النقل ← غادر ← وصل ← مكتمل / ملغى.
  - The census moves only at «غادر».
  - Before that, the effect is «مشروط بالتنفيذ».

### §6 EMS
- **The page is screen 5's three columns:**
  - the call, with play, replay and the words highlighted as they are spoken;
  - the counts: editable, checked against the total, with «تحقق من هذا» on unsure words;
  - what was sent: six HL7 rows with AA/AR, and «استلم المستشفى النداء · hh:mm».
- **Send:** «أرسل الأعداد» stays off until «تأكد من الأعداد قبل الإرسال» is ticked.
- **Update and cancel:** both travel over HL7, and a cancel drops the signal from the forecast.
- **The library:** 4 calls with an AR/EN switch.
- **Narrow screens:** a single column under 1200 px.

### §7 Other pages
- **Risk:**
  - before/after bars with the 25% line;
  - the roster against the need at P80;
  - the what-if card from the server;
  - alerts as in §1.4;
  - the request card with its steps.
- **72 hours:**
  - today and the selected shift are marked;
  - a table view;
  - an action for the selected shift;
  - 12 background paths at most.
- **Network:**
  - a sortable table of hospitals × now, +24, +48 and +72 h, with free beds now first and the small charts below;
  - «لا سرير X%» is explained apart from the ICU's shortage risk, one line each, and a third line says why the network uses P10–P80 and the ICU's 72 hours P10–P90;
  - proposal T001 reads «لا نقل بدون موافقة · الاقتراح ليس حجزًا», and once approved it shows the transfer's stage and next step.
- **Admin and platform pages:**
  - hospital details;
  - «نوع الرسالة» / «تصنيف الحدث»;
  - assumptions with a source type for all 23 parameters;
  - audit, readable first;
  - units, previewed before apply;
  - planning: P75/P80/P90 with the number of shifts each changes;
  - the briefing, with every source and time;
  - the ledger, which says accuracy needs real data.
- **Percentages:** never «100%». Anything under 1% reads «أقل من 1%». Table cells use the short «>99.5%».

### §8 Accessibility
- touch targets of 44 px, including the header;
- planning level and shift are radio groups;
- every − and + button has a name («زِد …»);
- the 72-hour shift selector is a slider that announces its name and the shift;
- focus survives re-renders.

### §9 The film and the story
- **The story mode** («شاهد العرض», `console/story.js`, 128 s) follows the new flows, finding every element by its `data-film` hook:
  1. decision-first Tonight;
  2. the 72 hours;
  3. the EMS call played, checked and sent;
  4. the call landing;
  5. why;
  6. the request;
  7. nursing management approves, assigns N-014 and confirms;
  8. the floor plan at 9%;
  9. the transfer approved, with its stage;
  10. the feed cut and back;
  11. the end card.

  The demo bar holds it. **Checked headless on a fresh server in both languages** (Arabic 13:55, English 14:26): every caption and role change ran with no page error. It ended with S001 (6 AA), R001 confirmed with N-014, T001 awaiting the receiver, and the feed back.
- **The shot list (night build §9.2), adapted to the new screens:**

  | Shot | Now shows |
  |---|---|
  | s02 sign-in | «2,000 مستقبل محتمل لكل مناوبة» |
  | s03 Tonight | the answer first: 12%, nurse balance 0, 70% occupancy |
  | s04 72 hours | the fan and the 9 shifts, walked to tonight |
  | s05 EMS | the call plays and the words light up; the counts fill; tick, send; 6 AA and the ACK |
  | s06 the call lands | 12% → 31% and balance 0 → −1; the histogram turns amber |
  | s07 why | the S001 card and the sankey 11.9 + 2.3 + 1.3 = 15.5 |
  | s08a ask | «اطلب ممرضًا إضافيًا» → «بانتظار موافقة إدارة التمريض · R001» |
  | s08b nursing | approve → assign N-014 → confirm, on the request card |
  | s08c floor plan | the ninth nurse's bracket draws over beds 17–18, and the panel goes 8/9 → 9/9 and 31% → 9% |
  | s09 network | proposal T001 «لا نقل بدون موافقة»; approved → «بانتظار قبول المستشفى المستقبل» |
  | s10 feed cut | «بلا بيانات، بلا توقع», the red «مقطوع · HL7», the last engine run kept (110) |

- **In English the floor shot ends a little differently.** The page mirrors, so the decision panel sits beside beds 1–10 and the final zoom shows the panel without beds 17–18. The bracket over 17–18 still lands in the wide part of the shot, with 9/9 and 9% on screen. In Arabic the final zoom keeps both.
- **The takes:**
  - recorded 13:59–14:07, frame-exact at 2880×1620, Arabic and English in parallel;
  - the chained group (s06–s10) was taken again at 14:10 after decision 110;
  - no take reported a problem;
  - reviewed on contact sheets of each take and on 18 stills per language from the edit (`film/out/stills/`).
- **Narration:** the voice-over is unchanged. `narration.test.js` passes, so its numbers (12, 31, 9, 88%, 19 points, 2,000 futures, 8 nurses) still match the engine.
- **The films** in `dist/video/` (rendered 14:19–14:54):

  | File | Length | Size | Loudness | True peak |
  |---|---|---|---|---|
  | `tebyan-film-ar.mp4` (Arabic, narrated) | 2:08 | 58.3 MB | −14.0 LUFS | −1.2 dBTP |
  | `tebyan-film-ar-novo.mp4` (Arabic, no narration) | 2:08 | 59.4 MB | −13.9 LUFS | −1.3 dBTP |
  | `tebyan-film-en.mp4` (English, narrated) | 1:48 | 53.4 MB | −14.0 LUFS | −1.4 dBTP |
  | `tebyan-film-en-novo.mp4` (English, no narration) | 1:48 | 53.9 MB | −13.9 LUFS | −1.3 dBTP |

- **Checks** (`film/scripts/check.mjs` → `dist/video/checks.json`): no black frames in any of the four. The only stretches over 2 s that the freeze detector flags are intended holds:
  - **The radio call:** the camera holds on the transcript while the words light up one by one and the waveform fills. That change is too small for the detector; I checked it frame by frame.
  - **The cut card:** about 2 s.
  - **The end card.**
  - The contact sheet of every shot's midpoint is `docs/screens/film-contact-sheet.png`.
- **The link's copy:** `console/media/tebyan-film-ar.mp4` (23.6 MB, 1080p, 1,327 kb/s video, under the 24 MB limit), served at `/video`. Checked on the link at 15:00, after the deploy:
  - it answers 200 with all 23,567,378 bytes, the same file as here (SHA-256 match);
  - a byte range answers 206 (`bytes 0-1023/23567378`), so a phone can seek.

### §10 «بعد النهائي»
These are not done today, on purpose:
- **Real security:** SSO, encryption, and device and session management.
- **Concurrency hardening** beyond the two tests in §5: out-of-order and lost messages, and retries after a network drop.
- **Browsers and phones:** Safari, Firefox and PWA testing, and a full phone pass beyond the stacking in §6.
- **Model calibration** against real data.
- **Wider scope:**
  - departments other than the ICU;
  - the national command centre;
  - EMS routing, which slide 10 marks as a goal that needs Civil Defence.

## Role payloads (§2.2)
I measured each payload on a fresh server with production scoping, after a call, a request (approved, assigned, confirmed) and an approved transfer, each made from its own role. Results:

| Role | Keys | Size | Outside its list | Missing |
|---|---|---|---|---|
| EMS | 12 | 2.0 KB | none | none |
| ICU | 24 | 32.5 KB | none | none |
| Nursing | 27 | 34.9 KB | none | none |
| Beds | 18 | 18.6 KB | none | none |
| Admin | 14 | 10.6 KB | none | none |
| Super | 19 | 24.8 KB | none | none |

- **EMS:**
  - receives none of `forecast`, `network`, `params`, `requests`, `alerts` or `log_recent`;
  - receives only its own calls, their ACKs and the scenario time;
  - its call rows hold only the 12 allowed fields.
- **Super:** receives no forecast, requests, alerts or contrib.
- **No session:** gets the frame only: version, mode, role, clock and hospital.
- **Flow results:**
  - call 200, request 201, approve 200;
  - a second approve 409;
  - assign N-014 200, confirm 200;
  - transfer T001 approve 200.
- **Tests:** the same checks run in `npm test` (scope tests, one per role).

## Before and after
`docs/screens/fix-before-*.png` were taken at 11:53 and `fix-after-*.png` at 14:19. Both use the same script on a fresh server: EMS before the call, then the call, then Tonight, risk and network.

| Page | Before | After | What changed |
|---|---|---|---|
| Tonight (ICU) | `fix-before-tonight.png`, `-full` | `fix-after-tonight.png`, `-full`, `fix-after-tonight-floor.png` | See below. |
| EMS | `fix-before-ems.png`, `-full` | `fix-after-ems.png`, `-full`, `fix-after-ems-call.png` | See below. |
| Nursing (risk) | `fix-before-nursing.png`, `-full` | `fix-after-nursing.png`, `-full` | See below. |
| Network (beds) | `fix-before-network.png`, `-full` | `fix-after-network.png`, `-full` | See below. |

- **Tonight:**
  - **Before:** a petrol hero with «31%» under one global menu.
  - **After:** the answer line; the KPI row (70% · 4 · −1 · 31% «كان 12%…»); the 2,000 futures; the 72-hour fan; and the alerts. The floor plan is a second view.
- **EMS:**
  - **Before:** library cards and a dark send panel.
  - **After:** screen 5's three columns. The extra shot shows a call played and sent, with 6 AA and the ACK.
- **Nursing (risk):**
  - **Before:** a heat bar and an empty requests card.
  - **After:**
    - the before/after bars with the 25% line;
    - the what-if card (68% / 9%);
    - the alerts with «تم الاطلاع».
- **Network (beds):**
  - **Before:** a decision card list with small charts.
  - **After:** the hospitals × time table, with the T001 proposal, its arrow and the receiving row.

## Check first (Thu morning)
1. **The fallback video is still the old one.** `tebyan-fallback.mp4` on the Desktop is from 1/12 22:15, before both restyles and today's screens, and I did not touch it.
   - Either record it again,
   - or play `dist/video/tebyan-film-ar-novo.mp4`: today's screens, no narration, made for a live voice-over.
2. **Copy the new USB zip.** `dist/tebyan-usb.zip` was rebuilt after the final deploy, with today's build, this report and the four new films (283.5 MB).
   - The same zip is now `Desktop\tebyan-usb.zip`. The first night's copy that was there (1/12 22:29) moved to `backups/desktop-tebyan-usb-0112-2229.zip`.
   - I extracted it to a clean folder and ran the tests there: 185 tests, 184 pass, 0 fail. The one skip is `narration.test.js`: its text, `film/assets/vo/`, is film build media that the zip leaves out on purpose. It passes here on the dev PC.
   - A zip made before today's changes has the old screens.
3. **Do the cold starts** again with Wi-Fi off on the stage laptop (runbook §7), because the code changed.
4. **Play the story once on the stage laptop** («شاهد العرض», 128 s). It changes roles by itself.
5. **Open `/video` on an iPhone once.** As before, no Safari ran here.

## Kept open (none changes a number)
- Admin and EMS have no assumptions page, so «مصادر الأرقام» cannot open for them.
- **The «%» sign:** server sentences carry a bare «%» that reads «%31.1» in Arabic. The pages wrap it for display. The fix at source belongs in `state.js` after the final.
- **What-if:** the what-if card calls `/whatif` twice per state version, so the audit log gets two entries per version.
- **Second transfer approval:** approving the same transfer a second time answers 404 (no open proposal by that id), not 409. §5 asks for 409 only for requests.
- **Leftovers:** `style.css` still holds dead `.ems-*` rules, and `tab.viewOnly` is an unused string.
- **Film framing:** in s08b the nursing card sits at the side of the frame, because the camera cannot pan past the page edge and the card grows at each step.

---

The art direction swap report follows, unchanged.

# Report · art direction swap (Wed 2/12)

**Everything in your swap brief is done.** The brief is saved as you sent it in `docs/ART-DIRECTION-v6.md`.
- Every page has the v6 look.
- The contrast test checks it.
- The four films are rendered in the new look.
- `/video` plays the Arabic film on the link.

**Unchanged:** pages, roles, the access matrix, the engine and every number. `npm test` passes 128 of 128, and `tests/lock.json` is unchanged (hash `acc2e14212bd`). The PC stays on.

**Link:** https://tebyan-haac.abdalrhmankurdi12.workers.dev, with the film at `/video`.
- Deploy 785238a7 at 09:30: the look.
- Deploy 991f5822 at 11:27: the films and the fixes below.
- Deploy 34f22091 at 11:43: `/video` answers byte ranges and HEAD, so Safari plays it and any browser can seek (95).
- Each is a row in `docs/NIGHT_LOG.md`.

## What changed (DECISIONS 78–95)
- **DNA:** Clinical Modernism: Swiss type, hard-edge colour blocks, functional motion. Gradients, glass, glows, heavy shadows and coloured card edges are gone, and the contrast test fails on any of them.
- **Colour:**
  - The brand colours (teal #0F8B8D, petrol #102D38) never carry data. The data colours (stable #16835D, warning #D69A24, critical #C63F48, info #4975B8) never decorate.
  - The signature is the petrol header with a teal band, and the petrol hero panel with a white number.
  - One function maps the odds to a data colour, from the admin's alert settings (25% and 40%).
- **Type:** IBM Plex Sans Arabic, Inter and Plex Mono, bundled (OFL). Readex Pro and Reem Kufi are gone. Swiss scale 12 · 14 · 16 · 20 · 28 · 40 · 64 · 112.
- **Shape:**
  - radius 8/6/4, 1px rules, and a hairline shadow at most;
  - Lucide icons (ISC) at 20px with a 1.75 stroke;
  - a Comfortable/Compact switch in the user menu.
- **Motion:** transitions run 150–250 ms. A changed value gets an info outline, the earlier result stays as a ghost, and a delta badge counts the printed points («+19 نقطة»). Reduced motion turns all of it off.
- **States (§6):** skeleton, empty, error, offline, stale, disabled with the reason, and not yet received.
  - While the feed is cut, the stale badge says «بيانات قديمة · آخر تحديث 09:30».
  - Every forecast panel says when and from where: «آخر تحديث 09:30 · حكيم · HL7 · محاكاة».
- **Decision cards (§7)** on Tonight, Nursing management and Network:
  - built by the server from the engine, with no LLM;
  - each shows the decision, the reason, the data used, the P10–P90 range, and three options with their odds: 31% / 9% / 19% after the call, 9% / 2% / 5% after the ninth nurse;
  - approve or decline, each logged; every card says «القرار للمسؤول المختص».
- **§8 fixes:**
  - the tail label stays inside the distribution panel;
  - the role picker's title stands clear, with no stripes (`docs/screens/after-roles.png`).
- **Found and fixed during the run:**
  - **«مقترح»:** a decided card no longer marks an option «مقترح» (91).
  - **`/video`:** it answers a readable 404 if the film is ever missing. Its web copy carries no x264 tag, so the offline test stays strict (92).
  - **Byte ranges on the link:** `/video` sent the whole film for every request, and Safari plays no video without byte ranges. The worker now cuts the range itself, HEAD answers, and a new test covers the local server (95).
  - **The USB zip:** `dist/tebyan-usb.zip` was a tar file named `.zip`, and Extract All would have failed on the stage laptop. It is a real zip now, built by `python tools/usb_zip.py` (93).
  - **The films:** two missed the night build's loudness ceiling, and one held a still frame for 5 s. Both are fixed (94).
  - **The runbook:** the test count is now 128 (it said 106), and the film is rebuilt with `node tools/film/takes.js ar|en`.

## Before and after
| Page | Before (v5, this morning) | After (v6) |
|---|---|---|
| Tonight | `docs/screens/before-tonight.png` | `docs/screens/after-tonight.png` |
| EMS | `docs/screens/before-ems.png` | `docs/screens/after-ems.png` |
| Network | `docs/screens/before-network.png` | `docs/screens/after-network.png` |

## Contrast, as measured
`tests/contrast.test.js` measures 251 pairs straight from `console/style.css`. The full table is `docs/contrast-v6.md`.

| Pair | Ratio | Rule |
|---|---|---|
| White on petrol (hero number, header, main buttons) | 14.44:1 | big numbers: 7:1 or more |
| Ink-2 on white (body text) | 7.86:1 | text: 4.5:1 or more |
| Petrol on warning (warning fill, stale badge) | 5.85:1 | text on a fill: 4.5:1 or more |
| Muted on white / on canvas | 5.26:1 / 4.93:1 | text |
| White on critical / stable / info | 4.99:1 / 4.73:1 / 4.65:1 | text on a fill |
| Muted on canvas-2 (disabled buttons), the lowest text pair | 4.56:1 | text |
| Teal on white | 4.12:1 | so teal is never small text (24px and up only) |
| Info outline on petrol (a changed value), the lowest mark | 3.11:1 | marks: 3:1 or more |
| Warning used as a mark | 2.14–2.47:1 | allowed only with a second cue that passes; all 5 uses have one (83) |

## The film
The film was rendered after the swap, from new takes of the v6 product.
- **One story:** every shot shows the same call S001, request R001 and transfer T001 (90).
- **The camera** follows the layout measured in each language (89).

| File (in `dist/video/`) | Length | Size | Loudness | True peak |
|---|---|---|---|---|
| `tebyan-film-ar.mp4` (Arabic, narrated) | 2:08 | 43.6 MB | −14.0 LUFS | −1.4 dBTP |
| `tebyan-film-ar-novo.mp4` (Arabic, no narration) | 2:08 | 44.2 MB | −13.9 LUFS | −1.2 dBTP |
| `tebyan-film-en.mp4` (English, narrated) | 1:48 | 43.0 MB | −14.0 LUFS | −1.2 dBTP |
| `tebyan-film-en-novo.mp4` (English, no narration) | 1:48 | 43.4 MB | −13.9 LUFS | −1.2 dBTP |

**Checks:**
- **Black frames:** none, in all four.
- **Freezes over 2 s:** only the end card's intended hold, the last 4–6 s of each film.
- **Files:** the results are in `dist/video/checks.json`. The contact sheet is `docs/screens/film-contact-sheet.png`, and the review stills are `film/out/stills/sheet-ar.png` and `sheet-en.png`.

**`/video`:** a 1080p web copy of the Arabic film (23.4 MB, under the 24 MB limit). On the link it answers with byte ranges, which Safari needs (95):
- HEAD gives 200.
- `bytes=0-1` gives 206 with 2 bytes.
- A seek to byte 20,000,000 gives 206, byte for byte the file.
- A range past the end gives 416.
- In a browser the film loads (2:08, 1920×1080) and plays after a seek to 1:40.

**Rebuild:** `node tools/film/takes.js ar` (and `en`), then the steps in runbook §8. Tested: a rerun gave the same camera marks and the same ids, and the chain shots came out bit-identical.

## Check first (Thu morning)
1. **The fallback video is out of date.** `tebyan-fallback.mp4` on the Desktop is from 1/12 22:15, before both restyles, so it shows the old look. Either record it again, or play `dist/video/tebyan-film-ar-novo.mp4`: the new look, no narration, made for a live voice-over.
2. **Copy the new USB zip.** Put the new `dist/tebyan-usb.zip` (218.6 MB, with the four films) on the USB stick. The old one would not open with Extract All.
3. **Do the cold starts.** As before, do two cold starts with Wi-Fi off on the stage laptop (runbook §7).
4. **Open `/video` on an iPhone once.** I could test it only with curl and Chromium. Safari's own pattern (2 bytes first, then ranges) answers correctly, but no Safari ran here.

---

The night build's report follows, unchanged.

# Morning report · night build (Tue 1/12 → Wed 2/12)

**Not everything in TEBYAN_NIGHT_BUILD.md was finished.**
- The usage limit stopped the work at about 00:40.
- You told it to carry on and to turn the PC off at 05:00 Jordan time.
- It resumed at 03:48 and scheduled the shutdown then (`shutdown /s /t …`; cancel with `shutdown /a`).

Blocks were done in §11 order. **A–E and G are done (every page in §3.3 now exists), and H's USB zip is built. F (the film) is not made:** it could not be done properly before 05:00, so the time went to the pages instead (decision 71).

**Link:** https://tebyan-haac.abdalrhmankurdi12.workers.dev. The last deploy is in the last row of `docs/NIGHT_LOG.md` (992bbc61 at 04:20).

## Done, by block

**A: structure.** Six roles, sections and the access matrix (`config/rbac.json`), AR/EN strings (`console/i18n/`), and `docs/SYSTEM.md` (why each role and page exists).

**B: forecast first.**
- **Engine (§4.2):**
  - per shift: `p_short`, `p_short_plus1`, the 2,000-futures histogram, 24 fixed paths, before/after;
  - `contrib` (why it changed), alerts (25% and 40% within 24 h), `POST /whatif`, planning level and units per session.
- **Console v4,** in the boards' design system (Readex Pro, Reem Kufi and IBM Plex Mono bundled as woff2):
  - **Sign-in:** the logo, the line, AR/EN switch, «الدخول عبر حساب المستشفى (محاكاة)», «شاهد العرض · دقيقتان».
  - **Role choice:** six cards.
  - **Sections and page tabs:** per role.
  - **الليلة:** the big %, the meter, «في 623 ليلة من 2,000…», «كانت 12% قبل نداء الدفاع المدني», «أُبلغت إدارة التمريض الساعة 09:30», need against roster, «ممرض تاسع ينزّل الاحتمال من 31% إلى 9%», the request button, the distribution with the before ghost and shortage tail, and a compact 72-hour fan.
  - **الـ 72 ساعة:**
    - the fan: band with 2px edges, P80 gradient, previous P80, staffed steps, capacity, 24 futures redrawn in a stagger;
    - a time axis from now to +72 h, running right to left in Arabic;
    - risk pills;
    - a scrubber with the chosen shift's distribution.
  - **English:** a full LTR mirror.
  - **Phone:** works at 390px.

**C: access and sessions.**
- The server enforces the matrix on every endpoint: a 403 with the reason in the session language. Example: «دور «إدارة الأسرّة» لا يملك صلاحية طلب ممرض في «طلبات الممرضين».»
- Session cookie: HttpOnly, SameSite=Lax, 2 h idle, holding role and language.
- One Durable Object per visitor.
- «HL7 · محاكاة» on the link instead of the MLLP address.
- Tests:
  - every endpoint × every role;
  - two simulations in one process never see each other;
  - the stage path twice, each in its own session, matching the lock with a new signal ID.
- `npm run preflight` now signs in as EMS. On this PC it flags only the OpenRouter key in the environment, as before.

**D: radio calls.**
- **Audio:** 4 calls × 2 languages (Piper: kareem, kareem pitched down, ryan, alan) and desk replies in a second voice. All are −16 LUFS; durations and peaks are in `docs/AUDIO.md`.
- **Parser:** on the Civil Defence side (`src/sim/ems/parser.js`). It handles Arabic and English, number words, «ولا»/"no", and the ETA phrases, and refuses a wrong sum or a missing field.
- **«نداء جديد» page:**
  - library;
  - play, waveform, words appearing in step with the voice;
  - the fields underlined (cause, total, red, yellow, green, arrival);
  - «يطلع: أعداد فقط»;
  - the counts chip;
  - «أرسل الأعداد» → six HL7 rows → AA.
- A test proves no transcript phrase reaches `/state`, `/log` or the API.

**E (most):**
- **«نظرة الخطر»** (nursing home): the probability heatmap with the alerted shifts outlined, three «الآن» cards, requests with approve/decline (31% → 9%), and alerts with acknowledge.
- **«ليش تغيّر الرقم»:** a waterfall per shift in points and in P80 beds (12.1 → +19 fire call → −22 nurse → 9.1).
- **«الشبكة»:** six mini fans with band, no-bed odds and distance; the suggested transfer with approve/decline; the note on routing ambulances.
- **«النقلات»** and **«التنبيهات»**.
- **Story mode «شاهد العرض»:** the §6 timeline in about two minutes, with captions, pause/skip/exit and the end card, ending on sign-in. It runs in the visitor's own session.

## Tests
- `npm test`: **123 passed, 0 failed** (26 files) at the last checkpoint. **Lock unchanged** (sha256 acc2e14212bd…).
- **§4.3 cross-checks:** all exact.
  - Tonight before the call: 12.1% / 2.0% / 241 futures. After: 31.1% / 9.1% / 623.
  - All 9 `p_short` values and both histograms are identical.
- **Contrast:** `tests/contrast.test.js` measures every pair. Two fixes came from it: the ghost uses #64748B instead of #94A3B8 (2.56:1), and the risk meter dropped its amber end (2.15:1).

## Film (§9)
**Not made.**
- Ready as inputs: the Arabic and English narration (`film/assets/vo/`, 11 lines each, −16 LUFS) and the radio calls.
- Story mode now plays on the link and is the source for the raw takes.
- Still to do: music, sound design, Remotion edit, the four MP4s, `/video`, and the checks.

**G:**
- **«ماذا لو»:** a call preset, a nurse −1/+1 on any shift, and census ±2, side by side with now. Trying the fire call gives 12% → 31% (+19), the same as the real call; nothing is saved.
- **«الوحدات والجداول»** and **«التخطيط والتنبيهات»:** each opens with the fan, then steppers, P75/P80/P90, the thresholds and «استرجاع الافتراضي».
- **«ملخص المناوبة»:** one A4 page with a print button and print CSS.
- **«سجل الموثوقية»:** both Beta curves, before and now.
- **Platform:** «صحة النظام» (recompute timeline first), «الافتراضات ومصادرها», «سجل التدقيق» with filters, «التكامل مع حكيم» (HL7 traffic and the two simulators), «المستشفيات».

**H (part):** `dist/tebyan-usb.zip` (about 22 MB): the project without node_modules, with the radio audio, the narration, the runbook and this report. No films yet.

## Not done yet
- **F: the film.**
  - Ready as inputs: the narration (`film/assets/vo/`, Arabic and English, 11 lines each) and the radio calls.
  - Story mode plays on the link and is the source for the raw takes.
  - Still to do: music, sound design, Remotion edit, the four MP4s, `/video`, and the checks.
- **Signals and users pages** (built last, at 04:20): «الإشارات الواردة» (record arrivals and cancellations), «النداءات المرسلة», «قائمة العمليات», «تحديثات الإشغال» and «المستخدمون والأدوار» (fictional IDs and the matrix). They are working but simple, and none has a page of its own in `docs/DESIGN.md` yet.
- **English films** (with F).

## Check first
1. **Press «شاهد العرض» on the link** and watch the two minutes with sound on. That covers Tonight, the 72 hours, the radio call, the 12% → 31% change, why it changed, the nurse decision, the network and the feed cut.
2. **Listen to `console/audio/call-1-ar.mp3`** (the stage call) and the English ones. Decide whether the voices and the radio sound are right for the film.
3. **Decide what comes next for Thursday.** Since the demo is a video, I'd do the film (F) next, built from story mode with the narration and radio audio already made. After that: polish the pages built last (signals, users) and the English pass.
