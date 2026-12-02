// Renders the four films and masters them (night build §9.1 step 6, §9.3).
// node scripts/render.mjs [Film-ar Film-ar-novo Film-en Film-en-novo] [--master-only]
// 1. Remotion renders each composition (1920×1080, 30 fps) to out/raw-<id>.mp4.
// 2. ffmpeg measures the loudness, then normalises to −14 LUFS integrated and −1 dBTP true peak (two passes),
//    and encodes H.264 CRF 18 preset slow, AAC 192 kb/s, faststart, into ../dist/video/tebyan-film-*.mp4.
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FILM = path.resolve(HERE, '..');
const DIST = path.resolve(FILM, '..', 'dist', 'video');
const FF = process.env.FFMPEG || 'ffmpeg';
// --master-only: skip Remotion and master again from the existing out/raw-<id>.mp4
const MASTER_ONLY = process.argv.includes('--master-only');
const picked = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const ids = picked.length ? picked : ['Film-ar', 'Film-ar-novo', 'Film-en', 'Film-en-novo'];
const name = (id) => (id.startsWith('Intro-') ? 'tebyan-intro-' + id.slice(6) : id.startsWith('Canvas-') ? 'tebyan-canvas-' + id.slice(7)
  : id.startsWith('Round-') ? 'tebyan-round-' + id.slice(6) : id.startsWith('Explain-') ? 'tebyan-bmc-' + id.slice(8)
  : 'tebyan-film-' + id.replace(/^Film-/, '')) + '.mp4';
fs.mkdirSync(path.join(FILM, 'out'), { recursive: true });
fs.mkdirSync(DIST, { recursive: true });

// ffmpeg prints its loudnorm report on stderr. The limiter aims at -1.5 dBTP: the AAC encode after it overshoots by a
// few tenths, and the files must measure -1 dBTP or lower (night build §9; the first v6 render measured -0.8).
function loudness(file, tp = -1.5, pre = '') {
  const r = spawnSync(FF, ['-hide_banner', '-i', file, '-af', `${pre}loudnorm=I=-14:TP=${tp}:LRA=11:print_format=json`, '-f', 'null', '-'], { encoding: 'utf8' });
  const m = /\{[^{}]*"input_i"[^{}]*\}/s.exec(r.stderr || '');
  if (!m) throw new Error('no loudness report for ' + file);
  return JSON.parse(m[0]);
}

// the file's true peak as ebur128 measures it (what check.mjs reports)
function truePeak(file) {
  const r = spawnSync(FF, ['-hide_banner', '-nostats', '-i', file, '-filter_complex', 'ebur128=peak=true', '-f', 'null', '-'], { encoding: 'utf8' });
  const sum = (r.stderr || '').slice((r.stderr || '').lastIndexOf('Summary:'));
  return Number((/Peak:\s+(-?[\d.]+) dBFS/.exec(sum) || [])[1]);
}

// two-pass loudnorm to -14 LUFS with the limiter at `tp`, then H.264 CRF 18 + AAC 192k.
// The pitch intro (decision 131) first goes through a look-ahead limiter at -5 dBFS: its drop, impacts and heartbeats
// peak too high for loudnorm to stay linear (it fell back to its dynamic mode, which rebalanced the sections).
function master(raw, out, tp, pre = '') {
  const m = loudness(raw, tp, pre);
  const af = `${pre}loudnorm=I=-14:TP=${tp}:LRA=11:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true`;
  execFileSync(FF, ['-y', '-hide_banner', '-loglevel', 'error', '-i', raw, '-c:v', 'libx264', '-crf', '18', '-preset', 'slow', '-pix_fmt', 'yuv420p',
    '-af', af, '-ar', '48000', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', out], { stdio: 'inherit' });
  return m;
}

for (const id of ids) {
  const raw = path.join(FILM, 'out', 'raw-' + id + '.mp4');
  const t0 = Date.now();
  if (!MASTER_ONLY) execFileSync(process.execPath, [path.join(FILM, 'node_modules/@remotion/cli/remotion-cli.js'), 'render', id, raw,
    '--codec=h264', '--crf=14', '--audio-codec=aac', '--audio-bitrate=320k', '--log=error'], { cwd: FILM, stdio: 'inherit' });
  const out = path.join(DIST, name(id));
  // the AAC encode can overshoot the limiter (the English -novo film measured -0.9 dBTP at TP -1.5): master again
  // with the limiter lower until the file measures -1 dBTP or lower
  const pre = (id.startsWith('Intro-') || id.startsWith('Canvas-') || id.startsWith('Round-') || id.startsWith('Explain-')) ?'alimiter=limit=0.56:attack=5:release=80:level=false:latency=true,' : '';
  let tp = -1.5, m = master(raw, out, tp, pre), peak = truePeak(out);
  while (!(peak <= -1.0) && tp > -3.5) { tp = Math.round((tp - 0.7) * 10) / 10; m = master(raw, out, tp, pre); peak = truePeak(out); }
  console.log(id, '->', path.relative(path.resolve(FILM, '..'), out), (fs.statSync(out).size / 1e6).toFixed(1) + ' MB', 'raw loudness ' + m.input_i + ' LUFS', 'true peak ' + peak + ' dBTP (limiter ' + tp + ')',
    // loudnorm stays linear only if the gain it adds keeps the true peak under the limiter (ffmpeg's rule)
    'loudnorm ' + (Number(m.input_tp) + (-14 - Number(m.input_i)) <= tp && Number(m.input_lra) <= 11 ? 'linear' : 'DYNAMIC (peaks too high)'),
    ((Date.now() - t0) / 1000).toFixed(0) + ' s');
}
