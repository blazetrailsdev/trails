import "@blazetrails/activerecord/connection-adapters/postgresql-adapter.js";

/**
 * Read by the Node-side tooling (`bin/trails build` and the other `bin/trails` commands). The Worker uploads no
 * `config/database.ts`, so there the configuration is `DATABASE_URL`, seated from the Hyperdrive binding in
 * `worker/index.ts`.
 */
const db = {
  adapter: "postgresql",
  host: "localhost",
  username: "trails",
  password: "trails",
  database: "trails",
};
export default { development: db, test: db, production: db };
