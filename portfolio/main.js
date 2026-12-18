(() => {
  const $ = (id) => document.getElementById(id);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const stage = $('stage'), index = $('index');
  const info = $('info'), detail = $('detail');

  const clone = (o) => JSON.parse(JSON.stringify(o));
  let C = clone(DEFAULT_CONTENT);           // 지금 내용
  let target = 0, infoToken = 0;
  let zoomed = false, editing = false;
  // 편집은 내 컴퓨터에서 열 때만 (파일로 열기 · localhost). Vercel 등에 올린 사이트에선 편집 버튼·도구가 아예 없음
  const EDITABLE = location.protocol === 'file:' || ['localhost', '127.0.0.1', '[::1]', ''].includes(location.hostname);
  if (!EDITABLE) document.body.classList.add('view-only');   // CSS로 편집 버튼·도구 숨김
  const N = () => C.projects.length;

  /* ═════════ 인트로 ═════════
     From problems (0.3초) → to value. (1.3초) → 머문 뒤 사라짐 (3.4초). 누르면 바로 넘어감.
     #about · #work/3 주소로 바로 들어오거나 '동작 줄이기' 설정이면 건너뜀 */
  // 인트로가 끝날 때까지 무거운 일(배경 사진 미리 풀기 등)은 미룸 → 인트로 글자가 끊기지 않게
  let introEnd;
  const introDone = new Promise((ok) => (introEnd = ok));
  (() => {
    const el = $('intro');
    if (!el) return introEnd();
    if (location.hash || matchMedia('(prefers-reduced-motion: reduce)').matches) { el.remove(); return introEnd(); }
    const timers = [];
    const at = (ms, fn) => timers.push(setTimeout(fn, ms));
    const end = () => {
      timers.forEach(clearTimeout);
      el.classList.add('out');
      setTimeout(() => { el.remove(); introEnd(); }, 950);
    };
    // 글꼴이 도착한 뒤에 시작 (도중에 글꼴이 바뀌며 글자가 튀지 않게, 최대 1.2초만 기다림)
    const fontsReady = Promise.race([
      document.fonts ? Promise.all([document.fonts.load('600 100px Pretendard'), document.fonts.load('400 30px Pretendard')]) : null,
      new Promise((ok) => setTimeout(ok, 1200)),
    ]).catch(() => {});
    fontsReady.then(() => {
      if (!el.isConnected || el.classList.contains('out')) return;
      at(150, () => el.querySelector('.intro-1').classList.add('on'));
      at(1150, () => el.querySelector('.intro-2').classList.add('on'));
      at(3250, end);
    });
    el.addEventListener('click', end);
    addEventListener('keydown', function k(e) { if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') { removeEventListener('keydown', k); if (el.isConnected) { e.stopImmediatePropagation(); end(); } } }, true);
  })();

  /* ═════════ 저장 (브라우저 IndexedDB) ═════════ */
  const db = new Promise((ok) => {
    try {
      const r = indexedDB.open('portfolio', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => ok(r.result);
      r.onerror = () => ok(null);
    } catch { ok(null); }
  });
  const idb = async (mode, fn) => {
    const d = await db;
    if (!d) return null;
    return new Promise((ok) => {
      const req = fn(d.transaction('kv', mode).objectStore('kv'));
      req.onsuccess = () => ok(req.result);
      req.onerror = () => ok(null);
    });
  };
  let saveTimer;
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      await idb('readwrite', (s) => s.put(clone(C), 'content'));
      toast('저장됨');
    }, 500);
  }

  let toastTimer;
  function toast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('on'), 1400);
  }

  /* ═════════ 데이터 경로 ═════════ */
  const resolve = (k) => (k.startsWith('p.') ? `projects.${target}.${k.slice(2)}` : k);
  const get = (k) => resolve(k).split('.').reduce((o, p) => (o == null ? o : o[p]), C);
  function set(k, v) {
    const parts = resolve(k).split('.');
    const last = parts.pop();
    parts.reduce((o, p) => o[p], C)[last] = v;
  }

  /* ═════════ 글꼴·굵기 (글자칸마다 저장) ═════════ */
  const IMPACT = "Impact, 'Anton', Pretendard, sans-serif";
  function styleSlot(k) {
    const parts = resolve(k).split('.');
    const last = parts.pop();
    const parent = parts.reduce((o, p) => (o == null ? o : o[p]), C);
    return [parent, last];
  }
  const getStyle = (k) => { const [o, f] = styleSlot(k); return o?._st?.[f] || {}; };
  function setStyle(k, patch) {
    const [o, f] = styleSlot(k);
    if (!o) return;
    o._st ??= {};
    o._st[f] = { ...o._st[f], ...patch };
  }
  function applyStyle(el) {
    const st = getStyle(el.dataset.k);
    el.style.fontFamily = st.font === 'impact' ? IMPACT : '';
    el.style.fontWeight = st.weight || '';
    el.style.color = st.color || '';
  }

  /* ═════════ 언어 (KO / EN) ═════════
     영어는 각 글자 칸 옆(_en)에 따로 저장 → 작품 순서를 바꿔도 같이 움직임.
     영어가 비어 있으면 한국어를 보여 줌 */
  let lang = (() => { try { return localStorage.getItem('lang') === 'en' ? 'en' : 'ko'; } catch { return 'ko'; } })();
  // 영어: 직접 적은 영어(_en) → 번역 사전(content-en.js) → 한국어 순서로
  const NO_TR = new Set(['brand', 'title', 'name']);          // 작품 이름·제목은 번역하지 않음
  // 비교할 땐 공백·줄바꿈·특수 공백 차이를 무시 (편집하며 생긴 미세한 차이에도 번역이 붙게)
  const norm = (t) => t.replace(/[\u00a0\u200b]/g, ' ').replace(/\s+/g, ' ').trim();
  let enMap = null;
  const enLookup = (ko) => {
    if (typeof EN_TEXT === 'undefined') return null;
    enMap ??= new Map(Object.entries(EN_TEXT).map(([k, v]) => [norm(k), v]));
    return enMap.get(norm(ko)) || null;
  };
  function enOf(o, f) {
    const ko = o?.[f];
    if (lang !== 'en') return ko;
    // 새 번역이 아직 없으면: 한글 칸은 예전에 적은 영어라도, 그것도 없으면 원문
    return enFresh(o, f) || (typeof ko === 'string' && HANGUL.test(ko) && o._en?.[f]) || ko;
  }
  const HANGUL = /[가-힣]/;
  const same = (a, b) => norm(String(a ?? '')) === norm(String(b ?? ''));
  // 지금 한국어에 맞는 영어만 돌려줌. 한국어를 고치면 예전 영어(_en·_auto)는 맞지 않는 것으로 봄
  //  _enKo: 직접 적은 영어가 어떤 한국어를 옮긴 것인지 · _auto: 자동 번역 { ko, en }
  function enFresh(o, f) {
    const ko = o?.[f];
    if (o?._en?.[f] && (o._enKo?.[f] === undefined || same(o._enKo[f], ko))) return o._en[f];
    if (typeof ko !== 'string' || NO_TR.has(f)) return null;
    const a = o._auto?.[f];
    return enLookup(ko) || (a && same(a.ko, ko) ? a.en : null);
  }
  function getText(k) {
    const [o, f] = styleSlot(k);
    return o ? enOf(o, f) : get(k);
  }
  function setText(k, v) {
    const [o, f] = styleSlot(k);
    if (!o) return;
    if (lang !== 'en') {
      if (o._en?.[f] && o._enKo?.[f] === undefined) (o._enKo ??= {})[f] = o[f] ?? '';   // 고치기 전 한국어를 기억
      return set(k, v);
    }
    (o._en ??= {})[f] = v;
    (o._enKo ??= {})[f] = o[f] ?? '';
  }
  const tr = (o, f) => enOf(o, f) || '';
  function setLang(l) {
    lang = l;
    try { localStorage.setItem('lang', l); } catch {}
    document.documentElement.lang = l;
    $('behance').title = l === 'en' ? 'Open Behance in a new tab' : 'Behance 새 창으로 열기';   // 마우스 올리면 뜨는 글
    $$('[data-lang]').forEach((b) => b.classList.toggle('on', b.dataset.lang === l));
    buildIndex();
    [...index.children].forEach((b, i) => b.classList.toggle('on', i === target));
    setEditable();
    updateMark();                                    // 목록을 다시 만들었으니 줄마다 색 다시
    fillText();
    fillInfo();
    if (zoomed) renderDetail();
    if (editing && l === 'en') toast('영어로 고치는 중 — 비워 두면 한국어가 보여요');
    if (l === 'en' && EDITABLE) reportUntranslated();
  }
  // 지금 한국어에 맞는 영어가 없는 칸 모으기
  function untranslated() {
    const miss = [];
    (function walk(o, path) {
      if (!o || typeof o !== 'object') return;
      for (const [f, v] of Object.entries(o)) {
        if (['_st', '_en', '_enKo', '_auto', 'flow'].includes(f)) continue;
        if (typeof v === 'string') {
          if (v.length < 3000 && HANGUL.test(v) && !NO_TR.has(f) && !enFresh(o, f)) miss.push({ o, f, v, path: path + f });
        } else walk(v, path + f + '.');
      }
    })(C, '');
    return miss;
  }
  // 내 컴퓨터에서만: 영어 번역이 없는 한국어 문장을 알려 줌 (콘솔에 목록)
  function reportUntranslated() {
    const miss = untranslated();
    if (!miss.length) return;
    console.table(miss.map((m) => ({ 위치: m.path, 문장: m.v })));
    setTimeout(() => toast(`영어 번역이 없는 문장 ${miss.length}개 (F12 콘솔에 목록)`), 300);
  }

  /* ═════════ 자동 번역 (편집 모드에서만) ═════════
     Chrome에 들어 있는 번역기를 씀 → 글이 밖으로 나가지 않고, 올린 사이트에선 돌지 않음.
     결과는 _auto에 저장되어 content.js로 같이 나감. 직접 적은 영어(_en)와 사전(content-en.js)이 늘 먼저 */
  let translator = null, trJob = null, trTimer;
  function getTranslator() {
    if (!('Translator' in self)) return Promise.resolve(null);
    return (translator ??= Translator.create({
      sourceLanguage: 'ko', targetLanguage: 'en',
      monitor: (m) => m.addEventListener('downloadprogress', (e) => {
        if (e.loaded < 1) toast(`번역기 준비 중… ${Math.round(e.loaded * 100)}%`);
      }),
    }).catch((e) => { console.warn('자동 번역을 쓸 수 없음:', e); translator = null; return null; }));   // 다음 번에 다시 시도
  }
  async function toEnglish(t, ko, f) {
    if (f === 'headline') return (await t.translate(ko.replace(/\s+/g, ' ').trim())).trim();   // 한 문장을 줄만 나눈 것 → 이어서 번역
    const out = [];
    for (const line of ko.split('\n')) out.push(HANGUL.test(line) ? (await t.translate(line.trim())).trim() : line);
    return out.join('\n');
  }
  // 빠진 번역을 모두 채움. 이미 도는 중이면 그 작업을 같이 기다림
  function autoTranslate() {
    return (trJob ??= (async () => {
      const root = C;
      let n = 0;
      if (!untranslated().length) return;
      const t = await getTranslator();
      if (!t) return;
      const failed = new Set();
      for (let m; C === root && (m = untranslated().find((x) => !failed.has(x.path + x.v)));) {
        try {
          const en = await toEnglish(t, m.v, m.f);
          if (!en) throw new Error('빈 번역');
          (m.o._auto ??= {})[m.f] = { ko: m.v, en };   // 그사이 또 고쳤으면 맞지 않는 번역이라 다시 돎
          n++;
        } catch (e) { console.warn('번역 실패:', m.path, e); failed.add(m.path + m.v); }
      }
      if (!n || C !== root) return;
      save();
      if (lang === 'en') fillText();
      setTimeout(() => toast(`영어 번역 ${n}개 반영됨`), 700);
    })().finally(() => { trJob = null; }));
  }
  const queueTranslate = () => { clearTimeout(trTimer); trTimer = setTimeout(autoTranslate, 1200); };   // 입력이 멈추면

  /* ═════════ 이미지 (일반 / 크롭) ═════════ */
  const sizes = {};
  const loadSize = (src) => new Promise((ok) => {
    if (sizes[src]) return ok();
    const im = new Image();
    im.onload = () => { sizes[src] = [im.naturalWidth, im.naturalHeight]; ok(); };
    im.onerror = ok;
    im.src = src;
  });

  /* ═════════ 속도: 큰 사진(data URL)은 한 번만 풀어서 blob 주소로 재사용 ═════════
     같은 사진을 다시 보여 줄 때 수 MB짜리 글자를 매번 다시 해석하지 않게 */
  const blobCache = new Map();
  function U(u) {
    if (typeof u !== 'string' || u.length < 50000 || !u.startsWith('data:')) return u;
    let b = blobCache.get(u);
    if (b) return b;
    try {
      const comma = u.indexOf(','), head = u.slice(5, comma), type = head.split(';')[0];
      let bytes;
      if (head.endsWith(';base64')) {
        const bin = atob(u.slice(comma + 1));
        bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      } else bytes = new TextEncoder().encode(decodeURIComponent(u.slice(comma + 1)));
      b = URL.createObjectURL(new Blob([bytes], { type }));
    } catch { b = u; }
    blobCache.set(u, b);
    return b;
  }

  function setImg(el, img, tone = '#2b2b2b') {
    el.querySelector(':scope > .img-inner')?.remove();
    el.style.background = '';
    if (!img) {
      el.style.background = `radial-gradient(120% 90% at 40% 45%, color-mix(in srgb, ${tone} 30%, #f6f6f4), #e4e3df)`;   // 밝은 빈 칸
      el.classList.add('empty');
      return;
    }
    el.classList.remove('empty');
    const inner = document.createElement('div');
    inner.className = 'img-inner';
    if (typeof img === 'string') {
      Object.assign(inner.style, {
        width: '100%', height: '100%', backgroundImage: `url("${U(img)}")`,
        backgroundSize: 'cover', backgroundPosition: 'center',
      });
    } else {
      const [x, y, w, h] = img.crop;
      const [W, H] = sizes[img.src] || [w, h];
      Object.assign(inner.style, {
        width: `max(100cqw, calc(100cqh * ${w / h}))`,
        aspectRatio: `${w} / ${h}`,
        backgroundImage: `url("${img.src}")`,
        backgroundSize: `${(W / w) * 100}% ${(H / h) * 100}%`,
        backgroundPosition: `${W === w ? 0 : (x / (W - w)) * 100}% ${H === h ? 0 : (y / (H - h)) * 100}%`,
      });
      el.style.containerType = 'size';
    }
    el.prepend(inner);
  }

  // 사진 고르기 → 줄여서 저장
  // 긴 변 최대 크기 (px) — 고해상도(레티나·4K) 화면에서도 선명하게
  const MAX = { thumb: 1200, bg: 3840, hero: 3840, photo: 1600, image: 3200, logo: 2000, sideLogo: 2000, navLogo: 2000 };
  // 사진 저장: 충분히 작으면 원본 그대로(다시 압축 안 함), 크면 고품질로 줄여서 저장
  const readURL = (blob) => new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(blob); });
  async function encodeImage(f, max) {
    const bmp = await createImageBitmap(f);
    const long = Math.max(bmp.width, bmp.height);
    const keep = ['image/jpeg', 'image/webp', 'image/png', 'image/avif'].includes(f.type);
    if (long <= max && keep && f.size <= 6 * 1024 * 1024) { bmp.close?.(); return readURL(f); }   // 원본 화질 그대로
    const s = Math.min(1, max / long);
    const w = Math.round(bmp.width * s), h = Math.round(bmp.height * s);
    let src = bmp;
    try { src = await createImageBitmap(f, { resizeWidth: w, resizeHeight: h, resizeQuality: 'high' }); } catch {}
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const ctx = cv.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(src, 0, 0, w, h);
    const alpha = f.type === 'image/png' || f.type === 'image/webp';   // 투명 배경(로고 등) 유지
    return cv.toDataURL(alpha ? 'image/webp' : 'image/jpeg', .95);
  }

  function pick(key) {
    const kind = key.split('.').pop();
    const picker = $('picker');
    picker.value = '';
    picker.accept = kind === 'image' ? 'image/*,video/mp4,video/webm' : 'image/*';
    picker.onchange = async () => {
      const f = picker.files[0];
      if (!f) return;
      // 상세 페이지: GIF·영상은 원본 그대로 저장 (움직임 유지)
      if (kind === 'image' && (f.type === 'image/gif' || f.type.startsWith('video/'))) {
        toast('넣는 중…');
        const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
        await idb('readwrite', (st) => st.put(f, 'media:' + id));
        set(key, { media: id, name: f.name, kind: f.type.startsWith('video/') ? 'video' : 'gif' });
        save();
        refresh();
        if (zoomed) renderDetail();
        return;
      }
      toast('사진 넣는 중…');
      // 상세 섹션 사진(긴 통 페이지 등): 줄이지 않고 원본 그대로
      set(key, kind === 'image' || kind === 'hero' ? await readURL(f) : await encodeImage(f, MAX[kind] || 3200));
      if (kind === 'logo') set(key.replace(/logo$/, 'logoMode'), 'image');
      save();
      refresh();
      if (zoomed) renderDetail();
    };
    picker.click();
  }

  /* ═════════ GIF·영상 ═════════ */
  const mediaUrls = {};
  async function mediaURL(v) {
    if (mediaUrls[v.media]) return mediaUrls[v.media];
    const blob = await idb('readonly', (st) => st.get('media:' + v.media));
    // 브라우저에 없으면 assets 폴더의 같은 이름 파일 사용
    return (mediaUrls[v.media] = blob ? URL.createObjectURL(blob) : `assets/${v.name}`);
  }
  async function setMedia(el, v) {
    el.querySelector(':scope > .img-inner')?.remove();
    el.style.background = '';
    el.classList.remove('empty');
    el.classList.add('media');
    const m = document.createElement(v.kind === 'video' ? 'video' : 'img');
    m.className = 'img-inner media-el';
    if (v.kind === 'video') {
      Object.assign(m, { muted: true, loop: true, playsInline: true, preload: 'none' });
      mediaIO.observe(m);                       // 화면 근처에 올 때만 재생, 벗어나면 멈춤
    } else { m.loading = 'lazy'; m.decoding = 'async'; }   // GIF: 화면 근처에 올 때 내려받기 (열자마자 수십 MB를 받지 않게)
    m.src = await mediaURL(v);
    el.prepend(m);
  }
  const mediaIO = new IntersectionObserver((es) => es.forEach((e) => {
    if (e.isIntersecting) e.target.play?.().catch(() => {}); else e.target.pause?.();
  }), { root: null, rootMargin: '300px 0px' });

  // 다음에 열 상세 첫 사진을 미리 풀어 둠 → 클릭하는 순간 버벅이지 않게
  const warmed = new Set();
  function warmHero(i) {
    const p = C.projects[i];
    const v = p && (p.hero || p.bg);
    if (typeof v !== 'string' || warmed.has(v)) return;
    warmed.add(v);
    const run = () => { const im = new Image(); im.decoding = 'async'; im.src = U(v); im.decode?.().catch(() => {}); };
    introDone.then(() => (window.requestIdleCallback || setTimeout)(run, { timeout: 1500 }));
  }

  // 폰용 작은 사진(가로 1200px)이 따로 있는 파일 → 화면이 좁으면 그걸 받음 (assets/img/이름-m.webp)
  const SMALL = new Set(["01-ergobridge-s0.webp", "01-ergobridge-s1.webp", "02-piv-pot-s0.webp", "02-piv-pot-s1.webp", "02-piv-pot-s2.webp", "02-piv-pot-s3.webp", "02-piv-pot-s4.webp", "03-bium-s0.webp", "03-bium-s1.webp", "03-bium-s10.webp", "03-bium-s11.webp", "03-bium-s12.webp", "03-bium-s2.webp", "03-bium-s3.webp", "03-bium-s4.webp", "03-bium-s5.webp", "03-bium-s6.webp", "03-bium-s7.webp", "03-bium-s8.webp", "03-bium-s9.webp", "04-lightsaver-hero.webp", "04-lightsaver-s0.webp", "04-lightsaver-s1.webp", "04-lightsaver-s2.webp", "04-lightsaver-s4.webp", "04-lightsaver-s5.webp", "04-lightsaver-s6.webp", "04-lightsaver-s7.webp", "05-nook-s0.webp", "05-nook-s1.webp", "05-nook-s2.webp", "05-nook-s3.webp", "05-nook-s4.webp", "05-nook-s5.webp", "05-nook-s6.webp", "05-nook-s7.webp", "05-nook-s8.webp", "05-nook-s9.webp", "06-orient-s0.webp", "06-orient-s1.webp", "06-orient-s2.webp", "06-orient-s3.webp", "06-orient-s4.webp", "06-orient-s5.webp", "07-cozybot-s0.webp", "07-cozybot-s1.webp", "07-cozybot-s2.webp", "07-cozybot-s3.webp", "07-cozybot-s4.webp", "07-cozybot-s5.webp", "07-cozybot-s6.webp", "07-cozybot-s7.webp", "07-cozybot-s8.webp"]);
  function srcsetFor(src) {
    const f = typeof src === 'string' && /^assets\/img\/([^/]+\.webp)$/.exec(src);
    if (!f || !SMALL.has(f[1])) return '';
    return `${src.replace(/\.webp$/, '-m.webp')} 1200w, ${src} 2400w`;
  }
  // 상세 섹션 사진: 가로폭에 맞추고 세로는 사진 길이만큼 (긴 통 페이지도 그대로)
  function setFull(el, src) {
    el.querySelector(':scope > .img-inner')?.remove();
    el.style.background = '';
    el.classList.remove('empty');
    el.classList.add('media');
    const m = Object.assign(document.createElement('img'), { className: 'img-inner media-el', alt: '' });
    if (el.classList.contains('d-img')) { m.decoding = 'async'; m.loading = 'lazy'; }   // 섹션 사진: 화면 근처에 올 때 · 다른 일을 막지 않고 풀기
    const ss = srcsetFor(src);
    if (ss) { m.sizes = '(max-width: 820px) 100vw, 67vw'; m.srcset = ss; }
    m.src = U(src);
    el.prepend(m);
  }

  const showLogo = (p) => p.logoMode === 'image' && !!p.logo;

  /* 로고 사진: 둘레의 투명 여백을 잘라 내고 보여 줌
     → 사진마다 여백이 달라도 글자 로고와 같은 높이 안에 꽉 차게 (크기가 들쭉날쭉하지 않게) */
  const trimCache = new Map();
  function trimmed(src) {
    if (!trimCache.has(src)) trimCache.set(src, new Promise((done) => {
      const im = new Image();
      im.onload = () => {
        try {
          const w = im.naturalWidth, h = im.naturalHeight;
          const c = Object.assign(document.createElement('canvas'), { width: w, height: h });
          const g = c.getContext('2d', { willReadFrequently: true });
          g.drawImage(im, 0, 0);
          const d = g.getImageData(0, 0, w, h).data;
          let x0 = w, y0 = h, x1 = -1, y1 = -1;
          for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
            if (d[(y * w + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
          }
          if (x1 < 0 || (x0 === 0 && y0 === 0 && x1 === w - 1 && y1 === h - 1)) return done(U(src));   // 여백 없음
          const o = Object.assign(document.createElement('canvas'), { width: x1 - x0 + 1, height: y1 - y0 + 1 });
          o.getContext('2d').drawImage(c, -x0, -y0);
          o.toBlob((b) => done(b ? URL.createObjectURL(b) : U(src)), 'image/png');
        } catch { done(U(src)); }
      };
      im.onerror = () => done(U(src));
      im.src = U(src);
    }));
    return trimCache.get(src);
  }
  function setLogo(img, src) {
    img.dataset.logoSrc = src;
    img.style.visibility = 'hidden';   // 잘라 낸 뒤에 보이게 (크기가 바뀌며 튀지 않게)
    trimmed(src).then((u) => {
      if (img.dataset.logoSrc !== src) return;
      img.src = u;
      img.style.visibility = '';
    });
  }

  /* ═════════ 글자 채우기 ═════════ */
  function fillText(root = document) {
    $$('[data-k]', root).forEach((el) => {
      applyStyle(el);
      if (el === document.activeElement) return;
      let v = getText(el.dataset.k) ?? '';
      // Behance: 평소엔 주소 앞부분만, 편집할 땐 전체 주소
      if (el.dataset.k === 'profile.behance' && !editing)
        v = v.replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0];
      el.textContent = v;   // 줄바꿈(\n)은 CSS white-space: pre-line 으로 그대로 보임
    });
  }
  function fillInfo() {
    const p = C.projects[target];
    fillText(info);
    const useImg = showLogo(p);
    const logo = $('logo');
    logo.hidden = !useImg;
    if (useImg) setLogo(logo, p.logo); else logo.removeAttribute('src');
    logo.alt = tr(p, 'brand');
    $('brandText').hidden = useImg;
    $$('[data-act="logoText"], [data-act="logoImg"]').forEach((b) =>
      b.classList.toggle('on', (b.dataset.act === 'logoImg') === useImg));
  }

  /* ═════════ 작품 목록 (번호 + 이름) ═════════ */
  function buildIndex() {
    index.innerHTML = '';
    C.projects.forEach((p, i) => {
      // 편집 모드에서 이름을 바로 고칠 수 있게 button 대신 div (button 안의 글자는 편집이 안 됨)
      const b = document.createElement('div');
      b.className = 'ix';
      b.setAttribute('role', 'button');
      b.tabIndex = 0;
      const nn = String(i + 1).padStart(2, '0');
      b.innerHTML = `<span class="ix-n">${nn}</span><span class="ix-name" data-k="projects.${i}.brand" data-ph="Project ${nn}"></span>`;   // 이름 = 작품 이름(brand), 비어 있으면 번호로
      // 누르면 그 작품의 메인 화면으로 (상세는 사진을 눌러서 들어감)
      b.addEventListener('click', () => go(i));
      b.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !editing) { e.stopPropagation(); go(i); } });
      index.appendChild(b);
    });
  }

  /* ═════════ 작품 바꾸기 ═════════ */
  /* 배경 바꾸기: 새 사진을 먼저 다 풀어 둔 뒤(버벅임 없음),
     새 사진만 위에서 0 → 1로 부드럽게. 다 덮인 다음에 아래 사진을 치움 */
  const decoded = new Map();
  function decodeImg(v) {
    if (typeof v !== 'string') return Promise.resolve();
    const src = U(v);
    if (!decoded.has(src)) {
      const im = new Image();
      im.decoding = 'async';
      im.src = src;
      decoded.set(src, Promise.race([
        (im.decode ? im.decode() : new Promise((ok) => (im.onload = ok))).catch(() => {}),
        new Promise((ok) => setTimeout(ok, 2500)),   // 너무 오래 걸리면 그냥 진행
      ]));
    }
    return decoded.get(src);
  }
  /* 이름·메뉴·작품 목록 색: 각자 놓인 자리의 사진이 어두우면 흰색, 아니면 검정 */
  // 이름·메뉴·작품 설명은 통째로, 작품 목록은 한 줄씩 따로 잼 (한 목록 안에서도 사진 밝기가 다를 수 있어서)
  // 폰 세로 화면: 메인 사진을 자르지 않고 가로폭에 맞춤 (style.css의 같은 조건과 짝)
  const FIT_W = matchMedia('(max-width: 820px) and (orientation: portrait)');
  const PHOTO_Y = 0.42;   // 사진 세로 위치 (0 = 맨 위, 0.5 = 가운데) — style.css --photo-y 와 같게
  const toneEls = () => [document.querySelector('.mark'), document.querySelector('.menu'), info, ...$$('.ix', index)];
  const darkCache = new Map();
  addEventListener('resize', () => updateMark());
  async function darkUnder(v) {                       // → [이름, 메뉴, 목록 각 줄…] 어두운지
    const els = toneEls();
    if (typeof v !== 'string') return els.map(() => false);    // 사진 없음(밝은 빈 칸) → 검정
    let res = els.map(() => false);
    try {
      // 사진은 한 번만 불러 두고, 글자 자리는 매번 새로 잼 (작품마다 글 길이가 달라서)
      let im = darkCache.get(v);
      if (!im) {
        im = new Image();
        await new Promise((ok, no) => { im.onload = ok; im.onerror = no; im.src = U(v); });
        darkCache.set(v, im);
      }
      const sr = stage.getBoundingClientRect(), W = sr.width, H = sr.height, iw = im.naturalWidth, ih = im.naturalHeight;
      let k, ox, oy;
      if (FIT_W.matches) { k = W / iw; ox = 0; oy = (H - ih * k) * PHOTO_Y; }          // 폰 세로: 가로폭에 맞춤 (CSS와 같은 자리)
      else { k = Math.max(W / iw, H / ih); ox = (W - iw * k) / 2; oy = (H - ih * k) / 2; }   // 화면 가득(cover)일 때 위치
      const cv = Object.assign(document.createElement('canvas'), { width: 48, height: 24 });
      const backdrop = getComputedStyle(document.documentElement).getPropertyValue('--photo-bg').trim() || '#e6e5e1';   // 사진 뒤 바탕색 (CSS와 같은 값)
      const ctx = cv.getContext('2d', { willReadFrequently: true });
      res = els.map((el) => {
        const r = el?.getBoundingClientRect();
        if (!r || !r.width) return false;
        const p = el.classList.contains('ix') ? 2 : 12;   // 목록 줄은 바로 그 줄만
        const x = r.left - sr.left - p, y = r.top - sr.top - p, w = r.width + p * 2, h = r.height + p * 2;
        // 투명한 사진(PNG·WebP)은 실제 화면처럼 바탕색 위에 얹어서 잼 (투명 = 검정으로 계산되지 않게)
        ctx.fillStyle = backdrop;
        ctx.fillRect(0, 0, 48, 24);
        ctx.drawImage(im, (x - ox) / k, (y - oy) / k, w / k, h / k, 0, 0, 48, 24);
        const d = ctx.getImageData(0, 0, 48, 24).data;
        let L = 0;
        for (let n = 0; n < d.length; n += 4) L += (0.2126 * d[n] + 0.7152 * d[n + 1] + 0.0722 * d[n + 2]) / 255;
        return L / (d.length / 4) < 0.42;
      });
    } catch {}
    return res;
  }
  let markToken = 0;
  async function updateMark() {
    stage.style.setProperty('--ixw', index.offsetWidth + 'px');   // 작품 설명이 오른쪽 목록과 안 겹치게 (모바일)
    const my = ++markToken, res = await darkUnder(C.projects[target]?.bg);
    if (my !== markToken) return;
    toneEls().forEach((el, n) => el?.classList.toggle('on-dark', !!res[n]));
  }

  let bgToken = 0;
  async function showBg(instant) {
    const p = C.projects[target], my = ++bgToken;
    await decodeImg(p.bg);
    if (my !== bgToken) return;                      // 기다리는 사이 다른 작품으로 바뀜
    updateMark();                                    // 사진이 바뀌기 시작할 때 이름 색도 같이
    // 새 사진 층을 맨 위에 올려 서서히 덮고, 다 덮이면 아래 층들을 치움 (빨리 넘겨도 번쩍임 없음)
    const layer = document.createElement('div');
    layer.className = 'bg img';
    setImg(layer, p.bg, p.tone);
    stage.querySelector('.shade').before(layer);
    const under = $$('.bg', stage).filter((el) => el !== layer);
    const done = () => under.forEach((el) => el.remove());
    if (instant || !under.length) { layer.style.opacity = 1; return done(); }
    void layer.offsetWidth;
    layer.style.opacity = 1;
    setTimeout(done, 750);
  }



  function apply(instant) {
    [...index.children].forEach((b, i) => b.classList.toggle('on', i === target));
    showBg(instant);
    warmHero(target);
    if (instant) { fillInfo(); return updateMark(); }
    const my = ++infoToken;
    info.classList.add('out');
    setTimeout(() => {
      if (my !== infoToken) return;
      fillInfo();
      updateMark();                                  // 새 글자 자리 기준으로 색 다시
      info.classList.remove('out');
      info.classList.add('in');
      void info.offsetWidth;
      info.classList.remove('in');
    }, 420);
  }

  function go(i) {
    i = ((i % N()) + N()) % N();   // 끝에서 더 내리면 처음으로, 처음에서 더 올리면 끝으로 (휠·스와이프·방향키)
    if (i === target || zoomed) return;
    if (document.activeElement?.isContentEditable) document.activeElement.blur();
    selectText(null);
    target = i;
    apply();
  }

  // 내용이 바뀌었을 때 전부 다시 그리기
  function refresh() {
    target = Math.max(0, Math.min(N() - 1, target));
    buildIndex();
    renderSpecs();
    fillText();
    apply(true);
    setEditable();
  }

  /* ═════════ 입력 ═════════ */
  const typing = (e) => e.target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName);
  let acc = 0, locked = false;
  window.addEventListener('wheel', (e) => {
    if (zoomed || !stage.contains(e.target)) return;
    e.preventDefault();
    if (locked) return;
    acc += e.deltaY;
    if (Math.abs(acc) > 40) {
      go(target + Math.sign(acc));
      acc = 0; locked = true;
      setTimeout(() => (locked = false), 700);
    }
  }, { passive: false });

  window.addEventListener('keydown', (e) => {
    if (typing(e)) { if (e.key === 'Escape') e.target.blur(); return; }
    if (e.key === 'Escape' && (zoomed || aboutOn)) return navBack();
    if (aboutOn) return;
    if (zoomed) return;
    if (e.key === 'ArrowDown') go(target + 1);
    if (e.key === 'ArrowUp') go(target - 1);
    if (e.key === 'Enter' && !editing) openWork(target);
  });

  let ty = null;
  stage.addEventListener('touchstart', (e) => (ty = e.touches[0].clientY), { passive: true });
  stage.addEventListener('touchend', (e) => {
    if (ty == null) return;
    const dy = ty - e.changedTouches[0].clientY;
    if (Math.abs(dy) > 40) go(target + Math.sign(dy));
    ty = null;
  });

  // 연락처: 편집 중이 아닐 때만 전화/메일 열기
  $('tel').addEventListener('click', () => {
    if (!editing) location.href = 'tel:' + (C.profile.phone || '').replace(/[^\d+]/g, '');
  });
  $('behance').addEventListener('click', () => {
    if (editing) return;
    const u = (C.profile.behance || '').trim();
    if (u) window.open(/^https?:\/\//.test(u) ? u : 'https://www.' + u.replace(/^www\./, ''), '_blank', 'noopener');
  });
  $('mail').addEventListener('click', () => {
    if (!editing) location.href = 'mailto:' + (C.profile.email || '').trim();
  });

  /* ═════════ About: Experience · Award (연도 + 내용 줄 목록) ═════════ */
  function renderSpecs() {
    $$('[data-spec]').forEach((box) => {
      const f = box.dataset.spec, list = (C.profile[f] ??= []);
      box.querySelector('ul').innerHTML = list.map((_, j) => `
        <li>
          <span class="sp-y" data-k="profile.${f}.${j}.year" data-ph="2025"></span>
          <span class="sp-t" data-k="profile.${f}.${j}.text" data-ph="내용을 적어주세요"></span>
          <button class="edit-only sp-del" data-spec-del="${f}.${j}" title="이 줄 지우기">×</button>
        </li>`).join('');
      // 방문자에겐 내용 있는 줄만, 하나도 없으면 항목째 숨김
      list.forEach((it, j) => box.querySelectorAll('li')[j].classList.toggle('blank', !(it.year || it.text)));
      box.classList.toggle('blank', !list.some((it) => it.year || it.text));
    });
    fillText($('aboutPage'));
    setEditable();
  }
  $('aboutPage').addEventListener('click', (e) => {
    if (!editing) return;
    const add = e.target.dataset.specAdd, del = e.target.dataset.specDel;
    if (add) C.profile[add].push({ year: '', text: '' });
    else if (del) { const [f, j] = del.split('.'); C.profile[f].splice(+j, 1); }
    else return;
    save();
    renderSpecs();
    if (add) $(`aboutPage`).querySelector(`[data-spec="${add}"] li:last-child .sp-y`)?.focus();
  });
  // 글자를 지우거나 적을 때 '빈 줄' 표시도 갱신 (편집을 끄면 방문자 화면처럼 숨김)
  document.addEventListener('input', (e) => {
    const li = e.target.closest?.('.spec li');
    if (!li) return;
    const box = li.closest('.spec'), list = C.profile[box.dataset.spec];
    box.querySelectorAll('li').forEach((el, j) => el.classList.toggle('blank', !(list[j]?.year || list[j]?.text)));
    box.classList.toggle('blank', !list.some((it) => it.year || it.text));
  });

  /* ═════════ 프로젝트 상세 ═════════ */
  function renderDetail() {
    const i = target, p = C.projects[i], k = `projects.${i}`;
    $('detailBody').innerHTML = `
      <section class="d-hero">
        <div class="d-hero-img img" data-img="${k}.hero"></div>  <!-- 상세 첫 사진만 (글씨·로고 없음, 편집 모드에서 눌러 바꾸기) -->
      </section>
      <section class="d-body${p.heroGap ? ' hero-gap' : ''}">
        <div class="edit-only sec-tools hero-tools">
          <button class="sec-cont sec-gap${p.heroGap ? ' on' : ''}" data-hero-gap>${p.heroGap ? '↕ 맨 위 사진과 띄움' : '↕ 맨 위 사진과 붙임'}</button>
        </div>
        <!-- 모바일 전용: 왼쪽 칸 대신 사진 아래에 제목·정보·설명 -->
        <div class="d-meta">
          <button class="ds-back" data-back type="button"><span aria-hidden="true">←</span> Back</button>
          ${p.sideLogo ? `<img class="ds-logo" data-logo="side" alt="">` : `<h2 class="ds-brand" data-k="${k}.brand"></h2>`}
          <p class="ds-tag" data-k="${k}.tagline"></p>
          <dl class="ds-meta">
            <dt>Type</dt><dd data-k="${k}.type"></dd>
            <dt>Period</dt><dd data-k="${k}.year"></dd>
            <dt>Work</dt><dd data-k="${k}.team"></dd>
            <dt>Role</dt><dd data-k="${k}.role"></dd>
          </dl>
          <p class="ds-desc" data-k="${k}.summary"></p>
        </div>
        <!-- 사진만 위아래로 이어 붙임 (제목·설명 없음) -->
        ${(p.sections || []).map((s, j, all) => `
          <div data-sec="${j}" class="d-sec${s.gap && j < all.length - 1 ? ' gap-after' : ''}">
            <div class="d-img img" data-img="${k}.sections.${j}.image"><span class="d-img-label">사진 자리 — 눌러서 넣기</span></div>
            <div class="edit-only sec-tools">
              <button class="sec-cont" data-sec-cont="${j}">+ 아래에 사진 추가</button>
              ${j < all.length - 1 ? `<button class="sec-cont sec-gap${s.gap ? ' on' : ''}" data-sec-gap="${j}">${s.gap ? '↕ 다음 사진과 띄움' : '↕ 다음 사진과 붙임'}</button>` : ''}
              <button class="sec-cont sec-del" data-sec-del="${j}">사진 삭제</button>
            </div>
          </div>
        `).join('')}
        <button class="edit-only sec-add" id="secAdd">+ 사진 추가</button>
        ${N() > 1 ? `
        <nav class="d-nav">
          <button class="d-nav-btn prev" data-nav="-1"><span class="d-nav-thumb img"></span><span class="d-nav-txt"><small>← PREV</small><b></b></span></button>
          <button class="d-nav-btn next" data-nav="1"><span class="d-nav-txt"><small>NEXT →</small><b></b></span><span class="d-nav-thumb img"></span></button>
        </nav>
        <div class="edit-only d-nav-tools">
          ${[-1, 1].map((d) => {
            const qi = (i + d + N()) % N(), q = C.projects[qi];
            return `<span class="d-nav-tool ${d < 0 ? 'prev' : 'next'}">
              <button class="ds-btn" data-nav-logo="pick" data-q="${qi}">${q.navLogo ? '이전·다음 로고 바꾸기' : '+ 이전·다음 로고 사진'}</button>
              ${q.navLogo ? `<button class="ds-btn ghost" data-nav-logo="text" data-q="${qi}">글자로</button>` : ''}
            </span>`;
          }).join('')}
        </div>` : ''}
      </section>`;
    // 맨 아래 이전·다음 작품 (끝에서는 처음으로 돌아감)
    $$('[data-nav]', detail).forEach((b) => {
      const q = C.projects[(i + +b.dataset.nav + N()) % N()];
      // 이름 자리: 이 자리 전용 로고 사진(navLogo)만 씀 — 메인 로고·상세 왼쪽 제목 사진과는 따로
      const logo = q.navLogo, name = b.querySelector('b');
      if (logo) {
        name.innerHTML = '<img class="d-nav-logo" alt="">';
        const im = name.querySelector('img');
        im.alt = q.brand || '';
        setLogo(im, logo);
      } else name.textContent = tr(q, 'brand');
      // 이름 글꼴·굵기는 메인과 같게 (색은 밝은 바탕이라 그대로 검정)
      const st = q._st?.brand || {};
      name.style.fontFamily = st.font === 'impact' ? IMPACT : '';
      name.style.fontWeight = st.weight || '';
      setImg(b.querySelector('.d-nav-thumb'), q.thumb, q.tone);
    });
    $$('img[data-logo="side"]', detail).forEach((im) => { im.alt = p.brand || ''; setLogo(im, p.sideLogo); });
    renderSide();
    fillText(detail);
    $$('[data-img]', detail).forEach((el) => {
      let v = get(el.dataset.img);
      if (!v && el.classList.contains('d-hero-img')) v = p.bg || p.thumb;   // 상세 사진이 없으면 메인 배경으로
      if (v && v.media) setMedia(el, v);
      else if (typeof v === 'string' && el.matches('.d-img, .d-hero-img')) setFull(el, v);   // 원래 비율 그대로, 자르지 않음
      else {
        el.classList.remove('media'); setImg(el, v, '#d9d8d4');
        el.style.aspectRatio = v && v.crop && el.classList.contains('d-hero-img') ? `${v.crop[2]} / ${v.crop[3]}` : '';   // 잘라 쓴 임시 사진도 그 비율대로
      }
    });
    setEditable();
    revealDetail();
  }

  /* 세부 페이지: 내리면서 처음 보이는 사진이 살짝 아래에서 떠오르며 나타남 (한 번만) */
  let revealRaf = 0;
  function revealCheck() {
    revealRaf = 0;
    const line = innerHeight * 0.94;   // 화면 아래 6% 위로 올라오면 등장
    $$('.rv:not(.in)', detail).forEach((el) => {
      // 사진 파일이 아직 안 왔으면 기다림 (안 온 사진은 높이가 0이라 전부 '보임'으로 잘못 잡힘)
      const im = el.querySelector('img.media-el');
      if (im && !(im.complete && im.naturalHeight)) return;
      if (el.getBoundingClientRect().top >= line) return;
      // 사진을 다 풀어 둔 다음에 떠오르게 (푸는 중에 움직이면 버벅임)
      if (im && !im.dataset.ready) {
        if (!im.dataset.decoding) {
          im.dataset.decoding = 1;
          const ok = () => { im.dataset.ready = 1; revealSoon(); };
          Promise.race([im.decode ? im.decode() : null, new Promise((r) => setTimeout(r, 600))]).then(ok, ok);   // 0.6초 넘게 걸리면 그냥 보이게
        }
        return;
      }
      el.classList.add('in');
    });
  }
  function revealDetail() {
    $$('.rv', detail).forEach((el) => el.classList.remove('rv', 'in'));
    if (editing || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    $$('.d-sec .d-img:not(.empty), .d-nav', detail).forEach((el) => el.classList.add('rv'));
    requestAnimationFrame(() => requestAnimationFrame(revealCheck));   // 처음 화면에 보이는 것도 한 박자 뒤 떠오르게
  }
  const revealSoon = () => { revealRaf ||= requestAnimationFrame(revealCheck); };
  detail.addEventListener('scroll', revealSoon, { passive: true });
  // 사진이 도착할 때마다 다시 확인 (사진이 들어오면 아래 사진들이 밀려 내려감)
  detail.addEventListener('load', revealSoon, true);
  detail.addEventListener('error', (e) => e.target.closest?.('.rv')?.classList.add('in'), true);   // 못 불러온 사진은 그냥 보이게

  // 이전·다음 작품으로: 살짝 사라졌다가 새 작품이 맨 위부터 나타남 (메인 화면도 같이 그 작품으로)
  let navBusy = false;
  detail.addEventListener('click', (e) => {
    // 편집: 이전·다음 자리 로고 사진 넣기 / 글자로 (메인·상세 로고와 따로)
    const nl = e.target.closest('[data-nav-logo]');
    if (editing && nl) {
      const key = `projects.${nl.dataset.q}.navLogo`;
      if (nl.dataset.navLogo === 'text') { set(key, null); save(); renderDetail(); }
      else pick(key);
      return;
    }
    const b = e.target.closest('[data-nav]');
    if (editing && b && e.target.classList.contains('d-nav-logo')) {   // 편집 중 로고를 누르면 사진 바꾸기
      return pick(`projects.${(target + +b.dataset.nav + N()) % N()}.navLogo`);
    }
    if (!b || navBusy) return;
    navBusy = true;
    const to = (target + +b.dataset.nav + N()) % N();
    const parts = () => [$('detailBody'), dSide.firstElementChild].filter(Boolean);
    parts().forEach((el) => { el.style.transition = 'opacity 280ms var(--ease)'; el.style.opacity = 0; });
    setTimeout(() => {
      if (document.activeElement?.isContentEditable) document.activeElement.blur();
      target = to;
      try { history.replaceState(history.state, '', `#work/${to + 1}`); } catch {}   // 주소도 그 작품으로 (뒤로가기 한 번에 메인)
      apply();                                       // 뒤의 메인 화면도 그 작품으로
      renderDetail();
      detail.scrollTop = 0;
      parts().forEach((el) => { el.style.transition = 'none'; el.style.opacity = 0; });
      requestAnimationFrame(() => requestAnimationFrame(() => {
        parts().forEach((el) => { el.style.transition = 'opacity 420ms var(--ease)'; el.style.opacity = 1; });
        navBusy = false;
      }));
    }, 300);
  });

  /* 상세 왼쪽 요약: 이름·한 줄 소개·유형·기간·참여·담당·설명 */
  const dSide = $('dSide');
  function renderSide() {
    const i = target, p = C.projects[i], k = `projects.${i}`;
    dSide.innerHTML = `
      <div class="ds-inner">
        <div>
          <button class="ds-back" data-back type="button"><span aria-hidden="true">←</span> Back</button>
          ${p.sideLogo ? `<img class="ds-logo" data-logo="side" alt="">` : `<h2 class="ds-brand" data-k="${k}.brand"></h2>`}
          <div class="edit-only ds-title-tools">
            <button class="ds-btn" data-side-logo="pick">${p.sideLogo ? '제목 사진 바꾸기' : '+ 제목 사진'}</button>
            ${p.sideLogo ? '<button class="ds-btn ghost" data-side-logo="text">글자로</button>' : ''}
          </div>
          <p class="ds-tag" data-k="${k}.tagline"></p>
        </div>
        <dl class="ds-meta">
          <dt>Type</dt><dd data-k="${k}.type"></dd>
          <dt>Period</dt><dd data-k="${k}.year"></dd>
          <dt>Work</dt><dd data-k="${k}.team"></dd>
          <dt>Role</dt><dd data-k="${k}.role"></dd>
        </dl>
        <p class="ds-desc" data-k="${k}.summary"></p>
      </div>`;
    $$('img[data-logo="side"]', dSide).forEach((im) => { im.alt = p.brand || ''; setLogo(im, p.sideLogo); });
    fillText(dSide);
  }
  dSide.addEventListener('click', (e) => {
    if (e.target.closest('[data-back]')) return navBack();   // 뒤로 → 이 프로젝트의 메인 화면
    // 편집: 왼쪽 제목을 사진으로 / 다시 글자로 (메인 로고와 따로 — 밝은 바탕용)
    const sl = e.target.closest('[data-side-logo], .ds-logo');
    if (editing && sl) {
      const key = `projects.${target}.sideLogo`;
      if (sl.dataset.sideLogo === 'text') { set(key, null); save(); renderSide(); }
      else pick(key);
      return;
    }
  });
  detail.addEventListener('click', (e) => {
    if (e.target.closest('[data-back]')) return navBack();   // 모바일 Back
    if (!editing) return;
    const p = C.projects[target];
    if (e.target.id === 'secAdd') {
      p.sections.push({ cont: true, text: null, image: null });
    } else if (e.target.dataset.secCont != null) {
      p.sections.splice(+e.target.dataset.secCont + 1, 0, { cont: true, text: null, image: null });
    } else if (e.target.dataset.heroGap != null) {
      p.heroGap = !p.heroGap;   // 맨 위 메인 사진과 첫 사진 사이 간격 (기본: 붙임)
    } else if (e.target.dataset.secGap != null) {
      const s = p.sections[+e.target.dataset.secGap];
      s.gap = !s.gap;   // 이 사진과 다음 사진 사이 간격 (기본: 붙임)
    } else if (e.target.dataset.secDel != null) {
      if (!confirm('이 사진을 지울까요?')) return;
      p.sections.splice(+e.target.dataset.secDel, 1);
    } else return;
    save();
    renderDetail();
  });

  /* ═════════ 위 메뉴: Work / About / KO·EN ═════════ */
  const aboutPage = $('aboutPage');
  let aboutOn = false;
  function showAbout(on) {
    aboutOn = on;
    if (on) aboutPage.scrollTop = 0;
    aboutPage.classList.toggle('on', on);
    document.body.classList.toggle('about-on', on);
    $$('.menu [data-go]').forEach((b) => b.classList.toggle('on', (b.dataset.go === 'about') === on));
  }
  $('topnav').addEventListener('click', (e) => {
    const g = e.target.closest('[data-go]'), l = e.target.closest('[data-lang]');
    if (l) return setLang(l.dataset.lang);
    if (!g || (editing && e.target.closest('[data-k]'))) return;   // 편집 중엔 이름 글자 고치기
    if (g.dataset.go === 'work' && zoomed) return navBack();   // 세부 페이지에서 Work = 메인으로 (뒤로가기와 같음)
    navTo(g.dataset.go === 'about' ? '#about' : '');
  });

  /* ═════════ 주소(#) + 브라우저 뒤로가기·앞으로가기 ═════════
     메인: 주소 끝에 없음 · About: #about · 상세: #work/3 */
  const baseURL = () => location.href.split('#')[0];
  function navTo(hash, replace) {
    if (location.hash.replace(/^#$/, '') === hash) return route();
    const d = history.state?.d || 0;
    try {
      if (replace) history.replaceState({ d }, '', hash || baseURL());
      else history.pushState({ d: d + 1 }, '', hash || baseURL());
    } catch { location.hash = hash; return; }
    route();
  }
  // 닫기·Esc: 사이트 안에서 들어왔으면 진짜 뒤로가기, 바로 그 주소로 들어왔으면 메인으로
  const navBack = () => ((history.state?.d || 0) > 0 ? history.back() : navTo('', true));
  const openWork = (i) => navTo(`#work/${i + 1}`);
  function route() {
    const h = location.hash, m = h.match(/^#work\/(\d+)$/);
    if (h === '#about') { if (zoomed) closeProject(); showAbout(true); return; }
    showAbout(false);
    if (!m) { if (zoomed) closeProject(); return; }
    const i = Math.min(N(), Math.max(1, +m[1])) - 1;
    if (zoomed && i === target) return;
    if (i !== target) { target = i; apply(true); }
    if (zoomed) { renderDetail(); detail.scrollTop = 0; } else openProject();
  }
  addEventListener('popstate', route);
  addEventListener('hashchange', route);

  /* 열기·닫기: 상세 페이지와 왼쪽 요약이 함께 부드럽게 나타나고 사라짐 */
  function openProject() {
    if (zoomed || aboutOn) return;
    zoomed = true;
    renderDetail();
    detail.scrollTop = 0;
    detail.classList.add('open');
    dSide.classList.add('on');
    document.body.classList.add('detail-on');
  }
  function closeProject() {
    if (!zoomed) return;
    zoomed = false;
    detail.classList.remove('open');
    dSide.classList.remove('on');
    document.body.classList.remove('detail-on');
    refresh();                                       // 상세에서 고친 내용 반영
  }

  // 모바일: 위 메뉴 띠의 실제 높이 → 상세 첫 사진이 그 아래에서 시작 (CSS --navh)
  const setNavH = () => document.documentElement.style.setProperty('--navh', $('topnav').offsetHeight + 'px');
  setNavH();
  if (window.ResizeObserver) new ResizeObserver(setNavH).observe($('topnav'));   // 글꼴이 늦게 와서 높이가 바뀌어도 따라감
  else addEventListener('resize', setNavH);

  // 모바일: 상세 페이지를 왼쪽 → 오른쪽으로 밀면 메인으로 돌아감 (손가락을 따라 밀려나감)
  (() => {
    let x0 = 0, y0 = 0, t0 = 0, dx = 0, mode = '';   // mode: '' 판단 전 · 'x' 옆으로 미는 중 · 'y' 위아래 스크롤
    const W = () => detail.clientWidth || innerWidth;
    detail.addEventListener('touchstart', (e) => {
      if (!zoomed || editing || e.touches.length > 1) { mode = 'y'; return; }
      x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; t0 = performance.now(); dx = 0; mode = '';
    }, { passive: true });
    detail.addEventListener('touchmove', (e) => {
      if (mode === 'y') return;
      const mx = e.touches[0].clientX - x0, my = e.touches[0].clientY - y0;
      if (!mode) {
        if (Math.hypot(mx, my) < 10) return;
        mode = mx > 0 && Math.abs(mx) > Math.abs(my) * 1.3 ? 'x' : 'y';   // 오른쪽으로, 옆 방향이 뚜렷할 때만
        if (mode === 'y') return;
        detail.style.transition = 'none';
      }
      e.preventDefault();                       // 옆으로 미는 동안엔 위아래 스크롤 막음
      dx = Math.max(0, mx);
      detail.style.transform = `translateX(${dx}px)`;
    }, { passive: false });
    const end = () => {
      if (mode !== 'x') { mode = ''; return; }
      mode = '';
      const fast = dx / Math.max(1, performance.now() - t0) > 0.5;   // 빠르게 튕기면 짧아도 돌아감
      detail.style.transition = 'transform 260ms cubic-bezier(.2,.7,.2,1)';
      if (dx > W() * 0.3 || (fast && dx > 40)) {
        detail.style.transform = `translateX(${W()}px)`;               // 끝까지 밀어 내고
        setTimeout(() => {
          navBack();                                                    // 메인으로 (주소·뒤로가기도 같이)
          setTimeout(() => { detail.style.transition = 'none'; detail.style.transform = ''; requestAnimationFrame(() => { detail.style.transition = ''; }); }, 500);
        }, 240);
      } else {
        detail.style.transform = '';                                    // 덜 밀었으면 제자리로
        setTimeout(() => { detail.style.transition = ''; }, 280);
      }
    };
    detail.addEventListener('touchend', end);
    detail.addEventListener('touchcancel', end);
  })();

  // 배경(큰 이미지)을 눌러도 상세 페이지로
  stage.addEventListener('click', (e) => {
    if (editing || zoomed || e.target.closest('.index')) return;
    openWork(target);
  });

  /* ═════════ 편집 모드 ═════════ */
  const ceValue = (() => {
    const t = document.createElement('div');
    t.contentEditable = 'plaintext-only';
    return t.contentEditable === 'plaintext-only' ? 'plaintext-only' : 'true';
  })();

  function setEditable() {
    $$('[data-k]').forEach((el) => {
      if (editing) el.setAttribute('contenteditable', ceValue);
      else el.removeAttribute('contenteditable');
    });
  }

  function setEditing(on) {
    if (!EDITABLE) on = false;
    editing = on;
    document.body.classList.toggle('editing', on);
    if (!on) selectText(null);
    fillText(document.querySelector('.contact'));
    $('editToggle').textContent = on ? '✎ 편집 중' : '✎ 편집';
    setEditable();
    if (!on) return;
    if ('Translator' in self) autoTranslate();       // 편집을 켤 때 빠진 번역부터 채움
    else toast('이 브라우저는 자동 번역이 안 돼요. Chrome에서 열어 주세요');
  }
  $('editToggle').addEventListener('click', () => setEditing(!editing));

  // 글꼴·굵기: 마지막으로 클릭한 글자칸에 적용
  let selKey = null;
  function selectText(el) {
    $$('[data-k].sel').forEach((x) => x.classList.remove('sel'));
    selKey = el ? resolve(el.dataset.k) : null;
    if (el) el.classList.add('sel');
    $('fontCtl').classList.toggle('off', !el);
    if (!el) return;
    const st = getStyle(selKey);
    $$('[data-act="fontP"], [data-act="fontI"]').forEach((b) =>
      b.classList.toggle('on', (b.dataset.act === 'fontI') === (st.font === 'impact')));
    const w = Math.round((st.weight || +getComputedStyle(el).fontWeight || 400) / 100) * 100;
    $('weight').value = Math.min(900, Math.max(100, w));
    showColor(st.color || toHex(getComputedStyle(el).color));
  }

  // 글자 색: #ffffff · ffffff · #fff 모두 받음
  const toHex = (rgb) => {
    const m = rgb.match(/\d+/g);
    return m ? '#' + m.slice(0, 3).map((n) => (+n).toString(16).padStart(2, '0')).join('') : '#2b2b2b';
  };
  const parseHex = (v) => {
    v = v.trim().replace(/^#/, '').toLowerCase();
    if (/^[0-9a-f]{3}$/.test(v)) v = v.replace(/./g, (c) => c + c);
    return /^[0-9a-f]{6}$/.test(v) ? '#' + v : null;
  };
  function showColor(hex) {
    $('colorPick').value = hex;
    if (document.activeElement !== $('colorHex')) $('colorHex').value = hex;
  }
  function setColor(hex) {
    if (!selKey) return toast('먼저 바꿀 글자를 클릭하세요');
    setStyle(selKey, { color: hex });
    restyleAll();
    save();
  }
  $('colorHex').addEventListener('input', (e) => {
    const hex = parseHex(e.target.value);
    e.target.classList.toggle('bad', !hex && e.target.value.trim() !== '');
    if (hex) { $('colorPick').value = hex; setColor(hex); }
  });
  $('colorHex').addEventListener('keydown', (e) => { if (e.key === 'Enter') e.target.blur(); });
  $('colorHex').addEventListener('blur', (e) => {   // 잘못 적었으면 지금 색으로 되돌림
    e.target.classList.remove('bad');
    const el = $$('[data-k]').find((x) => resolve(x.dataset.k) === selKey);
    if (el) e.target.value = getStyle(selKey).color || toHex(getComputedStyle(el).color);
  });
  $('colorPick').addEventListener('input', (e) => { $('colorHex').value = e.target.value; setColor(e.target.value); });
  document.addEventListener('focusin', (e) => {
    if (editing && e.target.dataset?.k) selectText(e.target);
  });
  const restyleAll = () => $$('[data-k]').forEach(applyStyle);
  $('weight').addEventListener('input', (e) => {
    if (!selKey) return;
    setStyle(selKey, { weight: +e.target.value });
    restyleAll();
    save();
  });
  // 툴바를 눌러도 글자칸 선택이 풀리지 않게
  $('toolbar').addEventListener('mousedown', (e) => {
    if (!['INPUT', 'SELECT', 'OPTION'].includes(e.target.tagName)) e.preventDefault();
  });

  // 글자 고치기
  // 편집 칸 글자 읽기: 브라우저가 줄바꿈을 <br>·<div>로 넣어도 전부 \n 으로 바꿔서 읽음
  //  (예전엔 textContent로 읽어서 <br> 줄바꿈이 저장에서 빠졌고 → 사진 바꾸기 등으로 다시 그리면 글이 붙었음)
  function readText(el) {
    let out = '';
    (function walk(n) {
      for (const c of n.childNodes) {
        if (c.nodeType === 3) out += c.data;
        else if (c.nodeName === 'BR') out += '\n';
        else if (c.nodeType === 1) {
          if (/^(DIV|P|LI)$/.test(c.nodeName) && out && !out.endsWith('\n')) out += '\n';
          walk(c);
        }
      }
    })(el);
    return out.replace(/\u00a0/g, ' ');
  }

  // Enter = 줄바꿈 문자(\n) 하나. 브라우저마다 <div>·<br>로 넣는 차이를 없애서 편집 화면과 보기 화면이 똑같게
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.isComposing || !editing) return;
    const el = e.target;
    if (!el.isContentEditable || !el.dataset?.k) return;
    e.preventDefault();
    const sel = getSelection(), r = sel.rangeCount && sel.getRangeAt(0);
    const tail = r ? document.createRange() : null;
    if (tail) { tail.selectNodeContents(el); tail.setStart(r.endContainer, r.endOffset); }
    const atEnd = tail && tail.toString() === '';
    // 맨 끝에서 Enter: 빈 줄이 보이도록 하나 더 (저장할 땐 끝의 한 개는 지움)
    document.execCommand('insertText', false, atEnd && !readText(el).endsWith('\n') ? '\n\n' : '\n');
  }, true);
  document.addEventListener('input', (e) => {
    const k = e.target.dataset?.k;
    if (!k) return;
    const v = readText(e.target).replace(/\n$/, '');
    setText(k, v);
    // 같은 내용을 보여 주는 다른 칸도 바로 바꿈 (입력 중인 칸은 그대로)
    $$('[data-k]').forEach((el) => {
      if (el === e.target) return;
      const rk = resolve(el.dataset.k);
      if (rk === resolve(k)) el.textContent = v;
    });
    save();
    queueTranslate();
  });
  // 붙여넣기는 글자만
  document.addEventListener('paste', (e) => {
    if (!e.target.closest?.('[data-k]')) return;
    e.preventDefault();
    document.execCommand('insertText', false, e.clipboardData.getData('text/plain'));
  });
  // 링크 안 열리게
  document.addEventListener('click', (e) => {
    if (editing && e.target.classList?.contains('logo')) return pick(`projects.${target}.logo`);
    const imgEl = e.target.closest('[data-img]');
    if (editing && imgEl) return pick(imgEl.dataset.img);
    // 상세 대표 사진은 글자 아래에 깔려 있어서, 글자가 아닌 곳을 누르면 바꾸기
    if (editing && e.target.closest('.d-hero') && !e.target.closest('[data-k], .logo, button')) pick(`projects.${target}.hero`);
  });

  // 툴바
  $('toolbar').addEventListener('click', async (e) => {
    const act = e.target.dataset.act;
    if (!act) return;
    const P = C.projects;
    const p = P[target];
    if (act === 'thumb') return pick(`projects.${target}.thumb`);
    if (act === 'bg') return pick(`projects.${target}.bg`);
    if (act === 'hero') return pick(`projects.${target}.hero`);
    if (act === 'done') return setEditing(false);
    if (act === 'colorReset') {
      if (!selKey) return toast('먼저 바꿀 글자를 클릭하세요');
      setStyle(selKey, { color: null });
      restyleAll(); save();
      const el = $$('[data-k]').find((x) => resolve(x.dataset.k) === selKey);
      if (el) showColor(toHex(getComputedStyle(el).color));
      return;
    }
    if (act === 'fontP' || act === 'fontI') {
      if (!selKey) return toast('먼저 바꿀 글자를 클릭하세요');
      setStyle(selKey, { font: act === 'fontI' ? 'impact' : null });
      restyleAll();
      const el = $$('[data-k]').find((x) => resolve(x.dataset.k) === selKey);
      if (el) selectText(el);
      return save();
    }
    if (act === 'logoText') p.logoMode = 'text';
    if (act === 'logoImg') {
      if (!p.logo) return pick(`projects.${target}.logo`);   // 사진이 없으면 고르기
      p.logoMode = 'image';
    }
    if (act === 'logoPick') return pick(`projects.${target}.logo`);
    if (act === 'syncAll') {
      if (!confirm(`이 작품의 상세 페이지 구성(섹션 ${p.sections.length}개)을 모든 작품에 똑같이 맞출까요?\n이미 쓴 글과 사진은 그대로 남아요.`)) return;
      syncStructure(target);
      toast('모든 작품 구성을 맞췄어요');
    }
    if (act === 'up' && target > 0) { [P[target - 1], P[target]] = [P[target], P[target - 1]]; target--; }
    if (act === 'down' && target < N() - 1) { [P[target + 1], P[target]] = [P[target], P[target + 1]]; target++; }
    if (act === 'add') {
      P.splice(target + 1, 0, {
        brand: '새 작품', tagline: '한 줄 소개',
        headline: '대표 문장을\n적어주세요.', thumb: null, bg: null, tone: '#2b2f36',
        year: String(new Date().getFullYear()), role: 'Product Design', type: '제품 디자인', team: '개인', summary: '프로젝트를 간단히 설명해 주세요.',
        logoMode: 'text', logo: null,
        sections: p.sections.map((s) => ({ title: s.title, text: '내용을 적어주세요.', image: null })),
      });
      target++;
    }
    if (act === 'del') {
      if (N() <= 1) return toast('작품은 최소 1개 필요해요');
      if (!confirm(`'${p.brand}' 작품을 지울까요?`)) return;
      P.splice(target, 1);
    }
    if (act === 'export') return exportFile();
    if (act === 'reset') {
      if (!confirm('고친 내용을 모두 지우고 처음 상태로 돌아갈까요?')) return;
      C = clone(DEFAULT_CONTENT);
      await idb('readwrite', (s) => s.delete('content'));
      target = 0;   // 항상 1번 작품부터
      refresh();
      return toast('처음 상태로 돌아갔어요');
    }
    save();
    refresh();
  });

  // 툴바 드래그로 옮기기 (위치 기억)
  (() => {
    const bar = $('toolbar'), handle = $('tbHandle');
    const clamp = (x, y) => [
      Math.max(8, Math.min(innerWidth - bar.offsetWidth - 8, x)),
      Math.max(8, Math.min(innerHeight - bar.offsetHeight - 8, y)),
    ];
    const place = (x, y) => {
      [x, y] = clamp(x, y);
      bar.classList.add('moved');
      bar.style.left = x + 'px';
      bar.style.top = y + 'px';
      return [x, y];
    };
    try {
      const p = JSON.parse(localStorage.getItem('toolbarPos'));
      if (p) requestAnimationFrame(() => place(p[0], p[1]));
    } catch {}

    let dx, dy;
    handle.addEventListener('pointerdown', (e) => {
      const r = bar.getBoundingClientRect();
      dx = e.clientX - r.left; dy = e.clientY - r.top;
      place(r.left, r.top);
      bar.classList.add('dragging');
      handle.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    handle.addEventListener('pointermove', (e) => {
      if (!bar.classList.contains('dragging')) return;
      place(e.clientX - dx, e.clientY - dy);
    });
    const end = () => {
      if (!bar.classList.contains('dragging')) return;
      bar.classList.remove('dragging');
      try { localStorage.setItem('toolbarPos', JSON.stringify([bar.offsetLeft, bar.offsetTop])); } catch {}
    };
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
    // 툴바 핸들 더블클릭 → 원래 자리(아래 가운데)
    handle.addEventListener('dblclick', () => {
      bar.classList.remove('moved');
      bar.style.left = bar.style.top = '';
      try { localStorage.removeItem('toolbarPos'); } catch {}
    });
    addEventListener('resize', () => {
      if (bar.classList.contains('moved')) place(bar.offsetLeft, bar.offsetTop);
    });
  })();

  // 기준 작품의 섹션 구성(제목 순서)을 다른 작품에 맞추기 — 글·사진은 보존
  function syncStructure(ref) {
    const titles = C.projects[ref].sections.map((s) => s.title);
    C.projects.forEach((p, i) => {
      p.logoMode ??= p.logo ? 'image' : 'text';
      if (i === ref) return;
      const old = p.sections || [];
      const used = new Set();
      const next = titles.map((t) => {
        const j = old.findIndex((s, k) => !used.has(k) && s.title.trim().toLowerCase() === t.trim().toLowerCase());
        if (j >= 0) { used.add(j); return old[j]; }
        return { title: t, text: '내용을 적어주세요.', image: null };
      });
      old.forEach((s, k) => { if (!used.has(k)) next.push(s); });   // 기준에 없는 섹션은 뒤에 보존
      p.sections = next;
    });
  }

  async function exportFile() {
    // 방금 고친 글의 번역까지 끝내고 저장 (번역기가 멈춰도 20초 뒤엔 저장)
    clearTimeout(trTimer);
    if (untranslated().length && 'Translator' in self) {
      toast('영어 번역 중…');
      await Promise.race([autoTranslate().then(() => untranslated().length && autoTranslate()), new Promise((ok) => setTimeout(ok, 20000))]);
    }
    const left = untranslated().length;
    const txt = `/* 포트폴리오 내용 — ${new Date().toLocaleString('ko-KR')} 저장\n   이 파일을 portfolio 폴더의 content.js와 바꿔 넣으세요. */\n\nconst DEFAULT_CONTENT = ${JSON.stringify(C, null, 2)};\n`;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([txt], { type: 'text/javascript' }));
    a.download = 'content.js';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    toast(left ? `content.js 내려받음 (영어 번역 없는 문장 ${left}개)` : 'content.js 내려받음');
    const files = [];
    JSON.stringify(C, (k, v) => { if (v && v.media) files.push(v.name); return v; });
    if (files.length) setTimeout(() => alert(
      'GIF·영상은 content.js에 들어가지 않아요.\n아래 파일들을 portfolio/assets 폴더에 같은 이름으로 넣어주세요:\n\n• ' + files.join('\n• ')), 300);
  }

  /* ═════════ 시작 ═════════ */
  (async () => {
    // 올린 사이트에선 브라우저에 남은 편집본이 아니라 항상 content.js 내용을 보여 줌
    const saved = EDITABLE ? await idb('readonly', (s) => s.get('content')) : null;
    if (saved && saved.projects?.length) C = saved;
    C.profile.behance ??= DEFAULT_CONTENT.profile.behance;
    C.projects.forEach((p) => { p.type ??= '제품 디자인'; p.team ??= '개인'; p.summary ??= '프로젝트를 간단히 설명해 주세요.'; });   // 요약 칸 새 항목
    // 이전·다음 자리 로고를 따로 떼어 냄: 처음엔 지금 보이던 로고(왼쪽 제목 사진 → 메인 로고)를 복사해 시작, 이후엔 각자 따로 바꿈
    C.projects.forEach((p) => { if (p.navLogo === undefined) p.navLogo = p.sideLogo || (showLogo(p) ? p.logo : null); });
    target = 0;   // 항상 1번 작품부터
    // 한 번만: 모든 작품을 3번 작품 구성에 맞추기
    if ((C.v || 1) < 2) {
      syncStructure(Math.min(2, N() - 1));
      C.v = 2;
      save();
    }
    // 한 번만: 예전 어두운 디자인 때 메인 글씨에 직접 넣은 흰색을 지움 → 사진 밝기에 따라 자동(검정/흰색)
    if ((C.v || 1) < 3) {
      C.projects.forEach((p) => ['brand', 'tagline', 'headline'].forEach((f) => {
        const st = p._st?.[f];
        if (st && /^#f{3}(f{3})?$/i.test(st.color || '')) delete st.color;
      }));
      C.v = 3;
      save();
    }
    // 한 번만: 3번 ↔ 4번 작품 자리 바꾸기 (2026-12-08 요청)
    if (C.v < 4) {
      if (N() >= 4) [C.projects[2], C.projects[3]] = [C.projects[3], C.projects[2]];
      C.v = 4;
      save();
    }
    const srcs = new Set();
    const walk = (o) => {
      if (!o || typeof o !== 'object') return;
      if (o.crop && o.src) srcs.add(o.src);
      Object.values(o).forEach(walk);
    };
    walk(C);
    await Promise.all([...srcs].map(loadSize));
    refresh();
    // 모든 작품 배경을 한가할 때 미리 풀어 둠 → 목록을 오갈 때 바로 바뀜
    introDone.then(() => (window.requestIdleCallback || setTimeout)(() => C.projects.forEach((p) => decodeImg(p.bg)), { timeout: 2000 }));
    setLang(lang);
    try { history.replaceState({ d: 0 }, '', location.href); } catch {}
    route();                                        // #about · #work/3 주소로 바로 들어와도 그 화면
  })();

  /* ═════════ 메인 자동 넘김 ═════════
     가만히 두면 6초마다 다음 작품으로 부드럽게 (마지막 → 처음).
     스크롤·키·클릭을 하면 그때부터 다시 6초. 세부·About·편집 중, 목록 위에 마우스를 올렸을 때,
     다른 탭을 보고 있을 때, 인트로 중에는 넘기지 않음 */
  const AUTO_MS = 6000;
  let autoT = 0;
  const armAuto = () => { clearTimeout(autoT); autoT = setTimeout(autoNext, AUTO_MS); };
  function autoNext() {
    const busy = zoomed || aboutOn || editing || document.hidden || $('intro') || N() < 2 || $('index').matches(':hover');
    if (!busy) go((target + 1) % N());
    armAuto();
  }
  ['wheel', 'keydown', 'pointerdown', 'touchstart'].forEach((ev) => addEventListener(ev, armAuto, { passive: true, capture: true }));
  document.addEventListener('visibilitychange', armAuto);
  armAuto();
})();
