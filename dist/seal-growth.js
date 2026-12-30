import { trackSealProgress } from './seal-progress.js';

// 只在第一次进入夏天时装入。界面与反馈都放在画框内的独立图层。
const forest = document.getElementById('forest');
const focusView = document.getElementById('focus-view');
const isSummer = () => forest.dataset.season === 'summer';
if (isSummer()) mountGrowth();
else document.addEventListener('season:change', function enter() {
  if (!isSummer()) return;
  document.removeEventListener('season:change', enter);
  mountGrowth();
});

function mountGrowth() {
  forest.insertAdjacentHTML('beforeend', `
<aside id="seal-bond" aria-label="小海豹成长档案" hidden>
  <svg height="0" width="0" style="position:absolute" aria-hidden="true">
  <defs>
    <radialGradient id="seal-coral" cx=".32" cy=".2" r=".84" fx=".24" fy=".18">
     <stop stop-color="#ffb5a2"/><stop offset=".38" stop-color="#ff867c"/><stop offset=".76" stop-color="#fe636e"/><stop offset="1" stop-color="#eb4364"/>
    </radialGradient>
    <linearGradient id="seal-pearl" x1="0" y1="0" x2=".28" y2="1">
     <stop stop-color="#fff5df" stop-opacity=".85"/><stop offset=".42" stop-color="#ffb1b1" stop-opacity=".11"/><stop offset="1" stop-color="#bf2850" stop-opacity=".45"/>
    </linearGradient>
    <g id="seal-heart">
     <path d="M21 37.2c-2.8-.2-17.8-11.3-18.7-20.9C1.2 4.4 13 1.2 19.8 8.2l1.2 1.5 1.2-1.5C29 1.2 40.8 4.4 39.7 16.3 38.8 25.9 23.8 37 21 37.2Z" fill="url(#seal-coral)" stroke="url(#seal-pearl)" stroke-width="1.2"/>
     <path d="M6.9 14.3c.4-2.8 2.7-5.1 6.1-5.7" fill="none" stroke="#fff9ef" stroke-width="3.3" stroke-linecap="round" opacity=".8"/>
     <circle cx="6.8" cy="18.2" r="1.1" fill="#ffead5" />
     <path d="M25 9.8q5.5-3.8 10 .8c-3.3-1.4-6.1-1.6-10-.8Z" fill="#fff5e3" opacity=".6"/>
     <path d="M23 33.6c7.1-6.8 12.5-11.1 14.2-16.5-1.6 8.1-9 13.1-14.2 16.5Z" fill="#ffecdb" opacity=".58"/>
    </g>
  </defs>
  </svg>
  <div class="seal-card">
    <svg class="heart" width="27" height="27" viewBox="0 0 42 42" aria-hidden="true"><use href="#seal-heart"/></svg>
    <button id="seal-toggle" type="button" aria-controls="seal-profile" aria-expanded="false">
      <span>亲密度</span><strong></strong><svg aria-hidden="true" class="chev" viewBox="0 0 24 24" width="17" height="17"><path d="m6 9 6 6 6-6"/></svg>
    </button>
    <div id="seal-profile" inert>
      <div class="identity"><b>小海豹</b><span class="rank"></span></div>
      <div class="meter" role="progressbar" aria-label="亲密度" aria-valuemin="0" aria-valuemax="100"
        title="和小海豹一起专注，每满 25 分钟加 5 点，每 100 点升一级">
        <span>亲密度</span><div class="track"><div></div></div><span class="points"><b></b> / 100</span>
      </div>
      <div class="hint"><svg aria-hidden="true" class="line" viewBox="0 0 24 24" width="14" height="14"><rect x="4.3" y="10.1" width="15.4" height="11.2" rx="3"/><path d="M7.25 10V7.45a4.75 4.75 0 1 1 9.5 0V10M12 14.6v2.2"/></svg><span></span></div>
      <button class="splash" type="button" hidden>
        <svg class="line" aria-hidden="true" width="18" height="18" viewBox="0 0 24 24"><path d="M2 14q2.5 2.4 5 0t5 0t5 0t5 0M2 19q2.5 2.4 5 0t5 0t5 0t5 0M12 9V3m-5 7L4 7m13 3 3-3"/></svg>拍水花
      </button>
      <div class="stats">
        <div><svg aria-hidden="true" class="line" viewBox="0 0 24 24" width="16" height="16"><rect x="3" y="5" width="18" height="16" rx="4"/><path d="M7.5 2.5v5M16.5 2.5v5M3 10.5h18M8 15h.4m3.3 0h.4m3.3 0h.4M8 17.8h.4m3.3 0h.4" /></svg>相伴<span><b id="seal-days"></b> 天</span></div>
        <div><svg aria-hidden="true" class="line" viewBox="0 0 24 24" width="16" height="16"><circle cx="12" cy="12" r="9.5"/><path d="M12 6.5V12l3.9 2.2"/></svg><span class="time-label">专注</span><span><b id="seal-hours"></b> 小时 <b id="seal-min"></b> 分</span></div>
        <button type="button" class="pat"><svg aria-hidden="true" class="line" viewBox="0 0 28 28" width="23" height="23"><g transform="rotate(-16 14 15)"><path d="M7.7 14.3V6.8a1.75 1.75 0 1 1 3.5 0v5.3-7.5a1.8 1.8 0 0 1 3.6 0v7.5-6a1.75 1.75 0 0 1 3.5 0v7.3-4a1.7 1.7 0 0 1 3.4 0v7c0 5.4-3.1 8.5-7.8 8.5-3.2 0-5.3-1.6-7.1-4L3.1 15a1.85 1.85 0 0 1 2.9-2.2l2.9 3.9"/></g><path d="M22.8 2.4v4m-2-2h4M25.4 9.2h.1" /></svg>摸摸头</button>
      </div>
    </div>
  </div>
  <div class="response" hidden>
    <div class="gesture" aria-hidden="true"><div class="touch-ring"></div></div>
    <div class="drops" aria-hidden="true"></div>
    <div class="glints" aria-hidden="true"><svg class="heart" width="27" height="27" viewBox="0 0 42 42" aria-hidden="true"><use href="#seal-heart"/></svg><svg class="heart" width="27" height="27" viewBox="0 0 42 42" aria-hidden="true"><use href="#seal-heart"/></svg><svg class="heart" width="27" height="27" viewBox="0 0 42 42" aria-hidden="true"><use href="#seal-heart"/></svg>
   <svg viewBox="0 0 86 82" width="86" height="82" class="gleams"><g fill="#fffbed" stroke="#fff4c292" stroke-width="1">
    <path d="M25 29Q25 37 19 38Q25 39 25 46Q26 39 32 38Q26 37 25 29Z"/>
    <path d="M62 50Q63 56 68 57Q63 58 62 64Q61 58 57 57Q61 56 62 50Z"/>
    <circle cx="56" cy="23" r="2"/><circle cx="21" cy="55" r="1.5"/><circle cx="6" cy="33" r="1.4"/>
   </g></svg>
  </div>
    <div class="thought"><span></span><svg aria-hidden="true" viewBox="0 0 32 28" class="tail"><path d="M0 0Q1 13 14 26Q14 12 30 0Z"/></svg></div>
  </div>
  <span class="sr-only" role="status"></span>
</aside>
  `);
  const root = document.getElementById('seal-bond');
  const get = selector => root.querySelector(selector);
  const toggle = get('#seal-toggle');
  const profile = get('#seal-profile');
  const reply = get('.response');
  const announcement = get('[role=status]');
  const splash = get('.splash');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const palm = get('.pat svg').cloneNode(true);
  palm.classList.add('palm');
  get('.gesture').append(palm);
  let stopReply, expanded = false;

  function render({minutes, days, level, points}) {
    const names = ['初相识', '新朋友', '好朋友', '亲密伙伴'];
    const rank = names[Math.min(4, level) - 1];
    get('#seal-toggle strong').textContent = 'Lv.' + level;
    get('.rank').textContent = 'Lv.' + level + '  ' + rank;
    get('#seal-days').textContent = days;
    get('#seal-hours').textContent = Math.floor(minutes / 60);
    get('#seal-min').textContent = minutes % 60;
    get('.points b').textContent = points;
    get('.meter').setAttribute('aria-valuenow', points);
    get('.track').style.setProperty('--points', points + '%');
    const unlock = level >= 4;
    splash.hidden = !unlock;
    get('.hint').hidden = unlock;
    if (!unlock) {
      const goal = level === 3 ? '解锁「拍水花」' : '成为「' + names[level] + '」';
      const needed = document.createElement('b');
      needed.textContent = 100 - points;
      get('.hint span').replaceChildren('再得 ', needed, ' 点，' + goal);
    }
  }

  function setOpen(open) {
    if (open === expanded) return;
    if (open) endReply();
    expanded = open;
    root.classList.toggle('is-open', open);
    toggle.setAttribute('aria-expanded', String(open));
    if (open) toggle.setAttribute('aria-label', '收起小海豹成长档案');
    else toggle.removeAttribute('aria-label');
    profile.inert = !open;
  }
  function endReply() {
    clearTimeout(stopReply);
    reply.hidden = true;
    get('.drops').replaceChildren();
    announcement.textContent = '';
  }
  // 只在前鳍旁边的浅水上叠加水珠，原海浪和海豹各自继续播放。
  function waterDrops(delay) {
    const water = get('.drops');
    for (let i = 0; i < 13; i++) {
      const drop = document.createElement('i');
      const size = 3 + i % 4;
      drop.style.width = size + 'px';
      water.append(drop);
      const x = (i - 5) * 1.25, height = 3.4 + (i * 7 % 11) * .49;
      const arc = Array.from({length: 13}, (_, j) => {
        const t = j / 12;
        const y = t * (1.3 + i % 3) - height * 4 * t * (1 - t);
        return { transform: 'translate(' + (x * t) + 'cqi,' + y + 'cqi)', opacity: Math.min(1, (1 - t) * 4) };
      });
      drop.animate(arc, {delay: delay + i % 3 * 40, duration: 445 + height * 56, fill: 'forwards'});
    }
  }
  function interact(kind) {
    if (root.hidden || !reply.hidden || (kind === 'splash' && splash.hidden)) return;
    const fromCard = expanded;
    if (fromCard) {
      toggle.focus({preventScroll: true});
      setOpen(false);
    }
    const spray = kind === 'splash';
    const delay = fromCard && !reduced.matches ? 500 : 0;
    reply.dataset.kind = kind;
    reply.style.setProperty('--wait', delay + 'ms');
    const text = spray ? '啪嗒～接住水花！' : '唔～再摸一下嘛';
    get('.thought span').textContent = text;
    announcement.textContent = text;
    reply.hidden = false;
    if (spray && !reduced.matches) waterDrops(delay);
    stopReply = setTimeout(endReply, delay + (reduced.matches ? 3000 : 4400));
  }
  toggle.addEventListener('click', () => setOpen(!expanded));
  get('.pat').addEventListener('click', () => interact('pat'));
  splash.addEventListener('click', () => interact('splash'));
  function outside(event) {
    if (expanded && !root.contains(event.target)) setOpen(false);
  }
  document.addEventListener('pointerdown', outside);
  document.addEventListener('focusin', outside);
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || root.hidden) return;
    if (expanded) {
      setOpen(false);
      toggle.focus({preventScroll: true});
    }
    if (!reply.hidden) endReply();
  });

  // 保留原画布的拖动和指针捕获。只有轻点海豹轮廓内的区域才触发摸头。
  const scene = document.getElementById('world-summer');
  let touch;
  scene.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || root.hidden) return;
    touch = {id: event.pointerId, x: event.clientX, y: event.clientY};
  });
  scene.addEventListener('pointermove', event => {
    if (event.pointerId === touch?.id && Math.hypot(event.clientX - touch.x, event.clientY - touch.y) > 7) touch = null;
  });
  scene.addEventListener('pointercancel', () => { touch = null; });
  scene.addEventListener('pointerup', event => {
    if (touch?.id !== event.pointerId) return;
    const {x, y} = touch;
    touch = null;
    if (Math.hypot(event.clientX - x, event.clientY - y) > 7) return;
    const rect = scene.getBoundingClientRect();
    const u = (x - rect.left) / rect.width, v = (y - rect.top) / rect.height;
    const hit = (cx, cy, rx, ry) => ((u - cx) / rx) ** 2 + ((v - cy) / ry) ** 2 < 1;
    if (hit(.29, .606, .134, .143) || hit(.45, .515, .215, .175) ||
        hit(.47, .69, .08, .061) || hit(.673, .536, .115, .043)) interact('pat');
  });

  // 让出画框给原有的整点提醒和离开检测。
  function sync() {
    root.hidden = !isSummer() || focusView.hidden || document.hidden ||
      !!forest.querySelector('.study-reminder:not([hidden]), #angry-pet:not([hidden])');
    if (root.hidden) {
      touch = null;
      setOpen(false);
      endReply();
    }
  }
  const visibility = new MutationObserver(sync);
  for (const target of [focusView, ...forest.querySelectorAll('.study-reminder, #angry-pet')]) {
    visibility.observe(target, {attributes: true, attributeFilter: ['hidden']});
  }
  document.addEventListener('season:change', sync);
  document.addEventListener('visibilitychange', sync);
  trackSealProgress(render);
  sync();
}
