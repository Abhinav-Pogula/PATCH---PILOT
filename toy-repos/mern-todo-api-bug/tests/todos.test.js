const request = require("supertest");
const { createApp } = require("../src/app");
const { createMemoryStore } = require("../src/store/memoryStore");

let app;

beforeEach(() => {
  app = createApp(createMemoryStore());
});

test("POST /todos creates a todo", async () => {
  const res = await request(app).post("/todos").send({ title: "Buy milk" });
  expect(res.status).toBe(201);
  expect(res.body).toMatchObject({ title: "Buy milk", done: false });
});

test("POST /todos rejects an empty title", async () => {
  const res = await request(app).post("/todos").send({ title: "  " });
  expect(res.status).toBe(400);
});

test("GET /todos lists todos", async () => {
  await request(app).post("/todos").send({ title: "A" });
  await request(app).post("/todos").send({ title: "B" });
  const res = await request(app).get("/todos");
  expect(res.body.map((t) => t.title)).toEqual(["A", "B"]);
});

test("PATCH /todos/:id marks a todo as done", async () => {
  const created = await request(app).post("/todos").send({ title: "A" });
  const res = await request(app).patch(`/todos/${created.body.id}`).send({ done: true });
  expect(res.status).toBe(200);
  expect(res.body.done).toBe(true);
});

test("PATCH /todos/:id returns 404 for an unknown id", async () => {
  const res = await request(app).patch("/todos/nope").send({ done: true });
  expect(res.status).toBe(404);
});

test("DELETE /todos/:id removes a todo", async () => {
  const created = await request(app).post("/todos").send({ title: "A" });
  const res = await request(app).delete(`/todos/${created.body.id}`);
  expect(res.status).toBe(204);
  const list = await request(app).get("/todos");
  expect(list.body).toEqual([]);
});
