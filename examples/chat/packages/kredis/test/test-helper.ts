import { afterEach, beforeEach } from "vitest";
import { BaseError } from "@blazetrails/redis";
import { methodMissingPrototype } from "@blazetrails/ruby-compat/method-missing-proxy";
import { Pathname } from "@blazetrails/ruby-compat/pathname";
import { Kredis } from "../lib/kredis.js";
import { Proxy } from "../lib/types/proxy.js";

Kredis.configurator = {
  configFor: () => ({ db: "1" }),
  root: () => new Pathname("."),
};

beforeEach(() => {
  Kredis.globalNamespace = "kredis-test";
});

afterEach(async () => {
  Kredis.globalNamespace = null;
  await Kredis.clearAll();
});

class RedisUnavailableProxy {
  multi(block: () => unknown): unknown {
    return block();
  }

  pipelined(block: () => unknown): unknown {
    return block();
  }

  methodMissing(..._: unknown[]): never {
    throw new BaseError();
  }
}

methodMissingPrototype(RedisUnavailableProxy, { delegate: () => null });

export async function stubRedisDown(
  redisHolder: object,
  block: () => unknown | Promise<unknown>,
): Promise<void> {
  if (!(redisHolder instanceof Proxy)) return;

  Object.defineProperty(redisHolder, "redis", {
    value: () => new RedisUnavailableProxy(),
    configurable: true,
  });
  try {
    await block();
  } finally {
    delete (redisHolder as { redis?: unknown }).redis;
  }
}

export function sleep(seconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, seconds * 1000));
}

export const times = async (n: number, block: (index: number) => unknown): Promise<void> => {
  for (let index = 0; index < n; index++) await block(index);
};
