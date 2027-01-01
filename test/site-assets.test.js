import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { parseHTML } from 'linkedom';

const asset = name => readFileSync(new URL('../public/' + name, import.meta.url));
function checkPNG(bytes, size) {
  assert.deepEqual(bytes.subarray(0, 8), Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  assert.equal(bytes.toString('ascii', 12, 16), 'IHDR');
  assert.equal(bytes.readUInt32BE(16), size);
  assert.equal(bytes.readUInt32BE(20), size);
  assert.equal(bytes[24], 8); // eight-bit RGB, no interlace
  assert.equal(bytes[25], 2);
  assert.equal(bytes[28], 0);
  const data = [];
  for (let at = 8; at < bytes.length;) {
    const length = bytes.readUInt32BE(at);
    const type = bytes.toString('ascii', at + 4, at + 8);
    if (type === 'IDAT') data.push(bytes.subarray(at + 8, at + 8 + length));
    at += length + 12;
  }
  assert.equal(inflateSync(Buffer.concat(data)).length, size * (1 + size * 3));
}
test('favicon is a decodable 32px PNG-backed ICO and touch icon is a 180px PNG', () => {
  const ico = asset('favicon.ico');
  assert.deepEqual([...ico.subarray(0, 6)], [0, 0, 1, 0, 1, 0]);
  assert.equal(ico[6], 32);
  assert.equal(ico[7], 32);
  const length = ico.readUInt32LE(14), offset = ico.readUInt32LE(18);
  assert.equal(offset + length, ico.length);
  checkPNG(ico.subarray(offset, offset + length), 32);
  checkPNG(asset('apple-touch-icon.png'), 180);
});
test('all public pages declare existing local icons', () => {
  for (const page of ['index.html', 'dashboard.html', 'privacy.html']) {
    const { document } = parseHTML(asset(page).toString());
    assert.equal(document.querySelector('link[rel="icon"]').getAttribute('href'), '/favicon.ico');
    const touch = document.querySelector('link[rel="apple-touch-icon"]');
    assert.equal(touch.getAttribute('href'), '/apple-touch-icon.png');
    assert.equal(touch.getAttribute('sizes'), '180x180');
  }
});
test('robots allows public pages without advertising API or private workspace crawling', () => {
  const robots = asset('robots.txt').toString();
  assert.match(robots, /^User-agent: \*$/m);
  assert.match(robots, /^Allow: \/$/m);
  assert.match(robots, /^Disallow: \/api\/$/m);
  assert.match(robots, /^Disallow: \/dashboard\.html$/m);
  assert.ok(!/sitemap:/i.test(robots)); // no nonexistent sitemap URL
});
