import "@blazetrails/activerecord/connection-adapters/postgresql-adapter.js";

const db = {
  adapter: "postgresql",
  url: process.env.NETLIFY_DB_URL,
  preparedStatements: false,
};
export default { development: db, production: db };
