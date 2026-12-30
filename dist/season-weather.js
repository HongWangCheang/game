/** 页面与画框分层绘制天气，不读取或重置模型、计时器的播放状态。 */
(() => {
  const canvas = document.getElementById('season-weather');
  const sky = document.querySelector('.painted-sky');
  const toggle = document.getElementById('ambient-motion');
  const focus = document.getElementById('focus-view');
  const forest = document.getElementById('forest');
  const ctx = canvas?.getContext('2d');
  if (!ctx || !sky || !toggle) return;

  const overlay = document.createElement('canvas');
  overlay.id = 'weather-foreground';
  overlay.setAttribute('aria-hidden', 'true');
  overlay.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;z-index:1;pointer-events:none';
  forest?.append(overlay);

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
  // 画框和页面各用一组粒子，缩放时保持各自的位置与相位。
  const counts = {rain: [245, 108], rainy: [345, 160], wind: [34, 11], snow: [126, 54], heavy: [360, 165]};
  function createLayer(context, count) {
    const particles = Array.from({length: count}, () => ({
      x: Math.random(), y: Math.random(), depth: Math.random(), speed: Math.random(), phase: Math.random() * tau
    }));
    return {context, particles, width: 0, height: 0, count: 0};
  }
  const page = createLayer(ctx, 360);
  const scene = createLayer(overlay.getContext('2d'), 165);
  let season, weather, night, calm, glintCount;
  let frame = 0, last = 0, time = 0, inView = true;
  const wrap = (value, range) => value - Math.floor(value / range) * range;
  const clamp = value => Math.max(0, Math.min(1, value));

  // 相对画框坐标，柔化落在眼鼻前的粒子，让远处的粒子从动物身后经过。
  const subjects = {
    spring: [[.50, .30, .15, .16], [.50, .53, .24, .45]],
    summer: [[.27, .61, .13, .14], [.44, .56, .34, .25]],
    autumn: [[.51, .42, .14, .16], [.47, .58, .24, .35]],
    winter: [[.50, .36, .14, .16], [.50, .56, .21, .40]]
  };
  function fade(x, y, [cx, cy, rx, ry]) {
    const d = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2;
    return clamp((d - .7) / .64);
  }
  function visibility(x, y, depth) {
    const [head, body] = subjects[season];
    const near = clamp((depth - .54) * 2);
    return fade(x, y, head) * (.8 * near + (1 - .8 * near) * fade(x, y, body));
  }

  // 大雪中靠近镜头的雪片失焦，缓存光斑，避免逐帧模糊整层。
  const flake = document.createElement('canvas');
  flake.width = flake.height = 32;
  const brush = flake.getContext('2d');
  const blur = brush.createRadialGradient(16, 16, 0, 16, 16, 16);
  blur.addColorStop(0, '#fff');
  blur.addColorStop(.52, '#ffffff8c');
  blur.addColorStop(1, '#ffffff00');
  brush.fillStyle = blur;
  brush.fillRect(0, 0, 32, 32);

  function drift(layer, p, i) {
    const {context: ctx, width, height, size} = layer;
    const snow = season === 'winter', autumn = season === 'autumn';
    const depth = (.5 + .85 * p.depth) * size;
    const angle = p.phase + time * (.58 + .4 * p.speed);
    let dx = (snow ? 10 : autumn ? 29 : -41) * depth * time + (snow ? 13 : 44) * Math.sin(angle) + 14 * Math.cos(.45 * time + p.phase);
    let dy = (snow ? 31 : autumn ? 47 : 38) * depth * time + (snow ? 3 : 12) * Math.sin(angle * 1.7);
    if (weather === 'wind') {
      dx += depth * (56 * time + 50 * Math.sin(.73 * time));
      dy += depth * 21 * Math.cos(angle * 1.9);
    } else if (weather === 'heavy') {
      dx -= depth * (107 * time + 24 * Math.sin(1.13 * time));
      dy += depth * 49 * time;
    }
    const x = wrap(p.x * width + dx + 30, width + 60) - 30;
    const y = wrap(p.y * height + dy + 30, height + 60) - 30;
    ctx.globalAlpha = .45 + .44 * p.speed;
    if (layer === scene) ctx.globalAlpha *= visibility(x / width, y / height, p.depth);
    if (weather !== 'sunny' && night) ctx.globalAlpha *= .75;
    if (snow) {
      const r = (.65 + 2.55 * p.depth ** 2) * size;
      if (weather !== 'sunny' && p.depth > .78) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(-.64);
        const w = r * (weather === 'heavy' ? 3.2 : 1.9);
        ctx.drawImage(flake, -w, -r * 1.55, w * 2, r * 3.1);
        ctx.restore();
      } else {
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(x, y, r, 0, tau);
        ctx.fill();
      }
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
    const {width, height, size} = page;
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

  // 涟漪只落在溪流、浅海与小路的积水处，避开脚下和画框工具。
  const puddles = {
    spring: [[.06, .69, .12, .07], [.69, .83, .13, .11], [.24, .93, .41, .05]],
    summer: [[.81, .48, .16, .32], [.68, .69, .18, .16], [.5, .82, .29, .14], [.04, .30, .20, .09]],
    autumn: [[.19, .90, .54, .08], [.68, .75, .11, .13], [.13, .78, .09, .09]]
  };
  function ripples() {
    const {context: ctx, width, height, size, particles} = scene;
    const bands = puddles[season];
    if (!bands) return;
    const total = season === 'summer' ? 14 : 6;
    for (let i = 0; i < total; i++) {
      const p = particles[i];
      const cycle = time * (.53 + .34 * p.speed) + p.phase;
      const t = (cycle % 1) * 2;
      if (t >= 1) continue;
      const n = Math.floor(cycle);
      const [x, y, w, h] = bands[(n + i) % bands.length];
      const u = x + w * ((p.x + n * .618) % 1);
      const v = y + h * ((p.y + n * .415) % 1);
      const r = (2 + 17 * t * (.66 + .42 * p.depth)) * size * v;
      ctx.globalAlpha = .52 * (1 - t) ** 1.4;
      ctx.lineWidth = size * .85;
      ctx.beginPath();
      ctx.ellipse(u * width, v * height, r, r * .22, 0, 0, tau);
      ctx.stroke();
    }
  }

  function rain(layer) {
    const {context: ctx, width, height, size, particles, count} = layer;
    const summer = season === 'summer';
    const tilt = (layer === scene ? (summer ? .22 : .32) : .52);
    ctx.strokeStyle = night ? '#c2daff' : '#f4fbff';
    for (let i = 0; i < count; i++) {
      const p = particles[i];
      const scale = size * (.44 + .8 * p.depth);
      const fall = time * scale * ((summer ? 520 : 390) + 115 * p.speed);
      const slope = tilt + .06 * p.speed;
      const x = wrap(p.x * width - fall * slope + 28, width + 56) - 28;
      const y = wrap(p.y * height + fall + 32, height + 64) - 32;
      const length = (summer ? 22 : 17) * scale;
      ctx.globalAlpha = .14 + .26 * p.depth;
      if (layer === scene) ctx.globalAlpha *= visibility(x / width, y / height, p.depth);
      ctx.lineWidth = .4 + .57 * scale;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + length * slope, y - length);
      ctx.stroke();
    }
    if (layer === scene) ripples();
  }

  function haze(layer) {
    const {context: ctx, width, height} = layer;
    const mist = weather === 'mist';
    ctx.save();
    ctx.scale(width, height * .38);
    ctx.globalAlpha = mist ? .14 : .075;
    for (let i = 0; i < 2; i++) {
      const x = (i ? .84 : .14) + .09 * Math.sin(.22 * time + i * 1.9);
      const y = mist ? 1.26 : .48;
      const cloud = ctx.createRadialGradient(x, y, 0, x, y, .43);
      cloud.addColorStop(0, night ? '#a9bdde' : '#f5faff');
      cloud.addColorStop(1, 'transparent');
      ctx.fillStyle = cloud;
      ctx.fillRect(x - .43, y - .43, .86, .86);
    }
    ctx.restore();
  }

  function render(layer) {
    layer.context.clearRect(0, 0, layer.width, layer.height);
    if (calm) return haze(layer);
    if (weather === 'rain' || weather === 'rainy') return rain(layer);
    for (let i = 0; i < layer.count; i++) drift(layer, layer.particles[i], i);
  }

  function draw(now) {
    frame = requestAnimationFrame(draw);
    if (now - last < (calm ? 80 : 32)) return;
    if (last) time += Math.min(now - last, 100) / 1000;
    last = now;
    render(page);
    for (let i = 0; i < glintCount; i++) glint(page.particles[i], i);
    if (!overlay.hidden) render(scene);
  }

  function fit(layer, bounds, count) {
    const {width, height} = bounds;
    const {context} = layer;
    const inner = layer === scene;
    const area = width * height;
    const ratio = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt((inner ? 720000 : 1800000) / area));
    const w = Math.round(width * ratio), h = Math.round(height * ratio);
    if (context.canvas.width !== w || context.canvas.height !== h) {
      context.canvas.width = w;
      context.canvas.height = h;
    }
    context.setTransform(w / width, 0, 0, h / height, 0, 0);
    layer.width = width;
    layer.height = height;
    layer.size = Math.min(1.2, Math.max(.69, width / (inner ? 880 : 1440)));
    const density = Math.min(1, Math.sqrt(area / (inner ? 775 * 520 : 1440 * 960)));
    layer.count = Math.round(density * count);
    return density;
  }

  function sync() {
    toggle.checked = preference === null ? !reduced.matches : preference === 'true';
    const data = document.documentElement.dataset;
    season = data.season;
    weather = data.weather || 'sunny';
    night = data.light === 'night';
    calm = weather === 'cloudy' || weather === 'mist';
    const bounds = canvas.getBoundingClientRect();
    const enabled = toggle.checked && !document.hidden && !focus?.hidden && regions[season] && bounds.width && bounds.height;
    overlay.hidden = !enabled || !inView || !forest || !scene.context || weather === 'sunny';
    if (overlay.hidden && overlay.width) overlay.width = 0;
    if (!enabled) {
      cancelAnimationFrame(frame);
      frame = last = 0;
      ctx.clearRect(0, 0, page.width, page.height);
      return;
    }
    const sunny = weather === 'sunny';
    const snowless = season === 'winter' && !night;
    const [outer, inner] = counts[weather] || [0, 0];
    const density = fit(page, bounds, sunny && !snowless ? maxDrift[season] : outer);
    if (!overlay.hidden) {
      const box = overlay.getBoundingClientRect();
      if (box.width && box.height) fit(scene, box, inner);
      else overlay.hidden = true;
    }
    glintCount = sunny ? Math.round(density * maxGlints[season]) : 0;
    const art = sky.getBoundingClientRect();
    const bands = regions[season];
    for (let i = 0; i < glintCount; i++) {
      const p = page.particles[i];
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
  document.addEventListener('scene:weather', sync);
  document.addEventListener('scene:light', sync);
  if (focus) new MutationObserver(sync).observe(focus, {attributes: true, attributeFilter: ['hidden']});
  const resize = new ResizeObserver(sync);
  resize.observe(canvas);
  resize.observe(sky);
  if (forest) {
    resize.observe(forest);
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(([entry]) => {
        if (inView === entry.isIntersecting) return;
        inView = entry.isIntersecting;
        sync();
      }).observe(forest);
    }
  }
  sync();
})();
