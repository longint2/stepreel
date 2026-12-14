import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { launch, validate, address, compare } from '../lib/engine.mjs';
const read = (f) => JSON.parse(readFileSync(f, 'utf8'));
const cli = (...args) =>
  spawnSync(process.execPath, ['cli.mjs', ...args], { encoding: 'utf8', timeout: 30000 });
const cost = () => read('examples/cost.json');
test('reject invalid instructions, unknown fields and remote pages', () => {
  for (const bad of [
    { do: [['eval', 'x']] },
    { do: [['click']] },
    { say: '{typo}' },
    { zoom: 0 },
    { label: 'ignored' },
    { id: '../test' },
    { expect: { unset: 'x' } },
  ]) {
    const r = cost();
    Object.assign(r.steps[0], bad);
    assert.throws(() => validate(r));
  }
  const r = cost();
  r.steps.push(r.steps[0]);
  assert.throws(() => validate(r));
  assert.throws(() => address('https://example.com', '.'));
  assert.equal(address('http://localhost:2234/', '.'), 'http://localhost:2234/');
});
test('detect changed dates even if totals match', () => {
  const a = { id: 'week', status: 'pass', facts: { amount: '5', dates: 'A' } };
  const d = compare({ ...a, facts: { amount: '5', dates: 'B' } }, a, { steps: [a] });
  assert.deepEqual(
    d.map((x) => x.key),
    ['dates'],
  );
});
test('run sample guides offline, check candidate against accepted copy, protect output', async (t) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'stepreel-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const browser = await launch();
  t.after(() => browser.close());
  for (const name of ['cost', 'sheets', 'cost-en']) {
    const out = path.join(dir, name),
      file = 'examples/' + name + '.json';
    const good = cli('run', file, '-o', out);
    assert.equal(good.status, 0, good.stderr + good.stdout);
    const result = read(path.join(out, 'result.json'));
    assert.equal(result.steps.length, 5);
    assert(result.steps.every((s) => s.status === 'pass' && existsSync(path.join(out, s.shot))));
    const page = await browser.newPage({ offline: true, viewport: { width: 390, height: 800 } });
    await page.goto(pathToFileURL(path.join(out, 'index.html')).href);
    await page.locator('.ring').click();
    assert.equal(await page.innerText('h2'), result.steps[1].title);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.close();
  }
  const base = path.join(dir, 'cost', 'result.json');
  const protect = cli('run', 'examples/cost.json', '-o', path.join(dir, 'cost'));
  assert.equal(protect.status, 2);
  assert(read(base).ok);
  const bad = cost();
  bad.page = path.resolve('examples/cost.html');
  bad.steps[0].say = '</script><b>example</b> {sum}';
  bad.steps[0].expect = { sum: '$999' };
  bad.steps[1].do = [['click', '#removed']];
  bad.steps[3].reset = true;
  bad.steps.pop();
  const file = path.join(dir, 'bad.json'),
    out = path.join(dir, 'bad');
  writeFileSync(file, JSON.stringify(bad));
  const run = cli('run', file, '-o', out, '--against', base, '--video');
  assert.equal(run.status, 1, run.stderr);
  const report = read(path.join(out, 'result.json'));
  assert.deepEqual(
    report.steps.map((s) => s.status),
    ['review', 'blocked', 'skipped', 'pass'],
  );
  assert.deepEqual(report.removed, ['all']);
  assert(!existsSync(path.join(out, 'guide.mp4')));
  assert(!readFileSync(path.join(out, 'index.html'), 'utf8').includes('</script><b>example'));
  const p = await browser.newPage({ offline: true });
  await p.goto(pathToFileURL(path.join(out, 'index.html')).href);
  assert((await p.innerText('.caption')).includes('$999'));
  await p.click('#next');
  assert((await p.innerText('.caption')).includes('#removed'));
  await p.close();
});
