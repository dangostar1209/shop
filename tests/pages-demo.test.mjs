import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { webcrypto } from "node:crypto";
import { fileURLToPath } from "node:url";
import test from "node:test";

const storageValues = new Map();
const requestedFiles = [];
Object.defineProperty(globalThis, "location", {
  configurable: true,
  value: { hostname: "demo.github.io", origin: "https://demo.github.io" },
});
Object.defineProperty(globalThis, "crypto", {
  configurable: true,
  value: webcrypto,
});
Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  value: {
    getItem(key) {
      return storageValues.get(key) ?? null;
    },
    setItem(key, value) {
      storageValues.set(key, String(value));
    },
    removeItem(key) {
      storageValues.delete(key);
    },
  },
});
globalThis.fetch = async (input) => {
  const url = new URL(input);
  assert.equal(url.protocol, "file:");
  requestedFiles.push(url.href);
  return new Response(await readFile(fileURLToPath(url)), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
};

const { apiFetch } = await import("../api.js?pages-demo-test");

async function request(path, method = "GET", body) {
  const response = await apiFetch(path, {
    method,
    ...(body === undefined
      ? {}
      : {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }),
  });
  return { response, result: await response.json() };
}

test("GitHub Pages demo supports local registration, favorites, orders, and reviews", async () => {
  const username = "pages.demo";
  const password = "local-demo-password";
  const duplicateCheck = await request("/api/auth/check-username", "POST", { username });
  assert.equal(duplicateCheck.result.available, true);

  const registration = await request("/api/auth/register", "POST", { username, password });
  assert.equal(registration.response.status, 201);

  const duplicate = await request("/api/auth/check-username", "POST", { username });
  assert.equal(duplicate.result.available, false);

  const storedUsers = JSON.parse(storageValues.get("baram-pages-demo-users"));
  assert.equal("password" in storedUsers[0], false);
  assert.ok(storedUsers[0].passwordHash);

  const logout = await request("/api/auth/logout", "POST");
  assert.equal(logout.response.status, 200);
  const loggedOut = await request("/api/auth/me");
  assert.equal(loggedOut.response.status, 401);
  const login = await request("/api/auth/login", "POST", { username, password });
  assert.equal(login.response.status, 200);

  const favorite = await request("/api/favorites", "POST", { productId: "P01" });
  assert.equal(favorite.response.status, 201);
  const favorites = await request("/api/favorites");
  assert.deepEqual(favorites.result.favorites.map((product) => product.id), ["P01"]);

  const order = await request("/api/orders", "POST", {
    customer: { name: "테스트", phone: "010-0000-0000", address: "테스트 주소" },
    paymentMethod: "card",
    items: [{ productId: "P01", quantity: 1, color: "화이트" }],
  });
  assert.equal(order.response.status, 201);
  assert.equal(order.result.items[0].color, "화이트");

  const account = await request("/api/account");
  assert.equal(account.result.orders.length, 1);
  assert.equal(account.result.orders[0].items[0].color, "화이트");

  const review = await request("/api/reviews", "POST", {
    productId: "P01",
    rating: 5,
    body: "테스트 리뷰",
  });
  assert.equal(review.response.status, 201);
  const reviews = await request("/api/reviews?productId=P01");
  assert.equal(reviews.result.reviewCount, 1);
  assert.equal(reviews.result.canReview, true);
  assert.ok(requestedFiles.every((file) => file.endsWith("/products.json")));
});
