const { formatRupees } = require("../src/cart/format");

test("formats with two decimals", () => {
  expect(formatRupees(12.5)).toBe("₹12.50");
});
