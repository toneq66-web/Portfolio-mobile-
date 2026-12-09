// =========================================================
//  소리 — Web Audio로 직접 합성 (음원 파일 없음) + 진동
//  · 소리 '재료'(PRESETS)는 nook 게임 첫 버전 소리를 그대로 가져옴
//  · 판매자는 '상황'마다 재료를 골라 '사운드 세트'로 저장 → 다른 상품에 돌려씀
//  · 게임은 Sound.cue('success', product, step)처럼 상황 이름만 부르면 됨
// =========================================================

const Sound = (() => {
  const VOLUME = 0.85;
  let ac = null, master = null, noiseBuf = null;
  let muted = false;

  function init() {
    if (ac) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ac = new AC();
    master = ac.createGain();
    master.gain.value = VOLUME;
    master.connect(ac.destination);
    noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  // 브라우저 정책상 첫 클릭/터치 뒤부터 소리가 남 (아이폰은 손을 뗄 때만 허용하기도 함)
  const unlock = () => { init(); if (ac && ac.state === 'suspended') ac.resume(); };
  ['pointerdown', 'pointerup', 'touchend', 'click'].forEach((t) => window.addEventListener(t, unlock));

  function tone({ freq, freqEnd = freq, dur, type = 'sine', gain = 0.2, at = 0 }) {
    const t = ac.currentTime + at;
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(freqEnd, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }
  function noise({ dur, gain = 0.2, filter = 'lowpass', freq = 1000, freqEnd = freq, q = 1, at = 0 }) {
    const t = ac.currentTime + at;
    const src = ac.createBufferSource(), fl = ac.createBiquadFilter(), g = ac.createGain();
    src.buffer = noiseBuf;
    fl.type = filter;
    fl.Q.value = q;
    fl.frequency.setValueAtTime(freq, t);
    fl.frequency.exponentialRampToValueAtTime(freqEnd, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(fl).connect(g).connect(master);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.02);
  }
  function click(at = 0, gain = 0.35) {
    noise({ dur: 0.025, gain, filter: 'highpass', freq: 3000, at });
    tone({ freq: 1900, freqEnd: 1500, dur: 0.03, gain: gain * 0.4, at });
  }

  // ---------- 소리 재료 ----------
  // label = 판매자가 보는 이름, vibe = 진동 패턴(ms, 안드로이드만)
  const PRESETS = {
    none:    { label: '소리 없음', play: () => {} },
    tok:     { label: '톡 (가볍게)', play: () => tone({ freq: 520, freqEnd: 640, dur: 0.06, type: 'triangle', gain: 0.12 }) },
    tick:    { label: '틱 (점점 높게)', play: (k = 1) => tone({ freq: 620 + k * 140, dur: 0.045, gain: 0.1 }) },
    ppok:    { label: '뽁 (붙음)', vibe: 30, play: () => {
      tone({ freq: 320, freqEnd: 80, dur: 0.14, gain: 0.5 });
      noise({ dur: 0.04, gain: 0.15, freq: 2200 });
    } },
    ppokUp:  { label: '뽁↑ (떨어짐)', vibe: 15, play: () => tone({ freq: 110, freqEnd: 440, dur: 0.1, gain: 0.35 }) },
    tak:     { label: '탁 (들어감)', vibe: 20, play: () => {
      noise({ dur: 0.06, gain: 0.25, freq: 900 });
      tone({ freq: 170, freqEnd: 80, dur: 0.08, gain: 0.3 });
    } },
    ttalkak: { label: '딸깍 (잠김)', vibe: 25, play: () => { click(0); click(0.06, 0.25); } },
    ssok:    { label: '쏙 (끼움)', vibe: 30, play: () => {
      noise({ dur: 0.25, gain: 0.1, filter: 'bandpass', freq: 900, freqEnd: 300, q: 4 });
      click(0.25, 0.3);
    } },
    drop:    { label: '톡탁 (내려놓음)', vibe: 12, play: () => {
      tone({ freq: 950, freqEnd: 700, dur: 0.035, type: 'triangle', gain: 0.18 });
      noise({ dur: 0.04, gain: 0.15, filter: 'bandpass', freq: 1600, q: 3 });
      tone({ freq: 950, freqEnd: 700, dur: 0.025, type: 'triangle', gain: 0.07, at: 0.09 });
    } },
    dorong:  { label: '또롱 (다음으로)', play: () => {
      tone({ freq: 784, dur: 0.16, gain: 0.05 });
      tone({ freq: 1047, dur: 0.28, gain: 0.04, at: 0.08 });
    } },
    whoosh:  { label: '휙 (넘어감)', play: () => noise({ dur: 0.4, gain: 0.14, filter: 'bandpass', freq: 400, freqEnd: 2600, q: 2 }) },
    beep:    { label: '삑삑 (실수)', vibe: [20, 50, 20], play: () => {
      tone({ freq: 240, dur: 0.08, type: 'square', gain: 0.06 });
      tone({ freq: 190, dur: 0.1, type: 'square', gain: 0.06, at: 0.1 });
    } },
    tension: { label: '째깍 (시간 흐름)', play: () => tone({ freq: 1250, dur: 0.02, type: 'square', gain: 0.04 }) },
    bang:    { label: '쾅 (크게 실패)', vibe: [180, 40, 80], play: () => {
      noise({ dur: 0.45, gain: 0.7, freq: 700, freqEnd: 90 });
      tone({ freq: 95, freqEnd: 38, dur: 0.4, gain: 0.8 });
    } },
    fanfare: { label: '빠밤 (완료)', vibe: [40, 60, 40, 60, 120], play: () => {
      [523, 659, 784, 1047].forEach((f, i) =>
        tone({ freq: f, dur: i === 3 ? 0.5 : 0.14, type: 'triangle', gain: 0.18, at: i * 0.09 }));
    } },
  };

  // ---------- 상황 ----------
  const SITUATIONS = [
    { key: 'grab',     label: '잡을 때',          hint: '부품이나 손잡이를 잡는 순간' },
    { key: 'progress', label: '누르는 · 돌리는 중', hint: '게이지가 1/4씩 찰 때마다' },
    { key: 'success',  label: '단계 성공',        hint: '한 단계를 해냈을 때 (단계마다 따로 바꿀 수 있어요)' },
    { key: 'mistake',  label: '실수했을 때',       hint: '엉뚱한 곳을 누르거나 너무 빨리 뗐을 때' },
    { key: 'next',     label: '다음 단계로',       hint: '화면이 다음 단계로 넘어갈 때' },
    { key: 'tension',  label: '제한 시간 째깍',     hint: '제한 시간이 있는 단계에서 점점 빨라짐' },
    { key: 'fail',     label: '시간 초과 · 크게 실패', hint: '제한 시간이 끝나 앞 단계로 되돌아갈 때' },
    { key: 'clear',    label: '모두 완료',         hint: '마지막 단계까지 끝냈을 때' },
  ];

  // ---------- 기본 사운드 세트 (고칠 수 없음, 복제해서 고침) ----------
  const BUILTIN_SETS = [
    { id: 'basic', builtin: true, name: '기본', desc: '무난한 기본 세트',
      map: { grab: 'tok', progress: 'tick', success: 'ppok', mistake: 'beep', next: 'dorong', tension: 'tension', fail: 'bang', clear: 'fanfare' } },
    { id: 'lock', builtin: true, name: '딸깍 잠금형', desc: '잠그기 · 조립 · 버클',
      map: { grab: 'tok', progress: 'tick', success: 'ttalkak', mistake: 'beep', next: 'dorong', tension: 'tension', fail: 'bang', clear: 'fanfare' } },
    { id: 'insert', builtin: true, name: '쏙 끼우기형', desc: '꽂기 · 끼우기 · 충전',
      map: { grab: 'tok', progress: 'tick', success: 'ssok', mistake: 'beep', next: 'dorong', tension: 'tension', fail: 'bang', clear: 'fanfare' } },
    { id: 'quiet', builtin: true, name: '조용한', desc: '꼭 필요한 소리만',
      map: { grab: 'none', progress: 'none', success: 'tak', mistake: 'beep', next: 'none', tension: 'tension', fail: 'bang', clear: 'fanfare' } },
  ];

  let userSets = [];   // store.js가 채움

  function allSets() { return BUILTIN_SETS.concat(userSets); }
  function getSet(id) { return allSets().find((s) => s.id === id) || BUILTIN_SETS[0]; }

  // 상황 → 재료 이름. 단계에 '성공 소리'를 따로 정했으면 그게 먼저
  function resolve(situation, product, step) {
    if (situation === 'success' && step && step.sound) return step.sound;
    const set = getSet(product && product.soundSet);
    return set.map[situation] || 'none';
  }

  function playPreset(name, arg) {
    const p = PRESETS[name];
    if (!p) return;
    if (p.vibe && navigator.vibrate) {
      try { navigator.vibrate(p.vibe); } catch (e) { /* 지원 안 하면 무시 */ }
    }
    if (muted || !ac || ac.state !== 'running') return;
    p.play(arg);
  }

  return {
    PRESETS, SITUATIONS, BUILTIN_SETS,
    allSets, getSet,
    // 예전에 만든 세트에 새 상황이 없으면 기본 세트 값으로 채움
    setUserSets(list) { userSets = list.map((x) => ({ ...x, map: { ...BUILTIN_SETS[0].map, ...x.map } })); },
    cue(situation, product, step, arg) { playPreset(resolve(situation, product, step), arg); },
    // 판매자 화면 '▶ 듣기' 버튼용 (누른 순간 소리 켜기)
    preview(name, arg) { unlock(); setTimeout(() => playPreset(name, arg), 30); },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : VOLUME;
      return muted;
    },
    get muted() { return muted; },
  };
})();
