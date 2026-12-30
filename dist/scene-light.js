import * as THREE from './vendor/three.module.js';

// 只切换同一机位的底图和光照。角色、镜头和动画时钟留在原场景里。
export function bindSceneLight({mount, stage, renderer, sky, rim, nightUrl, redraw}) {
  const day = stage.material.map;
  const spring = mount.id === 'world-spring';
  const daylight = [sky.color.getHex(), sky.groundColor.getHex(), sky.intensity, rim.color.getHex(), rim.intensity];
  const moonlight = spring
    ? [0xc1ccff, 0xffaec2, .62, 0xffc6db, 1.15]
    : [0xbdcaff, 0xffad5f, .6, 0xffbd63, 1.42];
  const overcast = [0xdbe7ff, 0xffede4, sky.intensity, 0xd8e5fc, .05];
  const maps = new Map([['sunny', day]]);
  const loading = new Set();
  // 角色的光照部分烘焙在贴图里，夜间单独降低曝光。背景已有完整光照。
  stage.material.toneMapped = false;
  function update() {
    const {season, light, weather = 'sunny'} = document.documentElement.dataset;
    if (mount.id !== 'world-' + season) return;
    const dark = light === 'night';
    const kind = dark ? 'night' : weather;
    if (!maps.has(kind)) {
      if (loading.has(kind)) return;
      loading.add(kind);
      const url = dark ? nightUrl : new URL('./assets/weather/' + season + '-' + kind + '-scene.webp', import.meta.url).href;
      new THREE.TextureLoader().loadAsync(url).then(texture => {
        loading.delete(kind);
        texture.colorSpace = day.colorSpace;
        maps.set(kind, texture);
        update(); // 只显示当前选择，忽略晚到的旧请求。
      }).catch(error => {
        loading.delete(kind);
        console.warn('外景暂时不可用，保留当前画面', error);
      });
      return;
    }
    if (mount.dataset.light === light && stage.material.map === maps.get(kind)) return;
    stage.material.map = maps.get(kind);
    const rain = kind === 'rain';
    const [top, bottom, fill, edge, power] = dark ? moonlight : rain ? overcast : daylight;
    sky.color.setHex(top);
    sky.groundColor.setHex(bottom);
    sky.intensity = fill;
    rim.color.setHex(edge);
    rim.intensity = power;
    renderer.toneMapping = dark || rain ? THREE.LinearToneMapping : THREE.NoToneMapping;
    renderer.toneMappingExposure = dark ? (spring ? .76 : .86) : rain ? .90 : 1;
    mount.dataset.light = light;
    if (mount.dataset.ready) redraw();
  }
  document.addEventListener('scene:light', update);
  document.addEventListener('scene:weather', update);
  document.addEventListener('season:change', update);
  window.addEventListener('online', update);
  update();
}
