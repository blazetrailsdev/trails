import { env } from "@blazetrails/ruby-compat/process-adapter";

export default {
  development: {
    adapter: "sqlite3",
    maxConnections: Number(env.TRAILS_MAX_THREADS ?? 5),
    timeout: 5000,
    database: "storage/development.sqlite3",
  },
  test: {
    adapter: "sqlite3",
    maxConnections: Number(env.TRAILS_MAX_THREADS ?? 5),
    timeout: 5000,
    database: "storage/test.sqlite3",
  },
  playground: { adapter: "expo-sqlite", database: "browser.db" },
  production: {
    adapter: "sqlite3",
    maxConnections: Number(env.TRAILS_MAX_THREADS ?? 5),
    timeout: 5000,
    database: "storage/production.sqlite3",
  },
};
