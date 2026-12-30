const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const read = file => fs.readFileSync(path.join(__dirname, '../dist', file), 'utf8');
const source = read('season-switch.js');
const key = 'senli-light';

function fixture(store = new Map(), blocked = false) {
  const button = choice => ({
    dataset: {choice},
    addEventListener(type, fn) { this[type] = fn; },
    setAttribute(name, value) { this[name] = String(value); }
  });
  const choices = ['spring', 'summer', 'autumn', 'winter'].map(button);
  const light = button(), theme = {}, events = [], root = {};
  const forest = {dataset: {state: 'running'}};
  const window = {addEventListener(type, fn) { this[type] = fn; }};
  const document = {
    documentElement: {dataset: root},
    querySelector: () => theme,
    querySelectorAll: () => choices,
    getElementById: id => ({forest, 'light-toggle': light})[id] || {},
    dispatchEvent: event => events.push(event.type)
  };
  const localStorage = {
    getItem(k) { if (blocked) throw Error('Storage disabled'); return store.get(k) ?? null; },
    setItem(k, v) { if (blocked) throw Error('Storage disabled'); store.set(k, v); }
  };
  vm.runInNewContext(source, {
    window, document, localStorage, CustomEvent: class { constructor(type) { this.type = type; } }
  });
  return {root, forest, theme, light, events,
    select: season => choices.find(b => b.dataset.choice === season).click(),
    receive: (key, newValue) => window.storage({key, newValue})
  };
}

test('summer starts in daylight and remembers the toggle without restarting study', () => {
  const html = read('index.html');
  const button = html.match(/<button\b[^>]*\bid="light-toggle"[^>]*>/)?.[0];
  assert.match(button, /aria-label="[^"]+"/);
  const state = '{"startedAt":12345,"records":[{"duration":60000}]}';
  const store = new Map([['senli-study-v1', state]]);
  const f = fixture(store);
  assert.doesNotMatch(button, /\bhidden\b/);
  assert.equal(f.light['aria-pressed'], 'false');
  const daylight = f.theme.content;
  f.light.click();
  assert.equal(f.root.light, 'night');
  assert.equal(f.light['aria-pressed'], 'true');
  assert.notEqual(f.theme.content, daylight);
  assert.equal(f.forest.dataset.state, 'running');
  assert.deepEqual(f.events, ['season:change', 'scene:light']);
  const reload = fixture(store);
  assert.equal(reload.root.light, 'night');
  reload.light.click();
  assert.equal(reload.theme.content, daylight);
  assert.equal(reload.light['aria-pressed'], 'false');
  assert.equal(fixture(store).root.light, 'day');
  assert.deepEqual([...store], [['senli-study-v1', state], [key, 'day']]);
});

test('all four seasons keep the selected lighting and their own theme across reloads', () => {
  const store = new Map([['senli-summer-light', 'night']]);
  const f = fixture(store);
  const colors = new Set();
  for (const season of ['spring', 'autumn', 'winter', 'summer']) {
    f.select(season);
    assert.equal(f.root.light, 'night');
    assert.equal(f.light['aria-pressed'], 'true');
    assert.equal(f.light.title, '切换到白天');
    assert.equal(fixture(store).root.light, 'night');
    colors.add(f.theme.content);
    f.light.click();
    assert.equal(f.root.light, 'day');
    assert.equal(f.theme.content, fixture(new Map([['senli-season', season]])).theme.content);
    assert.equal(fixture(store).root.light, 'day');
    assert.equal(f.light.title, '切换到夜晚');
    f.light.click();
  }
  assert.equal(colors.size, 4);
  assert.equal(f.events.filter(type => type === 'season:change').length, 5);
});

test('remote preference changes work in winter and avoid duplicate events', () => {
  const f = fixture();
  f.select('winter');
  f.receive(key, 'night');
  assert.equal(f.root.light, 'night');
  f.receive(key, 'night');
  f.receive('senli-study-v1', 'day');
  assert.equal(f.events.filter(type => type === 'scene:light').length, 1);
  f.receive(null, null);
  assert.equal(f.light['aria-pressed'], 'false');
  f.receive(key, 'night');
  assert.equal(f.root.light, 'night');
  assert.deepEqual(f.events.slice(3), ['scene:light', 'scene:light']);
});

test('blocked storage still allows in-page switching', () => {
  const f = fixture(new Map(), true);
  f.light.click();
  f.select('spring');
  f.select('summer');
  assert.equal(f.root.light, 'night');
  f.light.click();
  assert.equal(f.light['aria-pressed'], 'false');
});
