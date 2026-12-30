// 只读计时器。保存已结算的毫秒数、当地日期和一个尚未结算的夏天区间。
// 切换季节、暂停或结束时才结算。刷新和其他标签页共用这个区间。
const key = 'senli-seal-bond-v1';
const minute = 60000;
const time = value => Number.isSafeInteger(value) && value >= 0;
const dateKey = d => [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-');

function read(name) {
  try { return JSON.parse(localStorage.getItem(name)); } catch { return null; }
}

function load() {
  const saved = read(key);
  const a = saved?.active;
  return {
    ms: time(saved?.ms) ? saved.ms : 0,
    days: Array.isArray(saved?.days) ? saved.days.filter(day => /^\d{4}-\d{2}-\d{2}$/.test(day)) : [],
    active: time(a?.start) && time(a.from) && a.from >= a.start && (a.until === null || time(a.until)) ? a : null,
  };
}

function total({ms, days, active}, now) {
  if (!active) return {ms, days};
  const end = Math.min(now, active.until ?? now);
  const dates = new Set(days);
  // 按当地午夜划分，不能假设每天都是 24 小时。
  for (const d = new Date(active.from); d.getTime() < end; d.setHours(24, 0, 0, 0)) dates.add(dateKey(d));
  return {ms: ms + Math.max(0, end - active.from), days: [...dates]};
}

export function trackSealProgress(onChange) {
  const forest = document.getElementById('forest');
  let state = load(), memoryOnly = false, wake, last;
  let wasRunning = forest.dataset.state === 'running';
  let wasSummer = forest.dataset.season === 'summer';

  function display() {
    clearTimeout(wake);
    const now = Date.now();
    const {ms, days} = total(state, now);
    const minutes = Math.floor(ms / minute);
    if (last?.minutes !== minutes || last?.days !== days.length) {
      const earned = Math.floor(minutes / 25) * 5;
      last = {minutes, days: days.length, level: 1 + Math.floor(earned / 100), points: earned % 100};
      onChange(last);
    }
    const a = state.active;
    if (!a || (a.until !== null && now >= a.until) || forest.dataset.season !== 'summer') return;
    const today = new Date(now);
    const first = !days.includes(dateKey(today));
    const midnight = today.setHours(24, 0, 0, 0);
    wake = setTimeout(display, Math.min(minute - ms % minute, first ? 1000 : minute, midnight - now + 1));
  }

  function sync(event) {
    const now = Date.now();
    const running = forest.dataset.state === 'running';
    const started = running && !wasRunning;
    const summer = forest.dataset.season === 'summer';
    const leaving = wasSummer && !summer;
    wasRunning = running;
    wasSummer = summer;
    // 别处开始学习、或非夏季的标签页恢复焦点，不应改变海豹的计时区间。
    // 但别处暂停或结束时仍需结算，因为发起页可能从未加载过海豹。
    if (running && (event?.detail?.fromStorage || (!summer && !leaving))) return;
    if (!memoryOnly) state = load();
    const a = state.active;
    const together = running && summer;
    if (!together && !a) return display();
    const study = read('senli-study-v1');
    const start = time(study?.startedAt) ? study.startedAt : a?.start ?? now;
    if (together && a?.start === start) return display();
    if (a) {
      // app.js 在事件前已保存暂停区间或完成记录，使用真实截止时刻。
      const tail = [study?.segments?.at(-1), study?.records?.[0]?.segments?.at(-1)]
        .find(s => s?.start === a.start && time(s.end));
      state = total(state, tail?.end ?? now);
    }
    if (together) {
      const until = study?.mode === 'pomodoro' && Number.isInteger(study.pomodoroMinutes)
        ? start + Math.max(0, study.pomodoroMinutes * minute - (study.elapsed || 0)) : null;
      // 首次启用或中途换到夏天，之前的学习没有季节记录，不能归到海豹。
      state.active = {start, from: started ? start : now, until};
    }
    try { localStorage.setItem(key, JSON.stringify(state)); } catch { memoryOnly = true; }
    display();
  }

  document.addEventListener('study:state', sync);
  document.addEventListener('season:change', sync);
  window.addEventListener('storage', event => {
    if (!memoryOnly && (event.key === key || event.key === null)) {
      state = load();
      display();
    }
  });
  sync();
}
