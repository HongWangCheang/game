// 每次整点只让一只动物说话。切换季节、收放桌宠时把尚未回答的提醒交给当前动物。
(() => {
  const forest = document.getElementById('forest');
  const pet = document.getElementById('desk-pet');
  const focus = document.getElementById('focus-view');
  const home = window.SenliReminder.create(forest, { onAction: answer });
  const desk = window.SenliReminder.create(pet, { small: true, onAction: answer });
  const balloon = desk.element.querySelector('.reminder-bubble');
  let active = null, surface = '', season, nativeId, timeout, away = false, serial = 0;

  function position() {
    if (surface !== 'desk') return;
    const rect = pet.getBoundingClientRect();
    const width = balloon.offsetWidth || 218, height = balloon.offsetHeight || 128;
    const x = rect.left + rect.width * (season === 'summer' ? .35 : .5);
    let left = Math.max(9, Math.min(innerWidth - width - 9, x - width / 2));
    const top = rect.top + rect.height * (season === 'summer' ? .27 : .07);
    const below = top < height + 32;
    let y = below ? Math.min(innerHeight - height - 8, rect.bottom + 18) : top - height - 23;
    // 右下角空间紧时从身体左侧说话，给暂停和结束按钮留出空间。
    const controls = document.querySelector('.timer-panel .actions').getBoundingClientRect();
    const overlaps = (x, y) => x < controls.right && x + width > controls.left
      && y < controls.bottom && y + height > controls.top;
    const sideX = rect.left - width - 18;
    const sideY = Math.max(8, Math.min(innerHeight - height - 9, rect.top + rect.height * .45 - height / 2));
    const side = sideX > 8 && overlaps(left, y) && !overlaps(sideX, sideY);
    if (side) { left = sideX; y = sideY; }
    const {style, classList} = desk.element;
    classList.toggle('tip-up', !side && below);
    classList.toggle('tip-side', side);
    style.setProperty('--bubble-left', (left - rect.left) + 'px');
    style.setProperty('--bubble-bottom', (rect.bottom - y - height) + 'px');
    style.setProperty('--tip-x', Math.max(26, Math.min(width - 26, x - left)) + 'px');
    style.setProperty('--hint-x', rect.width * (season === 'summer' ? .03 : .8) + 'px');
    style.setProperty('--hint-y', rect.height * (season === 'summer' ? .28 : .09) + 'px');
  }
  new ResizeObserver(position).observe(balloon);
  window.addEventListener('resize', position);
  window.addEventListener('scroll', position, {passive: true});
  document.addEventListener('companion:drag', position);

  function choose() {
    if (away) return '';
    if (window.SenliDesk.nativeReminders && !active?.offline) return 'native';
    if (document.hidden || document.querySelector('dialog[open]')) return '';
    if (!pet.hidden) return 'desk';
    return focus.hidden ? '' : 'home';
  }
  function cue(kind) {
    if (surface !== 'home' && surface !== 'desk') return;
    const type = surface === 'home' ? 'companion:cue' : 'desk:cue';
    document.dispatchEvent(new CustomEvent(type, {detail: {season, kind}}));
  }
  function hide() {
    clearTimeout(timeout);
    if (nativeId) {
      window.SenliDesk.requestReminder({id: nativeId, cancel: true}).catch(() => {});
      nativeId = null;
    }
    cue('clear');
    home.close();
    desk.close();
    surface = '';
  }
  function close() {
    hide();
    active = null;
  }
  function answer(action) {
    if (!active || active.answered) return;
    if (action === 'dismiss') return close();
    if (!(active.rest ? ['rest','later'] : ['tap']).includes(action)) return close();
    active.answered = true;
    clearTimeout(timeout);
    if (surface !== 'native') {
      (surface === 'desk' ? desk : home).respond(action);
      if (action === 'tap') cue('tap');
    }
    active.respond(action);
    timeout = setTimeout(close, 2300);
  }
  async function sendNative() {
    const id = nativeId = active.id + '.' + (++serial);
    const {hour, rest} = active;
    try {
      const action = await window.SenliDesk.requestReminder({id, hour, rest, season});
      if (nativeId !== id) return;
      nativeId = null;
      answer(action);
    } catch {
      if (nativeId !== id) return;
      nativeId = null;
      active.offline = true;
      present();
    }
  }
  function present() {
    if (!active || active.answered) return;
    const next = choose();
    if (surface === next && season === forest.dataset.season) return;
    hide();
    surface = next;
    season = forest.dataset.season;
    if (!surface) return;
    if (surface === 'native') return sendNative();
    cue(active.rest ? 'rest' : 'cheer');
    (surface === 'desk' ? desk : home).show({ season, hour: active.hour, rest: active.rest });
    position();
    timeout = setTimeout(close, active.rest ? 30000 : 16000);
  }
  document.addEventListener('study:reminder', event => {
    if (!choose()) return event.preventDefault();
    close();
    active = event.detail;
    present();
  });
  document.addEventListener('study:state', ({detail}) => {
    if (detail.status !== 'running') {
      away = false;
      if (detail.status === 'paused' && active?.answered) return;
      close();
    } else if (active?.answered && active.rest) close();
  });
  document.addEventListener('face:presence', event => {
    away = !event.detail.present;
    present();
  });
  for (const type of ['season:change','companion:surface','visibilitychange']) {
    document.addEventListener(type, present);
  }
  const watch = new MutationObserver(present);
  watch.observe(focus, {attributes:true, attributeFilter:['hidden']});
  for (const dialog of document.querySelectorAll('dialog')) {
    watch.observe(dialog, {attributes:true, attributeFilter:['open']});
  }
  window.addEventListener('pagehide', close);
})();
