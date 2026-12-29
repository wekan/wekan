export function mapImportedLabels(source, board, labels) {
  source.forEach(({ id, name, color }) => {
    const existing = board.getLabel(name, color);
    labels[id] = existing ? existing._id : board.pushLabel(name, color);
  });
}

export async function uniquePlaceholderUsername(base, users) {
  const name = (String(base || '').trim()) || 'imported';
  let candidate = name;
  let n = 0;
  // eslint-disable-next-line no-await-in-loop
  while (await users.findOneAsync({ username: candidate }, { fields: { _id: 1 } })) {
    n += 1;
    candidate = `${name}-${n}`;
  }
  return candidate;
}
