/* =============================================
   OneiRoaM — 穿搭實驗室（styling.html）
   商品清單來自 data/styling.json（build-products.mjs 產生）；邏輯在 styling-core.js
   ============================================= */

document.addEventListener('DOMContentLoaded', () => {

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* ------------------------------------------
     LOADING SCREEN／HEADER／MENU（同 member.js）
     ------------------------------------------ */
  const loader = document.getElementById('loader');
  function hideLoader() {
    loader.classList.add('hidden');
    document.body.style.overflow = '';
  }
  document.body.style.overflow = 'hidden';
  const loaderTimer = setTimeout(hideLoader, 1400);
  window.addEventListener('load', () => {
    clearTimeout(loaderTimer);
    setTimeout(hideLoader, 600);
  });

  const header = document.getElementById('header');
  window.addEventListener('scroll', () => {
    header.classList.toggle('scrolled', window.scrollY > 50);
  }, { passive: true });

  const hamburger = document.getElementById('hamburger');
  const mobileOverlay = document.getElementById('mobileOverlay');
  function openMenu() {
    mobileOverlay.classList.add('open');
    hamburger.classList.add('open');
    document.body.style.overflow = 'hidden';
  }
  function closeMenu() {
    mobileOverlay.classList.remove('open');
    hamburger.classList.remove('open');
    document.body.style.overflow = '';
  }
  hamburger.addEventListener('click', () => {
    mobileOverlay.classList.contains('open') ? closeMenu() : openMenu();
  });
  mobileOverlay.querySelectorAll('.mobile-nav a').forEach(l => l.addEventListener('click', closeMenu));

  function updateCartBadge() {
    const badge = document.getElementById('cartBadge');
    if (!badge) return;
    const n = Cart.count();
    badge.textContent = n;
    badge.style.display = n > 0 ? '' : 'none';
  }
  updateCartBadge();

  let currentLang = 'zh';
  try { if (localStorage.getItem('oneiRoamLang') === 'en') currentLang = 'en'; } catch { /* 無痕模式 */ }
  const t = (zh, en) => (currentLang === 'zh' ? zh : en);
  function applyLang(lang) {
    currentLang = lang;
    document.documentElement.lang = lang === 'zh' ? 'zh-TW' : 'en';
    document.body.setAttribute('data-lang', lang);
    document.querySelectorAll('[data-zh]').forEach(el => {
      const v = lang === 'zh' ? el.dataset.zh : el.dataset.en;
      if (v !== undefined) el.textContent = v;
    });
    document.querySelectorAll('[data-aria-zh]').forEach(el =>
      el.setAttribute('aria-label', lang === 'zh' ? el.dataset.ariaZh : el.dataset.ariaEn));
    document.querySelectorAll('.l-zh').forEach(el => el.classList.toggle('active', lang === 'zh'));
    document.querySelectorAll('.l-en').forEach(el => el.classList.toggle('active', lang === 'en'));
    try { localStorage.setItem('oneiRoamLang', lang); } catch { /* 無痕模式 */ }
  }
  function toggleLang() {
    applyLang(currentLang === 'zh' ? 'en' : 'zh');
    renderSlots();
    drawCard();
    if (dialog.open) renderDialog();
  }
  document.getElementById('langToggle').addEventListener('click', toggleLang);
  const mobileToggle = document.getElementById('langToggleMobile');
  if (mobileToggle) mobileToggle.addEventListener('click', toggleLang);
  applyLang(currentLang);

  /* ------------------------------------------
     狀態
     ------------------------------------------ */
  const S = window.StylingCore, M = window.MannequinShapes;
  const STORAGE_PREFIX = 'https://ywzsjhaqgidgxnjmyyeg.supabase.co/storage/v1/object/public/product-images/';
  const SAFE_MEDIA = /^\/media\/[A-Za-z0-9_-][A-Za-z0-9._-]*(\/[A-Za-z0-9_-][A-Za-z0-9._-]*)*$/;
  let products = [];
  let look = {};
  const photoIdx = Object.create(null);  // 商品 id → 卡片上用第幾張照片
  let body = 'standard';
  try { const b = localStorage.getItem('oneiRoamBody'); if (Object.hasOwn(M.SHAPES, b)) body = b; } catch { /* 無痕模式 */ }

  const name = p => (currentLang === 'en' && p.name_en) || p.name_zh || p.id;
  const fmt = n => `NT$ ${Number(n || 0).toLocaleString('en-US')}`;
  const shownPrice = p => p.full_price || p.price;  // 有訂金制就顯示全額
  const photoOf = p => (p.images && p.images.length ? p.images[(photoIdx[p.id] || 0) % p.images.length] : '');
  const msgEl = document.getElementById('lookMsg');
  const say = text => { msgEl.textContent = text; };

  // 提示（可帶一個動作按鈕，例如「復原」「去結帳」）
  const toastEl = document.getElementById('lookToast');
  let toastTimer = 0;
  let lastUndo = null;  // Ctrl/Cmd+Z 用
  function toast(text, action) {
    clearTimeout(toastTimer);
    toastEl.textContent = '';
    const span = document.createElement('span');
    span.className = 'look-toast-text';
    span.textContent = text;
    toastEl.appendChild(span);
    lastUndo = action && action.run ? action.run : null;
    if (action) {
      const el = document.createElement(action.href ? 'a' : 'button');
      el.className = 'look-toast-action';
      el.textContent = action.label;
      if (action.href) el.href = action.href;
      else { el.type = 'button'; el.addEventListener('click', () => { hideToast(); action.run(); }); }
      toastEl.appendChild(el);
    }
    toastEl.classList.add('show');
    toastEl.dataset.ms = action ? 10000 : 3500;
    toastTimer = setTimeout(hideToast, Number(toastEl.dataset.ms));
  }
  function hideToast() { toastEl.classList.remove('show'); lastUndo = null; }
  // 滑鼠移上去或鍵盤聚焦時不要自動消失
  const holdToast = () => clearTimeout(toastTimer);
  const releaseToast = () => { if (toastEl.classList.contains('show')) toastTimer = setTimeout(hideToast, 4000); };
  toastEl.addEventListener('mouseenter', holdToast);
  toastEl.addEventListener('focusin', holdToast);
  toastEl.addEventListener('mouseleave', releaseToast);
  toastEl.addEventListener('focusout', releaseToast);
  document.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && lastUndo
      && !/^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement.tagName)) {
      e.preventDefault();
      const run = lastUndo; hideToast(); run();
    }
  });

  function syncUrl() {
    const v = S.serializeLook(look);
    const q = new URLSearchParams();
    if (v) q.set('look', v);
    if (body !== 'standard') q.set('body', body);
    const qs = q.toString();
    try { history.replaceState(null, '', qs ? `${location.pathname}?${qs}` : location.pathname); } catch { /* 預覽環境 */ }
  }

  function setLook(next, { notify = true } = {}) {
    const prev = look;
    look = next;
    syncUrl();
    renderSlots();
    drawCard();
    say('');
    if (!notify) return;
    // 洋裝 ⇄ 上衣／下著 互斥：被換掉的要講，並可以復原
    const added = S.SLOTS.find(s => next[s.key] && next[s.key] !== prev[s.key]);
    const removed = S.SLOTS.filter(s => prev[s.key] && !next[s.key] && (!added || s.key !== added.key));
    if (added && removed.length) {
      toast(t(`已換掉：${removed.map(s => s.zh).join('、')}`, `Replaced: ${removed.map(s => s.en).join(', ')}`),
        { label: t('復原', 'Undo'), run: () => setLook(prev, { notify: false }) });
      return;
    }
    if (added) {
      const p = products.find(x => x.id === next[added.key]);
      if (p && !p.tryon) toast(t('這件還沒有試穿圖，存圖時會用實拍照', 'No try-on image yet — the saved card uses its photo'));
    }
  }

  /* ------------------------------------------
     格子
     ------------------------------------------ */
  const slotsEl = document.getElementById('slots');
  function renderSlots() {
    if (!products.length) return;
    const groups = S.SLOTS.map(slot => ({
      slot,
      // 有試穿圖的排前面
      items: products.filter(p => S.slotOf(p.category) === slot.key).sort((a, b) => (b.tryon ? 1 : 0) - (a.tryon ? 1 : 0)),
    }));
    const empty = groups.filter(g => !g.items.length);
    const dressOn = !!look.dress;
    slotsEl.innerHTML = groups.filter(g => g.items.length).map(({ slot, items }) => {
      const dim = dressOn && (slot.key === 'top' || slot.key === 'bottom');
      const note = slot.key === 'dress' ? t('選洋裝會換掉上衣、下著', 'Replaces top & bottom')
        : dim ? t('穿洋裝時不用選', 'Not needed with a dress') : '';
      return `<section class="slot${dim ? ' is-dim' : ''}" aria-labelledby="slot-${slot.key}">
        <div class="slot-head"><h3 id="slot-${slot.key}">${esc(t(slot.zh, slot.en))}</h3>${note ? `<span class="slot-note">${esc(note)}</span>` : ''}</div>
        <div class="slot-row">${items.map(p => `
          <button type="button" class="slot-item${p.status === 'sold_out' ? ' is-sold' : ''}" data-pick="${esc(p.id)}"
            aria-pressed="${look[slot.key] === p.id}">
            ${p.images && p.images[0] ? `<img src="${esc(p.images[0])}" alt="" loading="lazy">` : '<span class="slot-noimg"></span>'}
            ${p.tryon ? `<em class="slot-tryon">${esc(t('試穿', 'Try on'))}</em>` : ''}
            <span class="slot-check" aria-hidden="true">✓</span>
            <span class="slot-name">${esc(name(p))}</span>
            <span class="slot-price">${esc(fmt(shownPrice(p)))}${p.status === 'sold_out' ? ` · ${esc(t('售罄', 'Sold out'))}` : ''}</span>
          </button>`).join('')}</div>
      </section>`;
    }).join('') + (empty.length ? `<p class="slot-soon">${esc(empty.map(g => t(g.slot.zh, g.slot.en)).join(t('・', ' · ')))} — ${esc(t('即將推出', 'coming soon'))}</p>` : '');
    slotsEl.removeAttribute('aria-busy');
    slotsEl.querySelectorAll('[data-pick]').forEach(b => b.addEventListener('click', () => {
      const id = b.dataset.pick;
      setLook(S.pick(look, products, id));
      // 重畫格子後把焦點放回同一件（鍵盤／螢幕閱讀器使用者才不會跳回頁首）
      const again = slotsEl.querySelector(`[data-pick="${CSS.escape(id)}"]`);
      if (again) again.focus({ preventScroll: true });
    }));
  }

  /* ------------------------------------------
     穿搭卡（canvas；預覽與存圖同一張）
     ------------------------------------------ */
  const canvas = document.getElementById('lookCanvas');
  const ctx = canvas.getContext('2d');
  const stageCanvas = document.getElementById('stageCanvas');
  const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
  const imgCache = new Map();
  function loadImg(url) {
    if (!imgCache.has(url)) {
      imgCache.set(url, new Promise(resolve => {
        const img = new Image();
        img.crossOrigin = 'anonymous';  // 沒鏡像到 media/ 的 Supabase 圖也要能存圖（Storage 有回 CORS）
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = url;
      }));
    }
    return imgCache.get(url);
  }

  function fitText(text, maxW) {
    if (ctx.measureText(text).width <= maxW) return text;
    let s = text;
    while (s.length > 1 && ctx.measureText(s + '…').width > maxW) s = s.slice(0, -1);
    return s + '…';
  }

  const SERIF = "'Cormorant Garamond', 'Noto Serif TC', Georgia, serif";
  const SERIF_TC = "'Noto Serif TC', 'Cormorant Garamond', Georgia, serif";
  const SANS = "'Noto Sans TC', -apple-system, sans-serif";
  const STAGE_BG = '#EEE6DE';  // 拱形背板：比人台淺、比卡片深，白蕾絲兩邊都有對比
  let drawToken = 0;
  let cachedBlob = null;
  let thumbRects = [];  // 卡片上每張小圖的位置（點擊換照片用）
  let failed = false;

  async function drawCard() {
    const token = ++drawToken;
    cachedBlob = null;
    const items = S.lookItems(look, products);
    const shape = M.SHAPES[body];
    const layers = S.tryonLayers(look, products, shape.widthScale);
    const stage = S.stageLayout(items.length);
    const [thumbImgs, layerImgs] = await Promise.all([
      Promise.all(items.map(p => (photoOf(p) ? loadImg(photoOf(p)) : null))),
      Promise.all(layers.map(l => loadImg(l.url))),
    ]);
    try { await document.fonts.ready; } catch { /* 舊瀏覽器 */ }
    if (token !== drawToken) return;  // 已有更新的繪製

    const { w, h, pad } = S.CARD;
    const dark = css('--text-dark') || '#2A2220', mid = css('--text-mid') || '#6B5C58', light = css('--text-light') || '#9E8F8A';
    ctx.fillStyle = css('--ivory-warm') || '#F6F1EC';
    ctx.fillRect(0, 0, w, h);

    // 頁首：品牌字（同網站 logo 的寬字距）
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = dark;
    ctx.font = `400 52px ${SERIF}`;
    ctx.textAlign = 'left';
    if ('letterSpacing' in ctx) ctx.letterSpacing = '8px';
    ctx.fillText('OneiRoaM', pad, 104);
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
    ctx.font = `400 24px ${SERIF_TC}`;
    ctx.fillStyle = mid;
    ctx.textAlign = 'right';
    ctx.fillText(t('夢游 ・ 穿搭實驗室', 'Styling Lab'), w - pad, 100);

    // 舞台：拱形背板
    const a = stage.arch, r = a.w / 2;
    ctx.fillStyle = STAGE_BG;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y + r);
    ctx.arc(a.x + r, a.y + r, r, Math.PI, 0);
    ctx.lineTo(a.x + a.w, a.y + a.h);
    ctx.lineTo(a.x, a.y + a.h);
    ctx.closePath();
    ctx.fill();

    // 人台＋換裝圖層（加一點陰影：蕾絲才會浮在人台上，也能蓋掉去背毛邊）
    const mq = stage.mannequin;
    M.draw(ctx, body, mq.x, mq.y, mq.scale);
    layers.forEach((l, i) => {
      const img = layerImgs[i];
      if (!img || !img.naturalWidth) return;
      const lw = l.rect.w * mq.scale, lh = lw * img.naturalHeight / img.naturalWidth;
      ctx.save();
      ctx.shadowColor = 'rgba(42, 34, 32, 0.22)';
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 3;
      ctx.drawImage(img, mq.x + l.rect.x * mq.scale, mq.y + l.rect.y * mq.scale, lw, lh);
      ctx.restore();
    });

    // 只有實拍照、沒有任何換裝圖：人台下方說明一下，不然看起來像沒做完
    if (items.length && !layers.length) {
      ctx.fillStyle = light;
      ctx.textAlign = 'center';
      ctx.font = `300 20px ${SERIF_TC}`;
      ctx.fillText(t('這套還沒有試穿圖・實拍照見右側', 'No try-on images yet · photos on the right'), a.x + a.w / 2, a.y + a.h - 28);
    }

    // 右側：實拍小圖＋品名＋價格
    thumbRects = stage.thumbs;
    if (failed) {
      ctx.fillStyle = mid;
      ctx.textAlign = 'center';
      ctx.font = `300 30px ${SERIF_TC}`;
      const cx = a.x + a.w + (w - pad - a.x - a.w) / 2;
      ctx.fillText(t('商品載入失敗', 'Could not load'), cx, a.y + a.h / 2);
    } else if (!items.length) {
      ctx.fillStyle = mid;
      ctx.textAlign = 'center';
      const cx = a.x + a.w + (w - pad - a.x - a.w) / 2, cy = a.y + a.h / 2;
      ctx.font = `300 30px ${SERIF_TC}`;
      ctx.fillText(t('挑一件衣服', 'Pick a piece'), cx, cy - 26);
      ctx.fillText(t('開始搭配吧', 'to start styling'), cx, cy + 18);
      ctx.font = `400 20px ${SANS}`;
      ctx.fillStyle = light;
      ctx.fillText(t('標「試穿」的會穿上人台', '“Try on” pieces dress the form'), cx, cy + 70);
    }
    items.forEach((p, i) => {
      const rr = stage.thumbs[i], img = thumbImgs[i];
      ctx.save();
      ctx.shadowColor = 'rgba(42, 34, 32, 0.10)';
      ctx.shadowBlur = 24;
      ctx.shadowOffsetY = 8;
      ctx.fillStyle = css('--white') || '#FFFFFF';
      ctx.fillRect(rr.x, rr.y, rr.w, rr.h);
      ctx.restore();
      const inset = 10, iw = rr.w - inset * 2, ih = rr.h - inset * 2;
      ctx.save();
      ctx.beginPath();
      ctx.rect(rr.x + inset, rr.y + inset, iw, ih);
      ctx.clip();
      if (img) {
        const c = S.coverRect(img.naturalWidth, img.naturalHeight, iw, ih);
        ctx.drawImage(img, c.sx, c.sy, c.sw, c.sh, rr.x + inset, rr.y + inset, iw, ih);
      } else {
        ctx.fillStyle = css('--blush') || '#F2E8EC';
        ctx.fillRect(rr.x, rr.y, rr.w, rr.h);
      }
      ctx.restore();
      ctx.textAlign = 'center';
      const cx = rr.capX + rr.capW / 2;
      ctx.fillStyle = dark;
      ctx.font = `400 28px ${SERIF_TC}`;
      ctx.fillText(fitText(name(p), rr.capW), cx, rr.capY + 36);
      ctx.fillStyle = mid;
      ctx.font = `400 22px ${SANS}`;
      ctx.fillText(fmt(shownPrice(p)), cx, rr.capY + 68);
    });

    // 底部：合計（次要）＋ IG 帳號（IG 貼文裡網址點不了，帳號比較會被標記）
    ctx.font = `400 26px ${SANS}`;
    ctx.textAlign = 'left';
    ctx.fillStyle = mid;
    if (items.length) {
      const total = items.reduce((n, p) => n + Number(shownPrice(p) || 0), 0);
      ctx.fillText(`${t('合計', 'Total')} ${fmt(total)}`, pad, h - 40);
    }
    ctx.textAlign = 'right';
    ctx.fillStyle = mid;
    ctx.font = `400 24px ${SERIF}`;
    ctx.fillText('@oneiroam', w - pad, h - 40);

    // 手機預覽只顯示舞台區（從整張卡裁下來）
    const sctx = stageCanvas.getContext('2d');
    sctx.clearRect(0, 0, stageCanvas.width, stageCanvas.height);
    sctx.fillStyle = css('--ivory-warm') || '#F6F1EC';
    sctx.fillRect(0, 0, stageCanvas.width, stageCanvas.height);
    sctx.drawImage(canvas, a.x - 10, a.y - 10, a.w + 20, a.h + 20, 0, 0, stageCanvas.width, stageCanvas.height);

    // 手機預覽沒有右欄：已選單品用小圖列在人台旁（沒試穿圖的也看得到）
    const chips = document.getElementById('stageChips');
    chips.innerHTML = items.map(p => `<li${p.tryon ? '' : ' class="no-tryon"'}>${photoOf(p)
      ? `<img src="${esc(photoOf(p))}" alt="">` : '<span></span>'}</li>`).join('');

    // 先把 PNG 做好：iOS 的分享要在點擊當下同步呼叫，不能等圖片／字型載入
    canvas.toBlob(b => { if (token === drawToken) cachedBlob = b; }, 'image/png');
    announceLook(items);
    // 空的搭配不用存圖／分享／加購物車
    ['saveLook', 'shareLook', 'addLook'].forEach(id => { document.getElementById(id).disabled = !items.length; });
  }

  // 螢幕閱讀器：畫布看不到，用文字講目前的搭配
  const summaryEl = document.getElementById('lookSummary');
  function announceLook(items) {
    summaryEl.textContent = items.length
      ? t(`目前搭配：${items.map(name).join('、')}；合計 ${fmt(items.reduce((n, p) => n + Number(shownPrice(p) || 0), 0))}`,
        `Current look: ${items.map(name).join(', ')}; total ${fmt(items.reduce((n, p) => n + Number(shownPrice(p) || 0), 0))}`)
      : t('目前還沒有選衣服', 'No pieces selected yet');
  }

  // 點卡片上的小圖 → 換下一張照片（桌機）
  canvas.addEventListener('click', e => {
    const box = canvas.getBoundingClientRect();
    const x = (e.clientX - box.left) * (S.CARD.w / box.width);
    const y = (e.clientY - box.top) * (S.CARD.h / box.height);
    const i = thumbRects.findIndex(r => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h);
    const p = S.lookItems(look, products)[i];
    if (!p || !p.images || p.images.length < 2) return;
    photoIdx[p.id] = ((photoIdx[p.id] || 0) + 1) % p.images.length;
    drawCard();
  });

  // 身形切換
  const bodyBtns = [...document.querySelectorAll('[data-body]')];
  function syncBodyBtns() {
    bodyBtns.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.body === body)));
  }
  bodyBtns.forEach(b => b.addEventListener('click', () => {
    body = b.dataset.body;
    try { localStorage.setItem('oneiRoamBody', body); } catch { /* 無痕模式 */ }
    syncBodyBtns();
    syncUrl();
    drawCard();
  }));

  /* ------------------------------------------
     存圖／分享／清空
     ------------------------------------------ */
  // IG／LINE／FB 內建瀏覽器：不能分享檔案、下載也沒反應 → 顯示圖片讓客人長按存
  const inApp = /Instagram|FBAN|FBAV|Line\//i.test(navigator.userAgent);
  const touch = matchMedia('(pointer: coarse)').matches;
  const imgOverlay = document.getElementById('lookImage');
  let overlayUrl = '';
  function showImageOverlay(blob) {
    if (overlayUrl) URL.revokeObjectURL(overlayUrl);
    overlayUrl = URL.createObjectURL(blob);
    imgOverlay.querySelector('img').src = overlayUrl;
    imgOverlay.showModal();
  }
  document.getElementById('lookImageClose').addEventListener('click', () => imgOverlay.close());

  document.getElementById('saveLook').addEventListener('click', () => {
    if (!S.lookItems(look, products).length) { toast(t('先挑幾件再存圖喔', 'Pick something first')); return; }
    if (!cachedBlob) { toast(t('圖片準備中，請再按一次', 'Preparing the image — tap again')); return; }
    const blob = cachedBlob;
    const file = new File([blob], 'oneiroam-look.png', { type: 'image/png' });
    // 不能在這之前 await：iOS 會判定不是使用者觸發
    if (!inApp && navigator.canShare && navigator.canShare({ files: [file] })) {
      navigator.share({ files: [file], title: 'OneiRoaM' }).catch(err => {
        if (err && err.name !== 'AbortError') showImageOverlay(blob);  // 客人自己取消就算了
      });
      return;
    }
    if (inApp || touch) { showImageOverlay(blob); return; }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'oneiroam-look.png';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    toast(t('✓ 已下載圖片', '✓ Image downloaded'));
  });

  document.getElementById('shareLook').addEventListener('click', () => {
    const url = location.href;
    if (touch && navigator.share) {
      navigator.share({ title: t('OneiRoaM 穿搭實驗室', 'OneiRoaM Styling Lab'), url }).catch(() => {});
      return;
    }
    (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject())
      .then(() => toast(t('✓ 已複製連結，貼給朋友就能看到這套', '✓ Link copied — friends will see this look')))
      .catch(() => say(url));
  });

  document.getElementById('clearLook').addEventListener('click', () => {
    if (!S.lookItems(look, products).length) return;
    const prev = look;
    setLook({}, { notify: false });
    toast(t('已清空', 'Cleared'), { label: t('復原', 'Undo'), run: () => setLook(prev, { notify: false }) });
  });

  /* ------------------------------------------
     整套加入購物車
     ------------------------------------------ */
  const dialog = document.getElementById('lookDialog');
  const linesEl = document.getElementById('lookLines');
  const totalsEl = document.getElementById('lookTotals');
  const dialogMsg = document.getElementById('lookDialogMsg');
  const addBtn = document.getElementById('addLook');
  let plan = null;
  let picks = [];  // 對話框裡每一行的狀態：{ on, size }

  const inCart = (id, size) => Cart.getItems().some(it => it.id === id && it.size === size);

  function renderDialog() {
    linesEl.innerHTML = plan.lines.map((l, i) => {
      const p = l.product, pk = picks[i];
      const dup = pk.size && inCart(p.id, pk.size);
      return `
      <div class="look-line${pk.on ? '' : ' is-off'}">
        <input type="checkbox" id="lookOn${i}" data-on="${i}"${pk.on ? ' checked' : ''} aria-label="${esc(t(`加入 ${name(p)}`, `Add ${name(p)}`))}">
        ${p.images && p.images[0] ? `<img src="${esc(p.images[0])}" alt="">` : '<span class="look-noimg"></span>'}
        <label class="look-name" for="lookOn${i}">${esc(name(p))}
          <span class="look-price">${p.full_price
            ? `<span>${esc(t(`全額 ${fmt(p.full_price)}`, `Full ${fmt(p.full_price)}`))}</span> ・ <span>${esc(t(`訂金 ${fmt(p.price)}`, `Deposit ${fmt(p.price)}`))}</span>`
            : esc(fmt(p.price))}</span>
          ${pk.size && /備註|請/.test(pk.size) ? `<span class="look-dup">${esc(t('結帳時請在備註填寫', 'Please note at checkout'))}：${esc(pk.size)}</span>` : ''}
          ${dup ? `<span class="look-dup">${esc(t('已在購物車', 'Already in cart'))}</span>` : ''}
        </label>
        <select data-size="${i}" aria-label="${esc(t(`${name(p)} 尺寸`, `${name(p)} size`))}"${pk.on ? '' : ' disabled'}>
          ${(p.sizes || []).length === 1 ? '' : `<option value="">${esc(t('選尺寸', 'Size'))}</option>`}
          ${(p.sizes || []).map(s => `<option value="${esc(s)}"${s === pk.size ? ' selected' : ''}>${esc(s)}</option>`).join('')}
        </select>
      </div>`;
    }).join('') + plan.skip.map(p => `
      <div class="look-line is-sold"><span class="look-name">${esc(name(p))}<span class="look-price">${esc(t('售罄，略過', 'Sold out, skipped'))}</span></span></div>`).join('');
    renderTotals();
    linesEl.querySelectorAll('[data-on]').forEach(el => el.addEventListener('change', () => {
      picks[el.dataset.on].on = el.checked; renderDialog();
      const again = linesEl.querySelector(`[data-on="${el.dataset.on}"]`); if (again) again.focus();
    }));
    linesEl.querySelectorAll('[data-size]').forEach(el => el.addEventListener('change', () => {
      picks[el.dataset.size].size = el.value; renderDialog();
      const again = linesEl.querySelector(`[data-size="${el.dataset.size}"]`); if (again) again.focus();
    }));
  }

  // 本次付款：有全額的商品先付訂金（同結帳頁「本次應付訂金」）；多件優惠、運費在結帳頁算
  function renderTotals() {
    const on = plan.lines.filter((l, i) => picks[i].on).map(l => l.product);
    if (!on.length) { totalsEl.innerHTML = `<p>${esc(t('沒有勾選任何單品', 'Nothing selected'))}</p>`; return; }
    const full = on.reduce((n, p) => n + Number(p.full_price || p.price), 0);
    const now = on.reduce((n, p) => n + Number(p.price), 0);
    const anyDeposit = on.some(p => p.full_price);
    totalsEl.innerHTML = `
      <p><span>${esc(t(`合計 ${on.length} 件`, `${on.length} item(s)`))}</span><b>${esc(fmt(full))}</b></p>
      ${anyDeposit ? `<p><span>${esc(t('本次先付訂金', 'Deposit due now'))}</span><b>${esc(fmt(now))}</b></p>` : ''}
      <p class="look-note">${esc(t('多件優惠與運費會在結帳頁計算', 'Multi-item discounts and shipping are calculated at checkout'))}${
        anyDeposit ? esc(t('，餘款依購物須知於出貨前付清', '; the balance is paid before shipping (see Shopping Guide)')) : ''}</p>`;
  }

  addBtn.addEventListener('click', () => {
    plan = S.cartPlan(look, products);
    if (!plan.lines.length) {
      toast(plan.skip.length ? t('這套的單品都售罄了', 'Everything in this look is sold out')
        : t('先挑幾件再加入喔', 'Pick something first'));
      return;
    }
    // 已經在購物車的（同尺寸）預設不勾，避免數量被加成 2
    picks = plan.lines.map(l => ({ on: !(l.size && inCart(l.product.id, l.size)), size: l.size }));
    dialogMsg.textContent = '';
    renderDialog();
    dialog.showModal();
    const first = linesEl.querySelector('select:not([disabled])') || document.getElementById('lookConfirm');
    if (first) first.focus();
  });
  dialog.addEventListener('close', () => addBtn.focus());
  dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });  // 點背景關閉

  document.getElementById('lookConfirm').addEventListener('click', () => {
    const chosen = plan.lines.map((l, i) => ({ ...l, ...picks[i] })).filter(l => l.on);
    if (!chosen.length) { dialogMsg.textContent = t('至少勾一件喔', 'Select at least one item'); return; }
    if (chosen.some(l => !l.size)) { dialogMsg.textContent = t('勾選的單品都要選尺寸喔', 'Please choose a size for each selected item'); return; }
    const fresh = chosen.filter(l => !inCart(l.product.id, l.size));
    fresh.forEach(l => {
      const p = l.product;
      Cart.addItem({
        id: p.id, name: name(p), price: Number(p.price) || 0, size: l.size, qty: 1,
        maxQty: Number(p.max_qty) || undefined, img: (p.images && p.images[0]) || '',
        fullPrice: Number(p.full_price) || undefined,
      });
    });
    updateCartBadge();
    const badge = document.getElementById('cartBadge');
    if (badge) { badge.classList.remove('pulse'); void badge.offsetWidth; badge.classList.add('pulse'); }
    dialog.close();
    const skipped = chosen.length - fresh.length;
    toast(fresh.length
      ? t(`✓ 已加入 ${fresh.length} 件${skipped ? `（${skipped} 件原本就在購物車）` : ''}`, `✓ Added ${fresh.length} item(s)${skipped ? ` (${skipped} already in cart)` : ''}`)
      : t('這些都已經在購物車了', 'These are already in your cart'),
    { label: t('去結帳 →', 'Checkout →'), href: 'order.html' });
  });

  /* ------------------------------------------
     載入商品
     ------------------------------------------ */
  function load() {
    failed = false;
    fetch('data/styling.json', { cache: 'no-cache' })
      .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(data => {
        products = Array.isArray(data) ? data.filter(p => p && typeof p.id === 'string' && p.status !== 'hidden') : [];
        // 換裝圖只收同站 /media/ 或我們 Storage 的網址（build 已過濾，這裡再守一次）
        const safe = u => SAFE_MEDIA.test(u) || (u.startsWith(STORAGE_PREFIX) && !u.includes('..') && !u.includes('%'));
        for (const p of products) {
          const ok = p.tryon ? S.parseTryon({ [p.id]: p.tryon }, safe) : null;
          p.tryon = ok && Object.hasOwn(ok, p.id) ? ok[p.id] : null;
        }
        if (!products.length) throw new Error('empty');
        const q = new URLSearchParams(location.search);
        if (Object.hasOwn(M.SHAPES, q.get('body') || '')) body = q.get('body');
        syncBodyBtns();
        const wanted = (q.get('look') || '').split(',').filter(Boolean);
        look = S.parseLook(q.get('look'), products);
        syncUrl();
        renderSlots();
        drawCard();
        if (wanted.length) {
          const missing = wanted.length - S.lookItems(look, products).length;
          toast(missing > 0
            ? t(`朋友分享的搭配（有 ${missing} 件已下架或被換掉）・可以直接修改`, `A shared look (${missing} piece(s) unavailable) — feel free to edit`)
            : t('朋友分享的搭配・可以直接修改', 'A shared look — feel free to edit'));
        }
      })
      .catch(() => {
        failed = true;
        slotsEl.removeAttribute('aria-busy');
        slotsEl.innerHTML = `<div class="slot-error"><p>${esc(t('商品載入失敗', 'Could not load products'))}</p>
          <button type="button" class="styling-btn" id="reloadSlots">${esc(t('重新載入', 'Retry'))}</button></div>`;
        document.getElementById('reloadSlots').addEventListener('click', () => {
          slotsEl.innerHTML = '<div class="slot-skeleton" aria-hidden="true"><span></span><span></span><span></span></div>';
          load();
        });
        drawCard();
      });
  }
  syncBodyBtns();
  load();
});
