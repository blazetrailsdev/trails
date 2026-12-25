import { MockRequest, type RackApp } from "@blazetrails/rack";
import { trap } from "@blazetrails/ruby-compat/process-adapter";
import { afterEach, describe, expect, it } from "vitest";
import { Signals } from "../lib/contrib/signals.js";
import { toA } from "./support/to-a.js";

const SIGUSR2 = process.platform === "darwin" ? 31 : 12;

async function raise(): Promise<void> {
  const delivered = new Promise<void>((resolve) => process.once("SIGUSR2", () => resolve()));
  process.kill(process.pid, "SIGUSR2");
  await delivered;
}

describe("Rack::Signals", () => {
  const handled: number[] = [];
  const trapping = (app: RackApp): Signals =>
    new Signals(app, function () {
      this.trapWhenReady("USR2", (signal) => handled.push(signal));
    });

  afterEach(() => {
    trap("USR2", "DEFAULT");
    handled.length = 0;
  });

  it("handles a signal at once between requests", async () => {
    trapping(async () => [200, {}, []]);
    await raise();
    expect(handled).toEqual([SIGUSR2]);
  });

  it("holds a signal that arrives in a request until its body is read", async () => {
    const signals = trapping(async () => {
      await raise();
      return [200, {}, ["one", "two"]];
    });
    const [status, , body] = await signals.call(MockRequest.envFor("/"));
    expect(status).toBe(200);
    expect(handled).toEqual([]);
    expect(await toA(body)).toEqual(["one", "two"]);
    expect(handled).toEqual([SIGUSR2]);
  });

  it("closes the body it wraps", async () => {
    let closed = false;
    const body = Object.assign(["one"], { close: () => (closed = true) });
    const signals = trapping(async () => {
      await raise();
      return [200, {}, body];
    });
    const response = await signals.call(MockRequest.envFor("/"));
    await (response[2] as unknown as { close(): Promise<void> }).close();
    expect(closed).toBe(true);
  });
});
