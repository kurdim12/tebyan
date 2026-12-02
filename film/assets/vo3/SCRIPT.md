# Tebyan business model film, narrated: «تبيان بتسع أسئلة» (Wed 2/12, about midnight)

**Why:** the user rejected «الجولة» (the ward-round film): «all of it the song no voice over the concept is trash also it didnt make anyone understand shit». This film is built to be understood: a narrator asks each block's question and answers it, every key phrase lands on screen as he says it, and a small canvas in the corner shows where we are. The user approved the script below ("Yes, record it") before it was recorded.

**Voice:** Google AI Studio, Gemini 3.8 Flash TTS, voice **Arlo** (the films' narrator), free in the UI; one take per language, the lines joined with `<long pause>`. Takes: `ar-bmc-take1.wav` (101.1 s), `en-bmc-take1.wav` (96.1 s), 24 kHz mono, with their blind transcripts `*.words.json` (faster-whisper large-v3, word timings). Every number was heard right.

**Style prompt (ar):** Native Jordanian man from Amman, colloquial Jordanian Arabic (not fusha). Confident, energetic startup-pitch narrator with a smile in the voice, like presenting at a final, but CLEAR above all: medium pace, every number crisp and easy to understand. Ask each question with curiosity, then answer it bold and clear. Half-second pause between lines. A proud, bold finish on the last line.
**Style prompt (en):** the same without the first sentence.

**Music:** A, «Epic Trailer» by The_Mountain (the films' music), 10 dB under the voice; it breathes after the relationships block and drops on «قدّيش السعر؟», and stops dead a beat and a half after «هاد تبيان!».

**Build:** `python -I -X utf8 film/scripts/explain.py` (timeline + mixed sound), then `node film/scripts/render.mjs Explain-ar Explain-en` → `dist/video/tebyan-bmc-<lang>.mp4`.

## Arabic (ar)

| # | Block | Line |
|---|---|---|
| 1 | opening | تبيان بيعرف قبل كل شفت: كم سرير وكم ممرّض بتحتاج العناية المركزة. وهاد نموذج عملنا، بتسع أسئلة. |
| 2 | 1 customer segments | مين بيدفع؟ وزارة الصحة عن طريق EHS، وبعدها المستشفيات الخاصة. ومين بيستخدمه؟ مشرفة التمريض ومدير الأسرّة. وبنبلّش بأربع مستشفيات حكومية إشغالها فوق التسعين بالمية. |
| 3 | 2 value proposition | ليش يختارونا؟ لأنه الفجوة بتبيّن وهي لسّا بتنسدّ. وبالمحاكاة: شفتات إضافية أقل بثلاثة وثلاثين بالمية. |
| 4 | 3 channels | كيف بنوصل؟ تجربة مع EHS، بعدها عقد. وبعدها المستشفيات الخاصة مباشرة، ثم الخليج. |
| 5 | 4 customer relationships | كيف بنكسب ثقتهم؟ تجربة تسعين يوم ببلاش على المستشفى، بأهداف مختومة من أول يوم. إذا تحققت: عقد سنوي. وإذا لا: بنوقف، وبننشر النتيجة. |
| 6 | 5 revenue streams (the drop) | قدّيش السعر؟ السعر المقترح تلات دنانير للسرير بالشهر. يعني مستشفى فيه ميتين سرير بيدفع سبعة آلاف وميتين دينار بالسنة. ونقطة التعادل حوالي سبع مستشفيات. |
| 7 | 6 key resources | على شو معتمدين؟ محرّك تنبؤ موصول بحكيم عن طريق HL7، وبروتوكول تحقّق مجرّب على حوالي تسعين مؤسسة صحية بإنجلترا. |
| 8 | 7 key activities | شو بنعمل كل يوم؟ بنتنبأ، وبنقيس دقّتنا، وبنجهّز كل مستشفى جديد. |
| 9 | 8 key partners | مين معنا؟ بنستهدف EHS، ومركز الصحة الرقمية، وجمعية المستشفيات الخاصة، وكله على معايير المجلس التمريضي الأردني. |
| 10 | 9 cost structure | وقدّيش بيكلّفنا؟ خطتنا: حوالي أربعة وأربعين ألف دينار بالسنة، والتجربة خمسطعشر ألف بمنحة. |
| 11 | close | بينباع للمستشفيات. بينستخدم عند محطة التمريض. وسعره… بالسرير. هاد تبيان! |

Every number is the PDF's; «88–92 NHS England trusts» is said as «حوالي تسعين مؤسسة صحية بإنجلترا» ("about ninety"), as told to the user with the script.

## English (en)

1. Before every shift, Tebyan knows how many beds and nurses the ICU will need. Here's our business model, in nine questions.
2. Who pays? The Ministry of Health, through EHS, then private hospitals. Who uses it? Charge nurses and bed managers. We start with four public hospitals running above ninety percent occupancy.
3. Why would they choose us? Because the gap shows up while it can still be filled. In simulation: thirty-three percent fewer extra shifts.
4. How do we reach them? A pilot with EHS, then a contract. Then private hospitals directly, then the Gulf.
5. How do we earn their trust? A ninety-day pilot, free for the hospital, with targets sealed on day one. Met: an annual contract. Missed: we stop, and we publish the result.
6. How much? Our proposed price: three dinars per bed per month. So a two-hundred-bed hospital pays seven thousand two hundred dinars a year. Break-even: about seven hospitals.
7. What do we build on? A forecasting engine wired to Hakeem over HL7, and a validation protocol tested on about ninety NHS trusts in England.
8. What do we do every day? Forecast, measure our accuracy, and set up each new hospital.
9. Who's with us? We're targeting EHS, the MoH Digital Health Centre and the Private Hospitals Association, all on Jordanian Nursing Council standards.
10. What does it cost? Our plan: about forty-four thousand dinars a year, and fifteen thousand for the pilot, grant-funded.
11. Sold to hospitals. Used at the nurses' station. Priced per bed. This is Tebyan!

**Blind transcript notes:** the Arabic heard «منوصل», «عشو», «منتنبأ», «وقداش», «بينبع» and «التبيان» for the script's «بنوصل», «على شو», «بنتنبأ», «وقدّيش», «بينباع» and «تبيان»; the English heard "Tibia"/"Tebion" for Tebyan. The anchors in `explain.py` accept these; the screen always shows the script's words.
