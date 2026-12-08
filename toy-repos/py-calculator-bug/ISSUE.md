# median() returns the wrong value for lists with an even number of items

Labels: bug, good first issue

## What happens
```python
>>> from calculator.stats import median
>>> median([1, 2, 3, 4])
3.0
```

## What I expected
`2.5`. For an even number of values, the median should be the average of the two middle values.

## Notes
Odd-length lists work fine: `median([3, 1, 2])` returns `2.0`.
