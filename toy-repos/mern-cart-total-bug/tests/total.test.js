const { subtotal, shipping, cartTotal } = require("../src/cart/total");

const items = [
  { name: "Pen", price: 20, qty: 3 },
  { name: "Notebook", price: 70, qty: 2 },
];

test("subtotal multiplies price by quantity", () => {
  expect(subtotal(items)).toBe(200);
});

test("shipping is charged below the free-shipping limit", () => {
  expect(shipping(200)).toBe(40);
});

test("shipping is free from 500", () => {
  expect(shipping(500)).toBe(0);
});

test("total without discount adds shipping", () => {
  expect(cartTotal(items)).toBe(240);
});

test("empty cart costs nothing", () => {
  expect(cartTotal([])).toBe(0);
});

test("discount outside 0-100 is rejected", () => {
  expect(() => cartTotal(items, 120)).toThrow(RangeError);
});
