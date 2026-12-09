// =========================================================
//  장면 상태 — 부품마다 지금 어디에 · 몇 도로 · 얼마나 늘어나 있는지
//  게임 · 판매자 편집 화면 · 설명서(PDF)가 같은 규칙으로 그림
//
//  World.stateAt(상품, k)  → k번째 단계를 시작할 때의 장면
//    = 처음 상태에서 앞 단계들을 '성공한 모습'(finish)으로 하나씩 적용
// =========================================================

const World = (() => {
  const S = CONFIG.STAGE, B = CONFIG.BEHAVIORS;
  const RAD = Math.PI / 180;

  const viewDef = (product, vid) => product.views.find((v) => v.id === vid) || product.views[0];
  const partDef = (product, vid, pid) => { const v = viewDef(product, vid); return v && v.parts.find((p) => p.id === pid); };
  const sizeOf = (def) => ({ w: def.box.w * S.w, h: def.box.h * S.h });
  const px = (b) => ({ x: b.x * S.w, y: b.y * S.h, w: b.w * S.w, h: b.h * S.h });

  // ---------- 처음 상태 ----------
  function init(product) {
    const w = { view: product.views[0] && product.views[0].id, views: {} };
    product.views.forEach((v) => {
      const parts = {};
      v.parts.forEach((p) => {
        parts[p.id] = {
          x: p.box.x * S.w, y: p.box.y * S.h, rot: (p.rot || 0) * RAD,
          sx: 1, sy: 1, lift: 0, press: 0, alpha: 1, hidden: !!p.hidden,   // press: 눌리는 바닥이 눌린 정도 0~1
          span: null,     // 늘어나는 부품: { axis, sign, a(고정된 끝), c(가운데), t(두께), len0, len, p0(당기는 부품 시작 위치) }
          under: '',      // 이 부품을 앞에서 가리는 부품 (꽂힌 펜 → 플랫폼)
        };
      });
      w.views[v.id] = parts;
    });
    return w;
  }

  const clone = (w) => JSON.parse(JSON.stringify(w));
  const st = (w, vid, pid) => w.views[vid] && w.views[vid][pid];

  // ---------- 단계를 시작할 때 준비 ----------
  function prepare(w, product, step) {
    if (!step) return;
    const vid = step.view || w.view;
    w.view = vid;
    const s = st(w, vid, step.part);
    if (s && s.hidden) { s.hidden = false; s.alpha = 1; }   // 숨어 있던 부품이 이 단계에서 나타남 (펜)
    if (step.behavior === 'attach') {
      // land: 처음 자리가 아니라 목표 높이에 내려놓음 (예: 들고 있던 바디를 책상 바닥에).
      //       부품은 지금 보이는 자리 그대로 두고, 내려갈 거리만큼 더 들린 것으로 시작
      const dy = step.land && s ? px(step.target).y - s.y : 0;
      groupOf(product, step).forEach((id) => {
        const g = st(w, vid, id);
        if (!g) return;
        g.y += dy;
        g.lift = Math.max(B.attach.lift, (g.lift || 0) + dy);
        g.press = 0;
      });
    }
    if (step.behavior === 'stretch' && s && step.stretch) initSpan(w, product, step);
  }

  // 붙이기: 같이 들려 있는 부품들 (안 정했으면 대상 부품 하나)
  function groupOf(product, step) {
    const ids = (step.with && step.with.length) ? step.with.slice() : [];
    if (step.part && !ids.includes(step.part)) ids.push(step.part);
    return ids;
  }

  // 늘리기: 당기는 방향으로, 늘어나는 부품의 반대쪽 끝을 고정
  function initSpan(w, product, step) {
    const vid = step.view || w.view;
    const s = st(w, vid, step.part), f = st(w, vid, step.stretch);
    const fd = partDef(product, vid, step.stretch);
    if (!s || !f || !fd) return;
    const t = px(step.target);
    const dx = t.x - s.x, dy = t.y - s.y;
    const axis = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
    const sign = Math.sign(axis === 'x' ? dx : dy) || 1;
    const size = sizeOf(fd);
    if (f.span && f.span.axis === axis) {
      f.span.len0 = f.span.len; f.span.p0 = s[axis];
    } else {
      const along = axis === 'x' ? size.w : size.h;
      const center = axis === 'x' ? f.x : f.y;
      f.span = {
        axis, sign,
        a: center - sign * along / 2,
        c: axis === 'x' ? f.y : f.x,
        t: axis === 'x' ? size.h : size.w,
        len0: along, len: along, p0: s[axis],
        // 당기는 쪽 끝은 당기는 부품에 붙어 다님: 부품 기준 높이 att
        // (fd.endDy: 처음에 당기는 쪽 끝이 고정된 끝보다 이만큼 위 — 접혀 있을 땐 비스듬, 바닥에 놓으면 평행)
        by: step.part, att: f.y + (fd.endDy || 0) * S.h - s.y,
      };
    }
  }
  // 당기는 부품 위치에 맞춰 늘어난 길이 갱신
  function updateSpan(w, step) {
    const vid = step.view || w.view;
    const s = st(w, vid, step.part), f = st(w, vid, step.stretch);
    if (!s || !f || !f.span) return;
    const sp = f.span;
    sp.len = Math.max(1, sp.len0 + (s[sp.axis] - sp.p0) * sp.sign);
  }

  // ---------- 단계를 '성공한 모습' ----------
  function finish(w, product, step) {
    const vid = step.view || w.view;
    const s = st(w, vid, step.part);
    const t = px(step.target);
    switch (step.behavior) {
      case 'attach': {
        // 눌리는 바닥(흡착판)은 납작해진 채로, 그 위에 얹힌 부품들은 그만큼 내려앉음
        const d = partDef(product, vid, step.part), c = d ? sinkOf(d, 1) : 0;
        groupOf(product, step).forEach((id) => { const g = st(w, vid, id); if (g) { g.lift = id === step.part ? 0 : -c; g.sy = 1; if (id === step.part) g.press = d && d.soft ? 1 : 0; } });
        break;
      }
      case 'move':
        if (s) { s.x = t.x; s.y = t.y; s.rot = 0; }
        break;
      case 'stretch':
        if (s) {
          const f = st(w, vid, step.stretch);
          const axis = f && f.span ? f.span.axis : (Math.abs(t.x - s.x) >= Math.abs(t.y - s.y) ? 'x' : 'y');
          s[axis] = axis === 'x' ? t.x : t.y;
          if (step.air) s.lift = (s.lift || 0) + step.air;   // 들어 올린 채로 당김 (내려놓는 건 다음 '붙이기' 단계)
          updateSpan(w, step);
        }
        break;
      case 'rotate':
        if (s) {
          const a = (step.deg || B.rotate.deg) * RAD;
          const dx = s.x - t.x, dy = s.y - t.y;
          s.x = t.x + dx * Math.cos(a) - dy * Math.sin(a);
          s.y = t.y + dx * Math.sin(a) + dy * Math.cos(a);
          s.rot += a;
        }
        break;
      case 'insert':
        if (s) {
          const d = partDef(product, vid, step.part);
          const h = d ? sizeOf(d).h : 0;
          s.x = t.x; s.y = t.y + (step.depth || B.insert.depth) - h / 2; s.rot = 0;
          s.under = step.cover || '';
        }
        break;
    }
  }

  // k번째 단계를 시작할 때의 장면
  function stateAt(product, k) {
    const w = init(product);
    for (let i = 0; i < k && i < product.steps.length; i++) {
      prepare(w, product, product.steps[i]);
      finish(w, product, product.steps[i]);
    }
    if (product.steps[k]) prepare(w, product, product.steps[k]);
    return w;
  }

  // 두 장면 사이 (실패해서 되감길 때)
  function lerp(a, b, k) {
    const out = clone(b);
    Object.keys(out.views).forEach((vid) => Object.keys(out.views[vid]).forEach((pid) => {
      const p = a.views[vid] && a.views[vid][pid], q = out.views[vid][pid];
      if (!p) return;
      ['x', 'y', 'rot', 'lift', 'sy', 'press'].forEach((key) => { q[key] = (p[key] || 0) + ((q[key] || 0) - (p[key] || 0)) * k; });
      if (p.span && q.span) q.span.len = p.span.len + (q.span.len - p.span.len) * k;
    }));
    return out;
  }

  // ---------- 그리기 ----------
  // imgs: Map(주소 → 불러온 Image). fx: { [부품 id]: { dx, dy, alpha } } 순간 효과 (떨림 등)
  function draw(ctx, product, w, imgs, { view = w.view, fx = {}, skip = '' } = {}) {
    const v = viewDef(product, view);
    if (!v) return;
    if (v.table != null) {
      // 테이블: v2처럼 굵은 선 + 아래 가는 선 (화면 끝까지)
      const ty = v.table * S.h;
      ctx.save();
      ctx.strokeStyle = CONFIG.COLORS.line; ctx.lineCap = 'round';
      ctx.lineWidth = CONFIG.LINE.main; ctx.beginPath(); ctx.moveTo(-S.w, ty); ctx.lineTo(S.w * 2, ty); ctx.stroke();
      ctx.lineWidth = CONFIG.LINE.thin; ctx.beginPath(); ctx.moveTo(-S.w, ty + 14); ctx.lineTo(S.w * 2, ty + 14); ctx.stroke();
      ctx.restore();
    }
    const line = isLine(product);
    const bg = imgs.get(v.base || v.photo);
    if (line && v.line) {
      const f = Guide.fit({ naturalWidth: v.line.iw, naturalHeight: v.line.ih });
      Lineify.draw(ctx, v.line, f.x, f.y, f.w, f.h);
    } else if (bg) Guide.drawPhoto(ctx, bg);
    const parts = w.views[v.id] || {};
    v.parts.forEach((d) => { if (d.id !== skip) drawPart(ctx, d, parts[d.id], imgs, fx[d.id], line, parts); });
    // 꽂힌 부품 위에 가리는 부품을 한 번 더 → '구멍 속으로 들어간' 모습
    const covers = new Set(Object.values(parts).filter((s) => s.under).map((s) => s.under));
    v.parts.forEach((d) => { if (covers.has(d.id)) drawPart(ctx, d, parts[d.id], imgs, fx[d.id], line, parts); });
  }

  // 그림 방식: 'line' (선 그림, 기본) | 'photo' (사진 그대로)
  const isLine = (product) => !product || product.style !== 'photo';

  function drawPart(ctx, d, s, imgs, e = {}, line = true, parts = {}) {
    const img = imgs.get(d.img);
    const useLine = line && d.line;
    if (!s || s.hidden || (!img && !useLine)) return;
    const { w, h } = sizeOf(d);
    ctx.save();
    ctx.globalAlpha *= s.alpha * (e.alpha ?? 1);
    if (s.span) {
      const sp = s.span;
      const x0 = sp.sign > 0 ? sp.a : sp.a - sp.len;
      if (useLine) {
        // 늘어나는 부품: 선 그림을 늘어난 길이에 맞춰 펼침
        // 당기는 부품이 들려 있으면 그쪽 끝만 들려 비스듬해짐 (v2 패브릭)
        const by = parts[sp.by];
        const endDy = by && sp.att != null && sp.axis === 'x' ? by.y - by.lift + sp.att - sp.c : -s.lift;   // 당기는 쪽 끝 높이 (고정된 끝 기준)
        const dyAt = (u) => { const k = sp.sign > 0 ? u : 1 - u; return -s.lift + (endDy + s.lift) * k; };
        const map = sp.axis === 'x'
          ? (u, v) => [x0 + u * sp.len, sp.c - sp.t / 2 + dyAt(u) + v * sp.t]
          : (u, v) => [sp.c - sp.t / 2 + u * sp.t, x0 + v * sp.len];
        Lineify.draw(ctx, d.line, 0, 0, 0, 0, { map });
      } else if (sp.axis === 'x') ctx.drawImage(img, x0, sp.c - sp.t / 2 - s.lift, sp.len, sp.t);
      else ctx.drawImage(img, sp.c - sp.t / 2, x0, sp.t, sp.len);
    } else {
      ctx.translate(s.x + (e.dx || 0), s.y - s.lift + (e.dy || 0));
      ctx.rotate(s.rot);
      // 눌림: 부품 전체가 줄지 않음. 아래 '눌리는 바닥'(soft, 높이 비율)만 납작 · 살짝 넓어지고
      //       그 위는 모양 그대로 그만큼 내려앉음 (v2 흡착판)
      const soft = d.soft || 0, pr = s.press || 0, SQ = B.attach.squash;
      if (useLine) {
        const k = 1 - pr * SQ * 0.5, wide = 1 + pr * SQ * 0.12, v0 = 1 - soft;
        Lineify.draw(ctx, d.line, 0, 0, 0, 0, {
          map: (u, v) => (v > v0 + 0.002   // 경계선(받침 턱 아래 변)은 위쪽과 같이 움직임
            ? [(u - 0.5) * w * wide, h / 2 - (1 - v) * h * k]
            : [(u - 0.5) * w, h / 2 - soft * h * k - (v0 - v) * h]),
        });
      } else {
        ctx.drawImage(img, -w / 2, -h / 2 + sinkOf(d, pr), w, h);   // 사진은 모양을 못 바꾸니 내려앉기만
      }
    }
    ctx.restore();
  }

  // 눌리는 바닥이 press만큼 눌렸을 때 위쪽이 내려앉는 거리(px)
  function sinkOf(d, press) { return (d.soft || 0) * sizeOf(d).h * press * B.attach.squash * 0.5; }

  // 부품 하나만 그리기 (흐린 '목표 모습' 등)
  function drawGhost(ctx, d, s, imgs, alpha = 0.25, product = null) {
    drawPart(ctx, d, { ...s, alpha, hidden: false, span: null }, imgs, {}, isLine(product));
  }

  // 선 그림이 없는 부품 · 장면은 지금 만들어 둠 (예전 상품 · 사진 그대로였던 상품)
  function ensureLines(product, imgs) {
    let made = 0;
    product.views.forEach((v) => {
      v.parts.forEach((d) => {
        const img = imgs.get(d.img);
        if (Lineify.current(d.line) || !img) return;
        try { d.line = Lineify.make(img, { detail: d.detail ?? CONFIG.LINEART.detail }); made++; } catch (e) { /* 다른 곳 사진이면 못 읽음 → 사진으로 */ }
      });
      const bg = imgs.get(v.base || v.photo);
      if (!Lineify.current(v.line) && bg) {
        try { v.line = Lineify.make(bg, { detail: v.detail ?? CONFIG.LINEART.detail, dropWhite: true }); made++; } catch (e) { /* 위와 같음 */ }
      }
    });
    return made;
  }

  // 지금 부품이 차지하는 상자 (돌아간 것 포함, 대략)
  function boxOf(product, w, vid, pid) {
    const d = partDef(product, vid, pid), s = st(w, vid, pid);
    if (!d || !s) return null;
    const { w: bw, h: bh } = sizeOf(d);
    const c = Math.abs(Math.cos(s.rot)), sn = Math.abs(Math.sin(s.rot));
    return { x: s.x, y: s.y - s.lift, w: bw * c + bh * sn, h: bw * sn + bh * c };
  }

  // 상품에 쓰인 사진 전부 불러오기
  function load(product) {
    const srcs = new Set([product.logo, product.image]);
    product.views.forEach((v) => { srcs.add(v.photo); srcs.add(v.base); v.parts.forEach((p) => srcs.add(p.img)); });
    const imgs = new Map();
    return Promise.all([...srcs].filter(Boolean).map((src) => new Promise((r) => {
      const i = new Image();
      i.onload = () => { imgs.set(src, i); r(); };
      i.onerror = () => r();
      i.src = src;
    }))).then(() => { if (isLine(product)) ensureLines(product, imgs); return imgs; });
  }

  return { sinkOf, init, clone, st, prepare, finish, stateAt, lerp, draw, drawPart, drawGhost, boxOf, load, ensureLines, isLine, viewDef, partDef, sizeOf, px, groupOf, updateSpan };
})();
