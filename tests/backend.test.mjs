import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createDatabase } from "../database.js";
import { createShopServer } from "../server.js";

async function startTestServer(t, legacyOrders = []) {
  const directory = await mkdtemp(join(tmpdir(), "baram-shop-test-"));
  const databaseFile = join(directory, "shop.sqlite");
  const legacyOrdersFile = join(directory, "orders.json");
  await writeFile(legacyOrdersFile, JSON.stringify(legacyOrders));
  const server = await createShopServer({ databaseFile, legacyOrdersFile });

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });

  t.after(async () => {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    await rm(directory, { recursive: true, force: true });
  });

  return `http://127.0.0.1:${server.address().port}`;
}

function jsonRequest(method, body, cookie) {
  return {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(cookie ? { Cookie: cookie } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  };
}

async function register(baseUrl, username) {
  const response = await fetch(
    `${baseUrl}/api/auth/register`,
    jsonRequest("POST", { username, password: "test-password-123" }),
  );
  const result = await response.json();
  assert.equal(response.status, 201);
  return {
    cookie: response.headers.get("set-cookie").split(";")[0],
    user: result.user,
  };
}

function orderBody(items, paymentMethod = "card") {
  return {
    customer: {
      name: "로컬 테스트",
      phone: "010-1111-2222",
      address: "테스트 주소",
    },
    paymentMethod,
    items: items.map((item) => ({ color: "아이보리", ...item })),
    totals: { payable: 1 },
  };
}

test("기존 주문 항목을 보존하면서 색상 열을 추가한다", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "baram-shop-migration-test-"));
  const databaseFile = join(directory, "shop.sqlite");
  const oldDatabase = new DatabaseSync(databaseFile);
  oldDatabase.exec(`
    CREATE TABLE orders (
      id TEXT PRIMARY KEY,
      user_id INTEGER,
      created_at TEXT NOT NULL,
      customer_name TEXT NOT NULL,
      customer_phone TEXT NOT NULL,
      customer_address TEXT NOT NULL,
      payment_method TEXT NOT NULL,
      subtotal INTEGER NOT NULL,
      shipping INTEGER NOT NULL,
      payable INTEGER NOT NULL,
      status TEXT NOT NULL
    );
    CREATE TABLE order_items (
      order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      product_id TEXT NOT NULL,
      name TEXT NOT NULL,
      unit_price INTEGER NOT NULL,
      quantity INTEGER NOT NULL,
      line_total INTEGER NOT NULL,
      PRIMARY KEY (order_id, product_id)
    );
    INSERT INTO orders VALUES (
      'old-order', NULL, '2025-01-01T00:00:00.000Z', '이름', '010-0000-0000',
      '주소', '카드 결제', 12000, 3000, 15000, '기존 주문'
    );
    INSERT INTO order_items VALUES ('old-order', 'P01', '머그컵', 12000, 1, 12000);
  `);
  oldDatabase.close();
  t.after(() => rm(directory, { recursive: true, force: true }));

  const database = createDatabase({
    databaseFile,
    legacyOrdersFile: join(directory, "missing-orders.json"),
  });
  const migratedItem = { ...database.prepare(
    "SELECT order_id, product_id, color, name, quantity FROM order_items",
  ).get() };
  database.close();

  assert.deepEqual(migratedItem, {
    order_id: "old-order",
    product_id: "P01",
    color: "",
    name: "머그컵",
    quantity: 1,
  });
});

test("계정에 연결된 주문만 마이페이지에 표시한다", async (t) => {
  const legacyOrder = {
    id: "legacy-order",
    createdAt: "2025-01-01T00:00:00.000Z",
    customer: {
      name: "기존 익명 주문",
      phone: "010-0000-0000",
      address: "기존 주소",
    },
    paymentMethod: "카드 결제",
    items: [{
      productId: "P01",
      name: "머그컵",
      unitPrice: 12000,
      quantity: 1,
      lineTotal: 12000,
    }],
    totals: { subtotal: 12000, shipping: 3000, payable: 15000 },
  };
  const baseUrl = await startTestServer(t, [legacyOrder]);
  const firstUser = await register(baseUrl, "shopper.one");
  const secondUser = await register(baseUrl, "shopper.two");

  const orderResponse = await fetch(
    `${baseUrl}/api/orders`,
    jsonRequest("POST", orderBody([
      { productId: "P01", quantity: 2, color: "아이보리" },
      { productId: "P01", quantity: 1, color: "화이트" },
      { productId: "P03", quantity: 1, color: "그레이" },
    ]), firstUser.cookie),
  );
  const order = await orderResponse.json();
  assert.equal(orderResponse.status, 201);
  assert.equal(order.paymentMethod, "카드 결제");
  assert.equal(order.totals.subtotal, 41000);
  assert.equal(order.totals.payable, 41000);
  assert.equal(order.items[0].color, "아이보리");
  assert.equal(order.items[1].color, "화이트");

  const firstAccountResponse = await fetch(
    `${baseUrl}/api/account`,
    { headers: { Cookie: firstUser.cookie } },
  );
  const firstAccount = await firstAccountResponse.json();
  assert.equal(firstAccount.orders.length, 1);
  assert.equal(firstAccount.orders[0].id, order.id);
  assert.equal(firstAccount.orders[0].items.length, 3);
  assert.equal(firstAccount.orders[0].items[1].color, "화이트");

  const secondAccountResponse = await fetch(
    `${baseUrl}/api/account`,
    { headers: { Cookie: secondUser.cookie } },
  );
  const secondAccount = await secondAccountResponse.json();
  assert.equal(secondAccount.orders.length, 0);
  assert.equal(secondAccount.orders.some((item) => item.id === legacyOrder.id), false);
});

test("회원가입, 중복 확인, 로그인과 로그아웃을 처리한다", async (t) => {
  const baseUrl = await startTestServer(t);
  const firstUser = await register(baseUrl, "test.user");

  const duplicate = await fetch(
    `${baseUrl}/api/auth/check-username`,
    jsonRequest("POST", { username: "test.user" }),
  );
  assert.deepEqual(await duplicate.json(), { available: false });

  const login = await fetch(
    `${baseUrl}/api/auth/login`,
    jsonRequest("POST", { username: "test.user", password: "test-password-123" }),
  );
  assert.equal(login.status, 200);
  assert.ok(login.headers.get("set-cookie").includes("HttpOnly"));

  const me = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { Cookie: firstUser.cookie },
  });
  assert.deepEqual(await me.json(), { user: firstUser.user });

  const logout = await fetch(
    `${baseUrl}/api/auth/logout`,
    jsonRequest("POST", {}),
  );
  assert.equal(logout.status, 200);
});

test("찜 목록은 로그인한 회원별로 분리한다", async (t) => {
  const baseUrl = await startTestServer(t);
  const firstUser = await register(baseUrl, "favorite.one");
  const secondUser = await register(baseUrl, "favorite.two");

  const addFavorite = await fetch(
    `${baseUrl}/api/favorites`,
    jsonRequest("POST", { productId: "P01" }, firstUser.cookie),
  );
  assert.equal(addFavorite.status, 201);

  const firstFavoritesResponse = await fetch(`${baseUrl}/api/favorites`, {
    headers: { Cookie: firstUser.cookie },
  });
  const firstFavorites = await firstFavoritesResponse.json();
  assert.deepEqual(firstFavorites.favorites.map((product) => product.id), ["P01"]);

  const secondFavoritesResponse = await fetch(`${baseUrl}/api/favorites`, {
    headers: { Cookie: secondUser.cookie },
  });
  const secondFavorites = await secondFavoritesResponse.json();
  assert.deepEqual(secondFavorites.favorites, []);
});

test("구매한 회원만 리뷰를 작성·수정·삭제할 수 있다", async (t) => {
  const baseUrl = await startTestServer(t);
  const buyer = await register(baseUrl, "review.buyer");
  const otherUser = await register(baseUrl, "review.other");
  const reviewBody = { productId: "P01", rating: 5, body: "테스트 리뷰입니다." };

  const beforePurchase = await fetch(
    `${baseUrl}/api/reviews`,
    jsonRequest("POST", reviewBody, buyer.cookie),
  );
  assert.equal(beforePurchase.status, 403);

  const orderResponse = await fetch(
    `${baseUrl}/api/orders`,
    jsonRequest("POST", orderBody([{ productId: "P01", quantity: 1 }]), buyer.cookie),
  );
  assert.equal(orderResponse.status, 201);

  const createReview = await fetch(
    `${baseUrl}/api/reviews`,
    jsonRequest("POST", reviewBody, buyer.cookie),
  );
  assert.equal(createReview.status, 201);

  const reviewsResponse = await fetch(
    `${baseUrl}/api/reviews?productId=P01`,
    { headers: { Cookie: buyer.cookie } },
  );
  const reviews = await reviewsResponse.json();
  assert.equal(reviews.canReview, true);
  assert.equal(reviews.reviewCount, 1);
  assert.equal(reviews.averageRating, 5);
  assert.equal(typeof reviews.myReviewId, "number");

  const forbiddenDelete = await fetch(
    `${baseUrl}/api/reviews/${reviews.myReviewId}`,
    { method: "DELETE", headers: { Cookie: otherUser.cookie } },
  );
  assert.equal(forbiddenDelete.status, 404);

  const updateReview = await fetch(
    `${baseUrl}/api/reviews/${reviews.myReviewId}`,
    jsonRequest("PATCH", { rating: 4, body: "수정한 리뷰입니다." }, buyer.cookie),
  );
  assert.equal(updateReview.status, 200);
  const deleteReview = await fetch(
    `${baseUrl}/api/reviews/${reviews.myReviewId}`,
    { method: "DELETE", headers: { Cookie: buyer.cookie } },
  );
  assert.equal(deleteReview.status, 200);
});

test("잘못된 주문을 거절하고 로컬 회원 페이지를 제공한다", async (t) => {
  const baseUrl = await startTestServer(t);
  const invalidOrder = await fetch(
    `${baseUrl}/api/orders`,
    jsonRequest("POST", orderBody([{ productId: "P01", quantity: 1.5 }])),
  );
  assert.equal(invalidOrder.status, 400);
  assert.match((await invalidOrder.json()).error, /1~99 사이의 정수/);

  const invalidColor = await fetch(
    `${baseUrl}/api/orders`,
    jsonRequest("POST", orderBody([
      { productId: "P01", quantity: 1, color: "파란색" },
    ])),
  );
  assert.equal(invalidColor.status, 400);
  assert.equal((await invalidColor.json()).error, "상품 색상을 선택해 주세요.");

  const missingColor = await fetch(
    `${baseUrl}/api/orders`,
    jsonRequest("POST", {
      ...orderBody([]),
      items: [{ productId: "P01", quantity: 1 }],
    }),
  );
  assert.equal(missingColor.status, 400);
  assert.equal((await missingColor.json()).error, "상품 색상을 선택해 주세요.");

  const pageResponse = await fetch(`${baseUrl}/signup.html`);
  assert.equal(pageResponse.status, 200);
  assert.match(await pageResponse.text(), /회원가입/);
  const whiteNotebookImage = await fetch(`${baseUrl}/images/products/notebook-white.png`);
  const grayNotebookImage = await fetch(`${baseUrl}/images/products/notebook-gray.png`);
  const whiteMugImage = await fetch(`${baseUrl}/images/products/mug-white.png`);
  const grayMugImage = await fetch(`${baseUrl}/images/products/mug-gray.png`);
  const whitePouchImage = await fetch(`${baseUrl}/images/products/pouch-white.png`);
  const ivoryPouchImage = await fetch(`${baseUrl}/images/products/pouch-ivory.png`);
  assert.equal(whiteNotebookImage.status, 200);
  assert.equal(grayNotebookImage.status, 200);
  assert.equal(whiteMugImage.status, 200);
  assert.equal(grayMugImage.status, 200);
  assert.equal(whitePouchImage.status, 200);
  assert.equal(ivoryPouchImage.status, 200);

  const privateFileResponse = await fetch(`${baseUrl}/data/orders.json`);
  assert.equal(privateFileResponse.status, 404);
});
