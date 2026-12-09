// =========================================================
//  플레이어 — 판매자가 만든 장면 · 부품 · 단계로 어떤 상품이든 게임으로 돌림
//  Player.start(담을 요소, 상품, { onClear, onExit, clearActions, manual })
//
//  동작은 nook 게임에서 가져옴
//   붙이기  : 들린 제품이 둥실 → 꾹 누르면 내려가며 바닥이 납작 · 게이지 (일찍 떼면 다시 들림)
//   옮기기  : 무게감 있게 따라오고 기울어짐 → 목표에 놓으면 쏙, 아니면 제자리로
//   늘리기  : 한 방향으로만 당겨짐, 천 · 줄이 함께 늘어남 → 끝에서 잠깐 버티면 성공, 놓으면 감겨 돌아감
//   돌리기  : 중심을 두고 원을 그리며 → 끝까지
//   꽂기    : 들면 똑바로 서고 구멍 근처에서 끌려감 → 놓으면 가리는 부품 뒤로 쑥
//   + 제한 시간: 떨림 · 째깍 → 시간이 끝나면 되감기며 '쾅', 앞 단계로
// =========================================================

const Player = (() => {
  const S = CONFIG.STAGE, COL = CONFIG.COLORS, HAND = CONFIG.HAND, T = CONFIG.TIMING, B = CONFIG.BEHAVIORS, F = CONFIG.FAIL;
  const FONT = '"Noto Sans KR", sans-serif';

  // 프레임 속도와 상관없이 같은 부드러움 (60fps 기준 값)
  const ease = (k, dt) => 1 - Math.pow(1 - k, dt * 60);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const smooth = (x) => x * x * (3 - 2 * x);

  function start(host, product, opts = {}) {
    host.classList.add('player');
    host.innerHTML = `
      <canvas class="pl-canvas"></canvas>
      <div class="pl-top">
        <button class="pl-btn pl-exit" type="button">✕ 나가기</button>
        <button class="pl-btn pl-mute" type="button">${Sound.muted ? '소리 켜기' : '소리 끄기'}</button>
      </div>
      <div class="pl-clear" hidden></div>`;
    const canvas = host.querySelector('.pl-canvas');
    const ctx = canvas.getContext('2d');
    const clearEl = host.querySelector('.pl-clear');
    const view = { scale: 1, ox: 0, oy: 0 };
    const input = createInput(canvas, view);
    const steps = product.steps;
    let dpr = 1, portrait = false;

    // ---------- 불러오기 ----------
    let imgs = new Map(), ready = false, snaps = [];
    World.load(product).then((m) => {
      imgs = m;
      snaps = steps.map((_, k) => World.stateAt(product, k));   // 단계마다 시작 장면
      ready = true;
      if (steps.length) enter(0, true);
    });

    // ---------- 상태 ----------
    let idx = 0, phase = 'loading', phaseT = 0, time = 0, mistakes = 0, clock = 0;
    let pop = null, shake = 0, flash = 0;
    let world = null, flip = null, rewind = null;
    let st = {};
    const step = () => steps[idx];
    const vid = () => step().view || world.view;
    const part = () => World.st(world, vid(), step().part);
    const def = () => World.partDef(product, vid(), step().part);
    const tgt = () => World.px(step().target);
    const home = () => World.st(snaps[idx], vid(), step().part);   // 이 단계를 시작할 때 부품 자리

    function enter(i, first = false) {
      const prevView = world && world.view;
      world = World.clone(snaps[i]);
      idx = i; phaseT = 0;
      st = { grabbed: false, ox: 0, oy: 0, tilt: 0, holding: false, hold: 0, quarter: 0, ang: 0, lastA: 0, prog: 0,
             disp: 0, dwell: 0, swiping: false, snapping: false, slide: -1, limitT: 0, tick: 0, fade: 0 };
      // 처음 나오는 부품은 서서히 나타남 (펜)
      const d = def();
      if (d && d.hidden && !steps.slice(0, i).some((s) => s.part === d.id)) { st.fade = 0.001; const p = part(); if (p) p.alpha = 0; }
      say(step().verb || B[step().behavior].verb);
      // 장면이 바뀌면 화면이 뒤집히는 순간에 한 번, 아니면 지금 한 번
      if (!first && prevView && prevView !== world.view) { flip = { from: prevView, to: world.view, t: 0, dur: T.flip }; phase = 'flip'; }
      else { if (!first) Sound.cue('next', product, step()); phase = 'play'; }
    }

    function say(text, kind = 'verb') { pop = { text, kind, t: 0 }; }

    function miss(text) {
      mistakes++; shake = Math.max(shake, 0.6);
      Sound.cue('mistake', product, step());
      say(text, 'miss');
    }

    function success() {
      phase = 'success'; phaseT = 0; flash = 1;
      st.grabbed = false; st.holding = false;
      Sound.cue('success', product, step());
      say(CONFIG.TEXT.good, 'good');
    }

    // 제한 시간이 끝남 → (장면이 다르면 휙) → 되감기 → '쾅' → 앞 단계로
    function fail() {
      phase = 'fail'; phaseT = 0; mistakes++;
      st.grabbed = false;
      const to = clamp(step().failTo || 0, 0, idx);
      rewind = { to, from: null, t: 0, banged: false, at: 0 };
      if (snaps[to].view !== world.view) flip = { from: world.view, to: snaps[to].view, t: 0, dur: T.flip * 0.5 };
    }

    function clear() {
      phase = 'clear'; phaseT = 0;
      Sound.cue('clear', product, null);
      const result = { time, mistakes, date: Date.now() };
      showClear(result);
      if (opts.onClear) opts.onClear(result);
    }

    function restart() {
      time = 0; mistakes = 0; world = null; flip = null; rewind = null;
      clearEl.hidden = true; clearEl.innerHTML = '';
      if (ready && steps.length) enter(0, true);
    }

    // ---------- 맞았는지 ----------
    const pad = () => (input.touch ? 22 : 8);
    function inBox(b, x, y, k = 1) {
      return !!b && Math.abs(x - b.x) <= b.w / 2 * k + pad() && Math.abs(y - b.y) <= b.h / 2 * k + pad();
    }
    const onPart = (pid, x, y) => inBox(World.boxOf(product, world, vid(), pid), x, y);
    function quarters(p) {
      const q = Math.floor(clamp(p, 0, 0.999) * 4);
      if (q > st.quarter) Sound.cue('progress', product, step(), q);
      st.quarter = q;
    }
    // 들고 있을 때: 무게감 있게 따라오고, 빠르게 움직이면 기울어짐
    function carry(s, dt, tx, ty) {
      const k = ease(HAND.follow, dt);
      s.x += (tx - s.x) * k; s.y += (ty - s.y) * k;
      const tilt = clamp(input.vx * HAND.swing, -HAND.maxTilt, HAND.maxTilt);
      st.tilt += (tilt - st.tilt) * ease(HAND.swingEase, dt);
    }
    function grab(ok) {
      if (ok) { st.grabbed = true; Sound.cue('grab', product, step()); }
      else miss(CONFIG.TEXT.grabMiss);
      return ok;
    }

    const ACT = {
      // ----- 붙이기 -----
      attach(dt) {
        const s = step(), group = World.groupOf(product, s), need = s.hold || B.attach.hold;
        if (st.L0 === undefined) { const m = World.st(world, vid(), s.part); st.L0 = m ? m.lift : B.attach.lift; }   // 시작 높이 (바닥까지 거리)
        const L = st.L0;
        if (input.pressed) {
          const hit = group.some((id) => onPart(id, input.x, input.y)) || inBox(tgt(), input.x, input.y);
          if (hit) { st.holding = true; Sound.cue('grab', product, s); }
          else miss(CONFIG.TEXT.grabMiss);
        }
        if (st.holding) {
          if (input.down) {
            st.hold += dt;
            quarters(st.hold / need);
            if (st.hold >= need) { st.hold = need; success(); }
          } else { st.holding = false; miss(B.attach.miss); }
        } else st.hold = Math.max(0, st.hold - dt * need * 2);
        const p = clamp(st.hold / need, 0, 1);
        // 누를수록 내려가고, 바닥에 닿은 뒤에는 납작해짐
        const lift = L * (1 - smooth(clamp(p / 0.6, 0, 1))) + (st.holding ? 0 : Math.sin(clock * 2.2) * B.attach.bob);
        // 바닥에 닿은 뒤: 눌리는 바닥(흡착판)만 납작해지고, 얹힌 부품은 그만큼 같이 내려앉음
        const d0 = World.partDef(product, vid(), s.part), pr = d0 && d0.soft ? clamp((p - 0.55) / 0.45, 0, 1) : 0;
        const c = d0 ? World.sinkOf(d0, pr) : 0;
        group.forEach((id) => {
          const g = World.st(world, vid(), id);
          if (!g) return;
          const goal = id === s.part ? lift : lift - c;
          g.lift += (goal - g.lift) * ease(0.25, dt);
          if (id === s.part) g.press = pr;
        });
      },

      // ----- 옮기기 -----
      move(dt) {
        const s = part(), h = home(), t = tgt();
        if (!s) return;
        if (!st.grabbed && input.pressed && grab(onPart(step().part, input.x, input.y))) { st.ox = s.x - input.x; st.oy = s.y - input.y; }
        if (st.grabbed) {
          carry(s, dt, input.x + st.ox, input.y + st.oy);
          s.rot = h.rot + st.tilt;
          if (input.released) {
            st.grabbed = false;
            if (inBox(t, s.x, s.y, HAND.magnet)) { st.snapping = true; success(); }
            else miss(B.move.miss);
          }
        } else {
          const goal = st.snapping ? { x: t.x, y: t.y, rot: 0 } : h;   // 놓으면 목표로 쏙, 아니면 제자리로
          const k = ease(HAND.snap, dt);
          s.x += (goal.x - s.x) * k; s.y += (goal.y - s.y) * k; s.rot += (goal.rot - s.rot) * k;
          st.tilt *= 1 - k;
        }
      },

      // ----- 늘리기 -----
      stretch(dt) {
        const s = part(), h = home(), t = tgt();
        if (!s) return;
        const ax = Math.abs(t.x - h.x) >= Math.abs(t.y - h.y) ? 'x' : 'y';
        const L = Math.abs(t[ax] - h[ax]), sg = Math.sign(t[ax] - h[ax]) || 1;
        if (!st.grabbed && input.pressed && grab(onPart(step().part, input.x, input.y))) { st.ox = s.x - input.x; st.oy = s.y - input.y; }
        if (st.grabbed) {
          const want = clamp(((ax === 'x' ? input.x + st.ox : input.y + st.oy) - h[ax]) * sg, 0, L);
          st.disp += (want - st.disp) * ease(HAND.follow * 1.4, dt);
          st.tilt += (clamp(input.vx * HAND.swing * 0.4, -0.08, 0.08) - st.tilt) * ease(HAND.swingEase, dt);
          if (st.disp >= L * 0.97) {
            st.dwell += dt;
            if (st.dwell >= B.stretch.dwell) { st.disp = L; success(); }
          } else st.dwell = 0;
          if (input.released && phase === 'play') { st.grabbed = false; miss(B.stretch.miss); }
        } else if (phase === 'play') {
          st.disp *= 1 - ease(0.18, dt);   // 놓으면 스르륵 감겨 돌아감
          st.tilt *= 0.9;
          st.dwell = 0;
        }
        s[ax] = h[ax] + st.disp * sg;
        s.rot = h.rot + st.tilt;
        // 들어 올린 채로 당기기: 잡았을 때만 들림 (단계가 시작될 땐 플랫폼에 붙은 그대로, 놓으면 다시 내려앉음)
        const air = step().air || 0;
        if (air) s.lift += ((st.grabbed || phase !== 'play' ? h.lift + air : h.lift) - s.lift) * ease(0.2, dt);
        World.updateSpan(world, step());
      },

      // ----- 돌리기 -----
      rotate(dt) {
        const s = part(), h = home(), t = tgt();
        if (!s) return;
        const sweep = (step().deg || B.rotate.deg) * Math.PI / 180;
        const a = Math.atan2(input.y - t.y, input.x - t.x);
        if (!st.grabbed && input.pressed) {
          const R = Math.hypot(h.x - t.x, h.y - t.y), d = Math.hypot(input.x - t.x, input.y - t.y);
          // 손잡이를 잡거나, 원 둘레 근처를 잡아도 됨
          if (grab(onPart(step().part, input.x, input.y) || (R > 20 && d > R * 0.5 && d < R * 1.5) || (R <= 20 && inBox(t, input.x, input.y)))) st.lastA = a;
        }
        if (st.grabbed) {
          if (input.down) {
            st.ang += wrap(a - st.lastA); st.lastA = a;
            const sg = Math.sign(sweep) || 1;
            st.ang = sg * clamp(st.ang * sg, 0, Math.abs(sweep));
            st.prog = st.ang / sweep;
            quarters(st.prog);
            if (st.prog >= 0.999) success();
          } else { st.grabbed = false; miss(B.rotate.miss); }
        } else if (phase === 'play') {
          st.ang *= 1 - ease(0.15, dt);   // 덜 돌리고 놓으면 되돌아감
          st.prog = st.ang / sweep;
          st.quarter = Math.floor(clamp(st.prog, 0, 0.999) * 4);
        }
        const dx = h.x - t.x, dy = h.y - t.y, c = Math.cos(st.ang), sn = Math.sin(st.ang);
        s.x = t.x + dx * c - dy * sn; s.y = t.y + dx * sn + dy * c; s.rot = h.rot + st.ang;
      },

      // ----- 꽂기 -----
      insert(dt) {
        const s = part(), h = home(), t = tgt(), d = def();
        if (!s || !d) return;
        const ph = World.sizeOf(d).h, depth = step().depth || B.insert.depth;
        const entry = { x: t.x, y: t.y - ph / 2 }, final = { x: t.x, y: t.y + depth - ph / 2 };
        if (st.slide >= 0) {   // 구멍 속으로 쑥
          st.slide = Math.min(1, st.slide + dt / 0.35);
          s.x = entry.x; s.y = entry.y + (final.y - entry.y) * st.slide * st.slide; s.rot = 0;
          if (st.slide >= 1 && phase === 'play') success();
          return;
        }
        if (!st.grabbed && input.pressed && grab(onPart(step().part, input.x, input.y))) {
          st.ox = 0; st.oy = clamp(s.y - input.y, -ph / 3, ph / 3);   // 손가락은 부품 가운데쯤
        }
        if (st.grabbed) {
          carry(s, dt, input.x + st.ox, input.y + st.oy);
          // 들면 똑바로 서고, 움직이면 살짝 흔들림
          const want = clamp(-input.vx * 0.0006, -0.4, 0.4);
          s.rot += (want - s.rot) * ease(0.12, dt);
          // 끝이 구멍 근처면 끌려감 (자석)
          const near = Math.hypot(s.x - t.x, s.y + ph / 2 - t.y) < Math.max(40, t.w * 1.5);
          if (near) { const k = ease(0.25, dt); s.x += (entry.x - s.x) * k; s.y += (entry.y - s.y) * k; s.rot *= 1 - k; }
          if (input.released) {
            st.grabbed = false;
            if (near) { st.slide = 0; s.under = step().cover || ''; }
            else miss(B.insert.miss);
          }
        } else {
          const k = ease(HAND.snap * 0.7, dt);   // 떨어뜨리면 원래 자리에 누움
          s.x += (h.x - s.x) * k; s.y += (h.y - s.y) * k; s.rot += (h.rot - s.rot) * k;
        }
      },

      // ----- 꾹 누르기 -----
      hold(dt) {
        const s = step(), t = tgt(), need = s.hold || B.hold.hold;
        if (input.pressed) {
          if (inBox(t, input.x, input.y)) { st.holding = true; Sound.cue('grab', product, s); }
          else miss(B.tap.miss);
        }
        if (st.holding) {
          if (input.down) {
            st.hold += dt; quarters(st.hold / need);
            if (st.hold >= need) success();
          } else { st.holding = false; miss(B.hold.miss); }
        } else {
          st.hold = Math.max(0, st.hold - dt * need * 2);
          st.quarter = Math.floor(st.hold / need * 4);
        }
        const p = part(), d0 = World.partDef(product, vid(), step().part);
        if (p && d0 && d0.soft) p.press = clamp(st.hold / need, 0, 1);   // 눌리는 바닥이 있는 부품만
      },

      // ----- 톡 누르기 -----
      tap() {
        if (!input.pressed) return;
        if (inBox(tgt(), input.x, input.y)) success();
        else miss(B.tap.miss);
      },

      // ----- 쓱 밀기 -----
      swipe() {
        const s = step(), t = tgt();
        if (input.pressed) {
          if (inBox(t, input.x, input.y, 1.2)) st.swiping = true;
          else miss(B.swipe.miss);
        }
        if (st.swiping && input.released) {
          st.swiping = false;
          const [dx, dy] = Guide.DIR[s.dir] || Guide.DIR.right;
          const along = input.dx * dx + input.dy * dy, across = Math.abs(input.dx * dy - input.dy * dx);
          if (along > 60 && along > across) success();
          else miss(B.swipe.miss);
        }
      },
    };

    // ---------- 매 프레임 ----------
    function update(dt) {
      input.update(dt);
      clock += dt;
      if (pop) pop.t += dt;
      shake = Math.max(0, shake - dt * 3);
      flash = Math.max(0, flash - dt * 2);
      if (!portrait && ready && world) {
        phaseT += dt;
        if (pop && pop.kind === 'miss' && pop.t > T.missShow && phase === 'play') say(step().verb || B[step().behavior].verb);
        if (st.fade > 0 && st.fade < 1) { st.fade = Math.min(1, st.fade + dt / 0.5); const p = part(); if (p) p.alpha = st.fade; }

        if (phase === 'flip') {
          const half = flip.dur / 2, before = flip.t;
          flip.t += dt;
          if (before < half && flip.t >= half) Sound.cue('next', product, step());
          if (flip.t >= flip.dur) { flip = null; phase = 'play'; phaseT = 0; }
        } else if (phase === 'play') {
          time += dt;
          ACT[step().behavior](dt);
          limit(dt);
        } else if (phase === 'success') {
          time += dt;
          const b = step().behavior;
          if (b === 'move') ACT.move(dt);   // 목표로 빨려 들어가는 움직임 마저
          if (b === 'stretch' && step().air) ACT.stretch(dt);   // 들어 올리던 높이 마저
          if (b === 'attach' || b === 'hold') {   // 바닥에 안착 (붙이기는 흡착판이 눌린 채로, 누르기는 손을 떼면 돌아옴)
            const d0 = World.partDef(product, vid(), step().part), main = World.st(world, vid(), step().part);
            if (b === 'hold' && main) main.press = (main.press || 0) * (1 - ease(0.3, dt));
            const c = d0 && main ? World.sinkOf(d0, main.press || 0) : 0;
            World.groupOf(product, step()).forEach((id) => {
              const g = World.st(world, vid(), id);
              if (g) g.lift += ((id === step().part ? 0 : -c) - g.lift) * ease(0.3, dt);
            });
          }
          if (phaseT >= (idx === steps.length - 1 ? T.clearDelay : T.afterSuccess)) {
            if (idx < steps.length - 1) enter(idx + 1);
            else clear();
          }
        } else if (phase === 'fail') failUpdate(dt);
      }
      // 커서: 잡을 수 있는 부품 위에서는 손 모양
      const grabbable = phase === 'play' && world && step() && step().part && onPart(step().part, input.x, input.y);
      canvas.style.cursor = st.grabbed || st.holding ? 'grabbing' : grabbable ? 'grab' : 'default';
      input.endFrame();
    }

    // 제한 시간: 떨림 · 째깍이 점점 빨라짐
    function limit(dt) {
      const L = step().limit;
      if (!L || phase !== 'play') return;
      st.limitT += dt;
      const f = clamp(st.limitT / L, 0, 1);
      st.tick -= dt;
      if (st.tick <= 0) { Sound.cue('tension', product, step()); st.tick = F.tickSlow + (F.tickFast - F.tickSlow) * f; }
      if (st.limitT >= L) fail();
    }

    function failUpdate(dt) {
      if (flip) {
        flip.t += dt;
        if (flip.t >= flip.dur) { world.view = flip.to; flip = null; }
        return;
      }
      if (!rewind.from) { rewind.from = World.clone(world); rewind.from.view = snaps[rewind.to].view; }
      rewind.t = Math.min(1, rewind.t + dt / F.rewind);
      world = World.lerp(rewind.from, snaps[rewind.to], rewind.t * rewind.t);   // 점점 빨라지며 감김
      if (rewind.t >= 1 && !rewind.banged) {
        rewind.banged = true; rewind.at = phaseT;
        shake = 1.6;
        Sound.cue('fail', product, step());
        say(CONFIG.TEXT.fail, 'miss');
      }
      if (rewind.banged && phaseT - rewind.at >= F.pause) {
        const to = rewind.to;
        rewind = null;
        enter(to, true);
        say(CONFIG.TEXT.retry, 'miss');
      }
    }

    // ---------- 그리기 ----------
    function draw() {
      const cw = canvas.width, ch = canvas.height;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = COL.bg;
      ctx.fillRect(0, 0, cw, ch);
      const sc = view.scale * dpr;
      ctx.setTransform(sc, 0, 0, sc, view.ox * dpr, view.oy * dpr);

      if (portrait) return drawRotateHint();
      if (!ready || !world) return text(ready && !steps.length ? '단계가 없어요' : '불러오는 중…', S.w / 2, S.h / 2, 22, COL.faint);

      ctx.save();
      if (shake) ctx.translate((Math.random() - 0.5) * 12 * shake, (Math.random() - 0.5) * 8 * shake);

      // 장면이 바뀔 때: 가운데를 축으로 납작해졌다가 새 장면이 펼쳐짐
      let showView = world.view;
      if (flip) {
        const k = flip.t / flip.dur;
        showView = k < 0.5 ? flip.from : flip.to;
        const sy = Math.max(0.02, Math.abs(1 - 2 * k));
        const cy = (S.photoTop + S.photoBottom) / 2;
        ctx.translate(0, cy); ctx.scale(1, sy); ctx.translate(0, -cy);
      }
      const fx = {};
      // 제한 시간 떨림
      if (phase === 'play' && step().limit && step().part) {
        const f = clamp(st.limitT / step().limit, 0, 1), a = F.tremble * f * f;
        fx[step().part] = { dx: (Math.random() - 0.5) * a, dy: (Math.random() - 0.5) * a };
      }
      // 세게 누를 때 떨림
      if (step().behavior === 'attach' && st.holding) {
        const a = 1.5 * clamp(st.hold / (step().hold || 1), 0, 1);
        World.groupOf(product, step()).forEach((id) => { fx[id] = { dx: (Math.random() - 0.5) * a, dy: 0 }; });
      }
      World.draw(ctx, product, world, imgs, { view: showView, fx });
      if (!flip && (phase === 'play' || phase === 'success')) drawGuide();
      ctx.restore();

      drawHud();
    }

    // 안내 표시 (목표 자리 · 화살표 · 게이지)
    function drawGuide() {
      const s = step(), t = tgt(), p = part(), d = def();
      const alpha = phase === 'play' ? 1 : Math.max(0, 1 - phaseT * 3);
      const loop = (clock % 1.4) / 1.4;
      const fade = loop > 0.75 ? 1 - (loop - 0.75) / 0.25 : 1;
      const grow = (k) => 1 - Math.pow(1 - Math.min(1, loop * k), 3);

      if (flash > 0 && s.behavior !== 'attach') {   // 성공 순간: 목표 자리가 퍼지며 사라짐
        ctx.save();
        ctx.globalAlpha = flash * 0.3;
        const k = 1 + (1 - flash) * 0.25;
        Guide.roundRect(ctx, t.x - t.w * k / 2, t.y - t.h * k / 2, t.w * k, t.h * k, 12);
        ctx.fillStyle = COL.target; ctx.fill();
        ctx.restore();
      }
      ctx.save();
      ctx.globalAlpha = alpha;
      switch (s.behavior) {
        case 'attach': {
          const b = p && World.boxOf(product, world, vid(), s.part);
          if (b && !st.holding && phase === 'play') {   // 제품 바로 아래에서 뻗어 나오는 아래 화살표
            const y0 = b.y + b.h / 2 + 8, len = 44;
            Guide.arrow(ctx, b.x, y0, b.x, y0 + len * grow(1.6), COL.target, { alpha: fade, width: 9 });
          }
          if (st.holding || st.hold > 0) gauge(input.x, input.y - 50, st.hold / (s.hold || 1));
          break;
        }
        case 'move': {
          if (d && p) World.drawGhost(ctx, d, { ...p, x: t.x, y: t.y, rot: 0, lift: 0 }, imgs, 0.22, product);
          Guide.dashedBox(ctx, t, COL.target, { t: clock });
          if (!st.grabbed && !st.snapping && p) arrowBetween(p, t, loop);
          break;
        }
        case 'stretch': {
          Guide.dashedBox(ctx, t, COL.target, { t: clock, fill: st.dwell > 0 ? 0.2 : 0.06 });
          if (!st.grabbed && p) arrowBetween(p, t, loop);
          break;
        }
        case 'rotate': {
          const h = home(), R = Math.hypot(h.x - t.x, h.y - t.y);
          const sweep = (s.deg || B.rotate.deg) * Math.PI / 180;
          if (R > 12) {
            ctx.save();
            ctx.setLineDash([6, 6]); ctx.lineWidth = 1.5; ctx.strokeStyle = Guide.hexA(COL.target, 0.5);
            ctx.beginPath(); ctx.arc(t.x, t.y, R, 0, Math.PI * 2); ctx.stroke();
            ctx.restore();
            const a0 = Math.atan2(h.y - t.y, h.x - t.x);
            const from = a0 + st.ang + 0.2 * Math.sign(sweep), to = a0 + sweep;
            if (Math.abs(to - from) > 0.25) Guide.arcArrow(ctx, t.x, t.y, R, from, to, COL.target, { alpha: 0.5 + 0.5 * Math.sin(clock * 4) ** 2 });
          } else {
            const r = Math.max(t.w, t.h) / 2;
            Guide.arcArrow(ctx, t.x, t.y, r, -Math.PI / 2 + st.ang, -Math.PI / 2 + sweep, COL.target, { alpha: 0.6 });
          }
          if (st.grabbed || st.prog > 0.01) gauge(t.x, t.y, st.prog, 0.6);
          break;
        }
        case 'insert': {
          if (d && p && st.slide < 0) {
            const ph = World.sizeOf(d).h, depth = s.depth || B.insert.depth;
            World.drawGhost(ctx, d, { ...p, x: t.x, y: t.y + depth - ph / 2, rot: 0, lift: 0 }, imgs, 0.18, product);
            Guide.dashedBox(ctx, t, COL.target, { t: clock, fill: 0.1 });
            if (st.grabbed) {
              const len = 40, y1 = t.y - ph - 16;   // 구멍 위에서 아래로
              Guide.arrow(ctx, t.x, y1 - len, t.x, y1 - len + len * grow(1.6), COL.target, { alpha: fade });
            } else {
              // 바닥에 누운 부품 위로 내려오는 화살표 → '이걸 잡으세요'
              const b = World.boxOf(product, world, vid(), s.part);
              const y0 = b.y - b.h / 2 - 66;
              Guide.arrow(ctx, b.x, y0, b.x, y0 + 50 * grow(1.6), COL.part, { alpha: fade * p.alpha, width: 8 });
            }
          }
          break;
        }
        case 'hold':
        case 'tap': {
          Guide.dashedBox(ctx, t, COL.target, { t: clock });
          const top = t.y - t.h / 2, len = 60;
          if (!st.holding) Guide.arrow(ctx, t.x, top - 14 - len, t.x, top - 14 - len + len * grow(1.6), COL.target, { alpha: fade });
          if (s.behavior === 'hold' && (st.holding || st.hold > 0)) gauge(input.x, input.y - 50, st.hold / (s.hold || 1));
          break;
        }
        case 'swipe': {
          Guide.dashedBox(ctx, t, COL.target, { t: clock });
          const [dx, dy] = Guide.DIR[s.dir] || Guide.DIR.right;
          const hw = Math.max(t.w / 2 - 14, 30), hh = Math.max(t.h / 2 - 14, 30);
          const x1 = t.x - dx * hw, y1 = t.y - dy * hh;
          Guide.arrow(ctx, x1, y1, x1 + dx * hw * 2 * grow(1.5), y1 + dy * hh * 2 * grow(1.5), COL.target, { alpha: fade });
          if (st.swiping) {
            ctx.strokeStyle = Guide.hexA(COL.part, 0.7); ctx.lineWidth = 6; ctx.lineCap = 'round';
            ctx.beginPath(); ctx.moveTo(input.sx, input.sy); ctx.lineTo(input.x, input.y); ctx.stroke();
          }
          break;
        }
      }
      ctx.restore();
    }

    function arrowBetween(p, t, loop) {
      const len = Math.hypot(t.x - p.x, t.y - p.y) || 1;
      const ux = (t.x - p.x) / len, uy = (t.y - p.y) / len;
      const d = def(), sz = d ? World.sizeOf(d) : { w: 40, h: 40 };
      const a = Math.min(sz.w, sz.h) * 0.3 + 20, b = Math.min(t.w, t.h) * 0.3;
      if (len - a - b < 30) return;
      const end = a + (len - a - b) * (1 - Math.pow(1 - Math.min(1, loop * 1.4), 3));
      Guide.arrow(ctx, p.x + ux * a, p.y + uy * a, p.x + ux * end, p.y + uy * end, COL.target, { alpha: loop > 0.75 ? 1 - (loop - 0.75) / 0.25 : 1 });
    }

    // 동그란 게이지 (꾹 누르기 · 돌리기)
    function gauge(x, y, p, alpha = 1) {
      const r = 22;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.lineWidth = 6; ctx.lineCap = 'round';
      ctx.strokeStyle = COL.faint;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = COL.line;
      ctx.beginPath(); ctx.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp(p, 0, 1)); ctx.stroke();
      ctx.restore();
    }

    function text(str, x, y, size, color, weight = 500, align = 'center') {
      ctx.font = `${weight} ${size}px ${FONT}`;
      ctx.textAlign = align; ctx.textBaseline = 'middle';
      ctx.fillStyle = color;
      ctx.fillText(str, x, y);
    }

    function drawHud() {
      // 위: 단계 바 "1 붙이기 — 2 늘리기 — …"
      ctx.font = `500 15px ${FONT}`;
      const labels = steps.map((x, i) => `${i + 1} ${x.title || B[x.behavior].label}`);
      const sep = '   —   ';
      let x = S.w / 2 - ctx.measureText(labels.join(sep)).width / 2;
      labels.forEach((l, i) => {
        const done = i < idx || phase === 'clear' || (i === idx && phase === 'success');
        const col = i === idx && phase !== 'clear' ? COL.line : done ? 'rgba(17,17,17,0.45)' : COL.faint;
        text(l, x, S.barY, 15, col, i === idx ? 900 : 500, 'left');
        x += ctx.measureText(l).width;
        if (i < labels.length - 1) { text(sep, x, S.barY, 15, COL.faint, 500, 'left'); x += ctx.measureText(sep).width; }
      });

      // 크게 튀어나오는 안내 문구
      if (pop && phase !== 'clear') {
        const k = Math.min(1, pop.t / T.verbPop);
        const back = 1 + 2.2 * Math.pow(k - 1, 3) + 1.2 * Math.pow(k - 1, 2);   // 살짝 튕기며 커짐
        ctx.save();
        ctx.translate(S.w / 2, S.verbY);
        ctx.scale(back, back);
        if (pop.kind === 'miss') ctx.translate(Math.sin(pop.t * 40) * 4 * Math.max(0, 1 - pop.t * 3), 0);
        text(pop.text, 0, 0, 40, pop.kind === 'good' ? COL.target : COL.line, 900);
        ctx.restore();
      }

      // 제한 시간 막대
      if (phase === 'play' && step() && step().limit) {
        const f = clamp(1 - st.limitT / step().limit, 0, 1);
        ctx.fillStyle = COL.faint; ctx.fillRect(S.w / 2 - 120, S.verbY + 34, 240, 4);
        ctx.fillStyle = f < 0.3 ? '#e5352b' : COL.line; ctx.fillRect(S.w / 2 - 120, S.verbY + 34, 240 * f, 4);
      }

      // 아래: 판매자가 쓴 문장
      if (phase !== 'clear' && step() && step().text) text(clip(step().text, 900, 17), S.w / 2, S.textY, 17, 'rgba(17,17,17,0.6)');

      // 아래 왼쪽: 상품 로고 / 오른쪽: 키 안내 (마우스일 때만)
      const logo = imgs.get(product.logo);
      if (logo) {
        const h = 26, w = logo.naturalWidth * h / logo.naturalHeight;
        ctx.drawImage(logo, 40, S.hintY - h + 6, w, h);
      }
      if (!input.touch) text('M 소리 끄기 · R 다시 시작', S.w - 40, S.hintY, 13, COL.faint, 500, 'right');
    }

    // 한 줄에 안 들어가면 말줄임
    function clip(str, maxW, size) {
      ctx.font = `500 ${size}px ${FONT}`;
      if (ctx.measureText(str).width <= maxW) return str;
      while (str.length && ctx.measureText(str + '…').width > maxW) str = str.slice(0, -1);
      return str + '…';
    }

    function drawRotateHint() {
      const cx = S.w / 2, cy = S.h / 2 - 40;
      ctx.save();
      ctx.lineWidth = CONFIG.LINE.main; ctx.strokeStyle = COL.line;
      const a = Math.min(1, (clock % 2.4) / 1.2) * Math.PI / 2;
      ctx.translate(cx, cy); ctx.rotate(-a);
      Guide.roundRect(ctx, -45, -80, 90, 160, 14); ctx.stroke();
      ctx.restore();
      text(CONFIG.TEXT.rotateHint, cx, cy + 140, 34, COL.line, 900);
    }

    // ---------- 완료 화면 (글자 · 버튼이라 HTML로) ----------
    function showClear(r) {
      const actions = opts.clearActions || [{ label: '다시 하기', primary: true, onClick: restart }];
      clearEl.innerHTML = `
        <div class="pc-card">
          <p class="pc-name">${esc(product.name || '제품')} 사용설명서</p>
          <h2 class="pc-title">완료!</h2>
          <p class="pc-sub">사용법을 모두 익혔어요</p>
          <ol class="pc-steps">${steps.map((s, i) => `<li><span class="pc-check">✓</span>${i + 1}. ${esc(s.title || B[s.behavior].label)}</li>`).join('')}</ol>
          <p class="pc-stats">${r.time.toFixed(1)}초 · 실수 ${r.mistakes}번</p>
          ${product.point ? `<p class="pc-reward">적립금 ${Number(product.point).toLocaleString()}원 지급</p>` : ''}
          <div class="pc-actions"></div>
        </div>`;
      const box = clearEl.querySelector('.pc-actions');
      actions.forEach((a) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'pc-btn' + (a.primary ? ' is-primary' : '');
        b.textContent = a.label;
        b.addEventListener('click', () => a.onClick(r));
        box.appendChild(b);
      });
      [...clearEl.querySelector('.pc-card').children].forEach((el, i) => { el.style.animationDelay = (0.15 + i * 0.12) + 's'; });
      clearEl.hidden = false;
    }

    // ---------- 크기 맞추기 · 반복 ----------
    function resize() {
      const w = host.clientWidth, h = host.clientHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      view.scale = Math.min(w / S.w, h / S.h);
      view.ox = (w - S.w * view.scale) / 2;
      view.oy = (h - S.h * view.scale) / 2;
      portrait = h > w * 1.05;
      draw();   // 크기를 바꾸면 캔버스가 지워지므로 바로 다시 그림
    }
    const ro = new ResizeObserver(resize);
    ro.observe(host);
    resize();

    let raf = 0, last = 0, alive = true;
    function frame(now) {
      if (!alive) return;
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
      last = now;
      update(dt); draw();
      raf = requestAnimationFrame(frame);
    }
    if (!opts.manual) raf = requestAnimationFrame(frame);

    const onKey = (e) => {
      if (e.key === 'r' || e.key === 'R') restart();
      if (e.key === 'm' || e.key === 'M') toggleMute();
    };
    window.addEventListener('keydown', onKey);
    const muteBtn = host.querySelector('.pl-mute');
    function toggleMute() { muteBtn.textContent = Sound.toggleMute() ? '소리 켜기' : '소리 끄기'; }
    muteBtn.addEventListener('click', toggleMute);
    host.querySelector('.pl-exit').addEventListener('click', () => opts.onExit && opts.onExit());

    return {
      restart, input,
      tick(dt) { update(dt); draw(); },          // 테스트용: 시간을 직접 흘림
      get state() { return { idx, phase, time, mistakes, ready }; },
      get world() { return world; },
      destroy() {
        alive = false;
        cancelAnimationFrame(raf);
        ro.disconnect();
        input.destroy();
        window.removeEventListener('keydown', onKey);
        host.innerHTML = '';
        host.classList.remove('player');
      },
    };
  }

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  return { start, esc };
})();
