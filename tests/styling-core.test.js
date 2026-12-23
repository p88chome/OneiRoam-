const test = require('node:test');
const assert = require('node:assert');
const S = require('../styling-core.js');

const P = [
  { id: 'dress', category: 'set', status: 'preorder', price: 800, sizes: ['F'], images: ['a.jpg', 'b.jpg'] },
  { id: 'tee', category: 'select_top', status: 'active', price: 300, sizes: ['S', 'M'], images: ['t.jpg'] },
  { id: 'pants', category: 'select_bottom', status: 'preorder', price: 200, sizes: ['均碼'], images: [] },
  { id: 'puff', category: 'puff', status: 'sold_out', price: 580, sizes: ['特製'], images: ['p.jpg'] },
  { id: 'bag', category: 'select_acc', status: 'active', price: 150, sizes: ['F'], images: ['g.jpg'] },
  { id: 'old', category: 'weird', status: 'active', price: 1, sizes: [], images: [] },
];

test('slotOf：分類對應格子；未知分類歸配件', () => {
  assert.strictEqual(S.slotOf('set'), 'dress');
  assert.strictEqual(S.slotOf('top'), 'top');
  assert.strictEqual(S.slotOf('select_top'), 'top');
  assert.strictEqual(S.slotOf('select_bottom'), 'bottom');
  assert.strictEqual(S.slotOf('puff'), 'puff');
  assert.strictEqual(S.slotOf('collar'), 'collar');
  assert.strictEqual(S.slotOf('select_acc'), 'acc');
  assert.strictEqual(S.slotOf('weird'), 'acc');
});

test('pick：洋裝與上衣／下著互斥；再點同件＝取消', () => {
  let look = S.pick({}, P, 'tee');
  look = S.pick(look, P, 'pants');
  assert.deepStrictEqual(look, { top: 'tee', bottom: 'pants' });
  look = S.pick(look, P, 'dress');
  assert.deepStrictEqual(look, { dress: 'dress' });
  look = S.pick(look, P, 'tee');
  assert.deepStrictEqual(look, { top: 'tee' });
  look = S.pick(look, P, 'tee');
  assert.deepStrictEqual(look, {});
  assert.deepStrictEqual(S.pick({ top: 'tee' }, P, 'nope'), { top: 'tee' });
});

test('look 網址參數：依格子順序輸出；讀回時略過不存在的商品並套用互斥', () => {
  assert.strictEqual(S.serializeLook({ acc: 'bag', top: 'tee' }), 'tee,bag');
  assert.deepStrictEqual(S.parseLook('tee,bag,ghost', P), { top: 'tee', acc: 'bag' });
  assert.deepStrictEqual(S.parseLook('tee,dress', P), { dress: 'dress' });
  assert.deepStrictEqual(S.parseLook('', P), {});
  assert.deepStrictEqual(S.parseLook(null, P), {});
});

test('lookItems：依格子順序；mainItem 先洋裝再上衣', () => {
  const look = { acc: 'bag', puff: 'puff', top: 'tee' };
  assert.deepStrictEqual(S.lookItems(look, P).map(p => p.id), ['tee', 'puff', 'bag']);
  assert.strictEqual(S.mainItem(look, P).id, 'tee');
  assert.strictEqual(S.mainItem({ acc: 'bag' }, P).id, 'bag');
  assert.strictEqual(S.mainItem({}, P), null);
});

test('cartPlan：售罄略過；單一尺寸自動選好', () => {
  const plan = S.cartPlan({ top: 'tee', puff: 'puff', acc: 'bag' }, P);
  assert.deepStrictEqual(plan.skip.map(p => p.id), ['puff']);
  assert.deepStrictEqual(plan.lines.map(l => [l.product.id, l.size]), [['tee', ''], ['bag', 'F']]);
});

test('stageLayout：人台在拱形背板內、小圖在右、都在照片區內且避開 IG 裁切邊', () => {
  for (const n of [1, 2, 3, 6]) {
    const st = S.stageLayout(n);
    assert.strictEqual(st.thumbs.length, n);
    const bottom = S.CARD.photoY + S.CARD.photoH + 0.01;
    for (const r of st.thumbs) {
      assert.ok(r.x >= st.arch.x + st.arch.w);
      assert.ok(r.capY + 60 <= bottom);
      assert.ok(r.capX + r.capW <= S.CARD.w - S.CARD.pad + 0.01);
      assert.ok(r.w / r.h <= 0.81);
    }
    assert.ok(st.mannequin.y + 1500 * st.mannequin.scale <= bottom);
    assert.ok(st.mannequin.x >= st.arch.x && st.mannequin.x + 600 * st.mannequin.scale <= st.arch.x + st.arch.w + 0.01);
  }
  assert.deepStrictEqual(S.stageLayout(0).thumbs, []);
});

test('parseTryon：只收安全網址與合理數字', () => {
  const ok = u => u.startsWith('/media/');
  const t = S.parseTryon(JSON.stringify({
    a: { url: '/media/a.png', x: 100, y: 200, w: 400 },
    b: { url: 'https://evil.example/x.png', x: 1, y: 1, w: 100 },
    c: { url: '/media/c.png', x: 'NaN', y: 1, w: 100 },
    d: { url: '/media/d.png', x: 1, y: 1, w: 99999 },
    'bad id!': { url: '/media/e.png', x: 1, y: 1, w: 100 },
  }), ok);
  assert.deepStrictEqual(Object.keys(t), ['a']);
  assert.deepStrictEqual({ ...t.a }, { url: '/media/a.png', x: 100, y: 200, w: 400 });
  assert.deepStrictEqual({ ...S.parseTryon('not json', ok) }, {});
  assert.deepStrictEqual({ ...S.parseTryon('[1,2]', ok) }, {});
  const evil = S.parseTryon('{"__proto__":{"url":"/media/x.png","x":1,"y":1,"w":100},"constructor":{"url":"/media/x.png","x":1,"y":1,"w":100}}', ok);
  assert.strictEqual(Object.getPrototypeOf(evil), null);
  assert.deepStrictEqual(Object.keys(evil), []);
  assert.strictEqual(evil.toString, undefined);
});

test('tryonLayers：依圖層順序（下著→上衣→洋裝→領片→澎袖→配件）；身形左右縮放', () => {
  const prods = [
    { id: 'tee', category: 'top', tryon: { url: '/media/t.png', x: 200, y: 300, w: 200 } },
    { id: 'pants', category: 'bottom', tryon: { url: '/media/p.png', x: 220, y: 600, w: 160 } },
    { id: 'puff', category: 'puff', tryon: { url: '/media/u.png', x: 100, y: 250, w: 400 } },
    { id: 'bag', category: 'accessory' },
  ];
  const look = { top: 'tee', bottom: 'pants', puff: 'puff', acc: 'bag' };
  const std = S.tryonLayers(look, prods, 1);
  assert.deepStrictEqual(std.map(l => l.product.id), ['pants', 'tee', 'puff']);
  assert.deepStrictEqual(std[1].rect, { x: 200, y: 300, w: 200 });
  const wide = S.tryonLayers(look, prods, 1.5);
  assert.deepStrictEqual(wide[1].rect, { x: 150, y: 300, w: 300 });  // 以 x=300 為中心放大
});

test('coverRect：等比裁切置中', () => {
  assert.deepStrictEqual(S.coverRect(200, 100, 100, 100), { sx: 50, sy: 0, sw: 100, sh: 100 });
  assert.deepStrictEqual(S.coverRect(100, 200, 100, 100), { sx: 0, sy: 50, sw: 100, sh: 100 });
});
