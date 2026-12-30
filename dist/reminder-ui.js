// 网页和 Mac 客户端共用同一组对话和反馈。计时、动物动作与关闭时机由调用方决定。
(() => {
  const paw = '<svg viewBox="0 0 24 24" fill="currentColor"><ellipse cx="4.3" cy="10" rx="2.55" ry="3.3" transform="rotate(-20 4 10)"/><ellipse cx="9.4" cy="5.6" rx="2.35" ry="3.2"/><ellipse cx="15.6" cy="5.5" rx="2.28" ry="3.15"/><ellipse cx="20" cy="10.6" rx="2.45" ry="3.15" transform="rotate(23 20 10)"/><path d="M5 18.8c-1-2.7 2-4 3.4-6.2C10 10 14 9.9 15.9 13c1.5 2.2 4.7 3.9 3.1 6.7-1.6 3.1-5.3.8-7 .8-1.6 0-5.6 2.3-7-1.7"/></svg>';
  const cup = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9h14v4.5a7 7 0 0 1-14 0zM17 10h1.7a3 3 0 1 1 0 6h-2M6.5 6c1-1-.9-2 0-3.1M10 6c1-1-.9-2 0-3.1M13.5 6c1-1-.9-2 0-3.1M2 21h16"/></svg>';
  const spark = '<svg class="reminder-spark" viewBox="0 0 30 30" fill="#ffb01c"><path d="M10 1Q11.4 10 19 11 11.6 12 10 21 8.5 12 1 11 8.4 10 10 1ZM21.5 12Q23 19 28 20 23 21 21.5 28 20.5 21 15 20 20.5 19 21.5 12Z"/></svg>';
  const rays = '<svg viewBox="0 0 44 43" fill="none" stroke="#ffe066" stroke-linecap="round" stroke-width="5.6"><path d="M5 16 11 4 M17 24 32 14 M23 36 39 34"/></svg>';
  const heart = '<svg viewBox="0 0 44 40"><path d="M22 37 C20 36 2 24 2 13A11 11 0 0 1 22 7 A11 11 0 0 1 42 13 C42 24 24 36 22 37" fill="#ff8566" stroke="#fff1d7" stroke-width="1.7"/><path d="M8 13Q9 8 13 8" stroke="#fff6e8" fill="none" stroke-width="3.3" stroke-linecap="round"/></svg>';
  const tail = '<svg class="reminder-tip" viewBox="0 0 40 40" preserveAspectRatio="none"><path d="M4 1 C13 19 24 22 37 25 Q40 26 37 28 C27 34 12 34 4 33"/></svg>';
  const hours = ['', '一', '两', '三', '四', '五', '六', '七', '八', '九', '十'];
  const replies = {
    tap: '击掌成功！<br>我们一起加油！',
    rest: '好呀，站起来走走，<br>我在这里等你。',
    later: '好，再学 5 分钟，<br>我就来提醒你。'
  };

  function create(parent, {small = false, onAction}) {
    const element = document.createElement('div');
    element.className = 'study-reminder' + (small ? ' is-small' : '');
    element.hidden = true;
    element.innerHTML = '<div class="reminder-hint" aria-hidden="true"></div>' +
      '<div class="reminder-bubble">' + tail + '<div class="reminder-line" role="status" aria-atomic="true"></div>' +
      '<div class="reminder-actions"></div></div>';
    const bubble = element.querySelector('.reminder-bubble');
    const hint = element.querySelector('.reminder-hint');
    const line = element.querySelector('.reminder-line');
    const actions = element.querySelector('.reminder-actions');
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    parent.append(element);
    let timer;
    function close() {
      clearTimeout(timer);
      element.hidden = true;
      element.classList.remove('said', 'answered');
      line.replaceChildren();
      actions.replaceChildren();
      document.removeEventListener('keydown', escape);
    }
    function escape(event) {
      if (event.key === 'Escape' && !document.querySelector('dialog[open]')) onAction('dismiss');
    }
    function button(action, label, icon = '') {
      const node = document.createElement('button');
      node.type = 'button';
      node.dataset.action = action;
      node.innerHTML = icon;
      node.append(label);
      node.addEventListener('click', () => onAction(action));
      actions.append(node);
    }
    function show({season, hour, rest}) {
      close();
      element.dataset.season = season;
      element.dataset.kind = rest ? 'rest' : 'cheer';
      element.hidden = false;
      hint.innerHTML = rest ? heart : rays;
      bubble.hidden = true;
      document.addEventListener('keydown', escape);
      const speak = () => {
        bubble.hidden = false;
        line.innerHTML = '你已经学习<wbr><span><b></b>啦，</span><br>' + (rest ? '起来伸个懒腰吧！' : '继续努力！' + spark);
        line.querySelector('b').textContent = (hours[hour] || hour) + '个小时';
        if (rest) {
          button('rest', '休息一下', cup);
          button('later', '稍后提醒');
        } else button('tap', '击个掌', paw);
        element.classList.add('said');
      };
      if (reduced.matches) speak();
      else timer = setTimeout(speak, rest ? 1020 : 800);
    }
    function respond(action) {
      if (!Object.hasOwn(replies, action)) return close();
      actions.replaceChildren();
      hint.innerHTML = heart;
      line.innerHTML = replies[action];
      element.classList.add('answered');
      if (action === 'tap' && !reduced.matches) {
        for (let n = 0; n < 8; n++) {
          const star = document.createElement('span');
          const angle = n * Math.PI / 4;
          star.className = 'reminder-star';
          star.textContent = n % 3 ? '✦' : '✧';
          star.style.setProperty('--dx', Math.cos(angle) * 4.5 + 'em');
          star.style.setProperty('--dy', Math.sin(angle) * 4.5 + 'em');
          star.addEventListener('animationend', () => star.remove(), {once:true});
          hint.append(star);
        }
      }
    }
    return {element, show, close, respond};
  }
  window.SenliReminder = Object.freeze({create});
})();
