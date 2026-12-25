import { setTimeout as sleep } from "node:timers/promises";
import { describe, expect, it } from "vitest";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { Client } from "../../lib/client.js";
import { NetworkError, ValueOverMaxSize } from "../../lib/dalli.js";
import "../helper.js";
import { OP, buildReply, fakeMemcached, miss, rawHit } from "../utils/memcached-mock.js";

describe("Dalli::Protocol::Base", () => {
  it("fails a request whose connection the server closes, rather than waiting on it", async () => {
    const { address } = await fakeMemcached((socket) => socket.end());
    const dc = new Client([address], { socketFailureDelay: 0 });

    await expect(dc.get("a")).rejects.toThrow(NetworkError);
    await dc.close();
  });

  it("fails a request on a connection the server closed while it was idle", async () => {
    let gets = 0;
    const { address, stats } = await fakeMemcached((socket, request) => {
      gets++;
      if (gets > 1) {
        socket.end();
        return;
      }
      socket.write(miss(request));
      setTimeout(() => socket.end(), 20);
    });
    const dc = new Client([address], { socketFailureDelay: 0 });

    expect(await dc.get("a")).toBeNull();
    await new Promise((resolve) => setTimeout(resolve, 60));

    await expect(dc.get("a")).rejects.toThrow(NetworkError);
    expect(stats.connections).toBe(3);
    await dc.close();
  });

  it("reconnects without counting a failure when the server closed the idle connection", async () => {
    let requests = 0;
    const { address, stats } = await fakeMemcached((socket, request) => {
      requests++;
      socket.write(miss(request));
      if (requests === 1) setTimeout(() => socket.end(), 20);
    });
    const dc = new Client([address], { socketFailureDelay: 0, socketMaxFailures: 1 });

    expect(await dc.get("a")).toBeNull();
    await new Promise((resolve) => setTimeout(resolve, 60));

    expect(await dc.get("a")).toBeNull();
    expect(await dc.get("b")).toBeNull();
    expect(stats.connections).toBe(2);
    await dc.close();
  });

  it("keeps the connection after a value fails to marshal", async () => {
    const { address, stats } = await fakeMemcached((socket, request) => {
      socket.write(miss(request));
    });
    const dc = new Client([address], { socketFailureDelay: 0 });

    expect(await dc.get("a")).toBeNull();
    await expect(dc.set("b", "x".repeat(2 * 1024 * 1024), 0, { raw: true })).rejects.toThrow(
      ValueOverMaxSize,
    );
    expect(await dc.get("a")).toBeNull();
    expect(stats.connections).toBe(1);
    await dc.close();
  });

  it("does not send an incr again when a concurrent request shares its connection", async () => {
    const { address, stats } = await fakeMemcached((socket) => socket.end());
    const dc = new Client([address], { socketFailureDelay: 0 });

    const results = await Promise.allSettled([dc.incr("counter", 1), dc.get("a")]);

    expect(results.map((r) => r.status)).toEqual(["rejected", "rejected"]);
    expect(stats.opcodes.filter((op) => op === OP.INCREMENT)).toHaveLength(1);
    await dc.close();
  });

  it("opens one connection for concurrent first requests", async () => {
    const { address, stats } = await fakeMemcached(() => {});
    const dc = new Client([address], {
      socketTimeout: 0.2,
      socketFailureDelay: 0,
      socketMaxFailures: 1,
    });

    await Promise.allSettled([dc.get("a"), dc.get("b"), dc.get("c")]);

    expect(stats.connections).toBe(1);
    await dc.close();
  });

  it("raises when a request made from inside a get_multi block closes its connection", async () => {
    const reply: Parameters<typeof fakeMemcached>[0] = (socket, request) => {
      if (request.opcode === OP.GET) socket.write(miss(request));
      else if (request.key.startsWith("a")) socket.write(rawHit(request, "1"));
      else if (request.opcode === OP.SETQ) return;
      else if (request.opcode === OP.NOOP && sets) socket.write(buildReply(request));
    };
    let sets = false;
    const addresses = [(await fakeMemcached(reply)).address, (await fakeMemcached(reply)).address];
    const keys = Array.from({ length: 20 }, (_, i) => `a${i}`);
    for (const threadsafe of [false, true]) {
      for (const servers of [addresses.slice(0, 1), addresses]) {
        for (const nested of [
          (dc: Client) => dc.get("c"),
          (dc: Client) => {
            sets = true;
            return dc.setMulti(Object.fromEntries(keys.map((k) => [k, "v"])));
          },
        ]) {
          sets = false;
          const dc = new Client(servers, { socketFailureDelay: 0, threadsafe });
          await expect(dc.getMulti(keys, () => nested(dc))).rejects.toThrow(
            /while a get_multi was/,
          );
          await dc.close();
        }
      }
    }
  });

  it("makes a request from outside a get_multi block wait for its replies", async () => {
    let finish = () => {};
    const { address } = await fakeMemcached((socket, request) => {
      if (request.opcode === OP.GET) socket.write(miss(request));
      else if (request.key === "a") socket.write(rawHit(request, "1"));
      else if (request.opcode === OP.NOOP) finish = () => socket.write(buildReply(request));
    });
    const dc = new Client([address], { socketFailureDelay: 0 });
    let yielded = () => {};
    const inBlock = new Promise<void>((resolve) => (yielded = resolve));
    const multi = dc.getMulti("a", "b", () => yielded());
    await inBlock;
    const outside = dc.get("c").then((value) => ["read", value]);
    expect(await Promise.race([outside, sleep(50, "waiting")])).toBe("waiting");
    finish();
    expect(await multi).toBeNull();
    expect(await outside).toEqual(["read", null]);
    await dc.close();
  });

  it("refuses an ssl_context rather than connecting in the clear", async () => {
    const dc = new Client("127.0.0.1:1", { sslContext: {} });

    await expect(dc.get("a")).rejects.toThrow(NotImplementedError);
  });
});
