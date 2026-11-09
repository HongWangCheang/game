/**
 * Spring uses two pre-rendered Blender camera layers, not a live 3D mesh.
 * The native particle fur, lighting and contact shadows survive this presentation.
 * Both 1440×960 layers share the same camera and centre-cover projection.
 * Camera composition: character centre x=.50, head near y=.15, feet near y=.93.
 * The garden plate includes the pig's contact shadow; the pig plate is RGBA.
 */
const forest = document.getElementById('forest');
const mount = document.getElementById('world-spring');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const SOURCE = Object.freeze({ width: 1440, height: 960, footX: .50, footY: .916, pigWidth: .47 });
const isSpring = () => forest?.dataset.season === 'spring';
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

let canvas, context, garden, pig, loading;
let width = 0, height = 0, pixelRatio = 1;
let frameId = 0, previous = 0, lastPaint = 0, elapsed = 0;
let running = forest?.dataset.state === 'running';
let dragging = false, pointerStartX = 0, pointerStartY = 0;
let dragStartX = 0, dragStartY = 0, dragX = 0, dragY = 0, targetX = 0, targetY = 0;

function projection() {
  const scale = Math.max(width / SOURCE.width, height / SOURCE.height);
  const projectedWidth = SOURCE.width * scale;
  const projectedHeight = SOURCE.height * scale;
  return {
    width: projectedWidth,
    height: projectedHeight,
    x: (width - projectedWidth) / 2,
    y: (height - projectedHeight) / 2
  };
}

function draw() {
  if (!context || !garden || !pig || !width || !height || !isSpring() || document.hidden) return;
  const rect = projection();
  const maximumDrag = rect.width * .006;
  const x = clamp(dragX, -maximumDrag, maximumDrag);
  const y = clamp(dragY, -maximumDrag * .5, maximumDrag * .5);
  const motion = reducedMotion.matches ? 0 : 1;
  const breath = Math.sin(elapsed * (running ? 1.8 : 1.25)) * (running ? .003 : .0025) * motion;
  const sway = running ? Math.sin(elapsed * 1.35) * .0035 * motion : 0;

  // Normal landscape frames preserve the exact native cover mapping. At the
  // narrow two-column breakpoint, trim at most 10% of the foreground scale,
  // anchored at its feet, so neither arm is cropped and the shadow stays close.
  const fit = clamp(width * .92 / (rect.width * SOURCE.pigWidth), .9, 1);
  const footX = rect.x + rect.width * SOURCE.footX;
  const footY = rect.y + rect.height * SOURCE.footY;
  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  context.clearRect(0, 0, width, height);
  // Keep the plate covering every edge while the foreground gets a few pixels
  // of parallax. A cover-fitted axis has no spare pixels on which to slide.
  const gardenX = clamp(rect.x + x * .22, width - rect.width, 0);
  const gardenY = clamp(rect.y + y * .22, height - rect.height, 0);
  context.drawImage(garden, gardenX, gardenY, rect.width, rect.height);
  context.save();
  context.translate(footX + x, footY + y * .65);
  context.rotate(sway);
  context.scale(fit * (1 + breath * .30), fit * (1 + breath));
  context.drawImage(pig, rect.x - footX, rect.y - footY, rect.width, rect.height);
  context.restore();
  mount.dataset.motionTime = elapsed.toFixed(2);
}

function stop() {
  cancelAnimationFrame(frameId);
  frameId = 0;
  previous = 0;
  lastPaint = 0;
  dragging = false;
  targetX = targetY = 0;
}

function frame(now) {
  frameId = 0;
  if (!isSpring() || document.hidden || !width || !height || !garden || !pig) return;
  const dt = previous ? Math.min((now - previous) / 1000, .05) : 0;
  previous = now;
  elapsed += dt;
  const easing = 1 - Math.exp(-dt * 6);
  dragX += (targetX - dragX) * easing;
  dragY += (targetY - dragY) * easing;
  if (!lastPaint || now - lastPaint >= 1000 / 30) {
    draw();
    lastPaint = now;
  }
  if (!reducedMotion.matches) frameId = requestAnimationFrame(frame);
}

function resume() {
  if (!garden || !pig || !isSpring() || document.hidden || !width || !height) return;
  if (reducedMotion.matches) { draw(); return; }
  if (!frameId) {
    previous = 0;
    frameId = requestAnimationFrame(frame);
  }
}

function resize() {
  if (!canvas) return;
  const nextWidth = mount.clientWidth;
  const nextHeight = mount.clientHeight;
  const nextRatio = Math.min(window.devicePixelRatio || 1, 2);
  if (width !== nextWidth || height !== nextHeight || pixelRatio !== nextRatio) {
    width = nextWidth;
    height = nextHeight;
    pixelRatio = nextRatio;
    // The canvas is absolutely positioned with CSS width/height:100%, so these
    // backing-store dimensions cannot resize its parent or loop ResizeObserver.
    canvas.width = Math.max(1, Math.round(width * pixelRatio));
    canvas.height = Math.max(1, Math.round(height * pixelRatio));
    dragX = dragY = targetX = targetY = 0;
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
  }
  draw();
  resume();
}

function loadImage(path) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Could not load spring camera layer: ${path}`));
    image.src = new URL(path, import.meta.url).href;
  });
}

function createCanvas() {
  if (canvas) return;
  canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  context = canvas.getContext('2d', { alpha: false });
  if (!context) throw new Error('Canvas 2D is unavailable');
  mount.appendChild(canvas);
  new ResizeObserver(resize).observe(mount);
  window.addEventListener('resize', resize);

  canvas.addEventListener('pointerdown', event => {
    if (!garden || !pig || !isSpring()) return;
    dragging = true;
    pointerStartX = event.clientX;
    pointerStartY = event.clientY;
    dragStartX = targetX;
    dragStartY = targetY;
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', event => {
    if (!dragging) return;
    const maximumDrag = projection().width * .006;
    targetX = clamp(dragStartX + (event.clientX - pointerStartX) * .06, -maximumDrag, maximumDrag);
    targetY = clamp(dragStartY + (event.clientY - pointerStartY) * .04, -maximumDrag * .5, maximumDrag * .5);
    if (reducedMotion.matches) {
      // Direct, user-controlled movement has no automatic easing or animation.
      dragX = targetX;
      dragY = targetY;
      draw();
    } else resume();
  });
  const release = () => {
    dragging = false;
    targetX = targetY = 0;
    if (reducedMotion.matches) { dragX = dragY = 0; draw(); }
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('lostpointercapture', release);
  resize();
}

function syncSeason() {
  if (!isSpring()) { stop(); return; }
  if (garden && pig) { resize(); resume(); return; }
  if (loading) return;
  mount.dataset.ready = 'false';
  mount.dataset.activity = running ? 'learning' : 'resting';
  mount.dataset.presentation = 'blender-camera-layers';
  loading = Promise.all([
    loadImage('./assets/spring-garden-framed.jpeg?v=framed-eye-20261109'),
    loadImage('./assets/spring-pig-framed.png?v=framed-eye-20261109')
  ]).then(([background, character]) => {
    if ([background, character].some(image => image.naturalWidth !== SOURCE.width || image.naturalHeight !== SOURCE.height)) {
      throw new Error('Spring camera layers must share the full 1440×960 render frame');
    }
    garden = background;
    pig = character;
    createCanvas();
    resize();
    mount.dataset.ready = 'true';
    // A completed request may belong to a season the user has already left.
    // resume() checks the current season and visibility before scheduling work.
    resume();
  }).catch(error => {
    stop();
    garden = pig = null;
    mount.dataset.ready = 'false';
    console.warn('Spring layers unavailable; showing the native Blender poster.', error);
    // A later visit can retry; the camera-matched poster stays visible meanwhile.
    loading = null;
  });
}

if (forest && mount) {
  document.addEventListener('season:change', syncSeason);
  document.addEventListener('visibilitychange', () => document.hidden ? stop() : syncSeason());
  document.addEventListener('study:state', event => {
    running = event.detail.status === 'running';
    mount.dataset.activity = running ? 'learning' : 'resting';
    if (isSpring()) { draw(); resume(); }
  });
  reducedMotion.addEventListener('change', () => {
    stop();
    dragX = dragY = 0;
    draw();
    resume();
  });
  syncSeason();
}
