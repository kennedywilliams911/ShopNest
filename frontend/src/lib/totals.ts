// Mirrors the API's checkout maths (shipping 3500, tax 7% of subtotal). The API is
// the source of truth and recalculates from its own prices when the order is placed.
export const SHIPPING = 3500;
export const TAX_RATE = 0.07;

export function estimate(subtotal: number) {
  const tax = Math.round(subtotal * TAX_RATE);
  return { shipping: SHIPPING, tax, total: subtotal + SHIPPING + tax };
}
