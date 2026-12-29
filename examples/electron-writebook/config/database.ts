const defaults = {
  adapter: "node-sqlite",
  maxConnections: Number(process.env.TRAILS_MAX_THREADS ?? 10),
  timeout: 5000,
};

export default {
  development: { ...defaults, database: "storage/development.sqlite3" },
  test: { ...defaults, database: "storage/test.sqlite3" },
  production: {
    ...defaults,
    database: process.env.WRITEBOOK_DATABASE ?? "storage/production.sqlite3",
  },
};
