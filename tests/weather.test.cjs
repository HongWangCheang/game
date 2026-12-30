const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const dist = path.resolve(__dirname, '../dist');
const modes = {
  spring: ['sunny', 'rain', 'mist'],
  summer: ['sunny', 'cloudy', 'rainy'],
  autumn: ['sunny', 'wind', 'rain'],
  winter: ['sunny', 'snow', 'heavy'],
};

function page(store = new Map(), blocked = false) {
  const events = [], listeners = {}, nodes = {}, styles = new Map();
  const element = () => ({
    dataset: {}, children: [], hidden: true,
    append(item) { this.children.push(item); },
    replaceChildren() { this.children = []; },
    addEventListener(type, fn) { this[type] = fn; },
    setAttribute(name, value) { this[name] = value; },
    focus() { this.focused = true; },
  });
  const seasons = Object.keys(modes).map(choice => ({...element(), dataset: {choice}}));
  const window = element();
  const document = {
    documentElement: {dataset: {}, style: {
      setProperty: (k, v) => styles.set(k, v),
      removeProperty: k => styles.delete(k),
    }},
    querySelector: element, querySelectorAll: () => seasons,
    getElementById: id => nodes[id] ??= element(),
    createElement: element,
    addEventListener(name, fn) { (listeners[name] ??= []).push(fn); },
    dispatchEvent(event) {
      events.push(event.type);
      for (const fn of listeners[event.type] || []) fn(event);
    }
  };
  const localStorage = {
    getItem(k) { if (blocked) throw Error(); return store.get(k) ?? null; },
    setItem(k, v) { if (blocked) throw Error(); store.set(k, v); }
  };
  const context = vm.createContext({
    window, document, localStorage, CustomEvent: class { constructor(type) { this.type = type; } }
  });
  for (const file of ['season-switch.js', 'weather.js']) {
    vm.runInContext(fs.readFileSync(path.join(dist, file), 'utf8'), context);
  }
  const panel = nodes['weather-panel'];
  return {
    root: document.documentElement.dataset, nodes, panel, styles, events,
    season: s => seasons.find(b => b.dataset.choice === s).click(),
    choose: k => panel.children.find(b => b.dataset.kind === k).click(),
    keydown: key => document.dispatchEvent({type: 'keydown', key}),
  };
}

test('each season has exactly its own weather and changes only the presentation', () => {
  const p = page();
  for (const [season, kinds] of Object.entries(modes)) {
    p.season(season);
    assert.deepEqual(p.panel.children.map(b => b.dataset.kind), kinds);
    assert.equal(p.root.weather, 'sunny');
    p.events.length = 0;
    for (const kind of kinds) {
      p.choose(kind);
      assert.equal(p.root.weather, kind);
      assert.equal(p.panel.children.filter(b => b['aria-pressed'] === 'true').length, 1);
      const base = season + '-' + kind;
      for (const layer of ['page', 'scene']) {
        const prop = layer === 'page' ? '--weather-art' : '--weather-scene';
        if (kind === 'sunny' && !(layer === 'page' && season === 'winter')) {
          assert.equal(p.styles.has(prop), false);
          continue;
        }
        const file = 'assets/weather/' + base + '-' + layer + '.webp';
        assert.equal(p.styles.get(prop), 'url("' + file + '")');
        assert.ok(fs.statSync(path.join(dist, file)).size > 0);
      }
    }
    assert.deepEqual(p.events, ['scene:weather', 'scene:weather']);
  }
});

test('weather persists independently of season and light, including caption recovery', () => {
  const store = new Map([['senli-weather-summer', 'heavy']]);
  const p = page(store);
  assert.equal(p.root.weather, 'sunny');
  p.choose('cloudy');
  p.season('spring');
  const line = () => p.nodes['season-description'].textContent;
  const sunny = line();
  p.choose('rain');
  assert.match(line(), /细雨/);
  p.nodes['light-toggle'].click();
  assert.match(line(), /萤火/);
  p.choose('mist');
  assert.match(line(), /萤火/);
  p.nodes['light-toggle'].click();
  assert.match(line(), /晨雾/);
  const loaded = page(store);
  assert.equal(loaded.root.weather, 'mist');
  loaded.season('summer');
  assert.equal(loaded.root.weather, 'cloudy');
  p.choose('sunny');
  assert.equal(line(), sunny);
  assert.deepEqual([...store.keys()].sort(), ['senli-light', 'senli-season', 'senli-weather-spring', 'senli-weather-summer']);
});

test('blocked storage keeps page-local choices and Escape closes the picker', () => {
  const p = page(new Map(), true);
  p.choose('rainy');
  p.season('winter');
  p.season('summer');
  assert.equal(p.root.weather, 'rainy');
  const button = p.nodes['weather-toggle'];
  button.click();
  assert.equal(p.panel.hidden, false);
  p.keydown('Escape');
  assert.equal(p.panel.hidden, true);
  assert.equal(button['aria-expanded'], 'false');
  assert.ok(button.focused);
});

test('both tides and both complete sets of penguin clips are packaged', () => {
  const files = ['summer-cloudy-surf.mp4', 'summer-rainy-surf.mp4', 'winter-sit.webp'];
  for (const kind of ['snow', 'heavy']) {
    for (const pose of ['walk', 'sit-down', 'stand-up', 'sit-idle']) {
      for (const ext of ['webm', 'mp4']) files.push('winter-' + kind + '-' + pose + '.' + ext);
    }
  }
  for (const file of files) assert.ok(fs.statSync(path.join(dist, 'assets/weather', file)).size > 0, file);
});
