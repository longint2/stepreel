import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { speechLines } from './speech.mjs';
import { spawnSync } from 'node:child_process';

export const fps = 24;
const rate = 24000;
const stride = (rate * 2) / fps;
export const encoder = () => {
  const local = path.join(
    project,
    '.voice',
    'bin',
    process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg',
  );
  return process.env.FFMPEG || (fs.existsSync(local) ? local : 'ffmpeg');
};

function invoke(exe, args, input, timeout = 60000) {
  const result = spawnSync(exe, args, { input, timeout, maxBuffer: 32 * 1024 * 1024 });
  if (result.error || result.status !== 0) {
    throw Error(
      (result.error?.message || result.stderr.toString().trim() || 'Command failed') +
        ' (' +
        path.basename(exe) +
        ')',
    );
  }
  return result.stdout;
}

const project = fileURLToPath(new URL('../', import.meta.url));
function pythonFor(engine) {
  const env = engine.startsWith('kokoro') ? 'env' : 'mlx';
  return path.join(
    project,
    '.voice',
    env,
    process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python',
  );
}
export function narrator(options) {
  const available = (name, model) =>
    fs.existsSync(pythonFor(name)) && fs.existsSync(path.join(project, '.voice', model));
  const voice =
    options.voice ??
    (available('qwen', 'qwen/model.safetensors')
      ? 'qwen'
      : available('kokoro', 'kokoro-int8-multi-lang-v1_1/model.int8.onnx')
        ? 'kokoro'
        : 'system');
  if (
    !/^(system|kokoro(?::(?:[0-9]|[1-9]\d|10[0-2]))?|qwen(?::(?:serena|vivian|uncle_fu|ryan|aiden))?)$/.test(
      voice,
    )
  )
    throw Error('Choose system, kokoro[:0-102] or qwen[:speaker]');
  return voice;
}
export function checkVideo(options) {
  if (options.audio && options.narrate) throw Error('Choose --audio or --narrate');
  if (options.narrate && narrator(options) === 'system' && process.platform !== 'darwin')
    throw Error('--narrate needs macOS. Use --audio DIR with your own WAV files.');
  if (!invoke(encoder(), ['-hide_banner', '-encoders']).toString().includes('libx264 '))
    throw Error('Install FFmpeg with libx264');
}

export function schedule(report, options, tmp) {
  const withSound = !!(options.audio || options.narrate);
  const track = withSound ? path.join(tmp, 'voice.pcm') : null;
  const voice = report.locale.toLowerCase().startsWith('zh') ? 'Tingting' : 'Samantha';
  if (options.narrate && !/^(zh|en)\b/i.test(report.locale))
    throw Error('For this language, use --audio DIR.');
  const engine = options.narrate ? narrator(options) : null;
  const lines = options.narrate ? speechLines(report) : null;
  if (engine && engine !== 'system') {
    const py = pythonFor(engine);
    if (!fs.existsSync(py))
      throw Error('Install the ' + engine.split(':')[0] + ' model first. See README.');
    invoke(
      py,
      [path.join(project, 'tools', 'narrate.py'), tmp],
      JSON.stringify({ voice: engine, locale: report.locale, lines }),
      90000 + 30000 * lines.length,
    );
  }
  let total = 0;
  const scenes = report.steps.map((s, i) => {
    let frames = Math.round((s.seconds ?? (options.narrate ? 2.6 : 5)) * fps);
    if (withSound) {
      let source;
      if (options.audio) source = path.resolve(options.audio, s.id + '.wav');
      else if (engine !== 'system') source = path.join(tmp, i + '.wav');
      else {
        source = path.join(tmp, s.id + '.aiff');
        // Read plain text from stdin, never as command arguments.
        invoke('/usr/bin/say', ['-v', voice, '-o', source], lines[i].text.replaceAll('[[', ' '));
      }
      if (!fs.statSync(source).isFile()) throw Error('Missing narration for ' + s.id);
      const pcm = invoke(encoder(), [
        '-nostdin',
        '-v',
        'error',
        '-i',
        source,
        '-vn',
        '-ar',
        String(rate),
        '-ac',
        '1',
        '-f',
        's16le',
        'pipe:1',
      ]);
      if (!pcm.length || !pcm.some((v) => v !== 0)) throw Error('Empty narration at ' + s.id);
      const lead = 6 * stride;
      frames = Math.max(frames, Math.ceil((lead + pcm.length) / stride) + 10);
      const data = Buffer.alloc(stride * frames);
      pcm.copy(data, lead);
      fs.appendFileSync(track, data);
    }
    const start = total;
    total += frames;
    if (total >= 24 * 3600 * fps) throw Error('Guide exceeds the 24-hour limit');
    return { start, end: total, frames };
  });
  return { scenes, track, rate };
}
