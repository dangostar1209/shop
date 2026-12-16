import { isValidQuantity } from './cart.js';

export const STORAGE_KEY = 'baram-cart';

export function saveCart(storage, cart) {
  storage.setItem(STORAGE_KEY, JSON.stringify(cart));
}

export function loadCart(storage, products) {
  let storedCart;
  try {
    storedCart = JSON.parse(storage.getItem(STORAGE_KEY) || '[]');
  } catch {
    return { cart: [], warning: '저장된 장바구니를 읽지 못해 비웠습니다.' };
  }

  if (!Array.isArray(storedCart)) {
    return { cart: [], warning: '저장된 장바구니 형식이 달라 비웠습니다.' };
  }

  const cart = storedCart.filter(
    (item) =>
      item !== null &&
      typeof item === 'object' &&
      products.some((product) => product.id === item.productId) &&
      isValidQuantity(item.quantity),
  );

  return {
    cart,
    warning:
      cart.length === storedCart.length
        ? null
        : '일부 항목이 올바르지 않아 제외했습니다.',
  };
}
