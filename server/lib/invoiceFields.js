export function compact(doc) {
  const out = {};
  for (const [k, v] of Object.entries(doc)) if (v !== undefined && v !== null && v !== '') out[k] = v;
  return out;
}
