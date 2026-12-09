// =========================================================
//  길 찾기 — 주소(#/...)에 따라 화면을 고름
//  #/                      처음 화면 (판매자 / 구매자 고르기)
//  #/seller                판매자센터: 상품 목록
//  #/seller/edit/<id>      판매자센터: 상품 · 단계 편집
//  #/seller/sounds         판매자센터: 사운드 세트
//  #/shop/<id>             쇼핑몰: 상품 페이지 → /checkout → /done
//  #/manual/<id>           설명서 (PDF로 저장)
// =========================================================

const App = (() => {
  const root = document.getElementById('app');
  let leaveGuard = null;   // 저장 안 한 변경이 있을 때 나가기 전에 물어봄
  let current = location.hash;

  async function route() {
    if (leaveGuard && !leaveGuard()) { history.replaceState(null, '', current); return; }
    leaveGuard = null;
    current = location.hash;
    const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
    const [area, a, b] = parts;
    document.querySelectorAll('.overlay').forEach((o) => o.remove());
    document.body.classList.remove('no-scroll');

    let view;
    if (area === 'seller') view = await Seller.render(a, b);
    else if (area === 'shop') view = await Shop.render(a, b);
    else if (area === 'manual') view = await Manual.render(a);
    else view = await home();

    UI.swap(() => {
      root.replaceChildren(view);
      document.body.dataset.area = area || 'home';
      window.scrollTo(0, 0);
    });
  }

  async function home() {
    const list = await Store.products();
    const first = list[0];
    return UI.el(`
      <main class="home">
        <header class="home-head">
          <p class="home-kicker">스크린 속 체험 제품 사용설명서</p>
          <h1>사진 몇 장으로<br>사용설명서를 게임으로</h1>
          <p class="home-lead">판매자는 단계마다 사진을 올리고 동작을 고르면 끝.<br>구매자는 결제 직후 30초 게임으로 사용법을 익히고, 단계별 설명서(PDF)를 받아요.</p>
        </header>
        <div class="home-cards">
          <a class="home-card" href="#/seller">
            <span class="home-tag">판매자</span>
            <strong>${UI.esc(CONFIG.SHOP.seller)}</strong>
            <span>상품 등록 · 단계 만들기 · 소리 고르기</span>
          </a>
          <a class="home-card is-shop" href="${first ? '#/shop/' + first.id : '#/seller'}">
            <span class="home-tag">구매자</span>
            <strong>${UI.esc(CONFIG.SHOP.name)}에서 체험해 보기</strong>
            <span>${first ? UI.esc(first.name) : '먼저 상품을 등록해 주세요'}</span>
          </a>
        </div>
        <p class="home-note">${UI.esc(CONFIG.SHOP.name)}은 쿠팡의 구매 흐름을 빌려 온 가상 쇼핑몰이에요.</p>
      </main>`);
  }

  window.addEventListener('hashchange', route);
  window.addEventListener('beforeunload', (e) => { if (leaveGuard && !leaveGuard(true)) { e.preventDefault(); e.returnValue = ''; } });

  Store.init().then(route);

  return {
    // check(silent) → true면 나가도 됨
    setLeaveGuard(fn) { leaveGuard = fn; },
    refresh: route,
  };
})();
