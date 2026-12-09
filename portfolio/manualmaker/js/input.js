// =========================================================
//  입력 — 마우스/터치를 하나의 '동작' 신호로 통일 (nook 게임 input.js를 여러 판에 쓰도록 바꿈)
//  createInput(canvas, view) → 게임은 input.x / down / pressed / released / gesture만 보면 됨
//  view = { scale, ox, oy } : 화면 좌표 → 무대 좌표 변환값 (플레이어가 매번 갱신)
// =========================================================

function createInput(canvas, view) {
  const C = CONFIG.INPUT;
  const input = {
    x: 0, y: 0, vx: 0, vy: 0,
    down: false, pressed: false, released: false,
    holdTime: 0, moved: 0, dx: 0, dy: 0,   // dx, dy = 누른 곳에서 움직인 양
    sx: 0, sy: 0,                          // 누른 곳
    touch: false,
    gesture: null,          // 뗄 때 한 번: tap | swipe-up | swipe-down | swipe-left | swipe-right

    _px: 0, _py: 0, _rawX: 0, _rawY: 0,
    _queuedDown: false, _queuedUp: false,

    update(dt) {
      this.x = (this._rawX - view.ox) / view.scale;
      this.y = (this._rawY - view.oy) / view.scale;
      if (dt > 0) {
        const k = 0.5;   // 속도는 살짝 부드럽게 (튀는 값 방지)
        this.vx += ((this.x - this._px) / dt - this.vx) * k;
        this.vy += ((this.y - this._py) / dt - this.vy) * k;
      }
      if (this._queuedDown) {
        this.down = true; this.pressed = true;
        this.holdTime = 0; this.moved = 0;
        this.sx = this.x; this.sy = this.y;
        this._queuedDown = false;
      }
      if (this.down) {
        this.holdTime += dt;
        this.dx = this.x - this.sx; this.dy = this.y - this.sy;
        this.moved = Math.hypot(this.dx, this.dy);
      }
      if (this._queuedUp) {
        this.released = true;
        this.gesture = this._classify();
        this.down = false;
        this._queuedUp = false;
      }
      this._px = this.x; this._py = this.y;
    },

    endFrame() { this.pressed = false; this.released = false; this.gesture = null; },

    _classify() {
      const speed = Math.hypot(this.vx, this.vy);
      if (this.moved > C.dragThreshold && speed > C.swipeSpeed) {
        if (Math.abs(this.vx) > Math.abs(this.vy)) return this.vx > 0 ? 'swipe-right' : 'swipe-left';
        return this.vy > 0 ? 'swipe-down' : 'swipe-up';
      }
      if (this.moved <= C.dragThreshold && this.holdTime < C.holdThreshold) return 'tap';
      return null;
    },

    // 테스트용: 무대 좌표로 직접 조작
    sim: {
      move(x, y) { input._rawX = x * view.scale + view.ox; input._rawY = y * view.scale + view.oy; },
      down(x, y) { this.move(x, y); input._queuedDown = true; },
      up() { input._queuedUp = true; },
    },
  };

  const rect = () => canvas.getBoundingClientRect();
  const setPos = (e) => { const r = rect(); input._rawX = e.clientX - r.left; input._rawY = e.clientY - r.top; };

  // 손가락 여러 개를 대도 첫 손가락만 씀
  const onMove = (e) => { if (e.isPrimary) setPos(e); };
  const onDown = (e) => {
    if (!e.isPrimary) return;
    input.touch = e.pointerType !== 'mouse';
    setPos(e);
    input._queuedDown = true;
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* 무시 */ }
  };
  const onUp = (e) => { if (e.isPrimary && (input.down || input._queuedDown)) input._queuedUp = true; };
  const noMenu = (e) => e.preventDefault();   // 길게 눌렀을 때 뜨는 메뉴 막기

  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  canvas.addEventListener('contextmenu', noMenu);

  input.destroy = () => {
    canvas.removeEventListener('pointermove', onMove);
    canvas.removeEventListener('pointerdown', onDown);
    canvas.removeEventListener('pointerup', onUp);
    canvas.removeEventListener('pointercancel', onUp);
    canvas.removeEventListener('contextmenu', noMenu);
  };
  return input;
}
