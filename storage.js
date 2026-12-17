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

  const cart = [];
  let hasInvalidItems = false;
  let migratedColor = null;
  for (const item of storedCart) {
    if (
      item === null ||
      typeof item !== 'object' ||
      !isValidQuantity(item.quantity)
    ) {
      hasInvalidItems = true;
      continue;
    }

    const product = products.find((candidate) => candidate.id === item.productId);
    if (!product) {
      hasInvalidItems = true;
      continue;
    }

    const colors = product.options?.color ?? [];
    if (colors.length) {
      const color = item.color ?? colors[0];
      if (!colors.includes(color)) {
        hasInvalidItems = true;
        continue;
      }
      if (item.color === undefined && migratedColor === null) {
        migratedColor = color;
      }
      cart.push({ productId: product.id, quantity: item.quantity, color });
      continue;
    }

    if (item.color !== undefined) {
      hasInvalidItems = true;
      continue;
    }
    cart.push({ productId: product.id, quantity: item.quantity });
  }

  return {
    cart,
    warning:
      hasInvalidItems
        ? '일부 항목이 올바르지 않아 제외했습니다.'
        : migratedColor
          ? `색상이 지정되지 않은 기존 상품은 ${migratedColor} 색상으로 선택했습니다.`
          : null,
  };
}
