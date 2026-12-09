// =========================================================
//  저장소 — 상품 · 사운드 세트를 브라우저(IndexedDB)에 저장
//  · 사진은 줄여서 글자(dataURL)로 함께 저장 → 파일로 내보내기/불러오기 가능
//  · 저장이 막힌 환경(시크릿 창 등)에서는 이번 창에서만 기억
//
//  상품 = 장면(views) + 단계(steps)
//    장면: 사진 한 장(선택) + 그 위에 놓인 부품들 (옆에서 · 위에서 …)
//    부품: 사진에서 오려 낸 조각 { name, img, box(무대 대비 0~1, 중심 기준), rot(도), hidden }
//    단계: 장면 하나에서 부품 하나로 하는 동작 하나
// =========================================================

const Store = (() => {
  const DB_NAME = 'manual-maker', VER = 1;
  let db = null;
  const mem = { products: new Map(), soundsets: new Map(), meta: new Map() };
  const results = new Map();   // 체험 결과는 이번 실행 동안만 기억

  // 일부 환경(파일로 연 창 · 헤드리스 등)은 응답이 아예 없어서 1.5초 기다리고 포기
  function open() {
    return new Promise((resolve) => {
      if (!window.indexedDB) return resolve(null);
      setTimeout(() => resolve(null), 1500);
      let req;
      try { req = indexedDB.open(DB_NAME, VER); } catch (e) { return resolve(null); }
      req.onupgradeneeded = () => {
        const d = req.result;
        ['products', 'soundsets'].forEach((n) => { if (!d.objectStoreNames.contains(n)) d.createObjectStore(n, { keyPath: 'id' }); });
        if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta');
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    });
  }

  function tx(store, mode, fn) {
    return new Promise((resolve, reject) => {
      const t = db.transaction(store, mode);
      const r = fn(t.objectStore(store));
      t.oncomplete = () => resolve(r && 'result' in r ? r.result : r);
      t.onerror = () => reject(t.error);
    });
  }
  const all = (store) => db ? tx(store, 'readonly', (s) => s.getAll()) : Promise.resolve([...mem[store].values()]);
  const get = (store, id) => db ? tx(store, 'readonly', (s) => s.get(id)) : Promise.resolve(mem[store].get(id));
  const put = (store, v) => db ? tx(store, 'readwrite', (s) => s.put(v)) : Promise.resolve(mem[store].set(v.id, v));
  const del = (store, id) => db ? tx(store, 'readwrite', (s) => s.delete(id)) : Promise.resolve(mem[store].delete(id));
  const getMeta = (k) => db ? tx('meta', 'readonly', (s) => s.get(k)) : Promise.resolve(mem.meta.get(k));
  const setMeta = (k, v) => db ? tx('meta', 'readwrite', (s) => s.put(v, k)) : Promise.resolve(mem.meta.set(k, v));

  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const B = CONFIG.BEHAVIORS;

  // ---------- 빈 것들 ----------
  function newView(name = '옆에서') {
    return { id: uid(), name, photo: '', base: '', table: null, parts: [], detail: CONFIG.LINEART.detail, line: null };
  }
  function newPart(name = '부품') {
    return { id: uid(), name, img: '', box: { x: 0.5, y: 0.5, w: 0.15, h: 0.2 }, rot: 0, hidden: false, detail: CONFIG.LINEART.detail, line: null };
  }
  function newStep(behavior = 'tap', view = '') {
    return {
      id: uid(),
      text: '',                 // 판매자가 쓴 문장 (설명서 · 게임 아래 설명)
      title: '',                // 단계 이름 (예: 붙이기)
      verb: B[behavior].verb,   // 화면에 크게 뜨는 짧은 안내
      tip: '',                  // 주의사항 (선택)
      view,                     // 어느 장면에서
      behavior,                 // 어떤 동작을
      part: '',                 // 어떤 부품으로
      target: { x: 0.65, y: 0.5, w: 0.12, h: 0.16 },   // 목표 자리 · 돌리기 중심 · 꽂을 구멍
      with: [],                 // 붙이기: 같이 들려 있는 부품들
      stretch: '',              // 늘리기: 함께 늘어나는 부품 (천 · 줄)
      cover: '',                // 꽂기: 앞에서 가리는 부품 (꽂힌 부품이 그 뒤로 들어감)
      hold: B.hold.hold,
      deg: B.rotate.deg,
      dir: B.swipe.dir,
      depth: B.insert.depth,
      limit: 0,                 // 제한 시간(초). 0이면 없음
      failTo: 0,                // 시간이 끝나면 몇 번째 단계로 (0부터)
      sound: '',                // 성공 소리 (비우면 사운드 세트를 따름)
    };
  }
  function newProduct() {
    return {
      id: uid(), v: 2, name: '', price: 0, seller: '', image: '', logo: '',
      point: CONFIG.SHOP.point, soundSet: 'basic', script: '',
      style: 'line',            // 그림 방식: 'line' 선 그림 · 'photo' 사진 그대로
      views: [newView('옆에서')], steps: [],
      updated: Date.now(),
    };
  }

  // ---------- 예시 상품: nook (렌더 사진에서 오려 낸 부품으로 만듦) ----------
  function sampleNook() {
    const P = 'assets/nook/parts/';
    const p = newProduct();
    p.id = 'sample-nook';
    p.name = 'nook 공용 공간 속 나만의 자리 · 펜꽂이 겸용';
    p.price = 24900;
    p.seller = 'nook studio';
    p.image = 'assets/nook/side.png';
    p.logo = 'assets/nook/logo.png';
    p.script = [
      '제품을 책상에 올리고 꾹 눌러 붙여요',
      '바디를 들고 오른쪽으로 당겨 천을 늘려요',
      '위에서 손잡이를 시계 방향으로 돌려 잠가요 (4초 안에)',
      '들고 있던 바디를 책상에 꾹 눌러 고정해요',
      '펜을 플랫폼 구멍에 꽂아요',
    ].join('\n');

    const side = Object.assign(newView('옆에서'), { id: 'side', table: 0.79 });
    side.parts = [
      Object.assign(newPart('플랫폼'), { id: 'platform', img: P + 'platform.png', box: { x: 0.1958, y: 0.6409, w: 0.153, h: 0.2983 }, soft: 0.1034 }),   // soft: 아래 흡착판만 눌림 (v2 baseH 24 / 232)
      Object.assign(newPart('천'), { id: 'fabric', img: P + 'fabric.png', box: { x: 0.1598, y: 0.6494, w: 0.0075, h: 0.153 }, endDy: -0.0461 }),   // 기둥 쪽 끝을 36px 낮춤 (흡착판이 눌려 내려앉는 3.8px만큼 덜 올림) → 바디를 바닥에 고정하면 천이 바닥과 평행 (바디 쪽은 바디의 같은 자리에 붙음)
      Object.assign(newPart('바디'), { id: 'body', img: P + 'body.png', box: { x: 0.2108, y: 0.5804, w: 0.147, h: 0.3163 } }),
      Object.assign(newPart('펜'), { id: 'pen', img: P + 'pen.png', box: { x: 0.5, y: 0.7752, w: 0.0173, h: 0.3343 }, rot: -90, hidden: true }),
    ];
    const top = Object.assign(newView('위에서'), { id: 'top', photo: 'assets/nook/top.png', base: 'assets/nook/top-base.png' });
    top.parts = [
      Object.assign(newPart('손잡이'), { id: 'knob', img: P + 'knob.png', box: { x: 0.5829, y: 0.4906, w: 0.0387, h: 0.0663 } }),
    ];
    p.views = [side, top];
    // 선 그림: v2 그리기 코드를 옮긴 것 (assets/nook/lines.js) — 부품 상자도 v2 치수에 맞춤
    if (typeof nookLines === 'function') {
      const LN = nookLines();
      p.views.forEach((v) => {
        v.line = LN['view:' + v.id] || null;
        v.parts.forEach((d) => { d.line = LN[d.id] || null; });
      });
    }

    const lines = p.script.split('\n');
    p.steps = [
      Object.assign(newStep('attach', 'side'), {
        text: lines[0], title: '붙이기', verb: '꾹 눌러 붙여 주세요', part: 'platform', with: ['platform', 'fabric', 'body'], hold: 1.5,
        target: { x: 0.1958, y: 0.6409, w: 0.153, h: 0.2983 },
        tip: '먼지나 물기가 있으면 잘 붙지 않아요. 책상을 한 번 닦고 붙여 주세요.',
      }),
      Object.assign(newStep('stretch', 'side'), {
        text: lines[1], title: '늘리기', verb: '당겨서 늘려 주세요', part: 'body', stretch: 'fabric', dir: 'right',
        air: 70,   // v2처럼 바디를 들어 올린 채로 당김 → 잠근 뒤 ④에서 내려 붙임
        target: { x: 0.8664, y: 0.4804, w: 0.147, h: 0.3163 },
        tip: '천이 다 풀린 뒤에는 더 세게 당기지 마세요.', sound: 'tak',
      }),
      Object.assign(newStep('rotate', 'top'), {
        text: lines[2].replace(' (4초 안에)', ''), title: '잠그기', verb: '돌려서 잠가 주세요', part: 'knob', deg: 30,
        target: { x: 0.5042, y: 0.5265, w: 0.2, h: 0.34 },
        limit: 4, failTo: 1,
        tip: '잠그지 않고 손을 놓으면 천이 빠르게 감겨 들어가요.', sound: 'ttalkak',
      }),
      Object.assign(newStep('attach', 'side'), {
        text: lines[3], title: '고정하기', verb: '꾹 눌러 고정해 주세요', part: 'body', with: ['body'], hold: 0.8,
        land: true,   // 접혀 있을 땐 받침 턱 위(바닥에서 36px)였지만, 이제는 책상 바닥까지 내려가 붙음
        target: { x: 0.8664, y: 0.6319, w: 0.147, h: 0.3163 },
        tip: '바디 바닥이 책상에 닿을 때까지 눌러 주세요.',
      }),
      Object.assign(newStep('insert', 'side'), {
        text: lines[4], title: '꽂기', verb: '꽂아 주세요', part: 'pen', cover: 'platform', depth: 166,
        target: { x: 0.1756, y: 0.5014, w: 0.04, h: 0.04 },
        sound: 'ssok',
      }),
    ];
    return p;
  }

  // ---------- 예전(v1) 상품 옮기기: 사진마다 장면 하나, 부품 사진은 부품으로 ----------
  function migrate(p) {
    if (p.v === 2) return p;
    const views = new Map();
    const viewOf = (photo) => {
      if (!views.has(photo)) views.set(photo, Object.assign(newView(`장면 ${views.size + 1}`), { photo }));
      return views.get(photo);
    };
    const map = { tap: 'tap', hold: 'hold', swipe: 'swipe', drag: 'move', rotate: 'rotate' };
    p.steps = (p.steps || []).map((s) => {
      const v = viewOf(s.photo || '');
      const n = Object.assign(newStep(map[s.action] || 'tap', v.id), {
        id: s.id, text: s.text || '', title: s.title || '', verb: s.verb || '', tip: s.tip || '',
        target: s.target, hold: s.hold || B.hold.hold, deg: s.deg || B.rotate.deg, dir: s.dir || 'right', sound: s.sound || '',
      });
      if (s.part) {
        const part = Object.assign(newPart('부품'), { img: s.part, box: s.partBox });
        v.parts.push(part);
        n.part = part.id;
      } else if (n.behavior === 'move' || n.behavior === 'rotate') n.behavior = 'tap';
      return n;
    });
    p.views = views.size ? [...views.values()] : [newView()];
    p.script = p.steps.map((s) => s.text).join('\n');
    p.v = 2;
    return p;
  }

  // ---------- 사진 줄이기 ----------
  // PNG는 투명 배경을 살리고, 나머지는 JPEG로
  function readImage(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const M = CONFIG.IMAGE.maxSize;
        const k = Math.min(1, M / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * k);
        c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        const png = /png|webp|gif/.test(file.type);
        resolve(png ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', CONFIG.IMAGE.jpegQuality));
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('사진을 읽을 수 없어요')); };
      img.src = url;
    });
  }

  return {
    uid, newView, newPart, newStep, newProduct, sampleNook, readImage,

    async init() {
      db = await open();
      if ((await getMeta('seeded')) !== 14) {   // 예시 상품을 최신 구조(부품 · 장면 · 선 그림)로 다시 넣음
        await put('products', sampleNook());
        await setMeta('seeded', 14);
      }
      Sound.setUserSets(await all('soundsets'));
      return !!db;
    },
    get persistent() { return !!db; },

    products: async () => (await all('products')).map(migrate).sort((a, b) => b.updated - a.updated),
    product: async (id) => { const p = await get('products', id); return p && migrate(p); },
    saveProduct: (p) => { p.updated = Date.now(); return put('products', p); },
    deleteProduct: (id) => del('products', id),

    async saveSoundSet(s) { await put('soundsets', s); Sound.setUserSets(await all('soundsets')); },
    async deleteSoundSet(id) { await del('soundsets', id); Sound.setUserSets(await all('soundsets')); },

    // 체험 결과 (구매자 쪽: 완료 시간 · 실수 · 적립 여부)
    // 메모리에만 둔다 → 껐다 켜면 처음 체험하는 상태로 돌아간다
    result: async (id) => results.get(id) || null,
    saveResult: async (id, r) => { results.set(id, r); },

    // 파일로 내보내기 · 불러오기 (다른 컴퓨터로 옮길 때)
    exportProduct(p) {
      const blob = new Blob([JSON.stringify({ kind: 'manual-maker', version: 2, product: p })], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = (p.name || '상품') + '.manual.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    },
    async importFile(file) {
      const data = JSON.parse(await file.text());
      if (!data || data.kind !== 'manual-maker' || !data.product) throw new Error('설명서 파일이 아니에요');
      const p = migrate(data.product);
      p.id = uid();
      await this.saveProduct(p);
      return p;
    },
  };
})();
