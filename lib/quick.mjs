import path from 'node:path';

// Compile a short, click-only walkthrough into an ordinary editable recipe.
// No exploratory clicks. The app runs exactly once in the replay engine.
export function quick(page, options) {
  const { click = [], result, locale = 'en-US', out, title } = options;
  if (!click.length || !result)
    throw Error('quick needs at least one --click and a --result selector');
  const zh = /^zh\b/i.test(locale);
  const recipe = {
    title: title || (zh ? '操作演示' : 'Product walkthrough'),
    locale,
    page: /^https?:/i.test(page) ? page : path.relative(path.resolve(out), path.resolve(page)),
    steps: click.map((selector, i) => ({
      id: 'step-' + (i + 1),
      title: zh ? '第 ' + (i + 1) + ' 步' : 'Step ' + (i + 1),
      ...(i ? { do: [['click', click[i - 1]]] } : {}),
      focus: selector,
      read: { label: selector },
      say: zh ? '点击「{label}」。' : 'Click “{label}”.',
      zoom: 1.35,
    })),
  };
  recipe.steps.push({
    id: 'result',
    title: zh ? '核对结果' : 'Check the result',
    do: [['click', click.at(-1)]],
    focus: result,
    read: { value: result },
    say: zh ? '页面显示 {value}。' : 'The page shows {value}.',
    zoom: 1.25,
  });
  return recipe;
}
