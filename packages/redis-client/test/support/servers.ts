import { RedisClient } from "@blazetrails/redis-client";
import { relative, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { Toxiproxy } from "./toxiproxy.js";

const ROOT = resolve(import.meta.dirname, "../..");

export const HOST = "127.0.0.1";
export const CERTS_PATH = resolve(ROOT, "test/fixtures/certs");
export const SENTINEL_NAME = "cache";

export interface ServerManager {
  name: string;
  host: string;
  port: number;
}

export const REDIS = {
  name: "redis",
  host: HOST,
  port: 16379,
  tlsPort: 26379,
  socketFile: relative(process.cwd(), resolve(ROOT, "tmp/redis.sock")),
};

export const SENTINEL_REDIS: ServerManager = { name: "sentinel_redis", host: HOST, port: 16385 };

export const REDIS_REPLICA: ServerManager = { name: "redis_replica", host: HOST, port: 16381 };

export const REDIS_REPLICA_2: ServerManager = { name: "redis_replica_2", host: HOST, port: 16383 };

export const SENTINELS: readonly ServerManager[] = Object.freeze([
  { name: "redis_sentinel_1", host: HOST, port: 26300 },
  { name: "redis_sentinel_2", host: HOST, port: 26302 },
  { name: "redis_sentinel_3", host: HOST, port: 26304 },
]);

async function direct<T>(
  server: ServerManager,
  block: (client: RedisClient) => Promise<T>,
): Promise<T> {
  const client = new RedisClient({ host: server.host, port: server.port + 1, timeout: 1 });
  try {
    return await block(client);
  } finally {
    client.close();
  }
}

async function isSettled(): Promise<boolean> {
  const role = async (server: ServerManager) =>
    await direct(server, (client) => client.call<unknown[]>("ROLE"));
  if ((await role(SENTINEL_REDIS))[0] !== "master") return false;
  for (const replica of [REDIS_REPLICA, REDIS_REPLICA_2]) {
    const [name, , port, state] = await role(replica);
    const follows = port === SENTINEL_REDIS.port || port === SENTINEL_REDIS.port + 1;
    if (name !== "slave" || !follows || state !== "connected") return false;
  }
  for (const sentinel of SENTINELS) {
    const master = await direct(sentinel, (client) =>
      client.call<Record<string, string>>("SENTINEL", "MASTER", SENTINEL_NAME).catch(() => null),
    );
    if (master?.flags !== "master" || master.port !== String(SENTINEL_REDIS.port)) return false;
  }
  return true;
}

export async function resetSentinels(): Promise<void> {
  await Toxiproxy.reset();
  if (await isSettled()) return;

  for (const sentinel of SENTINELS) {
    await direct(sentinel, (client) =>
      client.call("SENTINEL", "REMOVE", SENTINEL_NAME).catch(() => null),
    );
  }
  await direct(SENTINEL_REDIS, (client) => client.call("REPLICAOF", "NO", "ONE"));
  for (const replica of [REDIS_REPLICA, REDIS_REPLICA_2]) {
    await direct(replica, (client) =>
      client.call("REPLICAOF", SENTINEL_REDIS.host, SENTINEL_REDIS.port + 1),
    );
  }
  for (const sentinel of SENTINELS) {
    await direct(sentinel, async (client) => {
      const { host, port } = SENTINEL_REDIS;
      await client.call("SENTINEL", "MONITOR", SENTINEL_NAME, host, port, 2);
      await client.call(
        ...["SENTINEL", "SET", SENTINEL_NAME],
        ...["down-after-milliseconds", 10, "failover-timeout", 2000, "parallel-syncs", 1],
      );
    });
  }
  for (let i = 0; i < 200 && !(await isSettled()); i++) await sleep(50);
}
