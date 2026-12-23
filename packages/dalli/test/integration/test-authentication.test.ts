import { describe, expect, it } from "vitest";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { Dalli } from "../../lib/dalli.js";
import { MEMCACHE_SERVERS, withClosedClient } from "../helper.js";

const server = MEMCACHE_SERVERS.split(",")[0];

async function withLoggedMessages(block: (messages: string[]) => Promise<void>): Promise<void> {
  const loggedMessages: string[] = [];
  const originalLogger = Dalli.logger();
  Dalli.setLogger({ debug() {}, warn: (msg: string) => loggedMessages.push(msg) } as never);
  try {
    await block(loggedMessages);
  } finally {
    Dalli.setLogger(originalLogger);
  }
}

describe("authentication options", () => {
  it("warns when username is provided", async () => {
    await withLoggedMessages(async (loggedMessages) => {
      const options = { username: "user", password: "hunter2" };
      await withClosedClient(server, options, async (client) => {
        await client.flush();
        await client.set("key1", "abcd");

        expect(await client.get("key1")).toBe("abcd");
        expect(rbInspect(client)).not.toContain("hunter2");
      });

      expect(loggedMessages).toContain(
        "Dalli 5.0 removed SASL authentication support. The :username option is ignored.",
      );
      expect(loggedMessages).toContain(
        "Dalli 5.0 removed SASL authentication support. The :password option is ignored.",
      );
    });
  });

  it("warns when protocol: :binary option is provided", async () => {
    await withLoggedMessages(async (loggedMessages) => {
      await withClosedClient(server, { protocol: "binary" }, async (client) => {
        await client.flush();
        await client.set("key1", "value");

        expect(await client.get("key1")).toBe("value");
      });

      expect(loggedMessages).toContain(
        "Dalli 5.0 only supports the meta protocol. The :protocol option has been removed.",
      );
    });
  });

  it("warns when credentials are embedded in memcached:// URI", async () => {
    await withLoggedMessages(async (loggedMessages) => {
      await withClosedClient(`memcached://user:hunter2@${server}`, {}, async (client) => {
        await client.flush();
        await client.set("key1", "value");

        expect(await client.get("key1")).toBe("value");
        expect(rbInspect(client)).not.toContain("hunter2");
      });

      expect(loggedMessages).toContain(
        "Dalli 5.0 removed SASL authentication. Credentials in memcached:// URIs are ignored.",
      );
    });
  });
});
