// Keep displayed numbers intact. Give the narrator a pronounceable equivalent.
const digits = '零一二三四五六七八九';
const spokenDigits = (s) => Array.from(s, (c) => digits[Number(c)]).join('');
function integer(n) {
  if (n < 10) return digits[n];
  for (const [v, unit] of [
    [10000, '万'],
    [1000, '千'],
    [100, '百'],
    [10, '十'],
  ]) {
    if (n < v) continue;
    const tail = n % v;
    const prefix = v === 10 && n < 20 ? '' : integer(Math.floor(n / v));
    return (
      prefix +
      unit +
      (tail
        ? (tail < v / 10 ? '零' : '') + (tail >= 10 && tail < 20 ? '一' : '') + integer(tail)
        : '')
    );
  }
}
const chineseNumber = (n) => (n.length > 8 || /^0\d/.test(n) ? spokenDigits(n) : integer(Number(n)));
const small =
  'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(
    ' ',
  );
function en(n) {
  if (n < 20) return small[n];
  if (n < 100)
    return (
      ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'][
        Math.floor(n / 10)
      ] + (n % 10 ? '-' + en(n % 10) : '')
    );
  for (const [v, unit] of [
    [1e9, 'billion'],
    [1e6, 'million'],
    [1e3, 'thousand'],
    [100, 'hundred'],
  ]) {
    if (n >= v) return en(Math.floor(n / v)) + ' ' + unit + (n % v ? ' ' + en(n % v) : '');
  }
}
export function expandSpeech(text, locale) {
  const zh = /^zh\b/i.test(locale);
  let value = text.replace(
    /\$(\d{1,3}(?:,\d{3})+|\d{1,9})(?:\.(\d{1,2}))?(?!\d|\.\d)/g,
    (_, a, b = '') => {
      const whole = Number(a.replaceAll(',', '')),
        cents = Number(b.padEnd(2, '0'));
      if (zh)
        return (
          chineseNumber(String(whole)) +
          (cents ? '点' + spokenDigits(b.replace(/0+$/, '')) : '') +
          '美元'
        );
      const dollars = en(whole) + ' dollar' + (whole === 1 ? '' : 's');
      return dollars + (cents ? ' and ' + en(cents) + ' cent' + (cents === 1 ? '' : 's') : '');
    },
  );
  if (!zh) return value;
  return value
    .replace(
      /(\d{4})[\/年-](\d{1,2})[\/月-](\d{1,2})日?/g,
      (_, y, m, d) => spokenDigits(y) + '年' + integer(+m) + '月' + integer(+d) + '日',
    )
    .replace(/日\s*[–—-]\s*/g, '日到')
    .replace(
      /(\d+)\.(\d+)/g,
      (_, a, b) => chineseNumber(a) + (+b ? '点' + spokenDigits(b.replace(/0+$/, '')) : ''),
    )
    .replace(/(?<!\d)2(?=笔|个|次|天|份|张)/g, '两')
    .replace(/\d+/g, chineseNumber)
    .replace(/\bAPI\b/g, 'A P I')
    .replace(/\s+/g, ' ')
    .trim();
}
export function speechLines(report) {
  return report.steps.map((s) => ({
    id: s.id,
    text: expandSpeech(s.speak ?? s.caption, report.locale),
  }));
}
