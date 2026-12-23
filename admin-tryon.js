// admin-tryon.js — 後台「換裝」：上傳每件商品的去背圖，拖到虛擬人台上對齊，存到 settings.tryon。
// 格式：{ 商品id: { url, x, y, w } }，座標是「標準」人台（600×1500）；前台其他身形左右縮放。
// 按「發布到網站」後 build 會鏡像圖片、寫進 data/styling.json。依賴 admin.js 的 esc / viewRoot / setActiveNav / friendlyErr。
(() => {
  const S = window.StylingCore, M = window.MannequinShapes;
  const STORAGE_PREFIX = `${window.SUPABASE_URL}/storage/v1/object/public/product-images/`;
  const safeUrl = u => typeof u === 'string' && u.startsWith(STORAGE_PREFIX);
  // 新上傳的預設位置（之後拖曳調整）
  const DEFAULTS = {
    dress: { y: 215, w: 380 }, top: { y: 215, w: 360 }, bottom: { y: 450, w: 330 },
    puff: { y: 215, w: 420 }, collar: { y: 175, w: 220 }, acc: { y: 560, w: 200 },
  };
  const SLOT_LABEL = Object.fromEntries(S.SLOTS.map(s => [s.key, s.zh]));

  let products = [];
  let tryon = {};        // 已存的設定
  let current = null;    // 正在編輯的商品 id
  let draft = null;      // { url, x, y, w, file?, preview? }
  let showOthers = true;
  let previewBody = 'standard';
  const imgCache = new Map();

  function loadImg(url) {
    if (!imgCache.has(url)) {
      imgCache.set(url, new Promise(res => {
        const img = new Image();
        img.onload = () => res(img);
        img.onerror = () => res(null);
        img.src = url;
      }));
    }
    return imgCache.get(url);
  }

  async function fetchState() {
    const [{ data: ps, error: pe }, { data: st, error: se }] = await Promise.all([
      window.sb.from('products').select('id, name_zh, category, status, sort_order, product_images(url, sort_order)').order('sort_order'),
      window.sb.from('settings').select('value').eq('key', 'tryon').maybeSingle(),
    ]);
    if (pe || se) throw pe || se;
    products = (ps || []).map(p => ({
      ...p,
      cover: ((p.product_images || []).slice().sort((a, b) => a.sort_order - b.sort_order)[0] || {}).url || '',
    }));
    tryon = S.parseTryon(st ? st.value : '{}', safeUrl);
  }

  // ---------- 畫面 ----------
  window.renderTryonEditor = async () => {
    setActiveNav('tryon');
    viewRoot().innerHTML = '<p class="muted">載入中…</p>';
    try { await fetchState(); } catch (e) {
      viewRoot().innerHTML = `<p class="err">讀取失敗：${esc(friendlyErr(e))}</p>`;
      return;
    }
    current = null; draft = null;
    render();
  };

  function render() {
    const done = products.filter(p => tryon[p.id]).length;
    viewRoot().innerHTML = `
      <div class="view-head"><h2>換裝（穿搭實驗室）</h2></div>
      <p class="muted tryon-intro">每件商品上傳一張<b>去背 PNG</b>（衣服穿在人台上拍，背景去掉），再拖到虛擬人台上對齊。
        已設定 ${done} / ${products.length} 件。存檔後按「發布到網站」才會出現在前台。</p>
      <div class="tryon-wrap">
        <div class="card tryon-list">${products.map(p => `
          <button type="button" class="tryon-pick${p.id === current ? ' is-active' : ''}" data-id="${esc(p.id)}">
            ${p.cover ? `<img src="${esc(p.cover)}" alt="">` : '<span class="tryon-noimg"></span>'}
            <span><b>${esc(p.name_zh)}</b><br><span class="muted">${esc(SLOT_LABEL[S.slotOf(p.category)] || '')}${
              p.status === 'hidden' ? '・隱藏中' : ''}</span></span>
            ${tryon[p.id] ? '<span class="badge badge-active">已設定</span>' : '<span class="badge badge-hidden">未設定</span>'}
          </button>`).join('')}
        </div>
        <div class="card tryon-editor">${current ? editorHtml() : '<p class="muted">從左邊選一件商品開始。</p>'}</div>
      </div>`;
    viewRoot().querySelectorAll('.tryon-pick').forEach(b => b.onclick = () => select(b.dataset.id));
    if (current) bindEditor();
  }

  function editorHtml() {
    const p = products.find(x => x.id === current);
    return `
      <h3>${esc(p.name_zh)}</h3>
      <div class="tryon-stage-wrap">
        <canvas id="tryonCanvas" width="600" height="1500" aria-label="人台預覽，可拖曳衣服"></canvas>
        <div class="tryon-controls">
          <label class="field"><span>去背圖（PNG / WebP，透明背景）</span>
            <input id="tryonFile" type="file" accept="image/png,image/webp"></label>
          ${draft ? `
          <label class="field"><span>大小 <output id="tryonWOut">${Math.round(draft.w)}</output></span>
            <input id="tryonW" type="range" min="40" max="900" step="1" value="${esc(draft.w)}"></label>
          <div class="tryon-nudge" aria-label="微調位置">
            <button type="button" class="btn btn-ghost btn-sm" data-nudge="0,-4" aria-label="上移">↑</button>
            <button type="button" class="btn btn-ghost btn-sm" data-nudge="-4,0" aria-label="左移">←</button>
            <button type="button" class="btn btn-ghost btn-sm" data-nudge="4,0" aria-label="右移">→</button>
            <button type="button" class="btn btn-ghost btn-sm" data-nudge="0,4" aria-label="下移">↓</button>
            <button type="button" class="btn btn-ghost btn-sm" id="tryonCenter">置中</button>
          </div>
          <p class="muted">在人台上直接拖曳衣服移動；方向鍵一次 4px。</p>` : '<p class="muted">還沒有換裝圖，先上傳一張。</p>'}
          <label class="tryon-check"><input type="checkbox" id="tryonOthers" ${showOthers ? 'checked' : ''}> 一起顯示其他已設定的單品（半透明）</label>
          <div class="tryon-body">預覽身形：${M.ORDER.map(k => `
            <button type="button" class="btn btn-sm ${k === previewBody ? 'btn-primary' : 'btn-ghost'}" data-body="${k}">${esc(M.SHAPES[k].zh)}</button>`).join('')}
          </div>
          <div class="form-actions">
            <button id="tryonSave" class="btn btn-primary" ${draft ? '' : 'disabled'}>儲存</button>
            ${tryon[current] ? '<button id="tryonRemove" class="btn btn-danger btn-sm">移除換裝圖</button>' : ''}
          </div>
          <p id="tryonMsg" class="muted" role="status"></p>
          <p id="tryonErr" class="err" role="alert"></p>
        </div>
      </div>`;
  }

  function select(id) {
    if (draft && draft.file && !confirm('目前的去背圖還沒儲存，確定換別件？')) return;
    if (draft && draft.preview) URL.revokeObjectURL(draft.preview);
    current = id;
    draft = tryon[id] ? { ...tryon[id] } : null;
    render();
  }

  // ---------- 人台畫布 ----------
  async function draw() {
    const canvas = document.getElementById('tryonCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const shape = M.SHAPES[previewBody];
    ctx.clearRect(0, 0, 600, 1500);
    ctx.fillStyle = '#faf8f5';
    ctx.fillRect(0, 0, 600, 1500);
    M.draw(ctx, previewBody, 0, 0, 1);
    // 其他單品：依前台圖層順序疊，目前這件放在自己的圖層位置
    const look = {};
    const pool = products.map(p => ({ ...p, tryon: p.id === current ? null : tryon[p.id] || null }));
    const cur = products.find(p => p.id === current);
    const curSlot = S.slotOf(cur.category);
    if (showOthers) {
      for (const p of pool) if (p.tryon && !look[S.slotOf(p.category)] && S.slotOf(p.category) !== curSlot) look[S.slotOf(p.category)] = p.id;
    }
    const layers = S.tryonLayers(look, pool, shape.widthScale);
    const order = S.LAYER_ORDER.indexOf(curSlot);
    const all = [...layers.map(l => ({ ...l, z: S.LAYER_ORDER.indexOf(S.slotOf(l.product.category)), ghost: true }))];
    if (draft) {
      const k = shape.widthScale;
      all.push({ url: draft.preview || draft.url, rect: { x: 300 + (draft.x - 300) * k, y: draft.y, w: draft.w * k }, z: order, ghost: false });
    }
    all.sort((a, b) => a.z - b.z);
    const imgs = await Promise.all(all.map(l => loadImg(l.url)));
    if (!document.getElementById('tryonCanvas')) return;
    all.forEach((l, i) => {
      const img = imgs[i];
      if (!img || !img.naturalWidth) return;
      ctx.globalAlpha = l.ghost ? 0.45 : 1;
      ctx.drawImage(img, l.rect.x, l.rect.y, l.rect.w, l.rect.w * img.naturalHeight / img.naturalWidth);
      if (!l.ghost) {
        ctx.globalAlpha = 1;
        ctx.strokeStyle = 'rgba(122, 94, 149, .55)';
        ctx.setLineDash([8, 6]);
        ctx.lineWidth = 2;
        ctx.strokeRect(l.rect.x, l.rect.y, l.rect.w, l.rect.w * img.naturalHeight / img.naturalWidth);
        ctx.setLineDash([]);
      }
    });
    ctx.globalAlpha = 1;
  }

  function bindEditor() {
    const canvas = document.getElementById('tryonCanvas');
    const msg = document.getElementById('tryonMsg');
    const errEl = document.getElementById('tryonErr');
    const cur = products.find(p => p.id === current);
    draw();

    document.getElementById('tryonFile').onchange = e => {
      const file = e.target.files[0];
      if (!file) return;
      errEl.textContent = '';
      if (!/^image\/(png|webp)$/.test(file.type)) { errEl.textContent = '請用 PNG 或 WebP（JPG 沒有透明背景）'; return; }
      if (file.size > 15 * 1024 * 1024) { errEl.textContent = '檔案太大（上限 15MB）'; return; }
      if (draft && draft.preview) URL.revokeObjectURL(draft.preview);
      const d = DEFAULTS[S.slotOf(cur.category)] || DEFAULTS.top;
      const keep = draft && !draft.file ? draft : null;  // 換圖時沿用原本的位置
      draft = { file, preview: URL.createObjectURL(file), url: '', x: keep ? keep.x : 300 - d.w / 2, y: keep ? keep.y : d.y, w: keep ? keep.w : d.w };
      render();
    };
    document.getElementById('tryonOthers').onchange = e => { showOthers = e.target.checked; draw(); };
    viewRoot().querySelectorAll('[data-body]').forEach(b => b.onclick = () => { previewBody = b.dataset.body; render(); });
    const removeBtn = document.getElementById('tryonRemove');
    if (removeBtn) removeBtn.onclick = () => save(true);
    document.getElementById('tryonSave').onclick = () => save(false);
    if (!draft) return;

    const wIn = document.getElementById('tryonW');
    const wOut = document.getElementById('tryonWOut');
    wIn.oninput = () => {
      const cx = draft.x + draft.w / 2;  // 以中心縮放
      draft.w = Number(wIn.value);
      draft.x = cx - draft.w / 2;
      wOut.textContent = Math.round(draft.w);
      draw();
    };
    viewRoot().querySelectorAll('[data-nudge]').forEach(b => b.onclick = () => {
      const [dx, dy] = b.dataset.nudge.split(',').map(Number);
      draft.x += dx; draft.y += dy; draw();
    });
    document.getElementById('tryonCenter').onclick = () => { draft.x = 300 - draft.w / 2; draw(); };

    // 拖曳（滑鼠＋觸控）；預覽其他身形時換算回標準座標
    let drag = null;
    const toStage = e => {
      const r = canvas.getBoundingClientRect();
      return { x: (e.clientX - r.left) * 600 / r.width, y: (e.clientY - r.top) * 1500 / r.height };
    };
    canvas.onpointerdown = e => {
      const p = toStage(e);
      drag = { sx: p.x, sy: p.y, x: draft.x, y: draft.y };
      canvas.setPointerCapture(e.pointerId);
    };
    canvas.onpointermove = e => {
      if (!drag) return;
      const p = toStage(e), k = M.SHAPES[previewBody].widthScale;
      draft.x = drag.x + (p.x - drag.sx) / k;
      draft.y = drag.y + (p.y - drag.sy);
      draw();
    };
    canvas.onpointerup = canvas.onpointercancel = () => { drag = null; };
    canvas.tabIndex = 0;
    canvas.onkeydown = e => {
      const step = { ArrowUp: [0, -4], ArrowDown: [0, 4], ArrowLeft: [-4, 0], ArrowRight: [4, 0] }[e.key];
      if (!step) return;
      e.preventDefault();
      draft.x += step[0]; draft.y += step[1]; draw();
    };
    msg.textContent = '';
  }

  async function save(remove) {
    const btn = document.getElementById('tryonSave');
    const msg = document.getElementById('tryonMsg');
    const errEl = document.getElementById('tryonErr');
    errEl.textContent = ''; msg.textContent = '';
    if (remove && !confirm('確定移除這件的換裝圖？前台會改成只顯示實拍小圖。')) return;
    btn.disabled = true;
    try {
      if (!remove && draft.file) {
        msg.textContent = '上傳中…';
        draft.url = await window.adminData.uploadCutout(draft.file, `tryon/${current}-${Date.now()}`);
        URL.revokeObjectURL(draft.preview);
        delete draft.file; delete draft.preview;
      }
      // 存檔前重讀一次，避免蓋掉別的分頁剛存的設定
      const { data: st, error } = await window.sb.from('settings').select('value').eq('key', 'tryon').maybeSingle();
      if (error) throw error;
      const latest = S.parseTryon(st ? st.value : '{}', safeUrl);
      if (remove) delete latest[current];
      else latest[current] = { url: draft.url, x: Math.round(draft.x * 10) / 10, y: Math.round(draft.y * 10) / 10, w: Math.round(draft.w * 10) / 10 };
      const clean = S.parseTryon(latest, safeUrl);
      if (!remove && !clean[current]) throw new Error('位置或大小超出範圍，請拖回人台附近再存');
      await window.adminData.saveSettings([{ key: 'tryon', value: JSON.stringify(clean) }]);
      tryon = clean;
      draft = tryon[current] ? { ...tryon[current] } : null;
      render();
      document.getElementById('tryonMsg').textContent = remove ? '✓ 已移除，記得按「發布到網站」' : '✓ 已儲存，記得按「發布到網站」';
    } catch (e) {
      errEl.textContent = '儲存失敗：' + friendlyErr(e);
      btn.disabled = false;
      msg.textContent = '';
    }
  }
})();
