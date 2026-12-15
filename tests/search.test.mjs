import assert from "node:assert/strict";
import test from "node:test";
import { filterProducts } from "../search.js";

const products = [
  { id: "P01", name: "머그컵", price: 12000 },
  { id: "P02", name: "에코백", price: 18000 },
  { id: "P03", name: "노트", price: 5000 },
];

test("공백만 입력하면 전체 상품", () => {
  const result = filterProducts(products, "   ");

  assert.equal(result.length, 3);
});

test("앞뒤 공백이 있어도 일치하는 상품을 찾음", () => {
  const result = filterProducts(products, " 머그 ");

  assert.deepEqual(result, [products[0]]);
});

test("일치하는 상품이 없으면 빈 배열", () => {
  const result = filterProducts(products, "우산");

  assert.deepEqual(result, []);
});

test("검색 후에도 원본은 그대로라 검색어를 지우면 전체 복원", () => {
  const filtered = filterProducts(products, "머그");
  const restored = filterProducts(products, "");

  assert.equal(filtered.length, 1);
  assert.equal(restored.length, 3);
  assert.equal(products.length, 3);
  assert.deepEqual(products, [
    { id: "P01", name: "머그컵", price: 12000 },
    { id: "P02", name: "에코백", price: 18000 },
    { id: "P03", name: "노트", price: 5000 },
  ]);
});
