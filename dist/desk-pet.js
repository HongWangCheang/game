// 优先使用 Mac 透明桌宠。未连接时直接在当前网页绘制，不创建浏览器窗口。
(() => {
  const FPS = 24, SIT_DOWN_END = 11, ANGRY_LOOP_START = 11;
  const forest = document.getElementById('forest');
  const pet = document.getElementById('desk-pet');
  const canvas = pet.querySelector('canvas');
  const bubble = pet.querySelector('.desk-pet-bubble');
  const summon = document.getElementById('desk-pet-summon');
  const { names, create } = window.SenliPet;
  const player = create(canvas);
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let season = forest.dataset.season, status = forest.dataset.state || 'idle';
  // null 表示没有可控制显隐的客户端，false 表示原生窗口已收起。
  let nativeVisible = null, switching = false;
  let away = false, bubbleTimer = 0, drag = null;
  let clip, frame, queue, elapsed = 0, last = 0, raf = 0, gesture = null;
  let nativeReminders = false;
  function notifySurface() { document.dispatchEvent(new CustomEvent('companion:surface', { detail: {} })); }

  // 每个动作依次记录名称、起止帧和是否循环。
  function play(steps) {
    queue = steps;
    [clip, frame] = queue[0];
    elapsed = 0;
    player.draw(clip, frame);
  }

  function tick(now) {
    raf = requestAnimationFrame(tick);
    elapsed += Math.min((now - (last || now)) / 1000, .1);
    last = now;
    if (elapsed < 1 / FPS) return;
    elapsed %= 1 / FPS;
    if (gesture) {
      const seconds = (now - gesture.at) / 1000;
      if (gesture.kind === 'rest' || seconds < 2.4) {
        player.drawCue(gesture.kind, seconds);
        return;
      }
      gesture = null;
    }
    const [, start, end, loop] = queue[0];
    if (frame !== end) frame += Math.sign(end - start);
    else if (loop) frame = start;
    else if (queue.length > 1) { queue.shift(); [clip, frame] = queue[0]; }
    player.draw(clip, frame);
  }

  function applyPose(previous) {
    if (gesture?.kind === 'rest' && status === 'paused' && performance.now() - gesture.at >= 1000) previous = 'paused';
    gesture = null;
    if (away && status === 'running') {
      play(reduced ? [['angry', ANGRY_LOOP_START, 47, true]]
        : [['angry', 0, 47, false], ['angry', ANGRY_LOOP_START, 47, true]]);
    } else if (status === 'running' || (status === 'idle' && season !== 'winter')) {
      const wake = [];
      if (!reduced && previous === 'paused') wake.push(['sit', SIT_DOWN_END, 0, false]);
      if (!reduced && previous === 'away') wake.push(['angry', Math.min(frame, ANGRY_LOOP_START), 0, false]);
      play([...wake, ['walk', 0, 27, true]]);
    } else {
      play(previous === 'running' && !reduced
        ? [['sit', 0, SIT_DOWN_END, false], ['sit', SIT_DOWN_END, 59, true]]
        : [['sit', SIT_DOWN_END, 59, true]]);
    }
  }

  function say(text) {
    bubble.textContent = text;
    bubble.classList.add('show');
    clearTimeout(bubbleTimer);
    bubbleTimer = setTimeout(() => bubble.classList.remove('show'), 2600);
  }

  function updateButton() {
    const shown = nativeVisible ?? !pet.hidden;
    const label = (shown ? '收起' : '召唤') + names[season] + '桌宠';
    summon.hidden = false;
    summon.title = label;
    summon.setAttribute('aria-label', label);
    summon.setAttribute('aria-pressed', String(shown));
  }

  function updatePet() {
    updateButton();
    pet.setAttribute('aria-label', '桌宠' + names[season]);
    if (pet.hidden) return;
    player.setSeason(season);
    applyPose();
    if (away) say('快回来学习！');
    else bubble.classList.remove('show');
  }

  function setInlineVisible(visible) {
    if (visible === !pet.hidden) return;
    pet.hidden = !visible;
    if (visible) {
      updatePet();
      if (!reduced) raf = requestAnimationFrame(tick);
    } else {
      if (raf) cancelAnimationFrame(raf);
      raf = last = 0;
      drag = null;
      clearTimeout(bubbleTimer);
      pet.classList.remove('hop');
      bubble.classList.remove('show');
      gesture = null;
      updateButton();
    }
    notifySurface();
  }

  // 只有手动拖动才会改变坐标。换季、暂停、收起再召唤都复用原位置。
  canvas.addEventListener('pointerdown', event => {
    if (event.button !== 0 || drag) return;
    const { left, top } = pet.getBoundingClientRect();
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, left, top, moved: false };
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId) return;
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    drag.moved = true;
    pet.style.setProperty('--pet-x', drag.left + dx + 'px');
    pet.style.setProperty('--pet-y', drag.top + dy + 'px');
    if (pet.querySelector('.study-reminder:not([hidden])')) {
      document.dispatchEvent(new CustomEvent('companion:drag', { detail: {} }));
    }
  });
  canvas.addEventListener('pointerup', event => {
    if (drag?.id !== event.pointerId) return;
    if (!drag.moved) {
      pet.classList.remove('hop'); void pet.offsetWidth; pet.classList.add('hop');
    }
    drag = null;
  });
  canvas.addEventListener('lostpointercapture', () => { drag = null; });

  // 旧版 Mac 客户端仅同步计时，收到 visible 字段才接管爪印。
  const BRIDGE = 'http://127.0.0.1:47321';
  let desktopPet = false, heartbeat = 0, probe = 0;
  // 旧版客户端不支持提醒，保留网页气泡。新客户端等用户回应后返回动作。
  window.SenliDesk = {
    get nativeReminders() { return nativeReminders; },
    async requestReminder(payload) {
      const res = await fetch(BRIDGE + '/reminder', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload), keepalive: Boolean(payload.cancel),
        signal: AbortSignal.timeout(payload.cancel ? 3000 : 34000),
      });
      if (!res.ok) throw new Error('桌宠未显示提醒');
      return payload.cancel ? null : (await res.json()).action;
    }
  };
  document.addEventListener('desk:cue', event => {
    const { kind } = event.detail;
    if (kind === 'clear') {
      if (gesture?.kind === 'rest' && status === 'running' && !away) applyPose('paused');
      gesture = null;
    } else if (!pet.hidden && !away && status === 'running') {
      clearTimeout(bubbleTimer);
      bubble.classList.remove('show');
      if (!reduced) gesture = { kind, at: performance.now() };
    }
  });

  function connect(data) {
    const previous = nativeReminders;
    desktopPet = data?.app === 'senli-desktop-pet';
    nativeVisible = desktopPet && typeof data.visible === 'boolean' ? data.visible : null;
    nativeReminders = nativeVisible === true && data.reminders === true;
    if (nativeVisible !== null) setInlineVisible(false);
    if (previous !== nativeReminders) notifySurface();
    updateButton();
  }

  async function setNativeVisibility(visible) {
    if (switching) return;
    switching = true;
    ++probe;
    try {
      const response = await fetch(BRIDGE + '/visibility', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ visible, season }),
      });
      if (!response.ok) throw new Error('桌宠已断开');
      connect(await response.json());
    } catch {
      connect(null);
      setInlineVisible(visible);
    } finally { switching = false; }
  }

  const tellDesktopPet = () => fetch(BRIDGE + '/study', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status, season }), keepalive: true,
  }).then(response => {
    if (response.ok && !desktopPet) checkDesktopPet();
    else if (!response.ok) connect(null);
  }).catch(() => { if (desktopPet) checkDesktopPet(); });

  async function checkDesktopPet() {
    if (switching) return;
    const id = ++probe;
    try {
      const response = await fetch(BRIDGE + '/hello', { cache: 'no-store' });
      const data = response.ok ? await response.json() : null;
      if (id !== probe) return;
      connect(data);
      if (desktopPet && data.status === 'idle' && data.season !== season) tellDesktopPet();
    } catch { if (id === probe) connect(null); }
  }

  summon.addEventListener('click', () => {
    if (nativeVisible !== null) setNativeVisibility(!nativeVisible);
    else setInlineVisible(pet.hidden);
  });
  updatePet();
  checkDesktopPet();
  window.addEventListener('focus', checkDesktopPet);
  summon.addEventListener('pointerenter', checkDesktopPet);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkDesktopPet(); });
  window.addEventListener('pagehide', () => { if (desktopPet && status !== 'idle') { status = 'idle'; tellDesktopPet(); } });

  document.getElementById('toggle').addEventListener('click', () => {
    if (status !== 'idle') return;
    if (nativeVisible === false) setNativeVisibility(true);
    else if (!desktopPet) setInlineVisible(true);
  }, true);

  function sync(previous) {
    if (desktopPet || status !== 'idle') tellDesktopPet();
    clearInterval(heartbeat);
    if (status !== 'idle') heartbeat = setInterval(tellDesktopPet, 30000);
    if (status !== 'running') away = false;
    if (status === 'idle') setInlineVisible(false);
    else if (!pet.hidden) applyPose(previous);
  }

  document.addEventListener('season:change', event => {
    const next = event.detail.season;
    if (!Object.hasOwn(names, next) || next === season) return;
    season = next;
    updatePet();
    if (desktopPet || status !== 'idle') tellDesktopPet();
  });
  document.addEventListener('face:presence', event => {
    if (status !== 'running') return;
    away = !event.detail.present;
    if (pet.hidden) return;
    applyPose(away ? 'running' : 'away');
    say(away ? '快回来学习！' : '欢迎回来！');
  });
  document.addEventListener('study:state', event => {
    const previous = status;
    status = event.detail.status;
    if (status !== previous) sync(previous);
  });
  if (status !== 'idle') sync('idle');
})();
