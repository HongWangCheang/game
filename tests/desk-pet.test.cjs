const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const { EventEmitter } = require('node:events');

const source = script => fs.readFileSync(path.join(__dirname, '../dist', script), 'utf8');
const names = { spring: '小猪', summer: '小海豹', autumn: '小狐狸', winter: '小企鹅' };
const flush = () => new Promise(resolve => setImmediate(resolve));

class Element extends EventEmitter {
  dataset = {};
  style = { setProperty(name, value) { this[name] = value; } };
  setPointerCapture() {}
  classList = { add() {}, remove() {} };
  addEventListener(type, fn) { this.on(type, fn); }
  dispatchEvent(event) { this.emit(event.type, event); }
  click() { this.emit('click'); }
  setAttribute(name, value) { this[name] = String(value); }
  getAttribute(name) { return this[name]; }
  append(node) { node.parentNode = this; }
  getBoundingClientRect() { return { left: 820, top: 540, width: 192, height: 192 }; }
}

// Run the real season picker and pet controller. No browser windows, images or network.
async function boot({ saved, pip = true, native = false } = {}) {
  const elements = new Map(), windows = [], posts = [], visibility = [];
  // Legacy clients only advertise their name. Newer clients expose visibility separately.
  const client = { app: 'senli-desktop-pet', ...native };
  const get = id => {
    if (!elements.has(id)) elements.set(id, new Element());
    return elements.get(id);
  };
  const button = get('desk-pet-summon'), pet = get('desk-pet');
  button.hidden = pet.hidden = true;
  pet.querySelector = get;
  const seasons = Object.keys(names).map(choice => Object.assign(get(choice), { dataset: { choice } }));
  const document = Object.assign(new Element(), {
    body: new Element(), documentElement: new Element(), getElementById: get,
    querySelector: get, querySelectorAll: () => seasons,
  });
  document.body.append(pet);
  const player = {
    async setSeason(season) { this.season = season; },
    draw(clip) { this.clip = clip; },
  };
  let now = 0, nextFrame;
  const window = Object.assign(new Element(), {
    document, URL, console, location: new URL('http://127.0.0.1:4173/'),
    open() { windows.push('popup'); },
    CustomEvent: class { constructor(type, { detail }) { Object.assign(this, { type, detail }); } },
    localStorage: { getItem: key => key === 'senli-season' ? saved : null, setItem() {} },
    SenliPet: { names, create: () => player },
    matchMedia: () => ({ matches: false }),
    setTimeout() {}, clearTimeout() {}, setInterval() {}, clearInterval() {},
    requestAnimationFrame(fn) { nextFrame = fn; return 1; },
    cancelAnimationFrame() { nextFrame = null; },
    async fetch(url, opts = {}) {
      if (!native) throw new Error('Desktop companion offline');
      if (url === 'http://127.0.0.1:47321/study' && opts.method === 'POST') {
        const request = JSON.parse(opts.body);
        posts.push(request);
        Object.assign(client, request);
      }
      if (url === 'http://127.0.0.1:47321/visibility' && opts.method === 'POST') {
        const request = JSON.parse(opts.body);
        visibility.push(request);
        Object.assign(client, request);
      }
      return { ok: true, json: async () => ({ ...client }) };
    },
  });
  window.window = window;
  if (pip) window.documentPictureInPicture = {
    async requestWindow() { windows.push('PiP'); throw new Error('Unexpected PiP'); },
  };
  vm.createContext(window);
  for (const script of ['season-switch.js', 'desk-pet.js']) {
    vm.runInContext(source(script), window, { filename: script });
  }
  await flush();
  return {
    button, pet, windows, player, posts, visibility, body: document.body,
    disconnect() { native = false; },
    async reconnect(visible) {
      native = true;
      client.visible = visible;
      window.emit('focus');
      await flush();
    },
    async summon() { button.click(); await flush(); },
    async choose(season) { get(season).click(); await flush(); },
    async study(status) {
      if (status === 'running') get('toggle').click();
      get('forest').dataset.state = status;
      document.emit('study:state', { detail: { status } });
      await flush();
    },
    presence(present) { document.emit('face:presence', { detail: { present } }); },
    advance() { for (let i = 0; i < 20; i++) nextFrame?.(now += 50); },
  };
}

test('paw shows each seasonal pet in the same page even when PiP is available', async () => {
  const app = await boot();
  assert.equal(app.button.hidden, false);
  await app.summon();
  assert.equal(app.player.season, 'summer');
  for (const season of ['spring', 'autumn', 'winter', 'summer']) {
    await app.choose(season);
    assert.equal(app.player.season, season);
    assert.ok(app.button.getAttribute('aria-label').includes(names[season]));
    assert.equal(app.button.getAttribute('aria-pressed'), 'true');
    assert.equal(app.pet.parentNode, app.body);
    assert.equal(app.pet.hidden, false);
  }
  await app.summon();
  assert.equal(app.pet.hidden, true);
  assert.equal(app.button.getAttribute('aria-pressed'), 'false');
  assert.deepEqual(app.windows, []);
});

test('only dragging changes the inline position, even across hiding, study and season changes', async () => {
  const app = await boot();
  await app.summon();
  const canvas = app.pet.querySelector('canvas');
  const pointer = (type, x, y) => canvas.emit(type, { pointerId: 1, button: 0, clientX: x, clientY: y });
  const position = () => [app.pet.style['--pet-x'], app.pet.style['--pet-y']];
  pointer('pointerdown', 900, 600);
  pointer('pointermove', 901, 601);
  assert.deepEqual(position(), [undefined, undefined]);
  pointer('pointermove', 600, 400);
  pointer('pointerup', 600, 400);
  pointer('pointermove', 650, 400);
  assert.deepEqual(position(), ['520px', '340px']);
  await app.summon();
  await app.summon();
  await app.study('running');
  for (const season of Object.keys(names)) {
    await app.choose(season);
    app.advance();
    assert.deepEqual(position(), ['520px', '340px']);
  }
  await app.study('paused');
  await app.study('running');
  app.advance();
  assert.deepEqual(position(), ['520px', '340px']);
  assert.deepEqual(app.windows, []);
});

test('auto-open uses saved season and keeps the right pose on absence, pause and resume', async () => {
  const app = await boot({ saved: 'autumn' });
  await app.study('running');
  assert.equal(app.pet.hidden, false);
  assert.equal(app.player.season, 'autumn');
  assert.equal(app.player.clip, 'walk');
  app.presence(false); app.advance();
  await app.choose('spring');
  assert.equal(app.player.season, 'spring');
  assert.equal(app.player.clip, 'angry');
  app.presence(true); app.advance();
  assert.equal(app.player.clip, 'walk');
  await app.study('paused'); app.advance();
  await app.choose('winter');
  assert.equal(app.player.season, 'winter');
  assert.equal(app.player.clip, 'sit');
  await app.study('running'); app.advance();
  assert.equal(app.player.clip, 'walk');
  await app.study('idle');
  assert.equal(app.pet.hidden, true);
  assert.deepEqual(app.windows, []);
});

test('native companion gets season-only changes without a duplicate browser window', async () => {
  const app = await boot({ saved: 'winter', native: true });
  await app.study('running');
  assert.deepEqual(app.posts.at(-1), { status: 'running', season: 'winter' });
  await app.choose('summer');
  assert.deepEqual(app.posts.at(-1), { status: 'running', season: 'summer' });
  await app.study('paused');
  await app.choose('autumn');
  assert.deepEqual(app.posts.at(-1), { status: 'paused', season: 'autumn' });
  await app.study('idle');
  assert.deepEqual(app.posts.at(-1), { status: 'idle', season: 'autumn' });
  assert.equal(app.windows.length, 0);
});

for (const pip of [true, false]) {
  test('paw controls the frameless pet without starting study (PiP ' + (pip ? 'available' : 'unsupported') + ')', async () => {
    const app = await boot({ saved: 'spring', pip, native: { status: 'idle', season: 'spring', visible: false } });
    const pressed = () => app.button.getAttribute('aria-pressed');
    assert.equal(app.button.hidden, false);
    assert.equal(pressed(), 'false');
    await app.summon();
    assert.equal(pressed(), 'true');
    assert.equal(app.pet.hidden, true);
    await app.choose('autumn');
    assert.equal(pressed(), 'true');
    assert.deepEqual(app.posts.at(-1), { status: 'idle', season: 'autumn' });
    await app.summon();
    assert.equal(pressed(), 'false');
    await app.choose('summer');
    assert.equal(pressed(), 'false');
    assert.deepEqual(app.visibility, [
      { visible: true, season: 'spring' },
      { visible: false, season: 'autumn' },
    ]);
    await app.summon();
    assert.equal(pressed(), 'true');
    assert.deepEqual(app.visibility.at(-1), { visible: true, season: 'summer' });
    assert.ok(app.posts.every(post => post.status === 'idle'));
    assert.equal(app.windows.length, 0);
  });
}

test('paw reflects a pet already visible when the page loads', async () => {
  const app = await boot({ saved: 'spring', native: { status: 'idle', season: 'spring', visible: true } });
  assert.equal(app.button.getAttribute('aria-pressed'), 'true');
  await app.summon();
  assert.deepEqual(app.visibility, [{ visible: false, season: 'spring' }]);
  assert.equal(app.button.getAttribute('aria-pressed'), 'false');
  assert.equal(app.windows.length, 0);
});

test('manual summon uses the page when a legacy companion only supports study sync', async () => {
  const app = await boot({ native: true });
  await app.summon();
  assert.equal(app.pet.hidden, false);
  assert.deepEqual(app.windows, []);
  assert.equal(app.visibility.length, 0);
});

test('browsers without PiP can still show and hide an inline companion', async () => {
  const app = await boot({ pip: false });
  assert.equal(app.button.hidden, false);
  await app.summon();
  assert.equal(app.pet.hidden, false);
  await app.summon();
  assert.equal(app.pet.hidden, true);
  await app.study('running'); await app.choose('spring'); await app.study('idle');
  assert.deepEqual(app.windows, []);
});

test('desktop disconnect during summon falls back in-page until the native pet returns', async () => {
  const app = await boot({ saved: 'autumn', native: { status: 'idle', season: 'autumn', visible: false } });
  app.disconnect();
  await app.summon();
  assert.equal(app.pet.hidden, false);
  assert.equal(app.player.season, 'autumn');
  assert.equal(app.button.getAttribute('aria-pressed'), 'true');
  await app.reconnect(true);
  assert.equal(app.pet.hidden, true);
  assert.equal(app.button.getAttribute('aria-pressed'), 'true');
  await app.summon();
  assert.deepEqual(app.visibility.at(-1), { visible: false, season: 'autumn' });
  assert.deepEqual(app.windows, []);
});

test('starting study shows the hidden native companion without an inline copy', async () => {
  const app = await boot({ saved: 'summer', native: { status: 'idle', season: 'summer', visible: false } });
  await app.study('running');
  assert.deepEqual(app.visibility, [{ visible: true, season: 'summer' }]);
  assert.equal(app.button.getAttribute('aria-pressed'), 'true');
  assert.equal(app.pet.hidden, true);
  await app.study('paused');
  await app.study('running');
  assert.equal(app.visibility.length, 1);
  assert.deepEqual(app.windows, []);
});

test('a late sprite request cannot replace the pet selected more recently', async () => {
  const pending = new Map(), window = {};
  class Image {
    naturalWidth = 2304;
    set src(url) { this.file = new URL(url).pathname; pending.set(this.file, this); }
  }
  const document = { currentScript: { src: 'http://localhost/dist/pet-frames.js' } };
  vm.runInNewContext(source('pet-frames.js'), { window, document, URL, Image });
  let painted;
  const canvas = new Element();
  canvas.getContext = () => ({ clearRect() {}, drawImage(image) { painted = image.file; } });
  const pet = window.SenliPet.create(canvas);
  const old = pet.setSeason('autumn'), latest = pet.setSeason('spring');
  pending.get('/dist/assets/pets/spring.webp').onload();
  await latest;
  pending.get('/dist/assets/pets/autumn.webp').onload();
  await old;
  assert.equal(painted, '/dist/assets/pets/spring.webp');
});
