// Price maths for the cart. Prices are in rupees.

const FREE_SHIPPING_FROM = 500;
const SHIPPING_FEE = 40;

function subtotal(items) {
  return items.reduce((sum, item) => sum + item.price * item.qty, 0);
}

function shipping(amount) {
  if (amount === 0) return 0;
  return amount >= FREE_SHIPPING_FROM ? 0 : SHIPPING_FEE;
}

// discountPercent: 0-100, e.g. 10 means 10% off the subtotal.
function cartTotal(items, discountPercent = 0) {
  if (discountPercent < 0 || discountPercent > 100) {
    throw new RangeError("discountPercent must be between 0 and 100");
  }
  const discounted = subtotal(items) - discountPercent;
  return Math.round((discounted + shipping(discounted)) * 100) / 100;
}

module.exports = { subtotal, shipping, cartTotal, FREE_SHIPPING_FROM, SHIPPING_FEE };
