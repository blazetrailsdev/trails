const defaults = {
  adapter: "node-sqlite",
  maxConnections: Number(process.env.TRAILS_MAX_THREADS ?? 10),
  timeout: 5000,
  defaultTransactionMode: "immediate",
};

const queue = (env: string) => ({
  queue: {
    ...defaults,
    database: `storage/db/${env}_queue.sqlite3`,
    migrationsPaths: "db/queue_migrate",
  },
});

export default {
  development: {
    primary: { ...defaults, database: "storage/db/development.sqlite3" },
    ...queue("development"),
  },
  test: { primary: { ...defaults, database: "storage/db/test.sqlite3" } },
  performance: {
    primary: { ...defaults, database: "storage/db/performance.sqlite3" },
    ...queue("performance"),
  },
  playground: { primary: { adapter: "expo-sqlite", database: "browser.db" } },
  production: {
    primary: {
      ...defaults,
      database: "storage/db/production.sqlite3",
    },
    ...queue("production"),
  },
};
