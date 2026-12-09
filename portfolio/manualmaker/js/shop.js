// =========================================================
//  쇼핑몰 (구매자) — 쿠팡의 구매 흐름을 빌려 옴
//  상품 페이지 → 주문/결제 → 주문 완료 → [사용법 체험하기] 카드가 커지며 게임 → 적립 · 설명서
// =========================================================

const Shop = (() => {
  const esc = UI.esc;
  let qty = 1;
  // 대표 사진이 없으면 첫 장면 사진 → 첫 부품
  const cover = (p) => p.image || (p.views.find((v) => v.photo) || {}).photo || ((p.views[0] || {}).parts || [{}])[0]?.img || '';

  async function render(id, page) {
    const p = id && await Store.product(id);
    if (!p) return UI.el(`<main class="shop-empty"><p>상품을 찾을 수 없어요.</p><a href="#/seller">판매자센터로</a></main>`);
    const wrap = UI.el(`<div class="shop"></div>`);
    wrap.appendChild(header());
    if (page === 'checkout') wrap.appendChild(checkout(p));
    else if (page === 'done') wrap.appendChild(await done(p));
    else wrap.appendChild(detail(p));
    return wrap;
  }

  function header() {
    return UI.el(`
      <header class="shop-head">
        <div class="shop-head-in">
          <a href="#/" class="shop-home">${UI.shopLogo()}</a>
          <div class="shop-search"><input type="search" placeholder="찾고 싶은 상품을 검색해 보세요" aria-label="검색"><span class="shop-search-btn" aria-hidden="true"></span></div>
          <nav class="shop-icons"><span>마이${esc(CONFIG.SHOP.name)}</span><span>장바구니</span><a href="#/seller">판매자센터</a></nav>
        </div>
      </header>`);
  }

  function arrival() {
    const d = new Date(Date.now() + 86400000);
    return `${d.getMonth() + 1}/${d.getDate()}(${'일월화수목금토'[d.getDay()]})`;
  }

  // ---------- 1. 상품 페이지 ----------
  function detail(p) {
    qty = 1;
    const v = UI.el(`
      <main class="shop-page pdp">
        <p class="crumb">홈 › 문구/오피스 › 데스크 정리</p>
        <section class="pdp-top">
          <div class="pdp-img"><img src="${esc(cover(p))}" alt=""></div>
          <div class="pdp-info">
            <a class="pdp-brand">${esc(p.seller || '판매자')} 브랜드샵 ›</a>
            <h1 class="pdp-name">${esc(p.name || '이름 없는 상품')}</h1>
            <p class="pdp-rating"><span class="stars">★★★★★</span> <span class="muted">(1,284)</span></p>
            <div class="pdp-price">
              <strong>${UI.won(p.price)}</strong>
              <span class="badge-fast">${esc(CONFIG.SHOP.name)}배송</span>
            </div>
            <p class="pdp-ship"><b>${arrival()} 도착 보장</b> <span class="muted">· 무료배송</span></p>
            <div class="pdp-exp">
              <span class="exp-icon" aria-hidden="true">▶</span>
              <div>
                <b>체험형 사용설명서 제공</b>
                <p>결제 후 ${p.steps.length}단계 미니게임으로 사용법을 익히면 적립금 <em>${UI.won(p.point)}</em></p>
              </div>
            </div>
            <div class="pdp-qty">
              <span>수량</span>
              <div class="qty"><button type="button" data-q="-1" aria-label="빼기">−</button><output>1</output><button type="button" data-q="1" aria-label="더하기">+</button></div>
            </div>
            <div class="pdp-buy">
              <button type="button" class="btn-outline">장바구니 담기</button>
              <a class="btn-primary" href="#/shop/${p.id}/checkout">바로구매 ›</a>
            </div>
          </div>
        </section>
        <nav class="pdp-tabs"><span class="is-on">상품상세</span><span>상품평</span><span>상품문의</span><span>배송/교환/반품 안내</span></nav>
        <section class="pdp-detail">
          ${p.views.filter((v) => v.photo).slice(0, 3).map((v) => `<img src="${esc(v.photo)}" alt="">`).join('')}
        </section>
      </main>`);
    v.querySelectorAll('[data-q]').forEach((b) => b.addEventListener('click', () => {
      qty = Math.max(1, qty + Number(b.dataset.q));
      v.querySelector('.qty output').textContent = qty;
    }));
    v.querySelector('.btn-outline').addEventListener('click', () => UI.toast('장바구니에 담았어요'));
    return v;
  }

  // ---------- 2. 주문/결제 ----------
  function checkout(p) {
    const total = p.price * qty;
    const v = UI.el(`
      <main class="shop-page co">
        <h1 class="co-title">주문/결제</h1>
        <section class="co-box">
          <h2>받는사람정보</h2>
          <dl class="co-dl">
            <dt>이름</dt><dd>김바로</dd>
            <dt>배송주소</dt><dd>서울특별시 ○○구 ○○로 12, 101동 1001호</dd>
            <dt>연락처</dt><dd>010-****-1234</dd>
          </dl>
        </section>
        <section class="co-box">
          <h2>${arrival()} 도착 보장</h2>
          <div class="co-item"><img src="${esc(cover(p))}" alt=""""><div><p>${esc(p.name)}</p><p class="muted">수량 ${qty}개 · 무료배송</p></div></div>
        </section>
        <section class="co-box">
          <h2>결제정보</h2>
          <dl class="co-dl">
            <dt>총상품가격</dt><dd>${UI.won(total)}</dd>
            <dt>배송비</dt><dd>0원</dd>
            <dt>총결제금액</dt><dd class="co-total">${UI.won(total)}</dd>
          </dl>
          <div class="co-pay">
            <label><input type="radio" name="pay" checked> 신용/체크카드</label>
            <label><input type="radio" name="pay"> 계좌이체</label>
            <label><input type="radio" name="pay"> 휴대폰</label>
          </div>
        </section>
        <section class="co-box co-exp">
          <b>체험형 사용설명서</b>
          <p>결제가 끝나면 ${p.steps.length}단계 사용법 미니게임이 열려요. 완료하면 적립금 ${UI.won(p.point)} · 단계별 설명서(PDF)를 드려요.</p>
        </section>
        <button type="button" class="btn-primary co-btn">결제하기</button>
        <p class="co-note muted">실제 결제는 일어나지 않는 가상 화면이에요.</p>
      </main>`);
    const btn = v.querySelector('.co-btn');
    btn.addEventListener('click', () => {
      btn.disabled = true;
      btn.innerHTML = '<span class="spin"></span> 결제 중…';
      setTimeout(() => UI.go(`#/shop/${p.id}/done`), 900);
    });
    return v;
  }

  // ---------- 3. 주문 완료 + 체험 카드 ----------
  async function done(p) {
    const result = await Store.result(p.id);
    const v = UI.el(`
      <main class="shop-page od">
        <section class="od-head">
          <span class="od-check" aria-hidden="true">✓</span>
          <h1>주문이 완료되었습니다</h1>
          <p><b>${arrival()}</b> 도착 예정이에요.</p>
        </section>
        <section class="exp-card ${result ? 'is-done' : ''}">
          <div class="exp-media"><img src="${esc(cover(p))}" alt=""""></div>
          <div class="exp-body">
            <p class="exp-kicker">${result ? '체험 완료' : '제품이 오기 전에'}</p>
            <h2>${result ? '사용법을 모두 익혔어요' : '30초 만에 사용법을 미리 익혀 보세요'}</h2>
            <p class="muted">${p.steps.map((s, i) => `${i + 1} ${esc(s.title || CONFIG.BEHAVIORS[s.behavior].label)}`).join(' · ')}</p>
            <p class="exp-reward">${result ? `적립금 ${UI.won(p.point)} 적립 완료 · ${result.time.toFixed(1)}초` : `완료하면 적립금 ${UI.won(p.point)}`}</p>
            <div class="exp-actions">
              <button type="button" class="btn-primary exp-play">${result ? '다시 체험하기' : '사용법 체험하기 ›'}</button>
              ${result ? `<a class="btn-outline" href="#/manual/${p.id}">설명서 보기 (PDF)</a>` : ''}
            </div>
          </div>
        </section>
        <section class="co-box">
          <h2>주문 상품</h2>
          <div class="co-item"><img src="${esc(cover(p))}" alt=""""><div><p>${esc(p.name)}</p><p class="muted">${UI.won(p.price * qty)} · 수량 ${qty}개</p></div></div>
        </section>
        <div class="od-links"><a href="#/shop/${p.id}" class="btn-outline">쇼핑 계속하기</a></div>
      </main>`);
    v.querySelector('.exp-play').addEventListener('click', () => play(p, v.querySelector('.exp-card')));
    return v;
  }

  // 카드 → 화면 가득 게임
  function play(p, card) {
    const o = UI.overlay('is-game');
    UI.expandFrom(card, o);
    let game = null;
    const close = async () => {
      await UI.collapseTo(card, o);
      game.destroy(); o.close();
    };
    game = Player.start(o.body, p, {
      onExit: close,
      onClear: (r) => Store.saveResult(p.id, r),
      clearActions: [
        { label: '설명서 받기 (PDF)', primary: true, onClick: () => { game.destroy(); o.close(); UI.go(`#/manual/${p.id}`); } },
        { label: '주문 화면으로', onClick: async () => { await close(); App.refresh(); } },
      ],
    });
  }

  return { render };
})();
