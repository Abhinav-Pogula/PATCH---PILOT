# parse_date() crashes on day-first dates like 25/12/2024

Labels: bug, good first issue

## What happens
```python
>>> from date_parser.parse import parse_date
>>> parse_date("25/12/2024")
Traceback (most recent call last):
  ...
ValueError: time data '25/12/2024' does not match format '%m/%d/%Y'
```
Also, `parse_date("05/01/2024")` returns `date(2024, 5, 1)` (1 May) instead of 5 January.

## What I expected
`date(2024, 12, 25)` and `date(2024, 1, 5)`. The docs say slash dates are day first (DD/MM/YYYY).
