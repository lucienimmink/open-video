// Reads a Netlify _headers file, so `vite preview` (and the end-to-end tests
// it serves) send the same headers as the live site.
// Format: https://docs.netlify.com/routing/headers/

// Returns the rules: [{ pattern: RegExp, headers: [[name, value], ...] }].
export function parseHeaders(text) {
  const rules = [];
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    if (!/^\s/.test(line)) {
      rules.push({ pattern: pathPattern(trimmed), headers: [] });
      continue;
    }
    const colon = trimmed.indexOf(':');
    if (colon < 1 || !rules.length) continue;
    rules
      .at(-1)
      .headers.push([
        trimmed.slice(0, colon).trim(),
        trimmed.slice(colon + 1).trim(),
      ]);
  }
  return rules;
}

// A path with * wildcards, which match anything.
const pathPattern = path =>
  new RegExp(
    `^${path
      .split('*')
      .map(part => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
      .join('.*')}$`,
  );

// The headers for a path. A header set by more than one matching rule gets
// their values joined with commas, as on Netlify.
export function headersFor(rules, path) {
  const headers = new Map();
  for (const { pattern, headers: ruleHeaders } of rules) {
    if (!pattern.test(path)) continue;
    for (const [name, value] of ruleHeaders) {
      const key = name.toLowerCase();
      const previous = headers.get(key);
      headers.set(key, previous ? `${previous}, ${value}` : value);
    }
  }
  return headers;
}
