import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

export const fps = 24;
const rate = 24000;
const stride = (rate * 2) / fps;
export const encoder = () => process.env.FFMPEG || 'ffmpeg';

function invoke(exe, args, input) {
  const result = spawnSync(exe, args, { input, timeout: 60000, maxBuffer: 32 * 1024 * 1024 });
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

export function checkVideo(options) {
  if (options.audio && options.narrate) throw Error('Choose --audio or --narrate');
  if (options.narrate && process.platform !== 'darwin')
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
  let total = 0;
  const scenes = report.steps.map((s) => {
    let frames = Math.round((s.seconds ?? 5) * fps);
    if (withSound) {
      let source;
      if (options.audio) source = path.resolve(options.audio, s.id + '.wav');
      else {
        source = path.join(tmp, s.id + '.aiff');
        // Read plain text from stdin, never as command arguments.
        invoke('/usr/bin/say', ['-v', voice, '-o', source], s.caption.replaceAll('[[', ' '));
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
