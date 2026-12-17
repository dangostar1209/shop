import { apiFetch } from "./api.js";

const accountMessage = document.querySelector("#account-message");
const profileForm = document.querySelector("#profile-form");
const profileMessage = document.querySelector("#profile-message");
const passwordForm = document.querySelector("#password-form");
const passwordMessage = document.querySelector("#password-message");
const ordersList = document.querySelector("#account-orders");
const ordersEmpty = document.querySelector("#orders-empty");
const favoritesList = document.querySelector("#account-favorites");
const favoritesEmpty = document.querySelector("#account-favorites-empty");
const reviewsList = document.querySelector("#account-reviews");
const reviewsEmpty = document.querySelector("#account-reviews-empty");
const formatPrice = new Intl.NumberFormat("ko-KR");

function createFavoriteLink(product) {
  const item = document.createElement("li");
  item.className = "favorite-product";
  const link = document.createElement("a");
  link.href = `./product.html?id=${encodeURIComponent(product.id)}`;
  link.className = "favorite-product-link";
  link.textContent = `${product.name} · ${formatPrice.format(product.price)}원`;
  item.append(link);
  return item;
}

function renderOrders(orders) {
  ordersList.replaceChildren(...orders.map((order) => {
    const item = document.createElement("li");
    item.className = "account-order";
    const heading = document.createElement("h3");
    heading.textContent = `주문 번호 ${order.id}`;
    const meta = document.createElement("p");
    const createdAt = new Date(order.createdAt);
    meta.textContent = `${createdAt.toLocaleString("ko-KR")} · ${order.status}`;
    const payment = document.createElement("p");
    payment.textContent = `결제 방법: ${order.paymentMethod}`;
    const lines = document.createElement("ul");
    for (const orderItem of order.items) {
      const line = document.createElement("li");
      line.textContent =
        `${orderItem.name}${orderItem.color ? ` · ${orderItem.color}` : ""} × ${orderItem.quantity} · ${formatPrice.format(orderItem.lineTotal)}원`;
      lines.append(line);
    }
    const total = document.createElement("p");
    total.className = "account-order-total";
    total.textContent =
      `합계 ${formatPrice.format(order.payable)}원 (상품 ${formatPrice.format(order.subtotal)}원 · 배송비 ${formatPrice.format(order.shipping)}원)`;
    item.append(heading, meta, payment, lines, total);
    return item;
  }));
  ordersEmpty.hidden = orders.length > 0;
}

function createReviewEditor(review, product) {
  const item = document.createElement("li");
  item.className = "review-item";
  const heading = document.createElement("div");
  heading.className = "review-item-heading";
  const link = document.createElement("a");
  link.href = `./product.html?id=${encodeURIComponent(review.productId)}`;
  link.textContent = review.productName || product?.name || "상품 정보 없음";
  const stars = document.createElement("span");
  stars.textContent = `${"★".repeat(review.rating)}${"☆".repeat(5 - review.rating)}`;
  heading.append(link, stars);
  const body = document.createElement("p");
  body.textContent = review.body;

  const actions = document.createElement("div");
  actions.className = "review-actions";
  const editButton = document.createElement("button");
  editButton.type = "button";
  editButton.className = "secondary-button";
  editButton.textContent = "수정";
  const deleteButton = document.createElement("button");
  deleteButton.type = "button";
  deleteButton.className = "secondary-button";
  deleteButton.textContent = "삭제";

  const form = document.createElement("form");
  form.className = "review-edit-form";
  form.hidden = true;
  const ratingLabel = document.createElement("label");
  ratingLabel.textContent = "별점";
  const ratingSelect = document.createElement("select");
  ratingSelect.name = "rating";
  for (let rating = 5; rating >= 1; rating -= 1) {
    const option = document.createElement("option");
    option.value = String(rating);
    option.textContent = `${rating}점`;
    option.selected = rating === review.rating;
    ratingSelect.append(option);
  }
  const bodyLabel = document.createElement("label");
  bodyLabel.textContent = "리뷰 내용";
  const bodyInput = document.createElement("textarea");
  bodyInput.name = "body";
  bodyInput.maxLength = 1000;
  bodyInput.required = true;
  bodyInput.value = review.body;
  const saveButton = document.createElement("button");
  saveButton.type = "submit";
  saveButton.textContent = "수정 저장";
  const feedback = document.createElement("p");
  feedback.className = "status-message";
  feedback.setAttribute("role", "status");
  form.append(ratingLabel, ratingSelect, bodyLabel, bodyInput, feedback, saveButton);

  editButton.addEventListener("click", () => {
    form.hidden = !form.hidden;
  });
  deleteButton.addEventListener("click", async () => {
    deleteButton.disabled = true;
    try {
      const response = await apiFetch(`/api/reviews/${review.id}`, { method: "DELETE" });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error || "리뷰를 삭제하지 못했습니다.");
      }
      await loadAccount();
    } catch (error) {
      feedback.textContent = error.message || "리뷰를 삭제하지 못했습니다.";
      deleteButton.disabled = false;
    }
  });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    saveButton.disabled = true;
    try {
      const response = await apiFetch(`/api/reviews/${review.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rating: Number(ratingSelect.value),
          body: bodyInput.value,
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error || "리뷰를 수정하지 못했습니다.");
      }
      await loadAccount();
    } catch (error) {
      feedback.textContent = error.message || "리뷰를 수정하지 못했습니다.";
      saveButton.disabled = false;
    }
  });

  actions.append(editButton, deleteButton);
  item.append(heading, body, actions, form);
  return item;
}

async function loadAccount() {
  try {
    const response = await apiFetch("/api/account");
    if (response.status === 401) {
      window.location.assign("./login.html");
      return;
    }
    const result = await response.json();
    if (!response.ok) {
      throw new Error(result.error || "마이페이지 정보를 불러오지 못했습니다.");
    }

    accountMessage.textContent = "";
    document.querySelector("#account-greeting").textContent =
      `${result.user.name || result.user.username}님, 반가워요.`;
    document.querySelector("#account-username").textContent =
      `아이디: ${result.user.username}`;
    profileForm.elements.name.value = result.user.name;
    profileForm.elements.phone.value = result.user.phone;
    profileForm.elements.address.value = result.user.address;
    renderOrders(result.orders);
    favoritesList.replaceChildren(...result.favorites.map(createFavoriteLink));
    favoritesEmpty.hidden = result.favorites.length > 0;
    const productsResponse = await fetch("./products.json");
    const products = productsResponse.ok ? await productsResponse.json() : [];
    const productCatalog = new Map(products.map((product) => [product.id, product]));
    reviewsList.replaceChildren(
      ...result.reviews.map((review) =>
        createReviewEditor(review, productCatalog.get(review.productId)),
      ),
    );
    reviewsEmpty.hidden = result.reviews.length > 0;
  } catch (error) {
    console.error("마이페이지를 불러오지 못했습니다.", error);
    accountMessage.textContent = error.message || "마이페이지를 불러오지 못했습니다.";
  }
}

profileForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const saveButton = profileForm.querySelector('button[type="submit"]');
  saveButton.disabled = true;
  profileMessage.textContent = "회원 정보를 저장하고 있습니다.";
  try {
    const response = await apiFetch("/api/account", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: profileForm.elements.name.value,
        phone: profileForm.elements.phone.value,
        address: profileForm.elements.address.value,
      }),
    });
    const result = await response.json();
    if (!response.ok) {
      throw new Error(result.error || "회원 정보를 저장하지 못했습니다.");
    }
    profileMessage.textContent = "회원 정보를 저장했습니다.";
    document.querySelector("#account-greeting").textContent =
      `${result.user.name || result.user.username}님, 반가워요.`;
  } catch (error) {
    profileMessage.textContent = error.message || "회원 정보를 저장하지 못했습니다.";
  } finally {
    saveButton.disabled = false;
  }
});

passwordForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (passwordForm.elements.newPassword.value !== passwordForm.elements.newPasswordConfirm.value) {
    passwordMessage.textContent = "새 비밀번호가 서로 다릅니다.";
    return;
  }
  const saveButton = passwordForm.querySelector('button[type="submit"]');
  saveButton.disabled = true;
  passwordMessage.textContent = "비밀번호를 변경하고 있습니다.";
  try {
    const response = await apiFetch("/api/account/password", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        currentPassword: passwordForm.elements.currentPassword.value,
        newPassword: passwordForm.elements.newPassword.value,
      }),
    });
    const result = await response.json();
    if (!response.ok) {
      throw new Error(result.error || "비밀번호를 변경하지 못했습니다.");
    }
    passwordForm.reset();
    passwordMessage.textContent = "비밀번호를 변경했습니다.";
  } catch (error) {
    passwordMessage.textContent = error.message || "비밀번호를 변경하지 못했습니다.";
  } finally {
    saveButton.disabled = false;
  }
});

loadAccount();
