"""The business model film, narrated: «تبيان بتسع أسئلة» (Wed 2/12, about midnight). The user threw out «الجولة»: «all
of it the song no voice over the concept is trash also it didnt make anyone understand». So this one is built to be
understood: Arlo (the film's narrator) asks each block's question and answers it in plain Jordanian Arabic, every key
phrase lands on screen as he says it, the film's music (A, «Epic Trailer») sits under the voice, and the drop lands on
the price. Script approved by the user before it was recorded ("Yes, record it").

Inputs:  film/assets/vo3/<lang>-bmc-take1.wav (Google AI Studio, Gemini 3.8 Flash TTS, voice Arlo, one take) and its
         .words.json (faster-whisper large-v3 word timings: a blind transcript).
Outputs: film/public/audio/explain-<lang>.wav   voice + ducked music, mixed (the drop and the dead stop baked in)
         film/src/explain-<lang>.json           the timeline (src/Explain.tsx renders it)
python -I -X utf8 film/scripts/explain.py
"""
import json
import re
import subprocess
from pathlib import Path

import numpy as np
import soundfile as sf

FILM = Path(__file__).resolve().parent.parent
PUB = FILM / 'public'
VO = FILM / 'assets' / 'vo3'
FPS, SR = 30, 48000
MUS = json.loads((FILM / 'scripts' / 'music-v2.json').read_text(encoding='utf-8'))['tracks']['A']
BEAT = 60 / MUS['bpm']
BAR = 4 * BEAT
DOWN0 = MUS['drop'] + MUS['beatPhase']   # 56.275 s: the drop's downbeat in the track
BREATH = 1.875                           # the track's silence before the drop starts this long before the downbeat
LEAD = 1.2                               # the voice starts here (s); the canvas draws itself first
DUCK_DB = -10.0                          # the music under the voice
VO_LUFS = -16.0

# ---------------------------------------------------------------- the words on screen
# Each line: (anchor, block, [beats]). A beat is (anchor, kind, text, detail, chips). The anchor is the first word(s)
# of what the narrator says at that moment, matched in order against the blind transcript (spelling-tolerant).
# kind: 'q' a question, 'a' an answer, 't' a title line. Block 0 is the opening, 10 the close.
TEXT = {
    'ar': {
        'name': 'تبيان', 'label': 'نموذج العمل التجاري', 'ai': 'فيديو مولّد بالذكاء الاصطناعي',
        'note': 'الصوت والمشاهد مولّدة بالذكاء الاصطناعي · الأسعار مقترحة · موسيقى: ⁨Epic Trailer · The_Mountain · Pixabay⁩',
        'blocks': ['', 'شرائح العملاء', 'القيمة المقدّمة', 'القنوات', 'العلاقة مع العملاء', 'مصادر الإيرادات', 'الموارد الرئيسية',
                   'الأنشطة الرئيسية', 'الشركاء الرئيسيون', 'هيكل التكاليف'],
        'lines': [
            ('التبيان|تبيان', 0, [('التبيان|تبيان', 'a', 'تبيان بيعرف قبل كل شفت:', None, []),
                          ('كم', 'a', 'كم سرير… وكم ممرّض.', 'بتحتاج العناية المركزة', []),
                          ('وهذا|وهاد', 'a', 'نموذج عملنا… بتسع أسئلة.', None, [])]),
            ('مين', 1, [('مين', 'q', 'مين بيدفع؟', None, []),
                              ('وزارة', 'a', 'وزارة الصحة', 'عن طريق EHS، وبعدها المستشفيات الخاصة', []),
                              ('ومين', 'q', 'ومين بيستخدمه؟', None, []),
                              ('مشرفة', 'a', 'مشرفة التمريض + مدير الأسرّة', None, []),
                              ('ومنبلش|وبنبلش|باربع', 'a', 'البداية: 4 مستشفيات حكومية', 'إشغالها فوق 90%', ['بيانات 2024'])]),
            ('ليش', 2, [('ليش', 'q', 'ليش يختارونا؟', None, []),
                        ('لانه', 'a', 'الفجوة بتبيّن… وهي لسّا بتنسدّ.', None, []),
                        ('وبالمحاكاة', 'a', '33% شفتات إضافية أقل', None, ['محاكاة، P50'])]),
            ('كيف', 3, [('كيف', 'q', 'كيف بنوصل؟', None, []),
                              ('تجربة', 'a', 'EHS: تجربة ← عقد', None, []),
                              ('وبعدها', 'a', 'بعدها الخاص مباشرة ← الخليج', None, [])]),
            ('كيف', 4, [('كيف', 'q', 'كيف بنكسب ثقتهم؟', None, []),
                              ('تجربة', 'a', 'تجربة 90 يوم… ببلاش', 'ممولة بمنحة', []),
                              ('باهداف', 'a', 'أهداف مختومة من أول يوم', None, []),
                              ('اذا', 'a', 'تحقّقت؟ عقد سنوي.', None, []),
                              ('واذا لا', 'a', 'لا؟ بنوقف… وبننشر النتيجة.', None, [])]),
            ('قديش السعر', 5, [('قديش', 'q', 'قدّيش السعر؟', None, []),
                               ('السعر المقترح', 'a', '3 دنانير للسرير بالشهر', None, ['مقترح']),
                               ('يعني', 'a', 'مستشفى 200 سرير = 7,200 دينار بالسنة', None, []),
                               ('ونقطة', 'a', 'التعادل: حوالي 7 مستشفيات', None, [])]),
            ('على شو|عشو', 6, [('على شو|عشو', 'q', 'على شو معتمدين؟', None, []),
                           ('محرك', 'a', 'محرّك تنبؤ ← حكيم عبر HL7', None, []),
                           ('وبروتوكول', 'a', 'بروتوكول تحقّق مجرّب', 'على حوالي 90 مؤسسة صحية بإنجلترا (NHS)', ['مجرّب'])]),
            ('شو بنعمل', 7, [('شو بنعمل', 'q', 'شو بنعمل كل يوم؟', None, []),
                             ('منتنبا|بنتنبا', 'a', 'بنتنبأ…', None, []),
                             ('ومنقيس|وبنقيس', 'a', 'بنقيس دقّتنا…', None, []),
                             ('ومنجهز|وبنجهز', 'a', 'وبنجهّز كل مستشفى جديد.', None, [])]),
            ('مين معنا', 8, [('مين معنا', 'q', 'مين معنا؟', None, []),
                             ('نستهدف|بنستهدف', 'a', 'EHS · مركز الصحة الرقمية · جمعية المستشفيات الخاصة', None, ['مستهدف']),
                             ('وكله', 'a', 'على معايير المجلس التمريضي الأردني', None, [])]),
            ('وقداش|وقديش', 9, [('وقداش|وقديش', 'q', 'وقدّيش بيكلّفنا؟', None, []),
                          ('خطتنا', 'a', 'حوالي 44,000 دينار بالسنة', 'فريق من 3 + استضافة ومحاسبة', ['خطتنا']),
                          ('والتجربة', 'a', 'التجربة: 15,000 دينار', 'ممولة بمنحة', [])]),
            ('بينبع|بينباع', 10, [('بينبع|بينباع', 't', 'بينباع للمستشفيات.', None, []),
                            ('بينستخدم', 't', 'بينستخدم عند محطة التمريض.', None, []),
                            ('وسعره', 't', 'وسعره… بالسرير.', None, []),
                            ('هاد', 'n', 'تبيان', None, [])]),
        ],
        'cards': ['', ('الوزارة بتدفع · التمريض بيستخدم', 'البداية: 4 مستشفيات فوق 90% إشغال'), ('الفجوة بتبيّن وهي لسّا بتنسدّ', '33% شفتات إضافية أقل (محاكاة، P50)'),
                  ('EHS: تجربة ← عقد', 'بعدها الخاص مباشرة، ثم الخليج'), ('تجربة 90 يوم مجانية (منحة)', 'أهداف مختومة: عقد، أو بنوقف وبننشر'),
                  ('3 دنانير للسرير بالشهر', 'التعادل: حوالي 7 مستشفيات (مقترح)'), ('محرّك تنبؤ + ربط HL7 (حكيم)', 'تحقّق مجرّب على حوالي 90 مؤسسة بإنجلترا'),
                  ('تنبؤ يومي وقياس دقته', 'وتجهيز كل مستشفى جديد'), ('EHS · الصحة الرقمية · المستشفيات الخاصة', 'مستهدفين · على معايير المجلس التمريضي'),
                  ('حوالي 44,000 دينار بالسنة', 'التجربة: 15,000 دينار (منحة)')],
    },
    'en': {
        'name': 'Tebyan', 'label': 'BUSINESS MODEL CANVAS', 'ai': 'AI-generated footage',
        'note': 'AI-generated voice and footage · proposed prices · Music: "Epic Trailer" by The_Mountain (Pixabay)',
        'blocks': ['', 'Customer segments', 'Value proposition', 'Channels', 'Customer relationships', 'Revenue streams', 'Key resources',
                   'Key activities', 'Key partners', 'Cost structure'],
        'lines': [
            ('before', 0, [('before', 'a', 'Before every shift, Tebyan knows', None, []),
                           ('how', 'a', 'how many beds… and how many nurses.', 'the ICU will need', []),
                           ("here's", 'a', 'Our business model… in nine questions.', None, [])]),
            ('who pays', 1, [('who pays', 'q', 'Who pays?', None, []),
                             ('the ministry', 'a', 'The Ministry of Health', 'through EHS, then private hospitals', []),
                             ('who uses', 'q', 'Who uses it?', None, []),
                             ('charge', 'a', 'Charge nurses + bed managers', None, []),
                             ('we start', 'a', 'First: 4 public hospitals', 'above 90% occupancy', ['data 2024'])]),
            ('why', 2, [('why', 'q', 'Why would they choose us?', None, []),
                        ('because', 'a', 'The gap shows up… while it can still be filled.', None, []),
                        ('in simulation', 'a', '33% fewer extra shifts', None, ['simulation, P50'])]),
            ('how do we reach', 3, [('how do we reach', 'q', 'How do we reach them?', None, []),
                                    ('a pilot', 'a', 'EHS: pilot → contract', None, []),
                                    ('then private', 'a', 'Then private hospitals → the Gulf', None, [])]),
            ('how do we earn', 4, [('how do we earn', 'q', 'How do we earn their trust?', None, []),
                                   ('a 90|a ninety', 'a', 'A 90-day pilot… free', 'grant-funded', []),
                                   ('with targets', 'a', 'Targets sealed on day one', None, []),
                                   ('met', 'a', 'Met? An annual contract.', None, []),
                                   ('missed', 'a', 'Missed? We stop… and publish.', None, [])]),
            ('how much', 5, [('how much', 'q', 'How much?', None, []),
                             ('our proposed', 'a', 'JOD 3 per bed per month', None, ['proposed']),
                             ('so a', 'a', 'A 200-bed hospital = JOD 7,200 a year', None, []),
                             ('break', 'a', 'Break-even: about 7 hospitals', None, [])]),
            ('what do we build', 6, [('what do we build', 'q', 'What do we build on?', None, []),
                                     ('a forecasting', 'a', 'A forecasting engine → Hakeem over HL7', None, []),
                                     ('and a validation', 'a', 'A validation protocol, tested', 'on about 90 NHS trusts in England', ['tested'])]),
            ('what do we do', 7, [('what do we do', 'q', 'What do we do every day?', None, []),
                                  ('forecast', 'a', 'Forecast…', None, []),
                                  ('measure', 'a', 'measure our accuracy…', None, []),
                                  ('and set', 'a', 'and set up each new hospital.', None, [])]),
            ("who's with", 8, [("who's with", 'q', "Who's with us?", None, []),
                               ("we're targeting", 'a', 'EHS · MoH Digital Health Centre · Private Hospitals Association', None, ['targets']),
                               ('all on', 'a', 'On Jordanian Nursing Council standards', None, [])]),
            ('what does it cost', 9, [('what does it cost', 'q', 'What does it cost?', None, []),
                                      ('our plan', 'a', 'About JOD 44,000 a year', 'a team of 3 + hosting and accounting', ['our plan']),
                                      ('and 15|and fifteen', 'a', 'The pilot: JOD 15,000', 'grant-funded', [])]),
            ('sold', 10, [('sold', 't', 'Sold to hospitals.', None, []),
                          ('used', 't', "Used at the nurses' station.", None, []),
                          ('priced', 't', 'Priced per bed.', None, []),
                          ('this is', 'n', 'Tebyan', None, [])]),
        ],
        'cards': ['', ('MoH pays · nurses use it', 'First: 4 MoH hospitals above 90% occupancy'), ('Gaps found while they can still be filled', '33% fewer extra shifts (simulation, P50)'),
                  ('EHS: pilot → contract', 'Then private hospitals direct, then the GCC'), ('90-day pilot, free (grant)', 'Sealed targets: contract, or we stop and publish'),
                  ('JOD 3 per bed per month', 'Break-even: about 7 hospitals (proposed)'), ('Forecasting engine + HL7 (Hakeem)', 'Validation tested on about 90 NHS trusts'),
                  ('Daily forecasts, accuracy measured', 'And each new hospital set up'), ('EHS · MoH Digital Health · private hospitals', 'Targets · on Nursing Council standards'),
                  ('About JOD 44,000 a year', 'Pilot: JOD 15,000 (grant)')],
    },
}
ICONS = ['', 'target', 'gem', 'share', 'people', 'chart', 'layers', 'gear', 'link', 'stack']
CLIP = ['icu', 'station', 'icu', 'hospital', 'training', 'beds', 'servers', 'setup', 'partners', 'desk']
MIRROR = {1: {'ar'}, 2: {'ar'}, 6: {'en'}, 7: {'ar'}, 9: {'en'}}
RATE = {3: 0.8, 5: 0.62, 6: 0.9}


def norm(s):
    """Spelling-tolerant form of a word: no diacritics or punctuation, one alef, ha for ta marbuta, ya for alef maqsura."""
    s = s.lower()
    s = re.sub(r'[ً-ْٰـ]', '', s)
    s = re.sub(r'[أإآٱ]', 'ا', s).replace('ة', 'ه').replace('ى', 'ي').replace('ؤ', 'و').replace('ئ', 'ي')
    return re.sub(r"[^\w']", '', s)


def find(words, anchor, i0):
    """Index of the first word at or after i0 where the anchor begins; 'a|b' tries each spelling (the blind transcript
    hears «منوصل» for «بنوصل», «عشو» for «على شو»…) and takes the earliest."""
    hits = [h for h in (find1(words, a, i0) for a in anchor.split('|')) if h is not None]
    return min(hits) if hits else None


def find1(words, anchor, i0):
    """Index of the first word at or after i0 where the anchor's words begin (each anchor word a prefix of, or equal
    to, the transcript word)."""
    toks = [norm(t) for t in anchor.split()]
    for i in range(i0, len(words)):
        ok, j = True, i
        for t in toks:
            if j >= len(words) or not (words[j]['n'].startswith(t[:max(3, len(t) - 1)]) or t.startswith(words[j]['n']) and len(words[j]['n']) >= 3):
                ok = False
                break
            j += 1
        if ok:
            return i
    return None


def frames(path):
    out = subprocess.run(['ffprobe', '-v', 'error', '-count_frames', '-select_streams', 'v:0', '-show_entries', 'stream=nb_read_frames',
                          '-of', 'csv=p=0', str(path)], capture_output=True, text=True, check=True).stdout
    return int(out.strip().strip(','))


def load_vo(lang):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(VO / f'{lang}-bmc-take1.wav'), '-af',
                          'highpass=f=70,acompressor=threshold=-20dB:ratio=2.5:attack=8:release=120,aresample=48000',
                          '-f', 'f32le', '-ac', '1', '-'], capture_output=True, check=True).stdout
    v = np.frombuffer(raw, np.float32).astype(np.float64)
    # a plain RMS level match to about VO_LUFS (the render's loudnorm sets the final level)
    rms = np.sqrt(np.mean(v[np.abs(v) > 0.003] ** 2))
    return v * (10 ** ((VO_LUFS + 3) / 20) / rms)


def build(lang):
    T = TEXT[lang]
    W = json.loads((VO / f'{lang}-bmc-take1.words.json').read_text(encoding='utf-8'))
    words = [dict(w, n=norm(w['w'])) for s in W['segments'] for w in s['words'] if norm(w['w'])]
    # the line starts and every beat, in take seconds
    lines, i0, missing = [], 0, []
    for li, (anchor, block, beats) in enumerate(T['lines']):
        i = find(words, anchor, i0)
        if i is None:
            raise SystemExit(f'{lang}: line {li + 1} anchor {anchor!r} not found after word {i0}')
        bt, k0 = [], i
        for (a, kind, text, detail, chips) in beats:
            k = find(words, a, k0)
            if k is None:
                missing.append((li + 1, a))
                k = k0
            bt.append({'t': words[k]['s'], 'kind': kind, 'text': text, 'detail': detail, 'chips': chips})
            k0 = k + 1 if k is not None else k0
        lines.append({'block': block, 'start': words[i]['s'], 'beats': bt, 'i': i})
        i0 = i + 1
    for li, ln in enumerate(lines):
        j = lines[li + 1]['i'] if li + 1 < len(lines) else len(words)
        ln['end'] = words[j - 1]['e']
    if missing:
        print(lang, 'beats not found (placed at the previous beat):', missing)

    # the drop: the voice ends line 5, the track breathes, the drop's downbeat lands, then «قدّيش السعر؟»
    vo = load_vo(lang)
    l5_end, l6_start = lines[4]['end'], lines[5]['start']
    cut = (l5_end + l6_start) / 2
    drop_film = LEAD + l5_end + BREATH - 0.15          # the voice is out before the track goes silent
    shift = drop_film + 0.35 - (LEAD + l6_start)        # «قدّيش السعر؟» 0.35 s after the drop's downbeat
    film_t = lambda t: LEAD + t + (shift if t >= cut else 0.0)
    for ln in lines:
        ln['start'], ln['end'] = film_t(ln['start']), film_t(ln['end'])
        for b in ln['beats']:
            b['t'] = film_t(b['t'])
    voice_end = lines[-1]['end']
    # the music: track A placed so its drop's downbeat is at drop_film; it stops dead on the first downbeat a beat
    # and a half after the voice ends
    off = DOWN0 - drop_film                              # track time = film time + off
    k = int(np.ceil((voice_end + 1.5 * BEAT + off - DOWN0) / BAR))
    stop = DOWN0 + k * BAR - off
    total_s = stop + 1.6
    n = int(round(total_s * SR))
    m, msr = sf.read(str(PUB / 'audio' / 'music-v2-mix.wav'), always_2d=True)
    assert msr == SR
    mus = np.zeros((n, 2))
    a0 = int(round(off * SR))
    src0, dst0 = max(0, a0), max(0, -a0)
    seg = m[src0:src0 + n - dst0]
    mus[dst0:dst0 + len(seg)] = seg
    # the voice on the film's clock
    v = np.zeros(n)
    c = int(round(cut * SR))
    p1, p2 = int(round(LEAD * SR)), int(round((LEAD + cut + shift) * SR))
    v[p1:p1 + c] = vo[:c][:n - p1]
    rest = vo[c:][:n - p2]
    v[p2:p2 + len(rest)] = rest
    # duck the music under the voice (attack 60 ms, release 500 ms), but not in the breath and the drop's first hit
    env = np.abs(v)
    win = int(0.05 * SR)
    env = np.convolve(env, np.ones(win) / win, mode='same')
    act = (env > 0.01).astype(np.float64)
    hold = int(0.5 * SR)
    act = np.maximum.accumulate(act[::-1])[::-1] * 0 + act      # (keep simple: act as is, smoothed below)
    sm = np.zeros(n)
    att, rel = 1 - np.exp(-1 / (0.06 * SR)), 1 - np.exp(-1 / (0.5 * SR))
    y = 0.0
    for i in range(0, n, 48):                                    # smoothed per millisecond, then held
        x = act[i:i + 48].max()
        y += (att if x > y else rel) * (x - y)
        sm[i:i + 48] = y
    duck = 10 ** (DUCK_DB / 20)
    g = 1 - (1 - duck) * sm
    b0, b1 = int(round((drop_film - BREATH - 0.2) * SR)), int(round((drop_film + 0.3) * SR))
    g[b0:b1] = np.maximum(g[b0:b1], 1.0)
    s0 = int(round(stop * SR))
    g[s0:] = 0
    fade = int(0.015 * SR)
    g[s0 - fade:s0] *= np.linspace(1, 0, fade)
    mix = mus * g[:, None] + v[:, None]
    mix[:int(0.03 * SR)] *= np.linspace(0, 1, int(0.03 * SR))[:, None]
    peak = np.abs(mix).max()
    mix *= min(1.0, 0.89 / peak)
    sf.write(str(PUB / 'audio' / f'explain-{lang}.wav'), mix.astype(np.float32), SR, subtype='PCM_16')

    F = lambda t: int(round(t * FPS))
    downbeats = [F(DOWN0 + j * BAR - off) for j in range(-30, 30) if 0 <= DOWN0 + j * BAR - off <= total_s]
    clips = []
    for b in range(10):
        key = CLIP[b]
        rate = RATE.get(b, 1.0)
        clips.append({'file': f'video/canvas-{key}.mp4', 'rate': rate, 'loop': int(round(frames(PUB / 'video' / f'canvas-{key}.mp4') / rate)),
                      **({'flip': True} if lang in MIRROR.get(b, ()) else {})})
    tl = {
        'lang': lang, 'fps': FPS, 'total': F(total_s), 'audio': f'audio/explain-{lang}.wav',
        'drop': F(drop_film), 'stop': F(stop), 'downbeats': downbeats,
        'lines': [{'block': ln['block'], 'start': F(ln['start']), 'end': F(ln['end']),
                   'beats': [{'at': F(b['t']), 'kind': b['kind'], 'text': b['text'], 'detail': b['detail'], 'chips': b['chips']} for b in ln['beats']]}
                  for ln in lines],
        'blocks': T['blocks'], 'icons': ICONS, 'cards': [None] + [{'head': h, 'sub': s} for h, s in T['cards'][1:]], 'clips': clips,
        'name': T['name'], 'label': T['label'], 'ai': T['ai'], 'note': T['note'],
    }
    # no line break inside «(محاكاة، P50)», between an amount and its currency, or across an arrow
    def keep(s):
        if not isinstance(s, str):
            return s
        nb = chr(0xA0)
        s = s.replace(chr(0x60C) + ' P50', chr(0x60C) + nb + 'P50').replace(', P50', ',' + nb + 'P50')
        s = re.sub(r'JOD (\d)', lambda m: 'JOD' + nb + m.group(1), s)
        s = re.sub(r'(\d[\d,]*) (دينار|دنانير)', lambda m: m.group(1) + nb + m.group(2), s)
        return re.sub(r' (→|←) ', lambda m: nb + m.group(1) + nb, s)
    for ln in tl['lines']:
        for x in ln['beats']:
            x['text'], x['detail'], x['chips'] = keep(x['text']), keep(x['detail']), [keep(c) for c in x['chips']]
    tl['cards'] = [c and {'head': keep(c['head']), 'sub': keep(c['sub'])} for c in tl['cards']]
    (FILM / 'src' / f'explain-{lang}.json').write_text(json.dumps(tl, ensure_ascii=False, indent=1), encoding='utf-8')
    print(lang, f'voice {LEAD:.2f}-{voice_end:.2f} s, drop {drop_film:.2f} s (track from {off:.2f} s), stop {stop:.2f} s, total {total_s:.2f} s')
    for ln in tl['lines']:
        print('  ', ln['block'], ln['start'], ln['end'], [b['at'] for b in ln['beats']])
    return tl


if __name__ == '__main__':
    import sys
    for lang in (sys.argv[1:] or ['ar', 'en']):
        build(lang)
