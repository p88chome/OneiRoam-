// 穿搭實驗室還在準備（試穿圖未齊）：正式站隱藏入口、直接打網址導回首頁；staging／本機照常。
// 上線時刪掉這段和 style.css 的 .lab-on 規則即可。
(function () {
  if (typeof location === 'undefined') return;  // node 測試環境
  if (!/^(www\.)?oneiroam\.com$/.test(location.hostname)) {
    document.documentElement.classList.add('lab-on');
  } else if (/^\/styling(\.html)?$/.test(location.pathname)) {
    location.replace('/');
  }
})();

(function (global) {
  const KEY = 'oneiRoamCart';

  // localStorage 可被竄改：讀出時強制型別，數字欄位一律是數字、字串欄位一律是字串
  function normalize(it) {
    const str = v => (typeof v === 'string' ? v : v == null ? '' : String(v));
    const out = {
      id: str(it.id), name: str(it.name), size: str(it.size),
      price: Math.max(0, Number(it.price) || 0),
      qty: Math.max(1, parseInt(it.qty, 10) || 1),
    };
    if (it.img != null) out.img = str(it.img);
    const mq = parseInt(it.maxQty, 10);
    if (mq > 0) out.maxQty = mq;
    const fp = parseInt(it.fullPrice, 10);
    if (fp > out.price) out.fullPrice = fp; // 只做顯示（全額/訂金）；實際金額一律後端重算
    return out;
  }

  function createCart(storage) {
    function read() {
      try {
        const raw = storage.getItem(KEY);
        const data = raw ? JSON.parse(raw) : [];
        return Array.isArray(data) ? data.filter(it => it && typeof it === 'object').map(normalize) : [];
      } catch (e) {
        return [];
      }
    }
    function write(items) {
      storage.setItem(KEY, JSON.stringify(items));
    }
    function findIndex(items, id, size) {
      return items.findIndex(it => it.id === id && it.size === size);
    }

    return {
      getItems() { return read(); },
      addItem({ id, name, price, size, qty, maxQty, img, fullPrice }) {
        const items = read();
        const i = findIndex(items, id, size);
        const cap = maxQty || Infinity;
        if (i >= 0) items[i].qty = Math.min(items[i].qty + qty, cap);
        else items.push({ id, name, price, size, qty: Math.min(qty, cap), maxQty, img, fullPrice });
        write(items);
      },
      updateQty(id, size, qty) {
        let items = read();
        const i = findIndex(items, id, size);
        if (i < 0) return;
        if (qty <= 0) items.splice(i, 1);
        else items[i].qty = qty;
        write(items);
      },
      updateSize(id, size, newSize) {
        const items = read();
        const i = findIndex(items, id, size);
        if (i < 0) return;
        items[i].size = newSize;
        write(items);
      },
      remove(id, size) {
        const items = read().filter(it => !(it.id === id && it.size === size));
        write(items);
      },
      count() { return read().reduce((n, it) => n + it.qty, 0); },
      total() { return read().reduce((n, it) => n + it.price * it.qty, 0); },
      clear() { write([]); },
      replace(items) { write(items.map(normalize)); },
    };
  }

  function makeOrderNo(date = new Date()) {
    const p = n => String(n).padStart(2, '0');
    const d = `${date.getFullYear()}${p(date.getMonth() + 1)}${p(date.getDate())}`;
    const rnd = Math.random().toString(36).slice(2, 5).toUpperCase().padEnd(3, 'X');
    return `OR-${d}-${rnd}`;
  }

  function computePricing(items, opts = {}) {
    const discountThreshold = opts.discountThreshold ?? 2;
    const discountRate = opts.discountRate ?? 0.9;
    const bundles = opts.bundles || [];

    const subtotal = items.reduce((n, it) => n + it.price * it.qty, 0);
    const itemCount = items.reduce((n, it) => n + it.qty, 0);

    // 找出最省的可命中 bundle
    const has = id => items.find(it => it.id === id && it.qty >= 1);
    let best = null;
    for (const b of bundles) {
      if (b.productIds.every(has)) {
        const orig = b.productIds.reduce(
          (n, id) => n + items.find(it => it.id === id).price, 0);
        const saving = orig - b.flatPrice;
        if (saving > 0 && (!best || saving > best.saving)) best = { b, saving };
      }
    }

    let total;
    let freeShipping;
    if (best) {
      // bundle 各取 1 單位 → flatPrice；其餘單位與其他商品走全域規則
      const used = new Set(best.b.productIds);
      const rest = items
        .map(it => used.has(it.id) ? { ...it, qty: it.qty - 1 } : it)
        .filter(it => it.qty > 0);
      const restSub = rest.reduce((n, it) => n + it.price * it.qty, 0);
      const restCount = rest.reduce((n, it) => n + it.qty, 0);
      const restTotal = restCount >= discountThreshold
        ? Math.round(restSub * discountRate) : restSub;
      total = best.b.flatPrice + restTotal;
      freeShipping = true;
    } else if (itemCount >= discountThreshold) {
      total = Math.round(subtotal * discountRate);
      freeShipping = true;
    } else {
      total = subtotal;
      freeShipping = false;
    }

    const deposit = Math.round(total / 2);
    return {
      subtotal, discount: subtotal - total, total,
      deposit, cod: total - deposit, freeShipping, itemCount,
    };
  }

  // 結帳前用資料庫現況校正購物車（客人購物車存在自己瀏覽器，商品改尺寸/下架/售完不會跟著變）。
  // products：[{ id, status, price, full_price }]（公開讀取，hidden 讀不到 → 視為下架）
  // variants：[{ product_id, size, stock, max_qty }]
  // 回傳 { items, notes }；notes：[{ name, size, reason, value }]
  function reconcileCart(items, products, variants) {
    const notes = [];
    const out = [];
    for (const it of items) {
      const p = (products || []).find(x => x.id === it.id);
      const base = { name: it.name, size: it.size };
      if (!p || (p.status !== 'preorder' && p.status !== 'active')) {
        notes.push({ ...base, reason: 'not_available' }); continue;
      }
      const v = (variants || []).find(x => x.product_id === it.id && x.size === it.size);
      if (!v) { notes.push({ ...base, reason: 'size_missing' }); continue; }
      if (!(v.stock > 0)) { notes.push({ ...base, reason: 'sold_out' }); continue; }
      const cap = Math.min(v.stock, v.max_qty > 0 ? v.max_qty : Infinity);
      const next = { ...it, maxQty: cap };
      if (it.qty > cap) { next.qty = cap; notes.push({ ...base, reason: 'qty_reduced', value: cap }); }
      if (Number(p.price) !== it.price) { next.price = Number(p.price); notes.push({ ...base, reason: 'price_changed', value: next.price }); }
      const fp = Number(p.full_price);
      if (fp > next.price) next.fullPrice = fp; else delete next.fullPrice;
      out.push(next);
    }
    return { items: out, notes };
  }

  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    // 公開頁 CSP 不允許 style="" 屬性：初始隱藏改用 [data-hide]（CSS 隱藏），
    // 載入後轉成 CSSOM 的 style.display（CSP 允許），既有 JS 用 style.display 切換照舊可用。
    // hero 圖焦點同理：data-focus → style.objectPosition。
    const initStyles = () => {
      document.querySelectorAll('[data-hide]').forEach(el => {
        el.style.display = 'none'; el.removeAttribute('data-hide');
      });
      document.querySelectorAll('img[data-focus]').forEach(img => {
        img.style.objectPosition = `center ${parseInt(img.dataset.focus, 10) || 0}%`;
      });
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initStyles);
    else initStyles();
  }
  if (typeof window !== 'undefined') {
    global.Cart = createCart(window.localStorage);
    global.createCart = createCart;
    global.makeOrderNo = makeOrderNo;
    global.computePricing = computePricing;
    global.reconcileCart = reconcileCart;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { createCart, makeOrderNo, computePricing, reconcileCart };
  }
})(typeof window !== 'undefined' ? window : globalThis);
