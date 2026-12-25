import "../helper.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NetworkError, RetryableNetworkError } from "../../lib/dalli.js";
import { Base } from "../../lib/protocol/base.js";

type Connectable = { ensureConnectedBang(): Promise<boolean> };

const stubEnsureConnected = (server: Base, connect: () => Promise<boolean>) =>
  vi.spyOn(server as unknown as Connectable, "ensureConnectedBang").mockImplementation(connect);

describe("Dalli::Protocol::Base", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("raw_mode?", () => {
    it("returns false when client is not in raw mode", () => {
      const server = new Base("localhost:11211", {});

      expect(server.isRawMode()).toBeFalsy();
    });

    it("returns true when client is in raw mode", () => {
      const server = new Base("localhost:11211", { raw: true });

      expect(server.isRawMode()).toBeTruthy();
    });
  });

  describe("alive?", () => {
    it("returns true when the connection succeeds on the first attempt", async () => {
      const server = new Base("localhost:11211", {});

      stubEnsureConnected(server, async () => true);

      expect(await server.isAlive()).toBeTruthy();
    });

    it("retries once on a transient (retryable) network error and returns true if it then succeeds", async () => {
      const server = new Base("localhost:11211", {});
      let attempts = 0;
      const flakyConnect = async () => {
        attempts += 1;
        if (attempts === 1) throw new RetryableNetworkError("transient blip");

        return true;
      };

      stubEnsureConnected(server, flakyConnect);

      expect(await server.isAlive()).toBeTruthy();

      expect(attempts).toBe(2);
    });

    it("returns false once a retryable failure is followed by a terminal network error", async () => {
      const server = new Base("localhost:11211", {});
      let attempts = 0;
      const failingConnect = async () => {
        attempts += 1;
        if (attempts === 1) throw new RetryableNetworkError("transient blip");

        throw new NetworkError("localhost:11211 is down");
      };

      stubEnsureConnected(server, failingConnect);

      expect(await server.isAlive()).toBeFalsy();

      expect(attempts).toBe(2);
    });

    it("returns false immediately on a terminal network error, without retrying", async () => {
      const server = new Base("localhost:11211", {});
      let attempts = 0;
      const failingConnect = async () => {
        attempts += 1;
        throw new NetworkError("localhost:11211 is down");
      };

      stubEnsureConnected(server, failingConnect);

      expect(await server.isAlive()).toBeFalsy();

      expect(attempts).toBe(1);
    });
  });

  describe("response buffer", () => {
    // PERMANENT-SKIP: docs/porting/out-of-scope.md, "dalli's wire layer is memjs" — `pipelined_get_interleaved` drives a meta pipeline, and memjs parses its own replies, so there is no `ResponseBuffer` to empty.
    it.skip("starts pipelined_get_interleaved with an empty buffer", () => {});

    // PERMANENT-SKIP: docs/porting/out-of-scope.md, "dalli's wire layer is memjs" — `drain_pipeline_responses` parses meta `VA` replies, and memjs reads its socket while a request is sent.
    it.skip("parses held replies between chunks when the socket has nothing more", () => {});

    // PERMANENT-SKIP: docs/porting/out-of-scope.md, "dalli's wire layer is memjs" — the buffer cleared is `response_buffer.rb`'s, and memjs owns the bytes it has read.
    it.skip("is cleared when the connection closes", () => {});
  });
});
