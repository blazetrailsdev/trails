import {
  CannotConnectError,
  CircuitBreaker,
  CommandError,
  RedisClient,
} from "@blazetrails/redis-client";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { afterEach, describe, expect, it } from "vitest";

const { now } = RedisClient;
let clock = 0;

function build(): CircuitBreaker {
  clock = 100;
  RedisClient.now = () => clock;
  return new CircuitBreaker({
    errorThreshold: 2,
    errorThresholdTimeout: 10,
    errorTimeout: 5,
    successThreshold: 2,
  });
}

afterEach(() => {
  RedisClient.now = now;
});

const fail = (breaker: CircuitBreaker, error: Error = new CannotConnectError("down")) =>
  expect(
    breaker.protect(async () => {
      throw error;
    }),
  ).rejects.toBe(error);
const pass = (breaker: CircuitBreaker) => breaker.protect(async () => "result");

describe("CircuitBreaker on a stubbed clock", () => {
  it("forgets errors older than the threshold window", async () => {
    const breaker = build();
    await fail(breaker);
    clock += 11;
    await fail(breaker);
    expect(await pass(breaker)).toBe("result");
    await fail(breaker);
    await expect(pass(breaker)).rejects.toThrow(CircuitBreaker.OpenCircuitError);
  });

  it("refuses until error_timeout has passed, then lets one failure reopen it", async () => {
    const breaker = build();
    await fail(breaker);
    await fail(breaker);
    clock += 4;
    await expect(pass(breaker)).rejects.toThrow("Too many connection errors happened recently");
    clock += 2;
    expect(await pass(breaker)).toBe("result");
    await fail(breaker);
    await expect(pass(breaker)).rejects.toThrow(CircuitBreaker.OpenCircuitError);
  });

  it("counts connection errors only", async () => {
    const breaker = build();
    for (let i = 0; i < 5; i++) await fail(breaker, new CommandError("ERR"));
    expect(await pass(breaker)).toBe("result");
  });
});

describe("CircuitBreaker keywords", () => {
  it("raises on an unknown keyword", () => {
    const options = { errorThreshold: 1, errorTimeout: 1, sucessThreshold: 2 };
    const build = () => new CircuitBreaker(options);
    expect(build).toThrow(ArgumentError);
    expect(build).toThrow("unknown keyword: :sucessThreshold");
  });

  it("raises on missing keywords", () => {
    const build = () => new CircuitBreaker({} as never);
    expect(build).toThrow(ArgumentError);
    expect(build).toThrow("missing keywords: :errorThreshold, :errorTimeout");
  });
});
