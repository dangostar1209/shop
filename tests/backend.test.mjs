import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createShopServer } from "../server.js";

async function startTestServer(t) {
  const directory = await mkdtemp(join(tmpdir(), "baram-shop-test-"));
  const ordersFile = join(directory, "orders.json");
  const server = await createShopServer({ ordersFile });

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

  return {
    baseUrl: `http://127.0.0.1:${server.address().port}`,
    ordersFile,
  };
}

function orderRequest(items) {
  return {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      customer: {
        name: "테스트 사용자",
        phone: "010-0000-0000",
        address: "테스트 주소",
      },
      items,
      totals: { payable: 1 },
    }),
  };
}

test("주문을 저장하고 서버 기준 상품 가격으로 합계를 계산한다", async (t) => {
  const { baseUrl, ordersFile } = await startTestServer(t);
  const response = await fetch(`${baseUrl}/api/orders`, orderRequest([
    { productId: "P01", quantity: 2 },
    { productId: "P03", quantity: 1 },
  ]));
  const result = await response.json();
  const savedOrders = JSON.parse(await readFile(ordersFile, "utf8"));

  assert.equal(response.status, 201);
  assert.equal(typeof result.id, "string");
  assert.deepEqual(result.customer, {
    name: "테스트 사용자",
    phone: "010-0000-0000",
    address: "테스트 주소",
  });
  assert.deepEqual(result.items[0], {
    productId: "P01",
    name: "머그컵",
    unitPrice: 12000,
    quantity: 2,
    lineTotal: 24000,
  });
  assert.deepEqual(result.totals, {
    subtotal: 29000,
    discount: 0,
    shipping: 3000,
    payable: 32000,
  });
  assert.equal(savedOrders.length, 1);
  assert.deepEqual(savedOrders[0].customer, {
    name: "테스트 사용자",
    phone: "010-0000-0000",
    address: "테스트 주소",
  });
  assert.equal(savedOrders[0].items[0].unitPrice, 12000);
  assert.deepEqual(savedOrders[0].totals, result.totals);
});

test("잘못된 수량은 거절하고 주문 파일을 만들지 않는다", async (t) => {
  const { baseUrl, ordersFile } = await startTestServer(t);
  const response = await fetch(
    `${baseUrl}/api/orders`,
    orderRequest([{ productId: "P01", quantity: 1.5 }]),
  );
  const result = await response.json();

  assert.equal(response.status, 400);
  assert.match(result.error, /1~99 사이의 정수/);
  await assert.rejects(readFile(ordersFile), { code: "ENOENT" });
});

test("주문서 페이지를 제공하되 저장 파일 경로는 공개하지 않는다", async (t) => {
  const { baseUrl } = await startTestServer(t);
  const checkoutResponse = await fetch(`${baseUrl}/checkout.html`);
  const privateFileResponse = await fetch(`${baseUrl}/data/orders.json`);

  assert.equal(checkoutResponse.status, 200);
  const checkoutPage = await checkoutResponse.text();
  assert.match(checkoutPage, /주문하기/);
  assert.match(checkoutPage, /주문이 완료되었습니다/);
  assert.equal(privateFileResponse.status, 404);
});
