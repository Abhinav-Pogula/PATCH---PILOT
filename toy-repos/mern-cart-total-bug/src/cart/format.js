// Display helpers for prices.

function formatRupees(amount) {
  return `₹${amount.toFixed(2)}`;
}

module.exports = { formatRupees };
