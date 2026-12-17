import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";
import {
  MAX_QTY,
  MIN_QTY,
  addItem,
  removeItem,
  setQuantity,
  summarize,
} from "./cart.js";
import { filterProducts } from "./search.js";
import { loadCart, saveCart } from "./storage.js";

const appSource = await readFile(new URL("./app.js", import.meta.url), "utf8");
const appLogic = appSource
  .replace(
    /^import \{[^}]+\} from "\.\/(?:api|cart|search|storage)\.js";\r?\n/gm,
    "",
  )
  .replace(/\nshowProducts\(\);\s*$/, "");
assert.notEqual(appLogic, appSource, "expected the app bootstrap and imports");

class MockElement {
  constructor(tagName) {
    this.tagName = tagName;
    this.children = [];
    this.attributes = {};
    this.listeners = {};
    this.textContent = "";
    this.value = "";
  }

  append(...elements) {
    this.children.push(...elements);
  }

  replaceChildren(...elements) {
    this.children = elements;
  }

  setAttribute(name, value) {
    this.attributes[name] = value;
  }

  addEventListener(type, listener) {
    this.listeners[type] = listener;
  }

  dispatch(type) {
    this.listeners[type]();
  }
}

async function loadProducts(response, storedCart) {
  const products = new MockElement("ul");
  const message = new MockElement("p");
  const search = new MockElement("input");
  const reset = new MockElement("button");
  const cart = new MockElement("ul");
  const summary = new MockElement("p");
  const cartActions = new MockElement("div");
  const storage = new Map();
  if (storedCart !== undefined) {
    storage.set("baram-cart", storedCart);
  }
  const localStorage = {
    getItem(key) {
      return storage.has(key) ? storage.get(key) : null;
    },
    setItem(key, value) {
      storage.set(key, value);
    },
  };
  const elements = {
    "#products": products,
    "#message": message,
    "#search": search,
    "#reset": reset,
    "#cart": cart,
    "#summary": summary,
    "#cart-actions": cartActions,
  };
  const context = {
    document: {
      querySelector(selector) {
        return elements[selector];
      },
      createElement(tagName) {
        return new MockElement(tagName);
      },
    },
    fetch: async () => {
      if (response instanceof Error) {
        throw response;
      }
      return response;
    },
    apiFetch: async () => {
      if (response instanceof Error) {
        throw response;
      }
      return response;
    },
    addItem,
    removeItem,
    setQuantity,
    summarize,
    MAX_QTY,
    MIN_QTY,
    filterProducts,
    loadCart,
    saveCart,
    localStorage,
    RangeError,
    Intl,
    console: { error() {} },
  };

  vm.createContext(context);
  vm.runInContext(appLogic, context);
  await context.showProducts();

  return {
    products,
    message,
    search,
    reset,
    cart,
    summary,
    cartActions,
    storage,
  };
}

test("불러온 상품을 표시하고 상품명 담기 버튼을 만든다", async () => {
  const { products, message } = await loadProducts({
    ok: true,
    json: async () => [
      { id: "P01", name: "머그컵", price: 12000 },
      { id: "P02", name: "무료 상품", price: 0 },
      { id: "P03", name: "잘못된 가격", price: 1.5 },
    ],
  });

  assert.equal(products.tagName, "ul");
  assert.equal(products.children.length, 2);
  assert.equal(products.children[0].children[0].children[2].textContent, "머그컵 담기");
  assert.equal(products.children[1].children[0].children[2].textContent, "무료 상품 담기");
  assert.equal(message.textContent, "");
});

test("HTTP 오류에 상태 번호를 안내한다", async () => {
  const { products, message } = await loadProducts({ ok: false, status: 404 });

  assert.equal(products.children.length, 0);
  assert.equal(
    message.textContent,
    "상품 데이터를 불러오지 못했습니다. (HTTP 404)",
  );
});

test("배열이 아닌 상품 데이터에 형식 오류를 안내한다", async () => {
  const { products, message } = await loadProducts({
    ok: true,
    json: async () => ({ products: [] }),
  });

  assert.equal(products.children.length, 0);
  assert.equal(message.textContent, "상품 데이터 형식이 올바르지 않습니다.");
});

test("유효한 가격만 표시하고 남은 상품이 없으면 안내한다", async () => {
  const { products, message } = await loadProducts({
    ok: true,
    json: async () => [
      { id: "P01", name: "음수 가격", price: -1 },
      { id: "P02", name: "소수 가격", price: 10.5 },
      { id: "P03", name: "문자 가격", price: "1000" },
    ],
  });

  assert.equal(products.children.length, 0);
  assert.equal(message.textContent, "등록된 상품이 없습니다.");
});

test("네트워크 오류에 상품 데이터를 불러오지 못했다고 안내한다", async () => {
  const { products, message } = await loadProducts(new Error("network error"));

  assert.equal(products.children.length, 0);
  assert.equal(message.textContent, "상품 데이터를 불러오지 못했습니다.");
});

test("검색 입력으로 원본 목록을 필터링하고 결과가 없으면 안내한다", async () => {
  const { products, message, search } = await loadProducts({
    ok: true,
    json: async () => [
      { id: "P01", name: "머그컵", price: 12000 },
      { id: "P02", name: "파우치", price: 18000 },
    ],
  });

  search.value = "파우";
  search.dispatch("input");
  assert.equal(products.children.length, 1);
  assert.equal(products.children[0].children[0].children[1].children[0].children[1].children[0].textContent, "파우치");
  assert.equal(message.textContent, "");

  search.value = "없는 상품";
  search.dispatch("input");
  assert.equal(products.children.length, 0);
  assert.equal(
    message.textContent,
    "검색 결과가 없습니다. 검색 초기화를 눌러 전체 상품을 보세요.",
  );
});

test("검색 초기화 버튼으로 원본 상품 전체를 다시 표시한다", async () => {
  const { products, message, search, reset } = await loadProducts({
    ok: true,
    json: async () => [
      { id: "P01", name: "머그컵", price: 12000 },
      { id: "P02", name: "파우치", price: 18000 },
    ],
  });

  search.value = "파우";
  search.dispatch("input");
  search.value = "파우";
  message.textContent = "검색 결과가 없습니다.";
  reset.dispatch("click");

  assert.equal(search.value, "");
  assert.equal(message.textContent, "");
  assert.equal(products.children.length, 2);
});

test("상품 담기 버튼은 상품 정보를 표시하고 수량을 더한다", async () => {
  const { products, message, cart, summary, storage } = await loadProducts({
    ok: true,
    json: async () => [
      { id: "P01", name: "머그컵", price: 12000 },
      { id: "P02", name: "파우치", price: 18000 },
    ],
  });
  const addButton = products.children[0].children[0].children[2];

  assert.equal(storage.has("baram-cart"), false);
  addButton.dispatch("click");
  assert.deepEqual(JSON.parse(storage.get("baram-cart")), [
    { productId: "P01", quantity: 1 },
  ]);
  assert.equal(cart.children.length, 1);
  assert.equal(cart.children[0].children[0].textContent, "머그컵");
  assert.equal(cart.children[0].children[1].textContent, "12,000원");
  assert.equal(cart.children[0].children[2].textContent, "머그컵 수량");
  assert.equal(cart.children[0].children[3].value, "1");
  assert.equal(cart.children[0].children[4].textContent, "머그컵 삭제");
  assert.equal(
    summary.textContent,
    "소계 12,000원 · 배송비 3,000원 · 합계 15,000원",
  );

  addButton.dispatch("click");
  assert.equal(cart.children.length, 1);
  assert.equal(cart.children[0].children[3].value, "2");
  assert.equal(
    summary.textContent,
    "소계 24,000원 · 배송비 3,000원 · 합계 27,000원",
  );
  assert.equal(message.textContent, "");
});

test("홈에서 상품을 바로 담으면 첫 번째 색상을 선택한다", async () => {
  const { products, cart, storage } = await loadProducts({
    ok: true,
    json: async () => [{
      id: "P01",
      name: "머그컵",
      price: 12000,
      options: { color: ["아이보리", "화이트", "그레이"] },
    }],
  });

  products.children[0].children[0].children[2].dispatch("click");

  assert.deepEqual(JSON.parse(storage.get("baram-cart")), [
    { productId: "P01", quantity: 1, color: "아이보리" },
  ]);
  assert.equal(cart.children[0].children[0].textContent, "머그컵 · 아이보리");
});

test("상품을 불러온 뒤 저장된 장바구니를 복원한다", async () => {
  const { message, cart, summary } = await loadProducts(
    {
      ok: true,
      json: async () => [{ id: "P01", name: "머그컵", price: 12000 }],
    },
    JSON.stringify([
      { productId: "P01", quantity: 2 },
      { productId: "P02", quantity: 1 },
    ]),
  );

  assert.equal(cart.children.length, 1);
  assert.equal(cart.children[0].children[3].value, "2");
  assert.equal(
    summary.textContent,
    "소계 24,000원 · 배송비 3,000원 · 합계 27,000원",
  );
  assert.equal(message.textContent, "일부 항목이 올바르지 않아 제외했습니다.");
});

test("장바구니 합계는 배송비 기준에 따라 요약한다", async () => {
  const { products, summary } = await loadProducts({
    ok: true,
    json: async () => [
      { id: "P01", name: "머그컵", price: 12000 },
      { id: "P02", name: "파우치", price: 17000 },
    ],
  });

  products.children[0].children[0].children[2].dispatch("click");
  products.children[1].children[0].children[2].dispatch("click");
  assert.equal(
    summary.textContent,
    "소계 29,000원 · 배송비 3,000원 · 합계 32,000원",
  );

  products.children[0].children[0].children[2].dispatch("click");
  assert.equal(
    summary.textContent,
    "소계 41,000원 · 배송비 0원 · 합계 41,000원",
  );
});

test("수량 입력을 숫자로 변경하고 삭제하면 빈 장바구니를 안내한다", async () => {
  const { products, cart, summary } = await loadProducts({
    ok: true,
    json: async () => [{ id: "P01", name: "머그컵", price: 12000 }],
  });

  products.children[0].children[0].children[2].dispatch("click");
  const quantityInput = cart.children[0].children[3];
  quantityInput.value = "3";
  quantityInput.dispatch("change");
  assert.equal(cart.children[0].children[3].value, "3");

  cart.children[0].children[4].dispatch("click");
  assert.equal(cart.children.length, 0);
  assert.equal(summary.textContent, "장바구니가 비어 있습니다.");
});

test("장바구니가 비었을 때 숨기고 상품이 있으면 주문 링크를 보여준다", async () => {
  const { products, cart, cartActions } = await loadProducts({
    ok: true,
    json: async () => [{ id: "P01", name: "머그컵", price: 12000 }],
  });

  assert.equal(cartActions.children.length, 0);

  products.children[0].children[0].children[2].dispatch("click");
  assert.equal(cartActions.children.length, 1);
  assert.equal(cartActions.children[0].textContent, "주문하기");
  assert.equal(cartActions.children[0].href, "./checkout.html");

  cart.children[0].children[4].dispatch("click");
  assert.equal(cartActions.children.length, 0);
});

test("수량을 1~99 사이로 보정한다", async () => {
  const { products, message, cart } = await loadProducts({
    ok: true,
    json: async () => [{ id: "P01", name: "머그컵", price: 12000 }],
  });

  products.children[0].children[0].children[2].dispatch("click");
  cart.children[0].children[3].value = "-1";
  cart.children[0].children[3].dispatch("change");

  assert.equal(cart.children[0].children[3].value, "1");
  assert.equal(message.textContent, "");

  cart.children[0].children[3].value = "100";
  cart.children[0].children[3].dispatch("change");

  assert.equal(cart.children[0].children[3].value, "99");
  assert.equal(message.textContent, "");
});

test("소수 수량 입력은 소수점 이하를 버리고 정수로 처리한다", async () => {
  const { message, cart, storage } = await loadProducts({
    ok: true,
    json: async () => [{ id: "P01", name: "머그컵", price: 12000 }],
  }, JSON.stringify([{ productId: "P01", quantity: 3 }]));

  cart.children[0].children[3].value = "1.5";
  cart.children[0].children[3].dispatch("change");
  assert.equal(cart.children[0].children[3].value, "1");

  cart.children[0].children[3].value = "2.5";
  cart.children[0].children[3].dispatch("change");
  assert.equal(cart.children[0].children[3].value, "2");

  cart.children[0].children[3].value = "3.5";
  cart.children[0].children[3].dispatch("change");
  assert.equal(cart.children[0].children[3].value, "3");
  assert.deepEqual(JSON.parse(storage.get("baram-cart")), [
    { productId: "P01", quantity: 3 },
  ]);
  assert.equal(message.textContent, "");
});
