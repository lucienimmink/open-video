import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = path => readFileSync(new URL(`../../${path}`, import.meta.url));
const html = read('index.html').toString();
const SITE = 'https://play-video-app.netlify.app/';

const meta = name =>
  html.match(
    new RegExp(`<meta\\s+(?:name|property)="${name}"\\s+content="([^"]*)"`),
  )?.[1];

// Width and height from a JPEG's start-of-frame segment.
function jpegSize(bytes) {
  let at = 2;
  while (bytes[at + 1] < 0xc0 || bytes[at + 1] > 0xc2)
    at += 2 + bytes.readUInt16BE(at + 2);
  return [bytes.readUInt16BE(at + 7), bytes.readUInt16BE(at + 5)];
}

test('the social card exists, at the size the page says', () => {
  const url = meta('og:image');
  assert.ok(url.startsWith(SITE)); // crawlers need a full address
  const card = read(`public/${url.slice(SITE.length)}`);
  assert.deepEqual(jpegSize(card), [
    Number(meta('og:image:width')),
    Number(meta('og:image:height')),
  ]);
  assert.ok(card.length < 300_000, 'some apps skip larger images');
});

test('descriptions fit in search results and agree', () => {
  const description = meta('description');
  assert.ok(description.length <= 160, `${description.length} characters`);
  assert.equal(meta('og:description'), description);
  const data = JSON.parse(
    html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1],
  );
  assert.equal(data.description, description);
  assert.equal(data.url, SITE);
});

test('every address of the site is the same', () => {
  assert.equal(html.match(/rel="canonical" href="([^"]*)"/)[1], SITE);
  assert.equal(meta('og:url'), SITE);
  assert.ok(read('public/robots.txt').includes(`${SITE}sitemap.xml`));
  assert.ok(read('public/sitemap.xml').includes(`<loc>${SITE}</loc>`));
});

test('the website has its own address, and a social card', () => {
  const website = read('site/index.html').toString().replace(/\s+/g, ' ');
  const address = `${SITE}site/`;
  assert.ok(website.includes(`rel="canonical" href="${address}"`));
  assert.ok(website.includes(`property="og:url" content="${address}"`));
  assert.ok(website.includes(`content="${SITE}social-card.jpg"`));
  assert.ok(read('public/sitemap.xml').includes(`<loc>${address}</loc>`));
  const [, description] = website.match(
    /name="description"\s+content="([^"]*)"/,
  );
  assert.ok(description.length <= 160, `${description.length} characters`);
});
