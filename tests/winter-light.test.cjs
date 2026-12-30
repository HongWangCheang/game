const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../dist/winter.js'), 'utf8');

function video(clip, readyState = 4) {
  const sources = ['webm', 'mp4'].map(ext => ({src: 'assets/penguin-' + clip + '.' + ext}));
  return Object.assign(new EventTarget(), {
    dataset: {clip}, currentTime: 0, playbackRate: 1, paused: true, readyState,
    loop: clip === 'walk' || clip === 'sit-idle',
    classList: {toggle(key, value) { this[key] = value; }, remove(key) { delete this[key]; }},
    querySelectorAll: () => sources,
    cloneNode: () => video(clip, 0),
    load() {},
    async play() { this.paused = false; },
    pause() { this.paused = true; },
    finish() { this.pause(); this.dispatchEvent(new Event('ended')); }
  });
}

function fixture() {
  const forest = {dataset: {season: 'winter', state: 'running'}};
  const root = {dataset: {light: 'day'}};
  const clips = ['walk', 'sit-down', 'sit-idle', 'stand-up'].map(name => video(name));
  const mount = {querySelectorAll: () => clips.slice(), append: clip => clips.push(clip)};
  const document = Object.assign(new EventTarget(), {
    documentElement: root, hidden: false,
    getElementById: id => id === 'forest' ? forest : mount
  });
  const timers = new Set();
  vm.runInNewContext(source, {
    document, window: {matchMedia: () => new EventTarget()},
    setTimeout(fn) { timers.add(fn); return fn; }, clearTimeout: fn => timers.delete(fn)
  });
  const fire = (type, detail) => document.dispatchEvent(Object.assign(new Event(type), {detail}));
  return {
    cue(kind) { fire('companion:cue', {season: 'winter', kind}); },
    beat() { for (const fn of [...timers]) { timers.delete(fn); fn(); } },
    light(mode) { root.dataset.light = mode; fire('scene:light'); },
    leave() { forest.dataset.season = 'spring'; fire('season:change'); },
    ready() {
      for (const clip of clips.filter(c => !c.readyState)) {
        clip.readyState = 4;
        clip.dispatchEvent(new Event('canplay'));
      }
    },
    async playing(name, mode) {
      await new Promise(setImmediate); // Wait for video.play() and the visibility swap.
      const active = clips.filter(c => !c.paused);
      assert.equal(active.length, name ? 1 : 0);
      if (!name) return;
      const [clip] = active;
      for (const other of clips) assert.equal(!!other.classList.current, other === clip);
      assert.equal(clip.dataset.clip, name);
      for (const source of clip.querySelectorAll('source')) {
        assert.equal(source.src.includes('penguin-night-'), mode === 'night');
      }
      return clip;
    }
  };
}

test('switching light mid-step retains playback position and tap speed in both directions', async () => {
  const f = fixture();
  const day = await f.playing('walk', 'day');
  day.currentTime = .32;
  f.cue('tap');
  f.light('night');
  await f.playing('walk', 'day');
  day.currentTime = .42; // The original video continued during download.
  f.ready();
  const night = await f.playing('walk', 'night');
  assert.equal(night.currentTime, .42);
  assert.equal(night.playbackRate, 1.45);
  night.currentTime = .68;
  f.light('day');
  const back = await f.playing('walk', 'day');
  assert.equal(back.currentTime, .68);
  assert.equal(back.playbackRate, 1.45);
  f.beat();
  assert.equal(back.playbackRate, 1);
});

test('light changes preserve the pending rest cue, seated loop and return to walking', async () => {
  const f = fixture();
  f.cue('rest');
  f.light('night');
  f.ready();
  await f.playing('walk', 'night');
  f.beat();
  f.light('day');
  (await f.playing('sit-down', 'night')).finish();
  const seated = await f.playing('sit-idle', 'day');
  seated.currentTime = .13;
  f.light('night');
  assert.equal((await f.playing('sit-idle', 'night')).currentTime, .13);
  f.cue('clear');
  f.light('day');
  (await f.playing('stand-up', 'night')).finish();
  await f.playing('walk', 'day');
});

test('late media events cannot reverse a toggle or restart winter after leaving', async () => {
  const f = fixture();
  f.light('night');
  f.light('day');
  f.ready();
  await f.playing('walk', 'day');
  const other = fixture();
  other.light('night');
  other.leave();
  other.ready();
  await other.playing(null);
});
