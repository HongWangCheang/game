// 四季环境音只监听现有计时与场景事件，试听和调音不写入学习状态。
(() => {
  const root = document.documentElement.dataset;
  const entry = document.getElementById('sound-entry');
  const panel = document.getElementById('sound-panel');
  const play = panel.querySelector('.snd-play');
  const status = panel.querySelector('.snd-status span');
  const sliders = [...panel.querySelectorAll('.snd-row input')];
  const match = document.getElementById('sound-match');
  const timer = document.getElementById('sound-timer');
  const title = panel.querySelector('.snd-title strong');
  const labels = [...panel.querySelectorAll('.snd-row label')];
  const icons = [...panel.querySelectorAll('.snd-row svg use')];
  const key = 'senli-ambient-v1';
  const sounds = {
    creek: ['溪流', 'waves'], birds: ['鸟鸣', 'bird'], air: ['微风', 'wind'],
    frogs: ['蛙鸣', 'frog'], crickets: ['虫鸣', 'insect'],
    waves: ['海浪', 'waves'], breeze: ['海风', 'wind'], gulls: ['海鸥', 'gull'],
    leaves: ['落叶', 'leaf'], grove: ['风声', 'wind', '夜风'], fire: ['篝火', 'fire'],
    snow: ['飘雪', 'snow', '落雪'], pines: ['松涛', 'pine'], hearth: ['炉火', 'fire']
  };
  const scenes = {
    spring: {day: ['春日花溪', 'creek', 'birds', 'air'], night: ['春夜花溪', 'creek', 'frogs', 'crickets']},
    summer: {day: ['晴日海湾', 'waves', 'breeze', 'gulls'], night: ['月下海湾', 'waves', 'breeze', 'crickets']},
    autumn: {day: ['午后枫林', 'leaves', 'grove', 'birds'], night: ['枫林篝火', 'leaves', 'fire', 'grove']},
    winter: {day: ['冬日雪湖', 'snow', 'pines', 'air'], night: ['极光雪夜', 'hearth', 'snow', 'pines']}
  };
  const levels = {
    spring: {creek: 52, birds: 21, air: 15, frogs: 14, crickets: 10},
    summer: {waves: 60, breeze: 25, gulls: 12, crickets: 10},
    autumn: {leaves: 45, grove: 32, birds: 16, fire: 36},
    winter: {snow: 30, pines: 12, air: 16, hearth: 56}
  };
  let study = document.getElementById('forest').dataset.state;
  let mix = root.light;

  try {
    let saved = JSON.parse(localStorage.getItem(key));
    if (!saved) {
      const old = JSON.parse(localStorage.getItem('senli-summer-sound')) || {};
      saved = {...old, levels: {summer: old.levels}};
    }
    match.checked = saved.match !== false;
    timer.checked = saved.timer !== false;
    if (!match.checked && ['day', 'night'].includes(saved.mix)) mix = saved.mix;
    for (const [season, defaults] of Object.entries(levels)) {
      for (const name of Object.keys(defaults)) {
        const value = saved.levels?.[season]?.[name];
        if (Number.isInteger(value) && value >= 0 && value <= 100) defaults[name] = value;
      }
    }
  } catch { match.checked = timer.checked = true; }

  function save() {
    try {
      localStorage.setItem(key, JSON.stringify({mix, match: match.checked, timer: timer.checked, levels}));
    } catch { /* 隐私模式下仅在本页保留 */ }
  }

  const channels = () => scenes[root.season][mix].slice(1);
  function displayLevels() {
    panel.dataset.mix = mix;
    title.textContent = scenes[root.season][mix][0];
    channels().forEach((name, i) => {
      const [label, icon, nightLabel] = sounds[name];
      labels[i].textContent = mix === 'night' && nightLabel ? nightLabel : label;
      icons[i].setAttribute('href', '#snd-' + icon);
      const value = levels[root.season][name];
      const input = sliders[i], percent = value + '%';
      input.value = value;
      input.style.setProperty('--level', percent);
      input.setAttribute('aria-valuetext', percent);
      input.nextElementSibling.value = percent;
    });
  }

  // 共用的声部连续循环，离开场景的声部在淡出后释放。
  const pending = new Map(), voices = new Map();
  let retireTimer;
  let context, master, suspendTimer, revision = 0, wanted = false;
  function showState(text) {
    status.textContent = text;
    entry.dataset.playing = panel.dataset.playing = String(wanted);
    play.title = wanted ? '暂停环境音' : '播放环境音';
    play.setAttribute('aria-label', play.title);
  }

  function load(name) {
    if (voices.has(name)) return voices.get(name).source.buffer;
    if (!pending.has(name)) {
      const prefix = name in levels.summer ? 'assets/bay-' : 'assets/nature-';
      const request = fetch(prefix + name + '.mp3')
        .then(response => {
          if (!response.ok) throw new Error(name);
          return response.arrayBuffer();
        })
        .then(data => context.decodeAudioData(data))
        .finally(() => pending.delete(name));
      pending.set(name, request);
    }
    return pending.get(name);
  }
  function addVoice(name, buffer) {
    if (voices.has(name)) return;
    const source = context.createBufferSource();
    const volume = context.createGain();
    volume.gain.value = 0;
    source.buffer = buffer;
    source.loop = true;
    source.connect(volume);
    volume.connect(master);
    source.start();
    voices.set(name, {source, volume});
  }
  function balance(seconds) {
    const active = channels();
    for (const [name, {volume}] of voices) {
      const target = active.includes(name) ? levels[root.season][name] / 100 : 0;
      volume.gain.setTargetAtTime(target, context.currentTime, seconds);
    }
  }
  function retireOldVoices() {
    const active = channels();
    for (const [name, {source, volume}] of voices) {
      if (active.includes(name)) continue;
      source.stop();
      source.disconnect();
      volume.disconnect();
      voices.delete(name);
    }
  }
  function pause(text = '已暂停') {
    revision++;
    wanted = false;
    showState(text);
    clearTimeout(suspendTimer);
    if (!context || !master) return;
    master.gain.setTargetAtTime(0, context.currentTime, .04);
    suspendTimer = setTimeout(() => {
      if (!wanted) context.suspend().catch(() => {});
    }, 260);
  }
  async function start() {
    const token = ++revision;
    const switching = wanted;
    wanted = true;
    clearTimeout(suspendTimer);
    showState('正在加载');
    try {
      if (!context) {
        context = new window.AudioContext();
        master = context.createGain();
        master.gain.value = 0;
        master.connect(context.destination);
      }
      // 在用户手势中唤醒音频设备，避免慢速网络让播放许可失效。
      await context.resume();
      if (token !== revision) return;
      const names = channels();
      const result = await Promise.allSettled(names.map(load));
      if (token !== revision) return;
      const failed = result.filter(r => r.status === 'rejected').length;
      if (failed === result.length) return pause('加载失败，点击重试');
      result.forEach((item, i) => {
        if (item.status === 'fulfilled') addVoice(names[i], item.value);
      });
      balance(switching ? .34 : .03);
      clearTimeout(retireTimer);
      if (voices.size > names.length - failed) retireTimer = setTimeout(retireOldVoices, 2100);
      master.gain.setTargetAtTime(1, context.currentTime, .12);
      showState(failed ? '部分音轨未加载' : '正在播放');
    } catch {
      if (token === revision) pause('点击重新播放');
    }
  }

  function followLight() {
    if (!match.checked || root.light === mix) return;
    mix = root.light;
    displayLevels();
    if (wanted) start();
  }
  function openPanel(open) {
    panel.hidden = !open;
    entry.setAttribute('aria-expanded', String(open));
  }
  entry.addEventListener('click', () => openPanel(panel.hidden));
  document.addEventListener('click', event => {
    if (panel.hidden || panel.contains(event.target) || entry.contains(event.target)) return;
    if (!event.target.closest('#light-toggle, #season-switch')) openPanel(false);
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !panel.hidden) {
      openPanel(false);
      entry.focus();
    }
  });
  play.addEventListener('click', () => {
    if (wanted) pause();
    else start();
  });
  sliders.forEach((input, i) => input.addEventListener('input', () => {
    levels[root.season][channels()[i]] = Number(input.value);
    displayLevels();
    balance(.022);
    save();
  }));
  match.addEventListener('change', () => { followLight(); save(); });
  timer.addEventListener('change', () => {
    save();
    if (!timer.checked) return;
    if (study === 'running') start();
    else if (wanted) pause();
  });
  document.addEventListener('scene:light', followLight);
  document.addEventListener('study:state', ({detail}) => {
    if (study === detail.status) return;
    study = detail.status;
    // 其它标签页同步计时，但只在发起学习的页面自动播放。
    if (!timer.checked) return;
    if (study === 'running') {
      if (!wanted && !detail.fromStorage) start();
    } else if (wanted) pause();
  });
  document.addEventListener('season:change', () => {
    if (match.checked) mix = root.light;
    displayLevels();
    if (wanted) start();
  });
  displayLevels();
})();
