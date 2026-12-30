/** 冬天：陪伴框播放 Blender 小企鹅动画——学习时走路，暂停或未开始时坐下休息。 */
(() => {
  const forest = document.getElementById('forest');
  const mount = document.getElementById('world-winter');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const isWinter = () => forest.dataset.season === 'winter';
  let running = forest.dataset.state === 'running';

  // 四段 Blender 渲染动画：走路循环、坐下、坐着休息循环、站起来。首尾帧相接，切换时直接换段。
  const day = Object.fromEntries([...mount.querySelectorAll('.penguin-clip')].map(clip => [clip.dataset.clip, clip]));
  const loaded = new Set();
  const variants = { day };
  let clips = day, current = null;
  let visible = null;
  let cueTimer = null, resting = false;
  const shouldWalk = () => running && !resting;

  // 所有天气沿用原片的帧序和动作。仅在首次选中该外景时创建对应视频。
  function variantClips(kind) {
    const prefix = kind === 'night' ? 'penguin-night-' : 'weather/winter-' + kind + '-';
    const bank = {};
    for (const [name, original] of Object.entries(day)) {
      const clip = original.cloneNode(true);
      clip.classList.remove('current');
      clip.muted = true;
      clip.preload = 'none';
      for (const source of clip.querySelectorAll('source')) {
        source.src = source.src.replace('penguin-', prefix);
      }
      mount.append(clip);
      bank[name] = clip;
    }
    return bank;
  }

  function selectedClips() {
    const {light, weather} = document.documentElement.dataset;
    const kind = light === 'night' ? 'night' : (weather === 'snow' || weather === 'heavy') ? weather : 'day';
    const bank = variants[kind] ??= variantClips(kind);
    if (!loaded.has(bank)) {
      loaded.add(bank);
      for (const [name, clip] of Object.entries(bank)) {
        clip.addEventListener('canplay', syncLight);
        if (!clip.loop) clip.addEventListener('ended', () => {
          if (bank !== clips || current !== name) return;
          if (name === 'stand-up') show(shouldWalk() ? 'walk' : 'sit-down');
          else show(shouldWalk() ? 'stand-up' : 'sit-idle');
        });
        clip.preload = 'auto';
        clip.load();
      }
    }
    return bank;
  }

  function syncLight() {
    if (!current || !isWinter() || document.hidden) return;
    const next = selectedClips();
    const from = clips[current], to = next[current];
    // 下载时继续播放原片，起身或坐下时先完成这一步，避免临近片尾跳帧。
    if (next === clips || !from.loop || to.readyState < 2) return;
    from.pause();
    to.currentTime = from.currentTime;
    to.playbackRate = from.playbackRate;
    from.playbackRate = 1;
    clips = next;
    play(to);
  }

  function resetBeat() {
    if (cueTimer !== null) clearTimeout(cueTimer);
    cueTimer = null;
    for (const clip of Object.values(clips)) if (clip.playbackRate !== 1) clip.playbackRate = 1;
  }
  function clearCue() {
    resetBeat();
    resting = false;
  }
  function cue({detail}) {
    if (!isWinter() || detail?.season !== 'winter') return;
    const {kind} = detail;
    if (kind === 'clear') { clearCue(); syncPenguin(); return; }
    if (!running || document.hidden || reduced.matches || !['cheer', 'rest', 'tap'].includes(kind)) return;
    if (kind === 'tap') {
      // 短促地摆一次鳍；坐着时只加快一次呼吸，继续保持坐姿。
      if (current !== 'walk' && current !== 'sit-idle') return;
      resetBeat();
      clips[current].playbackRate = 1.45;
      cueTimer = setTimeout(resetBeat, 420);
      return;
    }
    clearCue();
    syncPenguin();
    const sit = kind === 'rest', lead = sit ? 2/3 : .8;
    if (current === 'walk') {
      // 24 fps 原片每 14 帧迈一步，第 6、20 帧抬脚摆鳍。调整这一步的
      // 速度，让出声时刚好抬脚、坐下前刚好落脚，避免跳转视频画面。
      const step = 14/24;
      const offset = (sit ? 0 : 5/24) - clips.walk.currentTime % step;
      const distance = offset + Math.round((lead - offset) / step) * step;
      clips.walk.playbackRate = distance / lead;
    }
    cueTimer = setTimeout(() => {
      resetBeat();
      if (!isWinter() || !running || document.hidden || reduced.matches) return;
      if (sit) {
        resting = true;
        clips['sit-down'].playbackRate = .94;
        syncPenguin();
      } else if (current === 'walk') {
        clips.walk.playbackRate = .6;
        cueTimer = setTimeout(resetBeat, 200);
      }
    }, lead * 1000);
  }

  function play(clip) {
    clip.play().then(() => {
      // 等新的一段真正开始播放后再显示，避免切换时闪一下空白。
      if (clip !== clips[current]) return;
      visible?.classList.remove('current');
      clip.classList.toggle('current', true);
      visible = clip;
    }).catch(() => { /* 浏览器拒绝自动播放时保持当前画面 */ });
  }

  function show(name) {
    if (current !== name) {
      if (current) clips[current].pause();
      current = name;
      clips[name].currentTime = 0;
    }
    const original = clips;
    syncLight();
    if (original === clips) play(clips[name]);
  }

  function syncPenguin() {
    if (!isWinter() || document.hidden) {
      clearCue();
      Object.values(clips).forEach(clip => clip.pause());
      current = null;
      return;
    }
    if (!running || reduced.matches) clearCue();
    if (!current) {
      const next = selectedClips();
      if (next !== clips) visible?.classList.remove('current');
      clips = next;
    }
    if (shouldWalk()) {
      if (current === 'walk' || current === 'stand-up') { if (clips[current].paused) show(current); return; }
      show(current && !reduced.matches ? 'stand-up' : 'walk');
    } else {
      if (current === 'sit-idle' || current === 'sit-down') { if (clips[current].paused) show(current); return; }
      show(current === 'walk' && !reduced.matches ? 'sit-down' : 'sit-idle');
    }
  }
  document.addEventListener('scene:light', syncLight);
  document.addEventListener('scene:weather', syncLight);
  document.addEventListener('companion:cue', cue);
  document.addEventListener('visibilitychange', syncPenguin);
  reduced.addEventListener('change', syncPenguin);
  document.addEventListener('study:state', event => { running = event.detail.status === 'running'; syncPenguin(); });
  document.addEventListener('season:change', syncPenguin);
  syncPenguin();
})();
