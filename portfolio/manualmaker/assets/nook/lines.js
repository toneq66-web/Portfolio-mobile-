// =========================================================
//  예시 상품 nook의 선 그림 — manual-game-v2/draw.js의 그리기 코드를 그대로 옮겨 옴
//  부품마다 자기 틀(v2 치수 단위) 안에 그림 → store.js의 부품 상자와 짝
//  (틀 크기 · 원점을 바꾸면 store.js의 상자도 같이 바꿔야 함)
// =========================================================

function nookLines() {
  // v2 NOOK_DIM / TOP_DIM / PEN_DIM 중 쓰는 값
  const D = { baseW: 102, baseH: 24, lipW: 88, lipH: 16, bodyL: -78, bodyR: 87, bodyH: 192, postL: -88, postW: 35, armR: -7, armHOpen: 16 };
  const T = { bodyR: 90, bodyCx: 4.5, bodyFlat: 69, armY: 21, penX: -27, penR: 11, slotR1: 40, slotR2: 78, slotA: 0.26, knobR: 14, tabL: 80, tabR: 142, tabY: 22, hingeW: 5 };
  const P = { len: 260, w: 18, tipL: 34, capL: 70, clipL: 56 };
  const out = {};

  // ----- 플랫폼 (옆): 틀 X -102~102, Y -232~0, 원점 = 받침 바닥 가운데 -----
  out.platform = Lineify.record(204, 232, (ctx, shape, line) => {
    ctx.translate(102, 232);
    const sk = D.baseH, sw = D.lipW, lipTop = -sk - D.lipH, top = lipTop - D.bodyH;
    // 흡착판: 가장 넓은 바닥이 받침 턱(플랫폼) 폭과 같음
    shape((c) => {
      c.moveTo(-sw, 0); c.lineTo(sw, 0);
      c.quadraticCurveTo(sw, -sk, sw - 22, -sk);
      c.lineTo(-sw + 22, -sk);
      c.quadraticCurveTo(-sw, -sk, -sw, 0);
      c.closePath();
    });
    // 받침 턱
    shape((c) => c.rect(-D.lipW, lipTop, D.lipW * 2, D.lipH));
    // 기둥 + 윗팔 (펼친 두께): 받침 턱 윗선을 덮어 한 덩어리로, 아래 변은 선 없음
    const pL = D.postL, pR = D.postL + D.postW, armH = D.armHOpen;
    const outline = (c) => {
      c.moveTo(pL, lipTop + 3);
      const r = 10;   // 왼쪽 위 모서리: 바디와 같은 둥글기
      c.lineTo(pL, top + r); c.arc(pL + r, top + r, r, Math.PI, Math.PI * 1.5); c.lineTo(D.armR, top); c.lineTo(D.armR, top + armH);
      c.lineTo(pR, top + armH); c.lineTo(pR, lipTop);
    };
    shape((c) => { outline(c); c.lineTo(pR, lipTop + 3); c.closePath(); }, { stroke: false });
    line(outline);
  });

  // ----- 천 (옆): 늘어날 때 길이에 맞춰 펼쳐지는 네모 -----
  out.fabric = Lineify.record(10, 10, (ctx, shape) => shape((c) => c.rect(0, 0, 10, 10)));

  // ----- 바디 (옆): 틀 X -78~118, Y -54~192, 원점 = 바디 윗면 · 플랫폼 가운데 줄 -----
  out.body = Lineify.record(196, 246, (ctx, shape) => {
    ctx.translate(78, 54);
    // 와이어 고리 (뿌리는 바디가 덮음)
    ctx.save();
    ctx.translate(D.bodyR - 18, 14);
    ctx.rotate(-0.9);
    shape((c) => c.roundRect(0, -7, 80, 14, 7));
    ctx.restore();
    // 바디 + 토글 노브
    shape((c) => c.roundRect(D.bodyL, 0, D.bodyR - D.bodyL, D.bodyH, [10, 10, 3, 3]));
    shape((c) => c.roundRect(30, -13, 27, 13, 3));
  });

  // ----- 펜 (옆): 틀 23 × 260, 펜촉이 아래 -----
  out.pen = Lineify.record(23, 260, (ctx, shape, line) => {
    const h = P.len / 2, r = P.w / 2;
    ctx.translate(9, 130);
    ctx.rotate(Math.PI / 2);
    shape((c) => {
      c.moveTo(-h + r, -r);
      c.lineTo(h - P.tipL, -r);
      c.lineTo(h - 3, -2);
      c.quadraticCurveTo(h, 0, h - 3, 2);
      c.lineTo(h - P.tipL, r);
      c.lineTo(-h + r, r);
      c.arc(-h + r, 0, r, Math.PI / 2, Math.PI * 1.5);
      c.closePath();
    });
    // 펜촉 경계 · 뚜껑 경계
    line((c) => {
      c.moveTo(h - P.tipL, -r); c.lineTo(h - P.tipL, r);
      c.moveTo(-h + P.capL, -r); c.lineTo(-h + P.capL, r);
    });
    // 클립
    shape((c) => c.roundRect(-h + 8, -r - 5, P.clipL, 5, 2.5));
  });

  // ----- 위에서 본 장면 (노브 빼고): top.png와 같은 틀 417 × 197 -----
  // 플랫폼 가운데 = (207.5, 102), v2 1단위 = 0.68px
  out['view:top'] = Lineify.record(417, 197, (ctx, shape, line) => {
    ctx.translate(207.5, 102);
    ctx.scale(0.68);
    const cx = T.bodyCx;
    const half = Math.sqrt(T.bodyR * T.bodyR - T.bodyFlat * T.bodyFlat);
    // 플랫폼 받침 (원)
    shape((c) => c.arc(0, 0, D.baseW, 0, Math.PI * 2));
    // 와이어 고리 탭 + 경첩
    shape((c) => c.roundRect(cx + T.tabL, -T.tabY, T.tabR - T.tabL, T.tabY * 2, [0, 6, 6, 0]));
    line((c) => { c.moveTo(cx + T.tabL + T.hingeW, -T.tabY); c.lineTo(cx + T.tabL + T.hingeW, T.tabY); });
    // 바디 윗면: 앞뒤가 평평하게 잘린 원
    const a = Math.atan2(T.bodyFlat, half);
    shape((c) => {
      c.moveTo(cx - half, -T.bodyFlat);
      c.lineTo(cx + half, -T.bodyFlat);
      c.arc(cx, 0, T.bodyR, -a, a);
      c.lineTo(cx - half, T.bodyFlat);
      c.arc(cx, 0, T.bodyR, Math.PI - a, Math.PI + a);
      c.closePath();
    });
    // 토글 홈
    const R1 = T.slotR1, R2 = T.slotR2, A = T.slotA, rm = (R1 + R2) / 2, rc = (R2 - R1) / 2;
    shape((c) => {
      c.arc(cx, 0, R2, -A, A);
      c.arc(cx + rm * Math.cos(A), rm * Math.sin(A), rc, A, A + Math.PI);
      c.arc(cx, 0, R1, A, -A, true);
      c.arc(cx + rm * Math.cos(-A), rm * Math.sin(-A), rc, -A + Math.PI, -A + Math.PI * 2);
      c.closePath();
    });
    // 기둥 윗팔 (오른쪽 끝은 펜홀더 구멍을 감싸는 반원) + 펜홀더 구멍
    shape((c) => {
      c.moveTo(D.postL + 4, -T.armY);
      c.lineTo(T.penX, -T.armY);
      c.arc(T.penX, 0, T.armY, -Math.PI / 2, Math.PI / 2);
      c.lineTo(D.postL + 4, T.armY);
      c.quadraticCurveTo(D.postL, T.armY, D.postL, T.armY - 4);
      c.lineTo(D.postL, -T.armY + 4);
      c.quadraticCurveTo(D.postL, -T.armY, D.postL + 4, -T.armY);
      c.closePath();
    });
    shape((c) => c.arc(T.penX, 0, T.penR, 0, Math.PI * 2));
  });

  // ----- 노브 (위): 검은 원 -----
  out.knob = Lineify.record(28, 28, (ctx, shape, line, ink) => ink((c) => c.arc(14, 14, T.knobR, 0, Math.PI * 2)));

  return out;
}
