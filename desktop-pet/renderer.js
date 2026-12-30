// 学习、休息与提醒的时间线由四季桌宠共用，换季只切换绘制素材。
const FPS = 24, SIT_DOWN_END = 11;
const ANGRY_LOOP_START = 11, ANGRY_END = 47;
const canvas = document.getElementById('pet');
const bubble = document.getElementById('bubble');
const ctx = canvas.getContext('2d', { willReadFrequently: true });
const player = window.SenliPet.create(canvas);
let mode = 'idle', clip = 'sit', frame = SIT_DOWN_END, queue = [];
let dragging = null, bubbleTimer = 0;
const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)');
const reminderUI = window.SenliReminder?.create(document.body, { small: true, onAction: replyReminder });
let reminder = null, closeTimer = 0;

function closeReminder() {
  if (!reminder) return;
  clearTimeout(closeTimer);
  // 提醒时已坐下的桌宠仅在继续学习时起身，点休息后保持坐姿。
  if (reminder.kind === 'rest' && mode === 'studying' && !reduced?.matches && performance.now() - reminder.start >= 1000) {
    wakeUp();
  }
  reminder = null;
  reminderUI.close();
  // 按钮消失后即便鼠标没有移动，也不挡住下面的窗口。
  if (!dragging && !ignoring) { ignoring = true; window.pet.ignoreMouse(true); }
}

function replyReminder(action) {
  if (!reminder || reminder.answered) return;
  window.pet.replyReminder(reminder.id, action);
  if (action === 'dismiss') return closeReminder();
  reminder.answered = true;
  reminderUI.respond(action);
  if (action === 'tap') {
    reminder.kind = 'tap';
    reminder.start = performance.now();
  }
  closeTimer = setTimeout(closeReminder, 2000);
}

window.pet.onReminder?.(detail => {
  if (detail.cancel) {
    if (reminder?.id === detail.id) closeReminder();
    return;
  }
  if (!reminderUI || mode === 'angry' || detail.season !== canvas.dataset.season) {
    window.pet.replyReminder(detail.id, 'dismiss');
    return;
  }
  closeReminder();
  clearTimeout(bubbleTimer);
  bubble.classList.remove('show');
  reminder = { id: detail.id, kind: detail.rest ? 'rest' : 'cheer', start: performance.now() };
  reminderUI.show(detail);
});

function play(steps) { queue = steps; [clip, frame] = steps[0]; }
function wakeUp() { play([['sit', SIT_DOWN_END, 0, false], ['walk', 0, 27, true]]); }
function sitAndRest() { play([['sit', 0, SIT_DOWN_END, false], ['sit', SIT_DOWN_END, 59, true]]); }

function say(text) {
  bubble.textContent = text;
  bubble.classList.add('show');
  clearTimeout(bubbleTimer);
  bubbleTimer = setTimeout(() => bubble.classList.remove('show'), 2600);
}

// walk 是原地播放的陪伴动画，切换动作和换季都不改变窗口坐标。
function setMode(next) {
  mode = next;
  if (next === 'idle') {
    play(canvas.dataset.season === 'winter' ? [['sit', SIT_DOWN_END, 59, true]] : [['walk', 0, 27, true]]);
  } else if (next === 'sit') {
    if (clip === 'walk' && reminder?.kind !== 'rest') sitAndRest();
    else play([['sit', SIT_DOWN_END, 59, true]]);
  } else if (next === 'study' || next === 'studying') {
    if (clip === 'angry') play([['walk', 0, 27, true]]);
    else if (clip !== 'walk') wakeUp();
  }
}

// 只有网站进入学习状态，才处理离开检测的提醒。
// 学习时摄像头看不到你：桌宠停下来提醒（愤怒模式）；你回来后消气，继续原地陪伴。
let away = false;
window.addEventListener('face:presence', event => {
  const wasAway = away;
  away = !event.detail.present;
  if (mode !== 'studying' && mode !== 'angry') return;
  if (away) {
    if (reminder) { replyReminder('dismiss'); closeReminder(); }
    mode = 'angry';
    play([['angry', 0, ANGRY_END, false], ['angry', ANGRY_LOOP_START, ANGRY_END, true]]);
    say('快回来学习！');
  } else if (wasAway) {
    // 先把生气的动作倒着播回去（消气），再恢复陪伴动画。
    mode = 'studying';
    play([['angry', Math.min(frame, ANGRY_LOOP_START), 0, false], ['walk', 0, 27, true]]);
  }
});
window.addEventListener('face:error', () => say('摄像头没打开～右键我选「测试摄像头」看看'));

function onStudy(status) {
  // 点「休息一下」会让网页暂停，同步到这里时保留简短的回应。
  if (status === 'idle' || (status === 'paused' && !reminder?.answered)) closeReminder();
  setMode(status === 'running' ? 'studying' : 'sit');
}

function step() {
  const [name, start, end, loop] = queue[0], delta = end >= start ? 1 : -1;
  clip = name;
  if (frame === end) {
    if (loop) frame = start;
    else if (queue.length > 1) { queue.shift(); [clip, frame] = queue[0]; }
  } else frame += delta;
}

let last = 0, acc = 0;
function tick(now) {
  requestAnimationFrame(tick);
  acc += Math.min((now - (last || now)) / 1000, .1);
  last = now;
  if (acc < 1 / FPS) return;
  acc = 0;
  if (reminder && player.drawCue && !reduced?.matches) {
    const seconds = Math.max(0, (now - reminder.start) / 1000);
    if (seconds < 2.4 || reminder.kind === 'rest') {
      player.drawCue(reminder.kind, seconds);
      return;
    }
  }
  step();
  player.draw(clip, frame);
}

// 只有鼠标在桌宠身上（不透明像素）或对话按钮上时才接收点击。
let ignoring = true;
window.addEventListener('mousemove', event => {
  if (dragging) return;
  const rect = canvas.getBoundingClientRect();
  const x = (event.clientX - rect.left) * canvas.width / rect.width, y = (event.clientY - rect.top) * canvas.height / rect.height;
  const inside = x >= 0 && y >= 0 && x < canvas.width && y < canvas.height;
  const onButton = reminder && document.elementFromPoint(event.clientX, event.clientY)?.closest('.reminder-actions button');
  const solid = !!onButton || (inside && ctx.getImageData(x, y, 1, 1).data[3] > 24);
  if (solid === ignoring) { ignoring = !solid; window.pet.ignoreMouse(ignoring); }
});

canvas.addEventListener('pointerdown', event => {
  if (event.button !== 0) return;
  dragging = { x: event.screenX, y: event.screenY, moved: false };
  canvas.setPointerCapture(event.pointerId);
  window.pet.dragStart();
});
canvas.addEventListener('pointermove', event => {
  if (!dragging) return;
  if (Math.abs(event.screenX - dragging.x) + Math.abs(event.screenY - dragging.y) > 4) dragging.moved = true;
  if (dragging.moved) { canvas.style.cursor = 'grabbing'; window.pet.dragMove(); }
});
canvas.addEventListener('pointerup', () => {
  if (!dragging) return;
  window.pet.dragEnd();
  canvas.style.cursor = '';
  if (!dragging.moved) {
    canvas.classList.remove('hop'); void canvas.offsetWidth; canvas.classList.add('hop');
  }
  dragging = null;
});
canvas.addEventListener('contextmenu', event => { event.preventDefault(); window.pet.menu(); });
play([['sit', SIT_DOWN_END, 59, true]]);
window.pet.onSeason(season => {
  if (season !== canvas.dataset.season) closeReminder();
  document.title = '森里桌宠 · ' + window.SenliPet.names[season];
  // 手动召唤时保持清醒，直至用户暂停、结束或选择休息。换季不改计时状态。
  player.setSeason(season);
  if (mode === 'idle') setMode('idle');
  player.draw(clip, frame);
});
window.pet.onMode(setMode);
window.pet.onStudy(onStudy);

requestAnimationFrame(tick);
