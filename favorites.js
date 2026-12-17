import { addItem } from "./cart.js";
import { apiFetch } from "./api.js";
import { loadCart, saveCart } from "./storage.js";

const list = document.querySelector("#favorites-list");
const message = document.querySelector("#favorites-message");
const formatPrice = new Intl.NumberFormat("ko-KR");
let catalogProducts = [];

function showLoginPrompt() {
  message.textContent = "찜 목록은 로그인한 회원만 볼 수 있습니다. ";
  const link = document.createElement("a");
  link.href = "./login.html";
  link.textContent = "로그인";
  message.append(link);
}

function addProductToCart(product) {
  try {
    const restored = loadCart(localStorage, catalogProducts);
    saveCart(localStorage, addItem(
      restored.cart,
      product.id,
      1,
      product.options?.color?.[0],
    ));
    message.textContent = `${product.name}을(를) 장바구니에 담았습니다.`;
  } catch (error) {
    message.textContent = error.message || "장바구니에 담지 못했습니다.";
  }
}

async function loadFavorites() {
  try {
    const response = await apiFetch("/api/favorites");
    if (response.status === 401) {
      showLoginPrompt();
      return;
    }
    const result = await response.json();
    if (!response.ok) {
      throw new Error(result.error || "찜 목록을 불러오지 못했습니다.");
    }
    const productsResponse = await fetch("./products.json");
    if (!productsResponse.ok) {
      throw new Error("상품 정보를 불러오지 못했습니다.");
    }
    catalogProducts = await productsResponse.json();
    if (!result.favorites.length) {
      message.textContent = "아직 찜한 상품이 없습니다.";
      return;
    }

    list.replaceChildren(...result.favorites.map((product) => {
      const item = document.createElement("li");
      item.className = "favorite-product";

      const link = document.createElement("a");
      link.href = `./product.html?id=${encodeURIComponent(product.id)}`;
      link.className = "favorite-product-link";
      link.textContent = `${product.name} · ${formatPrice.format(product.price)}원`;

      const actions = document.createElement("div");
      actions.className = "favorite-product-actions";

      const addButton = document.createElement("button");
      addButton.type = "button";
      addButton.textContent = "장바구니 담기";
      addButton.addEventListener("click", () => addProductToCart(product));

      const removeButton = document.createElement("button");
      removeButton.type = "button";
      removeButton.className = "secondary-button";
      removeButton.textContent = "찜 취소";
      removeButton.addEventListener("click", async () => {
        removeButton.disabled = true;
        try {
          const removeResponse = await apiFetch(
            `/api/favorites/${encodeURIComponent(product.id)}`,
            { method: "DELETE" },
          );
          const removeResult = await removeResponse.json();
          if (!removeResponse.ok) {
            throw new Error(removeResult.error || "찜을 취소하지 못했습니다.");
          }
          await loadFavorites();
        } catch (error) {
          message.textContent = error.message || "찜을 취소하지 못했습니다.";
          removeButton.disabled = false;
        }
      });

      actions.append(addButton, removeButton);
      item.append(link, actions);
      return item;
    }));
    message.textContent = "";
  } catch (error) {
    console.error("찜 목록을 불러오지 못했습니다.", error);
    message.textContent = error.message || "찜 목록을 불러오지 못했습니다.";
  }
}

loadFavorites();
