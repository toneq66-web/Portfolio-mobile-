// =========================================================
//  글 → 단계 — 판매자가 한 줄에 한 단계씩 쓴 문장을 읽고 동작 · 부품 · 숫자를 제안
//  (인터넷 · AI 없이 낱말로 판단. 제안일 뿐이라 판매자가 아래에서 고침)
//
//  예) "바디를 오른쪽으로 당겨 천을 늘려요"
//      → 늘리기 · 대상 '바디' · 늘어나는 것 '천' · 방향 오른쪽
// =========================================================

const Parse = (() => {
  const B = CONFIG.BEHAVIORS;

  // 위에서부터 먼저 맞는 것을 고름 (붙이기를 '누르기'보다 먼저 봐야 '꾹 눌러 붙여요'가 붙이기가 됨)
  const RULES = [
    { b: 'insert',  re: /꽂|끼우|끼워|끼운|삽입|넣/,             title: (t) => /끼우|끼워|끼운/.test(t) ? '끼우기' : /넣/.test(t) ? '넣기' : '꽂기' },
    { b: 'rotate',  re: /잠그|잠가|잠금|잠궈|돌리|돌려|조이|조여|비틀|풀어/, title: (t) => /잠/.test(t) ? '잠그기' : /조이|조여/.test(t) ? '조이기' : /풀어/.test(t) ? '풀기' : '돌리기' },
    { b: 'stretch', re: /늘리|늘려|늘어|당기|당겨|펼치|펼쳐|펴|빼내|뽑/,   title: (t) => /늘/.test(t) ? '늘리기' : /펼|펴/.test(t) ? '펼치기' : '당기기' },
    { b: 'attach',  re: /붙이|붙여|흡착|부착|고정/,               title: () => '붙이기' },
    { b: 'move',    re: /옮기|옮겨|올려|올리|얹|놓/,              title: (t) => /올|얹/.test(t) ? '올리기' : /놓/.test(t) ? '놓기' : '옮기기' },
    { b: 'swipe',   re: /밀어|밀기|슬라이드|미끄러/,              title: () => '밀기' },
    { b: 'hold',    re: /꾹|길게|누르고 있|눌러 두|초 동안/,        title: () => '누르기' },
    { b: 'tap',     re: /누르|눌러|터치|탭|켜|꺼|끄/,              title: (t) => /켜/.test(t) ? '켜기' : /꺼|끄/.test(t) ? '끄기' : '누르기' },
  ];

  // 단계 이름 → 화면 안내 (존댓말)
  const VERBS = {
    붙이기: '꾹 눌러 붙여 주세요', 늘리기: '당겨서 늘려 주세요', 당기기: '당겨 주세요', 펼치기: '펼쳐 주세요',
    잠그기: '돌려서 잠가 주세요', 조이기: '돌려서 조여 주세요', 풀기: '돌려서 풀어 주세요', 돌리기: '돌려 주세요',
    꽂기: '꽂아 주세요', 끼우기: '끼워 주세요', 넣기: '넣어 주세요',
    옮기기: '옮겨 주세요', 올리기: '올려 주세요', 놓기: '놓아 주세요',
    밀기: '밀어 주세요', 누르기: '눌러 주세요', 켜기: '눌러서 켜 주세요', 끄기: '눌러서 꺼 주세요',
  };

  const SOFT = /천|줄|끈|케이블|선|패브릭|커버|시트|필름|테이프|벨트|호스|코드/;
  const DIRS = [['오른쪽', 'right'], ['왼쪽', 'left'], ['위로', 'up'], ['위쪽', 'up'], ['아래', 'down'], ['밑으로', 'down']];

  // 문장 속에서 부품 이름 찾기 → [{ part, view, at, josa }]
  function findParts(text, product) {
    const out = [];
    product.views.forEach((v) => v.parts.forEach((p) => {
      if (!p.name) return;
      const i = text.indexOf(p.name);
      if (i < 0) return;
      if (out.some((o) => o.part.id === p.id || o.part.name === p.name)) return;
      const rest = text.slice(i + p.name.length);
      out.push({ part: p, view: v, at: i, josa: rest.slice(0, 2), tail: rest.split(' ').slice(0, 2).join(' ') });
    }));
    return out.sort((a, b) => a.at - b.at);
  }
  const isObject = (o) => /^(을|를|은|는|이|가)/.test(o.josa);
  // '플랫폼 구멍에' · '받침 위에'처럼 한두 낱말 뒤에 에/으로가 오면 자리
  const isPlace = (o) => !isObject(o) && (/^(에|에서|으로|로|의|위|안)/.test(o.josa) || /(에|에서|으로|로)(\s|$)/.test(o.tail));

  // 한 줄 → 단계 제안
  function line(text, product, prevView) {
    const t = text.trim();
    const rule = RULES.find((r) => r.re.test(t)) || RULES[RULES.length - 1];
    const title = rule.title(t);
    const step = Store.newStep(rule.b);
    step.text = t;
    step.title = title;
    step.verb = (rule.b === 'hold' ? B.hold.verb : VERBS[title]) || B[rule.b].verb;
    if (rule.b === 'attach') step.hold = B.attach.hold;

    // 숫자: "4초 안에" = 제한 시간, "1.5초" = 누르는 시간, "90도" = 돌리는 각도
    const limit = t.match(/(\d+(?:\.\d+)?)\s*초\s*(안에|이내|내에|만에)/);
    if (limit) step.limit = Number(limit[1]);
    const sec = t.replace(limit ? limit[0] : '', '').match(/(\d+(?:\.\d+)?)\s*초/);
    if (sec) step.hold = Number(sec[1]);
    const deg = t.match(/(\d+)\s*(도|°)/);
    if (deg) step.deg = Number(deg[1]);
    if (/반시계|왼쪽으로 돌|거꾸로/.test(t)) step.deg = -Math.abs(step.deg);
    if (/끝까지|한 바퀴/.test(t) && !deg) step.deg = /한 바퀴/.test(t) ? 360 : step.deg;
    const dir = DIRS.find(([w]) => t.includes(w));
    if (dir) step.dir = dir[1];

    // 부품: 을/를이 붙은 것이 대상, 에/으로가 붙은 것이 자리
    const found = findParts(t, product);
    let obj = found.filter(isObject);
    const place = found.filter((o) => !isObject(o) || isPlace(o));   // '플랫폼 구멍에'처럼 조사가 떨어져 있어도 자리로 봄
    if (rule.b === 'stretch') {
      const soft = found.find((o) => SOFT.test(o.part.name));
      const mover = found.find((o) => o !== soft && isObject(o)) || found.find((o) => o !== soft);
      if (mover) obj = [mover];
      if (soft) step.stretch = soft.part.id;
    }
    const main = obj[0] || found.find((o) => !isPlace(o));
    // 장면: 대상 부품이 있는 장면 → 문장에 '위에서/옆에서'가 있으면 그 장면 → 앞 단계 장면
    const named = product.views.find((v) => v.name && t.includes(v.name.replace(/에서$/, '')));
    const view = (main && main.view) || named || product.views.find((v) => v.id === prevView) || product.views[0];
    step.view = view ? view.id : '';
    if (main && main.view.id === step.view) step.part = main.part.id;

    const part = main && main.part;
    const pb = part ? { ...part.box } : { x: 0.5, y: 0.55, w: 0.15, h: 0.2 };
    const spot = place.find((o) => o !== main);   // 대상이 아닌 다른 부품 = 놓을 · 꽂을 자리
    const placeBox = spot && spot.part.box;
    const [dx, dy] = (Guide.DIR[step.dir] || [1, 0]);
    const clamp = (v) => Math.max(0.08, Math.min(0.92, v));

    // 동작마다 기본 목표 자리 (판매자가 그림 위에서 옮겨 맞춤)
    switch (rule.b) {
      case 'attach':
        step.target = pb;
        step.with = view ? view.parts.filter((p) => !p.hidden).map((p) => p.id) : [];
        break;
      case 'move':
        step.target = placeBox ? { ...placeBox } : { ...pb, x: clamp(pb.x + dx * 0.3), y: clamp(pb.y + dy * 0.3) };
        break;
      case 'stretch':
        step.target = { ...pb, x: clamp(pb.x + dx * 0.45), y: clamp(pb.y + dy * 0.35) };
        if (!dir) step.dir = 'right';
        break;
      case 'rotate':
        step.target = { x: pb.x, y: pb.y, w: Math.max(pb.w, pb.h) * 1.6, h: Math.max(pb.w, pb.h) * 1.6 * S_RATIO };
        break;
      case 'insert':
        step.target = placeBox ? { x: placeBox.x, y: placeBox.y - placeBox.h / 2, w: 0.04, h: 0.05 } : { x: 0.5, y: 0.45, w: 0.04, h: 0.05 };
        if (spot && spot.view.id === step.view) step.cover = spot.part.id;
        break;
      default:
        step.target = placeBox ? { ...placeBox } : pb;
    }
    // 제한 시간이 있으면: 실패하면 앞 단계로 (기본: 바로 앞)
    return step;
  }
  const S_RATIO = CONFIG.STAGE.w / CONFIG.STAGE.h;   // 정사각형 상자를 무대 비율로

  // 여러 줄 → 단계 목록
  function script(text, product) {
    const lines = text.split('\n').map((l) => l.replace(/^\s*(\d+[.)]|[-·•①-⑳])\s*/, '').trim()).filter(Boolean);
    let prev = product.views[0] && product.views[0].id;
    return lines.map((l, i) => {
      const s = line(l, product, prev);
      prev = s.view;
      if (s.limit) s.failTo = Math.max(0, i - 1);
      return s;
    });
  }

  return { line, script, RULES, VERBS };
})();
