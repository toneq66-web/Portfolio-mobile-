// =========================================================
//  판매자센터 — 상품 목록 · 사운드 세트 (상품 편집은 editor.js)
// =========================================================

const Seller = (() => {
  const esc = UI.esc;
  const A = CONFIG.BEHAVIORS;

  async function render(page, id) {
    const wrap = UI.el(`
      <div class="sc">
        <header class="sc-top">
          <a class="sc-brand" href="#/seller">${UI.shopLogo()} <span>판매자센터</span></a>
          <a class="sc-top-link" href="#/">처음 화면</a>
        </header>
        <div class="sc-body">
          <nav class="sc-nav">
            <a href="#/seller" class="${!page ? 'is-on' : ''}">상품 관리</a>
            <a href="#/seller/sounds" class="${page === 'sounds' ? 'is-on' : ''}">사운드 세트</a>
          </nav>
          <main class="sc-main"></main>
        </div>
      </div>`);
    const main = wrap.querySelector('.sc-main');
    if (page === 'edit') main.appendChild(await Editor.render(id));
    else if (page === 'sounds') main.appendChild(sounds());
    else main.appendChild(await list());
    return wrap;
  }

  // =====================================================
  //  상품 목록
  // =====================================================
  async function list() {
    const items = await Store.products();
    const v = UI.el(`
      <section>
        <div class="sc-title">
          <h1>상품 관리</h1>
          <div class="sc-title-actions">
            <label class="btn-outline sm">파일 불러오기<input type="file" accept=".json,application/json" hidden></label>
            <button type="button" class="btn-primary sm sc-new">+ 새 상품 등록</button>
          </div>
        </div>
        <div class="sc-guide">
          <b>처음이세요? 세 가지만 하면 돼요</b>
          <ol>
            <li><span>1</span><p>상품 이름 · 가격 · 대표 사진</p></li>
            <li><span>2</span><p>사진에서 <em>부품</em>을 오려 내고, 사용법을 <em>글</em>로 한 줄씩 쓰기</p></li>
            <li><span>3</span><p>단계를 다듬고 미리 해 보기 · 구매 화면과 <em>PDF 설명서</em>는 자동</p></li>
          </ol>
        </div>
        ${Store.persistent ? '' : '<p class="sc-warn">이 브라우저에서는 저장이 막혀 있어요. 창을 닫기 전에 [내보내기]로 파일을 받아 두세요.</p>'}
        <div class="sc-table">
          ${items.length ? items.map(row).join('') : '<p class="muted sc-emptyrow">아직 등록한 상품이 없어요.</p>'}
        </div>
        ${items.some((p) => p.id === 'sample-nook') ? '' : '<button type="button" class="link sc-sample">예시 상품(nook) 다시 불러오기</button>'}
      </section>`);

    v.querySelector('.sc-new').addEventListener('click', async () => {
      const p = Store.newProduct();
      await Store.saveProduct(p);
      UI.go('#/seller/edit/' + p.id);
    });
    v.querySelector('input[type=file]').addEventListener('change', async (e) => {
      try { const p = await Store.importFile(e.target.files[0]); UI.toast(`'${p.name}'을 불러왔어요`); App.refresh(); }
      catch (err) { UI.toast(err.message); }
    });
    const sample = v.querySelector('.sc-sample');
    if (sample) sample.addEventListener('click', async () => { await Store.saveProduct(Store.sampleNook()); App.refresh(); });

    v.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', async () => {
      const p = items.find((x) => x.id === b.dataset.id);
      if (b.dataset.act === 'export') Store.exportProduct(p);
      if (b.dataset.act === 'delete' && confirm(`'${p.name || '이름 없는 상품'}'을 지울까요? 되돌릴 수 없어요.`)) {
        await Store.deleteProduct(p.id); App.refresh();
      }
    }));
    return v;
  }

  function row(p) {
    const set = Sound.getSet(p.soundSet);
    return `
      <article class="sc-row">
        <img src="${esc(p.image || ((p.views[0] || {}).parts || [{}])[0]?.img || '')}" alt="">
        <div class="sc-row-info">
          <a href="#/seller/edit/${p.id}" class="sc-row-name">${esc(p.name || '이름 없는 상품')}</a>
          <p class="muted">${UI.won(p.price)} · ${p.steps.length}단계 · 소리 '${esc(set.name)}' · ${new Date(p.updated).toLocaleDateString('ko-KR')} 수정</p>
          <p class="sc-row-steps">${p.steps.map((s, i) => `<span>${i + 1} ${esc(s.title || A[s.behavior].label)}</span>`).join('')}</p>
        </div>
        <div class="sc-row-actions">
          <a class="btn-outline sm" href="#/seller/edit/${p.id}">편집</a>
          <a class="btn-outline sm" href="#/shop/${p.id}">구매자 화면</a>
          <a class="btn-outline sm" href="#/manual/${p.id}">설명서</a>
          <button type="button" class="btn-ghost sm" data-act="export" data-id="${p.id}">내보내기</button>
          <button type="button" class="btn-ghost sm danger" data-act="delete" data-id="${p.id}">삭제</button>
        </div>
      </article>`;
  }

  // =====================================================
  //  사운드 세트
  // =====================================================
  function sounds() {
    const v = UI.el(`
      <section>
        <div class="sc-title">
          <h1>사운드 세트</h1>
          <div class="sc-title-actions"><button type="button" class="btn-primary sm snd-new">+ 새 세트</button></div>
        </div>
        <p class="sc-lead">상황마다 어떤 소리가 날지 묶어 둔 것이 <b>사운드 세트</b>예요. 한 번 만들어 두면 비슷한 상품에 그대로 돌려 쓸 수 있어요.<br>
        기본 세트는 고칠 수 없으니 <b>복제</b>해서 고쳐 주세요. 단계마다 ‘성공 소리’만 따로 바꿀 수도 있어요.</p>
        <div class="snd-grid"></div>
      </section>`);
    const grid = v.querySelector('.snd-grid');

    function paint() {
      grid.innerHTML = Sound.allSets().map((set) => `
        <article class="snd-card ${set.builtin ? 'is-builtin' : ''}" data-id="${set.id}">
          <header>
            ${set.builtin ? `<h3>${esc(set.name)}</h3>` : `<input class="snd-name" value="${esc(set.name)}" aria-label="세트 이름">`}
            <small>${set.builtin ? '기본 · ' + esc(set.desc) : '내 세트'}</small>
          </header>
          <ul>${Sound.SITUATIONS.map((x) => `
            <li title="${esc(x.hint)}">
              <span>${x.label}</span>
              ${set.builtin ? `<b>${esc(Sound.PRESETS[set.map[x.key]].label)}</b>`
                : `<select data-k="${x.key}">${Object.entries(Sound.PRESETS).map(([k, pr]) => `<option value="${k}" ${set.map[x.key] === k ? 'selected' : ''}>${esc(pr.label)}</option>`).join('')}</select>`}
              <button type="button" class="btn-ghost sm" data-play="${x.key}" aria-label="${x.label} 듣기">▶</button>
            </li>`).join('')}
          </ul>
          <footer>
            <button type="button" class="btn-outline sm" data-do="copy">복제</button>
            ${set.builtin ? '' : '<button type="button" class="btn-ghost sm danger" data-do="del">삭제</button>'}
          </footer>
        </article>`).join('');

      grid.querySelectorAll('.snd-card').forEach((card) => {
        const set = Sound.getSet(card.dataset.id);
        card.querySelectorAll('[data-play]').forEach((b) => b.addEventListener('click', () => Sound.preview(set.map[b.dataset.play], 2)));
        card.querySelectorAll('select[data-k]').forEach((sel) => sel.addEventListener('change', async () => {
          set.map[sel.dataset.k] = sel.value;
          Sound.preview(sel.value, 2);
          await Store.saveSoundSet(set);
        }));
        const name = card.querySelector('.snd-name');
        if (name) name.addEventListener('change', async () => { set.name = name.value || '이름 없는 세트'; await Store.saveSoundSet(set); });
        card.querySelector('[data-do=copy]').addEventListener('click', () => copy(set));
        const del = card.querySelector('[data-do=del]');
        if (del) del.addEventListener('click', async () => {
          if (!confirm(`'${set.name}' 세트를 지울까요? 이 세트를 쓰던 상품은 '기본' 세트로 바뀌어요.`)) return;
          await Store.deleteSoundSet(set.id); paint();
        });
      });
    }

    async function copy(set) {
      const c = { id: Store.uid(), name: set.name + ' 복사본', desc: '', map: { ...set.map } };
      await Store.saveSoundSet(c);
      paint();
      UI.toast(`'${c.name}'을 만들었어요`);
    }
    v.querySelector('.snd-new').addEventListener('click', () => copy(Sound.getSet('basic')));
    paint();
    return v;
  }

  return { render };
})();
