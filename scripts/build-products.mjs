// scripts/build-products.mjs
import { readFile, writeFile } from 'node:fs/promises';
import { renderProductCards, buildStorefrontData } from './render-products.mjs';
import { catLabel, splitProducts, SELECT_EMPTY_HTML, normalizeSlug, SELECT_TEASER_COUNT } from './categories.mjs';
import { injectBlock } from './inject-block.mjs';
import { heroImgsHtml, eyebrowHtml, heroDescHtml, applyTheme } from './site-settings.mjs';
import { renderProductPage } from './product-pages.mjs';
import { applyTexts, applyLists, extractTexts, parseTexts } from './site-texts.mjs';
import { createMirror, mirrorPath } from './mirror-images.mjs';
import { createRequire } from 'node:module';
const { parseTryon } = createRequire(import.meta.url)('../styling-core.js');

const BASE_URL = process.env.SUPABASE_URL;
const KEY = process.env.SUPABASE_SERVICE_KEY;
if (!BASE_URL || !KEY) { console.error('Missing SUPABASE_URL / SUPABASE_SERVICE_KEY'); process.exit(1); }

const rest = path => fetch(`${BASE_URL}/rest/v1/${path}`, {
  headers: { apikey: KEY, Authorization: `Bearer ${KEY}` },
}).then(r => { if (!r.ok) throw new Error(`${path} ${r.status}`); return r.json(); });

let products, variants, images, settingsRows;
try {
  [products, variants, images, settingsRows] = await Promise.all([
    rest('products?status=neq.hidden&order=sort_order.asc&select=*'),
    rest('product_variants?select=*'),
    rest('product_images?order=sort_order.asc&select=*'),
    rest('settings?select=*'),
  ]);
} catch (err) {
  console.error(`Supabase fetch failed: ${err.message}`);
  process.exit(1);
}

const settings = Object.fromEntries(settingsRows.map(s => [s.key, s.value]));
// 後台「文字內容」覆寫（settings.texts）；套在每一頁的固定文字上
const texts = parseTexts(settings.texts);
const textLists = parseTexts(settings.text_lists);
const withTexts = h => applyTexts(applyLists(h, textLists), texts);

let tryon = {};
// 圖片改走 Cloudflare：把 Supabase Storage 的圖片下載到 media/ 跟網站一起部署，
// 客人瀏覽不再吃 Supabase egress。只抓上架中商品的圖與網站設定裡的圖；失敗的保留原網址。
{
  const visible = new Set(products.map(p => p.id));
  images = images.filter(i => visible.has(i.product_id));
  const mirror = createMirror({ base: BASE_URL });
  const settingUrls = Object.values(settings).filter(v => typeof v === 'string' && v.includes('/storage/v1/object/public/'));
  // 穿搭實驗室的換裝去背圖（settings.tryon）：只收我們 bucket 的網址、只留上架中商品
  tryon = Object.fromEntries(Object.entries(parseTryon(settings.tryon, u => mirrorPath(u, BASE_URL) !== null))
    .filter(([id]) => visible.has(id)));
  const urlMap = await mirror.mirrorAll([...images.map(i => i.url), ...settingUrls, ...Object.values(tryon).map(t => t.url)]);
  for (const t of Object.values(tryon)) t.url = urlMap.get(t.url) ?? t.url;
  for (const i of images) i.url = urlMap.get(i.url) ?? i.url;
  for (const [k, v] of Object.entries(settings)) if (urlMap.has(v)) settings[k] = urlMap.get(v);
  const { mirrored, failed, bytes } = mirror.stats;
  console.log(`mirrored ${mirrored} images to media/ (${(bytes / 1048576).toFixed(1)} MB), ${failed} failed`);
}

const normalized = products.map(p => {
  const vs = variants.filter(v => v.product_id === p.id);
  // 已依 sort_order 排序；只收 https / 站內相對路徑（與 gallery.js 同規則）
  const imgs = images.filter(i => i.product_id === p.id).map(i => i.url)
    .filter(u => typeof u === 'string' && /^(https:\/\/|\/(?!\/)|images\/)/.test(u));
  const [cat_zh, cat_en] = catLabel(p.category);
  return {
    id: p.id, category: normalizeSlug(p.category), price: p.price,
    full_price: p.full_price > p.price ? p.full_price : null,  // 只有比訂金大才有意義
    name_zh: p.name_zh, name_en: p.name_en, desc_zh: p.desc_zh, desc_en: p.desc_en,
    badge_zh: p.badge_zh, badge_en: p.badge_en, cat_zh, cat_en,
    status: vs.length && vs.every(v => v.stock <= 0) ? 'sold_out' : p.status,
    image: imgs[0] || '',  // 封面；沒圖 → 卡片顯示漸層底（不能塞 favicon，會被拉伸）
    images: imgs,
    sizes: vs.map(v => v.size), max_qty: vs.length ? Math.min(...vs.map(v => v.max_qty)) : 1,
  };
});

const { original, select } = splitProducts(normalized);
const cardsHtml = renderProductCards(original);
const selectHtml = select.length ? renderProductCards(select) : `        ${SELECT_EMPTY_HTML}`;

// SEO：每個商品的 Product 結構化資料（Google 富摘要：價格/庫存）
const AVAIL = { sold_out: 'OutOfStock', active: 'InStock', preorder: 'PreOrder' };
const jsonld = {
  '@context': 'https://schema.org',
  '@type': 'ItemList',
  itemListElement: normalized.map((p, i) => ({
    '@type': 'ListItem',
    position: i + 1,
    item: {
      '@type': 'Product',
      name: p.name_zh,
      ...(p.name_en ? { alternateName: p.name_en } : {}),
      ...(p.desc_zh ? { description: p.desc_zh } : {}),
      // Supabase Storage 給的是絕對網址；相對路徑才補網域
      image: !p.image ? 'https://www.oneiroam.com/favicon.svg'
        : p.image.startsWith('http') ? p.image
        : `https://www.oneiroam.com${p.image}`,
      brand: { '@type': 'Brand', name: 'OneiRoaM' },
      offers: {
        '@type': 'Offer',
        priceCurrency: 'TWD',
        price: String(p.price),
        availability: `https://schema.org/${AVAIL[p.status] || 'PreOrder'}`,
        url: `https://www.oneiroam.com/product-${p.id}.html`,
      },
    },
  })),
};
// </script> 防注入：JSON 內的 < 一律轉 <
const jsonldTag = `<script type="application/ld+json">\n${
  JSON.stringify(jsonld, null, 2).replace(/</g, '\\u003c')
}\n  </script>`;

const sourceHtml = await readFile('index.html', 'utf8');
// 後台文字清單：從「原始碼」頁面整理（套用覆寫前），發布後後台讀這份
{
  const pages = [['index.html', sourceHtml]];
  for (const f of ['select.html', 'order.html', 'member.html']) {
    try { pages.push([f, await readFile(f, 'utf8')]); } catch { /* 缺頁就略過 */ }
  }
  await writeFile('data/texts-catalog.json', JSON.stringify(extractTexts(pages), null, 2));
}
const html = withTexts(sourceHtml);
let out;
try {
  out = injectBlock(html, 'PRODUCTS', cardsHtml, { required: true });
} catch (err) {
  console.error(err.message); process.exit(1);
}

const teaser = select.slice(0, SELECT_TEASER_COUNT);
const teaserHtml = teaser.length ? renderProductCards(teaser) : `        ${SELECT_EMPTY_HTML}`;
out = injectBlock(out, 'SELECT', teaserHtml);

out = injectBlock(out, 'JSONLD', `  ${jsonldTag}`, { endIndent: '  ' });

// 網站設定：banner／文字／配色
out = injectBlock(out, 'HERO', heroImgsHtml(settings), { endIndent: '      ' });
out = injectBlock(out, 'EYEBROW', eyebrowHtml(settings), { endIndent: '      ' });
out = injectBlock(out, 'HERODESC', heroDescHtml(settings), { endIndent: '      ' });
out = applyTheme(out, settings.theme);

await writeFile('index.html', out);

// 選品獨立頁：完整列表
try {
  const selPage = await readFile('select.html', 'utf8');
  let selOut = injectBlock(withTexts(selPage), 'SELECT', selectHtml);
  selOut = applyTheme(selOut, settings.theme);
  await writeFile('select.html', selOut);
} catch (err) {
  console.warn(`select.html not updated: ${err.message}`);
}

// 結帳頁也要跟著主題換色
try {
  const orderPage = await readFile('order.html', 'utf8');
  await writeFile('order.html', applyTheme(withTexts(orderPage), settings.theme));
} catch (err) {
  console.warn(`order.html not updated: ${err.message}`);
}

// 會員專區：主題換色
try {
  const memberPage = await readFile('member.html', 'utf8');
  const memberOut = applyTheme(withTexts(memberPage), settings.theme);
  await writeFile('member.html', memberOut);
} catch (err) {
  console.warn(`member.html not updated: ${err.message}`);
}

// 穿搭實驗室：主題換色＋商品清單（styling.js 讀 data/styling.json；圖片已鏡像到同網域，畫布存圖不會被 CORS 擋）
try {
  const stylingPage = await readFile('styling.html', 'utf8');
  await writeFile('styling.html', applyTheme(withTexts(stylingPage), settings.theme));
} catch (err) {
  console.warn(`styling.html not updated: ${err.message}`);
}
await writeFile('data/styling.json', JSON.stringify(normalized.map(p => ({
  id: p.id, category: p.category, status: p.status, price: p.price, full_price: p.full_price,
  name_zh: p.name_zh, name_en: p.name_en, images: p.images, sizes: p.sizes, max_qty: p.max_qty,
  tryon: tryon[p.id] || null,
}))));

// 商品獨立頁：每件商品各一頁（SEO／IG／LINE 可直連單品）
let pageCount = 0;
for (const p of normalized) {
  // id 直接進檔名：擋路徑字元（/ \ ..）避免寫出 repo 根目錄以外
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(String(p.id))) {
    console.warn(`skip product page: unsafe id ${JSON.stringify(p.id)}`);
    continue;
  }
  try {
    const page = applyTheme(withTexts(renderProductPage(p)), settings.theme);
    await writeFile(`product-${p.id}.html`, page);
    pageCount++;
  } catch (err) {
    console.warn(`product-${p.id}.html not written: ${err.message}`);
  }
}

await writeFile('data/storefront.json', JSON.stringify(buildStorefrontData(settings), null, 2));
console.log(`built ${original.length} original + ${select.length} select (${teaser.length} teased), ${pageCount} product pages`);
