import { readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { createServer } from "node:tls";
import { setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { expect, it } from "vitest";
import { RedisClient } from "../lib/index.js";

it("trusts the certificates of SSL_CERT_FILE over rediss://", async () => {
  const ssl = new URL("../../redis/test/support/ssl/", import.meta.url).pathname;
  const key = readFileSync(`${ssl}trusted-cert.key`);
  const cert = readFileSync(`${ssl}trusted-cert.crt`);

  const server = createServer({ key, cert }, (socket) => {
    socket.on("error", () => {});
    socket.on("data", (data) => {
      if (data.includes("HELLO")) socket.write("%1\r\n$5\r\nproto\r\n:3\r\n");
      if (data.includes("PING")) socket.write("+PONG\r\n");
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `rediss://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const ping = async () => {
    const client = RedisClient.config({ url, reconnectAttempts: 0 }).newClient();
    try {
      return await client.call("PING");
    } finally {
      await client.close();
    }
  };
  try {
    await expect(ping()).rejects.toThrow(RedisClient.CannotConnectError);
    setEnv("SSL_CERT_FILE", `${ssl}trusted-ca.crt`);
    expect(await ping()).toBe("PONG");
  } finally {
    setEnv("SSL_CERT_FILE", undefined);
    server.close();
  }
});
