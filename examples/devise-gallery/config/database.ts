import { env } from "@blazetrails/ruby-compat/process-adapter";

export default {
  development: {
    adapter: "sqlite3",
    maxConnections: Number(env.TRAILS_MAX_THREADS ?? 5),
    database: "storage/development.sqlite3",
  },
  test: {
    adapter: "sqlite3",
    maxConnections: Number(env.TRAILS_MAX_THREADS ?? 5),
    database: "storage/test.sqlite3",
  },
  production: {
    adapter: "sqlite3",
    maxConnections: Number(env.TRAILS_MAX_THREADS ?? 5),
    database: "storage/production.sqlite3",
  },
};
