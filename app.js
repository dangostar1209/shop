import {
  MAX_QTY,
  MIN_QTY,
  addItem,
  removeItem,
  setQuantity,
  summarize,
} from "./cart.js";
import { apiFetch } from "./api.js";
import { filterProducts } from "./search.js";
import { loadCart, saveCart } from "./storage.js";

const productList = document.querySelector("#products");
const statusMessage = document.querySelector("#message");
const productCount = document.querySelector("#count");
const searchInput = document.querySelector("#search");
const resetButton = document.querySelector("#reset");
const cartList = document.querySelector("#cart");
const summary = document.querySelector("#summary");
const cartActions = document.querySelector("#cart-actions");
const formatPrice = new Intl.NumberFormat("ko-KR");
const state = { cart: [] };
const productCatalog = new Map();
const favoriteIds = new Set();
let currentUser = null;

const productStyles = {
  P01: {
    image: "./images/products/mug.png",
    className: "mug",
    description: "머그컵 사진",
  },
  P02: {
    image: "./images/products/pouch.png",
    className: "bag",
    description: "파우치 사진",
  },
  P03: {
    image: "./images/products/notebook.png",
    className: "notebook",
    description: "노트 사진",
  },
};

function createProductCard(product) {
  const style = productStyles[product.id] ?? {
    icon: "✦",
    className: "notebook",
    description: "일상에 작은 기쁨을 더해요",
  };

  const card = document.createElement("article");
  card.className = "product-card";

  const artwork = document.createElement("div");
  artwork.className = `product-art product-art--${style.className}`;
  if (style.image) {
    const image = document.createElement("img");
    image.src = style.image;
    image.alt = style.description;
    artwork.append(image);
  } else {
    artwork.setAttribute("aria-label", style.description);
    artwork.setAttribute("role", "img");
    artwork.textContent = style.icon;
  }

  const detailUrl = `./product.html?id=${encodeURIComponent(product.id)}`;
  const artworkLink = document.createElement("a");
  artworkLink.className = "product-art-link";
  artworkLink.href = detailUrl;
  artworkLink.append(artwork);

  const meta = document.createElement("div");
  meta.className = "product-meta";

  const details = document.createElement("div");
  const id = document.createElement("p");
  id.className = "product-id";
  id.textContent = product.id;

  const name = document.createElement("h3");
  name.className = "product-name";
  name.textContent = product.name;
  const nameLink = document.createElement("a");
  nameLink.href = detailUrl;
  nameLink.append(name);

  const price = document.createElement("p");
  price.className = "product-price";
  price.textContent = `${formatPrice.format(product.price)}원`;

  const addButton = document.createElement("button");
  addButton.type = "button";
  addButton.textContent = `${product.name} 담기`;
  addButton.addEventListener("click", () => {
    update(() => addItem(state.cart, product.id, 1, product.options?.color?.[0]));
  });

  const favoriteButton = document.createElement("button");
  favoriteButton.type = "button";
  favoriteButton.className = "favorite-toggle";
  favoriteButton.textContent = favoriteIds.has(product.id) ? "♥ 찜 취소" : "♡ 찜하기";
  favoriteButton.setAttribute("aria-label", `${product.name} ${favoriteIds.has(product.id) ? "찜 취소" : "찜하기"}`);
  favoriteButton.setAttribute("aria-pressed", String(favoriteIds.has(product.id)));
  favoriteButton.addEventListener("click", async () => {
    if (!currentUser) {
      window.location.assign("./login.html");
      return;
    }

    favoriteButton.disabled = true;
    try {
      const isFavorite = favoriteIds.has(product.id);
      const response = isFavorite
        ? await apiFetch(`/api/favorites/${encodeURIComponent(product.id)}`, { method: "DELETE" })
        : await apiFetch("/api/favorites", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ productId: product.id }),
          });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error || "찜 목록을 변경하지 못했습니다.");
      }
      if (isFavorite) {
        favoriteIds.delete(product.id);
      } else {
        favoriteIds.add(product.id);
      }
      favoriteButton.textContent = favoriteIds.has(product.id) ? "♥ 찜 취소" : "♡ 찜하기";
      favoriteButton.setAttribute("aria-label", `${product.name} ${favoriteIds.has(product.id) ? "찜 취소" : "찜하기"}`);
      favoriteButton.setAttribute("aria-pressed", String(favoriteIds.has(product.id)));
    } catch (error) {
      statusMessage.textContent = error.message || "찜 목록을 변경하지 못했습니다.";
    } finally {
      favoriteButton.disabled = false;
    }
  });

  details.append(id, nameLink);
  meta.append(details, price);
  card.append(artworkLink, meta, addButton, favoriteButton);

  const item = document.createElement("li");
  item.append(card);
  return item;
}

function createCartLine(item) {
  const product = productCatalog.get(item.productId);
  const line = document.createElement("li");

  const name = document.createElement("span");
  name.textContent = item.color
    ? `${product.name} · ${item.color}`
    : product.name;

  const price = document.createElement("span");
  price.textContent = `${formatPrice.format(product.price)}원`;

  const quantityId = `cart-quantity-${item.productId}`;
  const quantityLabel = document.createElement("label");
  quantityLabel.setAttribute("for", quantityId);
  quantityLabel.textContent = `${name.textContent} 수량`;

  const quantityInput = document.createElement("input");
  quantityInput.type = "number";
  quantityInput.id = quantityId;
  quantityInput.min = "1";
  quantityInput.max = "99";
  quantityInput.step = "1";
  quantityInput.value = String(item.quantity);
  quantityInput.addEventListener("change", () => {
    const enteredQuantity = Number(quantityInput.value);
    if (!Number.isFinite(enteredQuantity)) {
      quantityInput.value = String(item.quantity);
      statusMessage.textContent = "수량은 숫자로 입력해 주세요.";
      return;
    }

    const quantity = Math.min(
      MAX_QTY,
      Math.max(MIN_QTY, Math.floor(enteredQuantity)),
    );
    quantityInput.value = String(quantity);
    update(() =>
      setQuantity(state.cart, item.productId, quantity, item.color),
    );
  });

  const removeButton = document.createElement("button");
  removeButton.type = "button";
  removeButton.textContent = `${name.textContent} 삭제`;
  removeButton.addEventListener("click", () => {
    update(() => removeItem(state.cart, item.productId, item.color));
  });

  line.append(name, price, quantityLabel, quantityInput, removeButton);
  return line;
}

function renderCart() {
  const totals = summarize(state.cart, Array.from(productCatalog.values()));
  cartList.replaceChildren(...state.cart.map(createCartLine));
  summary.textContent = state.cart.length
    ? [
        `소계 ${formatPrice.format(totals.subtotal)}원`,
        `배송비 ${formatPrice.format(totals.shipping)}원`,
        `합계 ${formatPrice.format(totals.payable)}원`,
      ].join(" · ")
    : "장바구니가 비어 있습니다.";

  cartActions.replaceChildren();
  if (state.cart.length) {
    const checkoutLink = document.createElement("a");
    checkoutLink.href = "./checkout.html";
    checkoutLink.className = "checkout-link";
    checkoutLink.textContent = "주문하기";
    cartActions.append(checkoutLink);
  }
}

function update(change) {
  try {
    state.cart = change();
  } catch (error) {
    if (error instanceof RangeError) {
      statusMessage.textContent =
        `${error.message} (1~99 사이의 정수만 입력할 수 있습니다)`;
    } else {
      console.error("장바구니를 변경하는 중 문제가 생겼습니다.", error);
      statusMessage.textContent = "장바구니를 변경하지 못했습니다.";
    }
    return;
  }

  let saveFailed = false;
  try {
    saveCart(localStorage, state.cart);
  } catch (error) {
    console.error("장바구니를 저장하는 중 문제가 생겼습니다.", error);
    saveFailed = true;
  }

  statusMessage.textContent = saveFailed
    ? "장바구니를 저장하지 못했습니다."
    : "";
  renderCart();
}

renderCart();

async function showProducts() {
  try {
    const response = await fetch("./products.json");
    if (!response.ok) {
      statusMessage.textContent =
        `상품 데이터를 불러오지 못했습니다. (HTTP ${response.status})`;
      return;
    }

    const products = await response.json();
    if (!Array.isArray(products)) {
      statusMessage.textContent = "상품 데이터 형식이 올바르지 않습니다.";
      return;
    }

    const originalProducts = products.filter(
      (product) =>
        product &&
        Number.isInteger(product.price) &&
        product.price >= 0,
    );
    for (const product of originalProducts) {
      productCatalog.set(product.id, product);
    }

    const userResponse = await apiFetch("/api/auth/me");
    if (userResponse.ok) {
      const authResult = await userResponse.json();
      currentUser = authResult.user ?? null;
      if (currentUser) {
        const favoritesResponse = await apiFetch("/api/favorites");
        if (favoritesResponse.ok) {
          const favoritesResult = await favoritesResponse.json();
          for (const favorite of favoritesResult.favorites ?? []) {
            favoriteIds.add(favorite.id);
          }
        }
      }
    }

    const restored = loadCart(localStorage, originalProducts);
    state.cart = restored.cart;
    renderCart();

    const renderProducts = (productsToRender) => {
      productList.replaceChildren(...productsToRender.map(createProductCard));
      if (productCount) {
        productCount.textContent = `상품 ${productsToRender.length}개`;
      }
    };

    renderProducts(originalProducts);
    statusMessage.textContent =
      restored.warning ??
      (originalProducts.length ? "" : "등록된 상품이 없습니다.");

    searchInput.addEventListener("input", () => {
      const matchingProducts = filterProducts(
        originalProducts,
        searchInput.value,
      );
      renderProducts(matchingProducts);
      statusMessage.textContent = matchingProducts.length
        ? ""
        : "검색 결과가 없습니다. 검색 초기화를 눌러 전체 상품을 보세요.";
    });

    resetButton.addEventListener("click", () => {
      searchInput.value = "";
      statusMessage.textContent = "";
      renderProducts(originalProducts);
    });
  } catch (error) {
    console.error("상품을 불러오는 중 문제가 생겼습니다.", error);
    statusMessage.textContent = "상품 데이터를 불러오지 못했습니다.";
  }
}

showProducts();
