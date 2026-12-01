const defaults = {
  adapter: "node-sqlite",
  maxConnections: Number(process.env.TRAILS_MAX_THREADS ?? 10),
  timeout: 5000,
  defaultTransactionMode: "immediate",
};

export default {
  development: { primary: { ...defaults, database: "storage/db/development.sqlite3" } },
  test: { primary: { ...defaults, database: "storage/db/test.sqlite3" } },
  production: {
    primary: {
      ...defaults,
      database: process.env.CAMPFIRE_DATABASE ?? "storage/db/production.sqlite3",
    },
  },
};
