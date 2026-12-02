import React from 'react';
import { AbsoluteFill, Audio, Img, Loop, OffthreadVideo, Sequence, interpolate, random, staticFile, useCurrentFrame } from 'remotion';
import { C, CLAMP, Flash, NUM, ease, fontOf, out3, outBack, useFonts } from './Film';

/* «تبيان بتسع أسئلة» (Wed 2/12, about midnight): the business model canvas explained by a narrator. The user rejected
   «الجولة» («the song, no voice over, the concept is trash, it didn't make anyone understand»), approved this script,
   and Arlo read it. Each block: its own shot, the narrator's question, and every key phrase on screen as he says it
   (the times come from a blind transcript of the take); a small canvas in the corner says where we are. The film's
   music sits under the voice and drops on the price. The close: the whole canvas, the PDF's title line and the name.
   film/scripts/explain.py writes the timeline (src/explain-<lang>.json) and the mixed sound. */

type Beat = { at: number; kind: 'q' | 'a' | 't' | 'n'; text: string; detail?: string | null; chips: string[] };
type Line = { block: number; start: number; end: number; beats: Beat[] };
type Clip = { file: string; rate: number; loop: number; flip?: boolean };
export type ExplainTimeline = {
  lang: 'ar' | 'en'; fps: number; total: number; audio: string; drop: number; stop: number; downbeats: number[];
  lines: Line[]; blocks: string[]; icons: string[]; cards: ({ head: string; sub: string } | null)[]; clips: Clip[];
  name: string; label: string; ai: string; note: string;
};

const W = 1920, H = 1080;
const DARK = '#061419', TEAL_L = '#4FC3C4', SCRIM = 'rgba(4,14,18,';
type Rect = [number, number, number, number];

// the PDF's canvas layout (as in Canvas.tsx), mirrored in Arabic
function layout(ar: boolean, X0 = 30, XW = 1860, TOPY = 172, TOPH = 440, BOTY = 692, BOTH = 356, G = 16): Record<number, Rect> {
  const r: Record<number, Rect> = {};
  const wt = (XW - 4 * G) / 5;
  for (let i = 0; i < 5; i++) r[i + 1] = [X0 + i * (wt + G), TOPY, wt, TOPH];
  const bw = [378, 344, 344, 742];
  const k = (XW - 3 * G) / bw.reduce((a, b) => a + b, 0);
  let x = X0;
  bw.forEach((w, i) => { r[i + 6] = [x, BOTY, w * k, BOTH]; x += w * k + G; });
  if (ar) for (const n of Object.keys(r)) { const [x1, y, w, h] = r[+n]; r[+n] = [2 * X0 + XW - x1 - w, y, w, h]; }
  return r;
}
function shake(f: number, at: number, amp: number) {
  const k = f - at;
  if (k < 0 || k >= 14) return [0, 0];
  const a = amp * (1 - k / 14);
  return [(random('ex' + f) - 0.5) * 2 * a, (random('ey' + f) - 0.5) * 2 * a];
}

const Icon: React.FC<{ name: string; size: number }> = ({ name, size }) => {
  const s = { fill: 'none', stroke: C.white, strokeWidth: 2.2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  const body: Record<string, React.ReactNode> = {
    target: <><circle cx={16} cy={16} r={11} {...s} /><circle cx={16} cy={16} r={6.5} {...s} /><circle cx={16} cy={16} r={2.2} fill={C.white} /></>,
    gem: <><path d="M9 6h14l5 6-12 15L4 12z" {...s} /><path d="M4 12h24M12 6l4 6 4-6M16 12v14" {...s} /></>,
    share: <><circle cx={8} cy={16} r={3.5} {...s} /><circle cx={24} cy={8} r={3.5} {...s} /><circle cx={24} cy={24} r={3.5} {...s} /><path d="M11.2 14.4l9.6-4.8M11.2 17.6l9.6 4.8" {...s} /></>,
    people: <><circle cx={16} cy={11} r={4.2} {...s} /><path d="M8 26c0-4.6 3.6-8 8-8s8 3.4 8 8" {...s} /><circle cx={7} cy={13.5} r={2.8} {...s} /><path d="M2.5 24c0-3 2-5.4 4.5-5.6" {...s} /><circle cx={25} cy={13.5} r={2.8} {...s} /><path d="M29.5 24c0-3-2-5.4-4.5-5.6" {...s} /></>,
    chart: <><path d="M6 27v-6M13 27v-10M20 27v-13M27 27v-17" {...s} strokeWidth={3.4} /><path d="M4 15l7-5 6 3 10-8" {...s} /></>,
    layers: <><path d="M16 5l11 6-11 6-11-6z" {...s} /><path d="M5 16l11 6 11-6M5 21l11 6 11-6" {...s} /></>,
    gear: <><circle cx={16} cy={16} r={9.6} fill="none" stroke={C.white} strokeWidth={4.6} strokeDasharray="3.6 3.94" /><circle cx={16} cy={16} r={7.3} {...s} /><circle cx={16} cy={16} r={2.8} {...s} /></>,
    link: <><circle cx={12} cy={16} r={6.5} {...s} /><circle cx={20} cy={16} r={6.5} {...s} /></>,
    stack: <><ellipse cx={16} cy={8} rx={9.5} ry={3.6} {...s} /><path d="M6.5 8v16c0 2 4.3 3.6 9.5 3.6s9.5-1.6 9.5-3.6V8M6.5 16c0 2 4.3 3.6 9.5 3.6s9.5-1.6 9.5-3.6" {...s} /></>,
  };
  return <svg width={size} height={size} viewBox="0 0 32 32">{body[name]}</svg>;
};
const Tile: React.FC<{ icon: string; s: number }> = ({ icon, s }) => (
  <div style={{ width: 56 * s, height: 56 * s, borderRadius: 14 * s, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
    background: `linear-gradient(160deg, ${C.teal}, ${C.tealDeep})`, boxShadow: '0 4px 14px rgba(0,0,0,0.35)' }}>
    <Icon name={icon} size={34 * s} />
  </div>
);
const Num: React.FC<{ n: number; s: number }> = ({ n, s }) => (
  <div style={{ width: 36 * s, height: 36 * s, borderRadius: 18 * s, flexShrink: 0, background: C.petrol, border: `${1.5 * s}px solid ${TEAL_L}`, color: C.white,
    fontFamily: NUM, fontWeight: 700, fontSize: 19 * s, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{n}</div>
);
const Pill: React.FC<{ text: string; font: string; size: number; p?: number }> = ({ text, font, size, p = 1 }) => (
  <span style={{ display: 'inline-block', fontFamily: font, fontWeight: 600, fontSize: size, lineHeight: 1.3, padding: `${size * 0.14}px ${size * 0.6}px`, borderRadius: 6,
    border: `2px dashed ${C.onPetrol}`, color: C.white, whiteSpace: 'nowrap', opacity: p, transform: `scale(${0.85 + 0.15 * p})` }}>{text}</span>
);

/* ---------- where we are: the canvas, small, in a corner ---------- */
const MiniMap: React.FC<{ tl: ExplainTimeline; f: number; cur: number }> = ({ tl, f, cur }) => {
  const ar = tl.lang === 'ar';
  const r = layout(false, 0, 300, 0, 96, 104, 78, 5);
  const starts: Record<number, number> = {};
  tl.lines.forEach((l) => { if (l.block >= 1 && l.block <= 9) starts[l.block] = l.start; });
  const pulse = 0.5 + 0.5 * Math.sin((f / 30) * Math.PI * 2 * 0.9);
  return (
    <svg width={300} height={182} style={{ position: 'absolute', top: 56, [ar ? 'left' : 'right']: 60 }}>
      {Object.keys(r).map((k) => {
        const n = +k;
        const [x, y, w, h] = r[n];
        const xx = ar ? 300 - x - w : x;
        const done = f >= (starts[n] ?? 1e9) && n !== cur;
        const on = n === cur;
        return (
          <g key={n}>
            <rect x={xx + 1} y={y + 1} width={w - 2} height={h - 2} rx={6} fill={on ? `rgba(15,139,141,${0.75 + 0.25 * pulse})` : done ? 'rgba(28,67,82,0.85)' : 'rgba(6,20,25,0.45)'}
              stroke={on ? C.white : done ? TEAL_L : 'rgba(185,204,211,0.45)'} strokeWidth={on ? 2.5 : 1.5} />
            <text x={xx + w / 2} y={y + h / 2 + 7} textAnchor="middle" fontFamily={NUM} fontWeight={700} fontSize={19} fill={on || done ? C.white : 'rgba(185,204,211,0.6)'}>{n}</text>
          </g>
        );
      })}
    </svg>
  );
};

/* ---------- one block: its shot, its question, its answers as they are said ---------- */
const Block: React.FC<{ tl: ExplainTimeline; line: Line; next: number; f: number }> = ({ tl, line, next, f }) => {
  const ar = tl.lang === 'ar', dir = ar ? 'rtl' : 'ltr', font = fontOf(tl.lang);
  const b = line.block;
  const clip = tl.clips[b];
  const inP = interpolate(f, [line.start - 6, line.start + 6], [0, 1], { ...CLAMP, easing: ease });
  const push = 1.06 - 0.06 * interpolate(f, [line.start - 6, next], [0, 1], CLAMP);
  const start = ar ? 'right' : 'left';
  const shown = line.beats.filter((x) => f >= x.at - 2);
  // the latest question and the last two answers since it stay big; older items shrink to a line each, as the next
  // question (or the answer two after them) lands
  let lastQ = -1;
  shown.forEach((x, i) => { if (x.kind === 'q') lastQ = i; });
  const ans = shown.map((x, i) => (i > lastQ && x.kind === 'a' ? i : -1)).filter((i) => i >= 0);
  const smallAt = (i: number): number | null => {
    if (i < lastQ) return shown[lastQ].at;
    const k = ans.indexOf(i);
    return k >= 0 && k + 2 < ans.length ? shown[ans[k + 2]].at : null;
  };
  return (
    <AbsoluteFill style={{ opacity: inP }}>
      <AbsoluteFill style={{ transform: `scale(${push})` }}>
        <Sequence from={line.start - 8} durationInFrames={next - line.start + 20} layout="none">
          <Loop durationInFrames={clip.loop} layout="none">
            <OffthreadVideo src={staticFile(clip.file)} muted playbackRate={clip.rate}
              style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', transform: clip.flip ? 'scaleX(-1)' : undefined }} />
          </Loop>
        </Sequence>
      </AbsoluteFill>
      <AbsoluteFill style={{ background: `linear-gradient(${ar ? 270 : 90}deg, ${SCRIM}0.94) 0%, ${SCRIM}0.82) 38%, ${SCRIM}0.4) 62%, ${SCRIM}0.08) 86%)` }} />
      <AbsoluteFill style={{ background: `linear-gradient(180deg, ${SCRIM}0.6) 0%, ${SCRIM}0) 24%, ${SCRIM}0) 70%, ${SCRIM}0.7) 100%)` }} />
      <div dir={dir} style={{ position: 'absolute', top: 70, [start]: 110, width: 1180, fontFamily: font }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <Tile icon={tl.icons[b]} s={1} />
          <Num n={b} s={1.05} />
          <div style={{ fontWeight: 700, fontSize: ar ? 36 : 26, letterSpacing: ar ? 0 : '0.14em', textTransform: ar ? 'none' : 'uppercase', color: C.white }}>{tl.blocks[b]}</div>
        </div>
        <div style={{ marginTop: 34 }}>
          {shown.map((x, i) => {
            const sa = smallAt(i);
            const cp = sa === null ? 0 : interpolate(f, [sa, sa + 9], [0, 1], { ...CLAMP, easing: ease });
            const p = interpolate(f - x.at, [-2, 6], [0, 1], { ...CLAMP, easing: out3 });
            const slam = interpolate(f - x.at, [-2, 8], [1.12, 1], { ...CLAMP, easing: outBack });
            if (x.kind === 'q') {
              const size = (ar ? 70 : 62) * (1 - cp) + (ar ? 34 : 30) * cp;
              return (
                <div key={i} style={{ fontWeight: 600, fontSize: size, lineHeight: 1.25, color: TEAL_L, marginTop: i ? 22 - 10 * cp : 0, opacity: p * (1 - 0.35 * cp),
                  transform: `translateY(${(1 - p) * 16}px)`, textShadow: '0 3px 20px rgba(0,0,0,0.6)' }}>{x.text}</div>
              );
            }
            const size = (ar ? 84 : 76) * (1 - cp) + (ar ? 36 : 32) * cp;
            const dp = interpolate(f - x.at, [5, 14], [0, 1], { ...CLAMP, easing: out3 });
            return (
              <div key={i} style={{ marginTop: 20 - 8 * cp, opacity: p * (1 - 0.3 * cp) }}>
                <div style={{ fontWeight: 700, fontSize: size, lineHeight: ar ? 1.3 : 1.12, color: C.white, transform: `scale(${slam})`,
                  transformOrigin: ar ? 'right center' : 'left center', textShadow: '0 4px 28px rgba(0,0,0,0.6)' }}>{x.text}</div>
                <div style={{ maxHeight: 160 * (1 - cp), overflow: 'hidden', opacity: 1 - cp }}>
                  {x.detail && <div style={{ marginTop: 10, fontWeight: 500, fontSize: ar ? 38 : 34, lineHeight: 1.4, color: 'rgba(255,255,255,0.88)', opacity: dp,
                    textShadow: '0 3px 16px rgba(0,0,0,0.6)' }}>{x.detail}</div>}
                  {x.chips.length > 0 && <div style={{ display: 'flex', gap: 12, marginTop: 14 }}>
                    {x.chips.map((c, j) => <Pill key={j} text={c} font={font} size={ar ? 28 : 25} p={interpolate(f - x.at, [10, 16], [0, 1], { ...CLAMP, easing: outBack })} />)}
                  </div>}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <MiniMap tl={tl} f={f} cur={b} />
      <div style={{ position: 'absolute', bottom: 40, [ar ? 'left' : 'right']: 50, fontFamily: font, fontWeight: 600, fontSize: 20, padding: '4px 12px',
        borderRadius: 4, border: `2px dashed ${C.onPetrol}`, color: C.white }}>{tl.ai}</div>
    </AbsoluteFill>
  );
};

/* ---------- the opening: what Tebyan does, and the empty canvas it will fill ---------- */
const Opening: React.FC<{ tl: ExplainTimeline; line: Line; next: number; f: number }> = ({ tl, line, next, f }) => {
  const ar = tl.lang === 'ar', dir = ar ? 'rtl' : 'ltr', font = fontOf(tl.lang);
  const out = interpolate(f, [next - 8, next + 4], [1, 0], CLAMP);
  const r = layout(ar);
  const draw = interpolate(f, [2, 40], [0, 1], { ...CLAMP, easing: ease });
  const clip = tl.clips[0];
  const [b1, b2, b3] = line.beats;
  return (
    <AbsoluteFill style={{ opacity: out }}>
      <AbsoluteFill style={{ opacity: 0.3 }}>
        <Loop durationInFrames={clip.loop} layout="none">
          <OffthreadVideo src={staticFile(clip.file)} muted style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
        </Loop>
      </AbsoluteFill>
      <AbsoluteFill style={{ background: 'radial-gradient(ellipse at center, rgba(6,20,25,0.55) 0%, rgba(6,20,25,0.92) 75%)' }} />
      <svg width={W} height={H} style={{ position: 'absolute', inset: 0 }}>
        {Object.keys(r).map((k) => {
          const n = +k;
          const [x, y, w, h] = r[n];
          const lit = b3 && f >= b3.at + 3 * (n - 1);
          return (
            <g key={n}>
              <rect x={x + 1} y={y + 1} width={w - 2} height={h - 2} rx={18} pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - draw}
                fill={lit ? 'rgba(15,139,141,0.18)' : 'none'} stroke={lit ? TEAL_L : 'rgba(79,195,196,0.45)'} strokeWidth={lit ? 3 : 2} />
              <text x={x + w / 2} y={y + h / 2 + 22} textAnchor="middle" fontFamily={NUM} fontWeight={700} fontSize={64}
                fill={lit ? 'rgba(255,255,255,0.9)' : 'rgba(79,195,196,0.25)'} opacity={draw}>{n}</text>
            </g>
          );
        })}
      </svg>
      <AbsoluteFill dir={dir} style={{ justifyContent: 'center', alignItems: 'center', fontFamily: font }}>
        <div style={{ background: `${SCRIM}0.78)`, padding: '30px 60px', borderRadius: 24, textAlign: 'center', boxShadow: '0 20px 60px rgba(0,0,0,0.5)' }}>
          {[b1, b2, b3].map((x, i) => {
            if (!x || f < x.at - 2) return null;
            const p = interpolate(f - x.at, [-2, 7], [0, 1], { ...CLAMP, easing: out3 });
            const last = i === 2 || (i === 1 && (!b3 || f < b3.at - 2)) || (i === 0 && (!b2 || f < b2.at - 2));
            return (
              <div key={i} style={{ opacity: p, transform: `translateY(${(1 - p) * 14}px)` }}>
                <div style={{ fontWeight: 700, fontSize: (ar ? 76 : 68) * (last ? 1 : 0.72), lineHeight: 1.3, color: i === 2 ? TEAL_L : C.white }}>{x.text}</div>
                {x.detail && last && <div style={{ fontWeight: 500, fontSize: ar ? 38 : 34, color: C.onPetrol, marginTop: 4 }}>{x.detail}</div>}
              </div>
            );
          })}
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

/* ---------- the close: the whole canvas, the PDF's title line, the name ---------- */
const Close: React.FC<{ tl: ExplainTimeline; line: Line; f: number }> = ({ tl, line, f }) => {
  const ar = tl.lang === 'ar', dir = ar ? 'rtl' : 'ltr', font = fontOf(tl.lang);
  const r = layout(ar);
  const inP = interpolate(f, [line.start - 6, line.start + 8], [0, 1], { ...CLAMP, easing: ease });
  const titles = line.beats.filter((x) => x.kind === 't');
  const nameBeat = line.beats.find((x) => x.kind === 'n');
  const nameP = nameBeat ? interpolate(f - nameBeat.at, [-2, 8], [0, 1], { ...CLAMP, easing: out3 }) : 0;
  const push = 1 + 0.025 * interpolate(f, [line.start, tl.total], [0, 1], CLAMP);
  return (
    <AbsoluteFill style={{ opacity: inP, background: DARK }}>
      <AbsoluteFill style={{ backgroundImage: `linear-gradient(${C.petrol2} 1px, transparent 1px), linear-gradient(90deg, ${C.petrol2} 1px, transparent 1px)`, backgroundSize: '96px 96px', opacity: 0.3 }} />
      <AbsoluteFill style={{ transform: `scale(${push})` }}>
        {/* the header: the name and the logo land on «هاد تبيان», the title line phrase by phrase */}
        <div dir={dir} style={{ position: 'absolute', top: 28, left: 40, right: 40, height: 124, display: 'flex', alignItems: 'center', gap: 22, fontFamily: font }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16, opacity: nameP, transform: `scale(${0.85 + 0.15 * nameP})` }}>
            <Img src={staticFile('img/logo.png')} style={{ width: 100, height: 100 }} />
            <div style={{ fontWeight: 800, fontSize: ar ? 54 : 48, color: C.white }}>{tl.name}</div>
            <div style={{ width: 2, height: 80, background: C.rule, marginInlineStart: 8 }} />
          </div>
          <div>
            <div style={{ fontWeight: 700, fontSize: ar ? 26 : 20, letterSpacing: ar ? 0 : '0.3em', color: TEAL_L }}>{tl.label}</div>
            <div style={{ marginTop: 6, display: 'flex', gap: 14, flexWrap: 'nowrap', whiteSpace: 'nowrap' }}>
              {titles.map((x, i) => {
                const p = interpolate(f - x.at, [-2, 6], [0, 1], { ...CLAMP, easing: out3 });
                const s = interpolate(f - x.at, [-2, 8], [1.25, 1], { ...CLAMP, easing: outBack });
                return <span key={i} style={{ fontWeight: 700, fontSize: ar ? 42 : 38, color: i === 2 ? TEAL_L : C.white, opacity: p, display: 'inline-block',
                  transform: `scale(${s})` }}>{x.text}</span>;
              })}
            </div>
          </div>
        </div>
        {/* the canvas, filled */}
        {Object.keys(r).map((k, i) => {
          const n = +k;
          const [x, y, w, h] = r[n];
          const p = interpolate(f - line.start, [2 * i, 2 * i + 12], [0, 1], { ...CLAMP, easing: out3 });
          const card = tl.cards[n];
          const hero = n === 2;
          return (
            <div key={n} dir={dir} style={{ position: 'absolute', left: x, top: y, width: w, height: h, borderRadius: 18, padding: 22, boxSizing: 'border-box', fontFamily: font,
              background: hero ? `linear-gradient(170deg, ${C.teal}, ${C.tealDeep})` : 'rgba(28,67,82,0.55)', border: `2px solid ${hero ? 'transparent' : 'rgba(79,195,196,0.7)'}`,
              opacity: p, transform: `scale(${0.94 + 0.06 * p})`, display: 'flex', flexDirection: 'column' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <Tile icon={tl.icons[n]} s={0.95} />
                <Num n={n} s={1} />
                <div style={{ fontWeight: 700, fontSize: ar ? 25 : 19, lineHeight: 1.15, letterSpacing: ar ? 0 : '0.05em', textTransform: ar ? 'none' : 'uppercase', color: C.white }}>{tl.blocks[n]}</div>
              </div>
              {card && <div style={{ marginTop: 22 }}>
                <div style={{ fontWeight: 700, fontSize: ar ? 27 : 24, lineHeight: 1.3, color: C.white }}>{card.head}</div>
                <div style={{ marginTop: 8, fontWeight: 500, fontSize: ar ? 21 : 19, lineHeight: 1.4, color: hero ? 'rgba(255,255,255,0.88)' : C.onPetrol }}>{card.sub}</div>
              </div>}
            </div>
          );
        })}
      </AbsoluteFill>
      <div dir={dir} style={{ position: 'absolute', left: 60, right: 60, bottom: 8, textAlign: 'center', fontFamily: font, fontSize: 17, color: C.onPetrol,
        opacity: interpolate(f, [line.start + 30, line.start + 50], [0, 1], CLAMP) }}>{tl.note}</div>
    </AbsoluteFill>
  );
};

export const Explain: React.FC<{ tl: ExplainTimeline }> = ({ tl }) => {
  useFonts();
  const f = useCurrentFrame();
  const L = tl.lines;
  const idx = L.findIndex((l, i) => f < (i + 1 < L.length ? L[i + 1].start - 6 : Infinity));
  const cur = L[Math.max(0, idx)];
  const i = Math.max(0, idx);
  const next = i + 1 < L.length ? L[i + 1].start : tl.total;
  const prev = i > 0 ? L[i - 1] : null;
  const [sx, sy] = shake(f, tl.drop, 10);
  const name = L[L.length - 1].beats.find((x) => x.kind === 'n');
  const render = (l: Line, k: number, nx: number) =>
    l.block === 0 ? <Opening key={'o' + k} tl={tl} line={l} next={nx} f={f} />
      : l.block >= 10 ? <Close key={'c' + k} tl={tl} line={l} f={f} />
        : <Block key={'b' + k} tl={tl} line={l} next={nx} f={f} />;
  // the outgoing block stays under the incoming one while it fades in
  const blend = prev && f < cur.start + 6;
  return (
    <AbsoluteFill style={{ background: DARK }}>
      <AbsoluteFill style={{ transform: `translate(${sx}px, ${sy}px)` }}>
        {blend && prev && render(prev, i - 1, cur.start + 6)}
        {render(cur, i, next)}
      </AbsoluteFill>
      <Sequence from={tl.drop} durationInFrames={6}><Flash peak={0.6} /></Sequence>
      {name && <Sequence from={name.at} durationInFrames={6}><Flash peak={0.35} /></Sequence>}
      <Audio src={staticFile(tl.audio)} />
      {L.slice(1).map((l, k) => <Sequence key={'s' + k} from={l.start - 6} durationInFrames={10}><Audio src={staticFile(`audio/sfx/swish-${(k % 3) + 1}.wav`)} volume={0.12} /></Sequence>)}
      <Sequence from={tl.drop} durationInFrames={73}><Audio src={staticFile('audio/intro-fx/sub.wav')} volume={0.35} /></Sequence>
      {name && <Sequence from={name.at} durationInFrames={79}><Audio src={staticFile('audio/intro-fx/hit.wav')} volume={0.28} /></Sequence>}
      <Sequence from={tl.stop} durationInFrames={40}><Audio src={staticFile('audio/intro-fx/boom-stop.wav')} volume={0.4} /></Sequence>
      <Sequence from={tl.stop} durationInFrames={40}><Audio src={staticFile('audio/intro-fx/hit-stop.wav')} volume={0.28} /></Sequence>
    </AbsoluteFill>
  );
};
