# word_count() counts too many words when there are extra spaces or newlines

Labels: bug, good first issue

## What happens
```python
>>> from text_utils.counts import word_count
>>> word_count("hello   world")
4
>>> word_count("hello\nworld")
1
```

## What I expected
`2` in both cases. Extra spaces, tabs and newlines between words should not change the count.
