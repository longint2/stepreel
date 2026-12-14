import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { validate } from '../lib/engine.mjs';
import { reuse } from '../lib/publish.mjs';
import { encoder } from '../lib/audio.mjs';

const json = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
function temporary(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stepreel-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
function cli(...args) {
  const result = spawnSync(process.execPath, ['cli.mjs', ...args], {
    encoding: 'utf8',
    timeout: 90000,
  });
  assert.equal(result.status, 0, result.stderr + result.stdout);
  return JSON.parse(result.stdout);
}
test('quick generates a portable recipe with live labels and a reproducible outcome', (t) => {
  const dir = temporary(t),
    out = path.join(dir, 'quick');
  const copy = path.join(dir, 'sample.html');
  fs.copyFileSync('examples/cost.html', copy);
  const result = cli(
    'quick',
    copy,
    '--click',
    '#pick',
    '--click',
    '#week',
    '--result',
    '#value',
    '--locale',
    'zh-CN',
    '-o',
    out,
  );
  assert.equal(result.steps, 3);
  const file = path.join(out, 'recipe.json'),
    base = path.join(out, 'result.json');
  assert(!path.isAbsolute(json(file).page));
  assert.deepEqual(
    json(base).steps.map((s) => s.facts),
    [{ label: '2026年12月1日–12日' }, { label: '近 7 天' }, { value: '$6.93' }],
  );
  assert(cli('run', file, '--against', base, '-o', path.join(dir, 'again')).ok);
});
test('refuse invalid step durations and unapproved captures', (t) => {
  const r = json('examples/sheets.json');
  r.steps[0].seconds = 0;
  assert.throws(() => validate(r), /Seconds/);
  const dir = temporary(t);
  fs.writeFileSync(path.join(dir, 'result.json'), '{"ok":false}');
  assert.throws(() => reuse(dir, dir), /passing capture/);
});
test(
  'render a timed video using only saved evidence and an external WAV',
  { skip: !process.env.STEPREEL_VIDEO_TEST },
  (t) => {
    const dir = temporary(t),
      capture = path.join(dir, 'capture'),
      out = path.join(dir, 'movie');
    const recipe = json('examples/cost.json');
    recipe.steps.length = 1;
    recipe.steps[0].seconds = 2;
    fs.copyFileSync('examples/cost.html', path.join(dir, recipe.page));
    fs.writeFileSync(path.join(dir, 'sample.json'), JSON.stringify(recipe));
    cli('run', path.join(dir, 'sample.json'), '-o', capture);
    fs.unlinkSync(path.join(dir, recipe.page));
    const ff = (...a) => {
      const r = spawnSync(encoder(), ['-v', 'error', ...a]);
      assert.equal(r.status, 0, r.stderr?.toString());
      return r.stdout;
    };
    ff('-f', 'lavfi', '-i', 'sine=frequency=440:duration=3', path.join(dir, 'start.wav'));
    assert.equal(cli('render', capture, '-o', out, '--audio', dir).video, true);
    const timing = json(path.join(out, 'timing.json'));
    assert.equal(timing.audio, true);
    assert.equal(timing.scenes[0].end, 88);
    assert.match(fs.readFileSync(path.join(out, 'guide.vtt'), 'utf8'), /00:00:03.667/);
    const video = path.join(out, 'guide.mp4');
    assert(ff('-i', video, '-map', '0:a', '-f', 's16le', 'pipe:1').some((v) => v !== 0));
    ff('-i', video, '-map', '0:v', '-f', 'null', '-');
  },
);
