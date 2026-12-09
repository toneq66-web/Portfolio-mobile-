// =========================================================
//  설명서 — 게임과 같은 장면 · 단계 데이터로 A4 단계별 설명서를 만듦
//  단계마다: '이렇게 하세요'(시작 장면 + 안내 표시) → '이렇게 돼요'(성공한 모습)
//  [PDF로 저장] = 브라우저 인쇄 → 'PDF로 저장'
// =========================================================

const Manual = (() => {
  const esc = UI.esc;
  const B = CONFIG.BEHAVIORS, S = CONFIG.STAGE;

  async function render(id) {
    const p = id && await Store.product(id);
    if (!p) return UI.el('<main class="shop-empty"><p>상품을 찾을 수 없어요.</p></main>');
    const r = await Store.result(p.id);
    const imgs = await World.load(p);
    const date = new Date().toLocaleDateString('ko-KR');
    // 선 그림 방식이면 표지도 선 그림 (마지막 단계를 마친 모습)
    const cover = World.isLine(p) ? '' : p.image || (p.views.find((v) => v.photo) || {}).photo || '';
    const title = (s) => s.title || B[s.behavior].label;

    const v = UI.el(`
      <div class="man">
        <div class="man-bar">
          <button type="button" class="btn-ghost sm man-back">‹ 돌아가기</button>
          <span class="muted">A4 · 단계 ${p.steps.length}개</span>
          <button type="button" class="btn-primary sm man-print">PDF로 저장</button>
        </div>
        <div class="man-doc">
          <section class="sheet cover">
            <div class="cover-top">
              ${p.logo ? `<img class="cover-logo" src="${esc(p.logo)}" alt="">` : `<p class="cover-brand">${esc(p.seller || '')}</p>`}
              <p class="cover-kind">사용설명서</p>
            </div>
            <h1>${esc(p.name || '제품')}</h1>
            <div class="cover-img">${cover ? `<img src="${esc(cover)}" alt="">` : '<canvas class="cover-canvas"></canvas>'}</div>
            <ol class="cover-toc">
              ${p.steps.map((s, i) => `<li><span>${String(i + 1).padStart(2, '0')}</span>${esc(title(s))}<em>${esc(actionLine(p, s))}</em></li>`).join('')}
            </ol>
            <footer class="cover-foot">
              ${r ? `<span class="cover-badge">체험 완료</span> ${r.time.toFixed(1)}초 · 실수 ${r.mistakes}번 · ` : ''}${date} · ${esc(p.seller || '')}
            </footer>
          </section>
          <section class="sheet steps-sheet">
            ${p.steps.map((s, i) => `
              <article class="mstep" data-i="${i}">
                <header><span class="mstep-n">STEP ${i + 1}</span><h2>${esc(title(s))}</h2><span class="mstep-act">${esc(actionLine(p, s))}</span></header>
                <div class="mstep-figs">
                  <figure class="mstep-fig"><canvas data-kind="do"></canvas><figcaption>이렇게 하세요</figcaption></figure>
                  <figure class="mstep-fig is-after"><canvas data-kind="done"></canvas><figcaption>이렇게 되면 성공</figcaption></figure>
                </div>
                ${s.text ? `<p class="mstep-text">${esc(s.text)}</p>` : ''}
                ${s.limit ? `<p class="mstep-tip"><b>시간</b>${s.limit}초 안에 해 주세요.</p>` : ''}
                ${s.tip ? `<p class="mstep-tip"><b>주의</b>${esc(s.tip)}</p>` : ''}
              </article>`).join('')}
            <footer class="sheet-foot">${esc(p.name || '')} · ${esc(CONFIG.SHOP.name)} 체험형 사용설명서로 만든 문서예요.</footer>
          </section>
        </div>
      </div>`);

    v.querySelector('.man-back').addEventListener('click', () => (history.length > 1 ? history.back() : UI.go('#/')));
    v.querySelector('.man-print').addEventListener('click', () => {
      const old = document.title;
      document.title = `${p.name || '제품'} 사용설명서`;   // PDF 파일 이름이 됨
      window.print();
      setTimeout(() => { document.title = old; }, 500);
    });

    v.querySelectorAll('.mstep').forEach((art) => {
      const i = Number(art.dataset.i), s = p.steps[i];
      const start = World.stateAt(p, i);
      const end = World.clone(start);
      World.finish(end, p, s);
      // 두 그림이 같은 영역을 같은 크기로 보여 주도록: 두 그림에 들어가는 것을 모두 합친 영역으로 자름
      const box = union(bounds(p, s, start, imgs, true), bounds(p, s, end, imgs, false));
      art.querySelectorAll('canvas').forEach((c) => figure(c, p, s, c.dataset.kind === 'do' ? start : end, imgs, c.dataset.kind === 'do', box));
    });
    const cc = v.querySelector('.cover-canvas');
    if (cc && p.steps.length) {   // 대표 사진이 없으면 마지막 단계를 마친 모습
      const w = World.stateAt(p, p.steps.length - 1);
      World.finish(w, p, p.steps[p.steps.length - 1]);
      figure(cc, p, { view: w.view, behavior: 'none' }, w, imgs, false);
    }
    return v;
  }

  // 동작을 한 줄로: "꾹 눌러 붙이기 · 1.5초"
  function actionLine(p, s) {
    const part = World.partDef(p, s.view, s.part);
    const who = part ? `${part.name} · ` : '';
    const dir = { left: '왼쪽으로', right: '오른쪽으로', up: '위로', down: '아래로' };
    const extra = {
      attach: `${s.hold}초 꾹`,
      hold: `${s.hold}초`,
      rotate: `${s.deg < 0 ? '반시계' : '시계'} 방향 ${Math.abs(s.deg)}°`,
      swipe: dir[s.dir],
    }[s.behavior];
    return `${who}${B[s.behavior].label}${extra ? ' · ' + extra : ''}`;
  }

  const union = (a, b) => ({ x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) });

  // 장면에서 내용이 있는 영역 (+ 하세요 그림이면 안내 표시 · 꽂힐 자리의 흐린 부품까지)
  function bounds(p, s, world, imgs, marks) {
    const vid = s.view || world.view;
    const vw = World.viewDef(p, vid);
    let x0 = S.w, y0 = S.h, x1 = 0, y1 = 0;
    const add = (b) => { x0 = Math.min(x0, b.x - b.w / 2); y0 = Math.min(y0, b.y - b.h / 2); x1 = Math.max(x1, b.x + b.w / 2); y1 = Math.max(y1, b.y + b.h / 2); };
    const bg = vw && imgs.get(vw.base || vw.photo);
    if (bg) { const f = Guide.fit(bg); add({ x: f.x + f.w / 2, y: f.y + f.h / 2, w: f.w, h: f.h }); }
    if (vw) vw.parts.forEach((d) => {
      const st = World.st(world, vid, d.id);
      if (!st || st.hidden) return;
      if (st.span) {
        const sp = st.span, a = sp.sign > 0 ? sp.a : sp.a - sp.len;
        add(sp.axis === 'x' ? { x: a + sp.len / 2, y: sp.c, w: sp.len, h: sp.t } : { x: sp.c, y: a + sp.len / 2, w: sp.t, h: sp.len });
      } else add(World.boxOf(p, world, vid, d.id));
    });
    if (marks && s.target && s.behavior !== 'attach') {
      const t = World.px(s.target);
      add({ ...t, h: t.h + (['tap', 'hold'].includes(s.behavior) ? 180 : 0) });
      if (s.behavior === 'rotate') { const st = World.st(world, vid, s.part); if (st) { const R = Math.hypot(st.x - t.x, st.y - t.y) + 20; add({ x: t.x, y: t.y, w: R * 2, h: R * 2 }); } }
    }
    if (marks && s.behavior === 'attach') { const b = World.boxOf(p, world, vid, s.part); if (b) add({ x: b.x, y: b.y + b.h / 2 + 34, w: 20, h: 60 }); }
    if (marks && s.behavior === 'insert') {   // 꽂힐 자리에 그리는 흐린 부품 (구멍 위로 길게 나옴)
      const d = World.partDef(p, vid, s.part);
      if (d) { const t = World.px(s.target), h = World.sizeOf(d).h, w = World.sizeOf(d).w; add({ x: t.x, y: t.y + (s.depth || B.insert.depth) - h / 2 - 35, w, h: h + 70 }); }   // 위 화살표까지
    }
    if (vw && vw.table != null) { y1 = Math.max(y1, vw.table * S.h + 6); }
    if (x1 <= x0) { x0 = S.photoPad; y0 = S.photoTop; x1 = S.w - S.photoPad; y1 = S.photoBottom; }
    const pad = 28;
    return { x0: Math.max(0, x0 - pad), y0: Math.max(0, y0 - pad), x1: Math.min(S.w, x1 + pad), y1: Math.min(S.h, y1 + pad) };
  }

  // 장면 + (하세요 그림이면) 안내 표시를 그림. box: 자를 영역 (없으면 이 그림 내용만큼)
  function figure(canvas, p, s, world, imgs, marks, box = bounds(p, s, world, imgs, marks)) {
    const vid = s.view || world.view;
    const { x0, y0, x1, y1 } = box;

    const k = 2;   // 인쇄용으로 2배 선명하게
    canvas.width = Math.round((x1 - x0) * k); canvas.height = Math.round((y1 - y0) * k);
    canvas.style.aspectRatio = `${x1 - x0} / ${y1 - y0}`;
    const ctx = canvas.getContext('2d');
    ctx.setTransform(k, 0, 0, k, -x0 * k, -y0 * k);
    ctx.fillStyle = CONFIG.COLORS.bg; ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    // 설명서에서는 들린 모습 대신 제자리 + 화살표
    const w = World.clone(world);
    if (!marks) Object.values(w.views[vid] || {}).forEach((st) => { st.lift = Math.min(0, st.lift); });
    World.draw(ctx, p, w, imgs, { view: vid });
    if (marks) Guide.stepMarks(ctx, p, w, s, imgs);
  }

  return { render };
})();
