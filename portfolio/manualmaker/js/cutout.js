// =========================================================
//  부품 오려내기 — 사진 위에서 부품 테두리를 클릭으로 따라 그리면 그 부분이 부품이 됨
//  · 점 찍기: 클릭할 때마다 점, 첫 점을 다시 누르거나 두 번 클릭하면 닫힘
//  · 네모: 끌어서 사각형으로 한 번에
//  · 흰 배경 지우기: 밝고 색이 없는 부분을 투명하게 (배경 위에서 찍은 사진용)
//  Cutout.open({ photos, src, name, onDone({ img, name, box, src, poly }) })
// =========================================================

const Cutout = (() => {
  const S = CONFIG.STAGE, C = CONFIG.CUT;
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const load = (src) => new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.onerror = () => r(null); i.src = src; });

  function open({ photos, src, name = '', onDone }) {
    const o = UI.overlay('is-modal');
    o.body.innerHTML = `
      <div class="cut">
        <header class="cut-head">
          <h2>부품 오려내기</h2>
          <button type="button" class="btn-ghost sm cut-close">닫기</button>
        </header>
        <div class="cut-tools">
          <label class="fld inline"><span>사진</span><select class="cut-src">
            ${photos.map((p) => `<option value="${esc(p.src)}" ${p.src === src ? 'selected' : ''}>${esc(p.label)}</option>`).join('')}
          </select></label>
          <button type="button" class="btn-outline sm cut-upload">+ 새 사진</button>
          <div class="seg cut-mode"><button type="button" data-m="poly" class="is-on">점 찍기</button><button type="button" data-m="rect">네모</button></div>
          <button type="button" class="btn-ghost sm cut-undo">한 점 지우기</button>
          <button type="button" class="btn-ghost sm cut-reset">다시 그리기</button>
        </div>
        <p class="hint cut-hint">부품 테두리를 따라 클릭해 주세요. 첫 점을 다시 누르면 닫혀요.</p>
        <div class="cut-main">
          <div class="cut-stage"><canvas></canvas></div>
          <aside class="cut-side">
            <div class="cut-preview"><canvas></canvas><canvas class="cut-line"></canvas><span class="muted">오려 낸 모습 · 선 그림</span></div>
            <label class="check"><input type="checkbox" class="cut-white" checked> 흰 배경 지우기</label>
            <label class="fld"><span>부품 이름 <small>글에 쓸 이름 · 예: 바디</small></span><input class="cut-name" value="${esc(name)}" maxlength="12"></label>
            <button type="button" class="btn-primary cut-save" disabled>부품으로 저장</button>
          </aside>
        </div>
      </div>`;

    const $ = (q) => o.body.querySelector(q);
    const cv = $('.cut-stage canvas'), ctx = cv.getContext('2d');
    const pv = $('.cut-preview canvas'), pctx = pv.getContext('2d');
    let img = null, k = 1, pts = [], closed = false, mode = 'poly', rect = null, hover = null, result = null;
    const lineClear = () => { const lc = $('.cut-line'); lc.getContext('2d').clearRect(0, 0, lc.width, lc.height); };

    async function setSrc(s) {
      src = s; img = await load(s); pts = []; closed = false; result = null;
      layout(); draw(); preview();
    }
    function layout() {
      if (!img) return;
      const box = $('.cut-stage');
      const maxW = box.clientWidth || 800, maxH = Math.min(innerHeight * 0.62, 560);
      k = Math.min(maxW / img.naturalWidth, maxH / img.naturalHeight);
      cv.width = Math.round(img.naturalWidth * k); cv.height = Math.round(img.naturalHeight * k);
    }
    function draw() {
      ctx.clearRect(0, 0, cv.width, cv.height);
      if (!img) return;
      ctx.drawImage(img, 0, 0, cv.width, cv.height);
      if (!pts.length) return;
      ctx.save();
      // 바깥은 어둡게
      if (closed) {
        ctx.fillStyle = 'rgba(0,0,0,.45)';
        ctx.beginPath(); ctx.rect(0, 0, cv.width, cv.height);
        pts.forEach((p, i) => (i ? ctx.lineTo(p.x * k, p.y * k) : ctx.moveTo(p.x * k, p.y * k)));
        ctx.closePath(); ctx.fill('evenodd');
      }
      ctx.strokeStyle = CONFIG.COLORS.target; ctx.lineWidth = 2;
      ctx.beginPath();
      pts.forEach((p, i) => (i ? ctx.lineTo(p.x * k, p.y * k) : ctx.moveTo(p.x * k, p.y * k)));
      if (closed) ctx.closePath();
      else if (hover) ctx.lineTo(hover.x * k, hover.y * k);
      ctx.stroke();
      pts.forEach((p, i) => {
        ctx.beginPath(); ctx.arc(p.x * k, p.y * k, i === 0 && !closed ? 7 : 4, 0, Math.PI * 2);
        ctx.fillStyle = i === 0 ? CONFIG.COLORS.part : '#fff'; ctx.fill(); ctx.stroke();
      });
      ctx.restore();
    }

    // 오려 낸 결과 (투명 PNG) 만들기
    function preview() {
      result = null;
      $('.cut-save').disabled = true;
      pv.width = 240; pv.height = 180;
      pctx.clearRect(0, 0, pv.width, pv.height);
      lineClear();
      if (!closed || pts.length < 3 || !img) return;
      const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
      const x0 = Math.max(0, Math.floor(Math.min(...xs))), y0 = Math.max(0, Math.floor(Math.min(...ys)));
      const x1 = Math.min(img.naturalWidth, Math.ceil(Math.max(...xs))), y1 = Math.min(img.naturalHeight, Math.ceil(Math.max(...ys)));
      const w = x1 - x0, h = y1 - y0;
      if (w < 4 || h < 4) return;
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      const g = c.getContext('2d');
      g.beginPath();
      pts.forEach((p, i) => (i ? g.lineTo(p.x - x0, p.y - y0) : g.moveTo(p.x - x0, p.y - y0)));
      g.closePath(); g.clip();
      g.drawImage(img, -x0, -y0);
      let data;
      try { data = g.getImageData(0, 0, w, h); }
      catch (e) { UI.toast('이 사진은 오릴 수 없어요. 직접 올린 사진을 써 주세요'); return; }
      if ($('.cut-white').checked) removeWhite(data);
      g.putImageData(data, 0, 0);
      const t = trim(data);
      if (!t) return;
      const out = document.createElement('canvas');
      out.width = t.w; out.height = t.h;
      out.getContext('2d').drawImage(c, -t.x, -t.y);
      result = { canvas: out, x: x0 + t.x, y: y0 + t.y, w: t.w, h: t.h };
      const pk = Math.min(pv.width / t.w, pv.height / t.h);
      pctx.drawImage(out, (pv.width - t.w * pk) / 2, (pv.height - t.h * pk) / 2, t.w * pk, t.h * pk);
      // 선 그림 미리보기
      const lc = $('.cut-line'), lctx = lc.getContext('2d');
      lc.width = pv.width; lc.height = pv.height;
      lctx.fillStyle = CONFIG.COLORS.bg; lctx.fillRect(0, 0, lc.width, lc.height);
      try { Lineify.draw(lctx, Lineify.make(out), (lc.width - t.w * pk) / 2, (lc.height - t.h * pk) / 2, t.w * pk, t.h * pk, { lw: 2 }); } catch (e) { /* 미리보기만 생략 */ }
      $('.cut-save').disabled = false;
    }

    // 밝고 색이 거의 없는 픽셀 → 투명 (경계는 부드럽게)
    function removeWhite(data) {
      const d = data.data;
      for (let i = 0; i < d.length; i += 4) {
        const mn = Math.min(d[i], d[i + 1], d[i + 2]), mx = Math.max(d[i], d[i + 1], d[i + 2]);
        if (mx - mn > C.gray) continue;
        if (mn >= C.white) d[i + 3] = 0;
        else if (mn > C.white - C.soft) d[i + 3] = Math.round(d[i + 3] * (C.white - mn) / C.soft);
      }
    }
    // 투명한 가장자리 잘라내기
    function trim(data) {
      const { width: w, height: h, data: d } = data;
      let x0 = w, y0 = h, x1 = -1, y1 = -1;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        if (d[(y * w + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      }
      return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
    }

    // ---------- 입력 ----------
    const at = (e) => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) / k, y: (e.clientY - r.top) / k }; };
    cv.addEventListener('pointerdown', (e) => {
      if (!img) return;
      const p = at(e);
      if (mode === 'rect') { rect = { x: p.x, y: p.y }; pts = []; closed = false; cv.setPointerCapture(e.pointerId); return; }
      if (closed) { pts = []; closed = false; }
      if (pts.length >= 3 && Math.hypot(p.x - pts[0].x, p.y - pts[0].y) * k < 12) { closed = true; preview(); }
      else pts.push(p);
      draw();
    });
    cv.addEventListener('pointermove', (e) => {
      const p = at(e);
      if (mode === 'rect' && rect) {
        pts = [{ x: rect.x, y: rect.y }, { x: p.x, y: rect.y }, { x: p.x, y: p.y }, { x: rect.x, y: p.y }];
        draw(); return;
      }
      hover = p; if (!closed) draw();
    });
    cv.addEventListener('pointerup', () => { if (mode === 'rect' && rect) { rect = null; if (pts.length) { closed = true; draw(); preview(); } } });
    cv.addEventListener('dblclick', () => { if (mode === 'poly' && pts.length >= 3) { closed = true; draw(); preview(); } });

    $('.cut-mode').addEventListener('click', (e) => {
      const m = e.target.dataset.m; if (!m) return;
      mode = m; pts = []; closed = false;
      $('.cut-mode').querySelectorAll('button').forEach((b) => b.classList.toggle('is-on', b.dataset.m === m));
      $('.cut-hint').textContent = m === 'rect' ? '부품을 감싸도록 끌어서 네모를 그려 주세요.' : '부품 테두리를 따라 클릭해 주세요. 첫 점을 다시 누르면 닫혀요.';
      draw(); preview();
    });
    $('.cut-undo').addEventListener('click', () => { if (closed) closed = false; else pts.pop(); draw(); preview(); });
    $('.cut-reset').addEventListener('click', () => { pts = []; closed = false; draw(); preview(); });
    $('.cut-white').addEventListener('change', preview);
    $('.cut-src').addEventListener('change', (e) => setSrc(e.target.value));
    $('.cut-upload').addEventListener('click', async () => {
      const s = await UI.pickImage();
      if (!s) return;
      photos.push({ src: s, label: `새 사진 ${photos.length + 1}` });
      const opt = document.createElement('option'); opt.value = s; opt.textContent = photos[photos.length - 1].label;
      $('.cut-src').appendChild(opt); $('.cut-src').value = s;
      setSrc(s);
    });
    $('.cut-close').addEventListener('click', () => o.close());
    $('.cut-save').addEventListener('click', () => {
      if (!result) return;
      const nm = $('.cut-name').value.trim();
      if (!nm) { $('.cut-name').focus(); return UI.toast('부품 이름을 써 주세요. 글에서 이 이름으로 찾아요'); }
      // 사진이 무대에 놓이는 자리 그대로 → 부품도 사진 속 그 자리에서 시작
      const f = Guide.fit(img), s = f.w / img.naturalWidth;
      const box = {
        x: (f.x + (result.x + result.w / 2) * s) / S.w, y: (f.y + (result.y + result.h / 2) * s) / S.h,
        w: result.w * s / S.w, h: result.h * s / S.h,
      };
      onDone({ img: result.canvas.toDataURL('image/png'), name: nm, box, src, poly: pts.map((p) => [p.x, p.y]) });
      o.close();
    });
    const onResize = () => { layout(); draw(); };
    window.addEventListener('resize', onResize);
    const close = o.close; o.close = () => { window.removeEventListener('resize', onResize); close(); };

    if (src) requestAnimationFrame(() => setSrc(src));
  }

  // 장면 사진에서 오려 낸 자리를 배경색으로 메움 → 부품을 옮겨도 사진에 원래 모습이 안 남음
  async function erase(photoSrc, polys) {
    const img = await load(photoSrc);
    if (!img) return '';
    const c = document.createElement('canvas');
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0);
    let bg;
    try {
      const d = g.getImageData(0, 0, c.width, c.height).data;
      // 네 모서리 평균 = 배경색
      const pick = (x, y) => { const i = (y * c.width + x) * 4; return [d[i], d[i + 1], d[i + 2], d[i + 3]]; };
      const cs = [pick(2, 2), pick(c.width - 3, 2), pick(2, c.height - 3), pick(c.width - 3, c.height - 3)];
      bg = [0, 1, 2, 3].map((j) => Math.round(cs.reduce((a, p) => a + p[j], 0) / 4));
    } catch (e) { return ''; }
    polys.forEach((poly) => {
      g.save();
      g.beginPath();
      poly.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.closePath();
      if (bg[3] < 128) { g.globalCompositeOperation = 'destination-out'; g.fillStyle = '#000'; }
      else g.fillStyle = `rgb(${bg[0]},${bg[1]},${bg[2]})`;
      g.lineWidth = 4; g.strokeStyle = g.fillStyle;
      g.fill(); g.stroke();
      g.restore();
    });
    return /png/.test(photoSrc.slice(0, 30)) || bg[3] < 128 ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', CONFIG.IMAGE.jpegQuality);
  }

  return { open, erase };
})();
