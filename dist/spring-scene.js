import * as THREE from './vendor/three.module.js';
import { createRigCue } from './rig-cue.js';
import { bindSceneLight } from './scene-light.js';

const forest = document.getElementById('forest');
const mount = document.getElementById('world-spring');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const visible = () => forest.dataset.season === 'spring' && !document.hidden && mount.clientWidth && mount.clientHeight;
const paused = () => forest.dataset.state === 'paused';
const asset = name => new URL('./assets/' + name, import.meta.url).href;
const {clamp, damp} = THREE.MathUtils;

let draw, loading, lost = false;
let raf = 0, last = 0, drag = null;
const cue = createRigCue('spring', () =>
  visible() && !lost && !reduced.matches && forest.dataset.state === 'running'
);

async function createScene() {
  const {GLTFLoader} = await import('./vendor/GLTFLoader.js');
  const [pig, creek] = await Promise.all([
    new GLTFLoader().loadAsync(asset('spring-sunlit.glb')),
    new THREE.TextureLoader().loadAsync(asset('spring-creek.webp'))
  ]);
  const head = pig.scene.getObjectByName('Doze');
  const clip = pig.animations[0];
  if (!head || !clip) throw new Error('Missing SpringPig rig or animation');

  // Use the Blender camera for both the skinned mesh and the creek with its contact shadows.
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-3.84, 3.84, 2.56, -2.56, .1, 25);
  camera.position.set(0, 1.94, 10);
  creek.colorSpace = THREE.SRGBColorSpace;
  const stage = new THREE.Mesh(new THREE.PlaneGeometry(7.68, 5.12), new THREE.MeshBasicMaterial({map: creek}));
  stage.position.set(0, 1.94, -3.8);
  const sun = new THREE.DirectionalLight(0xffe6bc, .25);
  sun.position.set(-3, 4, -2.1);
  const sky = new THREE.HemisphereLight(0xfffdfa, 0xffe9d8, .81);
  scene.add(stage, pig.scene, sky, sun);

  // The head and ears settle back into their bind pose. Breathing and petals never skip a beat.
  const mixer = new THREE.AnimationMixer(pig.scene);
  const awake = mixer.clipAction(clip).play();
  const restClip = clip.clone();
  restClip.name = 'Rest';
  restClip.tracks = restClip.tracks.filter(track => {
    if (track.name.endsWith('.morphTargetInfluences')) {
      track.values.fill(1);
      return true;
    }
    return /^(Breath\.|Breeze_)/.test(track.name);
  });
  const rest = mixer.clipAction(restClip).play();
  let nap = Number(paused());
  const renderer = new THREE.WebGLRenderer({antialias: true, powerPreference: 'low-power'});
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const canvas = renderer.domElement;
  canvas.setAttribute('aria-hidden', 'true');
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    lost = true;
    delete mount.dataset.ready;
    stop();
  });
  canvas.addEventListener('webglcontextrestored', () => {
    lost = false;
    sync();
  });
  canvas.addEventListener('pointerdown', e => {
    if (!e.isPrimary || e.button !== 0 || paused()) return;
    drag = {id: e.pointerId, x: e.clientX, y: e.clientY, yaw: 0, pitch: 0};
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', e => {
    if (e.pointerId !== drag?.id) return;
    drag.yaw = clamp((e.clientX - drag.x) / mount.clientWidth, -.115, .115);
    drag.pitch = clamp((e.clientY - drag.y) / mount.clientHeight, -.055, .055);
    if (reduced.matches) sync();
  });
  canvas.addEventListener('lostpointercapture', e => {
    if (drag?.id !== e.pointerId) return;
    drag = null;
    if (reduced.matches) sync();
  });
  mount.replaceChildren(canvas);

  const renderPose = cue.wrapRender(pig.scene, head, () => renderer.render(scene, camera));
  bindSceneLight({
    mount, stage, renderer, sky, rim: sun, nightUrl: asset('spring-creek-night.webp'),
    redraw: () => { if (visible() && !lost) renderPose(); }
  });

  let width, height, density;
  return dt => {
    const w = mount.clientWidth, h = mount.clientHeight, dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (width !== w || height !== h || density !== dpr) {
      width = w;
      height = h;
      density = dpr;
      const aspect = w / h, half = Math.min(2.56, 3.84 / aspect);
      camera.left = -half * aspect;
      camera.right = half * aspect;
      camera.top = half;
      camera.bottom = -half;
      camera.updateProjectionMatrix();
      renderer.setDrawingBufferSize(w, h, dpr);
    }
    const still = reduced.matches;
    const target = Number(paused());
    nap = still || !dt ? target : damp(nap, target, 11, dt);
    awake.setEffectiveWeight(1 - nap);
    rest.setEffectiveWeight(nap);
    if (still) mixer.setTime(0);
    else mixer.update(dt * (paused() ? .44 : forest.dataset.state === 'running' ? 1 : .8));
    // Doze is a free parent bone above HeadTilt. The feet stay locked to the path.
    const yaw = drag?.yaw ?? 0, pitch = (drag?.pitch ?? 0) + nap * .05;
    head.rotation.y = still || !dt ? yaw : damp(head.rotation.y, yaw, 13, dt);
    head.rotation.x = still || !dt ? pitch : damp(head.rotation.x, pitch, 13, dt);
    renderPose();
    mount.dataset.ready = 'true';
    mount.dataset.motionTime = mixer.time.toFixed(2);
    mount.dataset.activity = paused() ? 'rest' : forest.dataset.state;
  };
}

function stop() {
  cue.clear();
  cancelAnimationFrame(raf);
  raf = last = 0;
  drag = null;
}
function frame(now) {
  raf = 0;
  if (!visible() || lost) return stop();
  if (!last || now - last >= 1000 / 30 - 1) {
    draw(last ? Math.min((now - last) / 1000, .1) : 0);
    last = now;
  }
  if (!reduced.matches) raf = requestAnimationFrame(frame);
}
function sync() {
  if (reduced.matches || forest.dataset.state !== 'running') cue.clear();
  if (!visible() || lost) return stop();
  if (!draw) {
    loading ??= createScene().then(render => {
      draw = render;
      sync();
    }).catch(error => {
      console.warn('Spring is using the Blender stills.', error);
      // Keep using the stills until the next visit or a network reconnection.
      const retry = () => {
        document.removeEventListener('season:change', retry);
        window.removeEventListener('online', retry);
        loading = null;
        sync();
      };
      document.addEventListener('season:change', retry);
      window.addEventListener('online', retry);
    });
    return;
  }
  if (paused()) drag = null;
  if (reduced.matches) {
    cancelAnimationFrame(raf);
    raf = last = 0;
    draw(0);
  } else if (!raf) frame(performance.now());
}
new ResizeObserver(sync).observe(mount);
document.addEventListener('season:change', sync);
document.addEventListener('study:state', sync);
document.addEventListener('visibilitychange', sync);
reduced.addEventListener('change', sync);
sync();
