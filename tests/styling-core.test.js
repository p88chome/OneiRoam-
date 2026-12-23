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

test('cardLayout：1 件滿版；多件主體在左、其餘直排在右', () => {
  const one = S.cardLayout(1);
  assert.strictEqual(one.length, 1);
  const four = S.cardLayout(4);
  assert.strictEqual(four.length, 4);
  assert.ok(four[0].w > four[1].w);
  assert.strictEqual(four[1].x, four[2].x);
  assert.ok(four[3].y + four[3].h <= S.CARD.photoY + S.CARD.photoH + 0.01);
  assert.deepStrictEqual(S.cardLayout(0), []);
});

test('coverRect：等比裁切置中', () => {
  assert.deepStrictEqual(S.coverRect(200, 100, 100, 100), { sx: 50, sy: 0, sw: 100, sh: 100 });
  assert.deepStrictEqual(S.coverRect(100, 200, 100, 100), { sx: 0, sy: 50, sw: 100, sh: 100 });
});
