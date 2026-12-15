import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";
import { filterProducts } from "./search.js";

const appSource = await readFile(new URL("./app.js", import.meta.url), "utf8");
const appLogic = appSource
  .replace(/^import \{ filterProducts \} from "\.\/search\.js";\r?\n/m, "")
  .replace(/\nshowProducts\(\);\s*$/, "");
assert.notEqual(appLogic, appSource, "expected the app bootstrap and import");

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

async function loadProducts(response) {
  const products = new MockElement("ul");
  const message = new MockElement("p");
  const search = new MockElement("input");
  const reset = new MockElement("button");
  const elements = {
    "#products": products,
    "#message": message,
    "#search": search,
    "#reset": reset,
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
    filterProducts,
    Intl,
    console: { error() {} },
  };

  vm.createContext(context);
  vm.runInContext(appLogic, context);
  await context.showProducts();

  return { products, message, search, reset };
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
  assert.equal(products.children[0].children[0].children[1].children[0].children[1].textContent, "파우치");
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
