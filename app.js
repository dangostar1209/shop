const productList = document.querySelector("#product-list");
const statusMessage = document.querySelector("#status");
const formatPrice = new Intl.NumberFormat("ko-KR");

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

  const meta = document.createElement("div");
  meta.className = "product-meta";

  const details = document.createElement("div");
  const id = document.createElement("p");
  id.className = "product-id";
  id.textContent = product.id;

  const name = document.createElement("h3");
  name.className = "product-name";
  name.textContent = product.name;

  const price = document.createElement("p");
  price.className = "product-price";
  price.textContent = `${formatPrice.format(product.price)}원`;

  details.append(id, name);
  meta.append(details, price);
  card.append(artwork, meta);

  return card;
}

async function showProducts() {
  try {
    const response = await fetch("./products.json");
    if (!response.ok) {
      throw new Error(`상품 목록을 불러오지 못했습니다. (${response.status})`);
    }

    const products = await response.json();
    if (!Array.isArray(products)) {
      throw new Error("상품 목록 형식이 올바르지 않습니다.");
    }

    productList.replaceChildren(...products.map(createProductCard));
    statusMessage.textContent = products.length
      ? ""
      : "아직 등록된 상품이 없습니다.";
  } catch (error) {
    console.error("상품을 불러오는 중 문제가 생겼습니다.", error);
    statusMessage.textContent =
      "상품을 불러오지 못했어요. 페이지를 다시 열어 주세요.";
  }
}

showProducts();
