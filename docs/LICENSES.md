# Licenses and sources (night build §1 rule 8)

Everything below was downloaded or made at build time. The product makes no outside request at runtime: fonts and audio are bundled.

## Fonts
From the official Google Fonts repository (github.com/google/fonts); all are under SIL OFL 1.1. Details are in `docs/licenses/fonts.md`, and the license texts are in `docs/licenses/fonts/`. The art direction swap of Wed 2/12 replaced Readex Pro and Reem Kufi with IBM Plex Sans Arabic and Inter (`docs/DECISIONS.md` 78). The film uses the same files. Since the fix plan of Wed 2/12 (§3) the console declares Plex Sans Arabic at 400, 600 and 700 only; the medium (500) file stays bundled because the film loads it.

| File | Font | License | Change |
|---|---|---|---|
| `console/fonts/plex-arabic-{regular,medium,semibold,bold}.woff2` | IBM Plex Sans Arabic 1.101 | OFL 1.1 (reserved name «Plex») | **not modified**: converted to woff2 only |
| `console/fonts/inter.woff2` | Inter 4.001, variable (opsz, wght) | OFL 1.1 (no reserved name) | subset to Basic Latin, Latin-1, punctuation, arrows and math signs (306 code points); woff2 |
| `console/fonts/plex-mono-{regular,medium}.woff2` | IBM Plex Mono 2.3 | OFL 1.1 (reserved name «Plex») | **not modified**: converted to woff2 only |

## Icons
**Lucide** (ISC license, text in `docs/licenses/lucide-ISC.txt`), from github.com/lucide-icons/lucide, downloaded 2/12/2026. The 36 icons the console uses are copied into `console/icons.js` as element lists and drawn at 20px with a 1.75px stroke. No icon font and no runtime request.

## Voices (radio calls, desk replies, narration)
Piper TTS 1.2.0 (MIT), voices from `rhasspy/piper-voices` (tag v1.0.0). Hashes and full notes are in `docs/licenses/audio.md`.

| Voice | Used for | Dataset license |
|---|---|---|
| ar_JO-kareem-medium | no longer used (the app's Arabic calls moved to Gemini on Wed 2/12; film v1's Arabic narration is only in backups) | dataset declares no license |
| en_US-ryan-high | English paramedic (a), desk | RyanSpeech, **CC BY-NC-SA 4.0** (non-commercial) |
| en_GB-alan-medium | English paramedic (b), desk | Mycroft mimic3 (all rights reserved by Mycroft AI) |
| en_GB-northern_english_male-medium | English narrator | OpenSLR 83, **CC BY-SA 4.0** |

**Credit**, shown on the film's end card:
> Voices: Piper TTS (MIT) with kareem, ryan (RyanSpeech, CC BY-NC-SA 4.0), alan (Alan Pope / Mycroft) and northern_english_male (OpenSLR 83, CC BY-SA 4.0), from rhasspy/piper-voices.

These are fine for a non-commercial competition demo. Before any commercial use, review them again: ryan is non-commercial, and kareem's dataset has no declared license.

**Gemini voices.** Google Gemini 3.8 Flash TTS in Google AI Studio (preset voices, the team's own account, free in the UI):
- **The films (v2):** the narration (Arlo) and the paramedic's radio call (Daro).
- **The business model film «تبيان بتسع أسئلة» (Wed 2/12 night):** the narration (Arlo), one take per language; script and style in `film/assets/vo3/SCRIPT.md`. Its end note says the voice and the footage are AI-generated.
- **The app, since Wed 2/12 night:** the four Arabic radio calls (Daro) and the hospital desk's Arabic reply (Arlo). The English calls and desk stay on Piper.
- **The app's takes:** `tools/audio/takes/`. `python -I -X utf8 tools/audio/takes.py` splits them and checks every word with a blind transcript; `node tools/audio/build.js takes` puts them through the app's radio chain.
- **On screen:** the voice chip («دارو · صوت مولّد (Gemini)») and the page note say the voices are AI-generated.

## Film music and sound effects
- **Music (the films, the pitch intro, the canvas film and the narrated business model film):** "Epic Trailer" by The_Mountain, from Pixabay Music, under the Pixabay Content License: free use, commercial use included, no attribution required. The end card and the intro's end note credit it anyway. Source and the other candidates: `film/assets/music-candidates-v2/LICENSE.md`.
  - The first cut's score was synthesized by `film/scripts/music.py` (CC0); film v2 replaced it.
- **Music in the business model film «الجولة»:** "Arabic Epic" by Alec_Koff, from Pixabay Music, under the Pixabay Content License (the same terms). Edited by `film/scripts/round.py` (a jump to the track's own ending) and credited in the film's end note. Source: `film/assets/music-candidates-v2/LICENSE.md` (candidate C).
- **Sound effects in the films:** the numpy-generated set in `film/public/audio/sfx/` (whoosh, swish, press, pop, impact, chime, hit, tick), from the team's earlier films (First Kilo / Rawi), made in code, CC0.
- **Footage in the pitch intro (teasers 1 and 2):** generated from the prompts in `film/assets/intro/VEO-PROMPTS.md`: clips A, B2 and D with Google Gemini video on the team's own account, clip C2 with Google Veo 3.1 Fast through OpenRouter on the team's own credit; labelled on screen as AI-generated («فيديو مولّد بالذكاء الاصطناعي»).
- **Footage in the business model canvas film:** eight clips generated from the prompts in `film/assets/canvas/prompts/` with Google Veo 3.1 Fast (seven) and Veo 3.1 Lite (one, the server room) through OpenRouter on the team's own credit, plus the intro's clip D; labelled on screen as AI-generated. Details: `film/assets/canvas/SCRIPT.md`.
  - «الجولة» (rejected) and the narrated business model film reuse the same clips, labelled the same way. Details: `film/assets/round/SCRIPT.md`, `film/assets/vo3/SCRIPT.md`.
- **Sound effects in the pitch intro:** 19 recordings from Pixabay Sound Effects, under the Pixabay Content License, cut, layered and levelled by `film/scripts/intro.py` (the radio call's siren, cab, static and squelch included). Titles, authors and pages: `film/assets/sfx-pixabay/LICENSE.md`.
  - The canvas film, «الجولة» and the narrated business model film reuse those cuts (`film/public/audio/intro-fx/`) and three swishes from the films' numpy set.

## Tools (build-time only, not shipped)
- **Remotion 4.0.534:** the film edit, in `film/` with its own `package.json`, so the product keeps zero dependencies. Free for a small team under the Remotion license.
- **ffmpeg 8.0.1** (already installed): radio chain, mixing, loudness, encodes.
- **fontTools 4.56** (already installed): font subsetting.
- **Microsoft Edge** (already installed), driven over the DevTools protocol: stills and the frame-exact raw takes (`tools/cdp.js`, `tools/film/`).
