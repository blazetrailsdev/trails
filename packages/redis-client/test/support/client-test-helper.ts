import {
  type Command,
  type CommandError,
  type ConfigOptions,
  type Pooled,
  RedisClient,
  type RubyConnection,
} from "@blazetrails/redis-client";
import type { Decorator } from "@blazetrails/redis-client";
import { include, rbCallSuper } from "@blazetrails/ruby-compat/include";
import { rbObjDup } from "@blazetrails/ruby-compat/include";
import { expect } from "vitest";
import { CERTS_PATH, HOST, REDIS } from "./servers.js";
import { Toxiproxy } from "./toxiproxy.js";

export const DEFAULT_TIMEOUT = 0.1;

export async function assertRaises<E extends Error>(
  exp: (abstract new (...args: never[]) => E)[],
  _kwargs: object,
  block: () => unknown,
): Promise<E & Pick<CommandError, keyof CommandError>> {
  const error = await Promise.resolve()
    .then(block)
    .then(
      () => null,
      (e: unknown) => e,
    );
  expect(
    exp.some((klass) => error instanceof klass),
    `${String(error)} is no ${exp.map((klass) => klass.name).join(" or ")}`,
  ).toBe(true);
  return error as E & Pick<CommandError, keyof CommandError>;
}

export type AnyClient = RedisClient | Pooled | InstanceType<(typeof Decorator)["Client"]>;

interface FlakyConnection extends RubyConnection {
  _failNow?: boolean;
}

export const FlakyDriver = {
  async write(
    this: FlakyConnection,
    command: Command,
    deadline: number | null = null,
  ): Promise<unknown> {
    const { failures } = this.constructor as unknown as { failures: string[] };
    if (failures[0] === command[0]) {
      failures.shift();
      this._failNow = true;
    }
    return await rbCallSuper(this, FlakyDriver.write, command, deadline);
  },

  async read(this: FlakyConnection, ...args: unknown[]): Promise<unknown> {
    this._failNow ??= false;
    if (this._failNow) {
      throw this.connectionError("simulated failure");
    }

    return await rbCallSuper(this, FlakyDriver.read, ...args);
  },

  async reconnect(this: FlakyConnection, ...args: unknown[]): Promise<unknown> {
    this._failNow = false;
    return await rbCallSuper(this, FlakyDriver.reconnect, ...args);
  },

  async writeMulti(
    this: FlakyConnection,
    commands: Command[],
    deadline: number | null = null,
  ): Promise<null> {
    for (const c of commands) await this.write(c, deadline);
    return null;
  },
};

export function tcpConfig(): ConfigOptions {
  return { host: HOST, port: REDIS.port, timeout: DEFAULT_TIMEOUT };
}

export function sslConfig(): ConfigOptions {
  return {
    host: HOST,
    port: REDIS.tlsPort,
    timeout: DEFAULT_TIMEOUT,
    ssl: true,
    sslParams: {
      cert: `${CERTS_PATH}/client.crt`,
      key: `${CERTS_PATH}/client.key`,
      caFile: `${CERTS_PATH}/ca.crt`,
      verifyMode: 1,
      verifyHostname: true,
    },
  };
}

export function unixConfig(): ConfigOptions {
  return { path: REDIS.socketFile, timeout: DEFAULT_TIMEOUT };
}

export async function travel<T>(seconds: number, block: () => T | Promise<T>): Promise<T> {
  const { now, nowMs } = RedisClient;
  RedisClient.now = () => now() + seconds;
  RedisClient.nowMs = () => nowMs() + seconds * 1000.0;
  try {
    return await block();
  } finally {
    RedisClient.now = now;
    RedisClient.nowMs = nowMs;
  }
}

export async function simulateNetworkErrors<T>(
  client: RedisClient,
  failures: string[],
  block: () => T | Promise<T>,
): Promise<T> {
  client.close();
  client._rawConnection = null;

  const originalConfig = client.config;
  const flakyDriver = class extends (originalConfig.driver as typeof RubyConnection) {
    static failures = failures;
  };
  include(flakyDriver, FlakyDriver);
  const flakyConfig = rbObjDup(originalConfig);
  flakyConfig._driver = flakyDriver;
  try {
    client._config = flakyConfig;
    return await block();
  } finally {
    client._config = originalConfig;
    client.close();
    client._rawConnection = null;
  }
}

export class ClientTest<C extends AnyClient = AnyClient> {
  redis!: C;
  private readonly clients: AnyClient[] = [];

  constructor(private readonly build: (overrides: ConfigOptions) => C) {}

  readonly newClient = (overrides: ConfigOptions = {}): C => {
    const client = this.build(overrides);
    this.clients.push(client);
    return client;
  };

  async setup(): Promise<void> {
    this.redis = this.newClient();
    await this.checkServer();
  }

  async teardown(): Promise<void> {
    for (const client of this.clients.splice(0)) await client.close();
  }

  private async checkServer(): Promise<void> {
    let retried = false;
    for (;;) {
      try {
        await this.redis.call("flushdb", "async");
        return;
      } catch (error) {
        if (retried) throw error;
        retried = true;
        await Toxiproxy.reset();
      }
    }
  }
}
