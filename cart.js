export const MIN_QTY = 1;
export const MAX_QTY = 99;
export const FREE_SHIPPING_MIN = 30000;
export const SHIPPING_FEE = 3000;

export function isValidQuantity(qty) {
  return Number.isInteger(qty) && qty >= MIN_QTY && qty <= MAX_QTY;
}

function assertValidQuantity(qty) {
  if (!isValidQuantity(qty)) {
    throw new RangeError(`허용되지 않는 수량: ${qty}`);
  }
}

export function addItem(cart, productId, qty = MIN_QTY, color) {
  assertValidQuantity(qty);

  const existingIndex = cart.findIndex(
    (item) => item.productId === productId && item.color === color,
  );
  if (existingIndex === -1) {
    return [
      ...cart,
      {
        productId,
        quantity: qty,
        ...(color === undefined ? {} : { color }),
      },
    ];
  }

  const quantity = cart[existingIndex].quantity + qty;
  assertValidQuantity(quantity);

  return cart.map((item, index) =>
    index === existingIndex ? { ...item, quantity } : item,
  );
}

export function setQuantity(cart, productId, qty, color) {
  assertValidQuantity(qty);

  return cart.map((item) =>
    item.productId === productId && (color === undefined || item.color === color)
      ? { ...item, quantity: qty }
      : item,
  );
}

export function removeItem(cart, productId, color) {
  return cart.filter(
    (item) =>
      item.productId !== productId ||
      (color !== undefined && item.color !== color),
  );
}

export function toLines(cart, products) {
  return cart.map((item) => {
    const product = products.find(
      (candidate) => candidate.id === item.productId,
    );
    if (!product) {
      throw new Error(`상품을 찾을 수 없습니다: ${item.productId}`);
    }

    return {
      productId: item.productId,
      name: product.name,
      price: product.price,
      qty: item.quantity,
      color: item.color,
    };
  });
}

export function total(lines) {
  return lines.reduce((subtotal, line) => {
    assertValidQuantity(line.qty);
    return subtotal + line.price * line.qty;
  }, 0);
}

export function shippingFee(subtotal) {
  return subtotal === 0 || subtotal >= FREE_SHIPPING_MIN ? 0 : SHIPPING_FEE;
}

export function summarize(cart, products) {
  const subtotal = total(toLines(cart, products));
  const discount = 0;
  const shipping = shippingFee(subtotal);

  return {
    subtotal,
    discount,
    shipping,
    payable: subtotal - discount + shipping,
  };
}
