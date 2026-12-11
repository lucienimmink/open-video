import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { headersFor, parseHeaders } from '../../scripts/netlify-headers.js';

const rules = parseHeaders(`
# A comment
/*
  X-Frame-Options: DENY
  Content-Security-Policy: default-src 'self'; img-src 'self'

/assets/*
  Cache-Control: public, max-age=31536000, immutable
/screenshot-*
  Cache-Control: max-age=86400
/twice
  X-Test: one
/tw*
  X-Test: two
`);

test('every matching rule applies', () => {
  const headers = headersFor(rules, '/assets/index-abc.js');
  assert.equal(headers.get('x-frame-options'), 'DENY');
  assert.equal(
    headers.get('content-security-policy'),
    "default-src 'self'; img-src 'self'",
  );
  assert.equal(
    headers.get('cache-control'),
    'public, max-age=31536000, immutable',
  );
});

test('wildcards match within a path segment, and only there', () => {
  assert.equal(
    headersFor(rules, '/screenshot-wide.png').get('cache-control'),
    'max-age=86400',
  );
  assert.equal(headersFor(rules, '/').get('cache-control'), undefined);
  assert.equal(headersFor(rules, '/assets').get('cache-control'), undefined);
});

test('a header set by two rules gets both values', () => {
  assert.equal(headersFor(rules, '/twice').get('x-test'), 'one, two');
});

test("the app's own file sets Cache-Control at most once per path", () => {
  const appRules = parseHeaders(
    readFileSync(new URL('../../public/_headers', import.meta.url), 'utf8'),
  );
  for (const path of [
    '/',
    '/index.html',
    '/sw.js',
    '/manifest.webmanifest',
    '/assets/index-abc.js',
    '/logo.svg',
    '/shortcuts/next.png',
    '/screenshot-wide.png',
  ]) {
    const setting = appRules.filter(
      ({ pattern, headers }) =>
        pattern.test(path) &&
        headers.some(([name]) => name.toLowerCase() === 'cache-control'),
    );
    assert.ok(setting.length <= 1, `${path}: ${setting.length} rules`);
    assert.ok(headersFor(appRules, path).has('content-security-policy'));
  }
  assert.equal(
    headersFor(appRules, '/manifest.webmanifest').get('content-type'),
    'application/manifest+json',
  );
});
