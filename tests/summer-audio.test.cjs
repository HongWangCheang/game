const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../dist/ambient.js'), 'utf8');
const flush = () => new Promise(resolve => setImmediate(resolve));

function fixture(store = new Map(), season = 'summer', delay) {
  function element(id) {
    return Object.assign(new EventTarget(), {
      id, dataset: {}, nextElementSibling: {}, style: {setProperty() {}},
      setAttribute(name, value) { this[name] = String(value); },
      emit(type, detail) { this.dispatchEvent(Object.assign(new Event(type), {detail})); }
    });
  }
  const sliders = ['waves', 'breeze', 'fauna'].map(name => element('sound-' + name));
  const labels = sliders.map(() => element('label')), icons = sliders.map(() => element('use'));
  const panel = element('sound-panel'), entry = element('sound-entry'), play = element('play');
  const match = element('sound-match'), timer = element('sound-timer'), forest = element('forest');
  panel.hidden = true;
  forest.dataset = {season, state: 'idle'};
  const root = {season, light: 'day'};
  const nodes = [panel, entry, match, timer, forest, ...sliders];
  const document = Object.assign(element('document'), {
    documentElement: {dataset: root}, getElementById: id => nodes.find(node => node.id === id)
  });
  panel.querySelector = selector => selector === '.snd-play' ? play : {};
  panel.querySelectorAll = selector => ({
    '.snd-row label': labels, '.snd-row svg use': icons, '.snd-row input': sliders
  })[selector];
  const localStorage = {
    getItem: key => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, String(value))
  };

  const started = [], requests = [], timers = new Set();
  class AudioContext {
    currentTime = 0;
    async resume() {}
    async suspend() {}
    async decodeAudioData(data) { return data; }
    createGain() { return {connect() {}, disconnect() {}, gain: {setTargetAtTime(value) { this.value = value; }}}; }
    createBufferSource() {
      return {
        connect(node) { this.gain = node.gain; },
        start() { started.push(this); },
        stop() { this.stopped = true; },
        disconnect() {}
      };
    }
  }
  vm.runInNewContext(source, {
    document, window: {AudioContext}, localStorage,
    setTimeout(fn) { timers.add(fn); return fn; },
    clearTimeout(fn) { timers.delete(fn); },
    fetch: async url => {
      requests.push(url);
      if (delay) await delay(url);
      return {ok: true, arrayBuffer: async () => ({url: String(url)})};
    }
  });
  return {
    entry, panel, play, match, timer, started, forest, requests,
    finishFades() { for (const fn of [...timers]) if (timers.delete(fn)) fn(); },
    labels: () => labels.map(label => label.textContent),
    audible: () => started.filter(s => !s.stopped && s.gain.value > 0).map(s => [s.buffer.url, s.gain.value]),
    levels: () => sliders.map(input => Number(input.value)),
    level(i, value) { sliders[i].value = String(value); sliders[i].emit('input'); },
    light(mode) { root.light = mode; document.emit('scene:light'); },
    season(mode) { forest.dataset.season = root.season = mode; document.emit('season:change', {season: mode}); },
    study(status, fromStorage = false) { forest.dataset.state = status; document.emit('study:state', {status, fromStorage}); }
  };
}

test('the shore keeps shared wave and breeze levels and remembers birds and crickets separately', () => {
  const store = new Map([['senli-study-v1', 'preserve']]);
  const f = fixture(store);
  assert.deepEqual(f.levels(), [60, 25, 12]);
  f.level(0, 0);
  f.level(1, 43);
  f.level(2, 8);
  f.light('night');
  assert.deepEqual(f.levels(), [0, 43, 10]);
  f.level(2, 31);
  const reload = fixture(store);
  assert.deepEqual(reload.levels(), [0, 43, 8]);
  reload.light('night');
  assert.deepEqual(reload.levels(), [0, 43, 31]);
  reload.match.checked = false;
  reload.match.emit('change');
  reload.light('day');
  assert.equal(reload.panel.dataset.mix, 'night');
  assert.equal(store.get('senli-study-v1'), 'preserve');
});

test('existing summer preferences carry over without coupling shared sound levels across seasons', () => {
  const store = new Map([['senli-summer-sound', JSON.stringify({
    match: false, timer: false, mix: 'night', levels: {waves: 0, breeze: 36, gulls: 9, crickets: 18}
  })]]);
  const f = fixture(store, 'spring');
  assert.equal(f.match.checked, false);
  assert.equal(f.timer.checked, false);
  assert.equal(f.panel.dataset.mix, 'night');
  f.level(2, 4);
  f.season('summer');
  assert.deepEqual(f.levels(), [0, 36, 18]);
  f.match.checked = true;
  f.match.emit('change');
  assert.deepEqual(f.levels(), [0, 36, 9]);
  f.season('spring');
  f.level(1, 0);
  f.season('autumn');
  assert.deepEqual(f.levels(), [45, 32, 16]);
  f.level(2, 40);
  const reload = fixture(store, 'spring');
  assert.deepEqual(reload.levels(), [52, 0, 15]);
  reload.light('night');
  assert.equal(reload.levels()[2], 4);
  reload.season('autumn');
  reload.light('day');
  assert.equal(reload.levels()[2], 40);
  assert.deepEqual(reload.requests, []);
});

test('manual preview keeps the same wave and wind loops across day and night', async () => {
  const f = fixture();
  f.entry.emit('click');
  assert.equal(f.panel.hidden, false);
  assert.deepEqual(f.requests, []);
  assert.equal(f.started.length, 0);
  f.play.emit('click');
  await flush();
  assert.equal(f.entry.dataset.playing, 'true');
  assert.equal(f.forest.dataset.state, 'idle');
  assert.equal(f.started.length, 3);
  assert.ok(f.started.every(source => source.loop));
  f.light('night');
  await flush();
  // The same wave and wind loops keep running. Only the wildlife mix changes.
  const gains = () => Object.fromEntries(f.started.map(s => [s.buffer.url, s.gain.value]));
  assert.equal(f.started.length, 4);
  assert.deepEqual(gains(), {
    'assets/bay-waves.mp3': .60, 'assets/bay-breeze.mp3': .25,
    'assets/bay-gulls.mp3': 0, 'assets/bay-crickets.mp3': .10
  });
  f.light('day');
  await flush();
  assert.equal(f.started.length, 4);
  assert.equal(gains()['assets/bay-crickets.mp3'], 0);
  assert.equal(gains()['assets/bay-gulls.mp3'], .12);
  f.finishFades();
  assert.deepEqual(f.started.filter(s => s.stopped).map(s => s.buffer.url), ['assets/bay-crickets.mp3']);
});

test('changing season or light during preview leaves exactly the three displayed tracks audible', async () => {
  const f = fixture(new Map(), 'spring');
  assert.deepEqual(f.levels(), [52, 21, 15]);
  f.play.emit('click');
  const scenes = [
    ['spring', 'day', '溪流 鸟鸣 微风', {creek: 52, birds: 21, air: 15}],
    ['spring', 'night', '溪流 蛙鸣 虫鸣', {creek: 52, frogs: 14, crickets: 10}],
    ['summer', 'night', '海浪 海风 虫鸣', {waves: 60, breeze: 25, crickets: 10}],
    ['summer', 'day', '海浪 海风 海鸥', {waves: 60, breeze: 25, gulls: 12}],
    ['autumn', 'day', '落叶 风声 鸟鸣', {leaves: 45, grove: 32, birds: 16}],
    ['autumn', 'night', '落叶 篝火 夜风', {leaves: 45, fire: 36, grove: 32}],
    ['winter', 'night', '炉火 落雪 松涛', {hearth: 56, snow: 30, pines: 12}],
    ['winter', 'day', '飘雪 松涛 微风', {snow: 30, pines: 12, air: 16}]
  ];
  for (const [season, light, labels, levels] of scenes) {
    if (f.forest.dataset.season !== season) f.season(season);
    if (f.panel.dataset.mix !== light) f.light(light);
    await flush();
    assert.deepEqual(f.labels(), labels.split(' '));
    assert.deepEqual(f.levels(), Object.values(levels));
    const expected = Object.entries(levels).map(([name, value]) => {
      const prefix = season === 'summer' || name === 'crickets' ? 'bay' : 'nature';
      return [`assets/${prefix}-${name}.mp3`, value / 100];
    });
    assert.deepEqual(f.audible().sort(), expected.sort(), season + ' ' + light);
    assert.equal(f.entry.dataset.playing, 'true');
    assert.equal(f.forest.dataset.state, 'idle');
  }
  f.finishFades();
  assert.equal(f.started.filter(s => !s.stopped).length, 3);
  assert.equal(f.audible().length, 3);
});

test('a late summer download cannot displace the current season', async () => {
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  const f = fixture(new Map(), 'summer', url => String(url).includes('bay-') ? pending : undefined);
  f.play.emit('click');
  await flush();
  f.season('autumn');
  await flush();
  const autumn = f.audible();
  assert.equal(autumn.length, 3);
  release();
  await flush();
  assert.deepEqual(f.audible(), autumn);
  assert.equal(f.started.length, 3);
});

test('a session started in another tab does not play a second mix', async () => {
  const f = fixture();
  f.study('running', true);
  f.season('spring');
  f.season('summer');
  await flush();
  assert.equal(f.started.length, 0);
  f.study('paused', true);
  f.study('running');
  await flush();
  assert.equal(f.started.length, 3);
  f.study('paused', true);
  assert.equal(f.entry.dataset.playing, 'false');
});

test('a repeated timer render, season or light change cannot undo a manual pause', async () => {
  const f = fixture();
  f.study('running');
  await flush();
  f.play.emit('click');
  const requests = f.requests.length;
  f.study('running');
  f.season('winter');
  f.light('night');
  await flush();
  assert.equal(f.entry.dataset.playing, 'false');
  assert.equal(f.requests.length, requests);
});

test('timer playback and the opt-out apply across seasons', async () => {
  const f = fixture(new Map(), 'winter');
  f.light('night');
  assert.deepEqual(f.levels(), [56, 30, 12]);
  f.level(1, 13);
  f.light('day');
  assert.deepEqual(f.levels(), [13, 12, 16]);
  f.study('running');
  await flush();
  assert.equal(f.entry.dataset.playing, 'true');
  f.study('paused');
  await flush();
  assert.equal(f.entry.dataset.playing, 'false');
  f.timer.checked = false;
  f.timer.emit('change');
  f.season('spring');
  f.study('running');
  f.season('autumn');
  await flush();
  assert.equal(f.entry.dataset.playing, 'false');
});
