/* styling-core.js — 穿搭實驗室（styling.html）的純邏輯：格子、互斥、網址參數、購物車清單、卡片版面。
   不碰 DOM，方便測試；畫面在 styling.js。 */
(function (global) {
  // 格子順序＝卡片／網址／購物車的順序
  const SLOTS = [
    { key: 'dress',  zh: '洋裝／套裝', en: 'Dress / Set' },
    { key: 'top',    zh: '上衣',       en: 'Top' },
    { key: 'bottom', zh: '下著',       en: 'Bottom' },
    { key: 'puff',   zh: '澎袖',       en: 'Puff Sleeves' },
    { key: 'collar', zh: '領片',       en: 'Collar' },
    { key: 'acc',    zh: '配件',       en: 'Accessory' },
  ];
  const BY_CATEGORY = {
    set: 'dress', top: 'top', select_top: 'top', bottom: 'bottom', select_bottom: 'bottom',
    puff: 'puff', collar: 'collar', accessory: 'acc', select_acc: 'acc',
  };
  // 洋裝是一整套，跟上衣／下著不能同時穿
  const EXCLUDES = { dress: ['top', 'bottom'], top: ['dress'], bottom: ['dress'] };

  const slotOf = category => BY_CATEGORY[category] || 'acc';
  const byId = (products, id) => products.find(p => p.id === id) || null;
  const RESERVED = new Set(['__proto__', 'constructor', 'prototype']);

  // 選一件：放進它的格子、清掉互斥的格子；同一件再點一次＝拿掉
  function pick(look, products, id) {
    const p = byId(products, id);
    if (!p) return { ...look };
    const slot = slotOf(p.category);
    const next = { ...look };
    if (next[slot] === id) { delete next[slot]; return next; }
    next[slot] = id;
    for (const s of EXCLUDES[slot] || []) delete next[s];
    return next;
  }

  const serializeLook = look => SLOTS.map(s => look[s.key]).filter(Boolean).join(',');

  function parseLook(str, products) {
    let look = {};
    for (const id of String(str || '').split(',').slice(0, SLOTS.length * 2)) {
      if (id && byId(products, id)) look = pick(look, products, id);
    }
    return look;
  }

  const lookItems = (look, products) =>
    SLOTS.map(s => look[s.key] && byId(products, look[s.key])).filter(Boolean);

  // 卡片上放最大的那件：洋裝 > 上衣 > 其他依格子順序
  const mainItem = (look, products) => lookItems(look, products)[0] || null;

  // 整套加入購物車：售罄略過；只有一個尺寸就直接選好，其他讓客人選
  function cartPlan(look, products) {
    const items = lookItems(look, products);
    return {
      skip: items.filter(p => p.status === 'sold_out'),
      lines: items.filter(p => p.status !== 'sold_out')
        .map(p => ({ product: p, size: p.sizes && p.sizes.length === 1 ? p.sizes[0] : '' })),
    };
  }

  // 穿搭卡 1080×1350（IG 直式貼文）。左右留 72px：IG 個人頁格狀會把貼文裁成 3:4
  const CARD = { w: 1080, h: 1350, pad: 72, gap: 20, photoY: 150, photoH: 1100 };
  const ARCH_W = 580, CAPTION_H = 64;

  // 舞台：左邊拱形背板＋人台（600×1500 座標縮放），右邊直排實拍小圖（下方留品名、價格）
  function stageLayout(n) {
    const { w, pad, gap, photoY: y, photoH: h } = CARD;
    const arch = { x: pad, y, w: ARCH_W, h };
    const scale = (h - 40) / 1500;
    const mannequin = { x: pad + (ARCH_W - 600 * scale) / 2, y: y + 20, scale };
    if (!n) return { arch, mannequin, thumbs: [] };
    const x0 = pad + ARCH_W + 28, colW = w - pad - x0;
    const blockH = Math.min(375 + CAPTION_H, (h - gap * (n - 1)) / n);
    const th = blockH - CAPTION_H, tw = Math.min(colW, th * 0.8);
    const top = y + (h - (blockH * n + gap * (n - 1))) / 2;
    return {
      arch, mannequin,
      thumbs: Array.from({ length: n }, (_, i) => {
        const ty = top + i * (blockH + gap);
        return { x: x0 + (colW - tw) / 2, y: ty, w: tw, h: th, capX: x0, capW: colW, capY: ty + th };
      }),
    };
  }

  // 後台存的換裝圖設定（settings.tryon）：{ 商品id: { url, x, y, w } }，座標為「標準」人台 600×1500
  const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
  function parseTryon(raw, isSafeUrl) {
    let o;
    try { o = typeof raw === 'string' ? JSON.parse(raw || '{}') : raw; } catch { return Object.create(null); }
    if (!o || typeof o !== 'object' || Array.isArray(o)) return Object.create(null);
    const out = Object.create(null);  // 不繼承原型：商品 id 叫 constructor 之類也查不到東西
    const num = (v, lo, hi) => (typeof v === 'number' && isFinite(v) && v >= lo && v <= hi ? Math.round(v * 10) / 10 : null);
    for (const [id, v] of Object.entries(o)) {
      if (!ID_RE.test(id) || RESERVED.has(id) || !v || typeof v !== 'object') continue;
      const x = num(v.x, -600, 1200), y = num(v.y, -600, 2100), w = num(v.w, 10, 1800);
      if (typeof v.url !== 'string' || !isSafeUrl(v.url) || x === null || y === null || w === null) continue;
      out[id] = { url: v.url, x, y, w };
    }
    return out;
  }

  // 疊圖順序：越後面越上層
  const LAYER_ORDER = ['bottom', 'top', 'dress', 'collar', 'puff', 'acc'];
  // 選中的單品裡有換裝圖的 → 依圖層順序；widthScale 以人台中線 x=300 左右縮放
  function tryonLayers(look, products, widthScale = 1) {
    return LAYER_ORDER.map(slot => look[slot] && byId(products, look[slot]))
      .filter(p => p && p.tryon)
      .map(p => ({
        product: p, url: p.tryon.url,
        rect: { x: 300 + (p.tryon.x - 300) * widthScale, y: p.tryon.y, w: p.tryon.w * widthScale },
      }));
  }

  // object-fit: cover 的來源裁切範圍
  function coverRect(iw, ih, w, h) {
    const scale = Math.max(w / iw, h / ih);
    const sw = w / scale, sh = h / scale;
    return { sx: (iw - sw) / 2, sy: (ih - sh) / 2, sw, sh };
  }

  const api = { SLOTS, CARD, LAYER_ORDER, slotOf, pick, serializeLook, parseLook, lookItems, mainItem, cartPlan, stageLayout, parseTryon, tryonLayers, coverRect };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else global.StylingCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
