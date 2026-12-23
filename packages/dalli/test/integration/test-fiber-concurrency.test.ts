import { describe, expect, it } from "vitest";
import type { Client } from "../../lib/client.js";
import { memcachedPersistent } from "../helper.js";

class FiberCancellation {
  constructor(readonly message: string) {}
}

const connectionManager = (dc: Client) => dc["ring"]().servers[0]["_connectionManager"];

function countCloses(connMgr: ReturnType<typeof connectionManager>): () => number {
  let closeCount = 0;
  const origClose = connMgr.close.bind(connMgr);
  connMgr.close = () => {
    closeCount += 1;
    origClose();
  };
  return () => closeCount;
}

describe("fiber concurrency", () => {
  it("does not leave the connection dirty when a non-StandardError aborts a request", async () => {
    await memcachedPersistent({}, async (dc) => {
      await dc.flush();
      await dc.set("a", "val_a");

      const connMgr = connectionManager(dc);

      const closeCount = countCloses(connMgr);

      connMgr.write = async ([request]: [Buffer, number]) => {
        connMgr.sock!.write(request);
        throw new FiberCancellation("simulated fiber cancellation");
      };

      await expect(dc.get("a")).rejects.toThrow(FiberCancellation);

      expect(connMgr.isRequestInProgress()).toBeFalsy();
      expect(closeCount()).toBeGreaterThanOrEqual(1);
    });
  });

  it("cleans up when @sock.close itself is interrupted by a second non-StandardError", async () => {
    await memcachedPersistent({}, async (dc) => {
      await dc.flush();
      await dc.set("a", "val_a");

      const connMgr = connectionManager(dc);
      const sock = connMgr.sock;

      expect(sock).not.toBeNull();

      const origClose = sock!.close.bind(sock);
      sock!.close = () => {
        origClose();
        throw new FiberCancellation("simulated second fiber cancellation during @sock.close");
      };

      connMgr.write = async ([request]: [Buffer, number]) => {
        sock!.write(request);
        throw new FiberCancellation("simulated first fiber cancellation");
      };

      await expect(dc.get("a")).rejects.toThrow(FiberCancellation);

      expect(connMgr.isRequestInProgress()).toBeFalsy();
      expect(connMgr.isConnected()).toBeFalsy();
    });
  });

  it("does not tear down a pipelined_get when called from inside a rescue clause", async () => {
    await memcachedPersistent({}, async (dc) => {
      await dc.flush();
      await dc.set("a", "val_a");
      await dc.set("b", "val_b");

      const connMgr = connectionManager(dc);

      const closeCount = countCloses(connMgr);

      const result: Record<string, unknown> = {};
      try {
        throw new Error("outer rescued exception");
      } catch {
        await dc.getMulti(["a", "b"], (k, v) => (result[k] = v));
      }

      expect(result).toEqual({ a: "val_a", b: "val_b" });
      expect(closeCount()).toBe(0);
    });
  });
});
