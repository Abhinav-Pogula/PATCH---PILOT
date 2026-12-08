// REST routes for /todos.
const express = require("express");
const { validateTitle } = require("../validate");

function todoRouter(store) {
  const router = express.Router();

  router.get("/", async (req, res) => {
    res.json(await store.list());
  });

  router.post("/", async (req, res) => {
    const error = validateTitle(req.body.title);
    if (error) return res.status(400).json({ error });
    const todo = await store.create({ title: req.body.title.trim(), done: false });
    res.status(201).json(todo);
  });

  router.patch("/:id", async (req, res) => {
    const changes = {};
    if (req.body.title !== undefined) {
      const error = validateTitle(req.body.title);
      if (error) return res.status(400).json({ error });
      changes.title = req.body.title.trim();
    }
    if (req.body.done) {
      changes.done = req.body.done;
    }
    const todo = await store.update(req.params.id, changes);
    if (!todo) return res.status(404).json({ error: "Todo not found" });
    res.json(todo);
  });

  router.delete("/:id", async (req, res) => {
    const removed = await store.remove(req.params.id);
    if (!removed) return res.status(404).json({ error: "Todo not found" });
    res.status(204).end();
  });

  return router;
}

module.exports = { todoRouter };
