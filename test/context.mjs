// Optional benchmark. Install js-tiktoken@1.0.21 separately before running.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
const { getEncoding } = createRequire(import.meta.url)('js-tiktoken');
const enc = getEncoding('o200k_base');
const n = (s) => enc.encode(s).length;
const json = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const root = fs.mkdtempSync('bench-');
try {
  for (const name of ['cost', 'sheets']) {
    const file = 'examples/' + name + '.json',
      recipe = json(file),
      dir = root + '/' + name;
    const run = spawnSync(process.execPath, ['cli.mjs', 'run', file, '-o', dir], {
      encoding: 'utf8',
    });
    if (run.status !== 0) throw Error(run.stderr + run.stdout);
    const report = json(dir + '/result.json');
    const stdout = JSON.parse(run.stdout);
    stdout.guide = name + '/index.html';
    const compact = JSON.stringify(stdout);
    const full = JSON.stringify(report);
    console.log(
      JSON.stringify({
        example: name,
        recipe: n(JSON.stringify(recipe)),
        compact: n(compact),
        full: n(full),
        bytes: [Buffer.byteLength(compact), Buffer.byteLength(full)],
      }),
    );
  }
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
