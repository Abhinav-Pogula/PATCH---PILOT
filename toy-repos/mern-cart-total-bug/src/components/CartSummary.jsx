import { cartTotal, subtotal } from "../cart/total";
import { formatRupees } from "../cart/format";
import CartItem from "./CartItem";

export default function CartSummary({ items, discountPercent = 0 }) {
  return (
    <section>
      <ul>
        {items.map((item) => (
          <CartItem key={item.name} item={item} />
        ))}
      </ul>
      <p>Subtotal: {formatRupees(subtotal(items))}</p>
      {discountPercent > 0 && <p>Discount: {discountPercent}%</p>}
      <p>Total: {formatRupees(cartTotal(items, discountPercent))}</p>
    </section>
  );
}
