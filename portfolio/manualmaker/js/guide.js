// =========================================================
//  안내 표시 그리기 — 게임 · 판매자 편집 화면 · 설명서(PDF)가 함께 씀
//  같은 단계 데이터로 같은 위치에 같은 모양이 나오도록 한곳에 모음
// =========================================================

const Guide = (() => {
  const S = CONFIG.STAGE, COL = CONFIG.COLORS;
  const DIR = { right: [1, 0], left: [-1, 0], up: [0, -1], down: [0, 1] };

  // 상자 (0~1, 중심 기준) → 무대 px
  function px(b) {
    return { x: b.x * S.w, y: b.y * S.h, w: b.w * S.w, h: b.h * S.h };
  }

  // 사진을 사진 영역 안에 비율 그대로 꽉 맞춤 (왼쪽 위 기준 사각형)
  function fit(img) {
    const aw = S.w - S.photoPad * 2, ah = S.photoBottom - S.photoTop;
    const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
    if (!iw || !ih) return { x: S.photoPad, y: S.photoTop, w: aw, h: ah };
    const k = Math.min(aw / iw, ah / ih);
    const w = iw * k, h = ih * k;
    return { x: S.photoPad + (aw - w) / 2, y: S.photoTop + (ah - h) / 2, w, h };
  }

  function drawPhoto(ctx, img, alpha = 1) {
    if (!img || !img.complete || !img.naturalWidth) return;
    const r = fit(img);
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.drawImage(img, r.x, r.y, r.w, r.h);
    ctx.restore();
  }

  function roundRect(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // 점선 상자. t를 주면 점선이 천천히 흐름
  function dashedBox(ctx, b, color, { t = 0, width = 2.5, fill = 0.06 } = {}) {
    ctx.save();
    roundRect(ctx, b.x - b.w / 2, b.y - b.h / 2, b.w, b.h, 12);
    if (fill) { ctx.globalAlpha = fill; ctx.fillStyle = color; ctx.fill(); ctx.globalAlpha = 1; }
    ctx.setLineDash([10, 7]);
    ctx.lineDashOffset = -t * 20;
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.stroke();
    ctx.restore();
  }

  // 화살표: 꼬리는 투명 → 머리 쪽으로 진해짐 (nook 게임의 그라데이션 화살표)
  function arrow(ctx, x1, y1, x2, y2, color, { width = 8, alpha = 1 } = {}) {
    const len = Math.hypot(x2 - x1, y2 - y1);
    if (len < 4) return;
    const ux = (x2 - x1) / len, uy = (y2 - y1) / len;
    const head = width * 2.2;
    const bx = x2 - ux * head, by = y2 - uy * head;
    const g = ctx.createLinearGradient(x1, y1, x2, y2);
    g.addColorStop(0, hexA(color, 0));
    g.addColorStop(0.6, hexA(color, alpha));
    g.addColorStop(1, hexA(color, alpha));
    ctx.save();
    ctx.strokeStyle = g; ctx.fillStyle = hexA(color, alpha);
    ctx.lineWidth = width; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(bx, by); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(bx - uy * head * 0.75, by + ux * head * 0.75);
    ctx.lineTo(bx + uy * head * 0.75, by - ux * head * 0.75);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  // 원호 화살표 (돌리기)
  function arcArrow(ctx, cx, cy, r, a0, a1, color, { width = 8, alpha = 1 } = {}) {
    const sweep = a1 - a0;
    if (Math.abs(sweep) < 0.02) return;
    const head = width * 2.2;
    const headA = head / r * Math.sign(sweep);
    if (Math.abs(sweep) <= Math.abs(headA) * 1.2) return;   // 너무 짧으면 안 그림 (거꾸로 한 바퀴 도는 것 방지)
    const steps = 32;
    ctx.save();
    ctx.lineWidth = width; ctx.lineCap = 'round';
    for (let i = 0; i < steps; i++) {
      const s0 = a0 + (sweep - headA) * (i / steps), s1 = a0 + (sweep - headA) * ((i + 1) / steps);
      ctx.strokeStyle = hexA(color, alpha * Math.min(1, (i / steps) / 0.6));
      ctx.beginPath(); ctx.arc(cx, cy, r, s0, s1, sweep < 0); ctx.stroke();
    }
    // 머리: 원의 접선 방향으로
    const ex = cx + Math.cos(a1) * r, ey = cy + Math.sin(a1) * r;
    const bx = cx + Math.cos(a1 - headA) * r, by = cy + Math.sin(a1 - headA) * r;
    const ux = (ex - bx) / (Math.hypot(ex - bx, ey - by) || 1), uy = (ey - by) / (Math.hypot(ex - bx, ey - by) || 1);
    ctx.fillStyle = hexA(color, alpha);
    ctx.beginPath();
    ctx.moveTo(ex, ey);
    ctx.lineTo(bx - uy * head * 0.75, by + ux * head * 0.75);
    ctx.lineTo(bx + uy * head * 0.75, by - ux * head * 0.75);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  function hexA(hex, a) {
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
  }

  // 정지된 안내 표시 (판매자 편집 화면 · 설명서) — 게임에서 움직이는 안내를 한 장면으로
  // world = 이 단계를 시작할 때의 장면 (World.stateAt)
  function stepMarks(ctx, product, world, step, imgs, { scale = 1 } = {}) {
    const C = CONFIG.COLORS, B = CONFIG.BEHAVIORS;
    const vid = step.view || world.view;
    const t = px(step.target);
    const def = World.partDef(product, vid, step.part);
    const s = World.st(world, vid, step.part);
    const b = World.boxOf(product, world, vid, step.part);
    const w = 8 * scale;
    const toward = (from, to, a, e) => {
      const len = Math.hypot(to.x - from.x, to.y - from.y) || 1;
      const ux = (to.x - from.x) / len, uy = (to.y - from.y) / len;
      if (len - a - e > 20) arrow(ctx, from.x + ux * a, from.y + uy * a, to.x - ux * e, to.y - uy * e, C.target, { width: w });
    };
    switch (step.behavior) {
      case 'attach':
        if (b) arrow(ctx, b.x, b.y + b.h / 2 + 8, b.x, b.y + b.h / 2 + 56, C.target, { width: w });
        break;
      case 'move':
        if (def && s) World.drawGhost(ctx, def, { ...s, x: t.x, y: t.y, rot: 0, lift: 0 }, imgs, 0.25, product);
        dashedBox(ctx, t, C.target, { width: 2.5 * scale });
        if (b) toward(b, t, Math.min(b.w, b.h) * 0.3 + 16, Math.min(t.w, t.h) * 0.3);
        break;
      case 'stretch':
        dashedBox(ctx, t, C.target, { width: 2.5 * scale });
        if (b) toward(b, t, Math.min(b.w, b.h) * 0.3 + 16, Math.min(t.w, t.h) * 0.3);
        break;
      case 'rotate': {
        const sweep = (step.deg || B.rotate.deg) * Math.PI / 180;
        const R = s ? Math.hypot(s.x - t.x, s.y - t.y) : 0;
        if (R > 12) {
          ctx.save(); ctx.setLineDash([6, 6]); ctx.lineWidth = 1.5 * scale; ctx.strokeStyle = hexA(C.target, 0.5);
          ctx.beginPath(); ctx.arc(t.x, t.y, R, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
          const a0 = Math.atan2(s.y - t.y, s.x - t.x);
          arcArrow(ctx, t.x, t.y, R, a0 + 0.2 * Math.sign(sweep), a0 + sweep, C.target, { width: w });
        } else {
          const r = Math.max(t.w, t.h) / 2;
          arcArrow(ctx, t.x, t.y, r, -Math.PI / 2, -Math.PI / 2 + sweep, C.target, { width: w });
        }
        break;
      }
      case 'insert':
        if (def && s) {
          const h = World.sizeOf(def).h, pw = World.sizeOf(def).w;
          const gy = t.y + (step.depth || B.insert.depth) - h / 2, top = gy - h / 2;   // 꽂힌 모습 (흐리게) · 그 윗끝
          World.drawGhost(ctx, def, { ...s, x: t.x, y: gy, rot: 0, lift: 0 }, imgs, 0.25, product);
          // 놓인 부품 → 꽂힐 자리 옆, 그리고 위에서 아래로 꽂는 화살표 (v2 펜 안내)
          if (b) toward(b, { x: t.x + pw / 2 + 24, y: top + h * 0.3 }, Math.max(b.w, b.h) * 0.3, 0);
          arrow(ctx, t.x, top - 60, t.x, top - 10, C.target, { width: w });
        }
        dashedBox(ctx, t, C.target, { width: 2.5 * scale });
        break;
      case 'hold':
      case 'tap': {
        dashedBox(ctx, t, C.target, { width: 2.5 * scale });
        const top = t.y - t.h / 2;
        arrow(ctx, t.x, top - 80, t.x, top - 10, C.target, { width: w });
        break;
      }
      case 'swipe': {
        dashedBox(ctx, t, C.target, { width: 2.5 * scale });
        const [dx, dy] = DIR[step.dir] || DIR.right;
        const hw = Math.max(t.w / 2 - 14, 30), hh = Math.max(t.h / 2 - 14, 30);
        arrow(ctx, t.x - dx * hw, t.y - dy * hh, t.x + dx * hw, t.y + dy * hh, C.target, { width: w });
        break;
      }
    }
  }

  return { DIR, px, fit, drawPhoto, roundRect, dashedBox, arrow, arcArrow, hexA, stepMarks };
})();
