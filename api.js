import { isValidQuantity, summarize, toLines } from "./cart.js";

const USERS_KEY = "baram-pages-demo-users";
const SESSION_KEY = "baram-pages-demo-session";
const NEXT_REVIEW_ID_KEY = "baram-pages-demo-next-review-id";
const IS_GITHUB_PAGES =
  globalThis.location?.hostname?.endsWith(".github.io") ?? false;
const PAYMENT_METHODS = new Map([
  ["card", "카드 결제"],
  ["bank-transfer", "무통장 입금 (현금)"],
]);

class DemoApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function jsonResponse(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

function readBody(options) {
  try {
    const body = JSON.parse(options.body ?? "{}");
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      throw new Error();
    }
    return body;
  } catch {
    throw new DemoApiError(400, "요청 정보 형식이 올바르지 않습니다.");
  }
}

function requireMethod(method, expected) {
  if (method !== expected) {
    throw new DemoApiError(405, "지원하지 않는 요청입니다.");
  }
}

function readUsers() {
  const value = localStorage.getItem(USERS_KEY);
  if (value === null) {
    return [];
  }
  try {
    const users = JSON.parse(value);
    if (!Array.isArray(users)) {
      throw new Error();
    }
    return users;
  } catch {
    throw new DemoApiError(500, "브라우저에 저장된 회원 정보를 읽지 못했습니다.");
  }
}

function saveUsers(users) {
  localStorage.setItem(USERS_KEY, JSON.stringify(users));
}

function getCurrentUser(users) {
  const userId = localStorage.getItem(SESSION_KEY);
  return users.find((user) => user.id === userId) ?? null;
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

function requireUser(users) {
  const user = getCurrentUser(users);
  if (!user) {
    throw new DemoApiError(401, "이 기능을 이용하려면 로그인해 주세요.");
  }
  return user;
}

function requiredText(value, label, maxLength) {
  if (typeof value !== "string") {
    throw new DemoApiError(400, `${label}을(를) 입력해 주세요.`);
  }
  const text = value.trim();
  if (!text || text.length > maxLength) {
    throw new DemoApiError(400, `${label}은(는) 1~${maxLength}자로 입력해 주세요.`);
  }
  return text;
}

function normalizeUsername(value) {
  const username = requiredText(value, "아이디", 30);
  if (!/^[A-Za-z0-9._-]{3,30}$/.test(username)) {
    throw new DemoApiError(
      400,
      "아이디는 영문, 숫자, 점, 밑줄, 하이픈으로 3~30자 입력해 주세요.",
    );
  }
  return username;
}

function validatePassword(value) {
  if (typeof value !== "string" || value.length < 8 || value.length > 128) {
    throw new DemoApiError(400, "비밀번호는 8~128자로 입력해 주세요.");
  }
  return value;
}

function toHex(bytes) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function fromHex(value) {
  const bytes = new Uint8Array(value.length / 2);
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = Number.parseInt(value.slice(index * 2, index * 2 + 2), 16);
  }
  return bytes;
}

async function hashPassword(password, salt = crypto.getRandomValues(new Uint8Array(16))) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const digest = await crypto.subtle.deriveBits({
    name: "PBKDF2",
    salt,
    iterations: 150000,
    hash: "SHA-256",
  }, key, 256);
  return { salt: toHex(salt), hash: toHex(new Uint8Array(digest)) };
}

function constantTimeEqual(left, right) {
  if (left.length !== right.length) {
    return false;
  }
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return difference === 0;
}

async function passwordMatches(password, user) {
  const actual = await hashPassword(password, fromHex(user.passwordSalt));
  return constantTimeEqual(actual.hash, user.passwordHash);
}

async function loadProducts() {
  const response = await fetch(new URL("./products.json", import.meta.url));
  if (!response.ok) {
    throw new DemoApiError(500, "상품 정보를 불러오지 못했습니다.");
  }
  const products = await response.json();
  if (!Array.isArray(products)) {
    throw new DemoApiError(500, "상품 정보 형식이 올바르지 않습니다.");
  }
  return products;
}

function findProduct(productId, products) {
  const product = products.find((candidate) => candidate.id === productId);
  if (!product) {
    throw new DemoApiError(404, "상품을 찾을 수 없습니다.");
  }
  return product;
}

function findUserByUsername(users, username) {
  const normalized = username.toLowerCase();
  return users.find((user) => user.username.toLowerCase() === normalized);
}

async function handleAuth(url, method, options, users) {
  if (url.pathname === "/api/auth/check-username") {
    requireMethod(method, "POST");
    const username = normalizeUsername(readBody(options).username);
    return jsonResponse(200, {
      available: !findUserByUsername(users, username),
    });
  }

  if (url.pathname === "/api/auth/register") {
    requireMethod(method, "POST");
    const body = readBody(options);
    const username = normalizeUsername(body.username);
    const password = validatePassword(body.password);
    if (findUserByUsername(users, username)) {
      throw new DemoApiError(409, "이미 사용 중인 아이디입니다.");
    }
    const passwordRecord = await hashPassword(password);
    const user = {
      id: crypto.randomUUID(),
      username,
      passwordSalt: passwordRecord.salt,
      passwordHash: passwordRecord.hash,
      name: "",
      phone: "",
      address: "",
      favorites: [],
      orders: [],
      reviews: [],
    };
    users.push(user);
    saveUsers(users);
    localStorage.setItem(SESSION_KEY, user.id);
    return jsonResponse(201, { user: safeUser(user) });
  }

  if (url.pathname === "/api/auth/login") {
    requireMethod(method, "POST");
    const body = readBody(options);
    if (typeof body.username !== "string" || typeof body.password !== "string") {
      throw new DemoApiError(401, "아이디 또는 비밀번호를 확인해 주세요.");
    }
    const user = findUserByUsername(users, body.username.trim());
    if (
      !user ||
      body.password.length > 128 ||
      !(await passwordMatches(body.password, user))
    ) {
      throw new DemoApiError(401, "아이디 또는 비밀번호를 확인해 주세요.");
    }
    localStorage.setItem(SESSION_KEY, user.id);
    return jsonResponse(200, { user: safeUser(user) });
  }

  if (url.pathname === "/api/auth/logout") {
    requireMethod(method, "POST");
    localStorage.removeItem(SESSION_KEY);
    return jsonResponse(200, { ok: true });
  }

  if (url.pathname === "/api/auth/me") {
    requireMethod(method, "GET");
    const user = getCurrentUser(users);
    if (!user) {
      throw new DemoApiError(401, "로그인이 필요합니다.");
    }
    return jsonResponse(200, { user: safeUser(user) });
  }
  return null;
}

async function handleFavorites(url, method, options, users) {
  const removeMatch = url.pathname.match(/^\/api\/favorites\/([^/]+)$/);
  if (removeMatch) {
    requireMethod(method, "DELETE");
    const user = requireUser(users);
    const productId = decodeURIComponent(removeMatch[1]);
    const products = await loadProducts();
    findProduct(productId, products);
    user.favorites = (user.favorites ?? []).filter((id) => id !== productId);
    saveUsers(users);
    return jsonResponse(200, { ok: true });
  }

  if (url.pathname !== "/api/favorites") {
    return null;
  }
  const user = requireUser(users);
  if (method === "GET") {
    const products = await loadProducts();
    const favoriteIds = new Set(user.favorites ?? []);
    return jsonResponse(200, {
      favorites: products.filter((product) => favoriteIds.has(product.id)),
    });
  }
  if (method === "POST") {
    const productId = readBody(options).productId;
    const products = await loadProducts();
    findProduct(productId, products);
    user.favorites ??= [];
    if (!user.favorites.includes(productId)) {
      user.favorites.push(productId);
      saveUsers(users);
    }
    return jsonResponse(201, { ok: true });
  }
  throw new DemoApiError(405, "지원하지 않는 요청입니다.");
}

function hasPurchase(user, productId) {
  return (user?.orders ?? []).some((order) =>
    order.items.some((item) => item.productId === productId)
  );
}

function getPublicReviews(users, productId, user) {
  const rows = users.flatMap((reviewUser) =>
    (reviewUser.reviews ?? [])
      .filter((review) => review.productId === productId)
      .map((review) => ({ ...review, username: reviewUser.username }))
  ).sort((left, right) => right.createdAt.localeCompare(left.createdAt));
  const averageRating = rows.length
    ? rows.reduce((sum, review) => sum + review.rating, 0) / rows.length
    : null;
  const myReview = user?.reviews?.find((review) => review.productId === productId);
  return {
    averageRating,
    reviewCount: rows.length,
    reviews: rows,
    loggedIn: Boolean(user),
    canReview: hasPurchase(user, productId),
    myReviewId: myReview?.id ?? null,
  };
}

async function handleReviews(url, method, options, users) {
  if (url.pathname === "/api/reviews" && method === "GET") {
    const productId = url.searchParams.get("productId");
    if (!productId) {
      throw new DemoApiError(400, "상품을 선택해 주세요.");
    }
    const products = await loadProducts();
    findProduct(productId, products);
    return jsonResponse(
      200,
      getPublicReviews(users, productId, getCurrentUser(users)),
    );
  }

  if (url.pathname === "/api/reviews" && method === "POST") {
    const user = requireUser(users);
    const body = readBody(options);
    const products = await loadProducts();
    const product = findProduct(body.productId, products);
    const rating = Number(body.rating);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      throw new DemoApiError(400, "별점은 1~5점으로 선택해 주세요.");
    }
    const reviewBody = requiredText(body.body, "리뷰", 1000);
    const order = (user.orders ?? []).find((candidate) =>
      candidate.items.some((item) => item.productId === product.id)
    );
    if (!order) {
      throw new DemoApiError(403, "해당 상품을 주문한 회원만 리뷰를 작성할 수 있습니다.");
    }
    user.reviews ??= [];
    if (user.reviews.some((review) => review.productId === product.id)) {
      throw new DemoApiError(409, "이미 작성한 리뷰가 있습니다. 마이페이지에서 수정해 주세요.");
    }
    const nextId = Number(localStorage.getItem(NEXT_REVIEW_ID_KEY) ?? "1");
    const review = {
      id: nextId,
      productId: product.id,
      productName: product.name,
      rating,
      body: reviewBody,
      orderId: order.id,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    user.reviews.push(review);
    localStorage.setItem(NEXT_REVIEW_ID_KEY, String(nextId + 1));
    saveUsers(users);
    return jsonResponse(201, { ok: true });
  }

  const match = url.pathname.match(/^\/api\/reviews\/(\d+)$/);
  if (!match) {
    return null;
  }
  const reviewId = Number(match[1]);
  const user = requireUser(users);
  const review = (user.reviews ?? []).find((item) => item.id === reviewId);
  if (!review) {
    throw new DemoApiError(404, "리뷰를 찾을 수 없습니다.");
  }
  if (method === "DELETE") {
    user.reviews = user.reviews.filter((item) => item.id !== reviewId);
    saveUsers(users);
    return jsonResponse(200, { ok: true });
  }
  if (method === "PATCH") {
    const body = readBody(options);
    const rating = Number(body.rating);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      throw new DemoApiError(400, "별점은 1~5점으로 선택해 주세요.");
    }
    review.body = requiredText(body.body, "리뷰", 1000);
    review.rating = rating;
    review.updatedAt = new Date().toISOString();
    saveUsers(users);
    return jsonResponse(200, { ok: true });
  }
  throw new DemoApiError(405, "지원하지 않는 요청입니다.");
}

async function handleOrder(method, options, users) {
  requireMethod(method, "POST");
  const body = readBody(options);
  const paymentMethod = PAYMENT_METHODS.get(body.paymentMethod);
  if (!paymentMethod) {
    throw new DemoApiError(400, "결제 방법을 선택해 주세요.");
  }
  const customer = body.customer;
  if (!customer || typeof customer !== "object" || Array.isArray(customer)) {
    throw new DemoApiError(400, "주문자 정보를 확인해 주세요.");
  }
  const cleanCustomer = {
    name: requiredText(customer.name, "이름", 80),
    phone: requiredText(customer.phone, "연락처", 30),
    address: requiredText(customer.address, "주소", 200),
  };
  const products = await loadProducts();
  if (
    !Array.isArray(body.items) ||
    body.items.length === 0 ||
    body.items.length > products.reduce(
      (count, product) => count + Math.max(1, product.options?.color?.length ?? 0),
      0,
    )
  ) {
    throw new DemoApiError(400, "주문 상품을 확인해 주세요.");
  }

  const seenItems = new Set();
  const cart = body.items.map((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      throw new DemoApiError(400, "주문 상품 형식이 올바르지 않습니다.");
    }
    const product = findProduct(item.productId, products);
    const colors = product.options?.color ?? [];
    if (colors.length && !colors.includes(item.color)) {
      throw new DemoApiError(400, "상품 색상을 선택해 주세요.");
    }
    if (!colors.length && item.color !== undefined && item.color !== "") {
      throw new DemoApiError(400, "상품 색상 옵션을 확인해 주세요.");
    }
    const itemKey = `${product.id}\u0000${item.color ?? ""}`;
    if (seenItems.has(itemKey)) {
      throw new DemoApiError(400, "주문 상품을 확인해 주세요.");
    }
    if (!isValidQuantity(item.quantity)) {
      throw new DemoApiError(400, "상품 수량은 1~99 사이의 정수여야 합니다.");
    }
    seenItems.add(itemKey);
    return {
      productId: product.id,
      quantity: item.quantity,
      ...(item.color === undefined ? {} : { color: item.color }),
    };
  });
  const totals = summarize(cart, products);
  const order = {
    id: crypto.randomUUID(),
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
  const user = getCurrentUser(users);
  if (user) {
    user.orders ??= [];
    user.orders.push(order);
    saveUsers(users);
  }
  return jsonResponse(201, order);
}

async function handleAccount(url, method, options, users) {
  const user = requireUser(users);
  if (url.pathname === "/api/account" && method === "GET") {
    const products = await loadProducts();
    const favoriteIds = new Set(user.favorites ?? []);
    const reviews = (user.reviews ?? []).map((review) => ({
      ...review,
      productName: products.find((product) => product.id === review.productId)?.name
        ?? "상품 정보 없음",
    }));
    return jsonResponse(200, {
      user: safeUser(user),
      orders: user.orders ?? [],
      favorites: products.filter((product) => favoriteIds.has(product.id)),
      reviews,
    });
  }
  if (url.pathname === "/api/account" && method === "PATCH") {
    const body = readBody(options);
    user.name = requiredText(body.name, "이름", 80);
    user.phone = requiredText(body.phone, "연락처", 30);
    user.address = requiredText(body.address, "주소", 200);
    saveUsers(users);
    return jsonResponse(200, { user: safeUser(user) });
  }
  if (url.pathname === "/api/account/password" && method === "PUT") {
    const body = readBody(options);
    const currentPassword = validatePassword(body.currentPassword);
    const newPassword = validatePassword(body.newPassword);
    if (!(await passwordMatches(currentPassword, user))) {
      throw new DemoApiError(400, "현재 비밀번호가 올바르지 않습니다.");
    }
    const passwordRecord = await hashPassword(newPassword);
    user.passwordSalt = passwordRecord.salt;
    user.passwordHash = passwordRecord.hash;
    saveUsers(users);
    return jsonResponse(200, { ok: true });
  }
  return null;
}

async function handleDemoApi(url, options) {
  const method = (options.method ?? "GET").toUpperCase();
  const users = readUsers();

  const authResponse = await handleAuth(url, method, options, users);
  if (authResponse) {
    return authResponse;
  }
  if (url.pathname === "/api/orders") {
    return handleOrder(method, options, users);
  }
  if (url.pathname.startsWith("/api/account")) {
    const response = await handleAccount(url, method, options, users);
    if (response) {
      return response;
    }
  }
  if (url.pathname.startsWith("/api/favorites")) {
    const response = await handleFavorites(url, method, options, users);
    if (response) {
      return response;
    }
  }
  if (url.pathname.startsWith("/api/reviews")) {
    const response = await handleReviews(url, method, options, users);
    if (response) {
      return response;
    }
  }
  return jsonResponse(404, { error: "API를 찾을 수 없습니다." });
}

export async function apiFetch(url, options = {}) {
  if (!IS_GITHUB_PAGES) {
    return fetch(url, options);
  }
  try {
    const parsedUrl = new URL(url, globalThis.location.origin);
    return await handleDemoApi(parsedUrl, options);
  } catch (error) {
    if (error instanceof DemoApiError) {
      return jsonResponse(error.status, { error: error.message });
    }
    throw error;
  }
}
