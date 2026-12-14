import { chromium } from 'playwright-core';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import fs from 'node:fs';
export const viewport = { width: 1152, height: 720 };
export async function launch() {
  if (process.env.STEPREEL_CHROME)
    return chromium.launch({ executablePath: process.env.STEPREEL_CHROME });
  try {
    return await chromium.launch({ channel: 'chrome' });
  } catch {
    return chromium.launch();
  }
}
export function address(raw, base) {
  if (typeof raw !== 'string' || !raw.trim()) throw Error('Missing page');
  if (/^[a-z]+:/i.test(raw) && !path.isAbsolute(raw)) {
    const u = new URL(raw);
    if (
      !['http:', 'https:'].includes(u.protocol) ||
      !['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname) ||
      u.username ||
      u.password
    )
      throw Error('Use a file path or loopback HTTP URL');
    return u.href;
  }
  const abs = path.resolve(base, raw);
  if (!fs.statSync(abs).isFile()) throw Error('Expected a local file');
  return pathToFileURL(abs).href;
}
export async function open(browser, url, locale) {
  const remote = url.startsWith('http');
  const p = await browser.newPage({
    viewport,
    locale,
    offline: !remote,
    serviceWorkers: 'block',
    acceptDownloads: false,
    reducedMotion: 'reduce',
  });
  p.setDefaultTimeout(2300);
  const origin = new URL(url).origin;
  const allowed = (u) => (remote ? new URL(u).origin === origin : u.startsWith('file:'));
  await p.route('**/*', (route) =>
    allowed(route.request().url()) ? route.continue() : route.abort(),
  );
  await p.routeWebSocket('**/*', (ws) => ws.close());
  await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 10000 });
  return p;
}
const string = (x) => typeof x === 'string' && !!x.trim();
function keys(obj, allowed) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw Error('Expected an object');
  for (const k of Object.keys(obj)) if (!allowed.includes(k)) throw Error('Unknown option ' + k);
}
export function actions(list) {
  if (!Array.isArray(list)) throw Error('Invalid actions');
  for (const a of list)
    if (
      !Array.isArray(a) ||
      !['click', 'fill', 'select', 'press'].includes(a[0]) ||
      !string(a[1]) ||
      (a[0] === 'click' ? a.length !== 2 : a.length !== 3 || typeof a[2] !== 'string')
    )
      throw Error('Invalid action');
  return list;
}
export async function act(p, [type, selector, value]) {
  const el = p.locator(selector);
  if (type === 'select') await el.selectOption(value);
  else if (type === 'click') await el.click();
  else await el[type](value);
}
export function validate(r) {
  keys(r, ['title', 'locale', 'page', 'steps']);
  if (
    r.locale !== undefined &&
    (!string(r.locale) || Intl.getCanonicalLocales(r.locale).length !== 1)
  )
    throw Error('Invalid locale');
  if (!string(r.page) || !string(r.title) || !Array.isArray(r.steps) || !r.steps.length)
    throw Error('Need title, page and steps');
  const ids = new Set();
  for (const s of r.steps) {
    keys(s, [
      'id',
      'title',
      'say',
      'speak',
      'do',
      'focus',
      'reset',
      'read',
      'expect',
      'zoom',
      'wait',
      'seconds',
    ]);
    if (!string(s.id) || !/^[a-z][a-z0-9_-]{0,39}$/.test(s.id) || ids.has(s.id))
      throw Error('Invalid or duplicate step id');
    ids.add(s.id);
    if (!string(s.title) || !string(s.say) || !string(s.focus))
      throw Error('Need title, say and focus in ' + s.id);
    if (s.seconds !== undefined && (!Number.isFinite(s.seconds) || s.seconds < 2 || s.seconds > 60))
      throw Error('Seconds must be 2–60');
    if (s.zoom !== undefined && (!Number.isFinite(s.zoom) || s.zoom < 1 || s.zoom > 2.4))
      throw Error('Zoom must be 1–2.4');
    if (s.reset !== undefined && typeof s.reset !== 'boolean') throw Error('Invalid reset');
    if (s.wait !== undefined && !string(s.wait)) throw Error('Expected a wait selector');
    if (s.do !== undefined) actions(s.do);
    for (const field of ['read', 'expect'])
      if (field in s) {
        const obj = s[field];
        keys(obj, Object.keys(obj || {}));
        for (const [k, v] of Object.entries(obj))
          if (!/^[a-z]\w*$/i.test(k) || typeof v !== 'string' || (field === 'read' && !v.trim()))
            throw Error('Invalid ' + field);
      }
    if (s.speak !== undefined && !string(s.speak)) throw Error('Invalid narration in ' + s.id);
    const refs = [...[s.say, s.speak].join(' ').matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
    for (const name of [...refs, ...Object.keys(s.expect || {})])
      if (!Object.hasOwn(s.read || {}, name)) throw Error('Unknown field ' + name);
  }
}
export async function inspect(page) {
  return page.evaluate(() => {
    function unique(e) {
      if (e.id) return '#' + CSS.escape(e.id);
      const tag = e.localName,
        label = e.getAttribute('aria-label');
      if (label) {
        const sel = tag + '[aria-label=' + JSON.stringify(label) + ']';
        if (document.querySelectorAll(sel).length === 1) return sel;
      }
      if (document.querySelectorAll(tag).length === 1 || !e.parentElement) return tag;
      const pos = Array.from(e.parentElement.children).indexOf(e) + 1;
      return unique(e.parentElement) + '>' + tag + ':nth-child(' + pos + ')';
    }
    return [
      ...document.querySelectorAll(
        'button, input, select, textarea, a[href], h1, h2, strong, [aria-live], [role=button]',
      ),
    ]
      .filter(
        (e) =>
          e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) &&
          e.getBoundingClientRect().width,
      )
      .slice(0, 60)
      .map((e) => [
        unique(e),
        (e.getAttribute('aria-label') || e.innerText || e.placeholder || '')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 72),
      ]);
  });
}
export function compare(row, step, base) {
  const differences = [];
  function diff(source, key, was, now) {
    if (was !== now) differences.push({ source, key, was: was ?? null, now: now ?? null });
  }
  for (const [k, v] of Object.entries(step.expect || {})) diff('expect', k, v, row.facts[k]);
  if (base) {
    const prev = base.steps.find((p) => p.id === step.id);
    if (!prev || prev.status !== 'pass') diff('baseline', 'step', prev?.status, 'pass');
    else {
      for (const k of new Set([...Object.keys(prev.facts), ...Object.keys(row.facts)]))
        diff('baseline', k, prev.facts[k], row.facts[k]);
      diff('baseline', 'caption', prev.caption, row.caption);
      diff('baseline', 'speak', prev.speak, row.speak);
      diff('baseline', 'title', prev.title, row.title);
    }
  }
  return differences;
}
export async function replay(browser, recipe, url, dir, base) {
  const steps = [];
  let p,
    stopped = false;
  for (const [i, s] of recipe.steps.entries()) {
    const row = { id: s.id, title: s.title, status: 'skipped', facts: {} };
    steps.push(row);
    if (stopped && !s.reset) continue;
    let op = 'open';
    try {
      if (!p || s.reset) {
        if (p) await p.close();
        p = await open(browser, url, recipe.locale || 'en-US');
        stopped = false;
      }
      for (const [type, selector, value] of s.do || []) {
        op = type + ' ' + selector;
        await act(p, [type, selector, value]);
      }
      if (s.wait) {
        op = 'wait ' + s.wait;
        await p.locator(s.wait).waitFor({ state: 'visible' });
      }
      op = 'focus ' + s.focus;
      const el = p.locator(s.focus);
      await el.waitFor({ state: 'visible' });
      await el.evaluate((e) =>
        e.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' }),
      );
      await p.evaluate(async () => {
        await document.fonts.ready;
        await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => ok())));
      });
      for (const [name, selector] of Object.entries(s.read || {})) {
        op = 'read ' + selector;
        const item = p.locator(selector);
        await item.waitFor({ state: 'visible' });
        row.facts[name] = (await item.innerText()).trim().replace(/\s+/g, ' ');
        if (!row.facts[name]) throw Error('Expected visible text. Choose a text-bearing element');
        if (row.facts[name].length > 500) throw Error('Select a smaller text field');
      }
      row.caption = s.say.replace(/\{(\w+)\}/g, (_, k) => row.facts[k]);
      if (s.speak !== undefined) row.speak = s.speak.replace(/\{(\w+)\}/g, (_, k) => row.facts[k]);
      row.differences = compare(row, s, base);
      op = 'capture ' + s.focus;
      const b = await el.boundingBox();
      if (
        !b ||
        !b.width ||
        !b.height ||
        b.x < -1 ||
        b.y < -1 ||
        b.x + b.width > viewport.width + 1 ||
        b.y + b.height > viewport.height + 1
      )
        throw Error('Choose a smaller visible focus');
      row.box = Object.fromEntries(Object.entries(b).map(([k, v]) => [k, Math.round(v)]));
      row.zoom = s.zoom || 1;
      if (s.seconds !== undefined) row.seconds = s.seconds;
      const file = String(i + 1).padStart(2, '0') + '-' + s.id + '.png';
      await p.screenshot({ path: path.join(dir, file), animations: 'disabled', caret: 'hide' });
      row.shot = file;
      row.status = row.differences.length ? 'review' : 'pass';
    } catch (e) {
      row.status = 'blocked';
      row.error = {
        at: op,
        reason:
          e.name === 'TimeoutError'
            ? 'Timed out waiting for a matching control'
            : e.message.split('\n')[0].slice(0, 180),
      };
      stopped = true;
    }
  }
  await p?.close();
  const orderChanged = base
    ? base.steps
        .filter((a) => steps.some((b) => a.id === b.id))
        .map((a) => a.id)
        .join(',') !==
      steps
        .filter((b) => base.steps.some((a) => a.id === b.id))
        .map((a) => a.id)
        .join(',')
    : false;
  const removed = base
    ? base.steps.filter((t) => !steps.some((s) => s.id === t.id)).map((t) => t.id)
    : [];
  return {
    schema: 1,
    title: recipe.title,
    locale: recipe.locale || 'en-US',
    steps,
    removed,
    orderChanged,
    ok: !orderChanged && !removed.length && steps.every((r) => r.status === 'pass'),
  };
}
