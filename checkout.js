import { summarize } from "./cart.js";
import { apiFetch } from "./api.js";
import { loadCart, STORAGE_KEY } from "./storage.js";

const checkoutMessage = document.querySelector("#checkout-message");
const checkoutGrid = document.querySelector(".checkout-grid");
const checkoutItems = document.querySelector("#checkout-items");
const checkoutTotals = document.querySelector("#checkout-totals");
const checkoutTitle = document.querySelector("#checkout-title");
const checkoutSubtitle = document.querySelector("#checkout-subtitle");
const orderForm = document.querySelector("#order-form");
const orderFeedback = document.querySelector("#order-feedback");
const orderConfirmation = document.querySelector("#order-confirmation");
const confirmationOrderId = document.querySelector("#confirmation-order-id");
const confirmationName = document.querySelector("#confirmation-name");
const confirmationPhone = document.querySelector("#confirmation-phone");
const confirmationAddress = document.querySelector("#confirmation-address");
const confirmationPaymentMethod = document.querySelector("#confirmation-payment-method");
const confirmationItems = document.querySelector("#confirmation-items");
const confirmationSubtotal = document.querySelector("#confirmation-subtotal");
const confirmationShipping = document.querySelector("#confirmation-shipping");
const confirmationPayable = document.querySelector("#confirmation-payable");
const confirmationNote = document.querySelector("#confirmation-note");
const formatPrice = new Intl.NumberFormat("ko-KR");
let checkoutCart = [];

function renderOrder(cart, products) {
  const productCatalog = new Map(products.map((product) => [product.id, product]));
  const rows = cart.map((item) => {
    const product = productCatalog.get(item.productId);
    if (!product) {
      throw new Error(`상품을 찾을 수 없습니다: ${item.productId}`);
    }

    const row = document.createElement("li");
    row.className = "checkout-item";

    const name = document.createElement("span");
    name.textContent =
      `${product.name}${item.color ? ` · ${item.color}` : ""} × ${item.quantity}`;

    const unitPrice = document.createElement("span");
    unitPrice.textContent = `${formatPrice.format(product.price)}원`;

    row.append(name, unitPrice);
    return row;
  });

  checkoutItems.replaceChildren(...rows);

  const totals = summarize(cart, products);
  checkoutTotals.textContent = [
    `소계 ${formatPrice.format(totals.subtotal)}원`,
    `배송비 ${formatPrice.format(totals.shipping)}원`,
    `합계 ${formatPrice.format(totals.payable)}원`,
  ].join(" · ");
}

function renderConfirmation(order) {
  confirmationOrderId.textContent = `주문 번호: ${order.id}`;
  confirmationName.textContent = order.customer.name;
  confirmationPhone.textContent = order.customer.phone;
  confirmationAddress.textContent = order.customer.address;
  confirmationPaymentMethod.textContent = order.paymentMethod;

  const rows = order.items.map((item) => {
    const row = document.createElement("li");
    row.className = "checkout-item";

    const name = document.createElement("span");
    name.textContent =
      `${item.name}${item.color ? ` · ${item.color}` : ""} × ${item.quantity}`;

    const lineTotal = document.createElement("span");
    lineTotal.textContent = `${formatPrice.format(item.lineTotal)}원`;

    row.append(name, lineTotal);
    return row;
  });
  confirmationItems.replaceChildren(...rows);

  confirmationSubtotal.textContent = `${formatPrice.format(order.totals.subtotal)}원`;
  confirmationShipping.textContent = `${formatPrice.format(order.totals.shipping)}원`;
  confirmationPayable.textContent = `${formatPrice.format(order.totals.payable)}원`;
}

async function showCheckout() {
  orderForm.hidden = true;

  try {
    const response = await fetch("./products.json");
    if (!response.ok) {
      checkoutMessage.textContent =
        `상품 데이터를 불러오지 못했습니다. (HTTP ${response.status})`;
      return;
    }

    const products = await response.json();
    if (!Array.isArray(products)) {
      checkoutMessage.textContent = "상품 데이터 형식이 올바르지 않습니다.";
      return;
    }
    const restored = loadCart(localStorage, products);
    if (!restored.cart.length) {
      checkoutMessage.textContent =
        restored.warning ?? "장바구니가 비어 있습니다. 상품을 먼저 담아 주세요.";
      return;
    }

    checkoutMessage.textContent = restored.warning ?? "";
    checkoutCart = restored.cart;
    renderOrder(restored.cart, products);
    orderForm.hidden = false;
  } catch (error) {
    console.error("주문 페이지를 불러오는 중 문제가 생겼습니다.", error);
    checkoutMessage.textContent = "주문 정보를 불러오지 못했습니다.";
  }
}

orderForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const submitButton = orderForm.querySelector('button[type="submit"]');
  submitButton.disabled = true;
  orderFeedback.textContent = "주문을 저장하고 있습니다.";

  try {
    const formData = new FormData(orderForm);
    const response = await apiFetch("/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        customer: {
          name: formData.get("name"),
          phone: formData.get("phone"),
          address: formData.get("address"),
        },
        paymentMethod: formData.get("paymentMethod"),
        items: checkoutCart,
      }),
    });
    if (!response.headers.get("content-type")?.includes("application/json")) {
      throw new Error("주문 저장 서버에 연결할 수 없습니다. 터미널에서 npm start를 실행해 주세요.");
    }
    const result = await response.json();
    if (!response.ok) {
      throw new Error(result.error || `주문 저장 실패 (HTTP ${response.status})`);
    }

    renderConfirmation(result);
    checkoutTitle.textContent = "주문 완료";
    checkoutSubtitle.textContent = "주문 내용을 확인해 주세요.";
    document.title = "주문 완료 | 바람상점";
    checkoutGrid.hidden = true;
    orderConfirmation.hidden = false;
    orderForm.reset();
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch (error) {
      console.error("주문은 저장했지만 장바구니를 비우지 못했습니다.", error);
      confirmationNote.textContent = "주문은 저장했지만 장바구니를 비우지 못했습니다.";
    }
  } catch (error) {
    console.error("주문을 저장하지 못했습니다.", error);
    orderFeedback.textContent =
      error instanceof TypeError || error instanceof SyntaxError
        ? "주문 서버에 연결할 수 없습니다. 터미널에서 npm start로 로컬 서버를 실행해 주세요."
        : error.message || "주문을 저장하지 못했습니다. 다시 시도해 주세요.";
  } finally {
    submitButton.disabled = false;
  }
});

showCheckout();
