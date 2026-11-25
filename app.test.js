// Behaviour checks for app.js (R25). The page runs in Node against a small fake DOM: it parses the
// tags app.js writes into each card and supports only the calls app.js makes. No dependency.
// The tests share state (the sticker list is a module variable), so their order matters.
import { test } from 'node:test';
import assert from 'node:assert/strict';

// --- fake DOM -------------------------------------------------------------------------------
class FakeEl {
  constructor(tag) {
    this.tagName = tag.toUpperCase();
    this.attrs = {};
    this.dataset = {};
    this.children = [];
    this.parent = null;
    this.listeners = {};
    this.classes = new Set();
    this.value = '';
    this.checked = false;
    this.disabled = false;
    this.hidden = false;
    this.textContent = '';
    this.focused = false;
    this.classList = {
      add: (c) => this.classes.add(c),
      remove: (c) => this.classes.delete(c),
      contains: (c) => this.classes.has(c),
    };
  }
  get className() { return [...this.classes].join(' '); }
  set className(v) { this.classes = new Set(String(v).split(/\s+/).filter(Boolean)); }
  get type() { return this.attrs.type ?? ''; }
  setAttribute(k, v) {
    this.attrs[k] = String(v);
    if (k.startsWith('data-')) this.dataset[k.slice(5)] = String(v);
    if (k === 'aria-label') this.ariaLabel = String(v);
  }
  append(...kids) { for (const k of kids) this.appendChild(k); }
  appendChild(k) { k.parent = this; this.children.push(k); return k; }
  replaceChildren(...kids) { this.children = []; this.append(...kids); }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null; }
  focus() { FOCUSED.node = this; }
  click() { for (let n = this; n; n = n.parent) for (const f of n.listeners.click || []) f({ target: this, preventDefault() {} }); } // bubbles, like the DOM
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
  dispatch(type, ev = {}) { for (const f of this.listeners[type] || []) f({ target: this, preventDefault() {}, ...ev }); }
  closest(sel) {
    for (let n = this; n; n = n.parent) if (matches(n, sel)) return n;
    return null;
  }
  // Innerhtml: every opening tag becomes a child element (text and nesting are not needed here).
  set innerHTML(html) {
    this.children = [];
    for (const m of String(html).matchAll(/<(\w+)((?:\s+[\w-]+(?:="[^"]*")?)*)\s*\/?>/g)) {
      const el = document.createElement(m[1]);
      for (const a of m[2].matchAll(/([\w-]+)(?:="([^"]*)")?/g)) el.setAttribute(a[1], a[2] ?? '');
      if (el.attrs.class) el.className = el.attrs.class;
      if (el.attrs.value !== undefined) el.value = el.attrs.value;
      if (el.attrs.disabled !== undefined) el.disabled = true;
      if (el.attrs.id) el.id = el.attrs.id;
      el.parent = this;
      this.children.push(el);
    }
  }
  get innerHTML() { return ''; }
  querySelector(sel) { return this.querySelectorAll(sel)[0] ?? null; }
  querySelectorAll(sel) {
    const out = [];
    const walk = (n) => { for (const c of n.children) { if (matches(c, sel, this)) out.push(c); walk(c); } };
    walk(this);
    return out;
  }
}

// Matches one compound selector, or "ancestor descendant" pairs (used for ".card [data-act=del]").
function matches(el, sel, scope = null) {
  const parts = sel.trim().split(/\s+/);
  const compound = (node, c) => {
    const tag = c.match(/^[a-z]+/i)?.[0];
    if (tag && node.tagName !== tag.toUpperCase()) return false;
    for (const m of c.matchAll(/#([\w-]+)|\.([\w-]+)|\[([\w-]+)(?:="([^"]*)")?\]/g)) {
      if (m[1] && node.id !== m[1]) return false;
      if (m[2] && !node.classes.has(m[2])) return false;
      if (m[3] && (m[4] === undefined ? node.attrs[m[3]] === undefined : node.attrs[m[3]] !== m[4])) return false;
    }
    return true;
  };
  if (!compound(el, parts[parts.length - 1])) return false;
  if (parts.length === 1) return true;
  for (let n = el.parent; n && n !== scope; n = n.parent) {
    if (compound(n, parts[parts.length - 2])) return parts.length === 2 ? true : false;
  }
  return false;
}

const FOCUSED = { node: null };
const ids = new Map();
const byId = (id) => ids.get(id) ?? (() => { const e = new FakeEl('div'); e.id = id; ids.set(id, e); return e; })();
const docListeners = {};

const ctx = {
  clearRect() {}, drawImage() {}, fillText() {}, strokeText() {}, putImageData() {}, getImageData: () => ({ data: new Uint8ClampedArray(4) }),
  measureText: () => ({ width: 10 }),
};
globalThis.document = {
  createElement(tag) {
    const e = new FakeEl(tag);
    if (tag === 'canvas') {
      e.getContext = () => ctx;
      e.toBlob = (cb, type) => cb(new Blob([new Uint8Array(2000)], { type: type === 'image/webp' ? 'image/webp' : 'image/png' }));
    }
    return e;
  },
  querySelector(sel) {
    if (sel.startsWith('#')) return byId(sel.slice(1));
    throw new Error(`unexpected selector ${sel}`);
  },
  querySelectorAll(sel) { return byId('grid').querySelectorAll(sel); },
  addEventListener(type, fn) { (docListeners[type] ||= []).push(fn); },
};
globalThis.ImageData = class { constructor(data) { this.data = data; } };
globalThis.requestAnimationFrame = () => 0;
globalThis.cancelAnimationFrame = () => {};
globalThis.URL.createObjectURL = () => 'blob:test';
globalThis.URL.revokeObjectURL = () => {};

await import('./app.js');

// --- helpers --------------------------------------------------------------------------------
const grid = byId('grid');
const cards = () => grid.children;
const countText = () => byId('count').textContent;
const field = (card, f) => card.querySelector(`[data-f="${f}"]`);
const act = (card, a) => card.querySelector(`[data-act="${a}"]`);
const addText = (caption = '') => {
  byId('add-text').click();
  const card = cards()[cards().length - 1];
  if (caption) { field(card, 'caption').value = caption; grid.dispatch('input', { target: field(card, 'caption') }); }
  return card;
};

// --- tests ----------------------------------------------------------------------------------
test('the sample pack adds four stickers and the counter shows 4 / 30', () => {
  byId('sample').click();
  assert.equal(cards().length, 4);
  assert.equal(countText(), '4 / 30');
});

test('the Download buttons stay disabled until there is a sticker', () => {
  // Start from an empty grid: remove the four sample stickers first.
  for (const card of [...cards()]) act(card, 'del').click();
  assert.equal(cards().length, 0);
  assert.equal(byId('download').disabled, true);
  assert.equal(byId('download-wa').disabled, true);
  addText('Hello');
  assert.equal(byId('download').disabled, false);
  assert.equal(byId('download-wa').disabled, false);
});

test('a 31st sticker is refused with the WhatsApp limit message', () => {
  while (cards().length < 30) addText('x');
  const before = cards().length;
  byId('add-text').click();
  assert.equal(cards().length, before, 'no 31st card');
  assert.equal(byId('msg').textContent, 'WhatsApp allows at most 30 stickers in a pack. Remove 1.');
});

test('removing a sticker renumbers the rest and puts the keyboard on the next Remove button', () => {
  for (const card of [...cards()]) act(card, 'del').click();
  addText('one'); addText('two'); addText('three');
  const [, second] = cards();
  act(second, 'del').click();
  const labels = cards().map((c) => act(c, 'del').ariaLabel);
  assert.deepEqual(labels, ['Remove sticker 1', 'Remove sticker 2']);
  assert.equal(FOCUSED.node.ariaLabel, 'Remove sticker 2', 'focus moves to the card that took its place');
});

test('undo restores the value before the last edit and disables Undo when nothing is left', () => {
  for (const card of [...cards()]) act(card, 'del').click();
  const card = addText();
  const caption = field(card, 'caption');
  assert.equal(caption.value, 'Your text');
  caption.value = 'Hello';
  grid.dispatch('input', { target: caption });
  assert.equal(act(card, 'undo').disabled, false);
  act(card, 'undo').click();
  assert.equal(caption.value, 'Your text', 'the field shows the value before the edit');
  assert.equal(act(card, 'undo').disabled, true);
});

test('quick edits to one field merge into one undo step (a slider drag is one step)', () => {
  for (const card of [...cards()]) act(card, 'del').click();
  const card = addText();
  const caption = field(card, 'caption');
  caption.value = 'H'; grid.dispatch('input', { target: caption });
  caption.value = 'He'; grid.dispatch('input', { target: caption });
  caption.value = 'Hel'; grid.dispatch('input', { target: caption });
  act(card, 'undo').click();
  assert.equal(caption.value, 'Your text', 'one undo goes back past all three quick edits, not to "He"');
});
