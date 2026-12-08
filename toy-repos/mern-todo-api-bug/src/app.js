// Builds the Express app. The store is passed in, so tests can use an in-memory one.
const express = require("express");
const { todoRouter } = require("./routes/todos");

function createApp(store) {
  const app = express();
  app.use(express.json());
  app.use("/todos", todoRouter(store));
  app.use((req, res) => res.status(404).json({ error: "Not found" }));
  return app;
}

module.exports = { createApp };
