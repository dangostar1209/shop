import { createHash, randomBytes, scrypt, timingSafeEqual, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { promisify } from "node:util";
import { dirname, extname, isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createDatabase } from "./database.js";
import { isValidQuantity, summarize, toLines } from "./cart.js";

const ROOT_DIR = dirname(fileURLToPath(import.meta.url));
const PRODUCTS_FILE = resolve(ROOT_DIR, "products.json");
const ORDERS_FILE = resolve(ROOT_DIR, "data", "orders.json");
const DATABASE_FILE = resolve(ROOT_DIR, "data", "shop.sqlite");
const MAX_BODY_BYTES = 20 * 1024;
const SESSION_COOKIE = "baram_session";
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const PASSWORD_HASH_BYTES = 64;
const scryptAsync = promisify(scrypt);
const PAYMENT_METHODS = new Map([
  ["card", "카드 결제"],
  ["bank-transfer", "무통장 입금 (현금)"],
]);
const PUBLIC_ASSETS = new Set([
  "index.html",
  "checkout.html",
  "product.html",
  "favorites.html",
  "signup.html",
  "login.html",
  "mypage.html",
  "style.css",
  "app.js",
  "checkout.js",
  "product.js",
  "favorites.js",
  "signup.js",
  "login.js",
  "mypage.js",
  "auth-ui.js",
  "api.js",
  "cart.js",
  "search.js",
  "storage.js",
  "products.json",
  "images/hero.png",
  "images/mug.png",
  "images/notebook.png",
  "images/pouch.png",
  "images/products/mug.png",
  "images/products/mug-white.png",
  "images/products/mug-gray.png",
  "images/products/notebook.png",
  "images/products/notebook-white.png",
  "images/products/notebook-gray.png",
  "images/products/pouch.png",
  "images/products/pouch-white.png",
  "images/products/pouch-ivory.png",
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

function sendJson(response, status, body, headers = {}) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    ...headers,
  });
  response.end(JSON.stringify(body));
}

async function readJsonBody(request) {
  const contentType = request.headers["content-type"]?.split(";")[0].trim();
  if (contentType !== "application/json") {
    throw new HttpError(415, "요청 정보는 JSON 형식으로 보내 주세요.");
  }

  const contentLength = Number(request.headers["content-length"]);
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    throw new HttpError(413, "요청 정보가 너무 큽니다.");
  }

  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) {
      throw new HttpError(413, "요청 정보가 너무 큽니다.");
    }
    chunks.push(chunk);
  }

  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new HttpError(400, "요청 정보 형식이 올바르지 않습니다.");
  }
}

function requireObject(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new HttpError(400, "요청 정보 형식이 올바르지 않습니다.");
  }
  return body;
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

function normalizeUsername(value) {
  const username = requiredText(value, "아이디", 30);
  if (!/^[A-Za-z0-9._-]{3,30}$/.test(username)) {
    throw new HttpError(400, "아이디는 영문, 숫자, 점, 밑줄, 하이픈으로 3~30자 입력해 주세요.");
  }
  return username;
}

function validatePassword(value) {
  if (typeof value !== "string" || value.length < 8 || value.length > 128) {
    throw new HttpError(400, "비밀번호는 8~128자로 입력해 주세요.");
  }
  return value;
}

function safeUser(user) {
  return {
    id: user.id,
    username: user.username,
    name: user.name,
    phone: user.phone,
    address: user.address,
  };
}

async function hashPassword(password, salt = randomBytes(16)) {
  const digest = await scryptAsync(password, salt, PASSWORD_HASH_BYTES, {
    N: 16384,
    r: 8,
    p: 1,
    maxmem: 64 * 1024 * 1024,
  });
  return {
    salt: salt.toString("hex"),
    hash: Buffer.from(digest).toString("hex"),
  };
}

async function passwordMatches(password, user) {
  const salt = Buffer.from(user.password_salt, "hex");
  const expected = Buffer.from(user.password_hash, "hex");
  const digest = Buffer.from(
    await scryptAsync(password, salt, PASSWORD_HASH_BYTES, {
      N: 16384,
      r: 8,
      p: 1,
      maxmem: 64 * 1024 * 1024,
    }),
  );
  return expected.length === digest.length && timingSafeEqual(expected, digest);
}

function getCookie(request, name) {
  const cookies = request.headers.cookie?.split(";") ?? [];
  const cookie = cookies
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`));
  return cookie ? cookie.slice(name.length + 1) : null;
}

function hashSessionToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

function getCurrentUser(request, database) {
  const token = getCookie(request, SESSION_COOKIE);
  if (!token || !/^[A-Za-z0-9_-]{40,50}$/.test(token)) {
    return null;
  }

  const tokenHash = hashSessionToken(token);
  const row = database.prepare(`
    SELECT u.id, u.username, u.name, u.phone, u.address, s.token_hash
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ? AND s.expires_at > ?
  `).get(tokenHash, Date.now());

  return row ? { ...row, sessionHash: tokenHash } : null;
}

function requireUser(request, database) {
  const user = getCurrentUser(request, database);
  if (!user) {
    throw new HttpError(401, "이 기능을 이용하려면 로그인해 주세요.");
  }
  return user;
}

function issueSession(database, response, userId) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = Date.now() + SESSION_TTL_MS;
  database.prepare(
    "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)",
  ).run(hashSessionToken(token), userId, expiresAt);
  response.setHeader(
    "Set-Cookie",
    `${SESSION_COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_TTL_MS / 1000}`,
  );
}

function clearSession(request, response, database) {
  const token = getCookie(request, SESSION_COOKIE);
  if (token) {
    database.prepare("DELETE FROM sessions WHERE token_hash = ?")
      .run(hashSessionToken(token));
  }
  response.setHeader(
    "Set-Cookie",
    `${SESSION_COOKIE}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0`,
  );
}

function requireMethod(request, method) {
  if (request.method !== method) {
    throw new HttpError(405, "지원하지 않는 요청입니다.");
  }
}

function findProduct(productId, productCatalog) {
  const product = productCatalog.get(productId);
  if (!product) {
    throw new HttpError(404, "상품을 찾을 수 없습니다.");
  }
  return product;
}

function getAccountOrders(database, userId) {
  const orders = database.prepare(`
    SELECT id, created_at, payment_method, subtotal, shipping, payable, status
    FROM orders
    WHERE user_id = ?
    ORDER BY created_at DESC
  `).all(userId);
  const getItems = database.prepare(`
    SELECT product_id AS productId, color, name, unit_price AS unitPrice,
      quantity, line_total AS lineTotal
    FROM order_items
    WHERE order_id = ?
  `);
  return orders.map((order) => ({
    id: order.id,
    createdAt: order.created_at,
    paymentMethod: order.payment_method,
    subtotal: order.subtotal,
    shipping: order.shipping,
    payable: order.payable,
    status: order.status,
    items: getItems.all(order.id),
  }));
}

function getAccountReviews(database, userId, productCatalog) {
  return database.prepare(`
    SELECT id, product_id AS productId, rating, body, created_at AS createdAt,
      updated_at AS updatedAt
    FROM reviews
    WHERE user_id = ?
    ORDER BY updated_at DESC
  `).all(userId).map((review) => ({
    ...review,
    productName: productCatalog.get(review.productId)?.name ?? "상품 정보 없음",
  }));
}

function getFavoriteProducts(database, userId, productCatalog) {
  return database.prepare(
    "SELECT product_id FROM favorites WHERE user_id = ? ORDER BY created_at DESC",
  ).all(userId).map(({ product_id: productId }) => productCatalog.get(productId))
    .filter(Boolean);
}

function getAccountData(database, user, productCatalog) {
  return {
    user: safeUser(user),
    orders: getAccountOrders(database, user.id),
    favorites: getFavoriteProducts(database, user.id, productCatalog),
    reviews: getAccountReviews(database, user.id, productCatalog),
  };
}

function verifyPurchase(database, userId, productId) {
  const order = database.prepare(`
    SELECT o.id
    FROM orders o
    JOIN order_items i ON i.order_id = o.id
    WHERE o.user_id = ? AND i.product_id = ?
    ORDER BY o.created_at DESC
    LIMIT 1
  `).get(userId, productId);
  if (!order) {
    throw new HttpError(403, "해당 상품을 주문한 회원만 리뷰를 작성할 수 있습니다.");
  }
  return order.id;
}

function getPublicReviews(database, productId, productCatalog, user) {
  findProduct(productId, productCatalog);
  const rows = database.prepare(`
    SELECT r.id, r.rating, r.body, r.created_at AS createdAt, u.username
    FROM reviews r
    JOIN users u ON u.id = r.user_id
    WHERE r.product_id = ?
    ORDER BY r.created_at DESC
  `).all(productId);
  const average = rows.length
    ? rows.reduce((sum, review) => sum + review.rating, 0) / rows.length
    : null;
  const myReview = user
    ? database.prepare(
        "SELECT id FROM reviews WHERE user_id = ? AND product_id = ?",
      ).get(user.id, productId)
    : null;
  const canReview = user
    ? Boolean(database.prepare(`
        SELECT 1
        FROM orders o
        JOIN order_items i ON i.order_id = o.id
        WHERE o.user_id = ? AND i.product_id = ?
        LIMIT 1
      `).get(user.id, productId))
    : false;
  return {
    averageRating: average,
    reviewCount: rows.length,
    reviews: rows,
    loggedIn: Boolean(user),
    canReview,
    myReviewId: myReview?.id ?? null,
  };
}

function saveOrder(database, order) {
  database.exec("BEGIN IMMEDIATE");
  try {
    database.prepare(`
      INSERT INTO orders (
        id, user_id, created_at, customer_name, customer_phone, customer_address,
        payment_method, subtotal, shipping, payable, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      order.id,
      order.userId,
      order.createdAt,
      order.customer.name,
      order.customer.phone,
      order.customer.address,
      order.paymentMethod,
      order.totals.subtotal,
      order.totals.shipping,
      order.totals.payable,
      order.status,
    );
    const insertItem = database.prepare(`
      INSERT INTO order_items (
        order_id, product_id, color, name, unit_price, quantity, line_total
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    for (const item of order.items) {
      insertItem.run(
        order.id,
        item.productId,
        item.color ?? "",
        item.name,
        item.unitPrice,
        item.quantity,
        item.lineTotal,
      );
    }
    database.exec("COMMIT");
  } catch (error) {
    database.exec("ROLLBACK");
    throw error;
  }
}

async function handleOrder(request, response, database, products, productCatalog) {
  requireMethod(request, "POST");
  const body = requireObject(await readJsonBody(request));
  const paymentMethod = PAYMENT_METHODS.get(body.paymentMethod);
  if (!paymentMethod) {
    throw new HttpError(400, "결제 방법을 선택해 주세요.");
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
    body.items.length > products.reduce(
      (count, product) => count + Math.max(1, product.options?.color?.length ?? 0),
      0,
    )
  ) {
    throw new HttpError(400, "주문 상품을 확인해 주세요.");
  }

  const seenLineItems = new Set();
  const cart = body.items.map((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      throw new HttpError(400, "주문 상품 형식이 올바르지 않습니다.");
    }
    const product = findProduct(item.productId, productCatalog);
    const colors = product.options?.color ?? [];
    if (colors.length && !colors.includes(item.color)) {
      throw new HttpError(400, "상품 색상을 선택해 주세요.");
    }
    if (!colors.length && item.color !== undefined && item.color !== "") {
      throw new HttpError(400, "상품 색상 옵션을 확인해 주세요.");
    }
    const lineKey = `${product.id}\u0000${item.color ?? ""}`;
    if (seenLineItems.has(lineKey)) {
      throw new HttpError(400, "주문 상품을 확인해 주세요.");
    }
    if (!isValidQuantity(item.quantity)) {
      throw new HttpError(400, "상품 수량은 1~99 사이의 정수여야 합니다.");
    }
    seenLineItems.add(lineKey);
    return {
      productId: product.id,
      quantity: item.quantity,
      ...(item.color === undefined ? {} : { color: item.color }),
    };
  });

  const totals = summarize(cart, products);
  const currentUser = getCurrentUser(request, database);
  const order = {
    id: randomUUID(),
    userId: currentUser?.id ?? null,
    createdAt: new Date().toISOString(),
    customer: cleanCustomer,
    paymentMethod,
    status: "주문 접수 (데모)",
    items: toLines(cart, products).map((line) => ({
      productId: line.productId,
      color: line.color,
      name: line.name,
      unitPrice: line.price,
      quantity: line.qty,
      lineTotal: line.price * line.qty,
    })),
    totals,
  };

  saveOrder(database, order);
  sendJson(response, 201, {
    id: order.id,
    createdAt: order.createdAt,
    customer: order.customer,
    paymentMethod: order.paymentMethod,
    items: order.items,
    totals: order.totals,
    status: order.status,
  });
}

async function handleAuth(request, response, url, database) {
  if (url.pathname === "/api/auth/check-username") {
    requireMethod(request, "POST");
    const body = requireObject(await readJsonBody(request));
    const username = normalizeUsername(body.username);
    const exists = database.prepare(
      "SELECT 1 FROM users WHERE username = ? COLLATE NOCASE",
    ).get(username);
    sendJson(response, 200, { available: !exists });
    return true;
  }

  if (url.pathname === "/api/auth/register") {
    requireMethod(request, "POST");
    const body = requireObject(await readJsonBody(request));
    const username = normalizeUsername(body.username);
    const password = validatePassword(body.password);
    const passwordRecord = await hashPassword(password);
    let result;
    try {
      result = database.prepare(`
        INSERT INTO users (username, password_salt, password_hash, created_at)
        VALUES (?, ?, ?, ?)
      `).run(username, passwordRecord.salt, passwordRecord.hash, new Date().toISOString());
    } catch (error) {
      if (error.message.includes("UNIQUE constraint failed: users.username")) {
        throw new HttpError(409, "이미 사용 중인 아이디입니다.");
      }
      throw error;
    }

    issueSession(database, response, Number(result.lastInsertRowid));
    const user = database.prepare(
      "SELECT id, username, name, phone, address FROM users WHERE id = ?",
    ).get(Number(result.lastInsertRowid));
    sendJson(response, 201, { user: safeUser(user) });
    return true;
  }

  if (url.pathname === "/api/auth/login") {
    requireMethod(request, "POST");
    const body = requireObject(await readJsonBody(request));
    if (typeof body.username !== "string" || typeof body.password !== "string") {
      throw new HttpError(401, "아이디 또는 비밀번호를 확인해 주세요.");
    }
    const user = database.prepare(`
      SELECT id, username, name, phone, address, password_salt, password_hash
      FROM users
      WHERE username = ? COLLATE NOCASE
    `).get(body.username.trim());
    if (
      !user ||
      body.password.length > 128 ||
      !(await passwordMatches(body.password, user))
    ) {
      throw new HttpError(401, "아이디 또는 비밀번호를 확인해 주세요.");
    }

    issueSession(database, response, user.id);
    sendJson(response, 200, { user: safeUser(user) });
    return true;
  }

  if (url.pathname === "/api/auth/logout") {
    requireMethod(request, "POST");
    clearSession(request, response, database);
    sendJson(response, 200, { ok: true });
    return true;
  }

  if (url.pathname === "/api/auth/me") {
    requireMethod(request, "GET");
    const user = getCurrentUser(request, database);
    if (!user) {
      throw new HttpError(401, "로그인이 필요합니다.");
    }
    sendJson(response, 200, { user: safeUser(user) });
    return true;
  }
  return false;
}

async function handleAccount(request, response, url, database, productCatalog) {
  if (url.pathname === "/api/account") {
    const user = requireUser(request, database);
    if (request.method === "GET") {
      sendJson(response, 200, getAccountData(database, user, productCatalog));
      return true;
    }
    if (request.method === "PATCH") {
      const body = requireObject(await readJsonBody(request));
      const profile = {
        name: requiredText(body.name, "이름", 80),
        phone: requiredText(body.phone, "연락처", 30),
        address: requiredText(body.address, "주소", 200),
      };
      database.prepare(
        "UPDATE users SET name = ?, phone = ?, address = ? WHERE id = ?",
      ).run(profile.name, profile.phone, profile.address, user.id);
      sendJson(response, 200, { user: { ...safeUser(user), ...profile } });
      return true;
    }
    throw new HttpError(405, "지원하지 않는 요청입니다.");
  }

  if (url.pathname === "/api/account/password") {
    requireMethod(request, "PUT");
    const user = requireUser(request, database);
    const body = requireObject(await readJsonBody(request));
    const currentPassword = validatePassword(body.currentPassword);
    const newPassword = validatePassword(body.newPassword);
    const passwordRow = database.prepare(
      "SELECT password_salt, password_hash FROM users WHERE id = ?",
    ).get(user.id);
    if (!(await passwordMatches(currentPassword, passwordRow))) {
      throw new HttpError(400, "현재 비밀번호가 올바르지 않습니다.");
    }
    const passwordRecord = await hashPassword(newPassword);
    database.prepare(
      "UPDATE users SET password_salt = ?, password_hash = ? WHERE id = ?",
    ).run(passwordRecord.salt, passwordRecord.hash, user.id);
    database.prepare(
      "DELETE FROM sessions WHERE user_id = ? AND token_hash != ?",
    ).run(user.id, user.sessionHash);
    sendJson(response, 200, { ok: true });
    return true;
  }
  return false;
}

async function handleFavorites(request, response, database, productCatalog) {
  if (request.url.split("?")[0] !== "/api/favorites") {
    const match = request.url.split("?")[0].match(/^\/api\/favorites\/([^/]+)$/);
    if (!match) {
      return false;
    }
    requireMethod(request, "DELETE");
    const user = requireUser(request, database);
    const productId = decodeURIComponent(match[1]);
    findProduct(productId, productCatalog);
    database.prepare(
      "DELETE FROM favorites WHERE user_id = ? AND product_id = ?",
    ).run(user.id, productId);
    sendJson(response, 200, { ok: true });
    return true;
  }

  const user = requireUser(request, database);
  if (request.method === "GET") {
    sendJson(response, 200, {
      favorites: getFavoriteProducts(database, user.id, productCatalog),
    });
    return true;
  }
  if (request.method === "POST") {
    const body = requireObject(await readJsonBody(request));
    const product = findProduct(body.productId, productCatalog);
    database.prepare(`
      INSERT OR IGNORE INTO favorites (user_id, product_id, created_at)
      VALUES (?, ?, ?)
    `).run(user.id, product.id, new Date().toISOString());
    sendJson(response, 201, { ok: true });
    return true;
  }
  throw new HttpError(405, "지원하지 않는 요청입니다.");
}

async function handleReviews(request, response, url, database, productCatalog) {
  if (url.pathname === "/api/reviews" && request.method === "GET") {
    const productId = url.searchParams.get("productId");
    if (!productId) {
      throw new HttpError(400, "상품을 선택해 주세요.");
    }
    sendJson(response, 200, getPublicReviews(
      database,
      productId,
      productCatalog,
      getCurrentUser(request, database),
    ));
    return true;
  }

  if (url.pathname === "/api/reviews" && request.method === "POST") {
    const user = requireUser(request, database);
    const body = requireObject(await readJsonBody(request));
    const product = findProduct(body.productId, productCatalog);
    const rating = Number(body.rating);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      throw new HttpError(400, "별점은 1~5점으로 선택해 주세요.");
    }
    const reviewBody = requiredText(body.body, "리뷰", 1000);
    const orderId = verifyPurchase(database, user.id, product.id);
    try {
      database.prepare(`
        INSERT INTO reviews (
          user_id, product_id, order_id, rating, body, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(
        user.id,
        product.id,
        orderId,
        rating,
        reviewBody,
        new Date().toISOString(),
        new Date().toISOString(),
      );
    } catch (error) {
      if (error.message.includes("UNIQUE constraint failed: reviews.user_id")) {
        throw new HttpError(409, "이미 작성한 리뷰가 있습니다. 마이페이지에서 수정해 주세요.");
      }
      throw error;
    }
    sendJson(response, 201, { ok: true });
    return true;
  }

  const match = url.pathname.match(/^\/api\/reviews\/(\d+)$/);
  if (!match) {
    return false;
  }
  const reviewId = Number(match[1]);
  if (!Number.isSafeInteger(reviewId)) {
    throw new HttpError(400, "리뷰를 확인해 주세요.");
  }
  const user = requireUser(request, database);
  const review = database.prepare(
    "SELECT id, product_id FROM reviews WHERE id = ? AND user_id = ?",
  ).get(reviewId, user.id);
  if (!review) {
    throw new HttpError(404, "리뷰를 찾을 수 없습니다.");
  }

  if (request.method === "DELETE") {
    database.prepare("DELETE FROM reviews WHERE id = ? AND user_id = ?")
      .run(reviewId, user.id);
    sendJson(response, 200, { ok: true });
    return true;
  }
  if (request.method === "PATCH") {
    const body = requireObject(await readJsonBody(request));
    const rating = Number(body.rating);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      throw new HttpError(400, "별점은 1~5점으로 선택해 주세요.");
    }
    const reviewBody = requiredText(body.body, "리뷰", 1000);
    verifyPurchase(database, user.id, review.product_id);
    database.prepare(`
      UPDATE reviews SET rating = ?, body = ?, updated_at = ?
      WHERE id = ? AND user_id = ?
    `).run(rating, reviewBody, new Date().toISOString(), reviewId, user.id);
    sendJson(response, 200, { ok: true });
    return true;
  }
  throw new HttpError(405, "지원하지 않는 요청입니다.");
}

async function handleApi(request, response, url, database, products, productCatalog) {
  if (url.pathname.startsWith("/api/auth/")) {
    if (await handleAuth(request, response, url, database)) {
      return;
    }
  } else if (url.pathname === "/api/account" || url.pathname === "/api/account/password") {
    if (await handleAccount(request, response, url, database, productCatalog)) {
      return;
    }
  } else if (url.pathname === "/api/orders") {
    await handleOrder(request, response, database, products, productCatalog);
    return;
  } else if (url.pathname.startsWith("/api/favorites")) {
    if (await handleFavorites(request, response, database, productCatalog)) {
      return;
    }
  } else if (url.pathname.startsWith("/api/reviews")) {
    if (await handleReviews(request, response, url, database, productCatalog)) {
      return;
    }
  }
  sendJson(response, 404, { error: "API를 찾을 수 없습니다." });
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

export async function createShopServer({
  databaseFile = DATABASE_FILE,
  legacyOrdersFile = ORDERS_FILE,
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
        !Number.isSafeInteger(product.price) ||
        product.price < 0 ||
        (product.options !== undefined &&
          (!product.options ||
            typeof product.options !== "object" ||
            Array.isArray(product.options) ||
            !Array.isArray(product.options.color) ||
            product.options.color.some(
              (color) => typeof color !== "string" || !color.trim(),
            ))),
    )
  ) {
    throw new Error("상품 데이터 형식이 올바르지 않습니다.");
  }

  const productCatalog = new Map(products.map((product) => [product.id, product]));
  const database = createDatabase({ databaseFile, legacyOrdersFile });
  const server = createServer(async (request, response) => {
    try {
      const url = new URL(request.url, "http://localhost");
      if (url.pathname.startsWith("/api/")) {
        await handleApi(request, response, url, database, products, productCatalog);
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
  server.on("close", () => database.close());
  return server;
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
    console.log("회원, 주문, 찜, 리뷰 데이터는 data/shop.sqlite에 저장됩니다.");
  });
}
