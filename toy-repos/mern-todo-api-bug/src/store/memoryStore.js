// In-memory todo store. Same methods as mongoStore, used in tests and local dev.
const { randomUUID } = require("node:crypto");

function createMemoryStore() {
  const todos = new Map();
  return {
    async list() {
      return [...todos.values()];
    },
    async create(data) {
      const todo = { id: randomUUID(), ...data };
      todos.set(todo.id, todo);
      return todo;
    },
    async update(id, changes) {
      const todo = todos.get(id);
      if (!todo) return null;
      const updated = { ...todo, ...changes };
      todos.set(id, updated);
      return updated;
    },
    async remove(id) {
      return todos.delete(id);
    },
  };
}

module.exports = { createMemoryStore };
