import { RedisClient } from "./redis-client.js";
import type { ClientConfig, MiddlewareBlock } from "./redis-client.js";

export class BasicMiddleware {
  readonly client: RedisClient;

  constructor(client: RedisClient) {
    this.client = client;
  }

  async connect<T>(_config: ClientConfig, block: MiddlewareBlock<T>): Promise<T> {
    return await block();
  }

  async call<T>(command: unknown, _config: ClientConfig, block: MiddlewareBlock<T>): Promise<T> {
    return await block(command);
  }

  async callPipelined<T>(
    command: unknown,
    _config: ClientConfig,
    block: MiddlewareBlock<T>,
  ): Promise<T> {
    return await block(command);
  }
}

export class Middlewares extends BasicMiddleware {}

RedisClient.BasicMiddleware = BasicMiddleware;
RedisClient.Middlewares = Middlewares;
