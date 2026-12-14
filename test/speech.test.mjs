import test from 'node:test';
import assert from 'node:assert/strict';
import { expandSpeech, speechLines } from '../lib/speech.mjs';
import { narrator } from '../lib/audio.mjs';
import { validate, compare } from '../lib/engine.mjs';

test('speak dates and currencies without changing displayed facts', () => {
  const s = { id: 'bill', caption: '2026年12月6日–12日 · $6.93', speak: '这七天，折合$6.93。' };
  assert.deepEqual(speechLines({ steps: [s], locale: 'zh-CN' }), [
    { id: 'bill', text: '这七天，折合六点九三美元。' },
  ]);
  assert.equal(expandSpeech(s.caption, 'zh-CN'), '二零二六年十二月六日到十二日 · 六点九三美元');
  assert.equal(s.caption, '2026年12月6日–12日 · $6.93');
  assert.equal(
    expandSpeech('从148.00到184.00，新增2笔', 'zh-CN'),
    '从一百四十八到一百八十四，新增两笔',
  );
  assert.equal(expandSpeech('$45.50', 'zh-CN'), '四十五点五美元');
  assert.equal(expandSpeech('$1.01', 'en-US'), 'one dollar and one cent');
  assert.equal(expandSpeech('$6.93', 'en-US'), 'six dollars and ninety-three cents');
  assert.equal(
    expandSpeech('$1,100.50', 'en-US'),
    'one thousand one hundred dollars and fifty cents',
  );
});
test('a narration without a real field is rejected and a changed line requires review', () => {
  const s = { id: 'a', title: 'A', say: 'OK', speak: '{extra}', focus: '#total' };
  assert.throws(() => validate({ title: 'T', page: 'p', steps: [s] }), /Unknown field/);
  const prev = { ...s, caption: 'Same', speak: 'a', status: 'pass', facts: {} };
  assert.deepEqual(
    compare({ ...prev, speak: 'b' }, s, { steps: [prev] }).map((x) => x.key),
    ['speak'],
  );
});
test('explicit voice selection is strict', () => {
  for (const voice of ['qwen', 'qwen:serena', 'kokoro:62', 'system'])
    assert.equal(narrator({ voice }), voice);
  for (const voice of ['kokoro:103', 'anything', 'qwen:unknown'])
    assert.throws(() => narrator({ voice }));
});
