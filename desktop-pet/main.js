const { app, BrowserWindow, Menu, Tray, ipcMain, screen, nativeImage, systemPreferences } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');

// 森里桌宠：透明、无边框、总在最前面的桌面宠物窗口。
// 上方预留说话的空间。原来 200×208 窗口中的宠物中心离工作区右边缘 140px。
const WIDTH = 280, HEIGHT = 360;
if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => setVisible(true));
app.on('activate', () => setVisible(true));
let win = null, tray = null, dragOffset = null;

// 设置保存在用户数据目录（~/Library/Application Support/Senli Penguin/settings.json）。
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
const SEASONS = new Set(['spring', 'summer', 'autumn', 'winter']);
let settings = { faceDetection: false, season: 'spring' };
function loadSettings() { try { settings = { ...settings, ...JSON.parse(fs.readFileSync(settingsFile(), 'utf8')) }; } catch { /* 第一次运行用默认设置 */ } }
function saveSettings() { try { fs.writeFileSync(settingsFile(), JSON.stringify(settings, null, 2)); } catch (error) { console.warn('Settings not saved', error.message); } }

function homePosition() {
  const area = screen.getPrimaryDisplay().workArea;
  return { x: area.x + area.width - WIDTH, y: area.y + area.height - HEIGHT };
}

// 显隐只操作透明窗口，不修改学习状态或摄像头设置。
function setVisible(visible) {
  if (!win) return;
  if (visible) {
    if (!win.isVisible() && studyStatus === 'idle' && !win.webContents.isLoadingMainFrame()) {
      win.webContents.send('pet:mode', 'idle');
    }
    win.showInactive();
  } else {
    finishReminder();
    dragOffset = null;
    win.hide();
  }
}

function createWindow() {
  win = new BrowserWindow({
    width: WIDTH, height: HEIGHT, ...homePosition(),
    show: false, transparent: true, frame: false, resizable: false, hasShadow: false,
    skipTaskbar: true, alwaysOnTop: true, focusable: false, fullscreenable: false,
    backgroundColor: '#00000000',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, backgroundThrottling: false },
  });
  // 浮在所有窗口之上，切换桌面（Space）或别的软件全屏时也一直在。
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  // 透明区域点击穿透，只有点到桌宠身上才会响应。
  win.setIgnoreMouseEvents(true, { forward: true });
  // 客户端加载期间已收到的状态，也要交给刚就绪的页面。
  win.webContents.on('did-finish-load', () => {
    win.webContents.send('pet:season', settings.season);
    if (studyStatus !== 'idle') win.webContents.send('pet:study', studyStatus);
  });
  win.webContents.on('render-process-gone', () => finishReminder());
  win.on('closed', () => { win = null; finishReminder(); });
  win.once('ready-to-show', () => win.showInactive());
  win.loadFile('index.html');
}

let cameraTest = null;
function openCameraTest() {
  if (cameraTest) { cameraTest.show(); cameraTest.focus(); return; }
  cameraTest = new BrowserWindow({
    width: 420, height: 520, title: '摄像头测试', resizable: false, alwaysOnTop: true, autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false },
  });
  cameraTest.loadFile('camtest.html');
  cameraTest.on('closed', () => { cameraTest = null; });
}

function showMenu() {
  return Menu.buildFromTemplate([
    { label: win.isVisible() ? '收起桌宠' : '显示桌宠', click: () => setVisible(!win.isVisible()) },
    { label: '休息', click: () => win.webContents.send('pet:mode', 'sit') },
    { label: '原地陪伴', click: () => win.webContents.send('pet:mode', 'study') },
    { type: 'separator' },
    { label: '离开检测（学习时用摄像头）', type: 'checkbox', checked: settings.faceDetection,
      click: item => { settings.faceDetection = item.checked; saveSettings(); win.webContents.send('pet:face-setting', item.checked); } },
    { label: '测试摄像头…', click: openCameraTest },
    { label: '回到右下角', click: () => { const p = homePosition(); win.setPosition(p.x, p.y); setVisible(true); } },
    { label: '开机时自动启动', type: 'checkbox', checked: app.getLoginItemSettings().openAtLogin,
      click: item => app.setLoginItemSettings({ openAtLogin: item.checked }) },
    { type: 'separator' },
    { label: '退出桌宠', role: 'quit' },
  ]);
}

app.whenReady().then(() => {
  loadSettings();
  if (!SEASONS.has(settings.season)) settings.season = 'spring';
  if (process.platform === 'darwin') app.dock.hide();
  createWindow();
  bridge.listen(BRIDGE_PORT, '127.0.0.1');
  const icon = nativeImage.createFromPath(path.join(__dirname, 'assets', 'trayIcon.png'));
  tray = new Tray(icon);
  tray.setToolTip('森里桌宠');
  tray.on('click', () => tray.popUpContextMenu(showMenu()));
  tray.on('right-click', () => tray.popUpContextMenu(showMenu()));
});
app.on('window-all-closed', () => app.quit());
// 只关掉摄像头测试窗口时不退出：桌宠窗口还在。

ipcMain.handle('pet:face-setting', () => settings.faceDetection);
// macOS 第一次使用摄像头时会弹出系统授权窗口；用户拒绝后需要到「系统设置 → 隐私与安全性 → 摄像头」里打开。
ipcMain.handle('pet:camera-access', async () => {
  if (process.platform !== 'darwin') return true;
  const status = systemPreferences.getMediaAccessStatus('camera');
  if (status === 'granted') return true;
  if (status === 'denied' || status === 'restricted') return false;
  return systemPreferences.askForMediaAccess('camera');
});
ipcMain.on('pet:ignore-mouse', (_event, ignore) => win?.setIgnoreMouseEvents(ignore, { forward: true }));
ipcMain.on('pet:menu', () => showMenu().popup({ window: win }));

// 拖动：记住按下时鼠标与窗口左上角的偏移。
ipcMain.on('pet:drag-start', () => {
  const cursor = screen.getCursorScreenPoint(), [x, y] = win.getPosition();
  dragOffset = { dx: cursor.x - x, dy: cursor.y - y };
});
ipcMain.on('pet:drag-move', () => {
  if (!dragOffset) return;
  const cursor = screen.getCursorScreenPoint();
  // 拖到屏幕边缘也保留气泡空间。提醒本身不会移动或调整窗口。
  const area = screen.getDisplayNearestPoint(cursor).workArea;
  const x = Math.max(area.x, Math.min(cursor.x - dragOffset.dx, area.x + area.width - WIDTH));
  const y = Math.max(area.y, Math.min(cursor.y - dragOffset.dy, area.y + area.height - HEIGHT));
  win.setPosition(x, y);
});
ipcMain.on('pet:drag-end', () => { dragOffset = null; });

// 和网站同步学习状态：网站在「开始学习 / 暂停 / 结束」时把状态发到本机 127.0.0.1:47321。
// 只监听本机地址，只接受萌宠监管线上网站（GitHub Pages 和原 ChatGPT Sites 地址）和本机预览页面（任意端口，例如 4173 或 VS Code Live Server 的 5500）的请求。
const BRIDGE_PORT = 47321;
const isAllowedOrigin = origin => origin === 'https://senli-study-companion.ramonecheang.chatgpt.site'
  || origin === 'https://hongwangcheang.github.io'
  || /^http:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/.test(origin);
let studyStatus = 'idle', lastBeat = 0;
let reminder = null;

// 仅在提醒出现时保持一次短请求，按钮结果交回发起提醒的网页。桌宠不维护独立计时器。
function finishReminder(action = 'dismiss') {
  if (!reminder) return;
  const { id, res, timeout } = reminder;
  reminder = null;
  clearTimeout(timeout);
  if (action === 'dismiss' && win && !win.isDestroyed() && !win.webContents.isCrashed()) {
    win.webContents.send('pet:reminder', { id, cancel: true });
  }
  if (!res.destroyed && !res.writableEnded) {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify({ action }));
  }
}

function requestReminder({ id, hour, season, rest, cancel }, origin, res) {
  if (typeof id !== 'string' || !/^[\w.:-]{1,64}$/.test(id)) throw new Error('bad reminder id');
  if (cancel === true) {
    if (reminder?.id === id && reminder.origin === origin) finishReminder();
    res.writeHead(204).end();
    return;
  }
  if (!Number.isInteger(hour) || hour < 1 || hour > 999999 || !SEASONS.has(season) || typeof rest !== 'boolean') {
    throw new Error('bad reminder');
  }
  if (reminder || studyStatus !== 'running' || season !== settings.season || !win?.isVisible()
      || win.webContents.isLoadingMainFrame() || win.webContents.isCrashed()) {
    res.writeHead(409).end();
    return;
  }
  reminder = { id, origin, rest, res, timeout: setTimeout(finishReminder, 30000) };
  res.once('close', () => { if (reminder?.res === res) finishReminder(); });
  win.webContents.send('pet:reminder', { id, hour, season, rest });
}

ipcMain.on('pet:reminder-action', (event, id, action) => {
  if (event.sender !== win?.webContents || !reminder || reminder.id !== id) return;
  const allowed = reminder.rest ? ['rest', 'later', 'dismiss'] : ['tap', 'dismiss'];
  if (allowed.includes(action)) finishReminder(action);
});

function setSeason(season) {
  // 换季和计时独立。单独换季不重触发学习提示或摄像头。
  if (season !== settings.season) {
    finishReminder();
    settings.season = season;
    saveSettings();
    if (win && !win.webContents.isLoadingMainFrame()) win.webContents.send('pet:season', season);
  }
}

function setStudyStatus(status, season = settings.season) {
  lastBeat = Date.now();
  setSeason(season);
  if (status === studyStatus) return;
  if (status !== 'running') finishReminder();
  const ready = win && !win.webContents.isLoadingMainFrame();
  studyStatus = status;
  if (ready) win.webContents.send('pet:study', status);
}

function replyState(res) {
  const state = { app: 'senli-desktop-pet', status: studyStatus, season: settings.season, visible: win.isVisible(), reminders: true };
  res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify(state));
}

const bridge = http.createServer((req, res) => {
  const origin = req.headers.origin;
  if (origin && isAllowedOrigin(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Methods', 'POST, GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Access-Control-Allow-Private-Network', 'true');
    res.setHeader('Vary', 'Origin');
  } else if (origin) { res.writeHead(403).end(); return; }
  if (req.method === 'OPTIONS') { res.writeHead(204).end(); return; }
  if (req.method === 'GET' && req.url === '/hello') {
    replyState(res);
    return;
  }
  if (req.method === 'POST' && ['/study', '/visibility', '/reminder'].includes(req.url)) {
    if (req.url === '/reminder' && !origin) { res.writeHead(403).end(); return; }
    let body = '';
    req.on('data', chunk => { body += chunk; if (body.length > 256) req.destroy(); });
    req.on('end', () => {
      try {
        const data = JSON.parse(body || '{}');
        if (req.url === '/reminder') { requestReminder(data, origin, res); return; }
        const { status, season, visible } = data;
        if (req.url === '/visibility') {
          if (typeof visible !== 'boolean' || !SEASONS.has(season)) throw new Error('bad visibility');
          setSeason(season);
          setVisible(visible);
          replyState(res);
          return;
        }
        if (!['idle', 'running', 'paused'].includes(status)) throw new Error('bad status');
        if (season !== undefined && !SEASONS.has(season)) throw new Error('bad season');
        setStudyStatus(status, season);
        res.writeHead(204).end();
      } catch { res.writeHead(400).end(); }
    });
    return;
  }
  res.writeHead(404).end();
}).on('error', error => console.warn('Study bridge unavailable', error.message));

// 网站学习时每 30 秒报一次平安；网页被关掉、超过 90 秒没消息，就当作学习结束，桌宠休息。
setInterval(() => { if (studyStatus !== 'idle' && Date.now() - lastBeat > 90000) setStudyStatus('idle'); }, 15000);
