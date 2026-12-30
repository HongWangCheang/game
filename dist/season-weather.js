/** 只在页面背景上绘制季节动效。宠物和计时器独立运行。 */
(() => {
  const canvas = document.getElementById('season-weather');
  const sky = document.querySelector('.painted-sky');
  const toggle = document.getElementById('ambient-motion');
  const focus = document.getElementById('focus-view');
  const ctx = canvas?.getContext('2d');
  if (!ctx || !sky || !toggle) return;

  const key = 'senli-ambient-motion';
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  let preference = null;
  try { preference = localStorage.getItem(key); } catch { /* 只在本页生效 */ }

  const petal = new Path2D('M0 10 C-2 7 -8 -2 -5 -8 Q-3 -11 0 -7 Q4 -12 6 -7 C9 -1 3 6 0 10Z');
  const leaf = new Path2D('M0 7 L-8 9 -7 6 -14 1 -11 0 -12 -3 -6 -2 -7 -8 -3 -5 0 -14 3 -6 6 -8 6 -2 12 -4 11 0 14 0 7 6 8 8Z');
  const veins = new Path2D('M0 14Q1 8 0-9 M0 6L-8 0 M0 6L8 0');
  const star = new Path2D('M0 -2.5 Q.17 -.12 1.9 0 Q.17 .12 0 2.5 Q-.17 .12 -1.9 0 Q-.17 -.12 0 -2.5Z');
  function paint(...colors) {
    const gradient = ctx.createLinearGradient(-7, -8, 4, 8);
    colors.forEach((color, i) => gradient.addColorStop(i / (colors.length - 1), color));
    return gradient;
  }
  const blossom = paint('#fff9f9', '#ffbdd0', '#ef7392');
  const maples = [paint('#ffdd7a', '#f98629', '#c7420f'), paint('#ffac34', '#f05122', '#ac2d0b')];

  // 光点坐标相对于完整水彩画，随画面裁切移动。每个区域为左上角、宽、高。
  const regions = {
    spring: [[.35, .875, .21, .107]],
    summer: [[.047, .656, .115, .08], [.84, .658, .134, .116], [.21, .862, .55, .055]],
    autumn: [[.182, .677, .074, .063]],
    winter: [[.01, .01, .98, .24]]
  };
  const maxDrift = {spring: 31, summer: 0, autumn: 17, winter: 181};
  const maxGlints = {spring: 24, summer: 150, autumn: 24, winter: 45};
  const tau = 2 * Math.PI;
  const particles = Array.from({length: 181}, () => ({
    x: Math.random(), y: Math.random(), depth: Math.random(), speed: Math.random(), phase: Math.random() * tau
  }));
  let season, width, height, size, driftCount, glintCount;
  let frame = 0, last = 0, time = 0;

  const wrap = (value, range) => value - Math.floor(value / range) * range;
  function drift(p, i) {
    const snow = season === 'winter', autumn = season === 'autumn';
    const depth = (.5 + .85 * p.depth) * size;
    const angle = p.phase + time * (.58 + .4 * p.speed);
    const dx = (snow ? 10 : autumn ? 29 : -41) * depth * time + (snow ? 13 : 44) * Math.sin(angle) + 14 * Math.cos(.45 * time + p.phase);
    const dy = (snow ? 31 : autumn ? 47 : 38) * depth * time + (snow ? 3 : 12) * Math.sin(angle * 1.7);
    const x = wrap(p.x * width + dx + 30, width + 60) - 30;
    const y = wrap(p.y * height + dy + 30, height + 60) - 30;
    ctx.globalAlpha = .45 + .44 * p.speed;
    if (snow) {
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(x, y, (.65 + 2.55 * p.depth ** 2) * size, 0, tau);
      ctx.fill();
      return;
    }
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle + p.phase + Math.sin(1.7 * angle) + .24 * Math.sin(time * 2.7 + p.speed));
    const scale = ((autumn ? .39 : .49) + .57 * p.depth) * size;
    ctx.scale(scale * (.19 + .81 * Math.abs(Math.sin(angle * 1.6))), scale);
    ctx.fillStyle = autumn ? maples[i % 2] : blossom;
    ctx.fill(autumn ? leaf : petal);
    ctx.strokeStyle = autumn ? '#a94217c0' : '#e9769275';
    ctx.lineWidth = .8;
    ctx.stroke(autumn ? veins : petal);
    ctx.restore();
  }

  function glint(p, i) {
    const night = season === 'winter';
    const pulse = .5 + .5 * Math.cos(p.phase + time * ((night ? 1 : 2.5) + p.speed * 2));
    if (pulse < .48) return;
    const x = p.left + (season === 'summer' ? 5 * Math.sin(p.phase + time * 1.9) : 0);
    const y = p.top + (season === 'summer' ? 2 * Math.cos(p.phase + time * 2) : 0);
    if (x < -10 || x > width + 10 || y < -10 || y > height + 10) return;
    const radius = (1 + 3 * p.depth) * size * (night ? .8 : 1);
    ctx.save();
    ctx.globalAlpha = .91 * pulse ** 7;
    ctx.fillStyle = '#fffef6';
    ctx.translate(x, y);
    ctx.scale(radius, radius);
    if (night || i % 4 === 0) ctx.fill(star);
    else {
      ctx.beginPath();
      ctx.ellipse(0, 0, 1.55, .35, 0, 0, tau);
      ctx.fill();
    }
    ctx.globalAlpha *= .17;
    ctx.beginPath();
    ctx.arc(0, 0, 2.2, 0, tau);
    ctx.fill();
    ctx.restore();
  }

  function draw(now) {
    frame = requestAnimationFrame(draw);
    if (now - last < 32) return;
    if (last) time += Math.min(now - last, 80) / 1000;
    last = now;
    ctx.clearRect(0, 0, width, height);
    for (let i = 0; i < driftCount; i++) drift(particles[i], i);
    for (let i = 0; i < glintCount; i++) glint(particles[i], i);
  }

  function sync() {
    toggle.checked = preference === null ? !reduced.matches : preference === 'true';
    season = document.documentElement.dataset.season;
    if (!toggle.checked || document.hidden || focus?.hidden || !regions[season]) {
      cancelAnimationFrame(frame);
      frame = last = 0;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }
    const bounds = canvas.getBoundingClientRect();
    const art = sky.getBoundingClientRect();
    width = bounds.width;
    height = bounds.height;
    if (!width || !height) return;
    // 动效只需柔和的边缘，避免高分屏每帧重绘整张高分辨率画布。
    const ratio = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(1800000 / (width * height)));
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
    size = Math.min(1.2, Math.max(.69, width / 1440));
    const density = Math.min(1, Math.sqrt(width * height / (1440 * 960)));
    driftCount = Math.round(density * maxDrift[season]);
    glintCount = Math.round(density * maxGlints[season]);
    const bands = regions[season];
    for (let i = 0; i < glintCount; i++) {
      const p = particles[i];
      const [x, y, w, h] = bands[i % bands.length];
      p.left = art.left - bounds.left + art.width * (x + p.x * w);
      p.top = art.top - bounds.top + art.height * (y + p.y * h);
    }
    if (!frame) frame = requestAnimationFrame(draw);
  }

  toggle.addEventListener('change', () => {
    preference = String(toggle.checked);
    try { localStorage.setItem(key, preference); } catch { /* 只在本页生效 */ }
    sync();
  });
  window.addEventListener('storage', event => {
    if (event.key === key || event.key === null) { preference = event.newValue; sync(); }
  });
  reduced.addEventListener('change', sync);
  document.addEventListener('visibilitychange', sync);
  document.addEventListener('season:change', sync);
  if (focus) new MutationObserver(sync).observe(focus, {attributes: true, attributeFilter: ['hidden']});
  const resize = new ResizeObserver(sync);
  resize.observe(canvas);
  resize.observe(sky);
  sync();
})();
