const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../dist/seal-progress.js'), 'utf8');
const bond = 'senli-seal-bond-v1', study = 'senli-study-v1', minute = 60000;

function fixture(options = {}) {
  const store = new Map(), writes = [];
  let now = options.now ?? new Date(2026, 5, 1, 10).getTime();
  function open(season = 'summer', state = 'idle') {
    const dataset = {season, state}, events = {};
    let wake, stats;
    const listen = (event, fn) => { events[event] = fn; };
    const env = {
      Date: class extends Date { static now() { return now; } },
      localStorage: {
        getItem(name) { if (options.blocked) throw Error(); return store.get(name) ?? null; },
        setItem(name, value) {
          if (options.blocked) throw Error();
          assert.equal(name, bond);
          writes.push(value);
          store.set(name, value);
        },
      },
      window: {addEventListener: listen},
      document: {addEventListener: listen, getElementById: () => ({dataset})},
      clearTimeout() { wake = null; },
      setTimeout(fn) { wake = fn; },
      notify(data) { stats = {...data}; }
    };
    vm.runInNewContext(source.replace('export function', 'function') + '\ntrackSealProgress(notify);', env);
    return {
      get stats() { return stats; },
      tick() { wake?.(); },
      season(s) { dataset.season = s; events['season:change'](); },
      study(s, data) {
        dataset.state = s;
        const fromStorage = data === undefined;
        if (!fromStorage) store.set(study, JSON.stringify(data));
        events['study:state']({detail: {status: s, fromStorage}});
      },
      refresh() { events.storage({key: bond}); },
    };
  }
  return {open, store, writes, get now() { return now; }, add(ms) { now += ms; }};
}

test('seal rewards summer focus only, carrying partial minutes over pauses and season changes', () => {
  const f = fixture();
  const p = f.open('spring');
  const start = f.now;
  p.study('running', {startedAt: start});
  f.add(50 * minute);
  assert.equal(f.writes.length, 0);
  p.season('summer');
  f.add(12.5 * minute);
  p.season('autumn');
  f.add(35 * minute);
  p.study('paused', {segments: [{start, end: f.now}]});
  p.season('summer');
  f.add(90 * minute);
  assert.deepEqual(p.stats, {minutes: 12, days: 1, points: 0, level: 1});
  p.study('running', {startedAt: f.now});
  f.add(12.5 * minute);
  p.tick();
  assert.equal(p.stats.points, 5);
  p.study('idle', {records: []});
  assert.deepEqual(f.open().stats, {minutes: 25, days: 1, points: 5, level: 1});
});

test('first activation does not claim older study and two tabs cannot double credit a running interval', () => {
  const f = fixture();
  const start = f.now - 100 * minute;
  f.store.set(study, JSON.stringify({startedAt: start}));
  const p = f.open('summer', 'running');
  assert.equal(p.stats.minutes, 0);
  f.add(15 * minute);
  const q = f.open('summer', 'running');
  assert.equal(q.stats.minutes, 15);
  f.add(11 * minute);
  const end = f.now - minute;
  q.study('idle', {records: [{segments: [{start, end}]}]});
  p.study('idle');
  p.refresh();
  assert.equal(f.writes.length, 2);
  assert.equal(p.stats.minutes, 25);
  assert.equal(q.stats.minutes, 25);
});

test('pomodoro credit stops at the remaining deadline, even after a delayed finish across midnight', () => {
  const f = fixture({now: new Date(2026, 5, 1, 23, 50).getTime()});
  const p = f.open();
  p.study('running', {startedAt: f.now, elapsed: 5 * minute, mode: 'pomodoro', pomodoroMinutes: 30});
  f.add(50 * minute);
  p.tick();
  assert.deepEqual(p.stats, {minutes: 25, days: 2, level: 1, points: 5});
  p.study('idle', {records: []});
  assert.deepEqual(f.open().stats, p.stats);
});

test('seal badge shows 80/100 at level three after 1400 minutes, then rolls over after four blocks', () => {
  const f = fixture();
  f.store.set(bond, JSON.stringify({ms: 1400 * minute, days: ['2026-06-01']}));
  const p = f.open();
  assert.deepEqual(p.stats, {minutes: 1400, days: 1, level: 3, points: 80});
  p.study('running', {startedAt: f.now});
  f.add(100 * minute);
  p.tick();
  assert.deepEqual(p.stats, {minutes: 1500, days: 1, level: 4, points: 0});
});

test('blocked storage keeps page-local progress without counting time paused', () => {
  const f = fixture({blocked: true});
  const p = f.open();
  p.study('running', {});
  f.add(25 * minute);
  p.study('paused', {});
  f.add(25 * minute);
  p.study('running', {});
  f.add(25 * minute);
  p.study('idle', {});
  assert.equal(p.stats.points, 10);
});

test('an autumn tab cannot stop a different tab’s summer clock, but an external pause settles it once', () => {
  const f = fixture();
  const p = f.open(), q = f.open();
  q.season('autumn');
  const start = f.now;
  p.study('running', {startedAt: start});
  q.study('running');
  q.refresh();
  f.add(5 * minute);
  q.study('running', {startedAt: start}); // foreground render
  q.season('winter');
  assert.equal(f.writes.length, 1);
  f.add(20 * minute);
  f.store.set(study, JSON.stringify({segments: [{start, end: f.now}]}));
  p.study('paused');
  q.study('paused');
  assert.equal(f.writes.length, 2);
  assert.equal(p.stats.minutes, 25);
  assert.equal(q.stats.minutes, 25);
});
