#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { launch, open, inspect, act, actions, validate, replay, address } from './lib/engine.mjs';
import { quick } from './lib/quick.mjs';
import { publish, movie, reuse } from './lib/publish.mjs';
const help = `StepReel 0.2.0
  stepreel map PAGE [--locale zh-CN] [--do '[["click","#pick"]]']
  stepreel quick PAGE --click SELECTOR [--click SELECTOR] --result SELECTOR -o NEW_DIR
  stepreel run RECIPE -o NEW_DIR [--against RESULT.json] [--video | --narrate | --audio WAV_DIR]
  stepreel render CAPTURE_DIR -o NEW_DIR [--narrate | --audio WAV_DIR]
  --voice qwen | kokoro | system   Choose the local narrator (implies --narrate)
Use trusted local files or loopback demo pages only. Video uses FFmpeg with libx264.
Exit 0 completed, 1 review or blocked, 2 setup error.`;
const json = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
async function main() {
  const { positionals: args, values: v } = parseArgs({
    allowPositionals: true,
    options: {
      click: { type: 'string', multiple: true },
      title: { type: 'string' },
      result: { type: 'string' },
      audio: { type: 'string' },
      narrate: { type: 'boolean' },
      voice: { type: 'string' },
      do: { type: 'string' },
      out: { type: 'string', short: 'o' },
      against: { type: 'string' },
      video: { type: 'boolean' },
      locale: { type: 'string' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  const [cmd, file] = args;
  if (v.help || !cmd) return console.log(help);
  if (args.length !== 2 || !['map', 'run', 'render', 'quick'].includes(cmd)) throw Error(help);
  if (v.voice !== undefined) v.narrate = true;
  const asMovie = v.video || v.narrate || v.audio || cmd === 'render';
  if ((v.audio !== undefined && !v.audio.trim()) || (v.audio && v.narrate)) throw Error(help);
  if (cmd !== 'quick' && (v.click || v.title || v.result)) throw Error(help);
  if (cmd === 'quick' && (!v.out || v.do)) throw Error(help);
  const recipe = cmd === 'run' ? json(file) : cmd === 'quick' ? quick(file, v) : null;
  if (cmd === 'quick') validate(recipe);
  if (cmd === 'run') {
    if (!v.out || v.locale || v.do) throw Error(help);
    validate(recipe);
  } else if (cmd === 'render') {
    if (!v.out || v.against || v.do || v.locale) throw Error(help);
  } else if (cmd === 'map' && (v.against || asMovie || v.out)) throw Error(help);
  const base = v.against ? json(v.against) : null;
  if (
    v.against &&
    (!base || base.schema !== 1 || !base.ok || !Array.isArray(base.steps) || !base.steps.length)
  )
    throw Error('Expected an approved passing result.json');
  const url =
    cmd === 'render'
      ? null
      : recipe
        ? address(recipe.page, cmd === 'quick' ? v.out : path.dirname(file))
        : address(file, '.');
  const browser = await launch();
  try {
    if (cmd === 'map') {
      const p = await open(browser, url, v.locale || 'en-US');
      if (v.do) for (const a of actions(JSON.parse(v.do))) await act(p, a);
      return console.log(JSON.stringify(await inspect(p)));
    }
    fs.mkdirSync(path.dirname(v.out), { recursive: true });
    fs.mkdirSync(v.out);
    if (cmd === 'quick')
      fs.writeFileSync(path.join(v.out, 'recipe.json'), JSON.stringify(recipe, null, 2) + '\n');
    const report =
      cmd === 'render' ? reuse(file, v.out) : await replay(browser, recipe, url, v.out, base);
    publish(report, v.out);
    const issues = report.steps
      .filter((s) => s.status !== 'pass')
      .map(({ id, status, error, differences }) => ({ id, status, error, differences }));
    if (!report.ok) process.exitCode = 1;
    if (asMovie && report.ok) await movie(browser, report, v.out, v);
    console.log(
      JSON.stringify({
        ok: report.ok,
        steps: report.steps.length,
        issues,
        removed: report.removed,
        orderChanged: report.orderChanged,
        guide: path.join(v.out, 'index.html'),
        video: !!(asMovie && report.ok),
      }),
    );
  } finally {
    await browser.close();
  }
}
main().catch((e) => {
  console.error(JSON.stringify({ error: e.message }));
  process.exitCode = 2;
});
