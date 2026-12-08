# Can't mark a finished todo as not done again

Labels: bug, good first issue

## What happens
1. `POST /todos` with `{"title": "Buy milk"}`, which creates a todo with `done: false`.
2. `PATCH /todos/<id>` with `{"done": true}`, which works, and `done` is now `true`.
3. `PATCH /todos/<id>` with `{"done": false}`. It returns 200, but the todo still has `done: true`.

## What I expected
After step 3 the todo should have `done: false`.
