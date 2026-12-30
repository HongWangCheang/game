import * as THREE from './vendor/three.module.js';

// 只切换同一机位的底图和光照。角色、镜头和动画时钟留在原场景里。
export function bindSceneLight({mount, stage, renderer, sky, rim, nightUrl, redraw}) {
  const day = stage.material.map;
  const spring = mount.id === 'world-spring';
  const daylight = [sky.color.getHex(), sky.groundColor.getHex(), sky.intensity, rim.color.getHex(), rim.intensity];
  const moonlight = spring
    ? [0xc1ccff, 0xffaec2, .62, 0xffc6db, 1.15]
    : [0xbdcaff, 0xffad5f, .6, 0xffbd63, 1.42];
  let night, loading;
  // 角色的光照部分烘焙在贴图里，夜间单独降低曝光。背景已有完整光照。
  stage.material.toneMapped = false;
  function update() {
    const {season, light} = document.documentElement.dataset;
    if (mount.id !== 'world-' + season || mount.dataset.light === light) return;
    const dark = light === 'night';
    if (dark && !night) {
      if (!loading) {
        loading = new THREE.TextureLoader().loadAsync(nightUrl).then(texture => {
          texture.colorSpace = day.colorSpace;
          night = texture;
          update(); // 加载期间可能已经换季或切回白天。
        }).catch(error => {
          loading = null;
          console.warn('夜景暂时不可用，保留当前画面', error);
        });
      }
      return;
    }
    stage.material.map = dark ? night : day;
    const [top, bottom, fill, edge, power] = dark ? moonlight : daylight;
    sky.color.setHex(top);
    sky.groundColor.setHex(bottom);
    sky.intensity = fill;
    rim.color.setHex(edge);
    rim.intensity = power;
    renderer.toneMapping = dark ? THREE.LinearToneMapping : THREE.NoToneMapping;
    renderer.toneMappingExposure = dark ? (spring ? .76 : .86) : 1;
    mount.dataset.light = light;
    if (mount.dataset.ready) redraw();
  }
  document.addEventListener('scene:light', update);
  document.addEventListener('season:change', update);
  window.addEventListener('online', update);
  update();
}
