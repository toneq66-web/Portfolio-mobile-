// =========================================================
//  상품 편집 (판매자센터) — 사진과 글만으로 nook 같은 체험 설명서 만들기
//   1 기본 정보
//   2 장면과 부품 : 사진에서 부품을 오려 내고, 처음 놓일 자리를 끌어서 정함
//   3 사용법 글   : 한 줄에 한 단계씩 쓰면 → 동작 · 부품 · 숫자를 자동 제안
//   4 단계 다듬기 : 제안을 고치고, 목표 자리를 그림 위에서 옮김
//   5 소리
// =========================================================

const Editor = (() => {
  const esc = UI.esc, B = CONFIG.BEHAVIORS, S = CONFIG.STAGE, COL = CONFIG.COLORS;
  const clone = (o) => JSON.parse(JSON.stringify(o));

  // 동작 아이콘 (선 그림)
  const ICON = {
    attach: '<svg viewBox="0 0 40 40"><rect x="10" y="8" width="20" height="16" rx="2"/><path d="M6 33h28M20 25v4M16 27l4 4 4-4"/></svg>',
    move: '<svg viewBox="0 0 40 40"><rect x="3" y="14" width="12" height="12" rx="2"/><rect x="25" y="14" width="12" height="12" rx="2" stroke-dasharray="3 3"/><path d="M15 20h8M20 16l4 4-4 4"/></svg>',
    stretch: '<svg viewBox="0 0 40 40"><rect x="3" y="12" width="6" height="18" rx="1"/><rect x="29" y="12" width="8" height="18" rx="1"/><path d="M9 17h20M9 25h20" stroke-dasharray="2 3"/><path d="M33 6l4 3-4 3"/></svg>',
    rotate: '<svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="12" stroke-dasharray="3 3"/><path d="M20 8a12 12 0 0 1 12 12"/><path d="M28 18l4 3 3-4"/><circle cx="20" cy="8" r="3"/></svg>',
    insert: '<svg viewBox="0 0 40 40"><rect x="17" y="3" width="6" height="22" rx="2"/><path d="M8 28h24M14 28v6h12v-6"/><path d="M20 26v3"/></svg>',
    hold: '<svg viewBox="0 0 40 40"><circle cx="20" cy="24" r="7"/><circle cx="20" cy="24" r="13" stroke-dasharray="4 4"/><path d="M20 2v6"/></svg>',
    tap: '<svg viewBox="0 0 40 40"><circle cx="20" cy="24" r="7"/><path d="M20 4v9M15 9l5 5 5-5"/></svg>',
    swipe: '<svg viewBox="0 0 40 40"><rect x="4" y="10" width="32" height="20" rx="4" stroke-dasharray="3 3"/><path d="M10 20h20M25 15l5 5-5 5"/></svg>',
  };
  const NEEDS_PART = ['attach', 'move', 'stretch', 'rotate', 'insert'];
  const TARGET_LABEL = { attach: '내려놓을 자리', move: '놓을 자리', stretch: '당겨 갈 자리', rotate: '돌리는 중심', insert: '꽂을 구멍', hold: '누를 곳', tap: '누를 곳', swipe: '밀 곳' };
  const PLACE_HINT = {
    attach: '대상 부품(과 같이 들린 부품)이 들린 채로 시작해요. 처음 자리 그대로 내려가 붙어요.',
    move: '<i class="dot blue"></i>파란 상자 = 부품을 놓을 자리. 상자를 끌어 옮기고 모서리로 크기를 바꿔요.',
    stretch: '<i class="dot blue"></i>파란 상자 = 끝까지 당겼을 때 부품이 있을 자리. 늘어나는 부품은 그 사이를 채워요.',
    rotate: '<i class="dot blue"></i>파란 상자 가운데 = 돌아가는 중심. 부품이 중심에 있으면 제자리에서 돌아요.',
    insert: '<i class="dot blue"></i>파란 상자 = 꽂을 구멍 입구. 부품이 이 아래로 ‘깊이’만큼 들어가요.',
    hold: '<i class="dot blue"></i>파란 상자 = 꾹 누를 곳.',
    tap: '<i class="dot blue"></i>파란 상자 = 누를 곳.',
    swipe: '<i class="dot blue"></i>파란 상자 = 밀기 시작하는 곳.',
  };

  // 사진 불러 두기 (편집 화면 전체가 같이 씀)
  const imgs = new Map();
  function need(srcs) {
    return Promise.all(srcs.filter((s) => s && !imgs.has(s)).map((src) => new Promise((r) => {
      const i = new Image();
      i.onload = () => { imgs.set(src, i); r(); };
      i.onerror = () => r();
      i.src = src;
    })));
  }
  const allSrcs = (p) => [p.image, p.logo, ...p.views.flatMap((v) => [v.photo, v.base, ...v.parts.map((x) => x.img)])];

  async function render(id) {
    const saved = await Store.product(id);
    if (!saved) return UI.el('<p>상품을 찾을 수 없어요.</p>');
    const p = clone(saved);
    await need(allSrcs(p));
    let curView = p.views[0] && p.views[0].id, selPart = '', cur = 0, dirty = false;
    const touch = () => { dirty = true; v.querySelector('.ed-save').classList.add('is-dirty'); };
    App.setLeaveGuard((silent) => !dirty || (!silent && confirm('저장하지 않은 내용이 있어요. 그래도 나갈까요?')));
    const viewOf = (vid) => p.views.find((x) => x.id === vid) || p.views[0];
    const partName = (vid, pid) => { const d = World.partDef(p, vid, pid); return d ? d.name : ''; };

    const v = UI.el(`
      <section class="ed">
        <div class="sc-title ed-bar">
          <h1>상품 등록/수정</h1>
          <div class="sc-title-actions">
            <button type="button" class="btn-outline sm ed-preview">▶ 미리 해 보기</button>
            <button type="button" class="btn-primary sm ed-save">저장하기</button>
          </div>
        </div>

        <div class="ed-sec">
          <h2><span>1</span>기본 정보</h2>
          <div class="ed-grid">
            <label class="fld"><span>상품명</span><input name="name" placeholder="예: 공용 책상을 나만의 자리로 만드는 칸막이"></label>
            <label class="fld"><span>판매가 (원)</span><input name="price" type="number" min="0" step="100"></label>
            <label class="fld"><span>판매자 · 브랜드</span><input name="seller" placeholder="예: nook studio"></label>
            <label class="fld"><span>체험 완료 적립금 (원)</span><input name="point" type="number" min="0" step="100"></label>
          </div>
          <div class="ed-imgs">
            <div class="imgpick" data-key="image"><span>대표 사진</span></div>
            <div class="imgpick is-small" data-key="logo"><span>로고 (선택)</span></div>
          </div>
        </div>

        <div class="ed-sec">
          <h2><span>2</span>장면과 부품 <small>움직일 부분을 사진에서 오려 내면, 선 그림으로 바뀌어요</small></h2>
          <div class="style-pick seg"><button type="button" data-style="line">선 그림</button><button type="button" data-style="photo">사진 그대로</button></div>
          <div class="vw-tabs"></div>
          <div class="vw-body"></div>
        </div>

        <div class="ed-sec">
          <h2><span>3</span>사용법 글 <small>한 줄에 한 단계씩, 평소 말투로 써 주세요</small></h2>
          <div class="script">
            <textarea class="script-text" rows="5" placeholder="예)\n받침을 책상에 꾹 눌러 붙여요\n바디를 오른쪽으로 당겨 천을 늘려요\n손잡이를 시계 방향으로 돌려 잠가요 (4초 안에)\n펜을 플랫폼 구멍에 꽂아요"></textarea>
            <div class="script-side">
              <p class="hint"><b>부품 이름</b>을 그대로 쓰면 알아봐요</p>
              <p class="chips script-parts"></p>
              <p class="hint"><b>알아듣는 말</b> 붙이다 · 옮기다 · 당기다/늘리다 · 돌리다/잠그다/조이다 · 꽂다/끼우다 · 꾹 누르다 · 누르다 · 밀다<br>
              <b>숫자</b> 1.5초 (누르는 시간) · 90도 · 반시계 · “4초 안에” (제한 시간)</p>
              <button type="button" class="btn-primary sm script-go">글로 단계 만들기 ›</button>
            </div>
          </div>
        </div>

        <div class="ed-sec">
          <h2><span>4</span>단계 다듬기 <small>제안된 단계를 확인하고, 그림 위에서 자리를 맞춰요</small></h2>
          <div class="ed-steps">
            <ol class="ed-list"></ol>
            <div class="ed-step"></div>
          </div>
        </div>

        <div class="ed-sec">
          <h2><span>5</span>소리 <small>상황마다 나는 소리 묶음. 비슷한 상품끼리 같은 세트를 돌려 쓰세요</small></h2>
          <div class="ed-sound"></div>
        </div>
      </section>`);
    const $ = (q) => v.querySelector(q);

    // ---------- 1. 기본 정보 ----------
    v.querySelectorAll('.ed-grid input').forEach((inp) => {
      const k = inp.name;
      inp.value = p[k] ?? '';
      inp.addEventListener('input', () => { p[k] = inp.type === 'number' ? Number(inp.value) : inp.value; touch(); });
    });
    v.querySelectorAll('.ed-imgs .imgpick').forEach((box) => UI.imgPick(box, () => p[box.dataset.key], (src) => { p[box.dataset.key] = src; touch(); }));

    // =====================================================
    //  2. 장면과 부품
    // =====================================================
    function drawViews() {
      const tabs = $('.vw-tabs');
      tabs.innerHTML = p.views.map((x) => `<button type="button" data-v="${x.id}" class="${x.id === curView ? 'is-on' : ''}">${esc(x.name || '장면')} <small>${x.parts.length}</small></button>`).join('')
        + '<button type="button" class="vw-add">+ 장면</button>';
      tabs.querySelectorAll('[data-v]').forEach((b) => b.addEventListener('click', () => { curView = b.dataset.v; selPart = ''; drawViews(); }));
      tabs.querySelector('.vw-add').addEventListener('click', () => {
        const nv = Store.newView(p.views.length === 1 ? '위에서' : `장면 ${p.views.length + 1}`);
        p.views.push(nv); curView = nv.id; touch(); drawViews();
      });

      const vw = viewOf(curView);
      const body = $('.vw-body');
      body.innerHTML = `
        <div class="vw-head">
          <label class="fld inline"><span>장면 이름</span><input class="vw-name" maxlength="10" placeholder="예: 옆에서"></label>
          <label class="fld inline vw-detail" ${vw.photo ? '' : 'hidden'}><span>사진 디테일</span><input type="range" min="0" max="1" step="0.05" class="vw-detail-r"></label>
          <label class="check"><input type="checkbox" class="vw-table"> 책상 선</label>
          <input type="range" class="vw-table-y" min="0.3" max="0.86" step="0.005" aria-label="책상 선 높이">
          <span class="vw-spacer"></span>
          <button type="button" class="btn-ghost sm danger vw-del">장면 삭제</button>
        </div>
        <div class="vw-main">
          <div class="vw-left">
            <div class="st-stage vw-stage"><canvas></canvas></div>
            <p class="hint">부품을 끌어서 <b>처음 놓일 자리</b>를 정해요. 오른쪽 아래 동그라미로 크기를 바꿔요.</p>
          </div>
          <aside class="vw-side">
            <div class="imgpick vw-photo"><span>장면 사진 (선택)</span></div>
            <p class="hint">배경이 되는 사진이에요. 여기서 오려 낸 부품 자리는 자동으로 지워져요.</p>
            <div class="vw-part-actions">
              <button type="button" class="btn-primary sm vw-cut">✂ 사진에서 오려 내기</button>
              <button type="button" class="btn-outline sm vw-png">+ 투명 PNG</button>
            </div>
            <ul class="part-list"></ul>
          </aside>
        </div>`;
      const name = body.querySelector('.vw-name');
      name.value = vw.name;
      name.addEventListener('input', () => { vw.name = name.value; touch(); body.dispatchEvent(new Event('renamed')); tabs.querySelector(`[data-v="${vw.id}"]`).firstChild.textContent = (vw.name || '장면') + ' '; });
      const tb = body.querySelector('.vw-table'), ty = body.querySelector('.vw-table-y');
      tb.checked = vw.table != null; ty.value = vw.table ?? 0.79; ty.disabled = !tb.checked;
      tb.addEventListener('change', () => { vw.table = tb.checked ? Number(ty.value) : null; ty.disabled = !tb.checked; touch(); stage.draw(); });
      ty.addEventListener('input', () => { vw.table = Number(ty.value); touch(); stage.draw(); });
      body.querySelector('.vw-del').addEventListener('click', () => {
        if (p.views.length === 1) return UI.toast('장면은 하나 이상 있어야 해요');
        if (!confirm(`'${vw.name}' 장면과 그 부품을 지울까요?`)) return;
        p.views = p.views.filter((x) => x !== vw);
        p.steps.forEach((s) => { if (s.view === vw.id) { s.view = p.views[0].id; s.part = ''; } });
        curView = p.views[0].id; touch(); drawViews(); drawList(); drawStep();
      });
      UI.imgPick(body.querySelector('.vw-photo'), () => vw.photo, async (src) => {
        vw.photo = src; vw.base = ''; vw.line = null;   // 새 사진 → 선 그림도 새로
        await need([src]); await rebase(vw); touch(); drawViews();
      });
      body.querySelector('.vw-cut').addEventListener('click', () => cut(vw));
      body.querySelector('.vw-png').addEventListener('click', async () => {
        const src = await UI.pickImage();
        if (!src) return;
        await need([src]);
        const im = imgs.get(src), f = Guide.fit(im);
        const k = Math.min(1, 260 / Math.max(f.w, f.h));
        const part = Object.assign(Store.newPart(`부품 ${vw.parts.length + 1}`), { img: src, box: { x: 0.5, y: 0.5, w: f.w * k / S.w, h: f.h * k / S.h } });
        relinePart(part);
        vw.parts.push(part); selPart = part.id; touch(); drawParts(); stage.draw(); drawChips();
      });
      const dr = body.querySelector('.vw-detail-r');
      dr.value = vw.detail ?? CONFIG.LINEART.detail;
      dr.addEventListener('change', () => { vw.detail = Number(dr.value); relineView(vw); touch(); stage.draw(); });

      const stage = boxStage(body.querySelector('.vw-stage'), {
        paint(ctx) {
          const w = World.init(p);
          // 처음에 숨어 있는 부품도 편집할 때는 흐리게 보여 줌
          vw.parts.forEach((d) => { const s = w.views[vw.id][d.id]; if (d.hidden) { s.hidden = false; s.alpha = 0.4; } });
          if (!vw.photo && !vw.parts.length) emptyMsg(ctx, '✂ 사진에서 오려 내기로 부품을 만들어 주세요');
          World.draw(ctx, p, w, imgs, { view: vw.id });
        },
        boxes: () => vw.parts.map((d) => ({ id: d.id, box: d.box, color: d.id === selPart ? COL.target : COL.part, label: d.name, faint: d.id !== selPart })),
        onChange: () => { touch(); },
        onSelect: (pid) => { selPart = pid; drawParts(); },
      });

      function drawParts() {
        const ul = body.querySelector('.part-list');
        ul.innerHTML = vw.parts.length ? vw.parts.map((d, i) => `
          <li class="${d.id === selPart ? 'is-on' : ''}" data-p="${d.id}">
            <span class="part-thumb">${d.img ? `<img src="${esc(d.img)}" alt="">` : ''}</span>
            <input class="part-name" value="${esc(d.name)}" maxlength="12" aria-label="부품 이름">
            <span class="part-tools">
              <button type="button" data-do="up" title="뒤로 (먼저 그림)">↑</button>
              <button type="button" data-do="down" title="앞으로 (나중에 그림)">↓</button>
              <button type="button" data-do="del" title="삭제">✕</button>
            </span>
            <span class="part-opts">
              <label class="part-detail" title="안쪽 선 양">디테일 <input type="range" class="part-detail-r" min="0" max="1" step="0.05" value="${d.detail ?? CONFIG.LINEART.detail}"></label>
              <label>기울기 <input type="number" class="part-rot" value="${d.rot || 0}" step="15" min="-180" max="180">°</label>
              <label class="check"><input type="checkbox" class="part-hidden" ${d.hidden ? 'checked' : ''}> 처음엔 숨김</label>
            </span>
          </li>`).join('') : '<li class="muted part-empty">아직 부품이 없어요</li>';
        ul.querySelectorAll('li[data-p]').forEach((li) => {
          const d = vw.parts.find((x) => x.id === li.dataset.p), i = vw.parts.indexOf(d);
          li.addEventListener('click', (e) => { if (e.target.closest('input,button')) return; selPart = d.id; drawParts(); stage.draw(); });
          li.querySelector('.part-name').addEventListener('input', (e) => { d.name = e.target.value; touch(); drawChips(); stage.draw(); });
          li.querySelector('.part-rot').addEventListener('input', (e) => { d.rot = Number(e.target.value) || 0; touch(); stage.draw(); });
          li.querySelector('.part-detail-r').addEventListener('change', (e) => { d.detail = Number(e.target.value); relinePart(d); touch(); stage.draw(); });
          li.querySelector('.part-hidden').addEventListener('change', (e) => { d.hidden = e.target.checked; touch(); stage.draw(); });
          li.querySelectorAll('[data-do]').forEach((b) => b.addEventListener('click', async () => {
            const k = b.dataset.do;
            if (k === 'up' && i > 0) [vw.parts[i - 1], vw.parts[i]] = [vw.parts[i], vw.parts[i - 1]];
            if (k === 'down' && i < vw.parts.length - 1) [vw.parts[i + 1], vw.parts[i]] = [vw.parts[i], vw.parts[i + 1]];
            if (k === 'del') {
              if (!confirm(`'${d.name}' 부품을 지울까요?`)) return;
              vw.parts.splice(i, 1);
              p.steps.forEach((s) => { if (s.part === d.id) s.part = ''; if (s.stretch === d.id) s.stretch = ''; if (s.cover === d.id) s.cover = ''; s.with = (s.with || []).filter((x) => x !== d.id); });
              await rebase(vw);
              drawChips(); drawList(); drawStep();
            }
            touch(); drawParts(); stage.draw();
          }));
        });
      }
      drawParts();
    }

    // 오려 내기 → 부품 추가
    function cut(vw) {
      const photos = [];
      const add = (src, label) => { if (src && !photos.some((x) => x.src === src)) photos.push({ src, label }); };
      add(vw.photo, `${vw.name} 장면 사진`);
      p.views.forEach((x) => add(x.photo, `${x.name} 장면 사진`));
      add(p.image, '대표 사진');
      p.views.forEach((x) => x.parts.forEach((d) => d.cut && add(d.cut.src, '오려 냈던 사진')));
      const go = (src) => Cutout.open({
        photos, src, name: '',
        onDone: async ({ img, name, box, src: from, poly }) => {
          const part = Object.assign(Store.newPart(name), { img, box, cut: { src: from, poly } });
          vw.parts.push(part); selPart = part.id;
          await need([img]);
          relinePart(part);
          if (from === vw.photo) await rebase(vw);
          touch(); drawViews(); drawChips();
          UI.toast(`'${name}' 부품을 만들었어요`);
        },
      });
      if (photos.length) go(photos[0].src);
      else UI.pickImage().then((src) => { if (src) { add(src, '새 사진'); go(src); } });
    }

    // 장면 사진에서 부품 자리 지우기
    async function rebase(vw) {
      const polys = vw.parts.filter((d) => d.cut && d.cut.src === vw.photo).map((d) => d.cut.poly);
      vw.base = vw.photo && polys.length ? await Cutout.erase(vw.photo, polys) : '';
      if (vw.base) await need([vw.base]);
      relineView(vw);
    }

    // 사진 → 선 그림 (사진을 읽을 수 없으면 사진 그대로 보임)
    // (예시 상품처럼 손으로 그린 선 그림은 그대로 둠)
    function relinePart(d) {
      const im = imgs.get(d.img);
      if (!im || (d.line && d.line.hand)) return;
      try { d.line = Lineify.make(im, { detail: d.detail ?? CONFIG.LINEART.detail }); }
      catch (e) { UI.toast('이 사진은 선으로 바꿀 수 없어요 (직접 올린 사진만 돼요)'); }
    }
    function relineView(vw) {
      const im = imgs.get(vw.base || vw.photo);
      if (vw.line && vw.line.hand) return;
      vw.line = null;
      if (!im) return;
      try { vw.line = Lineify.make(im, { detail: vw.detail ?? CONFIG.LINEART.detail, dropWhite: true }); } catch (e) { /* 사진 그대로 */ }
    }

    // =====================================================
    //  3. 사용법 글
    // =====================================================
    const script = $('.script-text');
    script.value = p.script || '';
    script.addEventListener('input', () => { p.script = script.value; touch(); });
    function drawChips() {
      const names = p.views.flatMap((x) => x.parts.map((d) => `<span class="chip" title="${esc(x.name)}">${esc(d.name)}</span>`));
      $('.script-parts').innerHTML = names.length ? names.join('') : '<span class="muted">아직 부품이 없어요 (2에서 오려 내기)</span>';
    }
    $('.script-go').addEventListener('click', () => {
      if (!script.value.trim()) return UI.toast('사용법을 한 줄 이상 써 주세요');
      if (p.steps.length && !confirm('글을 기준으로 단계를 새로 만들까요? 4에서 다듬은 내용은 사라져요.')) return;
      p.steps = Parse.script(script.value, p);
      cur = 0; touch(); drawList(); drawStep();
      const missing = p.steps.filter((s) => NEEDS_PART.includes(s.behavior) && !s.part).length;
      UI.toast(`${p.steps.length}단계를 만들었어요${missing ? ` · 부품을 못 찾은 단계 ${missing}개` : ''}`);
      $('.ed-steps').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    // =====================================================
    //  4. 단계 다듬기
    // =====================================================
    const listEl = $('.ed-list'), stepEl = $('.ed-step');

    function drawList() {
      listEl.innerHTML = p.steps.map((s, i) => {
        const warn = NEEDS_PART.includes(s.behavior) && !s.part;
        return `
        <li class="${i === cur ? 'is-on' : ''} ${warn ? 'is-warn' : ''}" data-i="${i}">
          <span class="ed-num">${i + 1}</span>
          <span class="ed-ico">${ICON[s.behavior]}</span>
          <span class="ed-li-text"><b>${esc(s.title || B[s.behavior].label)}</b><small>${warn ? '부품을 골라 주세요' : esc(partName(s.view, s.part) || B[s.behavior].label)}${s.limit ? ` · ${s.limit}초 안에` : ''}</small></span>
          <span class="ed-li-tools">
            <button type="button" data-do="up" title="위로" aria-label="위로">↑</button>
            <button type="button" data-do="down" title="아래로" aria-label="아래로">↓</button>
            <button type="button" data-do="copy" title="복제" aria-label="복제">⧉</button>
            <button type="button" data-do="del" title="삭제" aria-label="삭제">✕</button>
          </span>
        </li>`;
      }).join('') + '<li class="ed-add"><button type="button">+ 단계 추가</button></li>';
      listEl.querySelectorAll('li[data-i]').forEach((li) => li.addEventListener('click', (e) => {
        const i = Number(li.dataset.i), d = e.target.closest('[data-do]') && e.target.closest('[data-do]').dataset.do;
        if (d === 'up' && i > 0) { [p.steps[i - 1], p.steps[i]] = [p.steps[i], p.steps[i - 1]]; cur = i - 1; touch(); }
        else if (d === 'down' && i < p.steps.length - 1) { [p.steps[i + 1], p.steps[i]] = [p.steps[i], p.steps[i + 1]]; cur = i + 1; touch(); }
        else if (d === 'copy') { const c = clone(p.steps[i]); c.id = Store.uid(); p.steps.splice(i + 1, 0, c); cur = i + 1; touch(); }
        else if (d === 'del') {
          if (!confirm(`${i + 1}단계를 지울까요?`)) return;
          p.steps.splice(i, 1); cur = Math.max(0, Math.min(cur, p.steps.length - 1)); touch();
        } else cur = i;
        drawList(); drawStep();
      }));
      listEl.querySelector('.ed-add button').addEventListener('click', () => {
        const prev = p.steps[p.steps.length - 1];
        p.steps.push(Store.newStep('tap', prev ? prev.view : curView));
        cur = p.steps.length - 1; touch(); drawList(); drawStep();
      });
    }

    function drawStep() {
      const s = p.steps[cur];
      if (!s) { stepEl.innerHTML = '<p class="muted st-empty">3에서 글을 쓰고 [글로 단계 만들기]를 누르거나, 왼쪽의 [+ 단계 추가]로 시작해요.</p>'; return; }
      const vw = viewOf(s.view);
      const opt = (list, val, none) => (none ? `<option value="">${none}</option>` : '') + list.map((d) => `<option value="${d.id}" ${d.id === val ? 'selected' : ''}>${esc(d.name)}</option>`).join('');
      stepEl.innerHTML = `
        <div class="st-head"><b>${cur + 1}단계</b> <span class="muted">${esc(s.title || B[s.behavior].label)}</span></div>

        <div class="st-block">
          <h3>문장</h3>
          <div class="st-line"><input data-f="text" placeholder="예: 바디를 오른쪽으로 당겨 천을 늘려요"><button type="button" class="btn-ghost sm st-reparse">글로 다시 맞추기</button></div>
          <p class="hint">설명서와 게임 화면 아래에 그대로 들어가요.</p>
        </div>

        <div class="st-block">
          <h3>동작</h3>
          <div class="st-actions">
            ${Object.keys(B).map((k) => `
              <button type="button" class="act ${s.behavior === k ? 'is-on' : ''}" data-act="${k}">
                ${ICON[k]}<b>${B[k].label}</b><small>${B[k].desc}</small>
              </button>`).join('')}
          </div>
        </div>

        <div class="st-block">
          <h3>무엇을</h3>
          <div class="ed-grid">
            <label class="fld"><span>장면</span><select data-f="view">${opt(p.views, s.view)}</select></label>
            <label class="fld"><span>대상 부품 ${NEEDS_PART.includes(s.behavior) ? '' : '<small>선택</small>'}</span><select data-f="part">${opt(vw.parts, s.part, '— 고르기 —')}</select></label>
            ${extrasHtml(s, vw, opt)}
          </div>
          <p class="hint">아래 그림에서 부품을 눌러도 대상 부품으로 골라져요.</p>
        </div>

        <div class="st-block">
          <h3>어디로</h3>
          <p class="hint">${PLACE_HINT[s.behavior]}</p>
          <div class="st-stage step-stage"><canvas></canvas></div>
        </div>

        <div class="st-block">
          <h3>제한 시간 <small class="muted">선택 · 시간이 지나면 ‘쾅’ 하고 앞 단계로</small></h3>
          <div class="st-limit">
            <label class="check"><input type="checkbox" class="lim-on" ${s.limit ? 'checked' : ''}> 제한 시간</label>
            <label class="fld inline"><input type="number" class="lim-sec" min="1" max="30" step="0.5" value="${s.limit || 4}">초 안에</label>
            <label class="fld inline"><span>못 하면</span><select class="lim-to">${p.steps.slice(0, cur + 1).map((x, i) => `<option value="${i}" ${i === (s.failTo || 0) ? 'selected' : ''}>${i + 1}단계 ${esc(x.title || '')}</option>`).join('')}</select><span>로 되돌아가기</span></label>
          </div>
        </div>

        <div class="st-block">
          <h3>문구</h3>
          <div class="ed-grid">
            <label class="fld"><span>단계 이름 <small>짧게 · 예: 붙이기</small></span><input data-f="title" maxlength="8"></label>
            <label class="fld"><span>화면 안내 <small>존댓말로 짧게</small></span><input data-f="verb" maxlength="16"></label>
            <label class="fld wide"><span>주의사항 <small>선택 · 설명서에 들어가요</small></span><input data-f="tip"></label>
          </div>
        </div>

        <div class="st-block">
          <h3>성공 소리</h3>
          <div class="st-sound">
            <select data-f="sound">
              <option value="">사운드 세트를 따름 (${esc(Sound.PRESETS[Sound.getSet(p.soundSet).map.success].label)})</option>
              ${Object.entries(Sound.PRESETS).map(([k, x]) => `<option value="${k}">${esc(x.label)}</option>`).join('')}
            </select>
            <button type="button" class="btn-ghost sm st-listen">▶ 듣기</button>
          </div>
        </div>`;

      // 글자 칸
      stepEl.querySelectorAll('input[data-f], select[data-f="sound"]').forEach((inp) => {
        inp.value = s[inp.dataset.f] ?? '';
        inp.addEventListener('input', () => { s[inp.dataset.f] = inp.value; touch(); if (inp.dataset.f === 'title') drawList(); });
      });
      // 장면 · 부품 고르기
      stepEl.querySelector('[data-f="view"]').addEventListener('change', (e) => {
        s.view = e.target.value;
        if (!World.partDef(p, s.view, s.part)) s.part = '';
        touch(); drawList(); drawStep();
      });
      stepEl.querySelector('[data-f="part"]').addEventListener('change', (e) => { setPart(s, e.target.value); });
      bindExtras(s);
      // 동작 바꾸기
      stepEl.querySelectorAll('.act').forEach((b) => b.addEventListener('click', () => {
        const old = s.behavior;
        s.behavior = b.dataset.act;
        if (!s.verb || s.verb === B[old].verb || Object.values(Parse.VERBS).includes(s.verb)) s.verb = B[s.behavior].verb;
        if (s.behavior === 'attach' && !(s.with || []).length) s.with = vw.parts.filter((d) => !d.hidden).map((d) => d.id);
        touch(); drawList(); drawStep();
      }));
      // 문장으로 다시 제안받기 (자리 · 소리 · 주의사항은 남김)
      stepEl.querySelector('.st-reparse').addEventListener('click', () => {
        const prevView = cur > 0 ? p.steps[cur - 1].view : p.views[0].id;
        const n = Parse.line(s.text, p, prevView);
        ['behavior', 'title', 'verb', 'view', 'part', 'with', 'stretch', 'cover', 'hold', 'deg', 'dir', 'limit', 'target'].forEach((k) => { s[k] = n[k]; });
        if (s.limit) s.failTo = Math.max(0, cur - 1);
        touch(); drawList(); drawStep();
        UI.toast(`'${B[s.behavior].label}'(으)로 맞췄어요`);
      });
      // 제한 시간
      const limOn = stepEl.querySelector('.lim-on'), limSec = stepEl.querySelector('.lim-sec'), limTo = stepEl.querySelector('.lim-to');
      const setLim = () => { s.limit = limOn.checked ? Number(limSec.value) || 4 : 0; s.failTo = Number(limTo.value); limSec.disabled = limTo.disabled = !limOn.checked; touch(); drawList(); };
      limSec.disabled = limTo.disabled = !limOn.checked;
      [limOn, limSec, limTo].forEach((x) => x.addEventListener('change', setLim));
      stepEl.querySelector('.st-listen').addEventListener('click', () => Sound.preview(s.sound || Sound.getSet(p.soundSet).map.success));

      // 그림: 이 단계를 시작할 때의 장면 + 안내 + 목표 상자
      const stage = boxStage(stepEl.querySelector('.step-stage'), {
        paint(ctx) {
          const w = World.stateAt(p, cur);
          World.draw(ctx, p, w, imgs, { view: s.view });
          if (!viewOf(s.view).parts.length && !viewOf(s.view).photo) emptyMsg(ctx, '2에서 이 장면에 부품을 먼저 만들어 주세요');
          Guide.stepMarks(ctx, p, w, s, imgs);
          // 대상 부품 테두리
          const b = World.boxOf(p, w, s.view, s.part);
          if (b) { ctx.save(); ctx.setLineDash([4, 4]); ctx.strokeStyle = COL.part; ctx.lineWidth = 2; ctx.strokeRect(b.x - b.w / 2, b.y - b.h / 2, b.w, b.h); ctx.restore(); }
        },
        boxes: () => (s.behavior === 'attach' && !s.land ? [] : [{ id: 'target', box: s.target, color: COL.target, label: TARGET_LABEL[s.behavior] }]),
        onChange: () => touch(),
        // 상자 밖을 누르면: 그 자리 부품을 대상으로
        onPick: (x, y) => {
          const w = World.stateAt(p, cur);
          const hit = [...viewOf(s.view).parts].reverse().find((d) => {
            const b = World.boxOf(p, w, s.view, d.id), st = World.st(w, s.view, d.id);
            return b && st && !st.hidden && Math.abs(x - b.x) <= b.w / 2 && Math.abs(y - b.y) <= b.h / 2;
          });
          if (hit && hit.id !== s.part) setPart(s, hit.id);
        },
      });
      stepEl._redraw = () => stage.draw();
    }

    function setPart(s, pid) {
      s.part = pid;
      // 부품을 바꾸면 목표 자리도 그 부품 근처로 (판매자가 처음부터 옮기지 않도록)
      const d = World.partDef(p, s.view, pid);
      if (d && ['rotate', 'hold', 'tap', 'swipe'].includes(s.behavior)) {
        const w = World.stateAt(p, p.steps.indexOf(s)), st = World.st(w, s.view, pid);
        if (st) s.target = { ...s.target, x: st.x / S.w, y: st.y / S.h };
      }
      touch(); drawList(); drawStep();
    }

    function extrasHtml(s, vw, opt) {
      switch (s.behavior) {
        case 'attach': return `
          <label class="fld"><span>누르는 시간</span><span class="rng"><input type="range" min="0.5" max="3" step="0.1" data-o="hold"><output></output>초</span></label>
          <label class="fld"><span>눌리는 바닥 <small>흡착판 · 고무발처럼 눌리는 아래쪽 높이 (없으면 0)</small></span><span class="rng"><input type="range" min="0" max="40" step="1" data-soft><output></output>%</span></label>
          <label class="check"><input type="checkbox" data-land ${s.land ? 'checked' : ''}> 다른 높이에 내려놓기 <small>파란 상자 자리까지 내려가 붙어요 (예: 들고 있던 부품을 바닥에)</small></label>
          <div class="fld wide"><span>같이 들려 있는 부품 <small>함께 내려가요</small></span><span class="chk-list">${vw.parts.map((d) => `<label class="check"><input type="checkbox" data-with="${d.id}" ${(s.with || []).includes(d.id) ? 'checked' : ''}> ${esc(d.name)}</label>`).join('')}</span></div>`;
        case 'stretch': return `<label class="fld"><span>함께 늘어나는 부품 <small>천 · 줄 · 케이블</small></span><select data-o="stretch">${opt(vw.parts.filter((d) => d.id !== s.part), s.stretch, '없음')}</select></label>
          <label class="check"><input type="checkbox" data-air ${s.air ? 'checked' : ''}> 들어 올린 채로 당기기 <small>뒤에 '붙이기' 단계를 두면 그때 내려놓아요</small></label>`;
        case 'rotate': return `
          <label class="fld"><span>돌리는 각도</span><span class="rng"><input type="range" min="15" max="360" step="5" data-o="deg"><output></output>°</span></label>
          <label class="fld"><span>방향</span><select data-o="cw"><option value="1">시계 방향</option><option value="-1">반시계 방향</option></select></label>`;
        case 'insert': return `
          <label class="fld"><span>앞에서 가리는 부품 <small>꽂힌 부품이 그 뒤로 들어가요</small></span><select data-o="cover">${opt(vw.parts.filter((d) => d.id !== s.part), s.cover, '없음')}</select></label>
          <label class="fld"><span>들어가는 깊이</span><span class="rng"><input type="range" min="10" max="320" step="5" data-o="depth"><output></output>px</span></label>`;
        case 'hold': return `<label class="fld"><span>누르는 시간</span><span class="rng"><input type="range" min="0.5" max="3" step="0.1" data-o="hold"><output></output>초</span></label>`;
        case 'swipe': return `<div class="fld"><span>방향</span><div class="seg">${[['left', '← 왼쪽'], ['up', '↑ 위'], ['down', '↓ 아래'], ['right', '오른쪽 →']].map(([d, l]) => `<button type="button" data-dir="${d}" class="${s.dir === d ? 'is-on' : ''}">${l}</button>`).join('')}</div></div>`;
        default: return '';
      }
    }

    function bindExtras(s) {
      const redraw = () => stepEl._redraw && stepEl._redraw();
      stepEl.querySelectorAll('input[type=range][data-o]').forEach((r) => {
        const k = r.dataset.o, out = r.nextElementSibling;
        r.value = k === 'deg' ? Math.abs(s.deg) : s[k];
        out.textContent = r.value;
        r.addEventListener('input', () => {
          out.textContent = r.value;
          if (k === 'deg') s.deg = Number(r.value) * (Math.sign(s.deg) || 1); else s[k] = Number(r.value);
          touch(); redraw();
        });
      });
      const cw = stepEl.querySelector('[data-o=cw]');
      if (cw) { cw.value = String(Math.sign(s.deg) || 1); cw.addEventListener('change', () => { s.deg = Math.abs(s.deg) * Number(cw.value); touch(); redraw(); }); }
      ['stretch', 'cover'].forEach((k) => {
        const sel = stepEl.querySelector(`select[data-o=${k}]`);
        if (sel) sel.addEventListener('change', () => { s[k] = sel.value; touch(); redraw(); });
      });
      const soft = stepEl.querySelector('[data-soft]');
      if (soft) {
        const d = World.partDef(p, s.view, s.part), out = soft.nextElementSibling;
        soft.disabled = !d;
        soft.value = Math.round(((d && d.soft) || 0) * 100); out.textContent = soft.value;
        soft.addEventListener('input', () => { out.textContent = soft.value; if (d) { d.soft = Number(soft.value) / 100; touch(); redraw(); } });
      }
      const land = stepEl.querySelector('[data-land]');
      if (land) land.addEventListener('change', () => {
        s.land = land.checked;
        if (s.land) {   // 처음 켜면 지금 부품 자리에서 시작
          const w = World.stateAt(p, p.steps.indexOf(s)), b = World.boxOf(p, w, s.view, s.part);
          if (b) s.target = { x: b.x / S.w, y: (b.y + (World.st(w, s.view, s.part).lift || 0)) / S.h, w: b.w / S.w, h: b.h / S.h };
        }
        touch(); drawStep();
      });
      const air = stepEl.querySelector('[data-air]');
      if (air) air.addEventListener('change', () => { s.air = air.checked ? CONFIG.BEHAVIORS.attach.lift : 0; touch(); redraw(); });
      stepEl.querySelectorAll('[data-with]').forEach((c) => c.addEventListener('change', () => {
        s.with = [...stepEl.querySelectorAll('[data-with]:checked')].map((x) => x.dataset.with);
        touch(); redraw();
      }));
      stepEl.querySelectorAll('[data-dir]').forEach((b) => b.addEventListener('click', () => {
        s.dir = b.dataset.dir; touch();
        stepEl.querySelectorAll('[data-dir]').forEach((x) => x.classList.toggle('is-on', x === b));
        redraw();
      }));
    }

    // =====================================================
    //  5. 소리
    // =====================================================
    function drawSound() {
      const box = $('.ed-sound');
      const set = Sound.getSet(p.soundSet);
      box.innerHTML = `
        <div class="snd-pick">
          <select>${Sound.allSets().map((x) => `<option value="${x.id}" ${x.id === set.id ? 'selected' : ''}>${esc(x.name)}${x.desc ? ' — ' + esc(x.desc) : ''}</option>`).join('')}</select>
          <a href="#/seller/sounds" class="link">세트 만들기 · 고치기 ›</a>
        </div>
        <ul class="snd-rows">${Sound.SITUATIONS.map((x) => `
          <li><span>${x.label}</span><b>${esc((Sound.PRESETS[set.map[x.key]] || Sound.PRESETS.none).label)}</b><button type="button" class="btn-ghost sm" data-k="${x.key}">▶</button></li>`).join('')}
        </ul>`;
      box.querySelector('select').addEventListener('change', (e) => { p.soundSet = e.target.value; touch(); drawSound(); drawStep(); });
      box.querySelectorAll('[data-k]').forEach((b) => b.addEventListener('click', () => Sound.preview(set.map[b.dataset.k], 2)));
    }

    // ---------- 저장 · 미리 해 보기 ----------
    $('.ed-save').addEventListener('click', async () => {
      await Store.saveProduct(p);
      dirty = false;
      $('.ed-save').classList.remove('is-dirty');
      UI.toast('저장했어요');
    });
    $('.ed-preview').addEventListener('click', () => {
      if (!p.steps.length) return UI.toast('단계를 먼저 만들어 주세요');
      const bad = p.steps.findIndex((s) => NEEDS_PART.includes(s.behavior) && !World.partDef(p, s.view, s.part));
      if (bad >= 0) { cur = bad; drawList(); drawStep(); return UI.toast(`${bad + 1}단계의 대상 부품을 골라 주세요`); }
      const o = UI.overlay('is-game is-preview');
      const game = Player.start(o.body, p, {
        onExit: () => { game.destroy(); o.close(); },
        clearActions: [
          { label: '다시 하기', primary: true, onClick: () => game.restart() },
          { label: '편집으로 돌아가기', onClick: () => { game.destroy(); o.close(); } },
        ],
      });
    });

    // 그림 방식
    const paintStyle = () => v.querySelectorAll('[data-style]').forEach((b) => b.classList.toggle('is-on', b.dataset.style === (p.style || 'line')));
    v.querySelectorAll('[data-style]').forEach((b) => b.addEventListener('click', () => {
      p.style = b.dataset.style; touch(); paintStyle();
      if (p.style === 'line') World.ensureLines(p, imgs);
      drawViews(); drawStep();
    }));
    paintStyle();
    if (World.isLine(p)) World.ensureLines(p, imgs);

    drawViews(); drawChips(); drawList(); drawStep(); drawSound();
    return v;
  }

  function emptyMsg(ctx, msg) {
    ctx.save();
    ctx.font = '500 26px "Noto Sans KR", sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(0,0,0,.3)';
    ctx.fillText(msg, S.w / 2, S.h / 2);
    ctx.restore();
  }

  // =====================================================
  //  무대 위 상자 편집: 상자를 끌어 옮기고, 오른쪽 아래 동그라미로 크기 조절
  //  boxes() → [{ id, box(0~1 중심 기준, 직접 고침), color, label, faint }]
  // =====================================================
  function boxStage(host, { paint, boxes, onChange, onSelect, onPick }) {
    const canvas = host.querySelector('canvas');
    const ctx = canvas.getContext('2d');
    let k = 1, drag = null;

    function draw() {
      const w = host.clientWidth || 600;
      k = w / S.w;
      const dpr = Math.min(devicePixelRatio || 1, 2);
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(S.h * k * dpr);
      canvas.style.height = (S.h * k) + 'px';
      ctx.setTransform(k * dpr, 0, 0, k * dpr, 0, 0);
      ctx.fillStyle = COL.bg; ctx.fillRect(0, 0, S.w, S.h);
      ctx.save(); ctx.setLineDash([4, 6]); ctx.strokeStyle = 'rgba(0,0,0,.1)'; ctx.lineWidth = 2;
      ctx.strokeRect(S.photoPad, S.photoTop, S.w - S.photoPad * 2, S.photoBottom - S.photoTop); ctx.restore();
      paint(ctx);
      boxes().forEach((x) => {
        const b = Guide.px(x.box);
        ctx.save();
        ctx.globalAlpha = x.faint ? 0.55 : 1;
        Guide.dashedBox(ctx, b, x.color, { width: 2.5, fill: x.faint ? 0 : 0.08 });
        ctx.fillStyle = '#fff'; ctx.strokeStyle = x.color; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(b.x + b.w / 2, b.y + b.h / 2, 10, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        if (x.label) {
          ctx.font = '700 18px "Noto Sans KR", sans-serif'; ctx.fillStyle = x.color; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
          ctx.fillText(x.label, b.x - b.w / 2, b.y - b.h / 2 - 8);
        }
        ctx.restore();
      });
    }

    const pos = (e) => { const r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left) / k, y: (e.clientY - r.top) / k }; };
    function hit(x, y) {
      const list = boxes().slice().reverse();   // 위에 그려진 것부터
      for (const it of list) { const b = Guide.px(it.box); if (Math.hypot(x - (b.x + b.w / 2), y - (b.y + b.h / 2)) < 20) return { it, mode: 'size' }; }
      for (const it of list) { const b = Guide.px(it.box); if (Math.abs(x - b.x) <= b.w / 2 && Math.abs(y - b.y) <= b.h / 2) return { it, mode: 'move' }; }
      return null;
    }
    canvas.addEventListener('pointerdown', (e) => {
      const q = pos(e), h = hit(q.x, q.y);
      if (!h) { if (onPick) { onPick(q.x, q.y); } return; }
      if (onSelect) onSelect(h.it.id);
      drag = { ...h, sx: q.x, sy: q.y, b0: { ...h.it.box } };
      canvas.setPointerCapture(e.pointerId);
      draw();
    });
    canvas.addEventListener('pointermove', (e) => {
      const q = pos(e);
      if (!drag) { const h = hit(q.x, q.y); canvas.style.cursor = h ? (h.mode === 'size' ? 'nwse-resize' : 'move') : (onPick ? 'pointer' : 'default'); return; }
      const dx = (q.x - drag.sx) / S.w, dy = (q.y - drag.sy) / S.h, b = drag.it.box, b0 = drag.b0;
      if (drag.mode === 'move') { b.x = Math.max(0, Math.min(1, b0.x + dx)); b.y = Math.max(0, Math.min(1, b0.y + dy)); }
      else {
        // 왼쪽 위 모서리는 그대로, 비율은 그대로 두고 크기만 (부품이 찌그러지지 않게)
        const s = Math.max(0.15, 1 + ((q.x - drag.sx) / (b0.w * S.w) + (q.y - drag.sy) / (b0.h * S.h)) / 2);
        const keep = drag.it.id !== 'target';
        const w = Math.max(0.01, keep ? b0.w * s : b0.w + dx), h = Math.max(0.015, keep ? b0.h * s : b0.h + dy);
        b.x = b0.x - b0.w / 2 + w / 2; b.y = b0.y - b0.h / 2 + h / 2; b.w = w; b.h = h;
      }
      onChange(); draw();
    });
    const end = () => { drag = null; };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    new ResizeObserver(() => draw()).observe(host);
    draw();
    return { draw };
  }

  return { render, ICON };
})();
