// MongoDB todo store. Pass in a collection from the official "mongodb" driver,
// e.g. client.db("app").collection("todos"). Same methods as memoryStore.
const { randomUUID } = require("node:crypto");

function createMongoStore(collection) {
  const clean = (doc) => (doc ? { id: doc._id, title: doc.title, done: doc.done } : null);
  return {
    async list() {
      return (await collection.find({}).toArray()).map(clean);
    },
    async create(data) {
      const doc = { _id: randomUUID(), ...data };
      await collection.insertOne(doc);
      return clean(doc);
    },
    async update(id, changes) {
      const doc = await collection.findOneAndUpdate(
        { _id: id },
        { $set: changes },
        { returnDocument: "after" },
      );
      return clean(doc);
    },
    async remove(id) {
      const result = await collection.deleteOne({ _id: id });
      return result.deletedCount === 1;
    },
  };
}

module.exports = { createMongoStore };
