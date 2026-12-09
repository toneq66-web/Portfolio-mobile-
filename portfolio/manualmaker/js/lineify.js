// =========================================================
//  선 그림 만들기 — 사진(부품)을 nook v2처럼 반듯한 선으로
//  v2는 사진을 따라 그리지 않고 네모 · 둥근 네모 · 원 · 곧은 선을 겹쳐 그림
//  → 여기서도 사진을 그대로 따지 않고, 덩어리마다 가장 비슷한 단순 도형으로 바꿈
//   1) 모양(실루엣)을 찾음: 투명한 곳 · 흰 배경을 뺀 부분
//   2) 바깥 모양 → 네모 / 둥근 네모 / 원·타원 / 곧은 변 다각형 중 가장 잘 맞는 것
//   3) (디테일을 올리면) 색이 다른 덩어리 · 구멍도 같은 방법으로 도형 하나씩
//   작은 홈 · 곡면 · 그림자 같은 세부는 버림
//  결과: { v:2, paths: [{ closed, fill:'bg'|'ink'|null, stroke, pts:[x,y,…] (0~1) }], iw, ih }
//  그릴 때는 순서대로 '배경색으로 채우고 → 같은 굵기의 검은 선' (뒤에 그린 게 앞을 가림, v2 규칙)
// =========================================================

const Lineify = (() => {
  const L = CONFIG.LINEART;

  // ---------- 1. 픽셀 준비 ----------
  function sample(img, dropWhite) {
    const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
    const k = Math.min(1, L.work / Math.max(iw, ih));
    const W = Math.max(8, Math.round(iw * k)), H = Math.max(8, Math.round(ih * k));
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0, W, H);
    const d = g.getImageData(0, 0, W, H).data;   // 다른 곳 사진이면 여기서 막힘 → 부른 쪽에서 처리
    const mask = new Uint8Array(W * H);
    const lab = new Float32Array(W * H * 3);
    for (let i = 0; i < W * H; i++) {
      const r = d[i * 4], gg = d[i * 4 + 1], b = d[i * 4 + 2], a = d[i * 4 + 3];
      const mn = Math.min(r, gg, b), mx = Math.max(r, gg, b);
      const white = dropWhite && mn > CONFIG.CUT.white - 6 && mx - mn < CONFIG.CUT.gray;
      mask[i] = a > 90 && !white ? 1 : 0;
      const [l, A, B] = toLab(r, gg, b);
      lab[i * 3] = l; lab[i * 3 + 1] = A; lab[i * 3 + 2] = B;
    }
    return { W, H, mask: clean(mask, W, H), lab, iw, ih };
  }

  function toLab(r, g, b) {
    const f = (c) => { c /= 255; return c > 0.04045 ? Math.pow((c + 0.055) / 1.055, 2.4) : c / 12.92; };
    const R = f(r), G = f(g), B = f(b);
    const x = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.9505, y = R * 0.2126 + G * 0.7152 + B * 0.0722, z = (R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.089;
    const h = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
    const fx = h(x), fy = h(y), fz = h(z);
    // 밝기(L)는 덜 중요하게 → 같은 색의 그림자 · 하이라이트가 따로 갈라지지 않음
    return [(116 * fy - 16) * L.lightWeight, 500 * (fx - fy), 200 * (fy - fz)];
  }

  // 모양 다듬기: 아주 작은 조각 · 구멍 없애기
  function clean(mask, W, H) {
    const comp = components(mask, W, H, (i) => mask[i] === 1);
    const total = mask.reduce((a, b) => a + b, 0) || 1;
    const out = new Uint8Array(W * H);
    comp.list.forEach((c) => { if (c.size > total * 0.01) c.pix.forEach((i) => { out[i] = 1; }); });
    // 작은 구멍 메우기
    const holes = components(out, W, H, (i) => out[i] === 0);
    holes.list.forEach((c) => { if (!c.edge && c.size < total * 0.004) c.pix.forEach((i) => { out[i] = 1; }); });
    return out;
  }

  function components(arr, W, H, test) {
    const id = new Int32Array(W * H).fill(-1), list = [];
    const stack = [];
    for (let s = 0; s < W * H; s++) {
      if (id[s] !== -1 || !test(s)) continue;
      const c = { pix: [], size: 0, edge: false, n: list.length };
      id[s] = c.n; stack.push(s);
      while (stack.length) {
        const i = stack.pop(); c.pix.push(i); c.size++;
        const x = i % W, y = (i / W) | 0;
        if (x === 0 || y === 0 || x === W - 1 || y === H - 1) c.edge = true;
        const nb = [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1];
        nb.forEach((j) => { if (j >= 0 && id[j] === -1 && test(j)) { id[j] = c.n; stack.push(j); } });
      }
      list.push(c);
    }
    return { id, list };
  }

  // ---------- 2. 색 덩어리 나누기 (k-평균) ----------
  function regions(sm, detail) {
    const { W, H, mask, lab } = sm;
    const label = new Int16Array(W * H).fill(-1);
    const idx = [];
    for (let i = 0; i < W * H; i++) if (mask[i]) idx.push(i);
    const k = Math.round(1 + detail * (L.maxColors - 1));
    if (k <= 1 || idx.length < 20) { idx.forEach((i) => { label[i] = 0; }); return label; }
    // 첫 중심: 가장 많은 색 → 가장 먼 색 (매번 같은 결과)
    const step = Math.max(1, Math.floor(idx.length / 4000));
    const pts = idx.filter((_, n) => n % step === 0);
    const at = (i) => [lab[i * 3], lab[i * 3 + 1], lab[i * 3 + 2]];
    const dist = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
    const mean = [0, 1, 2].map((j) => pts.reduce((s, i) => s + lab[i * 3 + j], 0) / pts.length);
    let centers = [pts.reduce((best, i) => (dist(at(i), mean) < dist(at(best), mean) ? i : best), pts[0])].map(at);
    while (centers.length < k) {
      let far = pts[0], fd = -1;
      pts.forEach((i) => { const d = Math.min(...centers.map((c) => dist(at(i), c))); if (d > fd) { fd = d; far = i; } });
      if (fd < L.minColorDist ** 2) break;   // 색이 더 없으면 그만
      centers.push(at(far));
    }
    for (let it = 0; it < 8; it++) {
      const sum = centers.map(() => [0, 0, 0, 0]);
      pts.forEach((i) => {
        const p = at(i); let best = 0, bd = Infinity;
        centers.forEach((c, n) => { const d = dist(p, c); if (d < bd) { bd = d; best = n; } });
        const s = sum[best]; s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; s[3]++;
      });
      centers = centers.map((c, n) => (sum[n][3] ? [sum[n][0] / sum[n][3], sum[n][1] / sum[n][3], sum[n][2] / sum[n][3]] : c));
    }
    idx.forEach((i) => {
      const p = at(i); let best = 0, bd = Infinity;
      centers.forEach((c, n) => { const d = dist(p, c); if (d < bd) { bd = d; best = n; } });
      label[i] = best;
    });
    // 이웃 다수결로 얼룩 지우기 (2번)
    for (let pass = 0; pass < 2; pass++) {
      const copy = label.slice();
      for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
        const i = y * W + x;
        if (copy[i] < 0) continue;
        const cnt = {};
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const l = copy[i + dy * W + dx]; if (l >= 0) cnt[l] = (cnt[l] || 0) + 1; }
        let best = copy[i], bc = 0;
        Object.entries(cnt).forEach(([l, c]) => { if (c > bc) { bc = c; best = Number(l); } });
        label[i] = best;
      }
    }
    // 작은 덩어리는 둘레에서 가장 많이 닿은 덩어리로 흡수
    const minArea = idx.length * (L.minRegion * (1.6 - detail));
    for (let pass = 0; pass < 3; pass++) {
      // 같은 색끼리만 이어진 덩어리
      const byColor = new Int32Array(W * H).fill(-1); const lists = [];
      const st = [];
      for (let s = 0; s < W * H; s++) {
        if (label[s] < 0 || byColor[s] !== -1) continue;
        const c = { pix: [], col: label[s] }; byColor[s] = lists.length; st.push(s);
        while (st.length) {
          const i = st.pop(); c.pix.push(i);
          const x = i % W, y = (i / W) | 0;
          [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1]
            .forEach((j) => { if (j >= 0 && byColor[j] === -1 && label[j] === c.col) { byColor[j] = lists.length; st.push(j); } });
        }
        lists.push(c);
      }
      let changed = false;
      lists.forEach((c) => {
        if (c.pix.length >= minArea) return;
        const cnt = {};
        c.pix.forEach((i) => {
          const x = i % W, y = (i / W) | 0;
          [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1]
            .forEach((j) => { if (j >= 0 && label[j] >= 0 && label[j] !== c.col) cnt[label[j]] = (cnt[label[j]] || 0) + 1; });
        });
        const to = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0];
        if (to) { c.pix.forEach((i) => { label[i] = Number(to[0]); }); changed = true; }
      });
      if (!changed) break;
    }
    return label;
  }

  // ---------- 3. 경계를 선으로 잇기 ----------
  // 픽셀 사이 경계(모서리 격자 위의 짧은 선분)를 모아서 긴 선으로 이음
  function trace(label, W, H) {
    const at = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? -1 : label[y * W + x]);
    const segs = [];   // [ax, ay, bx, by, outer]
    for (let y = 0; y <= H; y++) for (let x = 0; x <= W; x++) {
      // 세로 경계: (x-1,y) | (x,y)
      if (y < H) { const a = at(x - 1, y), b = at(x, y); if (a !== b && (a >= 0 || b >= 0)) segs.push([x, y, x, y + 1, a < 0 || b < 0]); }
      // 가로 경계: (x,y-1) / (x,y)
      if (x < W) { const a = at(x, y - 1), b = at(x, y); if (a !== b && (a >= 0 || b >= 0)) segs.push([x, y, x + 1, y, a < 0 || b < 0]); }
    }
    const key = (x, y) => y * (W + 1) + x;
    const adj = new Map();
    segs.forEach((s, n) => {
      [key(s[0], s[1]), key(s[2], s[3])].forEach((k) => { if (!adj.has(k)) adj.set(k, []); adj.get(k).push(n); });
    });
    const used = new Uint8Array(segs.length);
    const lines = [];
    const other = (n, k) => { const s = segs[n]; return key(s[0], s[1]) === k ? key(s[2], s[3]) : key(s[0], s[1]); };
    // 바깥 테두리는 바깥 선분끼리만, 안쪽 선은 갈림길에서 끊음
    const walk = (startSeg, startKey, outer) => {
      const pts = [startKey];
      let k = startKey, n = startSeg;
      for (;;) {
        used[n] = 1;
        k = other(n, k);
        pts.push(k);
        const next = (adj.get(k) || []).filter((m) => !used[m] && segs[m][4] === outer);
        const deg = (adj.get(k) || []).filter((m) => segs[m][4] === outer).length;
        if (!next.length || (!outer && deg > 2)) break;
        n = next[0];
      }
      return pts;
    };
    segs.forEach((s, n) => {
      if (used[n]) return;
      const outer = s[4];
      const a = key(s[0], s[1]);
      let pts = walk(n, a, outer);
      // 반대쪽으로도 이어 붙이기 (안쪽 선)
      if (!outer && pts[0] !== pts[pts.length - 1]) {
        const back = (adj.get(a) || []).filter((m) => !used[m] && !segs[m][4]);
        if (back.length && (adj.get(a) || []).filter((m) => !segs[m][4]).length <= 2) {
          const more = walk(back[0], a, false);
          pts = more.reverse().concat(pts.slice(1));
        }
      }
      const xy = [];
      pts.forEach((k) => { xy.push(k % (W + 1), Math.floor(k / (W + 1))); });
      lines.push({ outer, closed: pts[0] === pts[pts.length - 1], xy });
    });
    return lines;
  }

  // ---------- 4. 단순화 · 부드럽게 ----------
  function simplify(xy, eps, closed) {
    const n = xy.length / 2;
    if (n < 3) return xy;
    if (closed) {
      // 닫힌 선은 시작점에서 가장 먼 점으로 둘로 나눠 각각 줄임 (시작=끝이라 한 번에는 안 됨)
      let far = 0, fd = -1;
      for (let i = 1; i < n; i++) { const d = Math.hypot(xy[i * 2] - xy[0], xy[i * 2 + 1] - xy[1]); if (d > fd) { fd = d; far = i; } }
      const a = simplify(xy.slice(0, far * 2 + 2), eps, false);
      const b = simplify(xy.slice(far * 2), eps, false);
      return a.concat(b.slice(2));
    }
    const keep = new Uint8Array(n); keep[0] = keep[n - 1] = 1;
    const stack = [[0, n - 1]];
    while (stack.length) {
      const [a, b] = stack.pop();
      const ax = xy[a * 2], ay = xy[a * 2 + 1], bx = xy[b * 2], by = xy[b * 2 + 1];
      const len = Math.hypot(bx - ax, by - ay) || 1;
      let md = -1, mi = -1;
      for (let i = a + 1; i < b; i++) {
        const d = Math.abs((bx - ax) * (ay - xy[i * 2 + 1]) - (ax - xy[i * 2]) * (by - ay)) / len;
        if (d > md) { md = d; mi = i; }
      }
      if (md > eps) { keep[mi] = 1; stack.push([a, mi], [mi, b]); }
    }
    const out = [];
    for (let i = 0; i < n; i++) if (keep[i]) out.push(xy[i * 2], xy[i * 2 + 1]);
    return out;
  }

  // ---------- 도형 기록기 ----------
  // 캔버스와 같은 이름의 함수(moveTo · arc · roundRect · translate …)로 그리면 점 목록으로 남김
  // → v2 그리기 코드를 거의 그대로 옮겨 쓸 수 있음 (assets/nook/lines.js)
  function recorder(iw, ih) {
    const paths = [];
    let m = [1, 0, 0, 1, 0, 0];
    const stack = [];
    let subs = [], cur = null, last = [0, 0], first = [0, 0];
    const T = (x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
    const push = (x, y) => {
      if (!cur) { cur = { pts: [], closed: false }; subs.push(cur); first = [x, y]; }
      const [a, b] = T(x, y);
      const n = cur.pts.length;
      if (n && Math.abs(cur.pts[n - 2] - a) < 1e-6 && Math.abs(cur.pts[n - 1] - b) < 1e-6) { last = [x, y]; return; }
      cur.pts.push(a, b); last = [x, y];
    };
    const arcPts = (cx, cy, rx, ry, rot, a0, a1, ccw) => {
      let sw = a1 - a0;
      if (!ccw && sw < 0) sw = sw % (Math.PI * 2) + Math.PI * 2;
      if (ccw && sw > 0) sw = sw % (Math.PI * 2) - Math.PI * 2;
      if (Math.abs(sw) > Math.PI * 2) sw = Math.sign(sw) * Math.PI * 2;
      const n = Math.max(2, Math.ceil(Math.abs(sw) / (Math.PI / 32)));
      const c = Math.cos(rot), s = Math.sin(rot);
      for (let i = 0; i <= n; i++) {
        const a = a0 + sw * i / n, ex = Math.cos(a) * rx, ey = Math.sin(a) * ry;
        push(cx + ex * c - ey * s, cy + ex * s + ey * c);
      }
    };
    const ctx = {
      save() { stack.push(m.slice()); },
      restore() { if (stack.length) m = stack.pop(); },
      translate(x, y) { m[4] += m[0] * x + m[2] * y; m[5] += m[1] * x + m[3] * y; },
      scale(sx, sy = sx) { m[0] *= sx; m[1] *= sx; m[2] *= sy; m[3] *= sy; },
      rotate(a) {
        const c = Math.cos(a), s = Math.sin(a), [a0, b0, c0, d0] = m;
        m[0] = a0 * c + c0 * s; m[1] = b0 * c + d0 * s; m[2] = c0 * c - a0 * s; m[3] = d0 * c - b0 * s;
      },
      moveTo(x, y) { cur = null; push(x, y); },
      lineTo(x, y) { push(x, y); },
      closePath() { if (cur) { cur.closed = true; cur = null; last = first; } },
      quadraticCurveTo(qx, qy, x, y) {
        const [x0, y0] = last;
        for (let i = 1; i <= 12; i++) {
          const t = i / 12, u = 1 - t;
          push(u * u * x0 + 2 * u * t * qx + t * t * x, u * u * y0 + 2 * u * t * qy + t * t * y);
        }
      },
      arc(cx, cy, r, a0, a1, ccw = false) { arcPts(cx, cy, r, r, 0, a0, a1, ccw); },
      ellipse(cx, cy, rx, ry, rot, a0, a1, ccw = false) { arcPts(cx, cy, rx, ry, rot, a0, a1, ccw); },
      rect(x, y, w, h) { this.moveTo(x, y); push(x + w, y); push(x + w, y + h); push(x, y + h); this.closePath(); },
      roundRect(x, y, w, h, r = 0) {
        let a = Array.isArray(r) ? r : [r];
        a = a.length === 1 ? [a[0], a[0], a[0], a[0]] : a.length === 2 ? [a[0], a[1], a[0], a[1]] : a.length === 3 ? [a[0], a[1], a[2], a[1]] : a;
        const lim = Math.min(Math.abs(w), Math.abs(h)) / 2;
        const [tl, tr, br, bl] = a.map((v) => Math.max(0, Math.min(v, lim)));
        this.moveTo(x + tl, y);
        push(x + w - tr, y); if (tr) arcPts(x + w - tr, y + tr, tr, tr, 0, -Math.PI / 2, 0);
        push(x + w, y + h - br); if (br) arcPts(x + w - br, y + h - br, br, br, 0, 0, Math.PI / 2);
        push(x + bl, y + h); if (bl) arcPts(x + bl, y + h - bl, bl, bl, 0, Math.PI / 2, Math.PI);
        push(x, y + tl); if (tl) arcPts(x + tl, y + tl, tl, tl, 0, Math.PI, Math.PI * 1.5);
        this.closePath();
      },
    };
    // build() 안에서 그린 것 = 도형 하나. fill: 'bg'(배경색) | 'ink'(검게) | null, stroke: 선을 그을지
    function shape(build, { fill = 'bg', stroke = true, thin = false } = {}) {
      subs = []; cur = null;
      build(ctx);
      subs.forEach((sp) => {
        if (sp.pts.length < 4) return;
        const n = sp.pts.length;
        const ring = Math.abs(sp.pts[0] - sp.pts[n - 2]) < 1e-6 && Math.abs(sp.pts[1] - sp.pts[n - 1]) < 1e-6;   // 원처럼 제자리로 돌아온 선
        const pts = (ring ? sp.pts.slice(0, -2) : sp.pts).map((v, i) => +(v / (i % 2 ? ih : iw)).toFixed(4));
        paths.push({ closed: sp.closed || ring, fill, stroke, thin, pts });   // 채우기는 캔버스처럼 열린 선도 닫아서
      });
    }
    return {
      ctx, shape,
      line: (build, o = {}) => shape(build, { ...o, fill: null }),   // 선만
      ink: (build) => shape(build, { fill: 'ink', stroke: false }),   // 검게 칠하기만
      add: (pts, o) => shape((c) => { for (let i = 0; i < pts.length; i += 2) (i ? c.lineTo : c.moveTo).call(c, pts[i], pts[i + 1]); c.closePath(); }, o),
      result: (extra = {}) => ({ v: 2, iw, ih, paths, ...extra }),
    };
  }

  // 손으로 그린 선 그림 (예시 상품용): Lineify.record(가로, 세로, (ctx, shape, line, ink) => { … })
  function record(iw, ih, fn) {
    const r = recorder(iw, ih);
    fn(r.ctx, r.shape, r.line, r.ink);
    return r.result({ hand: true });
  }

  // 점 목록 하나만 얻기 (도형 후보 만들 때)
  function ptsOf(build) {
    const r = recorder(1, 1);
    r.shape(build);
    const p = r.result().paths[0];
    return p ? p.pts : [];
  }

  // ---------- 2. 덩어리 → 가장 비슷한 단순 도형 ----------
  // 먼저 네모 · 원 하나로 맞춰 보고, 삐져나온 곳(탭 · 손잡이 등)은 따로 도형을 만들어 뒤에 겹침
  // → v2처럼 '단순한 도형 몇 개를 겹친 그림'. 그래도 안 맞으면 곧은 변 다각형
  function fitter(W, H) {
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d', { willReadFrequently: true });
    // 도형들을 칠한 자리 (1 = 칠해짐)
    const paint = (list) => {
      g.clearRect(0, 0, W, H);
      g.beginPath();
      list.forEach((pts) => { for (let i = 0; i < pts.length; i += 2) (i ? g.lineTo : g.moveTo).call(g, pts[i], pts[i + 1]); g.closePath(); });
      g.fill('nonzero');
      const d = g.getImageData(0, 0, W, H).data, out = new Uint8Array(W * H);
      for (let i = 0; i < W * H; i++) out[i] = d[i * 4 + 3] > 127 ? 1 : 0;
      return out;
    };
    // 도형이 덩어리와 얼마나 겹치는지 (0~1)
    const iou = (list, member) => {
      const m = paint(list);
      let inter = 0, uni = 0;
      for (let i = 0; i < W * H; i++) { if (m[i] && member[i]) inter++; if (m[i] || member[i]) uni++; }
      return uni ? inter / uni : 0;
    };
    const snap = L.snapDeg * Math.PI / 180;

    // 네모(모서리가 빈 만큼 둥글게) · 원/타원 중 잘 맞는 것
    function simple(pix, member) {
      const n = pix.length;
      let mx = 0, my = 0;
      pix.forEach((i) => { mx += i % W + 0.5; my += ((i / W) | 0) + 0.5; });
      mx /= n; my /= n;
      let sxx = 0, syy = 0, sxy = 0;
      pix.forEach((i) => { const dx = i % W + 0.5 - mx, dy = ((i / W) | 0) + 0.5 - my; sxx += dx * dx; syy += dy * dy; sxy += dx * dy; });
      sxx /= n; syy /= n; sxy /= n;
      const tr = sxx + syy, det = Math.sqrt(Math.max(0, (sxx - syy) ** 2 / 4 + sxy * sxy));
      const l1 = Math.max(1e-6, tr / 2 + det), l2 = Math.max(1e-6, tr / 2 - det);
      const eth = 0.5 * Math.atan2(2 * sxy, sxx - syy);
      let th = eth;
      // 거의 정사각/원이거나, 살짝만 기울었으면 반듯하게
      const off = Math.abs(Math.atan2(Math.sin(th * 4), Math.cos(th * 4))) / 4;
      if ((l1 - l2) / l1 < 0.12 || off < snap) th = Math.round(th / (Math.PI / 2)) * (Math.PI / 2);
      const cs = Math.cos(th), sn = Math.sin(th);
      let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
      pix.forEach((i) => {
        const x = i % W + 0.5 - mx, y = ((i / W) | 0) + 0.5 - my;
        const u = x * cs + y * sn, v = -x * sn + y * cs;
        u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
      });
      u0 -= 0.5; u1 += 0.5; v0 -= 0.5; v1 += 0.5;
      const rw = u1 - u0, rh = v1 - v0;
      let r = Math.sqrt(Math.max(0, rw * rh - n) / (4 - Math.PI));
      r = r < 1.5 ? 0 : Math.min(r, Math.min(rw, rh) / 2);
      // 모서리 둥글기: 0 · 절반 · 추정값 중 잘 맞는 것
      let rect = null, ri = -1;
      [0, r * 0.5, r].filter((v, i, a) => a.indexOf(v) === i).forEach((rr) => {
        const pts = ptsOf((cx) => { cx.translate(mx, my); cx.rotate(th); cx.roundRect(u0, v0, rw, rh, rr < 1.5 ? 0 : rr); });
        const v = iou([pts], member);
        if (v > ri) { ri = v; rect = pts; }
      });
      let a = 2 * Math.sqrt(l1), b = 2 * Math.sqrt(l2);
      if (Math.abs(a - b) / a < 0.08) a = b = (a + b) / 2;
      const ell = ptsOf((cx) => cx.ellipse(mx, my, a, b, a === b ? 0 : (off < snap ? th : eth), 0, Math.PI * 2));
      const ei = iou([ell], member);
      return ri >= ei ? { pts: rect, iou: ri, size: Math.max(rw, rh) } : { pts: ell, iou: ei, size: 2 * Math.max(a, b) };
    }

    const markOf = (pix) => { const m = new Uint8Array(W * H); pix.forEach((i) => { m[i] = 1; }); return m; };

    // 거리(가까운 바깥까지, 8방향 근사)
    function dist(mark, inside) {
      const d = new Float32Array(W * H);
      for (let i = 0; i < W * H; i++) d[i] = (mark[i] === 1) === inside ? 1e6 : 0;
      const D2 = 1.4142;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = y * W + x; if (!d[i]) continue;
        let v = d[i];
        if (x > 0) v = Math.min(v, d[i - 1] + 1);
        if (y > 0) { v = Math.min(v, d[i - W] + 1); if (x > 0) v = Math.min(v, d[i - W - 1] + D2); if (x < W - 1) v = Math.min(v, d[i - W + 1] + D2); }
        d[i] = v;
      }
      for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) {
        const i = y * W + x; if (!d[i]) continue;
        let v = d[i];
        if (x < W - 1) v = Math.min(v, d[i + 1] + 1);
        if (y < H - 1) { v = Math.min(v, d[i + W] + 1); if (x < W - 1) v = Math.min(v, d[i + W + 1] + D2); if (x > 0) v = Math.min(v, d[i + W - 1] + D2); }
        d[i] = v;
      }
      return d;
    }
    // 가는 돌출부(탭 · 고리)를 깎아 낸 몸통: 반지름 r만큼 깎았다가 다시 불림 → 가장 큰 덩어리
    function core(member, r) {
      const din = dist(member, true);
      const er = new Uint8Array(W * H);
      for (let i = 0; i < W * H; i++) er[i] = din[i] > r ? 1 : 0;
      const dout = dist(er, false);
      const op = new Uint8Array(W * H);
      for (let i = 0; i < W * H; i++) op[i] = member[i] && dout[i] <= r + 0.5 ? 1 : 0;
      const list = components(op, W, H, (i) => op[i] === 1).list;
      return list.length ? list.reduce((a, b) => (b.size > a.size ? b : a)).pix : [];
    }

    // pix → 도형 목록 (뒤에 그릴 것부터)
    // ref: 크기 기준 넓이 (작게 삐져나온 곳을 버리는 기준 — 제품 전체 넓이)
    function fit(pix, depth = 0, ref = pix.length) {
      const n = pix.length;
      if (n < 12) return null;
      const member = markOf(pix);
      const s = simple(pix, member);
      let best = { shapes: [s.pts], score: s.iou + L.simpleBonus, fit: s.iou };
      // 몸통 하나 + 삐져나온 곳은 따로 도형 (뒤에 깔림)
      if (s.iou < 0.95 && depth < 2) {
        [0, 0.06, 0.12].forEach((k) => {
          const cp = k ? core(member, k * s.size) : pix;
          if (cp.length < n * 0.4) return;
          const m = k ? simple(cp, member) : s;   // 자리는 몸통으로, 맞춤은 전체와 비교
          const inS = paint([m.pts]);
          const rest = new Uint8Array(W * H);
          pix.forEach((i) => { if (!inS[i]) rest[i] = 1; });
          const subs = [];
          components(rest, W, H, (i) => rest[i] === 1).list
            .filter((p) => p.size >= Math.max(10, ref * L.minBump))
            .forEach((p) => { const f = fit(p.pix, depth + 1, ref); if (f) subs.push(...f.shapes); });
          const all = subs.concat([m.pts]);
          const ci = iou(all, member);
          const sc = ci + L.simpleBonus - L.pieceCost * subs.length;
          if (sc > best.score) best = { shapes: all, score: sc, fit: ci };
        });
      }
      // 곧은 변 다각형 (바깥 테두리를 크게 단순화 → 가로 · 세로에 가까운 변은 반듯하게)
      if (depth === 0 && best.fit < 0.95) {
        const lab = new Int16Array(W * H).fill(-1);
        pix.forEach((i) => { lab[i] = 0; });
        const loops = trace(lab, W, H).filter((l) => l.outer && l.closed);
        if (loops.length) {
          const loop = loops.reduce((p, q) => (q.xy.length > p.xy.length ? q : p));
          let xy = simplify(loop.xy, Math.max(1.2, L.polyEps * s.size), true);
          if (xy.length > 2 && xy[0] === xy[xy.length - 2] && xy[1] === xy[xy.length - 1]) xy = xy.slice(0, -2);
          const poly = orth(xy);
          if (poly.length >= 6) {
            const pi = iou([poly], member);
            const sc = pi - L.cornerCost * poly.length / 2;
            if (sc > best.score) best = { shapes: [poly], score: sc, fit: pi };
          }
        }
      }
      return { ...best, size: n };
    }
    return fit;
  }

  // 가로 · 세로에 가까운 변을 반듯하게 펴고, 한 줄 위의 점은 지움
  function orth(xy) {
    const P = [];
    for (let i = 0; i < xy.length; i += 2) P.push([xy[i], xy[i + 1]]);
    const tan = Math.tan(L.snapDeg * Math.PI / 180);
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < P.length; i++) {
        const p = P[i], q = P[(i + 1) % P.length];
        const dx = q[0] - p[0], dy = q[1] - p[1];
        if (Math.abs(dy) <= tan * Math.abs(dx)) { const y = (p[1] + q[1]) / 2; p[1] = q[1] = y; }
        else if (Math.abs(dx) <= tan * Math.abs(dy)) { const x = (p[0] + q[0]) / 2; p[0] = q[0] = x; }
      }
    }
    // 한 직선 위 · 겹친 점 지우기
    let out = P;
    for (let k = 0; k < 3; k++) {
      out = out.filter((p, i) => {
        const a = out[(i - 1 + out.length) % out.length], b = out[(i + 1) % out.length];
        const cross = (p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0]);
        return Math.hypot(p[0] - a[0], p[1] - a[1]) > 0.8 && Math.abs(cross) > 0.5 * Math.hypot(b[0] - a[0], b[1] - a[1]);
      });
      if (out.length < 3) return [];
    }
    return out.flat();
  }

  // ---------- 전체 ----------
  // img: 불러온 Image/캔버스. detail 0~1 (0 = 바깥 모양만). dropWhite: 흰 배경을 모양에서 뺌 (사진 장면)
  function make(img, { detail = L.detail, dropWhite = false } = {}) {
    const sm = sample(img, dropWhite);
    const { W, H, mask } = sm;
    const rec = recorder(W, H);
    const fit = fitter(W, H);
    const total = mask.reduce((a, b) => a + b, 0) || 1;
    const add = (f) => { if (f) f.shapes.forEach((pts) => rec.add(pts, { fill: 'bg' })); };

    // 1) 바깥 모양 (덩어리가 여럿이면 큰 것부터)
    const outer = components(mask, W, H, (i) => mask[i] === 1).list.sort((a, b) => b.size - a.size);
    outer.forEach((c) => add(fit(c.pix, 0, total)));

    // 2) 안쪽 도형: 색이 다른 덩어리 (잘 맞는 것만)
    if (detail > 0.01) {
      const label = regions(sm, detail);
      const minSize = total * L.minPiece * (1.6 - detail);
      const pieces = [];
      outer.forEach((c) => {
        const cnt = {};
        c.pix.forEach((i) => { cnt[label[i]] = (cnt[label[i]] || 0) + 1; });
        const main = Number(Object.entries(cnt).sort((a, b) => b[1] - a[1])[0][0]);
        const inC = new Uint8Array(W * H);
        c.pix.forEach((i) => { inC[i] = 1; });
        Object.keys(cnt).map(Number).filter((l) => l !== main).forEach((l) => {
          components(label, W, H, (i) => inC[i] === 1 && label[i] === l).list
            .filter((p) => p.size >= minSize)
            .forEach((p) => { const f = fit(p.pix, 0, total); if (f && f.fit >= L.minFit) pieces.push(f); });
        });
      });
      pieces.sort((a, b) => b.size - a.size).forEach(add);
    }

    // 3) 구멍 (모양 안의 빈 곳)
    components(mask, W, H, (i) => mask[i] === 0).list
      .filter((c) => !c.edge && c.size >= total * 0.004)
      .forEach((c) => add(fit(c.pix, 0, total)));

    return rec.result({ iw: sm.iw, ih: sm.ih, detail });
  }

  // 그리기: 상자(x,y,w,h 왼쪽 위 기준)에 맞춰 — 순서대로 배경색 채움 + 같은 굵기의 선
  // map(u,v) → [x,y] 를 주면 늘어나는 부품처럼 모양을 바꿔 그릴 수 있음 (선 굵기는 그대로)
  function draw(ctx, line, x, y, w, h, { lw = CONFIG.LINE.main, map = null, color = CONFIG.COLORS.line, fill = CONFIG.COLORS.bg } = {}) {
    if (!line || !line.paths) return;
    const P = map || ((u, v) => [x + u * w, y + v * h]);
    ctx.save();
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.strokeStyle = color;
    line.paths.forEach((p) => {
      const f = 'fill' in p ? p.fill : (p.outer && p.closed ? 'bg' : null);   // 예전 형식도 그림
      ctx.beginPath();
      for (let i = 0; i < p.pts.length; i += 2) {
        const [px, py] = P(p.pts[i], p.pts[i + 1]);
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      if (p.closed) ctx.closePath();
      if (f && fill) { ctx.fillStyle = f === 'ink' ? color : fill; ctx.fill(); }
      if (p.stroke !== false) { ctx.lineWidth = p.thin ? lw / 2 : lw; ctx.stroke(); }
    });
    ctx.restore();
  }

  // 지금 방식으로 만든 선 그림인지 (예전 '따라 그린' 선은 다시 만듦)
  const current = (line) => !!line && (line.v === 2 || line.hand);

  return { make, draw, record, current };
})();
