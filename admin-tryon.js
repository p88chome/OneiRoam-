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
  let draft = null;      // { url, x, y, w, blob?, preview?, work?, orig?, edited? }
  let eraser = null;     // 橡皮擦面板開著時：{ startData, startEdited, undo: [], changed }
  let eraseTool = 'erase', eraseSize = 28, eraseBg = 'checker';
  const has = (o, k) => Object.hasOwn(o, k);
  const saved = id => (has(tryon, id) ? tryon[id] : null);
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

  // 有沒有還沒存的變更（新圖，或位置／大小改過）
  function dirty() {
    if (!current || !draft) return false;
    if (draft.blob || draft.edited) return true;
    const s0 = saved(current);
    return !!s0 && (s0.x !== draft.x || s0.y !== draft.y || s0.w !== draft.w);
  }
  // 離開「換裝」頁（點側邊選單）前提醒
  document.addEventListener('click', e => {
    const nav = e.target.closest('.nav-item');
    if (!nav || nav.dataset.view === 'tryon' || !document.getElementById('tryonCanvas') || !dirty()) return;
    if (!confirm('換裝圖還沒儲存，確定離開？')) { e.stopImmediatePropagation(); e.preventDefault(); }
  }, true);
  window.addEventListener('beforeunload', e => { if (document.getElementById('tryonCanvas') && dirty()) e.preventDefault(); });

  // ---------- 畫面 ----------
  window.renderTryonEditor = async () => {
    setActiveNav('tryon');
    viewRoot().innerHTML = '<p class="muted">載入中…</p>';
    try { await fetchState(); } catch (e) {
      viewRoot().innerHTML = `<p class="err">讀取失敗：${esc(friendlyErr(e))}</p>`;
      return;
    }
    current = null; draft = null; eraser = null;
    render();
  };

  function render() {
    const done = products.filter(p => saved(p.id)).length;
    viewRoot().innerHTML = `
      <div class="view-head"><h2>換裝（穿搭實驗室）</h2></div>
      <div class="tryon-intro">
        <p>讓客人在「穿搭實驗室」看到衣服穿在人台上。已設定 <b>${done} / ${products.length}</b> 件；存檔後按「發布到網站」才會出現在前台。</p>
        <details><summary>怎麼做去背圖？</summary>
          <ol>
            <li>衣服穿在人台上，腳架固定、正面、光線均勻地拍一張。</li>
            <li>iPhone：在「照片」打開 → 長按衣服 → 「拷貝」或「分享」→ 儲存成圖片（會是透明背景 PNG）。電腦可用 remove.bg 之類的去背網站。</li>
            <li>只留衣服：人台的頸部、底座也要去掉。</li>
            <li>在這裡上傳 → 拖到虛擬人台上 → 用「寬度」調大小 → 儲存。</li>
          </ol>
        </details>
      </div>
      <div class="tryon-wrap">
        <div class="card tryon-list">${products.map(p => `
          <button type="button" class="tryon-pick${p.id === current ? ' is-active' : ''}" data-id="${esc(p.id)}">
            ${p.cover ? `<img src="${esc(p.cover)}" alt="" loading="lazy">` : '<span class="tryon-noimg"></span>'}
            <span><b>${esc(p.name_zh)}</b><br><span class="muted">${esc(SLOT_LABEL[S.slotOf(p.category)] || '')}${
              p.status === 'hidden' ? '・隱藏中' : ''}</span></span>
            ${saved(p.id) ? '<span class="badge badge-active">已設定</span>' : '<span class="badge badge-hidden">未設定</span>'}
          </button>`).join('')}
        </div>
        <div class="card tryon-editor">${current ? (eraser ? eraserHtml() : editorHtml()) : '<p class="muted">從左邊選一件商品開始。</p>'}</div>
      </div>`;
    viewRoot().querySelectorAll('.tryon-pick').forEach(b => b.onclick = () => select(b.dataset.id));
    // 縮圖壞掉 → 換成色塊（CSP 不允許 onerror 屬性，用監聽）
    viewRoot().querySelectorAll('.tryon-pick img').forEach(img => img.addEventListener('error', () => {
      const ph = document.createElement('span'); ph.className = 'tryon-noimg'; img.replaceWith(ph);
    }, { once: true }));
    if (current) { if (eraser) bindEraser(); else bindEditor(); }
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
          <label class="field"><span>寬度 <output id="tryonWOut">${Math.round(draft.w)}</output> / 600（人台肩寬約 250）</span>
            <input id="tryonW" type="range" min="40" max="900" step="1" value="${esc(draft.w)}"></label>
          <div class="tryon-nudge" aria-label="微調位置">
            <button type="button" class="btn btn-ghost btn-sm" data-nudge="0,-4" aria-label="上移">↑</button>
            <button type="button" class="btn btn-ghost btn-sm" data-nudge="-4,0" aria-label="左移">←</button>
            <button type="button" class="btn btn-ghost btn-sm" data-nudge="4,0" aria-label="右移">→</button>
            <button type="button" class="btn btn-ghost btn-sm" data-nudge="0,4" aria-label="下移">↓</button>
            <button type="button" class="btn btn-ghost btn-sm" id="tryonCenter">置中</button>
          </div>
          <p class="muted">在人台上直接拖曳衣服移動；點一下人台後可用方向鍵微調。</p>
          <button type="button" class="btn btn-ghost btn-sm" id="tryonEraseOpen">橡皮擦：擦掉領口／開襟內側${draft.edited ? '（已修改）' : ''}</button>
          ${draft.blob ? '' : (saved(current) ? `<button type="button" class="btn btn-ghost btn-sm" id="tryonRevert">還原到上次儲存的${draft.edited ? '版本' : '位置'}</button>` : '')}` : '<p class="muted">還沒有換裝圖，先上傳一張。</p>'}
          ${p.status === 'hidden' ? '<p class="muted">這件目前是「隱藏」：換裝圖要等商品上架、發布後才會出現在前台。</p>' : ''}
          <p id="tryonWarn" class="tryon-warn" role="alert"></p>
          <label class="tryon-check"><input type="checkbox" id="tryonOthers" ${showOthers ? 'checked' : ''}> 一起顯示其他已設定的單品（半透明）</label>
          <div class="tryon-body">預覽身形：${M.ORDER.map(k => `
            <button type="button" class="btn btn-sm ${k === previewBody ? 'btn-primary' : 'btn-ghost'}" data-body="${k}">${esc(M.SHAPES[k].zh)}</button>`).join('')}
          </div>
          <div class="form-actions">
            <button id="tryonSave" class="btn btn-primary" ${draft ? '' : 'disabled'}>儲存</button>
            ${saved(current) ? '<button id="tryonRemove" class="btn btn-danger btn-sm">移除換裝圖</button>' : ''}
          </div>
          <p id="tryonMsg" class="muted" role="status"></p>
          <p id="tryonErr" class="err" role="alert"></p>
        </div>
      </div>`;
  }

  function select(id) {
    if (dirty() && !confirm('這件的換裝圖還沒儲存，確定換別件？')) return;
    if (draft && draft.preview) URL.revokeObjectURL(draft.preview);
    eraser = null;
    current = id;
    draft = saved(id) ? { ...saved(id) } : null;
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
    const pool = products.map(p => ({ ...p, tryon: p.id === current ? null : saved(p.id) }));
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
      all.push({ url: draft.preview || draft.url, work: draft.work, rect: { x: 300 + (draft.x - 300) * k, y: draft.y, w: draft.w * k }, z: order, ghost: false });
    }
    all.sort((a, b) => a.z - b.z);
    const imgs = await Promise.all(all.map(l => (l.work ? l.work : loadImg(l.url))));
    if (!document.getElementById('tryonCanvas')) return;
    all.forEach((l, i) => {
      const img = imgs[i];
      const iw = img && (img.naturalWidth || img.width), ih = img && (img.naturalHeight || img.height);
      if (!iw) return;
      ctx.globalAlpha = l.ghost ? 0.45 : 1;
      ctx.drawImage(img, l.rect.x, l.rect.y, l.rect.w, l.rect.w * ih / iw);
      if (!l.ghost) {
        ctx.globalAlpha = 1;
        ctx.strokeStyle = 'rgba(122, 94, 149, .55)';
        ctx.setLineDash([8, 6]);
        ctx.lineWidth = 2;
        ctx.strokeRect(l.rect.x, l.rect.y, l.rect.w, l.rect.w * ih / iw);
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

    document.getElementById('tryonFile').onchange = async e => {
      const file = e.target.files[0];
      if (!file) return;
      errEl.textContent = '';
      if (file.size > 25 * 1024 * 1024) { errEl.textContent = '檔案太大（上限 25MB）'; return; }
      msg.textContent = '處理圖片中…';
      let prepared;
      try { prepared = await window.adminData.prepareCutout(file); } catch (err) {
        msg.textContent = ''; errEl.textContent = err.message || String(err); return;
      }
      if (draft && draft.preview) URL.revokeObjectURL(draft.preview);
      const d = DEFAULTS[S.slotOf(cur.category)] || DEFAULTS.top;
      const keep = draft && !draft.blob ? draft : null;  // 換圖時沿用原本的位置
      draft = { blob: prepared.blob, preview: URL.createObjectURL(prepared.blob), url: '',
        x: keep ? keep.x : 300 - d.w / 2, y: keep ? keep.y : d.y, w: keep ? keep.w : d.w };
      render();
      if (!prepared.transparent) document.getElementById('tryonWarn').textContent = '⚠ 這張好像沒有去背（背景不是透明的），前台會看到一整塊方形。建議先去背再上傳。';
    };
    document.getElementById('tryonOthers').onchange = e => { showOthers = e.target.checked; draw(); };
    viewRoot().querySelectorAll('[data-body]').forEach(b => b.onclick = () => { previewBody = b.dataset.body; render(); });
    const removeBtn = document.getElementById('tryonRemove');
    if (removeBtn) removeBtn.onclick = () => save(true);
    const revertBtn = document.getElementById('tryonRevert');
    if (revertBtn) revertBtn.onclick = () => { draft = { ...saved(current) }; render(); };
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
    document.getElementById('tryonEraseOpen').onclick = () => openEraser();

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

  // ---------- 橡皮擦：擦掉領口、開襟、兜帽、褲頭「開口內側」看得到的衣服背面 ----------
  // 前台把衣服當平面貼紙貼在人台前面；開口裡的背面布料不擦掉，會像前後兩片都疊在前面。
  async function openEraser() {
    const errEl = document.getElementById('tryonErr');
    if (!draft.work) {
      const img = await new Promise(res => {
        const im = new Image();
        im.crossOrigin = 'anonymous';  // Storage 的圖要能讀回像素
        im.onload = () => res(im);
        im.onerror = () => res(null);
        im.src = draft.preview || draft.url;
      });
      if (!img) { errEl.textContent = '圖片載入失敗，無法編輯'; return; }
      const c = document.createElement('canvas');
      c.width = img.naturalWidth; c.height = img.naturalHeight;
      c.getContext('2d').drawImage(img, 0, 0);
      try { c.getContext('2d').getImageData(0, 0, 1, 1); } catch { errEl.textContent = '這張圖無法編輯（跨網域限制），請重新上傳'; return; }
      const o = document.createElement('canvas');
      o.width = c.width; o.height = c.height;
      o.getContext('2d').drawImage(img, 0, 0);
      draft.work = c; draft.orig = o;
    }
    const g = draft.work.getContext('2d');
    eraser = { startData: g.getImageData(0, 0, draft.work.width, draft.work.height), startEdited: !!draft.edited, undo: [], changed: false };
    render();
  }

  function eraserHtml() {
    const p = products.find(x => x.id === current);
    const toggle = (attr, k, cur, label) =>
      `<button type="button" class="btn btn-sm ${cur === k ? 'btn-primary' : 'btn-ghost'}" data-${attr}="${k}" aria-pressed="${cur === k}">${label}</button>`;
    return `
      <h3>${esc(p.name_zh)}・橡皮擦</h3>
      <p class="muted">把<b>領口、開襟、兜帽、門襟、褲頭「裡面」</b>看得到的衣服背面擦掉，讓人台透出來；衣服本體和邊緣不要擦到。
        擦過頭用「還原筆」塗回來。背景切「深色」最容易看出白邊和沒擦乾淨的地方。</p>
      <div class="tryon-erase-tools">
        <div class="tryon-body">${toggle('tool', 'erase', eraseTool, '橡皮擦')}${toggle('tool', 'restore', eraseTool, '還原筆')}</div>
        <label class="field tryon-erase-size"><span>筆刷 <output id="eraseSizeOut">${eraseSize}</output>（[ ] 鍵調整）</span>
          <input id="eraseSize" type="range" min="4" max="120" step="1" value="${eraseSize}"></label>
        <div class="tryon-body">
          <button type="button" class="btn btn-ghost btn-sm" id="eraseUndo" ${eraser.undo.length ? '' : 'disabled'}>復原</button>
          <button type="button" class="btn btn-ghost btn-sm" id="eraseDefringe" title="邊緣往內縮 1px，去掉去背留下的白邊">去白邊</button>
        </div>
        <div class="tryon-body">背景：${toggle('bg', 'checker', eraseBg, '格子')}${toggle('bg', 'form', eraseBg, '人台色')}${toggle('bg', 'dark', eraseBg, '深色')}</div>
      </div>
      <div class="tryon-erase-stage bg-${eraseBg}"><canvas id="tryonErase" aria-label="去背圖，用滑鼠或手指塗抹擦除"></canvas></div>
      <div class="form-actions">
        <button type="button" class="btn btn-primary" id="eraseDone">完成</button>
        <button type="button" class="btn btn-ghost" id="eraseCancel">取消</button>
      </div>
      <p class="muted">完成後回到人台預覽確認，再按「儲存」才會上傳。</p>`;
  }

  function bindEraser() {
    const canvas = document.getElementById('tryonErase');
    const work = draft.work, orig = draft.orig;
    canvas.width = work.width; canvas.height = work.height;
    const ctx = canvas.getContext('2d');
    const wctx = work.getContext('2d');
    let hover = null, last = null;

    const paint = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(work, 0, 0);
      if (!hover) return;
      ctx.beginPath();
      ctx.arc(hover.x, hover.y, hover.r, 0, Math.PI * 2);
      ctx.lineWidth = Math.max(1.5, canvas.width / 500);
      ctx.strokeStyle = 'rgba(255, 255, 255, .9)';
      ctx.stroke();
      ctx.setLineDash([5, 5]);
      ctx.strokeStyle = 'rgba(0, 0, 0, .8)';
      ctx.stroke();
      ctx.setLineDash([]);
    };
    // 螢幕座標 → 圖片像素；筆刷大小以「螢幕上看到的」為準
    const toImg = e => {
      const b = canvas.getBoundingClientRect(), k = canvas.width / b.width;
      return { x: (e.clientX - b.left) * k, y: (e.clientY - b.top) * k, r: eraseSize / 2 * k };
    };
    const dab = (x, y, r) => {
      wctx.save();
      wctx.beginPath();
      wctx.arc(x, y, r, 0, Math.PI * 2);
      if (eraseTool === 'erase') {
        wctx.globalCompositeOperation = 'destination-out';
        wctx.fill();
      } else {
        wctx.clip();
        wctx.clearRect(x - r, y - r, r * 2, r * 2);
        wctx.drawImage(orig, 0, 0);
      }
      wctx.restore();
    };
    const undoBtn = document.getElementById('eraseUndo');
    const pushUndo = () => {
      eraser.undo.push(wctx.getImageData(0, 0, work.width, work.height));
      if (eraser.undo.length > 15) eraser.undo.shift();
      undoBtn.disabled = false;
    };
    const undo = () => {
      const d = eraser.undo.pop();
      if (!d) return;
      wctx.putImageData(d, 0, 0);
      undoBtn.disabled = !eraser.undo.length;
      paint();
    };

    canvas.onpointerdown = e => {
      e.preventDefault();
      canvas.setPointerCapture(e.pointerId);
      pushUndo();
      const p = toImg(e);
      dab(p.x, p.y, p.r);
      last = hover = p;
      eraser.changed = true;
      paint();
    };
    canvas.onpointermove = e => {
      const p = toImg(e);
      hover = p;
      if (last) {
        // 兩點之間補圓點，快速拖曳也不會斷
        const dist = Math.hypot(p.x - last.x, p.y - last.y), step = Math.max(1, p.r / 3);
        for (let t = step; t < dist; t += step) dab(last.x + (p.x - last.x) * t / dist, last.y + (p.y - last.y) * t / dist, p.r);
        dab(p.x, p.y, p.r);
        last = p;
      }
      paint();
    };
    canvas.onpointerup = canvas.onpointercancel = () => { last = null; };
    canvas.onpointerleave = () => { if (!last) { hover = null; paint(); } };

    undoBtn.onclick = undo;
    // 去白邊：透明度取 3×3 最小值（邊緣內縮 1px）
    document.getElementById('eraseDefringe').onclick = () => {
      pushUndo();
      const w = work.width, h = work.height;
      const d = wctx.getImageData(0, 0, w, h), a = d.data;
      const src = new Uint8ClampedArray(w * h);
      for (let i = 0; i < w * h; i++) src[i] = a[i * 4 + 3];
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          let m = src[y * w + x];
          if (!m) continue;
          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              const xx = x + dx, yy = y + dy;
              const v = xx < 0 || yy < 0 || xx >= w || yy >= h ? 0 : src[yy * w + xx];
              if (v < m) m = v;
            }
          }
          a[(y * w + x) * 4 + 3] = m;
        }
      }
      wctx.putImageData(d, 0, 0);
      eraser.changed = true;
      paint();
    };

    const syncToggles = () => {
      viewRoot().querySelectorAll('[data-tool], [data-bg]').forEach(b => {
        const on = b.dataset.tool ? b.dataset.tool === eraseTool : b.dataset.bg === eraseBg;
        b.className = `btn btn-sm ${on ? 'btn-primary' : 'btn-ghost'}`;
        b.setAttribute('aria-pressed', String(on));
      });
    };
    viewRoot().querySelectorAll('[data-tool]').forEach(b => b.onclick = () => { eraseTool = b.dataset.tool; syncToggles(); });
    viewRoot().querySelectorAll('[data-bg]').forEach(b => b.onclick = () => {
      eraseBg = b.dataset.bg;
      canvas.parentElement.className = `tryon-erase-stage bg-${eraseBg}`;
      syncToggles();
    });
    const sizeIn = document.getElementById('eraseSize');
    const setSize = v => {
      eraseSize = Math.max(4, Math.min(120, v));
      sizeIn.value = eraseSize;
      document.getElementById('eraseSizeOut').textContent = eraseSize;
      if (hover) { hover.r = eraseSize / 2 * canvas.width / canvas.getBoundingClientRect().width; paint(); }
    };
    sizeIn.oninput = () => setSize(Number(sizeIn.value));

    document.getElementById('eraseDone').onclick = () => {
      if (eraser.changed) draft.edited = true;
      eraser = null;
      render();
    };
    document.getElementById('eraseCancel').onclick = () => {
      wctx.putImageData(eraser.startData, 0, 0);
      draft.edited = eraser.startEdited;
      eraser = null;
      render();
    };
    eraser.onKey = e => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); }
      else if (e.key === '[') setSize(eraseSize - 4);
      else if (e.key === ']') setSize(eraseSize + 4);
    };
    paint();
  }
  document.addEventListener('keydown', e => {
    if (eraser && eraser.onKey && document.getElementById('tryonErase')
      && !/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) eraser.onKey(e);
  });

  async function save(remove) {
    const btn = document.getElementById('tryonSave');
    const msg = document.getElementById('tryonMsg');
    const errEl = document.getElementById('tryonErr');
    errEl.textContent = ''; msg.textContent = '';
    if (remove && !confirm('確定移除這件的換裝圖？前台會改成只顯示實拍小圖。')) return;
    btn.disabled = true;
    try {
      if (!remove && !/^[A-Za-z0-9_-]{1,64}$/.test(current)) throw new Error('這件商品的代號含特殊字元，無法設定換裝圖（請到「商品」改成英數代號）');
      if (!remove && draft.edited && draft.work) {
        msg.textContent = '處理圖片中…';
        draft.blob = await window.adminData.encodeCutout(draft.work);
        if (draft.preview) URL.revokeObjectURL(draft.preview);
        draft.preview = URL.createObjectURL(draft.blob);
      }
      if (!remove && draft.blob) {
        msg.textContent = '上傳中…';
        draft.url = await window.adminData.uploadCutout(draft.blob, `tryon/${current}-${Date.now()}`);
        URL.revokeObjectURL(draft.preview);
        delete draft.blob; delete draft.preview; delete draft.work; delete draft.orig; delete draft.edited;
      }
      // 存檔前重讀一次，避免蓋掉別的分頁剛存的設定
      const { data: st, error } = await window.sb.from('settings').select('value').eq('key', 'tryon').maybeSingle();
      if (error) throw error;
      const latest = S.parseTryon(st ? st.value : '{}', safeUrl);
      if (remove) delete latest[current];
      else latest[current] = { url: draft.url, x: Math.round(draft.x * 10) / 10, y: Math.round(draft.y * 10) / 10, w: Math.round(draft.w * 10) / 10 };
      const clean = S.parseTryon(latest, safeUrl);
      if (!remove && !has(clean, current)) throw new Error(/^[A-Za-z0-9_-]{1,64}$/.test(current)
        ? '位置或大小超出範圍，請拖回人台附近再存'
        : '這件商品的代號含特殊字元，無法設定換裝圖（請到「商品」改成英數代號）');
      await window.adminData.saveSettings([{ key: 'tryon', value: JSON.stringify(clean) }]);
      tryon = clean;
      draft = saved(current) ? { ...saved(current) } : null;
      render();
      document.getElementById('tryonMsg').textContent = remove ? '✓ 已移除，記得按「發布到網站」' : '✓ 已儲存，記得按「發布到網站」';
    } catch (e) {
      errEl.textContent = '儲存失敗：' + friendlyErr(e);
      btn.disabled = false;
      msg.textContent = '';
    }
  }
})();
