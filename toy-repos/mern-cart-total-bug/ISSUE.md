# 10% discount takes off ₹10 instead of 10%

Labels: bug, good first issue

## What happens
Cart: 3 pens at ₹20 + 2 notebooks at ₹70, so the subtotal is ₹200. Apply a 10% discount:
```js
cartTotal(items, 10) // returns 230
```
The summary shows Total: ₹230.00.

## What I expected
10% off ₹200 is ₹180, plus ₹40 shipping, so ₹220.
