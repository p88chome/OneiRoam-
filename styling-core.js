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

  // 穿搭卡 1080×1350（IG 直式貼文）
  const CARD = { w: 1080, h: 1350, pad: 40, gap: 16, photoY: 130, photoH: 960 };

  // 照片格位置：1 件滿版；多件 → 主體在左 62%，其餘在右側直排
  function cardLayout(n) {
    if (!n) return [];
    const { w, pad, gap, photoY: y, photoH: h } = CARD;
    const inner = w - pad * 2;
    if (n === 1) return [{ x: pad, y, w: inner, h }];
    const mainW = Math.round(inner * 0.62);
    const sideX = pad + mainW + gap, sideW = inner - mainW - gap;
    const k = n - 1, sideH = (h - gap * (k - 1)) / k;
    return [{ x: pad, y, w: mainW, h },
      ...Array.from({ length: k }, (_, i) => ({ x: sideX, y: y + i * (sideH + gap), w: sideW, h: sideH }))];
  }

  // object-fit: cover 的來源裁切範圍
  function coverRect(iw, ih, w, h) {
    const scale = Math.max(w / iw, h / ih);
    const sw = w / scale, sh = h / scale;
    return { sx: (iw - sw) / 2, sy: (ih - sh) / 2, sw, sh };
  }

  const api = { SLOTS, CARD, slotOf, pick, serializeLook, parseLook, lookItems, mainItem, cartPlan, cardLayout, coverRect };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else global.StylingCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
