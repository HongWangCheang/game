// 页内桌宠、离开提醒和 Mac 桌宠共用透明动画。网页和客户端均从脚本目录读取素材。
(() => {
  const root = new URL('assets/', document.currentScript.src);
  const names = Object.freeze({ spring: '小猪', summer: '小海豹', autumn: '小狐狸', winter: '小企鹅' });
  const penguin = { walk: 7, sit: 10, angry: 8 };
  const assets = new Map();

  function image(file) {
    if (!assets.has(file)) {
      const img = new Image();
      const ready = new Promise((resolve, reject) => {
        img.onload = () => resolve(img);
        img.onerror = () => { assets.delete(file); reject(new Error('桌宠动画加载失败 ' + file)); };
        img.src = new URL(file, root).href;
      });
      assets.set(file, ready);
    }
    return assets.get(file);
  }

  async function load(season) {
    if (season !== 'winter') return { atlas: await image('pets/' + season + '.webp') };
    const clips = Object.keys(penguin);
    const images = await Promise.all(clips.map(clip => image('pet-' + clip + '.webp')));
    return Object.fromEntries(clips.map((clip, i) => [clip, images[i]]));
  }

  // 外部沿用原来的 24 fps 时序。春秋的 12 列图集依次为 84 帧陪伴、
  // 12 帧入睡、24 帧浅眠和 24 帧提醒。用同一段入睡动画倒放唤醒。
  function rigFrame(clip, frame, tick) {
    if (clip === 'walk') return Math.floor(tick / 2);
    if (clip === 'sit') return frame < 12 ? 84 + frame : 96 + Math.floor((frame - 12) / 2);
    return frame < 11 ? 120 + Math.floor(frame / 2) : 126 + Math.floor((frame - 11) * 18 / 37);
  }

  // 海豹使用原场景的 24 帧睁眼动作，学习时偶尔眨眼，休息时安静合眼。
  function sealFrame(clip, frame, tick) {
    if (clip === 'sit') return Math.max(0, 23 - Math.round(frame * 23 / 11));
    if (clip === 'angry') return 23;
    return Math.min(23, Math.abs(tick - 84) * 5);
  }

  function create(canvas) {
    const ctx = canvas.getContext('2d');
    let season, sheets, clip = 'sit', frame = 11, tick = 0;
    let lastIndex = -1, lastImage;

    function paint(pose = clip, still) {
      if (!sheets) return;
      const seal = season === 'summer';
      const source = sheets[pose] || sheets.atlas;
      const columns = season === 'winter' ? penguin[pose] : seal ? 6 : 12;
      const index = still ?? (season === 'winter' ? frame : seal ? sealFrame(clip, frame, tick) : rigFrame(clip, frame, tick));
      const nudge = seal && pose === 'angry' ? -Math.round(6 * Math.sin(frame * Math.PI / 12) ** 2) : 0;
      if (lastImage === source && lastIndex === index && !seal) return;
      lastImage = source;
      lastIndex = index;
      const size = source.naturalWidth / columns;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(source, index % columns * size, Math.floor(index / columns) * size,
        size, size, 0, nudge, canvas.width, canvas.height);
    }

    async function setSeason(next) {
      if (!Object.hasOwn(names, next)) return;
      if (season === next && sheets) return;
      season = next;
      sheets = lastImage = null;
      tick = 0;
      canvas.dataset.season = next;
      canvas.setAttribute('aria-label', names[next]);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      try {
        const ready = await load(next);
        if (season !== next) return;
        sheets = ready;
        paint();
      } catch (error) {
        if (season !== next) return;
        console.warn(error);
        ctx.textAlign = 'center';
        ctx.font = '96px sans-serif';
        ctx.fillText({ spring: '🐷', summer: '🦭', autumn: '🦊', winter: '🐧' }[next], canvas.width / 2, canvas.height * .76);
      }
    }

    function draw(nextClip, nextFrame) {
      if (nextClip !== clip) tick = 0;
      else if (frame !== nextFrame) tick = (tick + 1) % 168;
      clip = nextClip;
      frame = nextFrame;
      paint();
    }
    // 用原图集做短动作，不改变常规播放队列、画布位置和朝向。
    function drawCue(kind, seconds) {
      const rest = kind === 'rest', tap = kind === 'tap';
      const t = Math.max(0, seconds);
      if (season === 'winter') {
        if (rest && t >= 2 / 3) {
          const i = Math.floor((t - 2 / 3) * 22.56);
          paint('sit', i < 12 ? i : 12 + (i - 12) % 48);
        } else {
          paint('walk', Math.floor(t * (tap ? 29 : 24) + (rest ? 12 : 0)) % 28);
        }
      } else if (season === 'summer') {
        const close = rest ? Math.min(1, (t - .31) / .59)
          : Math.min(1, (t - .15) / .23, (.9 - t) / .47);
        paint('walk', Math.round(23 * (1 - Math.max(0, close))));
      } else if (rest) {
        const i = Math.floor(Math.max(0, t - .31) * 18);
        paint('sit', i < 12 ? 84 + i : 96 + Math.floor((i - 12) / 2) % 24);
      } else {
        paint('walk', Math.floor((2.12 + t * (tap ? 1.4 : .9)) * 12) % 84);
      }
    }
    return { setSeason, draw, drawCue };
  }
  window.SenliPet = Object.freeze({ names, create });
})();
