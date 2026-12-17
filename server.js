import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { readFile, rename, writeFile, mkdir } from "node:fs/promises";
import { dirname, extname, isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isValidQuantity, summarize, toLines } from "./cart.js";

const ROOT_DIR = dirname(fileURLToPath(import.meta.url));
const PRODUCTS_FILE = resolve(ROOT_DIR, "products.json");
const ORDERS_FILE = resolve(ROOT_DIR, "data", "orders.json");
const MAX_BODY_BYTES = 16 * 1024;
const PUBLIC_ASSETS = new Set([
  "index.html",
  "checkout.html",
  "style.css",
  "app.js",
  "checkout.js",
  "cart.js",
  "search.js",
  "storage.js",
  "products.json",
  "images/hero.png",
  "images/mug.png",
  "images/notebook.png",
  "images/pouch.png",
  "images/products/mug.png",
  "images/products/notebook.png",
  "images/products/pouch.png",
]);
const CONTENT_TYPES = new Map([
  [".html", "text/html; charset=utf-8"],
  [".css", "text/css; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"],
  [".json", "application/json; charset=utf-8"],
  [".png", "image/png"],
]);

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function sendJson(response, status, body) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  response.end(JSON.stringify(body));
}

async function readJsonBody(request) {
  const contentLength = Number(request.headers["content-length"]);
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    throw new HttpError(413, "주문 정보가 너무 큽니다.");
  }

  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) {
      throw new HttpError(413, "주문 정보가 너무 큽니다.");
    }
    chunks.push(chunk);
  }

  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new HttpError(400, "주문 정보 형식이 올바르지 않습니다.");
  }
}

function requiredText(value, label, maxLength) {
  if (typeof value !== "string") {
    throw new HttpError(400, `${label}을(를) 입력해 주세요.`);
  }

  const text = value.trim();
  if (!text || text.length > maxLength) {
    throw new HttpError(400, `${label}은(는) 1~${maxLength}자로 입력해 주세요.`);
  }
  return text;
}

async function readOrders(filePath) {
  try {
    const orders = JSON.parse(await readFile(filePath, "utf8"));
    if (!Array.isArray(orders)) {
      throw new Error("저장된 주문 데이터가 배열이 아닙니다.");
    }
    return orders;
  } catch (error) {
    if (error.code === "ENOENT") {
      return [];
    }
    throw error;
  }
}

function createOrderSaver(filePath) {
  let queue = Promise.resolve();

  return (order) => {
    const save = queue.then(async () => {
      const orders = await readOrders(filePath);
      orders.push(order);
      await mkdir(dirname(filePath), { recursive: true });

      const temporaryPath = `${filePath}.${process.pid}.tmp`;
      await writeFile(temporaryPath, JSON.stringify(orders, null, 2), {
        encoding: "utf8",
        mode: 0o600,
      });
      await rename(temporaryPath, filePath);
    });

    queue = save.catch(() => {});
    return save;
  };
}

async function serveStatic(request, response, pathname) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    sendJson(response, 405, { error: "지원하지 않는 요청입니다." });
    return;
  }

  let decodedPath;
  try {
    decodedPath = decodeURIComponent(pathname);
  } catch {
    sendJson(response, 400, { error: "주소 형식이 올바르지 않습니다." });
    return;
  }

  const relativePath = decodedPath === "/"
    ? "index.html"
    : decodedPath.replace(/^\/+/, "");
  const normalizedPath = relativePath.replace(/\\/g, "/");
  const assetPath = resolve(ROOT_DIR, ...normalizedPath.split("/"));
  const resolvedRelativePath = resolve(ROOT_DIR, assetPath)
    .slice(ROOT_DIR.length)
    .replace(/^[/\\]+/, "")
    .replace(/\\/g, "/");

  if (
    !PUBLIC_ASSETS.has(resolvedRelativePath) ||
    isAbsolute(resolvedRelativePath) ||
    resolvedRelativePath.startsWith("..")
  ) {
    sendJson(response, 404, { error: "페이지를 찾을 수 없습니다." });
    return;
  }

  try {
    const content = await readFile(assetPath);
    response.writeHead(200, {
      "Content-Type": CONTENT_TYPES.get(extname(assetPath)) ?? "application/octet-stream",
      "Cache-Control": "no-cache",
    });
    response.end(request.method === "HEAD" ? undefined : content);
  } catch (error) {
    if (error.code === "ENOENT") {
      sendJson(response, 404, { error: "페이지를 찾을 수 없습니다." });
      return;
    }
    throw error;
  }
}

async function handleOrder(request, response, products, saveOrder) {
  if (request.method !== "POST") {
    response.setHeader("Allow", "POST");
    sendJson(response, 405, { error: "주문 저장은 POST 요청만 가능합니다." });
    return;
  }

  const contentType = request.headers["content-type"]?.split(";")[0].trim();
  if (contentType !== "application/json") {
    sendJson(response, 415, { error: "주문 정보는 JSON 형식으로 보내 주세요." });
    return;
  }

  const body = await readJsonBody(request);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new HttpError(400, "주문 정보 형식이 올바르지 않습니다.");
  }

  const customer = body.customer;
  if (!customer || typeof customer !== "object" || Array.isArray(customer)) {
    throw new HttpError(400, "주문자 정보를 확인해 주세요.");
  }

  const cleanCustomer = {
    name: requiredText(customer.name, "이름", 80),
    phone: requiredText(customer.phone, "연락처", 30),
    address: requiredText(customer.address, "주소", 200),
  };

  if (
    !Array.isArray(body.items) ||
    body.items.length === 0 ||
    body.items.length > products.length
  ) {
    throw new HttpError(400, "주문 상품을 확인해 주세요.");
  }

  const productCatalog = new Map(products.map((product) => [product.id, product]));
  const seenProductIds = new Set();
  const cart = body.items.map((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      throw new HttpError(400, "주문 상품 형식이 올바르지 않습니다.");
    }
    const product = productCatalog.get(item.productId);
    if (!product || seenProductIds.has(item.productId)) {
      throw new HttpError(400, "주문 상품을 확인해 주세요.");
    }
    if (!isValidQuantity(item.quantity)) {
      throw new HttpError(400, "상품 수량은 1~99 사이의 정수여야 합니다.");
    }
    seenProductIds.add(item.productId);
    return { productId: product.id, quantity: item.quantity };
  });

  const totals = summarize(cart, products);
  const order = {
    id: randomUUID(),
    createdAt: new Date().toISOString(),
    customer: cleanCustomer,
    items: toLines(cart, products).map((line) => ({
      productId: line.productId,
      name: line.name,
      unitPrice: line.price,
      quantity: line.qty,
      lineTotal: line.price * line.qty,
    })),
    totals,
  };

  await saveOrder(order);
  sendJson(response, 201, {
    id: order.id,
    createdAt: order.createdAt,
    customer: order.customer,
    items: order.items,
    totals: order.totals,
  });
}

export async function createShopServer({
  ordersFile = ORDERS_FILE,
  productsFile = PRODUCTS_FILE,
} = {}) {
  const products = JSON.parse(await readFile(productsFile, "utf8"));
  if (
    !Array.isArray(products) ||
    products.some(
      (product) =>
        !product ||
        typeof product.id !== "string" ||
        typeof product.name !== "string" ||
        !Number.isInteger(product.price) ||
        product.price < 0,
    )
  ) {
    throw new Error("상품 데이터 형식이 올바르지 않습니다.");
  }

  const saveOrder = createOrderSaver(ordersFile);
  return createServer(async (request, response) => {
    try {
      const url = new URL(request.url, "http://localhost");
      if (url.pathname === "/api/orders") {
        await handleOrder(request, response, products, saveOrder);
        return;
      }
      if (url.pathname.startsWith("/api/")) {
        sendJson(response, 404, { error: "API를 찾을 수 없습니다." });
        return;
      }
      await serveStatic(request, response, url.pathname);
    } catch (error) {
      if (error instanceof HttpError) {
        sendJson(response, error.status, { error: error.message });
        return;
      }
      console.error("요청을 처리하지 못했습니다.", error);
      sendJson(response, 500, { error: "서버에서 요청을 처리하지 못했습니다." });
    }
  });
}

const isMainModule =
  process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMainModule) {
  const port = Number(process.env.PORT || 8080);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PORT는 1~65535 사이의 정수여야 합니다.");
  }

  const server = await createShopServer();
  server.on("error", (error) => {
    console.error(`로컬 서버를 시작하지 못했습니다. 포트 ${port}를 확인해 주세요.`, error);
    process.exitCode = 1;
  });
  server.listen(port, "127.0.0.1", () => {
    console.log(`바람상점 로컬 서버: http://127.0.0.1:${port}`);
    console.log("저장된 주문은 data/orders.json에 기록됩니다.");
  });
}
