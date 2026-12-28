import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {versionPages} from '../components/version-pages.mjs';

test('Pages versions the app, its imports, and the lazy avatar together', t => {
  const site = fs.mkdtempSync(join(tmpdir(), 'ridetrace-test-'));
  t.after(() => fs.rmSync(site, {recursive: true, force: true}));
  fs.copyFileSync('index.html', join(site, 'index.html'));
  fs.cpSync('js', join(site, 'js'), {recursive: true});
  fs.mkdirSync(join(site, 'vendor'));
  for (const file of ['ride.js', 'ride.css']) fs.writeFileSync(join(site, 'vendor', file), 'sample');

  versionPages(site, '123-2');

  const read = path => fs.readFileSync(join(site, path), 'utf8');
  const html = read('index.html');
  assert.match(html, /data-build="123-2"/);
  assert.ok(html.includes('style.css?v=123-2'));
  assert.ok(html.includes("import('./build-123-2/js/app.js')"));
  assert.ok(read('js/app.js').includes('location.replace'));
  const app = read('build-123-2/js/app.js');
  for (const [, path] of app.matchAll(/(?:from |import\()'([.][^']+)'/g)) {
    assert.ok(fs.existsSync(join(site, 'build-123-2/js', path)), path);
  }
  assert.equal(read('build-123-2/vendor/ride.css'), 'sample');
});
