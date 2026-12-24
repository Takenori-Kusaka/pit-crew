// Normalizes product search tags for the internal catalog tools. Not called from anywhere yet.
// Trims each tag, drops empty ones, lower-cases, and removes duplicates (order of first appearance).
export function normalizeTags(tags) {
  const seen = new Set();
  const out = [];
  for (const raw of tags) {
    const tag = raw.trim();
    if (tag === '' || seen.has(tag)) continue;
    seen.add(tag);
    out.push(tag.toLowerCase());
  }
  return out;
}
