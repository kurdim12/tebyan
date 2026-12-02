# Night build log (Tue 1/12 → Wed 2/12)

The working log for `TEBYAN_NIGHT_BUILD.md`. Each block's checkpoint is recorded here: the time, the tests, the backup, the deploy. The decisions themselves are in `docs/DECISIONS.md` (46 onward).

## Before block A
- **23:10** The night-build zip was in the project root, not in Downloads. It was extracted through a scratch folder: `TEBYAN_NIGHT_BUILD.md` to the root, and `Forecast.dc.html`, `Radio.dc.html` and `reference_forecast_data.json` to `design/refs/`.
- **23:14** Power: AC standby and hibernate timeouts were already 0 (never). `powercfg /change standby-timeout-ac 0` and `hibernate-timeout-ac 0` were run anyway. §12 restores them to 0, which changes nothing.

## Checkpoints
| Time | Block | npm test | Lock | Backup | Deploy |
|---|---|---|---|---|---|
| 23:15 | A0-start | green 106/106 | acc2e14212bd | backups/2315-A0-start.zip (2861 KB) | — |
| 23:20 | A | green 111/111 | acc2e14212bd | backups/2320-A.zip (2880 KB) | version 1361491e |

## Stopped early: usage limit (Wed 2/12, about 00:40)
The night build stopped in block B because the assistant's usage limit was reached. **The PC was NOT shut down**, because §12 says to shut down only when every block is done.

The link is unchanged: block A's deploy (version 1361491e). No block B deploy was made.

**Done in block B.**
- Engine and server extensions, with tests: p_short, plus1, hist, paths, contrib, alerts, what-if, planning and units settings. The §4.3 cross-checks match exactly. Fixtures were regenerated.
- Fonts bundled as woff2: `docs/licenses/fonts.md`.
- Session endpoints: `/session`, `/session/signin|signout|lang|role`.
- Console v4: `style.css`, `adapter.js`, `charts.js`, `view.js`, `app.js`, `index.html`. It has sign-in, role choice, Tonight, 72 hours, the drawer, English, and works at 390px.
- `tests/contrast.test.js` rewritten (green).
- Tools: `tools/cdp.js` and `tools/shots.js` (headless Edge stills).

**Still red.** `tests/console.test.js` still tests the old v3 adapter. Rewrite it for v4, then run `node tools/checkpoint.js B`.

**Left.**
- Block B: the console test; DESIGN.md heroes per page.
- Blocks C–H in full: RBAC 403s with the test-helper role switching, DO-per-session deploy, radio pages, nursing/network/why/what-if/story, film, admin/platform pages, the USB zip.
- §12 morning report and shutdown.

The audio agent was stopped. Its partial output is in `.build/`, and possibly in `console/audio/`, `src/sim/ems/` and `film/assets/vo/`.
| 03:50 | B | green 132/132 | acc2e14212bd | backups/0350-B.zip (16231 KB) | version 47bec05c |
| 03:54 | C | green 137/137 | acc2e14212bd | backups/0354-C.zip (16945 KB) | version 73c7134e |
| 04:00 | D | green 123/123 | acc2e14212bd | backups/0400-D.zip (17085 KB) | version ffa91266 |
| 04:03 | E1 | green 123/123 | acc2e14212bd | backups/0403-E1.zip (17190 KB) | version 410f5b5e |
| 04:04 | E2 | green 123/123 | acc2e14212bd | backups/0404-E2.zip (17193 KB) | version 8875a34b |
| 04:05 | E3 | green 123/123 | acc2e14212bd | backups/0405-E3.zip (17193 KB) | version 7067651e |
| 04:10 | E4 | green 123/123 | acc2e14212bd | backups/0410-E4.zip (17692 KB) | version 22287cd7 |

## Resumed at 03:48 (you asked to go on and to shut the PC down at 05:00 Jordan time)
- The shutdown was scheduled at 03:48 for 05:00 Jordan time (`shutdown /s /t 4300`); cancel with `shutdown /a`.
- **B:** console test rewritten for v4; checkpoint green, deployed 47bec05c.
- **C:** the access matrix enforced on every endpoint, plus the session, isolation and two-session stage tests; preflight signs in as EMS. Deployed 73c7134e.
- **D:** the Civil Defence parser, `POST /ems/parse` and the «نداء جديد» page. Deployed ffa91266.
- **E:** «نظرة الخطر», requests, alerts and «ليش تغيّر الرقم» (410f5b5e); «الشبكة» and «النقلات» (8875a34b). A percent escape slipped into 8875a34b and was fixed in 7067651e. Story mode deployed 22287cd7.
- **Left:** F (the film), G (what-if, briefing, ledger, admin and platform pages, English films), H (USB zip). See MORNING_REPORT.md.
| 04:12 | G1 | green 123/123 | acc2e14212bd | backups/0412-G1.zip (17831 KB) | version b6263a45 |
| 04:14 | G2 | green 123/123 | acc2e14212bd | backups/0414-G2.zip (17979 KB) | version b29d5a25 |
| 04:16 | G3 | green 123/123 | acc2e14212bd | backups/0416-G3.zip (17982 KB) | version 3ba964a8 |
| 04:18 | G4 | green 123/123 | acc2e14212bd | backups/0418-G4.zip (18236 KB) | version 8fe4d6b0 |
- **G:** «ماذا لو» (b6263a45); admin units and planning (b29d5a25); platform health, assumptions, audit, Hakeem, hospitals (3ba964a8); briefing A4 and reliability ledger (8fe4d6b0). `dist/tebyan-usb.zip` rebuilt at 04:18.
| 04:20 | G5 | green 123/123 | acc2e14212bd | backups/0420-G5.zip (18502 KB) | version 992bbc61 |
- **G (last):** incoming, sent calls, OR list, census, users and roles (992bbc61, 04:20). `dist/tebyan-usb.zip` rebuilt. 123/123 tests, lock unchanged. The local preview server was stopped before the 05:00 shutdown.
| 04:21 | final | green 123/123 | acc2e14212bd | backups/0421-final.zip (18503 KB) | — |
| 08:27 | v5 | green 123/123 | acc2e14212bd | backups/0827-v5.zip (18506 KB) | version 328b44d9 |
| 08:54 | pre-swap | green 124/124 | acc2e14212bd | backups/0854-pre-swap.zip (109220 KB) | — |
| 09:30 | v6-swap | green 127/127 | acc2e14212bd | backups/0930-v6-swap.zip (109926 KB) | version 785238a7 |
| 11:27 | v6-film | green 127/127 | acc2e14212bd | backups/1127-v6-film.zip (448775 KB) | version 991f5822 |
| 11:38 | video-range | green 128/128 | acc2e14212bd | backups/1138-video-range.zip (448778 KB) | version 92245b65 |
| 11:43 | video-final | green 128/128 | acc2e14212bd | backups/1143-video-final.zip (448779 KB) | version 34f22091 |
| 13:58 | fix-integrate | green 184/184 | acc2e14212bd | backups/1358-fix-integrate.zip (462305 KB) | version 46761e93 |
| 14:59 | fix-films | green 185/185 | acc2e14212bd | backups/1459-fix-films.zip (566567 KB) | version cc9b6463 |
| 16:10 | ui-targets | green 185/185 | acc2e14212bd | backups/1610-ui-targets.zip (592386 KB) | version c108b634 |
| 17:37 | film-v2 | green 186/186 | acc2e14212bd | backups/1737-film-v2.zip (726331 KB) | version 261d44c4 |
| 18:00 | film-v2b | green 186/186 | acc2e14212bd | backups/1800-film-v2b.zip (592691 KB) | version 566a2cb5 |
| 18:43 | intro | green 186/186 | acc2e14212bd | backups/1843-intro.zip (612615 KB) | — |
| 19:04 | intro2 | green 186/186 | acc2e14212bd | backups/1904-intro2.zip (618119 KB) | — |
| 19:45 | intro3 | green 186/186 | acc2e14212bd | backups/1945-intro3.zip (638718 KB) | — |
| 20:40 | intro4 | green 186/186 | acc2e14212bd | backups/2040-intro4.zip (668800 KB) | — |
| 21:15 | intro5 | green 186/186 | acc2e14212bd | backups/2115-intro5.zip (870022 KB) | — |
| 21:39 | intro6 | green 186/186 | acc2e14212bd | backups/2139-intro6.zip (1051085 KB) | — |
| 22:04 | intro7 | green 186/186 | acc2e14212bd | backups/2204-intro7.zip (1320150 KB) | — |
| 23:27 | voice-ar | RED 185/186 | acc2e14212bd | — | — |
| 23:28 | voice-ar | green 186/186 | acc2e14212bd | backups/2328-voice-ar.zip (1758769 KB) | — |
| 23:48 | roles | green 186/186 | acc2e14212bd | backups/2348-roles.zip (2187306 KB) | — |
| 00:09 | pre-v7 | RED 185/186 | acc2e14212bd | — | — |
| 00:14 | bmc | green 186/186 | acc2e14212bd | backups/0014-bmc.zip (2539493 KB) | — |
| 00:34 | pre-v7 | green 186/186 | acc2e14212bd | backups/0034-pre-v7.zip (2547933 KB) | — |
