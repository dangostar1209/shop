import assert from 'node:assert/strict';
import test from 'node:test';
import { loadCart, saveCart, STORAGE_KEY } from '../storage.js';

const products = [
  { id: 'P01', name: '머그컵', price: 12000 },
  { id: 'P02', name: '에코백', price: 18000 },
  { id: 'P03', name: '노트', price: 5000 },
];
const productsWithColors = [
  { ...products[0], options: { color: ['아이보리', '화이트', '그레이'] } },
];

function fakeStorage() {
  const items = new Map();
  return {
    getItem(key) {
      return items.has(key) ? items.get(key) : null;
    },
    setItem(key, value) {
      items.set(key, String(value));
    },
  };
}

test('저장한 장바구니를 그대로 복원', () => {
  const storage = fakeStorage();
  saveCart(storage, [{ productId: 'P01', quantity: 2 }]);

  assert.deepEqual(loadCart(storage, products), {
    cart: [{ productId: 'P01', quantity: 2 }],
    warning: null,
  });
});

test('저장값이 없으면 빈 장바구니', () => {
  assert.deepEqual(loadCart(fakeStorage(), products), {
    cart: [],
    warning: null,
  });
});

test('깨진 JSON은 빈 장바구니로 복구', () => {
  const storage = fakeStorage();
  storage.setItem(STORAGE_KEY, '[{"productId":');

  assert.deepEqual(loadCart(storage, products).cart, []);
});

test('배열이 아니면 빈 장바구니로 복구', () => {
  const storage = fakeStorage();
  storage.setItem(STORAGE_KEY, '{"total":1}');

  assert.deepEqual(loadCart(storage, products).cart, []);
});

test('없는 상품 ID와 잘못된 수량만 빼고 복원', () => {
  const storage = fakeStorage();
  saveCart(storage, [
    { productId: 'P01', quantity: 2 },
    { productId: 'P99', quantity: 1 },
    { productId: 'P02', quantity: -5 },
  ]);

  assert.deepEqual(loadCart(storage, products), {
    cart: [{ productId: 'P01', quantity: 2 }],
    warning: '일부 항목이 올바르지 않아 제외했습니다.',
  });
});

test('색상 옵션이 추가되기 전 저장한 상품은 첫 색상을 선택해 복원', () => {
  const storage = fakeStorage();
  saveCart(storage, [{ productId: 'P01', quantity: 2 }]);

  assert.deepEqual(loadCart(storage, productsWithColors), {
    cart: [{ productId: 'P01', quantity: 2, color: '아이보리' }],
    warning: '색상이 지정되지 않은 기존 상품은 아이보리 색상으로 선택했습니다.',
  });
});

test('선택한 색상 옵션을 장바구니에 그대로 복원', () => {
  const storage = fakeStorage();
  saveCart(storage, [
    { productId: 'P01', quantity: 1, color: '아이보리' },
    { productId: 'P01', quantity: 2, color: '그레이' },
  ]);

  assert.deepEqual(loadCart(storage, productsWithColors), {
    cart: [
      { productId: 'P01', quantity: 1, color: '아이보리' },
      { productId: 'P01', quantity: 2, color: '그레이' },
    ],
    warning: null,
  });
});
