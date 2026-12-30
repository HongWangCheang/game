const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../desktop-pet/renderer.js'), 'utf8');
const seasons = ['spring', 'summer', 'autumn', 'winter'];
for (const [index, season] of seasons.entries()) {
  test(season + ' animates in place and keeps its orientation and hit map', async () => {
    let study, choose, tick, now = 0, clip;
    const ignored = [], events = {}, classes = new Set(), frames = new Set();
    // Only the left half is opaque. The displayed canvas is half its pixel size.
    const ctx = { getImageData: x => ({ data: [0, 0, 0, x < 96 ? 255 : 0] }) };
    const canvas = {
      dataset: {}, width: 192, height: 192, addEventListener() {},
      getContext: () => ctx, getBoundingClientRect: () => ({ left: 10, top: 20, width: 96, height: 96 }),
      classList: {
        add: key => classes.add(key), remove: key => classes.delete(key),
        toggle: (key, on) => on ? classes.add(key) : classes.delete(key),
        contains: key => classes.has(key),
      },
    };
    const player = {
      setSeason: s => { canvas.dataset.season = s; },
      draw(c, frame) { clip = c; frames.add(frame); },
    };
    const noMove = () => assert.fail('only a manual drag may move the pet');
    const window = {
      addEventListener: (name, fn) => { events[name] = fn; },
      SenliPet: { create: () => player, names: {} },
      pet: {
        onStudy: fn => { study = fn; }, onSeason: fn => { choose = fn; }, onMode() {},
        walk: noMove, dragMove: noMove, ignoreMouse: flag => ignored.push(flag),
      },
    };
    vm.runInNewContext(source, {
      window, document: { getElementById: () => canvas }, requestAnimationFrame: fn => { tick = fn; },
      setTimeout() {}, clearTimeout() {},
    });
    async function animate(expected, count = 24, step = 50) {
      frames.clear();
      for (let i = 0; i < count; i++) {
        await tick(now += step);
        assert.equal(classes.has('facing-left'), false, 'must not mirror the artwork');
      }
      assert.equal(clip, expected);
      assert.ok(frames.size > 1, 'sprite frames must keep advancing');
    }
    function checkHits() {
      ignored.length = 0;
      events.mousemove({ clientX: 34, clientY: 68 });
      events.mousemove({ clientX: 82, clientY: 68 });
      assert.deepEqual(ignored, [false, true]);
    }
    choose(season);
    await animate(season === 'winter' ? 'sit' : 'walk');
    study('running');
    await animate('walk');
    checkHits();
    study('paused');
    await animate('sit');
    study('running');
    await animate('walk', 240, 1000 / 120);
    const next = seasons[(index + 1) % seasons.length];
    choose(next);
    await animate('walk');
    assert.equal(canvas.dataset.season, next);
    events['face:presence']({ detail: { present: false } });
    await animate('angry');
    events['face:presence']({ detail: { present: true } });
    await animate('walk');
    checkHits();
    study('idle');
    await animate('sit');
  });
}
