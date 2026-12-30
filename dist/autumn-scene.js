// Blender's orthographic camera covers 1536 × 1024 design pixels at 200 px/unit.
// The fox, curled tail, eyelids and maple leaves are meshes in one animated GLB.
// The meadow and contact shadows were rendered separately with the same camera.
import * as THREE from './vendor/three.module.js';
import { createRigCue } from './rig-cue.js';
import { bindSceneLight } from './scene-light.js';

const forest = document.getElementById('forest');
const mount = document.getElementById('world-autumn');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const active = () => forest.dataset.season === 'autumn' && !document.hidden && mount.clientWidth && mount.clientHeight;
const asset = name => new URL('./assets/' + name, import.meta.url).href;
const clamp = THREE.MathUtils.clamp;
const paused = () => forest.dataset.state === 'paused';

let view, loading, failed = false, contextLost = false;
let raf = 0, last = 0;
let pointer = null, startX = 0, startY = 0, lookX = 0, lookY = 0;
const cue = createRigCue('autumn', () =>
  active() && !contextLost && !failed && !reduced.matches && forest.dataset.state === 'running'
);

function release() {
  pointer = null;
  lookX = lookY = 0;
}
function stop() {
  cue.clear();
  cancelAnimationFrame(raf);
  raf = last = 0;
  release();
}

async function loadScene() {
  const { GLTFLoader } = await import('./vendor/GLTFLoader.js');
  const [file, photo] = await Promise.all([
    new GLTFLoader().loadAsync(asset('autumn-fox.glb')),
    new THREE.TextureLoader().loadAsync(asset('autumn-meadow.webp'))
  ]);
  const character = file.scene;
  const doze = character.getObjectByName('Doze');
  const clip = file.animations[0];
  if (!doze || !clip) throw new Error('Missing fox animation or head pivot');
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-3.84, 3.84, 2.56, -2.56, .1, 25);
  camera.position.set(0, 1.94, 10);
  photo.colorSpace = THREE.SRGBColorSpace;
  const stage = new THREE.Mesh(new THREE.PlaneGeometry(7.68, 5.12), new THREE.MeshBasicMaterial({map: photo}));
  stage.position.set(0, 1.94, -3.8);
  const rim = new THREE.DirectionalLight(0xffe8b7, .75);
  rim.position.set(-3, 4, -2.1);
  const sky = new THREE.HemisphereLight(0xfffcf6, 0xffdbbc, .86);
  scene.add(stage, character, sky, rim);

  const mixer = new THREE.AnimationMixer(character);
  const awake = mixer.clipAction(clip).play();
  // Crossfade the same bindings. Lids close, head and ears settle, breathing continues.
  const restClip = clip.clone();
  restClip.name = 'Rest';
  for (const track of restClip.tracks) {
    if (track.name.endsWith('.morphTargetInfluences')) track.values.fill(1);
    else if (!/^(Breath|Breeze_)/.test(track.name)) {
      const stride = track.getValueSize();
      for (let i = stride; i < track.values.length; i++) track.values[i] = track.values[i % stride];
    }
  }
  const rest = mixer.clipAction(restClip).play();
  const renderer = new THREE.WebGLRenderer({antialias: true, powerPreference:'low-power'});
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  const canvas = renderer.domElement;
  canvas.setAttribute('aria-hidden', 'true');
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    contextLost = true;
    delete mount.dataset.ready;
    stop();
  });
  canvas.addEventListener('webglcontextrestored', () => {
    contextLost = false;
    sync();
  });
  canvas.addEventListener('pointerdown', e => {
    if (!e.isPrimary || e.button !== 0 || reduced.matches || paused()) return;
    pointer = e.pointerId;
    startX = e.clientX;
    startY = e.clientY;
    canvas.setPointerCapture(pointer);
  });
  canvas.addEventListener('pointermove', e => {
    if (e.pointerId !== pointer) return;
    lookX = clamp((e.clientX - startX) / mount.clientWidth, -.18, .18);
    lookY = clamp((e.clientY - startY) / mount.clientHeight, -.075, .075);
  });
  for (const type of ['lostpointercapture','pointercancel','pointerup']) canvas.addEventListener(type, release);
  mount.replaceChildren(canvas);

  const renderPose = cue.wrapRender(character, doze, () => renderer.render(scene, camera));
  bindSceneLight({
    mount, stage, renderer, sky, rim, nightUrl: asset('autumn-meadow-night.webp'),
    redraw: () => { if (active() && !contextLost) renderPose(); }
  });
  let width = 0, height = 0, nap = Number(paused());
  return function draw(dt) {
    const w = mount.clientWidth, h = mount.clientHeight;
    if (width !== w || height !== h) {
      width = w; height = h;
      const aspect = w / h;
      const half = Math.min(2.56, 3.84 / aspect);
      // Bias the crop slightly towards the tail at portrait-tablet widths.
      camera.position.x = -.32 * clamp((1 - aspect) * 4, 0, 1);
      camera.left = -half * aspect;
      camera.right = half * aspect;
      camera.top = half;
      camera.bottom = -half;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    }
    const target = Number(paused());
    const still = reduced.matches;
    nap = still || dt === 0 ? target : THREE.MathUtils.damp(nap, target, 10, dt);
    awake.setEffectiveWeight(1 - nap);
    rest.setEffectiveWeight(nap);
    if (still) mixer.setTime(0);
    else mixer.update(dt * (forest.dataset.state === 'running' ? 1 : paused() ? .43 : .8));
    const ease = still ? 1 : 1 - Math.exp(-13 * dt);
    doze.rotation.y += (lookX - doze.rotation.y) * ease;
    doze.rotation.x += (lookY + nap * .092 - doze.rotation.x) * ease;
    renderPose();
    mount.dataset.ready = 'true';
    mount.dataset.motionTime = mixer.time.toFixed(2);
    mount.dataset.activity = paused() ? 'rest' : forest.dataset.state;
  };
}

function frame(now) {
  raf = 0;
  if (!active() || contextLost) return stop();
  if (!last || now - last >= 1000 / 30 - 1) {
    view(last ? Math.min((now - last) / 1000, .1) : 0);
    last = now;
  }
  if (!reduced.matches) raf = requestAnimationFrame(frame);
}
function sync() {
  if (reduced.matches || forest.dataset.state !== 'running') cue.clear();
  if (!active() || contextLost || failed) return stop();
  if (!view) {
    loading ??= loadScene().then(draw => {
      view = draw;
      sync();
    }).catch(error => {
      failed = true;
      console.warn('Autumn uses the Blender stills on this device.', error);
    });
    return;
  }
  if (paused() || reduced.matches) release();
  if (reduced.matches) stop();
  if (!raf) frame(performance.now());
}
new ResizeObserver(sync).observe(mount);
document.addEventListener('season:change', sync);
document.addEventListener('study:state', sync);
document.addEventListener('visibilitychange', sync);
reduced.addEventListener('change', sync);
sync();
