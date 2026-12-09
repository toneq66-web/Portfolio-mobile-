// =========================================================
//  화면 공통 도구 — 글자 이스케이프 · 알림 · 화면 전환 · 덮개(모달)
// =========================================================

const UI = (() => {
  const esc = Player.esc;
  const won = (n) => Number(n || 0).toLocaleString('ko-KR') + '원';

  function el(html) {
    const t = document.createElement('template');
    t.innerHTML = html.trim();
    return t.content.firstElementChild;
  }

  let toastTimer = 0;
  function toast(msg) {
    const t = document.getElementById('toast');
    t.textContent = msg;
    t.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('is-on'), 2200);
  }

  // 화면 바꾸기: 브라우저가 지원하면 부드럽게 겹쳐 바뀜 (View Transitions)
  function swap(render) {
    if (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      document.startViewTransition(render);
    } else render();
  }

  const go = (hash) => { location.hash = hash; };

  // 화면 전체를 덮는 판 (게임 · 미리 해보기)
  function overlay(cls = '') {
    const o = el(`<div class="overlay ${cls}"><div class="overlay-body"></div></div>`);
    document.body.appendChild(o);
    document.body.classList.add('no-scroll');
    return {
      root: o,
      body: o.querySelector('.overlay-body'),
      close() {
        o.remove();
        if (!document.querySelector('.overlay')) document.body.classList.remove('no-scroll');
      },
    };
  }

  // 카드가 화면 가득 커지며 게임으로 넘어가는 효과 (FLIP)
  function expandFrom(fromEl, o) {
    const r = fromEl.getBoundingClientRect();
    const W = innerWidth, H = innerHeight;
    o.root.animate([
      { clipPath: `inset(${r.top}px ${W - r.right}px ${H - r.bottom}px ${r.left}px round 16px)`, opacity: 0.6 },
      { clipPath: 'inset(0px 0px 0px 0px round 0px)', opacity: 1 },
    ], { duration: 520, easing: 'cubic-bezier(.2,.8,.2,1)' });
  }
  function collapseTo(toEl, o) {
    const r = toEl ? toEl.getBoundingClientRect() : null;
    const W = innerWidth, H = innerHeight;
    const end = r ? `inset(${r.top}px ${W - r.right}px ${H - r.bottom}px ${r.left}px round 16px)` : 'inset(50% 50% 50% 50% round 16px)';
    return o.root.animate([
      { clipPath: 'inset(0px 0px 0px 0px round 0px)', opacity: 1 },
      { clipPath: end, opacity: 0.3 },
    ], { duration: 420, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' }).finished;
  }

  // 파일 고르기 창 열기 → 사진은 줄여서 dataURL로
  function pickImage() {
    return new Promise((resolve) => {
      const i = document.createElement('input');
      i.type = 'file'; i.accept = 'image/*';
      i.onchange = async () => {
        const f = i.files[0];
        if (!f) return resolve(null);
        try { resolve(await Store.readImage(f)); } catch (e) { toast(e.message); resolve(null); }
      };
      i.click();
    });
  }

  // 사진 고르기 칸: 누르면 파일 창, 사진이 있으면 미리보기 + 지우기
  function imgPick(box, get, set) {
    const label = box.querySelector('span').textContent;
    const paint = () => {
      const src = get();
      box.classList.toggle('has', !!src);
      box.innerHTML = src
        ? `<img src="${esc(src)}" alt=""><span>${esc(label)}</span><button type="button" class="imgpick-x" aria-label="지우기">✕</button>`
        : `<span class="imgpick-plus">+</span><span>${esc(label)}</span>`;
      const x = box.querySelector('.imgpick-x');
      if (x) x.addEventListener('click', (e) => { e.stopPropagation(); set(''); paint(); });
    };
    box.tabIndex = 0;
    box.setAttribute('role', 'button');
    box.addEventListener('click', async () => { const src = await pickImage(); if (src) { await set(src); paint(); } });
    box.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); box.click(); } });
    paint();
  }

  const shopLogo = () => `<span class="shop-logo">${esc(CONFIG.SHOP.name)}<i></i></span>`;

  return { esc, won, el, toast, swap, go, overlay, expandFrom, collapseTo, pickImage, imgPick, shopLogo };
})();
