export function distinctTaskListTitles(lists) {
  const names = new Map();
  for (const name of lists.values()) names.set(name, (names.get(name) || 0) + 1);
  const titles = new Map();
  const used = new Set(lists.values());
  for (const [id, name] of lists) {
    let title = name;
    if (names.get(name) > 1) {
      const base = name + ' (' + id + ')';
      title = base;
      for (let suffix = 2; used.has(title); suffix += 1) title = base + ' (' + suffix + ')';
      used.add(title);
    }
    titles.set(id, title);
  }
  return titles;
}
