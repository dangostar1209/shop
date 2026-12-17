import { addItem } from "./cart.js";
import { apiFetch } from "./api.js";
import { loadCart, saveCart } from "./storage.js";

const message = document.querySelector("#product-message");
const detail = document.querySelector("#product-detail");
const productArt = document.querySelector("#product-art");
const productIdLabel = document.querySelector("#product-id");
const productName = document.querySelector("#product-name");
const productPrice = document.querySelector("#product-price");
const productDescription = document.querySelector("#product-description");
const colorOption = document.querySelector("#color-option");
const colorOptionLabel = document.querySelector("#color-option-label");
const noProductOptions = document.querySelector("#no-product-options");
const quantityInput = document.querySelector("#detail-quantity");
const detailMessage = document.querySelector("#detail-message");
const favoriteButton = document.querySelector("#detail-favorite");
const reviewSummary = document.querySelector("#review-summary");
const reviewList = document.querySelector("#review-list");
const reviewEmpty = document.querySelector("#review-empty");
const reviewAccess = document.querySelector("#review-access");
const reviewForm = document.querySelector("#review-form");
const reviewMessage = document.querySelector("#review-message");
const formatPrice = new Intl.NumberFormat("ko-KR");
const productId = new URLSearchParams(window.location.search).get("id");
let product;
let catalogProducts = [];
let loggedIn = false;
let isFavorite = false;

const productImages = {
  P01: ["./images/products/mug.png", "머그컵 사진"],
  P02: ["./images/products/pouch.png", "파우치 사진"],
  P03: ["./images/products/notebook.png", "노트 사진"],
};
const productColorImages = {
  P01: {
    아이보리: ["./images/products/mug.png", "아이보리 머그컵 사진"],
    화이트: ["./images/products/mug-white.png", "화이트 머그컵 사진"],
    그레이: ["./images/products/mug-gray.png", "그레이 머그컵 사진"],
  },
  P02: {
    아이보리: ["./images/products/pouch-ivory.png", "아이보리 파우치 사진"],
    화이트: ["./images/products/pouch-white.png", "화이트 파우치 사진"],
  },
  P03: {
    아이보리: ["./images/products/notebook.png", "아이보리 노트 사진"],
    화이트: ["./images/products/notebook-white.png", "화이트 노트 사진"],
    그레이: ["./images/products/notebook-gray.png", "그레이 노트 사진"],
  },
};

function updateProductImage() {
  const imageInfo =
    productColorImages[product.id]?.[colorOption.value] ?? productImages[product.id];
  if (!imageInfo) {
    return;
  }

  const image = document.createElement("img");
  image.src = imageInfo[0];
  image.alt = imageInfo[1];
  productArt.replaceChildren(image);
}

function updateFavoriteLabel() {
  favoriteButton.textContent = isFavorite ? "♥ 찜 취소" : "♡ 찜하기";
  favoriteButton.setAttribute("aria-pressed", String(isFavorite));
}

function addToCart(goToCheckout) {
  const entered = Number(quantityInput.value);
  if (!Number.isFinite(entered)) {
    detailMessage.textContent = "수량을 숫자로 입력해 주세요.";
    return;
  }
  const quantity = Math.min(99, Math.max(1, Math.floor(entered)));
  quantityInput.value = String(quantity);

  try {
    const restored = loadCart(localStorage, catalogProducts);
    saveCart(localStorage, addItem(
      restored.cart,
      product.id,
      quantity,
      colorOption.value || undefined,
    ));
    if (goToCheckout) {
      window.location.assign("./checkout.html");
      return;
    }
    detailMessage.textContent = "장바구니에 담았습니다.";
  } catch (error) {
    detailMessage.textContent = error.message || "장바구니에 담지 못했습니다.";
  }
}

async function toggleFavorite() {
  if (!loggedIn) {
    window.location.assign("./login.html");
    return;
  }

  favoriteButton.disabled = true;
  try {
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
    isFavorite = !isFavorite;
    updateFavoriteLabel();
  } catch (error) {
    detailMessage.textContent = error.message || "찜 목록을 변경하지 못했습니다.";
  } finally {
    favoriteButton.disabled = false;
  }
}

function renderReviews(result) {
  reviewSummary.textContent = result.reviewCount
    ? `평균 ${result.averageRating.toFixed(1)}점 · 리뷰 ${result.reviewCount}개`
    : "리뷰 0개";
  reviewList.replaceChildren(...result.reviews.map((review) => {
    const item = document.createElement("li");
    item.className = "review-item";
    const heading = document.createElement("div");
    heading.className = "review-item-heading";
    const author = document.createElement("strong");
    author.textContent = review.username;
    const stars = document.createElement("span");
    stars.textContent = `${"★".repeat(review.rating)}${"☆".repeat(5 - review.rating)}`;
    const body = document.createElement("p");
    body.textContent = review.body;
    const date = document.createElement("time");
    date.dateTime = review.createdAt;
    date.textContent = new Date(review.createdAt).toLocaleDateString("ko-KR");
    heading.append(author, stars);
    item.append(heading, body, date);
    return item;
  }));
  reviewEmpty.hidden = result.reviewCount > 0;

  const ownReview = result.myReviewId;
  reviewForm.hidden = !result.canReview || Boolean(ownReview);
  reviewAccess.replaceChildren();
  if (ownReview) {
    reviewAccess.textContent = "이미 리뷰를 작성했습니다. ";
    const link = document.createElement("a");
    link.href = "./mypage.html";
    link.textContent = "마이페이지에서 수정할 수 있습니다.";
    reviewAccess.append(link);
  } else if (!result.loggedIn) {
    reviewAccess.textContent = "리뷰는 로그인 후 구매한 회원만 작성할 수 있습니다. ";
    const link = document.createElement("a");
    link.href = "./login.html";
    link.textContent = "로그인";
    reviewAccess.append(link);
  } else if (!result.canReview) {
    reviewAccess.textContent = "해당 상품을 주문한 회원만 리뷰를 작성할 수 있습니다.";
  } else {
    reviewAccess.textContent = "주문한 상품에 리뷰를 남겨 주세요.";
  }
}

async function loadReviews() {
  const response = await apiFetch(`/api/reviews?productId=${encodeURIComponent(product.id)}`);
  const result = await response.json();
  if (!response.ok) {
    throw new Error(result.error || "리뷰를 불러오지 못했습니다.");
  }
  renderReviews(result);
}

async function showProduct() {
  if (!productId) {
    message.textContent = "상품을 선택해 주세요.";
    return;
  }

  try {
    const [productsResponse, userResponse] = await Promise.all([
      fetch("./products.json"),
      apiFetch("/api/auth/me"),
    ]);
    if (!productsResponse.ok) {
      throw new Error("상품 정보를 불러오지 못했습니다.");
    }
    const products = await productsResponse.json();
    catalogProducts = products;
    product = products.find((candidate) => candidate.id === productId);
    if (!product) {
      message.textContent = "상품을 찾을 수 없습니다.";
      return;
    }

    loggedIn = userResponse.ok;
    productIdLabel.textContent = product.id;
    productName.textContent = product.name;
    productPrice.textContent = `${formatPrice.format(product.price)}원`;
    productDescription.textContent =
      typeof product.description === "string" && product.description.trim()
        ? product.description
        : "상품 상세 설명이 등록되지 않았습니다.";
    const colors = product.options?.color ?? [];
    colorOption.replaceChildren(...colors.map((color) => {
      const option = document.createElement("option");
      option.value = color;
      option.textContent = color;
      return option;
    }));
    colorOption.hidden = colors.length === 0;
    colorOptionLabel.hidden = colors.length === 0;
    noProductOptions.hidden = colors.length > 0;
    updateProductImage();

    if (loggedIn) {
      const favoritesResponse = await apiFetch("/api/favorites");
      if (favoritesResponse.ok) {
        const favoritesResult = await favoritesResponse.json();
        isFavorite = favoritesResult.favorites.some((item) => item.id === product.id);
      }
    }
    updateFavoriteLabel();
    detail.hidden = false;
    message.textContent = "";
    try {
      await loadReviews();
    } catch (error) {
      reviewMessage.textContent = error.message || "리뷰를 불러오지 못했습니다.";
    }
  } catch (error) {
    console.error("상품 상세 정보를 불러오지 못했습니다.", error);
    message.textContent = error.message || "상품 상세 정보를 불러오지 못했습니다.";
  }
}

document.querySelector("#add-to-cart").addEventListener("click", () => addToCart(false));
document.querySelector("#buy-now").addEventListener("click", () => addToCart(true));
colorOption.addEventListener("change", updateProductImage);
favoriteButton.addEventListener("click", toggleFavorite);
reviewForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const submitButton = reviewForm.querySelector('button[type="submit"]');
  submitButton.disabled = true;
  reviewMessage.textContent = "리뷰를 등록하고 있습니다.";
  try {
    const response = await apiFetch("/api/reviews", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        productId: product.id,
        rating: Number(reviewForm.elements.rating.value),
        body: reviewForm.elements.body.value,
      }),
    });
    const result = await response.json();
    if (!response.ok) {
      throw new Error(result.error || "리뷰를 등록하지 못했습니다.");
    }
    reviewForm.reset();
    reviewMessage.textContent = "리뷰를 등록했습니다.";
    await loadReviews();
  } catch (error) {
    reviewMessage.textContent = error.message || "리뷰를 등록하지 못했습니다.";
  } finally {
    submitButton.disabled = false;
  }
});

showProduct();
