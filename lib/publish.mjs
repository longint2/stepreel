import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import os from 'node:os';
import { checkVideo, schedule, fps, encoder } from './audio.mjs';

import { pathToFileURL } from 'node:url';
const md = (s) =>
  s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replace(/[\\`*_{}\[\]|#]/g, '\\$&');
export function publish(report, dir) {
  const write = (name, s) => fs.writeFileSync(path.join(dir, name), s);
  write('result.json', JSON.stringify(report, null, 2));
  const steps = report.steps.map((s) =>
    s.shot
      ? { ...s, image: 'data:image/png;base64,' + fs.readFileSync(path.join(dir, s.shot), 'base64') }
      : s,
  );
  const template = fs.readFileSync(new URL('./player.html', import.meta.url), 'utf8');
  const data = JSON.stringify({ ...report, steps }).replaceAll('<', '\\u003c');
  write(
    'index.html',
    template.replace('__DATA__', () => data),
  );
  const zh = report.locale.startsWith('zh');
  let text = '# ' + md(report.title) + '\n';
  if (!report.ok)
    text +=
      '\n> ' +
      (zh ? '草稿，含未通过的检查。' : 'Draft with failed checks.') +
      ' ' +
      report.removed.join(', ') +
      '\n';
  for (const [i, s] of steps.entries()) {
    text += '\n## ' + (i + 1) + '. ' + md(s.title) + '\n\n';
    if (s.status !== 'pass') text += '> ' + s.status + ' ' + md(s.error?.at || '') + '\n\n';
    if (s.shot) text += md(s.caption) + '\n\n![' + s.id + '](./' + s.shot + ')\n';
  }
  write('guide.md', text);
}
export async function movie(browser, report, dir, options = {}) {
  if (!report.ok) throw Error('Resolve failed checks before exporting video');
  checkVideo(options);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'stepreel-'));
  try {
    const timing = schedule(report, options, tmp);
    await render(browser, report, dir, { ...timing, spoken: options.narrate });
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
async function render(browser, report, dir, { scenes, track, rate, spoken }) {
  const p = await browser.newPage({ viewport: { width: 1280, height: 720 }, offline: true });
  await p.goto(pathToFileURL(path.resolve(dir, 'index.html')).href);
  const dest = path.join(dir, 'guide.mp4');
  const sound = track
    ? ['-f', 's16le', '-ar', String(rate), '-ac', '1', '-i', track, '-c:a', 'aac', '-b:a', '96k']
    : [];
  const proc = spawn(
    encoder(),
    [
      '-v',
      'error',
      '-nostdin',
      '-f',
      'image2pipe',
      '-r',
      String(fps),
      '-i',
      'pipe:0',
      ...sound,
      '-c:v',
      'libx264',
      '-threads',
      '3',
      '-preset',
      'veryfast',
      '-crf',
      '17',
      '-pix_fmt',
      'yuv420p',
      '-movflags',
      '+faststart',
      dest,
    ],
    { stdio: ['pipe', 'ignore', 'inherit'] },
  );
  const exit = new Promise((resolve) => {
    proc.on('error', () => resolve(-1));
    proc.on('close', resolve);
  });
  proc.stdin.on('error', () => {});
  async function send(buf) {
    if (proc.stdin.destroyed) throw Error('Check FFMPEG and libx264 availability');
    await new Promise((resolve, reject) =>
      proc.stdin.write(buf, (err) => (err ? reject(err) : resolve())),
    );
  }
  try {
    let vtt = 'WEBVTT\n\n';
    const time = (i) => new Date(Math.round((i * 1000) / fps)).toISOString().slice(11, 23);
    for (const [i, s] of report.steps.entries()) {
      const { start, end, frames } = scenes[i];
      const moving = Math.min(26, frames);
      let frame;
      for (let j = 0; j < moving; j++) {
        const k = j / (moving - 1);
        if (!(await p.evaluate(([i, k]) => window.frameAt(i, k), [i, k])))
          throw Error('Shorten caption or title at ' + s.id);
        frame = await p.screenshot({ type: 'png' });
        await send(frame);
      }
      for (let j = moving; j < frames; j++) await send(frame);
      vtt +=
        time(start) +
        ' --> ' +
        time(end) +
        '\n' +
        (spoken ? (s.speak ?? s.caption) : s.caption)
          .replaceAll('&', '&amp;')
          .replaceAll('<', '&lt;')
          .replaceAll('>', '&gt;') +
        '\n\n';
    }
    proc.stdin.end();
    if ((await exit) !== 0) throw Error('FFmpeg failed');
    fs.writeFileSync(path.join(dir, 'guide.vtt'), vtt);
    fs.writeFileSync(
      path.join(dir, 'timing.json'),
      JSON.stringify({ fps, audio: !!track, scenes }, null, 2),
    );
  } catch (e) {
    proc.kill();
    await exit;
    fs.rmSync(dest, { force: true });
    throw e;
  } finally {
    await p.close();
  }
}

// Rebuild from captured evidence, without reopening the app or running its actions.
export function reuse(input, dir) {
  const report = JSON.parse(fs.readFileSync(path.join(input, 'result.json'), 'utf8'));
  if (
    report?.schema !== 1 ||
    report.ok !== true ||
    !Array.isArray(report.steps) ||
    !report.steps.length ||
    report.orderChanged ||
    report.removed?.length
  )
    throw Error('Expected a passing capture');
  for (const [i, s] of report.steps.entries()) {
    const file = String(i + 1).padStart(2, '0') + '-' + s.id + '.png';
    if (
      !/^[a-z][a-z0-9_-]{0,39}$/.test(s.id) ||
      s.status !== 'pass' ||
      s.shot !== file ||
      !s.box ||
      typeof s.caption !== 'string' ||
      (s.seconds !== undefined && (!Number.isFinite(s.seconds) || s.seconds < 2 || s.seconds > 60))
    ) {
      throw Error('Invalid captured step ' + (i + 1));
    }
    const src = path.join(input, file);
    if (!fs.lstatSync(src).isFile()) throw Error('Expected a regular PNG file');
    fs.copyFileSync(src, path.join(dir, file), fs.constants.COPYFILE_EXCL);
  }
  return report;
}
