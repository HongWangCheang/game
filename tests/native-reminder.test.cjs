const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const dir = path.join(__dirname, '../desktop-pet');
const source = fs.readFileSync(path.join(dir, 'main.js'), 'utf8');
const site = 'http://127.0.0.1:5500';
const detail = { id: 's-12:3', hour: 3, rest: true, season: 'spring' };

// Run the real bridge handlers without opening Electron, listening on a port or accessing settings.
async function boot() {
  let serve, win;
  const sent = [], timers = new Map();
  const ipcMain = Object.assign(new EventEmitter(), { handle() {} });
  class BrowserWindow extends EventEmitter {
    constructor() {
      super();
      win = this;
      this.webContents = Object.assign(new EventEmitter(), {
        isCrashed: () => false, isLoadingMainFrame: () => false,
        send: (event, data) => sent.push({ event, data }),
      });
    }
    isDestroyed() { return false; }
    isVisible() { return this.visible; }
    showInactive() { this.visible = true; }
    hide() { this.visible = false; }
    setAlwaysOnTop() {}
    setVisibleOnAllWorkspaces() {}
    setIgnoreMouseEvents() {}
    loadFile() {}
    setPosition() { assert.fail('a reminder must not move the pet'); }
  }
  const modules = {
    electron: {
      app: Object.assign(new EventEmitter(), {
        requestSingleInstanceLock: () => true, whenReady: () => Promise.resolve(), getPath: () => '',
      }),
      BrowserWindow, ipcMain, nativeImage: { createFromPath() {} },
      Tray: class extends EventEmitter { setToolTip() {} },
      screen: { getPrimaryDisplay: () => ({ workArea: { x: 0, y: 0, width: 1680, height: 900 } }) },
    },
    'node:fs': { readFileSync: () => '{}', writeFileSync() {} },
    'node:http': { createServer(fn) { serve = fn; return Object.assign(new EventEmitter(), { listen() {} }); } },
    'node:path': path,
  };
  vm.runInNewContext(source, {
    __dirname: dir, process: { platform: 'test' }, require: id => modules[id], setInterval() {},
    setTimeout(fn, delay) { timers.set(fn, delay); return fn; }, clearTimeout(fn) { timers.delete(fn); },
  });
  await Promise.resolve();
  win.emit('ready-to-show');

  function request(url, body, origin = site) {
    const req = Object.assign(new EventEmitter(), { url, method: body ? 'POST' : 'GET', headers: { origin } });
    const res = Object.assign(new EventEmitter(), {
      setHeader() {},
      writeHead(status) { this.status = status; return this; },
      end(text) {
        assert.ok(!this.writableEnded, 'reply exactly once');
        this.writableEnded = true;
        this.body = text ? JSON.parse(text) : null;
        this.emit('close');
      },
    });
    serve(req, res);
    if (body) { req.emit('data', JSON.stringify(body)); req.emit('end'); }
    return res;
  }
  return {
    request, timers, sent,
    click(action, id = detail.id, sender = win.webContents) {
      ipcMain.emit('pet:reminder-action', { sender }, id, action);
    },
  };
}

test('reminders accept the matching pet button only and leave timer control with the website', async () => {
  const { request, click, timers, sent } = await boot();
  assert.equal(request('/hello').body.reminders, true);
  assert.equal(request('/reminder', detail).status, 409);
  assert.equal(request('/study', { status: 'running' }).status, 204); // legacy website, no season
  for (const action of ['tap', 'rest', 'later', 'dismiss']) {
    const rest = action !== 'tap';
    const pending = request('/reminder', { ...detail, hour: rest ? 3 : 1, rest });
    assert.equal(sent.at(-1).event, 'pet:reminder');
    assert.equal(sent.at(-1).data.id, detail.id);
    assert.equal(request('/reminder', detail).status, 409);
    click(rest ? 'tap' : 'rest');
    click(action, 'wrong-id');
    click(action, detail.id, {});
    assert.equal(pending.status, undefined);
    click(action);
    assert.equal(pending.status, 200);
    assert.deepEqual(pending.body, { action });
    assert.equal(timers.size, 0);
    assert.equal(request('/hello').body.status, 'running');
  }
});

test('native reminder rejects unknown origins, bad payloads and mismatched seasons', async () => {
  const { request, timers } = await boot();
  request('/study', { status: 'running' });
  for (const origin of [null, 'https://other.invalid']) {
    assert.equal(request('/reminder', detail, origin).status, 403);
  }
  for (const bad of [{ hour: 0 }, { hour: 1.5 }, { season: 'other' }, { rest: 'true' }, { id: '' }]) {
    assert.equal(request('/reminder', { ...detail, ...bad }).status, 400);
  }
  assert.equal(request('/reminder', { ...detail, season: 'summer' }).status, 409);
  assert.equal(timers.size, 0);
});

test('cancel, hide, pause, season change, timeout and disconnect clear pending native reminders', async () => {
  const { request, timers, sent } = await boot();
  for (const reason of ['cancel', 'hide', 'pause', 'season', 'timeout', 'disconnect']) {
    request('/visibility', { season: 'spring', visible: true });
    request('/study', { status: 'running', season: 'spring' });
    const pending = request('/reminder', detail);
    assert.equal(timers.size, 1);
    const before = sent.length;
    if (reason === 'cancel') {
      request('/reminder', { cancel: true, id: 'other' });
      request('/reminder', { cancel: true, id: detail.id }, 'http://localhost:4173');
      assert.equal(pending.status, undefined);
      request('/reminder', { cancel: true, id: detail.id });
    } else if (reason === 'hide') {
      request('/visibility', { season: 'spring', visible: false });
      assert.equal(request('/reminder', detail).status, 409);
    } else if (reason === 'pause') request('/study', { status: 'paused' });
    else if (reason === 'season') request('/study', { status: 'running', season: 'winter' });
    else if (reason === 'timeout') {
      const [[expire, delay]] = timers;
      assert.equal(delay, 30000);
      expire();
    } else {
      pending.destroyed = true;
      pending.emit('close');
    }
    assert.equal(timers.size, 0);
    assert.ok(sent.slice(before).some(({ event, data }) => event === 'pet:reminder' && data.cancel));
    if (reason === 'disconnect') assert.equal(pending.status, undefined);
    else assert.deepEqual(pending.body, { action: 'dismiss' });
  }
});
