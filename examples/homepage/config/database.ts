import "@blazetrails/activerecord/connection-adapters/sqlite3-adapter.js";

const memory = { adapter: "node-sqlite", database: ":memory:", timeout: 5000 };
export default { development: memory, test: memory, production: memory };
