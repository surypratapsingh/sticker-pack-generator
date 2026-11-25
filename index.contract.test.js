// Contract between index.html and app.js (R25): every fixed id that app.js looks up must exist in the page.
// A renamed or deleted id would otherwise fail only in the browser, when the page loads.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('./app.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('./index.html', import.meta.url), 'utf8');

test('every fixed #id that app.js looks up exists in index.html', () => {
  // Only fixed ids: ids built from a template (like bg${s.id}) are created by app.js itself.
  const used = new Set([...app.matchAll(/(?:\$|querySelector(?:All)?)\(\s*'#([\w-]+)'/g)].map((m) => m[1]));
  assert.ok(used.size >= 10, `found only ${used.size} ids; the pattern may be wrong`);
  const missing = [...used].filter((id) => !html.includes(`id="${id}"`));
  assert.deepEqual(missing, []);
});

test('the Download, Undo and Remove buttons carry the data-act names app.js dispatches on', () => {
  for (const act of ['undo', 'one', 'del']) {
    assert.match(app, new RegExp(`data-act="${act}"`), `app.js builds data-act="${act}"`);
  }
  assert.match(app, /act === 'undo'/);
  assert.match(app, /act === 'one'/);
});
