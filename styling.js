/* =============================================
   OneiRoaM — 穿搭實驗室（styling.html）
   商品清單來自 data/styling.json（build-products.mjs 產生）；邏輯在 styling-core.js
   ============================================= */

document.addEventListener('DOMContentLoaded', () => {
  const S = window.StylingCore;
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

  let currentLang = localStorage.getItem('oneiRoamLang') || 'zh';
  const t = (zh, en) => (currentLang === 'zh' ? zh : en);
  function applyLang(lang) {
    currentLang = lang;
    document.documentElement.lang = lang === 'zh' ? 'zh-TW' : 'en';
    document.body.setAttribute('data-lang', lang);
    document.querySelectorAll('[data-zh]').forEach(el => {
      const v = lang === 'zh' ? el.dataset.zh : el.dataset.en;
      if (v !== undefined) el.textContent = v;
    });
    document.querySelectorAll('.l-zh').forEach(el => el.classList.toggle('active', lang === 'zh'));
    document.querySelectorAll('.l-en').forEach(el => el.classList.toggle('active', lang === 'en'));
    localStorage.setItem('oneiRoamLang', lang);
  }
  function toggleLang() {
    applyLang(currentLang === 'zh' ? 'en' : 'zh');
    renderSlots();
    drawCard();
  }
  document.getElementById('langToggle').addEventListener('click', toggleLang);
  const mobileToggle = document.getElementById('langToggleMobile');
  if (mobileToggle) mobileToggle.addEventListener('click', toggleLang);
  applyLang(currentLang);

  /* ------------------------------------------
     狀態
     ------------------------------------------ */
  let products = [];
  let look = {};
  const photoIdx = {};  // 商品 id → 卡片上用第幾張照片
  const M = window.MannequinShapes;
  let body = 'standard';
  try { const b = localStorage.getItem('oneiRoamBody'); if (M.SHAPES[b]) body = b; } catch { /* 無痕模式 */ }
  const name = p => (currentLang === 'en' && p.name_en) || p.name_zh || p.id;
  const shownPrice = p => p.full_price || p.price;  // 有訂金制就顯示全額
  const photoOf = p => (p.images && p.images.length ? p.images[(photoIdx[p.id] || 0) % p.images.length] : '');
  const msgEl = document.getElementById('lookMsg');
  const say = text => { msgEl.textContent = text; };

  function syncUrl() {
    const v = S.serializeLook(look);
    const url = v ? `${location.pathname}?look=${encodeURIComponent(v)}` : location.pathname;
    try { history.replaceState(null, '', url); } catch { /* 預覽環境可能不允許 */ }
  }

  function setLook(next) {
    look = next;
    syncUrl();
    renderSlots();
    drawCard();
    say('');
  }

  /* ------------------------------------------
     格子
     ------------------------------------------ */
  const slotsEl = document.getElementById('slots');
  function renderSlots() {
    if (!products.length) return;
    slotsEl.innerHTML = S.SLOTS.map(slot => {
      const items = products.filter(p => S.slotOf(p.category) === slot.key);
      const note = slot.key === 'dress' ? t('選了洋裝會清掉上衣、下著', 'Replaces top & bottom')
        : (slot.key === 'top' || slot.key === 'bottom') ? t('選了會清掉洋裝', 'Replaces dress') : '';
      return `<section class="slot">
        <div class="slot-head"><h3>${esc(t(slot.zh, slot.en))}</h3>${note ? `<span class="slot-note">${esc(note)}</span>` : ''}</div>
        ${items.length ? `<div class="slot-row">${items.map(p => `
          <button type="button" class="slot-item${p.status === 'sold_out' ? ' is-sold' : ''}" data-pick="${esc(p.id)}"
            aria-pressed="${look[slot.key] === p.id}">
            ${p.images && p.images[0] ? `<img src="${esc(p.images[0])}" alt="" loading="lazy">` : '<span class="slot-noimg"></span>'}
            ${p.tryon ? `<em class="slot-tryon">${esc(t('試穿', 'Try on'))}</em>` : ''}
            <span>${esc(name(p))}</span>
            <span class="slot-price">NT$ ${esc(Number(shownPrice(p)).toLocaleString('en-US'))}${
              p.status === 'sold_out' ? ` · ${esc(t('售罄', 'Sold out'))}` : ''}</span>
          </button>`).join('')}</div>`
        : `<p class="slot-empty">${esc(t('即將推出', 'Coming soon'))}</p>`}
      </section>`;
    }).join('');
    slotsEl.querySelectorAll('[data-pick]').forEach(b => b.addEventListener('click', () =>
      setLook(S.pick(look, products, b.dataset.pick))));
  }

  /* ------------------------------------------
     穿搭卡（canvas；預覽與存圖同一張）
     ------------------------------------------ */
  const canvas = document.getElementById('lookCanvas');
  const ctx = canvas.getContext('2d');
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

  const STORAGE_PREFIX = 'https://ywzsjhaqgidgxnjmyyeg.supabase.co/storage/v1/object/public/product-images/';
  const SERIF = "'Cormorant Garamond', 'Noto Serif TC', Georgia, serif";
  const SANS = "'Noto Sans TC', -apple-system, sans-serif";
  let drawToken = 0;
  let rects = [];  // 目前卡片上每件單品的位置（點擊換照片用）

  async function drawCard() {
    const token = ++drawToken;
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

    const { w, h, pad, photoY, photoH } = S.CARD;
    const dark = css('--text-dark') || '#2A2220', mid = css('--text-mid') || '#6B5C58';
    ctx.fillStyle = css('--ivory-warm') || '#F6F1EC';
    ctx.fillRect(0, 0, w, h);

    // 頁首
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = dark;
    ctx.font = `400 60px ${SERIF}`;
    ctx.textAlign = 'left';
    ctx.fillText('OneiRoaM', pad, 92);
    ctx.font = `300 28px ${SERIF}`;
    ctx.fillStyle = mid;
    ctx.textAlign = 'right';
    ctx.fillText(t('夢游 · 穿搭實驗室', 'Styling Lab'), w - pad, 90);

    // 舞台：柔光背景＋人台＋換裝圖層
    const mq = stage.mannequin;
    const glow = ctx.createRadialGradient(mq.x + 300 * mq.scale, photoY + photoH * 0.45, 40, mq.x + 300 * mq.scale, photoY + photoH * 0.45, photoH * 0.6);
    glow.addColorStop(0, css('--ivory') || '#FAFAF7');
    glow.addColorStop(1, 'rgba(250, 250, 247, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(pad, photoY, 680 - pad, photoH);
    M.draw(ctx, body, mq.x, mq.y, mq.scale, {
      fill: css('--ivory') || '#FAFAF7', shade: css('--blush-deep') || '#E0CDD5', edge: css('--dusty-rose') || '#C4A0A8',
      seam: css('--blush-deep') || '#E0CDD5',
    });
    layers.forEach((l, i) => {
      const img = layerImgs[i];
      if (!img || !img.naturalWidth) return;
      const lw = l.rect.w * mq.scale, lh = lw * img.naturalHeight / img.naturalWidth;
      ctx.drawImage(img, mq.x + l.rect.x * mq.scale, mq.y + l.rect.y * mq.scale, lw, lh);
    });

    // 右側：選中單品的實拍小圖
    rects = stage.thumbs;
    if (!items.length) {
      ctx.fillStyle = mid;
      ctx.textAlign = 'center';
      ctx.font = `300 34px ${SERIF}`;
      const cx = 680 + (w - pad - 680) / 2;
      ctx.fillText(t('挑一件衣服', 'Pick a piece'), cx, photoY + photoH / 2 - 10);
      ctx.fillText(t('開始搭配吧', 'to start styling'), cx, photoY + photoH / 2 + 34);
    }
    items.forEach((p, i) => {
      const r = stage.thumbs[i], img = thumbImgs[i];
      ctx.save();
      ctx.shadowColor = 'rgba(42, 34, 32, 0.12)';
      ctx.shadowBlur = 18;
      ctx.shadowOffsetY = 6;
      ctx.fillStyle = css('--white') || '#FFFFFF';
      ctx.fillRect(r.x, r.y, r.w, r.h);
      ctx.restore();
      const inset = 8;
      ctx.save();
      ctx.beginPath();
      ctx.rect(r.x + inset, r.y + inset, r.w - inset * 2, r.h - inset * 2);
      ctx.clip();
      if (img) {
        const c = S.coverRect(img.naturalWidth, img.naturalHeight, r.w - inset * 2, r.h - inset * 2);
        ctx.drawImage(img, c.sx, c.sy, c.sw, c.sh, r.x + inset, r.y + inset, r.w - inset * 2, r.h - inset * 2);
      } else {
        ctx.fillStyle = css('--blush') || '#F2E8EC';
        ctx.fillRect(r.x, r.y, r.w, r.h);
      }
      ctx.restore();
    });

    // 底部：單品清單（兩欄）＋合計＋網址
    ctx.textAlign = 'left';
    ctx.font = `400 25px ${SANS}`;
    const colW = (w - pad * 2 - 30) / 2, listY = photoY + photoH + 50;
    items.forEach((p, i) => {
      const x = pad + (i % 2) * (colW + 30), y = listY + Math.floor(i / 2) * 38;
      const price = `NT$ ${Number(shownPrice(p)).toLocaleString('en-US')}`;
      ctx.fillStyle = mid;
      ctx.textAlign = 'right';
      ctx.fillText(price, x + colW, y);
      const pw = ctx.measureText(price).width;
      ctx.fillStyle = dark;
      ctx.textAlign = 'left';
      ctx.fillText(fitText(name(p), colW - pw - 16), x, y);
    });
    ctx.fillStyle = dark;
    ctx.font = `400 30px ${SERIF}`;
    ctx.textAlign = 'left';
    if (items.length) {
      const total = items.reduce((n, p) => n + Number(shownPrice(p) || 0), 0);
      ctx.fillText(`${t('合計', 'Total')} NT$ ${total.toLocaleString('en-US')}`, pad, h - 36);
    }
    ctx.textAlign = 'right';
    ctx.fillStyle = mid;
    ctx.fillText('oneiroam.com', w - pad, h - 36);
  }

  // 身形切換
  const bodyBtns = [...document.querySelectorAll('[data-body]')];
  function syncBodyBtns() {
    bodyBtns.forEach(b => b.setAttribute('aria-checked', String(b.dataset.body === body)));
  }
  bodyBtns.forEach(b => b.addEventListener('click', () => {
    body = b.dataset.body;
    try { localStorage.setItem('oneiRoamBody', body); } catch { /* 無痕模式 */ }
    syncBodyBtns();
    drawCard();
  }));
  syncBodyBtns();

  // 點卡片上的單品 → 換下一張照片
  canvas.addEventListener('click', e => {
    const box = canvas.getBoundingClientRect();
    const x = (e.clientX - box.left) * (S.CARD.w / box.width);
    const y = (e.clientY - box.top) * (S.CARD.h / box.height);
    const i = rects.findIndex(r => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h);
    const p = S.lookItems(look, products)[i];
    if (!p || !p.images || p.images.length < 2) return;
    photoIdx[p.id] = ((photoIdx[p.id] || 0) + 1) % p.images.length;
    drawCard();
  });

  /* ------------------------------------------
     存圖／分享連結／清空
     ------------------------------------------ */
  document.getElementById('saveLook').addEventListener('click', async () => {
    if (!S.lookItems(look, products).length) { say(t('先挑幾件再存圖喔', 'Pick something first')); return; }
    await drawCard();
    let blob;
    try {
      blob = await new Promise((res, rej) => canvas.toBlob(b => (b ? res(b) : rej(new Error('toBlob'))), 'image/png'));
    } catch {
      say(t('這個瀏覽器無法存圖，請截圖分享', 'Cannot save here — please take a screenshot'));
      return;
    }
    const file = new File([blob], 'oneiroam-look.png', { type: 'image/png' });
    try {
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: 'OneiRoaM' });
        return;
      }
    } catch (err) {
      if (err && err.name === 'AbortError') return;  // 客人自己取消分享
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'oneiroam-look.png';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    say(t('✓ 已存圖', '✓ Saved'));
  });

  document.getElementById('copyLook').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      say(t('✓ 已複製連結，貼給朋友就能看到這套', '✓ Link copied'));
    } catch {
      say(location.href);
    }
  });

  document.getElementById('clearLook').addEventListener('click', () => setLook({}));

  /* ------------------------------------------
     整套加入購物車
     ------------------------------------------ */
  const dialog = document.getElementById('lookDialog');
  const linesEl = document.getElementById('lookLines');
  const dialogMsg = document.getElementById('lookDialogMsg');
  let plan = null;
  // cart.js 載入時把 [data-hide] 換成 style.display='none'，之後一律用 style.display 開關
  const dialogOpen = () => dialog.style.display !== 'none' && !dialog.hasAttribute('data-hide');
  const closeDialog = () => { dialog.style.display = 'none'; document.body.style.overflow = ''; };

  document.getElementById('addLook').addEventListener('click', () => {
    plan = S.cartPlan(look, products);
    if (!plan.lines.length) {
      say(plan.skip.length ? t('這套的單品都售罄了', 'Everything in this look is sold out')
        : t('先挑幾件再加入喔', 'Pick something first'));
      return;
    }
    linesEl.innerHTML = plan.lines.map((l, i) => `
      <div class="look-line">
        ${l.product.images && l.product.images[0] ? `<img src="${esc(l.product.images[0])}" alt="">` : ''}
        <span class="look-name">${esc(name(l.product))}<br><span class="muted">NT$ ${esc(Number(l.product.price).toLocaleString('en-US'))}${
          l.product.full_price ? ` ${esc(t('（訂金）', '(deposit)'))}` : ''}</span></span>
        <select data-line="${i}" aria-label="${esc(t('尺寸', 'Size'))}">
          ${l.size ? '' : `<option value="">${esc(t('選尺寸', 'Size'))}</option>`}
          ${(l.product.sizes || []).map(s => `<option value="${esc(s)}"${s === l.size ? ' selected' : ''}>${esc(s)}</option>`).join('')}
        </select>
      </div>`).join('') + plan.skip.map(p => `
      <div class="look-line is-sold"><span class="look-name">${esc(name(p))}</span><span>${esc(t('售罄，略過', 'Sold out, skipped'))}</span></div>`).join('');
    dialogMsg.textContent = '';
    dialog.removeAttribute('data-hide');
    dialog.style.display = '';
    document.body.style.overflow = 'hidden';
    const first = linesEl.querySelector('select');
    if (first) first.focus();
  });
  document.getElementById('lookCancel').addEventListener('click', closeDialog);
  dialog.addEventListener('click', e => { if (e.target === dialog) closeDialog(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && dialogOpen()) closeDialog(); });

  document.getElementById('lookConfirm').addEventListener('click', () => {
    const sizes = [...linesEl.querySelectorAll('select[data-line]')].map(s => s.value);
    if (sizes.some(s => !s)) { dialogMsg.textContent = t('每一件都要選尺寸喔', 'Please choose a size for each item'); return; }
    plan.lines.forEach((l, i) => {
      const p = l.product;
      Cart.addItem({
        id: p.id, name: name(p), price: Number(p.price) || 0, size: sizes[i], qty: 1,
        maxQty: Number(p.max_qty) || undefined, img: (p.images && p.images[0]) || '',
        fullPrice: Number(p.full_price) || undefined,
      });
    });
    updateCartBadge();
    closeDialog();
    msgEl.innerHTML = `${esc(t(`✓ 已加入 ${plan.lines.length} 件`, `✓ Added ${plan.lines.length} item(s)`))}　<a href="order.html">${esc(t('去結帳 →', 'Checkout →'))}</a>`;
  });

  /* ------------------------------------------
     載入商品
     ------------------------------------------ */
  fetch('data/styling.json', { cache: 'no-cache' })
    .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(data => {
      products = Array.isArray(data) ? data.filter(p => p && p.id && p.status !== 'hidden') : [];
      // 換裝圖只收同站 /media/ 或我們 Storage 的網址（build 已過濾，這裡再守一次）
      const safe = u => /^\/media\/[A-Za-z0-9._\/-]+$/.test(u) || u.startsWith(STORAGE_PREFIX);
      for (const p of products) p.tryon = p.tryon ? S.parseTryon({ [p.id]: p.tryon }, safe)[p.id] || null : null;
      if (!products.length) throw new Error('empty');
      look = S.parseLook(new URLSearchParams(location.search).get('look'), products);
      syncUrl();
      renderSlots();
      drawCard();
    })
    .catch(() => {
      slotsEl.innerHTML = `<p class="styling-msg">${esc(t('商品載入失敗，請重新整理', 'Could not load products — please refresh'))}</p>`;
      drawCard();
    });
});
