import { ConnectionPool } from "./connection-pool.js";

export const VERSION = "3.0.3";

ConnectionPool.VERSION = VERSION;

declare module "./connection-pool.js" {
  namespace ConnectionPool {
    let VERSION: string;
  }
}
