// Generate an intentionally broken local demo and show what changed.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
const dir = process.argv[2] || 'build/changes';
fs.mkdirSync(path.dirname(dir), { recursive: true });
fs.mkdirSync(dir);
const run = (args, status) => {
  const r = spawnSync(process.execPath, ['cli.mjs', 'run', ...args], { encoding: 'utf8' });
  if (r.status !== status) throw Error(r.stderr + r.stdout);
  console.log(r.stdout.trim());
};
run(['examples/cost.json', '-o', path.join(dir, 'approved')], 0);
const recipe = JSON.parse(fs.readFileSync('examples/cost.json'));
const html = fs.readFileSync('examples/cost.html', 'utf8');
fs.writeFileSync(
  path.join(dir, recipe.page),
  html +
    `
<script>
document.getElementById('dates').textContent='2026年12月2日–12日';
document.getElementById('week').addEventListener('click',()=>{
  document.getElementById('value').textContent='$8.11';
  document.getElementById('all').remove();
});
</script>`,
);
const file = path.join(dir, 'demo.json');
fs.writeFileSync(file, JSON.stringify(recipe));
run(
  [file, '-o', path.join(dir, 'review'), '--against', path.join(dir, 'approved', 'result.json')],
  1,
);
