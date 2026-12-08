import { formatRupees } from "../cart/format";

export default function CartItem({ item }) {
  return (
    <li>
      {item.name} x {item.qty} = {formatRupees(item.price * item.qty)}
    </li>
  );
}
