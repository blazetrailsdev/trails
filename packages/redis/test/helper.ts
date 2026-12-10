import { Distributed, Redis, type RedisOptions } from "@blazetrails/redis";

const url = new URL(process.env.REDIS_URL ?? "redis://127.0.0.1:6381");

export const PORT = Number(url.port || 6379);
export const DB = 15;
export const TIMEOUT = 1.0;
export const OPTIONS: RedisOptions = Object.freeze({ port: PORT, db: DB, timeout: TIMEOUT });
export const NODES = Object.freeze([`redis://127.0.0.1:${PORT}/${DB}`]);

export function newClient(options: RedisOptions = {}): Redis {
  return new Redis({ ...OPTIONS, host: "127.0.0.1", ...options });
}

export function newDistributed(options: RedisOptions = {}): Distributed {
  return new Distributed([...NODES], { ...OPTIONS, ...options });
}
