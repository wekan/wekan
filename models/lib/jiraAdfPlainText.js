// Jira Cloud v3 descriptions use Atlassian Document Format, not strings.
// Preserve readable text and block boundaries; rich source formatting is not
// treated as trusted HTML. Input has already passed the import security boundary.
export function adfPlainText(value) {
  if (typeof value === 'string') return value;
  if (!value || typeof value !== 'object') return '';
  const walk = node => {
    if (!node || typeof node !== 'object') return '';
    if (node.type === 'text') return typeof node.text === 'string' ? node.text : '';
    if (node.type === 'hardBreak') return '\n';
    if (node.type === 'mention' || node.type === 'emoji' || node.type === 'status') return node.attrs?.text || '';
    if (node.type === 'inlineCard') return node.attrs?.url || '';
    const text = (Array.isArray(node.content) ? node.content : []).map(walk).join('');
    return ['paragraph', 'heading', 'listItem', 'codeBlock', 'tableRow'].includes(node.type)
      ? text.replace(/\n+$/, '') + '\n' : text;
  };
  return walk(value).replace(/\n+$/, '');
}
