// admin-data.js — 後台寫入/上傳共用函式（舊表單 + 視覺編輯共用）。window.sb 由 admin.js 建立，呼叫時才取。
// 只收點陣圖：副檔名由 MIME 決定（不信任檔名），擋 SVG/HTML 這類可執行內容進公開 bucket
const IMAGE_EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/avif': 'avif' };

// 上傳前壓縮：手機原圖動輒 4000px / 4MB，網站上 2000px 寬已足夠（手機螢幕最多約 1170px）。
// 寬 ≤ 2000、高 ≤ 2800，WebP 品質 0.85；瀏覽器不支援 WebP 編碼（舊 Safari）改 JPEG。
const MAX_W = 2000;
const MAX_H = 2800;
const QUALITY = 0.85;

function fitSize(w, h, maxW = MAX_W, maxH = MAX_H) {
  const s = Math.min(1, maxW / w, maxH / h);
  return { w: Math.max(1, Math.round(w * s)), h: Math.max(1, Math.round(h * s)) };
}

const toBlob = (canvas, type, q) => new Promise(res => canvas.toBlob(res, type, q));

window.adminData = {
  fitSize,
  imageExt(file) {
    const ext = IMAGE_EXT[file && file.type];
    if (!ext) throw new Error('只接受 JPG / PNG / WebP / AVIF 圖片');
    return ext;
  },
  // 回傳 { blob, ext, type }。壓縮失敗、環境不支援、或壓完反而更大 → 用原檔
  async compressImage(file) {
    const ext = window.adminData.imageExt(file);
    const original = { blob: file, ext, type: file.type };
    if (typeof createImageBitmap !== 'function' || typeof document === 'undefined') return original;
    try {
      // imageOrientation：依 EXIF 轉正（手機直拍照片）
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
      const { w, h } = fitSize(bmp.width, bmp.height);
      const canvas = document.createElement('canvas');
      canvas.width = w; canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(bmp, 0, 0, w, h);
      if (bmp.close) bmp.close();
      let blob = await toBlob(canvas, 'image/webp', QUALITY);
      if (!blob || blob.type !== 'image/webp') blob = await toBlob(canvas, 'image/jpeg', QUALITY);
      if (!blob || !IMAGE_EXT[blob.type]) return original;
      if (blob.size >= file.size) return original;
      return { blob, ext: IMAGE_EXT[blob.type], type: blob.type };
    } catch {
      return original;
    }
  },
  // 壓縮後上傳到 product-images，回傳公開網址
  async uploadCompressed(file, pathNoExt) {
    const { blob, ext, type } = await window.adminData.compressImage(file);
    const path = `${pathNoExt}.${ext}`;
    const up = await window.sb.storage.from('product-images').upload(path, blob, { upsert: true, contentType: type });
    if (up.error) throw up.error;
    const { data: pub } = window.sb.storage.from('product-images').getPublicUrl(path);
    return pub.publicUrl;
  },
  // 換裝去背圖：先在瀏覽器處理（縮到 ≤1600px、裁掉透明邊、檢查有沒有去背），回傳 { blob, type, transparent }
  // 一律重新編碼（WebP，不支援就 PNG）→ 不會把超大像素的原檔丟給客人的手機
  async prepareCutout(file) {
    if (!/^image\/(png|webp)$/.test(file && file.type)) throw new Error('去背圖只接受 PNG / WebP（JPG 沒有透明背景）');
    if (typeof createImageBitmap !== 'function') throw new Error('這個瀏覽器不支援，請改用電腦版 Chrome / Safari');
    const bmp = await createImageBitmap(file);
    if (bmp.width * bmp.height > 40e6) { if (bmp.close) bmp.close(); throw new Error('圖片像素太大（上限 4000 萬像素）'); }
    const { w, h } = fitSize(bmp.width, bmp.height, 1600, 1600);
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(bmp, 0, 0, w, h);
    if (bmp.close) bmp.close();
    // 找不透明範圍（alpha > 8）→ 裁掉四周透明邊，拖曳框才會貼著衣服
    const data = g.getImageData(0, 0, w, h).data;
    let x0 = w, y0 = h, x1 = -1, y1 = -1, clear = 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const a = data[(y * w + x) * 4 + 3];
        if (a > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } else clear++;
      }
    }
    if (x1 < 0) throw new Error('整張圖都是透明的');
    const transparent = clear / (w * h) > 0.05;  // 透明像素太少 → 多半沒去背
    const out = document.createElement('canvas');
    out.width = x1 - x0 + 1; out.height = y1 - y0 + 1;
    out.getContext('2d').drawImage(c, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
    let blob = await toBlob(out, 'image/webp', 0.9);
    if (!blob || blob.type !== 'image/webp') blob = await toBlob(out, 'image/png');
    if (!blob) throw new Error('圖片處理失敗');
    return { blob, type: blob.type, transparent };
  },
  // 橡皮擦改過的畫布 → WebP（不支援就 PNG）
  async encodeCutout(canvas) {
    let blob = await toBlob(canvas, 'image/webp', 0.9);
    if (!blob || blob.type !== 'image/webp') blob = await toBlob(canvas, 'image/png');
    if (!blob) throw new Error('圖片處理失敗');
    return blob;
  },
  async uploadCutout(blob, pathNoExt) {
    const ext = IMAGE_EXT[blob && blob.type];
    if (ext !== 'png' && ext !== 'webp') throw new Error('去背圖只接受 PNG / WebP');
    const path = `${pathNoExt}.${ext}`;
    const up = await window.sb.storage.from('product-images').upload(path, blob, { upsert: true, contentType: blob.type });
    if (up.error) throw up.error;
    return window.sb.storage.from('product-images').getPublicUrl(path).data.publicUrl;
  },
  async uploadImage(file, key) {
    return window.adminData.uploadCompressed(file, `site/${key}-${Date.now()}`);
  },
  async saveSettings(rows) {
    const { error } = await window.sb.from('settings').upsert(rows);
    if (error) throw error;
  },
  async saveProduct(id, fields) {
    const { error } = await window.sb.from('products').update(fields).eq('id', id);
    if (error) throw error;
  },
};
