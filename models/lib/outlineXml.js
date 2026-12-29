export const elements = node => (node && node.children ? node.children.filter(c => c.type === 'tag') : []);
export const child = (node, name) => elements(node).find(c => c.name === name);
export const textOf = node => (node && node.children ? node.children.map(c =>
  (c.type === 'text' || c.type === 'cdata' ? (c.data != null ? c.data : textOf(c)) : '')).join('') : '');

export function findTag(root, name) {
  const stack = [...elements(root)];
  while (stack.length) {
    const node = stack.shift();
    if (node.name === name) return node;
    stack.unshift(...elements(node));
  }
  return null;
}
