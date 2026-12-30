// 天气独立于计时、动物动作、昼夜与环境音。每个季节只记住自己的选择。
(() => {
  const root = document.documentElement;
  const toggle = document.getElementById('weather-toggle');
  const panel = document.getElementById('weather-panel');
  const caption = document.getElementById('season-description');
  const choices = {
    spring: { sunny: '晴天', rain: '细雨', mist: '晨雾' },
    summer: { sunny: '晴天', cloudy: '阴天', rainy: '下雨' },
    autumn: { sunny: '晴天', wind: '微风', rain: '秋雨' },
    winter: { sunny: '晴天', snow: '小雪', heavy: '大雪' },
  };
  const lines = {
    'spring-rain':'细雨落在花瓣上，小猪陪你听雨。',
    'spring-mist':'晨雾漫过小溪，小猪在花树下等你。',
    'autumn-wind':'风吹落一片枫叶，小狐狸把它送给你。',
    'autumn-rain':'雨点敲着枫叶，小狐狸陪你读书。',
    'winter-sunny':'阳光洒满雪地，小企鹅在湖边等你。',
    'winter-snow':'雪花轻轻飘下来，小企鹅陪你读书。',
    'winter-heavy':'湖边的雪下大了，小企鹅陪你多读一会儿。'
  };
  const cloud = '<path d="M5 14a4.1 4.1 0 0 1 1-8 6.15 6.15 0 0 1 11.6 1 3.65 3.65 0 0 1 1.65 7"/>';
  const icons = {
    sunny: '<circle cx="12" cy="12" r="4.3"/><path d="M12 1.7v2.5m0 15.6v2.5M1.7 12h2.5m15.6 0h2.5M4.7 4.7l1.8 1.8m11 11 1.8 1.8m0-14.6-1.8 1.8m-11 11-1.8 1.8"/>',
    rain: cloud + '<path d="M9 13l-1.4 3.5M13.5 15l-2.2 5.6M17 17l-1.2 3"/>',
    mist: '<path d="M2.5 7h8.2M14 7h6M5 12h16.5M3 17h4m3.3 0H19"/>',
    wind: '<path d="M3 8h9a3 3 0 1 0-3-3M2 12h17a3 3 0 1 0-3-3M5 16h9a3 3 0 1 1-3 3"/>',
    snow: cloud + '<path d="M12 13v8m-3.5-6 7 4m-7 0 7-4"/>',
    heavy: cloud + '<path stroke-width="2.6" d="M7.5 16.4h.01m4.49 0h.01m4.49 0h.01M5 20.7h.01m4.69 0h.01m4.59 0h.01m4.69 0h.01"/>',
    cloudy: '<path d="M6.3 18.6a4.6 4.6 0 0 1-.7-9.16A6.4 6.4 0 0 1 18 10.1a4.25 4.25 0 1 1 .15 8.5Z"/>',
    rainy: '<path d="M5.2 14.5a4.05 4.05 0 0 1 .3-8A6.38 6.38 0 0 1 17.8 7a3.9 3.9 0 1 1 .9 7.7M9.3 13.2l-1.7 3.5m5 0-1.9 3.9m6.1-7.4-1.7 3.5"/>',
  };
  const chevron = '<svg aria-hidden="true" viewBox="0 0 14 14" width="12" height="13"><path d="m3 5.2 4 4 4-4"/></svg>';
  const check = '<svg aria-hidden="true" viewBox="0 0 24 24" width="17" height="17"><path d="m4 12 5 5 11-11"/></svg>';
  const icon = kind => '<svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20">' + icons[kind] + '</svg>';
  const key = season => 'senli-weather-' + season;
  const saved = {};
  for (const season of Object.keys(choices)) {
    try { saved[season] = localStorage.getItem(key(season)); } catch { /* 仅本页生效 */ }
  }

  let baseCaption;
  function showCaption() {
    const {season, weather, light} = root.dataset;
    caption.textContent = light === 'day' ? lines[season + '-' + weather] || baseCaption : baseCaption;
  }

  function apply(value) {
    const {season} = root.dataset;
    const options = choices[season];
    const kind = Object.hasOwn(options, value) ? value : 'sunny';
    root.dataset.weather = kind;
    const prefix = 'url("assets/weather/' + season + '-' + kind;
    // 晴天沿用现有画面，冬日晴空有单独的外景。夜间仍由原夜景提供底图。
    if (kind !== 'sunny' || season === 'winter') {
      root.style.setProperty('--weather-art', prefix + '-page.webp")');
    } else {
      root.style.removeProperty('--weather-art');
    }
    if (kind !== 'sunny') root.style.setProperty('--weather-scene', prefix + '-scene.webp")');
    else root.style.removeProperty('--weather-scene');
    showCaption();
    toggle.innerHTML = icon(kind) + '<span>' + options[kind] + '</span>' + chevron;
    toggle.title = '切换天气，当前' + options[kind];
    toggle.setAttribute('aria-label', toggle.title);
    for (const button of panel.children) {
      button.setAttribute('aria-pressed', String(button.dataset.kind === kind));
    }
  }

  function setOpen(open) {
    panel.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
  }

  function select(kind) {
    if (root.dataset.weather === kind) return;
    apply(kind);
    document.dispatchEvent(new CustomEvent('scene:weather'));
  }

  function changeSeason() {
    setOpen(false);
    const {season} = root.dataset;
    baseCaption = caption.textContent;
    panel.replaceChildren();
    for (const [kind, label] of Object.entries(choices[season])) {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.kind = kind;
      button.innerHTML = icon(kind) + label + check;
      button.addEventListener('click', () => {
        setOpen(false);
        toggle.focus({preventScroll: true});
        select(kind);
        saved[season] = kind;
        try { localStorage.setItem(key(season), kind); } catch { /* 仅本页生效 */ }
      });
      panel.append(button);
    }
    apply(saved[season]);
  }

  toggle.addEventListener('click', () => setOpen(panel.hidden));
  function dismiss(event) {
    if (!panel.hidden && !toggle.contains(event.target) && !panel.contains(event.target)) setOpen(false);
  }
  document.addEventListener('click', dismiss);
  document.addEventListener('focusin', dismiss);
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !panel.hidden) {
      setOpen(false);
      toggle.focus({preventScroll: true});
    }
  });
  document.addEventListener('scene:light', () => {
    baseCaption = caption.textContent;
    showCaption();
  });
  document.addEventListener('season:change', changeSeason);
  window.addEventListener('storage', event => {
    for (const season of Object.keys(choices)) {
      if (event.key !== key(season) && event.key !== null) continue;
      saved[season] = event.newValue;
      if (season === root.dataset.season) select(event.newValue);
    }
  });
  changeSeason();
})();
