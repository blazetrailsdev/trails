import { createServer, type AddressInfo } from "node:net";
import type { RackEnv, RackResponse } from "@blazetrails/rack";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Process } from "@blazetrails/ruby-compat/process";
import { TCPSocket } from "@blazetrails/ruby-compat/socket";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { rbFSleep, Thread } from "@blazetrails/ruby-compat/thread";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Logger, type RequestDetails, Timeout } from "../lib/rack-timeout.js";

const ok = async (): Promise<RackResponse> => [200, {}, ["OK"]];
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const info = (env: RackEnv) => env[Timeout.ENV_INFO_KEY] as RequestDetails;
const xRequestStart = (secsAgo: number) => String(Date.now() - secsAgo * 1000);

describe("Rack::Timeout (trails)", () => {
  const log = new StringIO();

  beforeEach(() => {
    log.truncate(0);
    log.rewind();
    Logger.update(log, "debug");
  });

  afterEach(() => {
    Thread.main.set("RACK_TIMEOUT_COUNT", null);
    vi.restoreAllMocks();
  });

  it("raises RequestTimeoutError with the message and env of the exception it rescued", async () => {
    const env: RackEnv = { HTTP_X_REQUEST_ID: "abc" };
    const app = new Timeout(() => rbFSleep(), { serviceTimeout: 0.05 });
    const error = (await app.call(env).catch((e: unknown) => e)) as InstanceType<
      typeof Timeout.RequestTimeoutError
    >;
    expect(error).toBeInstanceOf(Timeout.RequestTimeoutError);
    expect(error.message).toBe("Request ran for longer than 50ms ");
    expect(error.env).toBe(env);
    expect(error.cause).toBeInstanceOf(Timeout.RequestTimeoutException);
    expect(info(env).state).toBe("completed");
  });

  it("ends a request blocked on a socket read before the peer answers", async () => {
    let answered = false;
    const server = createServer((socket) => {
      const timer = setTimeout(() => {
        answered = true;
        socket.write("late");
      }, 2000);
      socket.on("error", () => {}).on("close", () => clearTimeout(timer));
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as AddressInfo;
    const app = new Timeout(
      async () => {
        const socket = await TCPSocket.open("127.0.0.1", port);
        try {
          await socket.waitReadable(null);
        } finally {
          socket.close();
        }
        return [200, {}, []];
      },
      { serviceTimeout: 0.1 },
    );
    await expect(app.call({})).rejects.toThrow(Timeout.RequestTimeoutError);
    expect(answered).toBe(false);
    await new Promise((resolve) => server.close(resolve));
  });

  it("names the wait in the message and spends it from the service timeout", async () => {
    const env: RackEnv = { HTTP_X_REQUEST_START: xRequestStart(9.5) };
    const app = new Timeout(() => rbFSleep(), { serviceTimeout: 5, waitTimeout: 10 });
    await expect(app.call(env)).rejects.toThrow(
      /^Request waited 9[5-9]\d\dms, then ran for longer than \d+ms $/,
    );
  });

  it("servicePastWait keeps the whole service timeout", async () => {
    const env: RackEnv = { HTTP_X_REQUEST_START: xRequestStart(9.5) };
    const app = new Timeout(ok, { serviceTimeout: 5, waitTimeout: 10, servicePastWait: true });
    await app.call(env);
    expect(info(env).timeout).toBe(5);
  });

  it("waitOvertime extends the wait of a request with a body", async () => {
    const app = new Timeout(ok, { serviceTimeout: 5, waitTimeout: 10, waitOvertime: 10 });
    const start = { HTTP_X_REQUEST_START: xRequestStart(15) };
    await expect(app.call({ ...start })).rejects.toThrow("Request older than 10000ms.");
    await expect(app.call({ ...start, CONTENT_LENGTH: "0" })).rejects.toThrow(
      Timeout.RequestExpiryError,
    );
    expect((await app.call({ ...start, CONTENT_LENGTH: "3" }))[0]).toBe(200);
    expect((await app.call({ ...start, HTTP_TRANSFER_ENCODING: "chunked" }))[0]).toBe(200);
  });

  it("logs each state change", async () => {
    const app = new Timeout(() => rbFSleep(), { serviceTimeout: 0.05 });
    await expect(app.call({ HTTP_X_REQUEST_ID: "abc" })).rejects.toThrow();
    const lines = log.string().trimEnd().split("\n");
    expect(lines[0]).toBe("source=rack-timeout id=abc timeout=50ms state=ready at=info");
    expect(lines[1]).toMatch(/ service=\d+ms state=active at=debug$/);
    expect(lines.at(-2)).toMatch(/ service=\d+ms state=timed_out at=error$/);
    expect(lines.at(-1)).toMatch(/ service=\d+ms state=completed at=info$/);
  });

  it("discards the response of an app that could not be interrupted, and spares the next request", async () => {
    const slow = new Timeout(() => wait(80).then(ok), { serviceTimeout: 0.02 });
    const fast = new Timeout(ok, { serviceTimeout: 5 });
    const statuses = await new Thread(async () => {
      const error = await slow.call({}).catch((e: Error) => e);
      await rbFSleep(0.01);
      return [error, (await fast.call({}))[0]];
    }).value();
    expect(statuses[0]).toBeInstanceOf(Timeout.RequestTimeoutError);
    expect(statuses[1]).toBe(200);
  });

  it("times out only the request that ran over", async () => {
    const slow = new Timeout(() => rbFSleep(), { serviceTimeout: 0.03 });
    const other = new Timeout(() => rbFSleep(0.1).then(ok), { serviceTimeout: 5 });
    const [a, b] = await Promise.allSettled([
      new Thread(() => slow.call({})).value(),
      new Thread(() => other.call({})).value(),
    ]);
    expect([a.status, b.status]).toEqual(["rejected", "fulfilled"]);
  });

  it("termOnTimeout counts timeouts and then sends SIGTERM", async () => {
    const kill = vi.spyOn(Process, "kill").mockReturnValue(1);
    const app = new Timeout(() => rbFSleep(), {
      serviceTimeout: 0.02,
      termOnTimeout: 2,
    });
    await expect(app.call({})).rejects.toThrow(
      `, 1/2 timeouts allowed before SIGTERM for process ${Process.pid}`,
    );
    expect(kill).not.toHaveBeenCalled();
    await expect(app.call({})).rejects.toThrow(`, sending SIGTERM to process ${Process.pid}`);
    expect(kill).toHaveBeenCalledExactlyOnceWith("SIGTERM", Process.pid);
  });

  it("rejects a setting that is not false, zero or a positive number", () => {
    expect(() => new Timeout(ok, { serviceTimeout: -1 })).toThrow(ArgumentError);
    expect(() => new Timeout(ok, { serviceTimeout: "5" as never })).toThrow(
      'value "5" should be false, zero, or a positive number.',
    );
    expect(new Timeout(ok, { serviceTimeout: 0 }).serviceTimeout).toBe(false);
  });

  it("registers one observer per id", async () => {
    const states: unknown[] = [];
    Timeout.registerStateChangeObserver("spec", (env) => states.push(info(env).state));
    try {
      expect(() => Timeout.registerStateChangeObserver("spec", () => null)).toThrow(
        'An observer with the id "spec" is already set.',
      );
      await new Timeout(ok, { serviceTimeout: 1 }).call({});
    } finally {
      Timeout.unregisterStateChangeObserver("spec");
    }
    expect([states[0], states.at(-1)]).toEqual(["ready", "completed"]);
    expect(() => Timeout.registerStateChangeObserver("none", null as never)).toThrow(
      "A callback block is required.",
    );
  });
});
