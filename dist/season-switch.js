// 切换场景只更新展示层，计时器和学习记录由 app.js 独立维护。
(() => {
  const key = 'senli-season';
  const scenes = {
    spring: ['春日花溪', '风筝飞起来了，小猪在溪边等你。', '#fffafb', '#161833'],
    summer: ['盛夏海湾', '海风翻开书页，小海豹陪你听浪。', '#f8feff', '#061933'],
    autumn: ['金秋枫林', '小狐狸头顶的枫叶，借你当书签。', '#fffbf6', '#18172d'],
    winter: ['冬日雪湖', '极光亮起来了，小企鹅陪你读书。', '#fbfcff', '#0c1937'],
  };
  const forest = document.getElementById('forest');
  const nightDescriptions = {
    spring: '溪边亮起了萤火，小猪在樱花树下等你。',
    autumn: '枫林里的灯亮了，小狐狸陪你翻到下一页。',
  };
  const buttons = document.querySelectorAll('#season-switch [data-choice]');
  const theme = document.querySelector('meta[name="theme-color"]');
  const light = document.getElementById('light-toggle');
  const lightKey = 'senli-light';
  let night = false;

  function showLight() {
    const season = forest.dataset.season;
    light.setAttribute('aria-pressed', String(night));
    light.title = night ? '切换到白天' : '切换到夜晚';
    document.documentElement.dataset.light = night ? 'night' : 'day';
    const [, description, dayColor, nightColor] = scenes[season];
    theme.content = night ? nightColor : dayColor;
    document.getElementById('season-description').textContent =
      night && nightDescriptions[season] ? nightDescriptions[season] : description;
  }

  // 昼夜变化与换季分开，避免重置正在播放的动作或提醒。
  function setNight(next) {
    if (night === next) return;
    night = next;
    showLight();
    document.dispatchEvent(new CustomEvent('scene:light'));
  }

  light.addEventListener('click', () => {
    setNight(!night);
    try { localStorage.setItem(lightKey, night ? 'night' : 'day'); } catch { /* 仅本页生效 */ }
  });
  window.addEventListener('storage', event => {
    if (event.key === lightKey || event.key === null) setNight(event.newValue === 'night');
  });

  function applySeason(season) {
    if (!Object.hasOwn(scenes, season)) season = 'summer';
    document.documentElement.dataset.season = forest.dataset.season = season;
    document.getElementById('season-title').textContent = scenes[season][0];
    showLight();
    for (const button of buttons) {
      button.setAttribute('aria-pressed', String(button.dataset.choice === season));
    }
    document.dispatchEvent(new CustomEvent('season:change', { detail: { season } }));
  }

  for (const button of buttons) {
    button.addEventListener('click', () => {
      const season = button.dataset.choice;
      if (forest.dataset.season === season) return;
      applySeason(season);
      try { localStorage.setItem(key, season); } catch { /* 仅在本页生效 */ }
    });
  }
  let saved;
  try {
    saved = localStorage.getItem(key);
    night = (localStorage.getItem(lightKey) ?? localStorage.getItem('senli-summer-light')) === 'night';
  } catch { /* 默认白天 */ }
  applySeason(saved);
})();
